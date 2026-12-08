'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const {summarize,reviewReport}=require('../docs/native-qa/review-native-broadphase.cjs');
function fixture(mode='sparse',policy='round-robin'){
 const mixed=mode==='mixed-recovery',dense=mode==='dense',cohort=policy==='cohort-recovery',owners=64,samples=16,served=Array(owners).fill(0),first=Array(4).fill(null);
 const rows=Array.from({length:samples},(_,tick)=>{
  const n=dense?2:mixed?4:16,ids=Array.from({length:n},(_,i)=>mixed&&tick<8?4+(tick*4+i)%60:(tick*n+i)%owners);
  if(mixed&&tick===8)ids.splice(0,4,0,1,2,3);
  const uncertain=ids.filter(id=>dense||mixed&&id>=4&&id%3===0).length;
  for(const id of ids){served[id]++;if(mixed&&id<4&&tick>=8&&first[id]===null)first[id]=tick-7;}
  return {tick,clear:n-uncertain,uncertain,held:owners-n,exhaustions:0,recoveredOwners:tick>=8?ids.filter(id=>id<4).length:0,
   completedIds:ids,dispatches:n,pairTests:uncertain,rigidIntervals:0,cells:n*8,candidates:dense?n*owners:uncertain,
   probes:cohort&&mixed&&tick===8?1:0,woken:cohort&&mixed&&tick===8?2:0,schedulerMs:.1+tick/100,engineDeltaMs:16.6};
 });
 return {schema:'cocos-splines-native-broadphase-v2',nativeAcceptance:'NOT_CERTIFIED',status:'matched',reason:'',
  config:{mode,policy,owners,warmup:0,samples},buildSha:'a'.repeat(40),runLabel:'synthetic only',clock:'performance.now',
  limits:{maxDispatches:16,maxPairTests:256,maxRigidIntervals:256,maxBroadphaseCells:mixed?32:128,maxBroadphaseCandidates:dense?128:128},
  recoveryFrame:mixed?8:null,firstRecovery:mixed?first:null,samples:rows,service:{min:Math.min(...served),max:Math.max(...served),neverServed:served.filter(n=>n===0).length},
  schedulerTiming:summarize(rows.map(x=>x.schedulerMs)),engineDelta:summarize(rows.map(x=>x.engineDeltaMs)),cleanup:{remainingOccupants:0},
  scope:'Isolated pure scheduler inside Creator lateUpdate; excludes request generation, report inspection, rendering, physics and GC attribution.'};
}
const good=fixture(),raw=JSON.stringify(good),result=reviewReport(raw);
assert.equal(result.status,'CONSISTENT_REPORTED_EVIDENCE');assert.equal(result.metrics.completed,256);
assert.equal(result.metrics.service.min,4);assert.equal(result.nativeAcceptance,'NOT_CERTIFIED');assert.equal(result.releaseApproval,'NOT_GRANTED');
assert.equal(reviewReport('[CocosSplinesNativeBroadphase] '+raw).traceSha256,result.traceSha256);
for(const r of [fixture('dense'),fixture('mixed-recovery','cohort-recovery')])assert.equal(reviewReport(JSON.stringify(r)).status,'CONSISTENT_REPORTED_EVIDENCE');
for(const mutate of [r=>r.samples[0].cells=129,r=>r.samples[0].completedIds[1]=r.samples[0].completedIds[0],
 r=>r.samples[0].completedIds[0]=64,r=>r.samples[0].held++,r=>r.samples[0].dispatches=0,r=>r.samples[0].probes=1,
 r=>r.service.min++,r=>r.schedulerTiming.p95Ms++,r=>r.samples[0].schedulerMs=null,r=>r.limits.maxDispatches=17,
 r=>r.samples[0].tick=1,r=>r.samples[0].uncertain=1,r=>r.firstRecovery=[1,1,1,1]]){
 const bad=structuredClone(good);mutate(bad);assert.throws(()=>reviewReport(JSON.stringify(bad)));
}
const mixed=fixture('mixed-recovery','cohort-recovery');mixed.samples[0].completedIds[0]=0;
assert.throws(()=>reviewReport(JSON.stringify(mixed)),/Impossible owner/);
for(const patch of [{cleanup:{remainingOccupants:1}},{status:'canceled',reason:'test'},{schema:'cocos-splines-native-broadphase-v1'}]){
 assert.equal(reviewReport(JSON.stringify({...good,...patch})).status,'NOT_REVIEWABLE');
}
const zero=structuredClone(good);for(const r of zero.samples)r.schedulerMs=0;zero.schedulerTiming=summarize(zero.samples.map(r=>r.schedulerMs));
assert.equal(reviewReport(JSON.stringify(zero)).status,'NOT_REVIEWABLE');
assert.throws(()=>reviewReport(raw+'\n'+raw));assert.throws(()=>reviewReport('[CocosSplinesNativeBroadphase] '+raw+'\n[CocosSplinesNativeBroadphase] '+raw));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'broadphase-review-'));
try{
 const cli=path.resolve(__dirname,'../docs/native-qa/review-native-broadphase.cjs'),file=path.join(dir,'report.json');
 fs.writeFileSync(file,raw);assert.equal(cp.spawnSync(process.execPath,[cli,file]).status,0);
 fs.writeFileSync(file,JSON.stringify({...good,status:'canceled',reason:'test'}));assert.equal(cp.spawnSync(process.execPath,[cli,file]).status,1);
 fs.writeFileSync(file,'{}');assert.equal(cp.spawnSync(process.execPath,[cli,file]).status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('NATIVE BROADPHASE REVIEW PASS: synthetic evidence only; native NOT RUN.');

 // Budget gate uses original report bytes, recomputes each report, and
 // compares the same deterministic workload with explicit service budgets.
 {
 const {reviewBudget,ENV}=require('../docs/native-qa/review-native-broadphase-budget.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'broadphase-budget-'));
 try{
  const env=Object.fromEntries(ENV.map(k=>[k,'test-'+k]));
  const group=(side,build,scale,mode='sparse')=>{
   const reports=[];
   for(let i=0;i<3;i++){
    const r=fixture(mode,mode==='mixed-recovery'?'cohort-recovery':'round-robin');
    r.buildSha=build;r.runLabel=side+i;
    for(const row of r.samples)row.schedulerMs*=scale+i*.01;
    r.schedulerTiming=summarize(r.samples.map(s=>s.schedulerMs));
    const rel=side+i+'.json';fs.writeFileSync(path.join(dir,rel),JSON.stringify(r));reports.push(rel);
   }
   return {build,environment:{...env},reports};
  };
  const rules=['schedulerTiming.p95Ms','schedulerTiming.p99Ms','completed','service.neverServed'].map(metric=>({metric,maxRegressionAbsolute:.02,maxRegressionPercent:0}));
  const m={schema:'cocos-splines-native-broadphase-budget-v1',baseline:group('a','a'.repeat(40),1),
   candidate:group('b','b'.repeat(40),1.02),budgets:rules,requireTraceParity:true};
  const review=()=>reviewBudget(m,dir);
  assert.equal(review().status,'WITHIN_REPORTED_BUDGET');assert.equal(review().nativeAcceptance,'NOT_CERTIFIED');
  assert.equal(review().evidence.length,6);assert.equal(review().checks.length,4);
  m.budgets[2].candidateBound=257;
  assert.equal(review().status,'OVER_BUDGET');delete m.budgets[2].candidateBound;
  m.budgets[0].maxRegressionAbsolute=0;
  assert.equal(review().status,'OVER_BUDGET');m.budgets[0].maxRegressionAbsolute=.02;
  m.candidate.environment.cpu='different';assert.equal(review().status,'NOT_COMPARABLE');m.candidate.environment.cpu=env.cpu;
  const rel=m.candidate.reports[0],file=path.join(dir,rel),original=fs.readFileSync(file,'utf8');
  fs.writeFileSync(file,'[CocosSplinesNativeBroadphase] '+fs.readFileSync(path.join(dir,m.baseline.reports[0]),'utf8'));
  assert(review().blockers.some(s=>s.includes('Duplicate report evidence')));fs.writeFileSync(file,original);
  m.candidate.reports[0]='../outside.json';assert.throws(review,/relative evidence/);m.candidate.reports[0]=rel;
  fs.symlinkSync(file,path.join(dir,'alias.json'));m.candidate.reports[0]='alias.json';assert.throws(review,/symlink/);m.candidate.reports[0]=rel;
  const bad=JSON.parse(original);bad.samples[0].completedIds.reverse();fs.writeFileSync(file,JSON.stringify(bad));
  assert(review().blockers.some(s=>s.includes('traces differ within build')));fs.writeFileSync(file,original);
  const cli=path.resolve(__dirname,'../docs/native-qa/review-native-broadphase-budget.cjs'),manifest=path.join(dir,'manifest.json');
  fs.writeFileSync(manifest,JSON.stringify(m));assert.equal(cp.spawnSync(process.execPath,[cli,manifest]).status,0);
  m.budgets[0].maxRegressionAbsolute=null;assert.throws(review,/tolerances/);m.budgets[0].maxRegressionAbsolute=.02;
  m.baseline=group('ma','a'.repeat(40),1,'mixed-recovery');m.candidate=group('mb','b'.repeat(40),1,'mixed-recovery');
  assert.throws(review,/Mixed recovery/);
  m.budgets.push(...['unrecovered','recoveryWindowPenaltyFrames'].map(metric=>({metric,maxRegressionAbsolute:0,maxRegressionPercent:0})));
  assert.equal(review().status,'WITHIN_REPORTED_BUDGET');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 console.log('NATIVE BROADPHASE BUDGET PASS: synthetic reports only; native NOT RUN.');

 {
 const {CASES,CHECKS,template,reviewAcceptance}=require('../docs/native-qa/review-native-broadphase-acceptance.cjs');
 const {ENV}=require('../docs/native-qa/review-native-broadphase-budget.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'broadphase-acceptance-'));
 try{
  const m=template();assert.equal(CASES.length,9);assert.equal(CHECKS.length,10);
  m.baselineBuild='a'.repeat(40);m.candidateBuild='b'.repeat(40);m.operator='synthetic only';
  m.environment=Object.fromEntries(ENV.map(k=>[k,'test-'+k]));m.workload={owners:64,warmup:0,samples:16};
  const review=()=>reviewAcceptance(m,dir);
  assert.equal(review().status,'INCOMPLETE_OR_INCONSISTENT');assert.equal(review().totals.casesWithinBudget,0);
  for(const c of CASES){
   const group=(side,build)=>{
    const reports=[];
    for(let i=0;i<3;i++){
     const r=fixture(c.mode,c.policy);r.buildSha=build;r.runLabel=c.id+'-'+side+i;
     for(const row of r.samples)row.schedulerMs*=1+i*.01;
     r.schedulerTiming=summarize(r.samples.map(x=>x.schedulerMs));
     const rel=c.id+'-'+side+i+'.json';fs.writeFileSync(path.join(dir,rel),JSON.stringify(r));reports.push(rel);
    }
    return {build,environment:{...m.environment},reports};
   };
   const metrics=['schedulerTiming.p95Ms','schedulerTiming.p99Ms','completed','service.neverServed'];
   if(c.mode==='mixed-recovery')metrics.push('unrecovered','recoveryWindowPenaltyFrames');
   const manifest={schema:'cocos-splines-native-broadphase-budget-v1',baseline:group('a',m.baselineBuild),
    candidate:group('b',m.candidateBuild),requireTraceParity:true,
    budgets:metrics.map(metric=>({metric,maxRegressionAbsolute:0,maxRegressionPercent:0}))};
   const rel=c.id+'-budget.json';fs.writeFileSync(path.join(dir,rel),JSON.stringify(manifest));
   m.cases.find(x=>x.id===c.id).budgetManifest=rel;
  }
  assert.equal(review().totals.casesWithinBudget,9);
  assert.equal(review().status,'INCOMPLETE_OR_INCONSISTENT');
  for(const o of m.observations){
   o.status='PASS';o.notes='Synthetic evidence only: '+o.id;o.evidence=[o.id+'.txt'];
   fs.writeFileSync(path.join(dir,o.evidence[0]),o.notes);
  }
  const ready=review();assert.equal(ready.status,'REPORTED_READY_FOR_MANUAL_REVIEW');
  assert.equal(ready.nativeAcceptance,'NOT_CERTIFIED');assert.equal(ready.releaseApproval,'NOT_GRANTED');
  assert.equal(ready.cases.flatMap(c=>c.budget.evidence).length,54);
  m.workload.owners=256;assert(review().issues.some(x=>x.includes('fixture configuration mismatch')));m.workload.owners=64;
  m.environment.cpu='different';assert(review().issues.some(x=>x.includes('environment mismatch')));m.environment.cpu='test-cpu';
  const o=m.observations[0];o.status='FAIL';assert.equal(review().status,'INCOMPLETE_OR_INCONSISTENT');o.status='PASS';
  const original=o.evidence[0];
  fs.copyFileSync(path.join(dir,m.observations[1].evidence[0]),path.join(dir,'duplicate.txt'));
  o.evidence=['duplicate.txt'];assert(review().issues.some(x=>x.includes('Duplicate acceptance input bytes')));o.evidence=[original];
  const first=m.cases[0].budgetManifest,second=m.cases[1].budgetManifest;
  const secondFile=path.join(dir,second),secondBytes=fs.readFileSync(secondFile);
  fs.copyFileSync(path.join(dir,first),secondFile);
  assert(review().issues.some(x=>x.includes('raw report reused across evidence')));
  fs.writeFileSync(secondFile,secondBytes);
  const perf=JSON.parse(secondBytes);perf.budgets.find(x=>x.metric==='completed').candidateBound=999999;
  fs.writeFileSync(secondFile,JSON.stringify(perf));assert(review().issues.some(x=>x.includes('OVER_BUDGET')));fs.writeFileSync(secondFile,secondBytes);
  o.evidence=['../escape.txt'];assert.throws(review,/traversal/);o.evidence=[original];
  fs.symlinkSync(path.join(dir,original),path.join(dir,'link.txt'));o.evidence=['link.txt'];assert.throws(review,/symlink/);o.evidence=[original];
  const cli=path.resolve(__dirname,'../docs/native-qa/review-native-broadphase-acceptance.cjs'),manifest=path.join(dir,'acceptance.json'),out=path.join(dir,'result.json');
  fs.writeFileSync(manifest,JSON.stringify(m));assert.equal(cp.spawnSync(process.execPath,[cli,'review',manifest,out]).status,0);
  assert.equal(cp.spawnSync(process.execPath,[cli,'review',manifest,out]).status,2);
  assert.equal(cp.spawnSync(process.execPath,[cli,'init',path.join(dir,'template.json')]).status,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 }
 console.log('NATIVE BROADPHASE ACCEPTANCE PASS: synthetic matrix only; native NOT RUN.');
