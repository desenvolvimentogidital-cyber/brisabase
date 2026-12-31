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
    // Report only rule IDs, severity and repository-relative locations.
    // Never print raw SARIF messages, source snippets, URLs or environment.
    const sourceRoot=process.env.GITHUB_WORKSPACE||process.cwd();
    for(const result of run.results){
      const ruleId=result.ruleId||run.tool.driver.rules?.[result.ruleIndex]?.id||'unknown';
      const locations=(result.locations||[]).map(location=>{
        const physical=location.physicalLocation||{};
        const artifact=physical.artifactLocation||{};
        const raw=artifact.uri||run.artifacts?.[artifact.index]?.location?.uri||'';
        let relative=raw;
        if(relative.startsWith('file://'))relative=relative.slice(7);
        if(path.isAbsolute(relative))relative=path.relative(sourceRoot,relative);
        const safe=/^[A-Za-z0-9_.@/+ -]{1,512}$/.test(relative)&&!relative.split('/').includes('..')&&!path.isAbsolute(relative)?relative:'[non-repository location]';
        return {file:safe,line:physical.region?.startLine||null,column:physical.region?.startColumn||null};
      });
      console.log(JSON.stringify({gate:'e01-codeql-finding',ruleId:String(ruleId).replace(/[^A-Za-z0-9_.\/-]/g,'?').slice(0,160),level:['error','warning','note','none'].includes(result.level)?result.level:'unspecified',locations}));
    }
  }
}
assert.ok(runs>0);
console.log(JSON.stringify({gate:'e01-codeql-local',files:files.length,runs,results,artifacts}));
assert.equal(results,0,'CodeQL findings require review; do not promote');
