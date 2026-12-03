'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const cli=path.resolve(__dirname,'../docs/native-qa/compare-population-profiles.cjs');
const {validateProfile,comparison}=require(cli);
function fixture(){
 const scenarios=[];
 for(const candidates of [128,256,512,1024,2048])for(const kind of ['distribution','density','collider','peer','spacing','combined']){
  const filters=kind==='distribution'?[]:kind==='combined'?['collider','peer','density','spacing']:[kind];
  const byReason={accepted:candidates-filters.length,surface:0,collider:0,peer:0,exclusion:0,density:0,spacing:0};
  let remain=candidates;
  const stages=[['dist',0,candidates,0]];
  for(const k of filters){byReason[k]++;stages.push([k,remain,remain-1,1]);remain--;}
  stages.push(['prefab',remain,remain,0],['output',remain,remain,0]);
  const nodes=stages.length+1,metrics={},latency={};
  for(const m of ['cold','coldTrace','warm','warmTrace','prefabEdit','reportCsv']){
   latency[m]={samples:12,minMs:1,medianMs:2,p95Ms:3,maxMs:4};
   if(m!=='reportCsv'){const computed=m.startsWith('cold')?nodes:m==='prefabEdit'?2:0;metrics[m]={computed,reused:nodes-computed,nodes};}
  }
  scenarios.push({kind,candidates,obstacles:filters.includes('collider')?64:0,peers:filters.includes('peer')?512:0,accepted:remain,rejected:candidates-remain,byReason,stages,csvSha256:'a'.repeat(64),metrics,latency});
 }
 return {schema:'cocos-splines/population-profile/v1',environment:'node-headless-not-native-cocos',nativeAcceptance:'NOT_CERTIFIED',node:'v22.0.0',platform:'linux',arch:'x64',commit:'a'.repeat(40),generatedAt:'2026-12-03T00:00:00Z',samples:12,warmup:3,scenarios};
}
const clone=x=>JSON.parse(JSON.stringify(x));
const a=fixture(),b=clone(a);b.commit='b'.repeat(40);b.scenarios.reverse();
assert.equal(validateProfile(a).rows.size,30);
let r=comparison(a,b);assert.equal(r.status,'reported-parity-match');assert.equal(r.totals.matched,30);
b.scenarios[0].latency.coldTrace={samples:12,minMs:4,medianMs:5,p95Ms:6,maxMs:7};
r=comparison(a,b);assert.equal(r.status,'reported-parity-match');assert.equal(r.scenarios.at(-1).latency.coldTrace.medianRatio,.4);
b.scenarios[0].csvSha256='b'.repeat(64);r=comparison(a,b);assert.equal(r.status,'parity-mismatch');assert.deepEqual(r.issues[0].fields,['csvSha256']);
const drift=clone(a),d=drift.scenarios.find(s=>s.kind==='combined');
d.stages[1][2]--;d.stages[1][3]++;for(let i=2;i<d.stages.length;i++){d.stages[i][1]--;d.stages[i][2]--;}d.accepted--;d.rejected++;d.byReason.accepted--;d.byReason.collider++;
assert.deepEqual(comparison(a,drift).issues[0].fields,['accepted','rejected','byReason','stages']);
const mismatch=clone(a);mismatch.platform='win32';assert.equal(comparison(a,mismatch).matchingTimingMetadata,false);
for(const mutate of [p=>p.scenarios.pop(),p=>p.scenarios[0]=p.scenarios[1],p=>p.scenarios[0].stages[0][2]--,p=>p.scenarios[0].metrics.warm.computed=1,p=>p.scenarios[0].latency.cold.medianMs=NaN,p=>p.scenarios[0].byReason.peer=1,p=>p.scenarios[0].csvSha256='bad',p=>p.nativeAcceptance='PASS']){
 const v=clone(a);mutate(v);assert.throws(()=>validateProfile(v));
}
const zero=clone(a);zero.scenarios[0].latency.cold={samples:12,minMs:0,medianMs:0,p95Ms:0,maxMs:0};
assert.equal(comparison(a,zero).scenarios[0].latency.cold.medianRatio,null);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pop-compare-'));
try{
 const p=path.join(dir,'a.json'),q=path.join(dir,'b.json'),o=path.join(dir,'out.json');
 fs.writeFileSync(p,JSON.stringify(a));fs.writeFileSync(q,JSON.stringify(b));
 const run=(...args)=>cp.spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
 assert.equal(run(p,q,o).status,1);assert.equal(JSON.parse(fs.readFileSync(o,'utf8')).inputSha256.before.length,64);
 assert.equal(run(p,q,o).status,2);assert.equal(run(p,p,path.join(dir,'same.json')).status,0);
 fs.writeFileSync(q,'{}');assert.equal(run(p,q,path.join(dir,'bad.json')).status,2);
 console.log('POPULATION PROFILE COMPARISON PASS: matrix, parity, timing separation, malformed evidence and CLI; NOT_CERTIFIED.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
