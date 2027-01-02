import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { verifyJwt } from '../auth/jwt';
import {config} from '../config';
import {deliveryJournal,ReplayGap} from './deliveryJournal';
import {sharedPresence} from './sharedPresence';
import { logger } from '../logger';
import { realtimeEngine } from './realtimeEngine';
import { RealtimeConnection, RealtimeClientMessage, RealtimeServerMessage } from './types';
import { RealtimePermissionEngine } from './authorization';
import { EventFilterEngine } from './filters';
import { channelManager } from './channelManager';
import { subscriptionManager } from './subscriptionManager';
import { webhookEngine } from '../webhooks/webhookEngine';

const MAX_MESSAGE_SIZE = 64 * 1024;
const MAX_CHANNELS_PER_CONNECTION = 20;

export class RealtimeWebSocketServer {
  private wss: WebSocketServer | null = null;
  private credentials=new Map<string,{token?:string;apiKey?:string}>();
  private leaseTimer:NodeJS.Timeout|null=null;
  private checking=new Set<string>();
  private replayStates=new Map<string,{acked:string;offered?:string}>();

  public attach(server: any): void {
    if (this.wss) return;
    this.wss = new WebSocketServer({ server, path: '/realtime/v1/websocket', maxPayload: MAX_MESSAGE_SIZE, perMessageDeflate: false });
    this.wss.on('connection', (socket: WebSocket, request: IncomingMessage) => this.handleConnection(socket, request));
    this.leaseTimer=setInterval(()=>{for(const c of realtimeEngine.connectionManager.getConnections())if(c.projectId&&this.credentials.has(c.id))void this.refreshLease(c);},4000);
    this.leaseTimer.unref?.();
    logger.info('Realtime WebSocket server attached at /realtime/v1/websocket');
  }

  private handleConnection(socket: WebSocket, request: IncomingMessage): void {
    if(request.headers['x-brisabase-hosting-only']!==undefined){socket.close(1008,'hosting_only');return;}
    const ip = request.socket.remoteAddress || 'unknown';
    const rate = realtimeEngine.rateLimiter.checkConnection(ip);
    if (!rate.allowed) {
      this.sendError(socket, 'CONNECTION_LIMIT_EXCEEDED', 'Connection rate limit exceeded.');
      socket.close(1008, 'rate_limited');
      return;
    }

    if(realtimeEngine.connectionManager.getActiveConnectionsCount()>=2000){socket.close(1013,'server_capacity');return;}
    const connection: RealtimeConnection = {
      id: `conn_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      organizationId: '',
      projectId: '',
      environmentId: '',
      role: 'anon',
      channels: new Set(),
      subscriptions: new Map(),
      connectedAt: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
      ip,
      userAgent: String(request.headers['user-agent'] || 'unknown'),
      socket,
      isAlive: true,
      bufferedMessages: 0,
    };
    realtimeEngine.connectionManager.addConnection(connection);

    const url = new URL(request.url || '/', 'http://localhost');
    const authorization = typeof request.headers.authorization === 'string' ? request.headers.authorization : undefined;
    const apiKeyHeader = request.headers.apikey || request.headers['x-apikey'];
    const apiKey = typeof apiKeyHeader === 'string' ? apiKeyHeader : url.searchParams.get('apikey') || undefined;
    const token = authorization || url.searchParams.get('access_token') || undefined;
    const projectId = typeof request.headers['x-project-id'] === 'string' ? request.headers['x-project-id'] : url.searchParams.get('project') || undefined;
    const environmentId = typeof request.headers['x-environment-id'] === 'string' ? request.headers['x-environment-id'] : url.searchParams.get('environment') || undefined;
    let queue=Promise.resolve(),pending=0,pendingBytes=0;
    const authDeadline=setTimeout(()=>{if(!connection.projectId)socket.close(1008,'auth_timeout');},10000);
    authDeadline.unref?.();
    if(token||apiKey)queue=this.authenticate(connection,{token,apiKey,projectId,environmentId}).catch(()=>{socket.close(1008,'auth_failed');});
    else this.send(socket,{type:'connected',ref:'transport',timestamp:new Date().toISOString()});
    socket.on('message',(data,isBinary)=>{
      if(isBinary){socket.close(1003,'json_required');return;}
      const raw=Array.isArray(data)?Buffer.concat(data):Buffer.isBuffer(data)?data:Buffer.from(data);
      if(raw.byteLength>MAX_MESSAGE_SIZE||pending>=32||pendingBytes+raw.byteLength>256*1024){socket.close(1008,'input_backpressure');return;}
      let message:RealtimeClientMessage;
      try{
        message=JSON.parse(raw.toString('utf8'));
        if(!message||typeof message!=='object'||Array.isArray(message)||typeof message.type!=='string')throw Error('invalid message');
      }catch{this.sendError(socket,'INVALID_MESSAGE','Message must be a JSON protocol object.');return;}
      pending++;pendingBytes+=raw.byteLength;
      queue=queue.then(async()=>{
        if(socket.readyState!==WebSocket.OPEN||!realtimeEngine.connectionManager.getConnection(connection.id))return;
        await this.handleMessage(connection,message);
      }).catch(()=>{this.sendError(socket,'PROTOCOL_FAILED','Realtime operation failed.');}).finally(()=>{pending--;pendingBytes-=raw.byteLength;});
    });
    socket.once('close',()=>{clearTimeout(authDeadline);this.credentials.delete(connection.id);this.checking.delete(connection.id);for(const id of connection.subscriptions.keys())this.replayStates.delete(id);void sharedPresence.remove(connection).catch(()=>undefined);});
    socket.on('pong', () => realtimeEngine.connectionManager.markAlive(connection.id));
    socket.on('close', () => realtimeEngine.connectionManager.removeConnection(connection.id, 'client_closed'));
    socket.on('error', (error) => {
      realtimeEngine.metrics.recordError();
      logger.error('Realtime WebSocket error:', error);
    });
  }

  private async refreshLease(c:RealtimeConnection):Promise<void>{
    if(this.checking.has(c.id))return;
    const credential=this.credentials.get(c.id);if(!credential)return;
    this.checking.add(c.id);
    try{
      const context=await RealtimePermissionEngine.validateTokenOrKeyAsync(credential.token,credential.apiKey,c.projectId,c.environmentId);
      if(!realtimeEngine.connectionManager.getConnection(c.id)||c.socket.readyState!==WebSocket.OPEN)return;
      if(!RealtimePermissionEngine.canConnect(context).allowed||context.organizationId!==c.organizationId||context.projectId!==c.projectId||context.environmentId!==c.environmentId||context.userId!==c.userId||context.sessionId!==c.sessionId||context.role!==c.role||context.apiKeyType!==c.apiKeyType)throw Error('credential revoked');
      if([...c.channels].some(channel=>!RealtimePermissionEngine.canJoinPrivate(channel,context)))throw Error('channel grant revoked');
      c.claims=context.claims;
      const expiry=credential.token?verifyJwt(credential.token.replace(/^Bearer /,'')).exp*1000:Infinity;
      c.authorizedUntil=Math.min(Date.now()+10000,expiry);
      await sharedPresence.renew(c);
    }catch{
      c.authorizedUntil=0;
      this.sendError(c.socket,'AUTH_REVOKED','Realtime credential is no longer valid.');
      c.socket.close(1008,'auth_revoked');
      realtimeEngine.connectionManager.removeConnection(c.id,'auth_revoked');
    }finally{this.checking.delete(c.id);}
  }

  private async handleMessage(connection: RealtimeConnection, message: RealtimeClientMessage): Promise<void> {
    const socket = connection.socket as WebSocket;
    realtimeEngine.connectionManager.markAlive(connection.id);
    // Recovery and handshake frames have a stricter local budget independent
    // of Redis; regular broadcast/mutations retain distributed fail-closed rate limits.
    const recovery=['connect','join','subscribe','replay','ack','heartbeat','ping'].includes(message.type);
    const messageRate=recovery?realtimeEngine.rateLimiter.check('recovery:'+connection.id,30,1000):connection.projectId?await realtimeEngine.rateLimiter.checkMessageDistributed(connection.projectId,connection.environmentId):realtimeEngine.rateLimiter.checkMessage(connection.ip,connection.id);
    if (!messageRate.allowed) {
      this.sendError(socket, 'MESSAGE_RATE_LIMITED', 'Message rate limit exceeded.');
      return;
    }

    if (message.type === 'connect') {
      await this.authenticate(connection, message);
      return;
    }
    if (!connection.projectId) {
      this.sendError(socket, 'NOT_AUTHENTICATED', 'Authenticate before using Realtime.');
      return;
    }

    if((connection.authorizedUntil??0)<=Date.now()){socket.close(1008,'auth_expired');return;}
    switch (message.type) {
      case 'join':
        this.join(connection, message);
        return;
      case 'leave':
        await this.leave(connection, message);
        return;
      case 'subscribe':
        await this.subscribe(connection, message);
        return;
      case 'unsubscribe':
        this.unsubscribe(connection, message);
        return;
      case 'broadcast':
        await this.broadcast(connection, message);
        return;
      case 'presence':
        await this.presence(connection, message);
        return;
      case 'replay':
        await this.replay(connection,message);
        return;
      case 'ack':
        this.ack(connection,message);
        return;
      case 'heartbeat':
      case 'ping':
        this.send(socket, { type: 'pong', ref: message.ref, timestamp: new Date().toISOString() });
        return;
      default:
        this.sendError(socket, 'UNKNOWN_MESSAGE_TYPE', `Unsupported message type '${message.type}'.`);
    }
  }

  private async authenticate(connection: RealtimeConnection, message: Pick<RealtimeClientMessage, 'token' | 'apiKey' | 'projectId' | 'environmentId' | 'ref'>): Promise<void> {
    const socket = connection.socket as WebSocket;
    if(connection.projectId){
      const existing=this.credentials.get(connection.id);
      if(!existing||existing.token!==message.token||existing.apiKey!==message.apiKey||(message.projectId&&message.projectId!==connection.projectId)||(message.environmentId&&message.environmentId!==connection.environmentId)){
        this.sendError(socket,'AUTH_ALREADY_BOUND','Reconnect to change credentials or scope.');return;
      }
      this.send(socket,{type:'connected',ref:message.ref,timestamp:new Date().toISOString(),payload:{connectionId:connection.id}});return;
    }
    const context = await RealtimePermissionEngine.validateTokenOrKeyAsync(message.token, message.apiKey, message.projectId, message.environmentId);
    const permission = RealtimePermissionEngine.canConnect(context);
    if (!permission.allowed) {
      realtimeEngine.metrics.recordError();
      this.sendError(socket, 'AUTH_FAILED', permission.reason || context.reason || 'Authentication failed.');
      return;
    }
    if(socket.readyState!==WebSocket.OPEN||!realtimeEngine.connectionManager.getConnection(connection.id))return;
    connection.authorizedUntil=Math.min(Date.now()+10000,message.token?verifyJwt(message.token.replace(/^Bearer /,'')).exp*1000:Infinity);
    this.credentials.set(connection.id,{token:message.token,apiKey:message.apiKey});
    connection.organizationId = context.organizationId;
    connection.projectId = context.projectId;
    connection.environmentId = context.environmentId;
    connection.userId = context.userId;
    connection.sessionId = context.sessionId;
    connection.claims = context.claims;
    connection.apiKeyType = context.apiKeyType;
    connection.role = context.role;
    realtimeEngine.logAudit('realtime.connected', {
      organizationId: context.organizationId,
      projectId: context.projectId,
      environmentId: context.environmentId,
      userId: context.userId,
      metadata: { connectionId: connection.id, role: context.role },
    });
    this.send(socket, { type: 'connected', ref: message.ref, timestamp: new Date().toISOString(), payload: { connectionId: connection.id } });
  }

  private join(connection: RealtimeConnection, message: RealtimeClientMessage): void {
    const channel = message.channel || '';
    if (!RealtimePermissionEngine.isValidChannel(channel)) return this.sendError(connection.socket, 'INVALID_CHANNEL', 'Invalid channel name.');
    if(!RealtimePermissionEngine.canJoinPrivate(channel,connection))return this.sendError(connection.socket,'FORBIDDEN','Private channel access denied.');
    // Channel membership is case-insensitive in the shared manager. A single
    // socket must not register two aliases for the same membership, otherwise
    // leaving one alias removes the shared membership while retaining the other.
    const alias = [...connection.channels].find(name => name.toLowerCase() === channel.toLowerCase());
    if (alias !== undefined && alias !== channel) {
      return this.sendError(connection.socket, 'CHANNEL_ALIAS_CONFLICT', 'Use the existing channel spelling until you leave it.');
    }
    if (!connection.channels.has(channel) && connection.channels.size >= MAX_CHANNELS_PER_CONNECTION) {
      return this.sendError(connection.socket, 'CHANNEL_LIMIT_EXCEEDED', `At most ${MAX_CHANNELS_PER_CONNECTION} channels are allowed per connection.`);
    }
    channelManager.joinChannel(connection.projectId, connection.environmentId, channel, connection.id);
    connection.channels.add(channel);
    this.send(connection.socket, { type: 'joined', channel, ref: message.ref, timestamp: new Date().toISOString() });
  }

  private async leave(connection: RealtimeConnection, message: RealtimeClientMessage): Promise<void> {
    const channel = message.channel || '';
    if (connection.channels.has(channel)) {
      channelManager.leaveChannel(connection.projectId, connection.environmentId, channel, connection.id);
      connection.channels.delete(channel);
      for(const [id,sub] of connection.subscriptions)if(sub.channel===channel){subscriptionManager.removeSubscription(id);connection.subscriptions.delete(id);this.replayStates.delete(id);}
      await sharedPresence.remove(connection,channel);
      realtimeEngine.presenceManager.untrack(connection.projectId, connection.environmentId, channel, connection.id);
    }
    this.send(connection.socket, { type: 'left', channel, ref: message.ref, timestamp: new Date().toISOString() });
  }

  private async subscribe(connection: RealtimeConnection, message: RealtimeClientMessage): Promise<void> {
    const channel = message.channel || '';
    const schema = message.schema || 'public';
    const table = message.table || '';
    const event = message.event || '*';
    if (!RealtimePermissionEngine.isValidChannel(channel) || typeof schema !== 'string' || typeof table !== 'string' || typeof event !== 'string' || !table || !['INSERT', 'UPDATE', 'DELETE', '*'].includes(event)) {
      return this.sendError(connection.socket, 'INVALID_SUBSCRIPTION', 'Channel, table, and a valid event are required.');
    }
    if (!EventFilterEngine.isValidFilter(message.filter)) return this.sendError(connection.socket, 'INVALID_FILTER', 'Invalid realtime row filter.');
    if(!RealtimePermissionEngine.canJoinPrivate(channel,connection))return this.sendError(connection.socket,'FORBIDDEN','Private channel access denied.');
    if(message.durable&&config.testMode)return this.sendError(connection.socket,'REPLAY_UNAVAILABLE','Durable delivery requires PostgreSQL.');
    const same=[...connection.subscriptions.values()].find(s=>s.channel===channel&&s.schema===schema&&s.table===table&&s.event===event&&s.filter===message.filter&&!!s.durable===!!message.durable);
    if(same){
      this.send(connection.socket,{type:'subscribed',channel,ref:message.ref,timestamp:new Date().toISOString(),payload:this.replayStates.has(same.id)?{cursor:this.replayStates.get(same.id)!.acked}:undefined});return;
    }
    if(!connection.channels.has(channel)&&connection.channels.size>=MAX_CHANNELS_PER_CONNECTION)return this.sendError(connection.socket,'CHANNEL_LIMIT_EXCEEDED','Channel limit exceeded.');
    const limit = realtimeEngine.rateLimiter.checkSubscription(connection.id, connection.subscriptions.size);
    if (!limit.allowed) return this.sendError(connection.socket, 'SUBSCRIPTION_LIMIT_EXCEEDED', limit.reason || 'Subscription limit exceeded.');
    const permission = RealtimePermissionEngine.canSubscribe(connection.projectId, connection.environmentId, schema, table, connection.role, event as 'INSERT' | 'UPDATE' | 'DELETE' | '*', connection.organizationId);
    if (!permission.allowed) {
      realtimeEngine.logAudit('realtime.authorization_denied', {
        organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId, userId: connection.userId,
        metadata: { schema, table, event, reason: permission.reason },
      });
      return this.sendError(connection.socket, 'FORBIDDEN', permission.reason || 'Subscription is not permitted.');
    }
    if (!connection.channels.has(channel)) this.join(connection, { type: 'join', channel });
    if(!connection.channels.has(channel))return;
    if([...connection.subscriptions.values()].some(s=>s.channel===channel&&(s.durable||message.durable)))return this.sendError(connection.socket,'INVALID_SUBSCRIPTION','Durable channels support one subscription.');
    let cursor:string|undefined;
    if(message.durable){
      cursor=message.cursor??await deliveryJournal.head(connection);
      try{await deliveryJournal.read(connection,cursor);}catch(error){if(error instanceof ReplayGap)return this.sendError(connection.socket,'REPLAY_GAP',error.message);throw error;}
      if(connection.socket.readyState!==WebSocket.OPEN||(connection.authorizedUntil??0)<=Date.now())return;
    }
    const id = `sub_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const subscription = {
      id, connectionId: connection.id, channel, organizationId: connection.organizationId,
      projectId: connection.projectId, environmentId: connection.environmentId, schema, table,
      event: event as 'INSERT' | 'UPDATE' | 'DELETE' | '*', filter: message.filter,durable:message.durable===true,
      authorization: RealtimePermissionEngine.buildAuthorizationContext({
        valid: true, organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId,
        userId: connection.userId, sessionId: connection.sessionId, claims: connection.claims, apiKeyType: connection.apiKeyType, role: connection.role,
      }),
    };
    subscriptionManager.addSubscription(subscription);
    connection.subscriptions.set(id, subscription);
    if(cursor!==undefined)this.replayStates.set(id,{acked:cursor});
    realtimeEngine.logAudit('realtime.subscribed', {
      organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId, userId: connection.userId,
      metadata: { channel, schema, table, event, subscriptionId: id },
    });
    this.send(connection.socket, { type: 'subscribed', channel, ref: message.ref, timestamp: new Date().toISOString(),payload:cursor===undefined?undefined:{cursor} });
  }

  private unsubscribe(connection: RealtimeConnection, message: RealtimeClientMessage): void {
    const channel = message.channel || '';
    for (const [id, subscription] of connection.subscriptions) {
      if (subscription.channel === channel) {
        subscriptionManager.removeSubscription(id);
        connection.subscriptions.delete(id);this.replayStates.delete(id);
      }
    }
    this.send(connection.socket, { type: 'unsubscribed', channel, ref: message.ref, timestamp: new Date().toISOString() });
  }

  private async replay(c:RealtimeConnection,message:RealtimeClientMessage):Promise<void>{
    const sub=[...c.subscriptions.values()].find(s=>s.channel===message.channel&&s.durable);
    const state=sub&&this.replayStates.get(sub.id);
    if(!sub||!state)return this.sendError(c.socket,'INVALID_SUBSCRIPTION','Durable subscription required.');
    if(message.cursor!==state.acked)return this.sendError(c.socket,'INVALID_CURSOR','Resume from the acknowledged cursor.');
    try{
      const batch=await deliveryJournal.read(c,state.acked);
      if(c.socket.readyState!==WebSocket.OPEN||(c.authorizedUntil??0)<=Date.now())return;
      const messages=batch.events.map(e=>realtimeEngine.dispatcher.buildMessage(e,sub,c)).filter(Boolean);
      state.offered=batch.cursor;
      this.send(c.socket,{type:'replay_batch',channel:sub.channel,ref:message.ref,payload:{cursor:batch.cursor,events:messages}});
    }catch(error){if(error instanceof ReplayGap)return this.sendError(c.socket,'REPLAY_GAP',error.message);throw error;}
  }
  private ack(c:RealtimeConnection,message:RealtimeClientMessage):void{
    const sub=[...c.subscriptions.values()].find(s=>s.channel===message.channel&&s.durable);
    const state=sub&&this.replayStates.get(sub.id);
    if(!sub||!state||message.cursor!==state.offered||message.cursor===undefined)return this.sendError(c.socket,'INVALID_CURSOR','Only a delivered batch may be acknowledged.');
    state.acked=message.cursor;state.offered=undefined;
    this.send(c.socket,{type:'acked',channel:sub.channel,ref:message.ref,payload:{cursor:state.acked}});
  }

  private async broadcast(connection: RealtimeConnection, message: RealtimeClientMessage): Promise<void> {
    const channel = message.channel || '';
    if (!connection.channels.has(channel)) return this.sendError(connection.socket, 'NOT_JOINED', 'Join a channel before broadcasting.');
    const permission = RealtimePermissionEngine.canBroadcast(RealtimePermissionEngine.buildAuthorizationContext({ valid: true, organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId, userId: connection.userId, claims: connection.claims, apiKeyType: connection.apiKeyType, role: connection.role }), channel);
    if (!permission.allowed) return this.sendError(connection.socket, 'FORBIDDEN', permission.reason || 'Broadcast is not permitted.');
    const rate = await realtimeEngine.rateLimiter.checkBroadcastDistributed(connection.projectId, connection.environmentId);
    if (!rate.allowed) return this.sendError(connection.socket, 'BROADCAST_RATE_LIMITED', 'Broadcast rate limit exceeded.');
    const size = realtimeEngine.rateLimiter.checkMessageSize(message.payload);
    if (!size.allowed) return this.sendError(connection.socket, 'MESSAGE_TOO_LARGE', size.reason || 'Message is too large.');
    if(connection.socket.readyState!==WebSocket.OPEN||(connection.authorizedUntil??0)<=Date.now())return;
    const event=message.event??'broadcast';
    if(typeof event!=='string'||Buffer.byteLength(event,'utf8')===0||Buffer.byteLength(event,'utf8')>128)return this.sendError(connection.socket,'INVALID_BROADCAST_EVENT','Invalid broadcast event.');
    if(!await realtimeEngine.publishClientBroadcast({organizationId:connection.organizationId,projectId:connection.projectId,environmentId:connection.environmentId,channel,event,payload:message.payload??null,senderConnectionId:connection.id}))return this.sendError(connection.socket,'BROADCAST_UNAVAILABLE','Realtime broadcast transport unavailable.');
    realtimeEngine.metrics.recordBroadcast();
    void webhookEngine.emit({organizationId:connection.organizationId,projectId:connection.projectId,environmentId:connection.environmentId,userId:connection.userId},'realtime.broadcast',{channel,event:message.event||'broadcast',payload:message.payload});
    realtimeEngine.logAudit('realtime.broadcast', {
      organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId, userId: connection.userId,
      metadata: { channel, event: message.event || 'broadcast' },
    });
  }

  private async presence(connection: RealtimeConnection, message: RealtimeClientMessage): Promise<void> {
    const channel = message.channel || '';
    if (!connection.channels.has(channel)) return this.sendError(connection.socket, 'NOT_JOINED', 'Join a channel before using presence.');
    const permission = RealtimePermissionEngine.canPresence(RealtimePermissionEngine.buildAuthorizationContext({ valid: true, organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId, userId: connection.userId, claims: connection.claims, apiKeyType: connection.apiKeyType, role: connection.role }), channel);
    if (!permission.allowed) return this.sendError(connection.socket, 'FORBIDDEN', permission.reason || 'Presence is not permitted.');
    if (!['track', 'untrack', 'sync'].includes(message.event || 'sync')) return this.sendError(connection.socket, 'INVALID_PRESENCE_EVENT', 'Unsupported presence event.');
    if (message.event === 'track') {
      const state=message.state??{};
      if(typeof state!=='object'||state===null||Array.isArray(state)||Buffer.byteLength(JSON.stringify(state),'utf8')>2048)return this.sendError(connection.socket,'INVALID_PRESENCE_STATE','Presence state must be an object of at most 2 KiB.');
      await sharedPresence.track(connection,channel,state);
      if(connection.socket.readyState!==WebSocket.OPEN||!realtimeEngine.connectionManager.getConnection(connection.id)||(connection.authorizedUntil??0)<=Date.now()){await sharedPresence.remove(connection,channel);return;}
      realtimeEngine.presenceManager.track(connection.projectId, connection.environmentId, channel, connection.id, connection.userId || 'service', state);
      this.send(connection.socket,{type:'presence_state',channel,ref:message.ref,state:config.testMode?realtimeEngine.presenceManager.getPresenceState(connection.projectId,connection.environmentId,channel):await sharedPresence.sync(connection,channel)});
      realtimeEngine.logAudit('realtime.presence_join', { organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId, userId: connection.userId, metadata: { channel } });
    } else if (message.event === 'untrack') {
      await sharedPresence.remove(connection,channel);
      realtimeEngine.presenceManager.untrack(connection.projectId, connection.environmentId, channel, connection.id);
      this.send(connection.socket,{type:'presence_state',channel,ref:message.ref,state:config.testMode?realtimeEngine.presenceManager.getPresenceState(connection.projectId,connection.environmentId,channel):await sharedPresence.sync(connection,channel)});
      realtimeEngine.logAudit('realtime.presence_leave', { organizationId: connection.organizationId, projectId: connection.projectId, environmentId: connection.environmentId, userId: connection.userId, metadata: { channel } });
    } else {
      if(config.testMode)realtimeEngine.presenceManager.sync(connection.projectId, connection.environmentId, channel, connection.id);
      else this.send(connection.socket,{type:'presence_state',channel,ref:message.ref,state:await sharedPresence.sync(connection,channel)});
    }
  }

  private send(socket: WebSocket, message: RealtimeServerMessage): void {
    if(socket.readyState!==WebSocket.OPEN)return;
    const payload=JSON.stringify(message);
    if(socket.bufferedAmount+Buffer.byteLength(payload)>1024*1024){socket.terminate();return;}
    socket.send(payload,error=>{if(error)socket.terminate();});
  }

  private sendError(socket: WebSocket, code: string, message: string): void {
    this.send(socket, { type: 'error', error: { code, message }, timestamp: new Date().toISOString() });
  }

  public close(): void {
    if(this.leaseTimer)clearInterval(this.leaseTimer);
    this.leaseTimer=null;
    this.credentials.clear();this.checking.clear();this.replayStates.clear();
    this.wss?.close();
    this.wss = null;
  }
}

export const realtimeWebSocketServer = new RealtimeWebSocketServer();
