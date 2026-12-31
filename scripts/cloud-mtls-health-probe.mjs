// CI-only in-container health probe. Trust and destination come from the same
// read-only map as the gateway; no arbitrary URL or credential arguments.
import {openSync,readSync,fstatSync,closeSync,constants} from 'node:fs';
import {isIPv4} from 'node:net';
import {request} from 'node:https';
import {checkServerIdentity} from 'node:tls';
import {createHash,X509Certificate} from 'node:crypto';
import {rotatingClient} from './cloud-scoped-gateway.mjs';
const key=process.argv[2];
if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(key||''))process.exit(1);
function readMap(){
  const fd=openSync('/operator/releases.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=fstatSync(fd),limit=512*1024;
    if(!stat.isFile()||stat.size>limit)throw new Error('Invalid operator map.');
    const bytes=Buffer.alloc(limit+1);let n=0;
    while(n<bytes.length){const count=readSync(fd,bytes,n,bytes.length-n,null);if(!count)break;n+=count;}
    if(n!==stat.size||n>limit)throw new Error('Operator map changed.');
    const map=JSON.parse(bytes.subarray(0,n).toString('utf8'));
    if(!map||typeof map!=='object'||Array.isArray(map)||Object.keys(map).length>16)throw new Error('Invalid operator map.');
    return map;
  }finally{closeSync(fd);}
}
const map=readMap();
if(!Object.hasOwn(map,key))process.exit(1);
const t=map[key],tls=t?.tls;
if(!t||typeof t.host!=='string'||!isIPv4(t.host)||!Number.isInteger(t.port)||t.port<1024||t.port>65535)throw new Error('Invalid probe target.');
const [a,b]=t.host.split('.').map(Number);
if(!(a===10||(a===172&&b>=16&&b<=31)||(a===192&&b===168)))throw new Error('Probe target must be private.');
if(!tls||typeof tls.ca!=='string'||tls.ca.length>16384||typeof tls.servername!=='string'||!/^release-[a-z0-9-]{1,63}\\.internal$/.test(tls.servername)||typeof tls.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(tls.fingerprint))throw new Error('Invalid probe TLS policy.');
new X509Certificate(tls.ca);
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
