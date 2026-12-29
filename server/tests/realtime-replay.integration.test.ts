import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {WebSocket} from 'ws';
async function main(){
  const base=String(process.env.BRISABASE_API_URL||'');assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const f=JSON.parse(await readFile(process.env.BRISABASE_STORAGE_RESTART_FIXTURE!,'utf8'));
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
    await request({type:'subscribe',channel,schema:'public',table:f.table,event:'*',durable:true,cursor:'0'},m=>m.type==='subscribed');
    const batch=await request({type:'replay',channel,cursor:'0'},m=>m.type==='replay_batch');
    const again=await request({type:'replay',channel,cursor:'0'},m=>m.type==='replay_batch');
    assert.deepEqual(again.payload,batch.payload);
    assert.ok(batch.payload.events.some((m:any)=>m.payload.new?.id==='replay-before-restart'));
    await request({type:'ack',channel,cursor:batch.payload.cursor},m=>m.type==='acked');
    const next=await request({type:'replay',channel,cursor:batch.payload.cursor},m=>m.type==='replay_batch');
    assert.ok(!next.payload.events.some((m:any)=>m.payload.new?.id==='replay-before-restart'));
    console.log('Realtime durable replay: 12 concurrent connections, persisted event after restart, repeat before ACK and no replay after ACK: PASS');
  }finally{for(const ws of sockets)ws.terminate();}
}
main().catch(e=>{console.error(e instanceof Error?e.message:String(e));process.exitCode=1;});
