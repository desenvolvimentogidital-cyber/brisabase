// CI-only in-container health probe. Trust and destination come from the same
// read-only map as the gateway; no arbitrary URL or credential arguments.
import {readFileSync} from 'node:fs';
import {request} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {createHash} from 'node:crypto';
import {rotatingClient} from './cloud-scoped-gateway.mjs';
const key=process.argv[2];
if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(key||''))process.exit(1);
const map=JSON.parse(readFileSync('/operator/releases.json','utf8'));
if(!Object.hasOwn(map,key))process.exit(1);
const t=map[key],tls=t.tls;
const bundle=rotatingClient('/client/identity.json','/operator/client-policy.json')();
const q=request({hostname:t.host,port:t.port,path:'/health',method:'GET',agent:false,ca:tls.ca,servername:tls.servername,cert:bundle.cert,key:bundle.key,rejectUnauthorized:true,minVersion:'TLSv1.2',checkServerIdentity:(_host,c)=>{
  const e=checkServerIdentity(tls.servername,c);if(e)return e;
  if(!c.raw||createHash('sha256').update(c.raw).digest('hex')!==tls.fingerprint)return new Error('Invalid peer');
}},res=>{
  let n=0;res.on('data',c=>{n+=c.length;if(n>4096)res.destroy();});
  res.on('error',()=>process.exit(1));res.on('end',()=>{console.log(JSON.stringify({status:res.statusCode,host:t.host,port:t.port,fingerprint:tls.fingerprint}));});
});
const timer=setTimeout(()=>q.destroy(new Error('Timeout')),2200);
q.on('close',()=>clearTimeout(timer));q.on('error',()=>process.exit(1));q.end();
