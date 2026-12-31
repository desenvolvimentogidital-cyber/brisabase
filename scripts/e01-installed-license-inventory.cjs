// Inventory only: records actual installed license/notice filenames and hashes.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8'));
const results=[];let missing=0,notInstalled=0;
const namePattern=/^(licen[cs]e|copying|notice|copyright)([._-]|$)/i;
const MAX_LICENSE_BYTES=4*1024*1024;
// Open once without following a final symlink. Both metadata and bytes use
// the same descriptor; read at most the checked size plus one byte.
function licenseDigest(full){
  if(typeof fs.constants.O_NOFOLLOW!=='number')throw new Error('O_NOFOLLOW required for license inventory');
  const fd=fs.openSync(full,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.size>MAX_LICENSE_BYTES)return null;
    const buffer=Buffer.alloc(stat.size+1);
    let used=0;
    while(used<buffer.length){
      const count=fs.readSync(fd,buffer,used,buffer.length-used,null);
      if(count===0)break;
      used+=count;
    }
    if(used!==stat.size)throw new Error('License file changed size during inventory');
    return crypto.createHash('sha256').update(buffer.subarray(0,used)).digest('hex');
  }finally{fs.closeSync(fd);}
}
// Look inside the same package, not other dependencies or symlink targets.
// Bounded traversal makes missing/truncated evidence visible, not implicitly accepted.
function nestedEvidence(root){
  let visited=0,truncated=false;const files=[];
  function walk(dir,depth){
    if(depth>4){truncated=true;return;}
    for(const item of fs.readdirSync(dir,{withFileTypes:true})){
      if(++visited>4000){truncated=true;return;}
      const full=path.join(dir,item.name);
      if(item.isSymbolicLink()||item.name==='node_modules'||item.name==='.git')continue;
      if(item.isDirectory()){walk(full,depth+1);if(visited>4000)return;}
      else if(item.isFile()&&namePattern.test(item.name)){
        const sha256=licenseDigest(full);
        if(sha256===null)truncated=true;
        else files.push({file:path.relative(root,full),sha256});
      }
    }
  }
  walk(root,0);return {files,truncated};
}
for(const [name,entry] of Object.entries(lock.packages)){
  if(!name)continue;
  if(!fs.existsSync(path.join(name,'package.json'))){notInstalled++;continue;}
  const files=[];let topLevelTruncated=false;
  for(const item of fs.readdirSync(name,{withFileTypes:true})){
    if(!item.isFile()||!namePattern.test(item.name))continue;
    const sha256=licenseDigest(path.join(name,item.name));
    if(sha256===null)topLevelTruncated=true;
    else files.push({file:item.name,sha256});
  }
  if(!files.length)missing++;
  const fallback=files.length?{files:[],truncated:false}:nestedEvidence(name);
  results.push({name,version:entry.version,declared:entry.license||null,files,nestedFiles:fallback.files,searchTruncated:topLevelTruncated||fallback.truncated});
}
console.log(JSON.stringify({gate:'e01-installed-license-inventory',lockEntries:Object.keys(lock.packages).length-1,installed:results.length,notInstalled,withoutTopLevelLicenseFile:missing,withoutLocatedLicenseFile:results.filter(x=>!x.files.length&&!x.nestedFiles.length).length,reviewRequired:results.filter(x=>!x.files.length||!x.declared||/LGPL|MPL|CC-BY|GPL/.test(x.declared)),scope:'Installed npm package top-level/bounded nested license and notice filenames and hashes only; no distribution compliance or Docker OS/image license conclusion.'}));
