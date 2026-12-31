const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const dir=process.argv[2];
assert.ok(dir,'SARIF directory required');
const files=fs.readdirSync(dir).filter(f=>f.endsWith('.sarif'));
assert.ok(files.length>0,'CodeQL must produce SARIF');
let runs=0,results=0,artifacts=0;
for(const file of files){
  const sarif=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
  assert.ok(Array.isArray(sarif.runs)&&sarif.runs.length>0,'SARIF runs required');
  for(const run of sarif.runs){
    assert.ok(/codeql/i.test(run.tool?.driver?.name||''),'Expected CodeQL SARIF');
    assert.ok(Array.isArray(run.results),'Missing SARIF results');
    runs++;results+=run.results.length;artifacts+=(run.artifacts||[]).length;
  }
}
assert.ok(runs>0);
console.log(JSON.stringify({gate:'e01-codeql-local',files:files.length,runs,results,artifacts}));
assert.equal(results,0,'CodeQL findings require review; do not promote');
