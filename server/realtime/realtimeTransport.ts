import { randomUUID } from 'node:crypto';
import { logger } from '../logger';
import { redisClient } from '../redis';
import { RealtimeCdcEvent } from './types';

/**
 * RealtimeTransport provides an abstraction for cross-instance event delivery.
 * In single-instance mode, it's a no-op passthrough.
 * In multi-instance mode, it uses Redis Pub/Sub to broadcast events to all instances.
 */
export interface ScopedBroadcast {
  organizationId: string;
  projectId: string;
  environmentId: string;
  channel: string;
  event: string;
  payload: unknown;
  senderConnectionId: string;
}
const broadcastTopic='brisabase:realtime:broadcast:v1';
function validBroadcast(value:unknown):value is ScopedBroadcast & {source:string} {
  if(typeof value!=='object'||value===null||Array.isArray(value))return false;
  const v=value as Record<string,unknown>;
  return ['organizationId','projectId','environmentId','senderConnectionId','source'].every(key=>{
    const item=v[key];return typeof item==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(item);
  }) && typeof v.channel==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v.channel)
     && typeof v.event==='string'&&Buffer.byteLength(v.event,'utf8')>0&&Buffer.byteLength(v.event,'utf8')<=128
     && Buffer.byteLength(JSON.stringify(v.payload??null),'utf8')<=64*1024;
}
export class RealtimeTransport {
  private readonly source=randomUUID();
  private initialized = false;
  private redisAvailable = false;

  public async init(onRemoteEvent: (event: RealtimeCdcEvent) => Promise<void>, onBroadcast?: (event:ScopedBroadcast)=>void): Promise<void> {
    this.initialized = true;
    const redisHealth = await redisClient.healthCheck();
    this.redisAvailable = redisHealth.connected;
    if (this.redisAvailable) {
      await redisClient.subscribe('brisabase:realtime:events', (value) => {
        if(this.initialized)void onRemoteEvent(value as RealtimeCdcEvent).catch(()=>logger.warn('Remote Realtime CDC delivery failed.'));
      });
      if(onBroadcast)await redisClient.subscribe(broadcastTopic,value=>{
        if(this.initialized&&validBroadcast(value)&&value.source!==this.source)onBroadcast(value);
      });
      logger.info('RealtimeTransport initialized with Redis Pub/Sub (multi-instance ready)');
    } else {
      logger.warn('RealtimeTransport could not initialize Redis Pub/Sub.');
    }
  }

  public async publish(event: RealtimeCdcEvent): Promise<void> {
    if (!this.initialized) return;
    if (!this.redisAvailable) return; // Single instance: no cross-instance delivery needed

    try {
      await redisClient.publish('brisabase:realtime:events', event);
    } catch (err) {
      logger.error('Erro ao publicar evento no Redis transport:', err);
    }
  }

  public async publishBroadcast(event:ScopedBroadcast):Promise<boolean>{
    if(!this.initialized||!this.redisAvailable)return false;
    const envelope={...event,source:this.source};
    if(!validBroadcast(envelope))return false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      await Promise.race([
        redisClient.publishReady(broadcastTopic,envelope),
        new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Broadcast transport timed out.')),1000);})
      ]);
      return true;
    }catch{
      return false;
    }finally{if(timer!==undefined)clearTimeout(timer);}
  }

  public async close(): Promise<void> {
    this.initialized = false;
  }
}
