import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {readRestartFixture} from './restartFixture';
import {randomUUID} from 'node:crypto';
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function main(){
  const base=String(process.env.BRISABASE_API_URL||''),peer=String(process.env.BRISABASE_RT_PEER_URL||'');
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);assert.match(peer,/^http:\/\/127\.0\.0\.1:\d+$/);assert.notEqual(base,peer);
  const fixture=await readRestartFixture(process.env.BRISABASE_STORAGE_RESTART_FIXTURE!);
  const sockets:WebSocket[]=[];const channel='rt-proof-'+randomUUID();
  async function connect(url:string){
    const ws=new WebSocket(url.replace(/^http/,'ws')+'/realtime/v1/websocket');sockets.push(ws);
    await new Promise<void>((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
    const wait=(predicate:(m:any)=>boolean,ms=10000)=>new Promise<any>((resolve,reject)=>{
      const timer=setTimeout(()=>{ws.off('message',on);reject(Error('Realtime multi-runtime timeout'));},ms);
      const on=(raw:WebSocket.RawData)=>{const m=JSON.parse(raw.toString());if(predicate(m)){clearTimeout(timer);ws.off('message',on);resolve(m);}};
      ws.on('message',on);
    });
    const send=(frame:Record<string,unknown>)=>ws.send(JSON.stringify(frame));
    const request=(frame:Record<string,unknown>,predicate:(m:any)=>boolean)=>{const result=wait(predicate);send(frame);return result;};
    const connected=await request({type:'connect',apiKey:fixture.apiKey,projectId:fixture.projectId,environmentId:fixture.environmentId},m=>m.type==='connected'&&m.payload?.connectionId);
    return {ws,wait,send,request,id:connected.payload.connectionId as string};
  }
  try{
    const [a,b,isolated]=await Promise.all([connect(base),connect(peer),connect(peer)]);
    await Promise.all([a,b].map(c=>c.request({type:'join',channel},m=>m.type==='joined'&&m.channel===channel)));
    await isolated.request({type:'join',channel:channel+'-isolated'},m=>m.type==='joined');
    for(const client of [a,b]){
      for(const privateName of ['private:user:other','PRIVATE:USER:OTHER','private:custom:'+channel]){
        const forbidden=await client.request({type:'join',channel:privateName},m=>m.type==='error');
        assert.equal(forbidden.error.code,'FORBIDDEN');
        const subscription=await client.request({type:'subscribe',channel:privateName,schema:'public',table:fixture.table,event:'INSERT'},m=>m.type==='error');
        assert.equal(subscription.error.code,'FORBIDDEN');
        const broadcast=await client.request({type:'broadcast',channel:privateName,event:'proof',payload:{}},m=>m.type==='error');
        assert.equal(broadcast.error.code,'NOT_JOINED');
        const presence=await client.request({type:'presence',channel:privateName,event:'track',state:{}},m=>m.type==='error');
        assert.equal(presence.error.code,'NOT_JOINED');
      }
    }
    assert.match(fixture.apiKey,/^bb_srv_/,'Private service channel proof requires a disposable service key.');
    const serviceChannel='private:service:'+channel;
    await Promise.all([a,b].map(c=>c.request({type:'join',channel:serviceChannel},m=>m.type==='joined'&&m.channel===serviceChannel)));
    const serviceDelivery=b.wait(m=>m.type==='broadcast'&&m.channel===serviceChannel&&m.event==='private-proof');
    a.send({type:'broadcast',channel:serviceChannel,event:'private-proof',payload:{proof:true}});
    assert.deepEqual((await serviceDelivery).payload,{proof:true});
    await Promise.all([a,b].map(c=>c.request({type:'leave',channel:serviceChannel},m=>m.type==='left'&&m.channel===serviceChannel)));
    const aliasChannel=channel+'-alias';
    await a.request({type:'join',channel:aliasChannel},m=>m.type==='joined');
    const alias=aliasChannel.toUpperCase();
    const aliasJoin=await a.request({type:'join',channel:alias},m=>m.type==='error');
    assert.equal(aliasJoin.error.code,'CHANNEL_ALIAS_CONFLICT');
    const aliasSubscribe=await a.request({type:'subscribe',channel:alias,schema:'public',table:fixture.table,event:'INSERT'},m=>m.type==='error');
    assert.equal(aliasSubscribe.error.code,'CHANNEL_ALIAS_CONFLICT');
    await a.request({type:'leave',channel:aliasChannel},m=>m.type==='left');
    await a.request({type:'join',channel:alias},m=>m.type==='joined'&&m.channel===alias);
    await a.request({type:'leave',channel:alias},m=>m.type==='left');
    console.log('E02-RT private reserved channels and case alias membership: PASS');
    const bad=await a.request({type:'broadcast',channel,event:[],payload:{}},m=>m.type==='error');assert.equal(bad.error.code,'INVALID_BROADCAST_EVENT');
    const received=b.wait(m=>m.type==='broadcast'&&m.event==='proof');
    const leaked:unknown[]=[];
    const capture=(raw:WebSocket.RawData)=>{const m=JSON.parse(raw.toString());if(m.type==='broadcast'&&m.event==='proof')leaked.push(m);};
    isolated.ws.on('message',capture);a.ws.on('message',capture);
    a.send({type:'broadcast',channel,event:'proof',payload:{from:'first'}});
    assert.deepEqual((await received).payload,{from:'first'});
    await delay(500);assert.equal(leaked.length,0);
    const reverse=a.wait(m=>m.type==='broadcast'&&m.event==='reverse');
    b.send({type:'broadcast',channel,event:'reverse',payload:{from:'second'}});
    assert.deepEqual((await reverse).payload,{from:'second'});
    const invalid=await a.request({type:'presence',channel,event:'track',state:[]},m=>m.type==='error');assert.equal(invalid.error.code,'INVALID_PRESENCE_STATE');
    await a.request({type:'presence',channel,event:'track',state:{name:'first'}},m=>m.type==='presence_state'&&m.channel===channel);
    await b.request({type:'presence',channel,event:'track',state:{name:'second'}},m=>m.type==='presence_state'&&m.channel===channel);
    const sync=()=>b.request({type:'presence',channel,event:'sync'},m=>m.type==='presence_state'&&m.channel===channel);
    assert.deepEqual((await sync()).state.map((s:any)=>s.connectionId).sort(),[a.id,b.id].sort());
    a.ws.terminate();
    let states:any[]=[];
    for(let attempt=0;attempt<25;attempt++){states=(await sync()).state;if(states.every(s=>s.connectionId!==a.id))break;await delay(500);}
    assert.deepEqual(states.map(s=>s.connectionId),[b.id]);
    const again=await connect(base);await again.request({type:'join',channel},m=>m.type==='joined');
    await again.request({type:'presence',channel,event:'track',state:{name:'first-return'}},m=>m.type==='presence_state');
    assert.deepEqual((await sync()).state.map((s:any)=>s.connectionId).sort(),[again.id,b.id].sort());
    await again.request({type:'presence',channel,event:'untrack'},m=>m.type==='presence_state');
    assert.deepEqual((await sync()).state.map((s:any)=>s.connectionId),[b.id]);
    const limits=await Promise.all([connect(base),connect(peer)]);
    await Promise.all(limits.map(async client=>{
      for(let n=0;n<20;n++)await client.request({type:'join',channel:channel+'-'+n},m=>m.type==='joined');
      const excess=await client.request({type:'join',channel:channel+'-excess'},m=>m.type==='error');
      assert.equal(excess.error.code,'CHANNEL_LIMIT_EXCEEDED');
      // Leave one channel, then admission must become available again.
      await client.request({type:'leave',channel:channel+'-0'},m=>m.type==='left');
      await client.request({type:'join',channel:channel+'-excess'},m=>m.type==='joined');
    }));
    console.log('E02-RT consolidated two real runtimes: bidirectional broadcast, no echo, channel isolation, private user denial, presence sync/disconnect/reconnect and concurrent channel limits: PASS');
  }finally{for(const ws of sockets)ws.terminate();}
}
main().catch(error=>{console.error(error instanceof Error?error.message:String(error));process.exitCode=1;});
