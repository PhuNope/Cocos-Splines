'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const cli=path.resolve(__dirname,'../docs/native-qa/review-native-population.cjs');
const {CASES,MODES,PHASES,ENV,expectedFor,summarize,parseReport,inspectReport,reviewPopulation,template}=require(cli);
const clone=x=>JSON.parse(JSON.stringify(x));
function report(f,build,factor=1){
 const e=expectedFor(f),n=e.accepted;
 const zero={active:0,idle:0,created:0,reused:0,destroyed:0};
 const modes=MODES.map(mode=>{
  const preview=mode==='preview',pool=mode==='respawn-on';
  const samples=Array.from({length:3},(_,i)=>{
   const before=pool?{...zero,active:n,idle:n,created:2*n,reused:(i+1)*n}:{...zero};
   const calls={graphHost:+f.graph,graphEvaluate:+f.graph,ordinaryPrepare:+!f.graph,physics:e.raycasts,ordinaryDiagnostics:+(!f.graph&&preview),report:+preview,commit:+!preview};
   return {schema:'cocos-splines/population-operation-profile/v1',nativeAcceptance:'NOT_CERTIFIED',clock:'performance.now',valid:true,matched:true,
    operation:preview?'preview':'respawn',mode:f.graph?'graph':'ordinary',accepted:n,totalCandidates:preview?f.count:null,totalMs:(i+2)*factor*(pool?1:2),
    poolBefore:before,poolAfter:pool?{...before,reused:before.reused+n}:{...zero},
    phases:Object.fromEntries(PHASES.map(p=>[p,{calls:calls[p],elapsedMs:calls[p]?.1*factor:0}]))};
  });
  return {mode,samples,timing:summarize(samples.map(s=>s.totalMs)),phases:Object.fromEntries(PHASES.map(p=>[p,summarize(samples.map(s=>s.phases[p].elapsedMs))]))};
 });
 return {schema:'cocos-splines-native-population-probe-v1',nativeAcceptance:'NOT_CERTIFIED',status:'matched',reason:'',cleanupRequested:true,
  config:{count:f.count,graph:f.graph,workload:f.workload,buildSha:build,prefabUuid:'fixture-uuid',warmupCycles:3,sampleCycles:3,runLabel:f.id},
  expected:e,modes,scope:'Synchronous operation time; inclusive phases, no frame FPS, rendering or deferred destruction measurement.'};
}
const build='a'.repeat(40);
for(const f of CASES){const r=report(f,build);assert.deepEqual(inspectReport(r,f,build).issues,[]);assert.deepEqual(parseReport('[CocosSplinesNativePopulation] '+JSON.stringify(r)),r);}
const f=CASES[19],r=report(f,build);
assert.equal(r.expected.accepted,1024);assert.equal(r.expected.raycasts,2048);
for(const mutate of [x=>x.modes[0].samples[0].phases.physics.calls--,x=>x.modes[2].samples[1].poolBefore.reused++,x=>x.expected.accepted++,x=>x.modes[0].samples[0].matched=false,x=>x.config.buildSha='b'.repeat(40),x=>x.cleanupRequested=false]){
 const a=clone(r);mutate(a);assert(inspectReport(a,f,build).issues.length);
}
const bad=clone(r);bad.modes[0].timing.p95Ms=0;assert.throws(()=>inspectReport(bad,f,build),/timing/);
assert(inspectReport({schema:r.schema,nativeAcceptance:'NOT_CERTIFIED',status:'blocked',reason:'backend',cleanupRequested:false},f,build).issues.length);
assert.throws(()=>parseReport('[CocosSplinesNativePopulation] {}\n[CocosSplinesNativePopulation] {}'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'population-native-review-'));
try{
 const m=template();
 for(const side of ['baseline','candidate']){
  const g=m[side];g.build=(side==='baseline'?'a':'b').repeat(40);
  g.environment=Object.fromEntries(ENV.map(k=>[k,k==='prefabContentSha256'?'c'.repeat(64):'same']));
  for(const f of CASES){const file=side+'-'+f.id+'.json';g.cases[f.id]=[file];fs.writeFileSync(path.join(dir,file),JSON.stringify(report(f,g.build,side==='baseline'?2:1)));}
 }
 let result=reviewPopulation(m,dir);assert.equal(result.status,'REPORTED_COMPARABLE');assert.equal(result.comparisons.length,20);assert.equal(result.inputs.length,40);
 assert.equal(result.comparisons[19].modes.preview.p95Ms.ratio,2);assert.equal(result.comparisons[19].poolSpeedup.p95Ms.candidate,2);
 const partial=clone(m);partial.candidate.cases.NP20=[];result=reviewPopulation(partial,dir);assert.equal(result.status,'NOT_COMPARABLE');assert.equal(result.comparisons.length,0);
 const different=clone(m);different.candidate.environment.physicsBackend='other';assert.equal(reviewPopulation(different,dir).status,'NOT_COMPARABLE');
 const duplicate=clone(m);fs.copyFileSync(path.join(dir,'baseline-NP01.json'),path.join(dir,'copy.json'));duplicate.baseline.cases.NP01.push('copy.json');assert(reviewPopulation(duplicate,dir).blockers.some(x=>x.includes('Duplicate')));
 const traversal=clone(m);traversal.baseline.cases.NP01=['../outside.json'];assert.throws(()=>reviewPopulation(traversal,dir),/traversal/);
 const link=clone(m);fs.symlinkSync(path.join(dir,'baseline-NP01.json'),path.join(dir,'link.json'));link.baseline.cases.NP01=['link.json'];assert.throws(()=>reviewPopulation(link,dir),/symlink/);
 const run=(...args)=>cp.spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
 const manifest=path.join(dir,'manifest.json'),out=path.join(dir,'result.json');fs.writeFileSync(manifest,JSON.stringify(m));
 assert.equal(run('review',manifest,out).status,0);assert.equal(run('review',manifest,out).status,2);
 fs.writeFileSync(manifest,JSON.stringify(partial));assert.equal(run('review',manifest,path.join(dir,'partial.json')).status,1);
 assert.equal(run('init',path.join(dir,'template.json')).status,0);
 console.log('NATIVE POPULATION REVIEW PASS: 20-case matrix, raw counts/timing, pool continuity, incomplete/invalid evidence, CLI; NOT_CERTIFIED.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
