import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { redisClient } from '../redis';
import { RealtimeRateLimiter } from '../realtime/rateLimiter';
import { RealtimeTransport } from '../realtime/realtimeTransport';
import { RealtimeBroadcastManager } from '../realtime/broadcastManager';
import { RealtimeConnectionManager } from '../realtime/connectionManager';
import { channelManager } from '../realtime/channelManager';

const scope=process.env.BRISABASE_RT_RATE_SCOPE || randomUUID();
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function run(){
  assert.equal(process.env.BRISABASE_RT_RATE_PROOF,'true','Explicit disposable qualification required.');
  const url=new URL(process.env.REDIS_URL || '');
  assert.equal(url.hostname,'127.0.0.1');
  const limiter=new RealtimeRateLimiter();
  limiter.setLimits({maxMessagesPerSecond:12,maxBroadcastsPerSecond:12});
  await redisClient.connect();
  try{
    if(process.argv[2]==='broadcast-worker'){
      assert.ok(process.send);
      const manager=new RealtimeConnectionManager(), broadcaster=new RealtimeBroadcastManager(), transport=new RealtimeTransport();
      broadcaster.setConnectionManager(manager);
      const seen:Record<string,unknown[]>={same:[],foreign:[],other:[],otherChannel:[],sender:[],otherOrg:[]};
      const add=(id:string,projectId:string,environmentId:string,channel:string,organizationId=scope)=>{
        manager.addConnection({id,organizationId,projectId,environmentId,role:'service',channels:new Set([channel]),subscriptions:new Map(),connectedAt:'',lastSeen:'',ip:'',userAgent:'',socket:{send:(payload:string)=>seen[id].push(JSON.parse(payload))},isAlive:true,bufferedMessages:0,authorizedUntil:Date.now()+20000});
        channelManager.joinChannel(projectId,environmentId,channel,id);
      };
      add('same',scope,'a','room');add('foreign','foreign','a','room');add('other',scope,'b','room');add('otherChannel',scope,'a','other');add('sender',scope,'a','room');add('otherOrg',scope,'a','room','foreign');
      await transport.init(async()=>{},event=>broadcaster.broadcast(event.projectId,event.environmentId,event.channel,event.event,event.payload,event.senderConnectionId,event.organizationId));
      const done=once(process,'message');
      process.send('ready');
      await done;
      await delay(600);
      assert.equal(seen.same.length,1);
      assert.deepEqual((seen.same[0] as {payload:unknown}).payload,{proof:'distributed'});
      for(const key of ['foreign','other','otherChannel','sender','otherOrg'])assert.equal(seen[key].length,0,key+' must receive nothing');
      await transport.close();await redisClient.close();
      await new Promise<void>((resolve,reject)=>process.send!('broadcast-pass',err=>err?reject(err):resolve()));
      process.disconnect();return;
    }
    if(process.argv[2]==='worker'){
      assert.ok(process.send);
      const go=once(process,'message');
      process.send('ready');
      await go;
      const results=await Promise.all(Array.from({length:12},async()=>Promise.all([
        limiter.checkMessageDistributed(scope,'a'),
        limiter.checkBroadcastDistributed(scope,'a'),
        limiter.checkMessageDistributed(scope,'b')
      ])));
      const counts=[0,0,0];
      for(const result of results)for(let i=0;i<3;i++)if(result[i].allowed)counts[i]++;
      await redisClient.close();
      await new Promise<void>((resolve,reject)=>process.send!(counts,err=>err?reject(err):resolve()));
      process.disconnect();
      return;
    }
    const workers=Array.from({length:2},()=>fork(process.argv[1],['worker'],{
      execArgv:['--import','tsx'],env:{...process.env,BRISABASE_RT_RATE_SCOPE:scope},
      stdio:['ignore','ignore','inherit','ipc']
    }));
    try{
      const exits=workers.map(w=>once(w,'exit'));
      const ready=workers.map(w=>once(w,'message'));
      for(const [message] of await Promise.all(ready))assert.equal(message,'ready');
      const replies=workers.map(w=>once(w,'message'));
      const started=Date.now();
      for(const w of workers)w.send('go');
      const received=await Promise.all(replies);
      assert.ok(Date.now()-started<1000,'Concurrent qualification must fit the actual one-second window.');
      const totals=[0,0,0];
      for(const [counts] of received){
        assert.ok(Array.isArray(counts)&&counts.length===3);
        for(let i=0;i<3;i++)totals[i]+=Number(counts[i]);
      }
      assert.deepEqual(totals,[12,12,12],'Two processes share one quota per scoped counter.');
      for(const [code,signal] of await Promise.all(exits)){assert.equal(code,0,'Rate worker must exit successfully.');assert.equal(signal,null);}
      await delay(1200);
      assert.equal((await limiter.checkMessageDistributed(scope,'a')).allowed,true);
      const orphan=`rate:realtime:message:${scope}:orphan`;
      await redisClient.set(orphan,12);
      assert.equal((await limiter.checkMessageDistributed(scope,'orphan')).allowed,false);
      await delay(1200);
      assert.equal((await limiter.checkMessageDistributed(scope,'orphan')).allowed,true,'Atomic increment repairs missing TTL.');
      const receiver=fork(process.argv[1],['broadcast-worker'],{execArgv:['--import','tsx'],env:{...process.env,BRISABASE_RT_RATE_SCOPE:scope},stdio:['ignore','ignore','inherit','ipc']});
      const transport=new RealtimeTransport();let echo=0;
      try{
        const receiverExit=once(receiver,'exit');
        const [readyMessage]=await once(receiver,'message');
        assert.equal(readyMessage,'ready');
        await transport.init(async()=>{},()=>{echo++;});
        const result=once(receiver,'message');
        assert.equal(await transport.publishBroadcast({organizationId:scope,projectId:scope,environmentId:'a',channel:'room',event:'proof',payload:{proof:'distributed'},senderConnectionId:'sender'}),true);
        assert.equal(await transport.publishBroadcast({organizationId:scope,projectId:scope,environmentId:'a',channel:'room',event:'x'.repeat(129),payload:{proof:'invalid'},senderConnectionId:'sender'}),false);
        receiver.send('verify');
        // Node's IPC message event supplies (message, sendHandle), even when
        // no handle is transferred. Assert the payload, not the argument tuple.
        const [reply]=await result;
        assert.equal(reply,'broadcast-pass');
        const [code,signal]=await receiverExit;
        assert.equal(code,0,'Broadcast worker must exit successfully.');
        assert.equal(signal,null);
        assert.equal(echo,0);
        console.log('E02-RT-C actual cache Pub/Sub between processes, scoped recipient fanout, sender/echo exclusion: PASS');
      }finally{if(receiver.connected)receiver.kill();await transport.close();}
      await redisClient.close();
      assert.equal((await limiter.checkMessageDistributed(scope,'a')).allowed,false);
      assert.equal((await limiter.checkBroadcastDistributed(scope,'a')).allowed,false);
      console.log('E02-RT-B shared atomic limits, separate scope/counter, missing TTL recovery and fail-closed: PASS');
    }finally{for(const w of workers)if(w.connected)w.kill();}
  }finally{await redisClient.close();}
}
const watchdog=setTimeout(()=>{console.error('Realtime distributed rate qualification timed out.');process.exit(1);},30000);
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>clearTimeout(watchdog));
