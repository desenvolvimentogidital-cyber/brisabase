// Inventory only: records actual installed license/notice filenames and hashes.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8'));
const results=[];let missing=0,notInstalled=0;
const namePattern=/^(licen[cs]e|copying|notice|copyright)([._-]|$)/i;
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
      else if(item.isFile()&&namePattern.test(item.name)&&fs.statSync(full).size<=4*1024*1024)files.push({file:path.relative(root,full),sha256:crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex')});
    }
  }
  walk(root,0);return {files,truncated};
}
for(const [name,entry] of Object.entries(lock.packages)){
  if(!name)continue;
  if(!fs.existsSync(path.join(name,'package.json'))){notInstalled++;continue;}
  const files=fs.readdirSync(name,{withFileTypes:true}).filter(x=>x.isFile()&&/^(licen[cs]e|copying|notice|copyright)([._-]|$)/i.test(x.name)).map(x=>({file:x.name,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(name,x.name))).digest('hex')}));
  if(!files.length)missing++;
  const fallback=files.length?{files:[],truncated:false}:nestedEvidence(name);
  results.push({name,version:entry.version,declared:entry.license||null,files,nestedFiles:fallback.files,searchTruncated:fallback.truncated});
}
console.log(JSON.stringify({gate:'e01-installed-license-inventory',lockEntries:Object.keys(lock.packages).length-1,installed:results.length,notInstalled,withoutTopLevelLicenseFile:missing,withoutLocatedLicenseFile:results.filter(x=>!x.files.length&&!x.nestedFiles.length).length,reviewRequired:results.filter(x=>!x.files.length||!x.declared||/LGPL|MPL|CC-BY|GPL/.test(x.declared)),scope:'Installed npm package top-level/bounded nested license and notice filenames and hashes only; no distribution compliance or Docker OS/image license conclusion.'}));
