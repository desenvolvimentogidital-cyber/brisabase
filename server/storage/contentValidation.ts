import path from 'node:path';
import {open} from 'node:fs/promises';
// Bounded signature checks, not malware scanning or full document parsing.
const types:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif',pdf:'application/pdf'};
function invalid():never{throw Object.assign(new Error('File content does not match its declared type.'),{code:'INVALID_FILE_CONTENT'});}
export function assertStorageContent(name:unknown,mime:unknown,size:unknown,head:unknown,tail:unknown):void{
 if(typeof name!=='string'||typeof mime!=='string'||typeof size!=='number')invalid();
 if(typeof head!=='object'||typeof tail!=='object')invalid();
 if(!Buffer.isBuffer(head)||!Buffer.isBuffer(tail))invalid();
 const headBytes=Buffer.byteLength(head);
 if(!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(mime)||!Number.isSafeInteger(size)||size<0)invalid();
 const ext=path.posix.extname(name).slice(1).toLowerCase(),declared=mime.toLowerCase(),expected=Object.hasOwn(types,ext)?types[ext]:undefined;
 if(expected&&expected!==declared)invalid();
 const begins=(hex:string)=>head.subarray(0,hex.length/2).equals(Buffer.from(hex,'hex'));
 const ends=(hex:string)=>tail.subarray(-hex.length/2).equals(Buffer.from(hex,'hex'));
 switch(declared){
 case'image/png':if(size<45||!begins('89504e470d0a1a0a')||head.toString('ascii',12,16)!=='IHDR'||!ends('0000000049454e44ae426082'))invalid();break;
 case'image/jpeg':if(size<4||!begins('ffd8ff')||!ends('ffd9'))invalid();break;
 case'image/gif':if(size<14||!['GIF87a','GIF89a'].includes(head.toString('ascii',0,6))||!ends('3b'))invalid();break;
 case'image/webp':if(size<20||headBytes<16||head.toString('ascii',0,4)!=='RIFF'||head.readUInt32LE(4)!==size-8||head.toString('ascii',8,12)!=='WEBP'||!['VP8 ','VP8L','VP8X'].includes(head.toString('ascii',12,16)))invalid();break;
 case'image/avif':{
 if(headBytes<16||head.toString('ascii',4,8)!=='ftyp')invalid();
 const box=head.readUInt32BE(0);if(box<16||box>headBytes||box>size)invalid();
 const brands=[head.toString('ascii',8,12)];for(let i=16;i+4<=box;i+=4)brands.push(head.toString('ascii',i,i+4));
 if(!brands.some(b=>b==='avif'||b==='avis'))invalid();break;
 }
 case'application/pdf':if(size<12||!begins('255044462d')||!tail.toString('latin1').trimEnd().endsWith('%%EOF'))invalid();break;
 }
}
export function assertStorageBuffer(name:unknown,mime:unknown,content:unknown):void{
 if(typeof name!=='string'||typeof mime!=='string')invalid();
 if(typeof content!=='object')invalid();
 if(!Buffer.isBuffer(content))invalid();
 // Measure binary data using the native byte-length API, not a polymorphic property.
 const size=Buffer.byteLength(content);
 assertStorageContent(name,mime,size,content.subarray(0,4096),content.subarray(-4096));
}
export async function assertStorageFile(name:string,mime:string,file:string,size:number):Promise<void>{
 if(typeof name!=='string'||typeof mime!=='string'||typeof file!=='string'||typeof size!=='number'||!Number.isSafeInteger(size)||size<0)invalid();
 const handle=await open(file,'r');
 try{
 if((await handle.stat()).size!==size)invalid();
 const length=Math.min(size,4096),head=Buffer.alloc(length),tail=Buffer.alloc(length);
 const h=await handle.read(head,0,length,0),t=await handle.read(tail,0,length,size-length);
 if(h.bytesRead!==length||t.bytesRead!==length)invalid();
 assertStorageContent(name,mime,size,head,tail);
 }finally{await handle.close();}
}
