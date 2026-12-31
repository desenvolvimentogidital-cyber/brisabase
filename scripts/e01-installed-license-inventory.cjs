// Inventory only: records actual installed license/notice filenames and hashes.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8'));
const results=[];let missing=0,notInstalled=0;
for(const [name,entry] of Object.entries(lock.packages)){
  if(!name)continue;
  if(!fs.existsSync(path.join(name,'package.json'))){notInstalled++;continue;}
  const files=fs.readdirSync(name,{withFileTypes:true}).filter(x=>x.isFile()&&/^(licen[cs]e|copying|notice|copyright)([._-]|$)/i.test(x.name)).map(x=>({file:x.name,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(name,x.name))).digest('hex')}));
  if(!files.length)missing++;
  results.push({name,version:entry.version,declared:entry.license||null,files});
}
console.log(JSON.stringify({gate:'e01-installed-license-inventory',lockEntries:Object.keys(lock.packages).length-1,installed:results.length,notInstalled,withoutTopLevelLicenseFile:missing,reviewRequired:results.filter(x=>!x.files.length||!x.declared||/LGPL|MPL|CC-BY|GPL/.test(x.declared)),scope:'Installed npm package license/notice filenames and hashes only; no distribution compliance or Docker OS/image license conclusion.'}));
