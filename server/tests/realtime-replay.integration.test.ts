import assert from 'node:assert/strict';
import {readRestartFixture} from './restartFixture';
import {WebSocket} from 'ws';
async function main(){
  const base=String(process.env.BRISABASE_API_URL||'');assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const f=await readRestartFixture(process.env.BRISABASE_STORAGE_RESTART_FIXTURE!);
  const sockets:WebSocket[]=[];
  async function connect(){
    const ws=new WebSocket(base.replace(/^http/,'ws')+'/realtime/v1/websocket');sockets.push(ws);
    await new Promise<void>((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
    const request=(frame:any,predicate:(m:any)=>boolean)=>new Promise<any>((resolve,reject)=>{
      const timer=setTimeout(()=>{ws.off('message',on);reject(Error('Realtime timeout '+frame.type));},12000);
      const on=(raw:any)=>{const m=JSON.parse(raw.toString());if(predicate(m)){clearTimeout(timer);ws.off('message',on);resolve(m);}else if(m.type==='error'){clearTimeout(timer);ws.off('message',on);reject(Error(m.error?.code||'protocol error'));}};
      ws.on('message',on);ws.send(JSON.stringify(frame));
    });
    await request({type:'connect',apiKey:f.apiKey,projectId:f.projectId,environmentId:f.environmentId},m=>m.type==='connected'&&m.payload?.connectionId);
    return {ws,request};
  }
  try{
    const clients=await Promise.all(Array.from({length:12},()=>connect()));
    for(const {request} of clients)await request({type:'join',channel:'private:service:recovery'},m=>m.type==='joined');
    const {request}=clients[0],channel='private:service:recovery';
    if(process.env.BRISABASE_REALTIME_REDIS_OUTAGE==='true'){
      // During the disposable Redis outage, a normal broadcast must fail closed,
      // but the bounded durable recovery path below must remain available.
      const ws=clients[0].ws;
      const denied=new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>{ws.off('message',on);reject(Error('Redis outage broadcast was not rejected promptly'));},5000);
        const on=(raw:WebSocket.RawData)=>{const m=JSON.parse(raw.toString());if(m.type==='error'){clearTimeout(timer);ws.off('message',on);if(m.error?.code==='MESSAGE_RATE_LIMITED')resolve();else reject(Error('Unexpected outage response '+m.error?.code));}};
        ws.on('message',on);
      });
      ws.send(JSON.stringify({type:'broadcast',channel,event:'outage-proof',payload:{test:true}}));
      await denied;
      console.log('E02-RT-B Redis outage: normal broadcast denied, durable recovery remains available: PASS');
    }
    await request({type:'subscribe',channel,schema:'public',table:f.table,event:'*',durable:true,cursor:'0'},m=>m.type==='subscribed');
    // A journal page can contain unrelated events in the same environment.
    // Walk pages to exhaustion without assuming a particular fixture order.
    let cursor='0',seen=0;
    const ids=new Set<string>();
    for(let page=0;page<=1250;page++){
      const batch=await request({type:'replay',channel,cursor},m=>m.type==='replay_batch');
      const again=await request({type:'replay',channel,cursor},m=>m.type==='replay_batch');
      assert.deepEqual(again.payload,batch.payload,'An unacknowledged batch must be repeatable.');
      for(const event of batch.payload.events){
        assert.ok(!ids.has(event.eventId),'Acknowledged events must not reappear.');
        ids.add(event.eventId);
        if(event.payload.new?.id==='replay-before-restart')seen++;
      }
      const next=String(batch.payload.cursor);
      assert.ok(BigInt(next)>=BigInt(cursor));
      await request({type:'ack',channel,cursor:next},m=>m.type==='acked');
      if(next===cursor)break;
      cursor=next;
      assert.ok(page<1250,'Replay exceeded the bounded journal.');
    }
    assert.equal(seen,1,'The persisted pre-restart event must be delivered exactly once across acknowledged pages.');
    console.log('Realtime durable replay: 12 concurrent connections, persisted event after restart, repeat before ACK and no replay after ACK: PASS');
  }finally{for(const ws of sockets)ws.terminate();}
}
main().catch(e=>{console.error(e instanceof Error?e.message:String(e));process.exitCode=1;});
