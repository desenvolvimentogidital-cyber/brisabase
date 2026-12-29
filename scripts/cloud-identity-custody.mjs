// Host-side identity custody. No network, API, tenant-controlled path or
// key material in logs. The wrapping key must be backed up independently.
import {createCipheriv,createDecipheriv,createHash,createPrivateKey,X509Certificate,randomBytes} from 'node:crypto';
import {constants,openSync,closeSync,fstatSync,lstatSync,realpathSync,readSync,writeFileSync,fsyncSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/,pin=/^[a-f0-9]{64}$/;
function parent(path){
  if(typeof path!=='string'||!path.startsWith('/')||resolve(path)!==path)throw new Error('Absolute normalized custody path required.');
  const dir=dirname(path),s=lstatSync(dir);
  if(realpathSync(dir)!==dir||!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)!==0)throw new Error('Private custody directory required.');
  return dir;
}
function read(path,max){
  parent(path);let fd;
  try{
    fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const s=fstatSync(fd);
    if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o077)!==0||s.nlink!==1||s.size<1||s.size>max)throw new Error('Unsafe custody file.');
    const b=Buffer.alloc(max+1);let n=0;
    while(n<b.length){const k=readSync(fd,b,n,b.length-n,null);if(!k)break;n+=k;}
    if(n>max)throw new Error('Custody file too large.');
    return b.subarray(0,n);
  }finally{if(fd!==undefined)closeSync(fd);}
}
function scope(value){
  if(!value||Object.keys(value).sort().join(',')!=='fingerprint,generation,lease,role,workload'||!uuid.test(value.workload)||!uuid.test(value.lease)||!['service','gateway'].includes(value.role)||!Number.isSafeInteger(value.generation)||value.generation<1||!pin.test(value.fingerprint))throw new Error('Invalid identity scope.');
  return Buffer.from(JSON.stringify([1,value.workload,value.lease,value.role,value.generation,value.fingerprint]));
}
function validate(pair,context){
  if(!pair||Object.keys(pair).sort().join(',')!=='cert,key'||typeof pair.cert!=='string'||typeof pair.key!=='string'||Buffer.byteLength(pair.cert)>16384||Buffer.byteLength(pair.key)>16384)throw new Error('Invalid certificate pair.');
  const cert=new X509Certificate(pair.cert);
  if(createHash('sha256').update(cert.raw).digest('hex')!==context.fingerprint||!cert.checkPrivateKey(createPrivateKey(pair.key))||Date.parse(cert.validFrom)>Date.now()||Date.parse(cert.validTo)<=Date.now())throw new Error('Identity not authorized or expired.');
  return pair;
}
function key(path){const k=read(path,32);if(k.length!==32){k.fill(0);throw new Error('Invalid wrapping key.');}return k;}
function persist(path,buffer){
  const dir=parent(path);let fd;
  try{fd=openSync(path,'wx',0o600);writeFileSync(fd,buffer);fsyncSync(fd);}finally{if(fd!==undefined)closeSync(fd);}
  const d=openSync(dir,'r');try{fsyncSync(d);}finally{closeSync(d);}
}
export function sealIdentity({file,keyFile,context,pair}){
  if(file===keyFile)throw new Error('Separate wrapping key required.');
  const aad=scope(context);validate(pair,context);
  const secret=key(keyFile),plain=Buffer.from(JSON.stringify(pair)),iv=randomBytes(12);
  try{
    const cipher=createCipheriv('aes-256-gcm',secret,iv);
    cipher.setAAD(aad);
    const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
    // Fixed binary envelope: version, nonce, authentication tag, ciphertext.
    persist(file,Buffer.concat([Buffer.from([1]),iv,cipher.getAuthTag(),encrypted]));
  }finally{plain.fill(0);secret.fill(0);}
}
export function restoreIdentity({file,keyFile,context}){
  if(file===keyFile)throw new Error('Separate wrapping key required.');
  const aad=scope(context),envelope=read(file,65536),secret=key(keyFile);let plain;
  try{
    if(envelope.length<30||envelope[0]!==1)throw new Error('Invalid envelope.');
    const decipher=createDecipheriv('aes-256-gcm',secret,envelope.subarray(1,13));
    decipher.setAAD(aad);decipher.setAuthTag(envelope.subarray(13,29));
    plain=Buffer.concat([decipher.update(envelope.subarray(29)),decipher.final()]);
    return validate(JSON.parse(plain.toString('utf8')),context);
  }catch{throw new Error('Identity restoration denied: authentication, scope or validity failed.');}
  finally{secret.fill(0);if(plain)plain.fill(0);}
}
