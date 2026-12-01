'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const tool=path.resolve(__dirname,'../docs/native-qa/compare-native-profiles.cjs');
const {compare,parseReport,inspectReport}=require(tool);
const {reviewPerformance,validatePolicy}=require('../docs/native-qa/review-native-performance.cjs');
const env={creator:'3.8.8',gizmos:'3.0.3',target:'synthetic',os:'test',cpu:'test',gpu:'test',resolution:'test',fpsCap:'60',vsync:'on',powerMode:'test',scene:'isolated',workload:'100'};
const sample=ms=>({samples:600,totalMs:600*ms,meanMs:ms,minMs:ms,p50Ms:ms,p95Ms:ms,p99Ms:ms,maxMs:ms,fps:1000/ms,over16_67ms:ms>1000/60?600:0,over33_33ms:ms>1000/30?600:0});
const occ=n=>({headway:{occupants:n},proximity:{occupants:n}});
const make=ms=>({schema:'cocos-splines-native-profile-v1',completed:true,clock:'performance.now',config:{fixture:true,followers:100,warmup:120,samples:600,headway:true,proximity:true,prediction:true},
 timing:{wall:sample(ms),engineDelta:sample(16)},initial:occ(0),start:occ(100),end:occ(100),after:occ(0),
 cleanup:{remainingHeadway:0,remainingProximity:0},fixture:{playing:100,headwayBlocked:0,proximityBlocked:0,invalidProgress:0,headwayRegistered:100,proximityRegistered:100},
 work:{headwayQueries:60000,headwayCandidates:120000,indexedHeadwayQueries:60000,proximityQueries:60000,proximityCandidates:180000,proximityFallbacks:0,proximitySegmentTests:90000}});
const manifest={schema:'cocos-splines-native-comparison-v1',baseline:{build:'a'.repeat(40),environment:{...env},reports:['b1','b2','b3']},candidate:{build:'b'.repeat(40),environment:{...env},reports:['c1','c2','c3']}};
const rows={b1:make(20),b2:make(22),b3:make(80),c1:make(16),c2:make(18),c3:make(19)};
const clone=v=>JSON.parse(JSON.stringify(v));
const compareRows=(m=manifest,r=rows)=>compare(m,f=>JSON.stringify(r[f]));
const ok=compareRows();assert.equal(ok.status,'COMPARABLE');assert.equal(ok.nativeAcceptance,'NOT_CERTIFIED');
assert.equal(ok.baseline.stats.wall.p95Ms.median,22);assert.equal(ok.baseline.stats.wall.p95Ms.max,80);
assert.equal(ok.candidate.stats.wall.p95Ms.median,18);assert.equal(ok.delta.wall.p95Ms.absolute,-4);
assert.equal(ok.delta.workPerFrame.headwayQueries.absolute,0);assert.equal(ok.delta.workPerFrame.proximityFallbacks.percent,null);
assert.deepEqual(parseReport('Console: [CocosSplinesNativeQA] '+JSON.stringify(rows.b1)),rows.b1);
assert.throws(()=>parseReport('[CocosSplinesNativeQA] {}\n[CocosSplinesNativeQA] {}'),/exactly one/);
const bad=(edit,pattern)=>{const m=clone(manifest),r=clone(rows);edit(m,r);const out=compareRows(m,r);assert.equal(out.status,'NOT_COMPARABLE');assert.equal(out.delta,null);assert.match(out.blockers.join('\n'),pattern);};
bad(m=>m.candidate.environment.gpu='other',/Environment mismatch: gpu/);
bad((m,r)=>{for(const p of m.candidate.reports)r[p].clock='Date.now';},/Clock source/);
bad((m,r)=>{r.c2.cleanup.remainingHeadway=1;},/remain after cleanup/);
bad((m,r)=>{r.c2.work.proximityQueries=null;},/counter reset/);
bad((m,r)=>{r.c2.after.headway.occupants=1;},/not isolated/);
bad((m,r)=>{r.c2.fixture.playing=99;},/playback/);
bad((m,r)=>{r.c2.fixture.proximityBlocked=1;},/clearance/);
bad((m,r)=>{r.c2.work.headwayQueries=0;},/No headway queries/);
bad((m,r)=>{for(const p of m.candidate.reports){r[p].config.warmup=240;}},/Workload configuration mismatch/);
bad(m=>{m.candidate.build=m.baseline.build;},/identical/);
assert.throws(()=>{const r=make(20);r.timing.wall.p95Ms=1;inspectReport(r);},/Inconsistent/);
assert.throws(()=>{const m=clone(manifest);m.baseline.reports=['b1','b1','b2'];compareRows(m);},/distinct/);
assert.throws(()=>{const r=make(20);r.completed=false;inspectReport(r);},/incomplete/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-compare-'));
try{
 for(const [k,r] of Object.entries(rows))fs.writeFileSync(path.join(dir,k),JSON.stringify(r));
 const file=path.join(dir,'manifest.json');fs.writeFileSync(file,JSON.stringify(manifest));
 let run=cp.spawnSync(process.execPath,[tool,file],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).status,'COMPARABLE');
 {
  const budgetManifest={schema:'cocos-splines-native-performance-review-v1',comparison:clone(manifest),
   budgets:[{metric:'wall.p95Ms',maxIncreaseAbsolute:1,maxIncreasePercent:5},{metric:'wall.p99Ms',maxIncreaseAbsolute:1,maxIncreasePercent:5,maxCandidateMedian:20}]};
  const review=()=>reviewPerformance(budgetManifest,dir);
  let report=review();assert.equal(report.status,'WITHIN_REPORTED_BUDGET');assert.equal(report.nativeAcceptance,'NOT_CERTIFIED');
  assert.equal(report.checks[0].allowedIncrease,1.1);assert.equal(report.evidence.length,6);
  assert.equal(report.checks[0].candidateMedian,18);
  const cli=path.resolve(__dirname,'../docs/native-qa/review-native-performance.cjs'),budgetFile=path.join(dir,'budget.json');
  fs.writeFileSync(budgetFile,JSON.stringify(budgetManifest));assert.equal(cp.spawnSync(process.execPath,[cli,budgetFile]).status,0);
  budgetManifest.budgets[1].maxCandidateMedian=17;
  assert.equal(review().status,'OVER_BUDGET');
  fs.writeFileSync(budgetFile,JSON.stringify(budgetManifest));assert.equal(cp.spawnSync(process.execPath,[cli,budgetFile]).status,1);
  budgetManifest.budgets[1].maxCandidateMedian=20;
  fs.copyFileSync(path.join(dir,'c1'),path.join(dir,'c2'));
  assert(review().blockers.some(b=>b.includes('Duplicate report bytes')));
  fs.writeFileSync(path.join(dir,'c2'),JSON.stringify(rows.c2));
  budgetManifest.comparison.candidate.environment.gpu='other';assert.equal(review().status,'NOT_COMPARABLE');
  budgetManifest.comparison.candidate.environment.gpu=env.gpu;
  budgetManifest.comparison.candidate.reports[0]='../c1';assert.throws(review,/without traversal/);
  budgetManifest.comparison.candidate.reports[0]='c1';
  assert.throws(()=>validatePolicy([{metric:'wall.p95Ms',maxIncreaseAbsolute:0,maxIncreasePercent:0}]),/explicit performance budgets/);
  assert.throws(()=>validatePolicy([{metric:'wall.p95Ms',maxIncreaseAbsolute:null,maxIncreasePercent:0},{metric:'wall.p99Ms',maxIncreaseAbsolute:0,maxIncreasePercent:0}]),/finite nonnegative/);
  budgetManifest.budgets[0].maxIncreaseAbsolute=null;fs.writeFileSync(budgetFile,JSON.stringify(budgetManifest));assert.equal(cp.spawnSync(process.execPath,[cli,budgetFile]).status,2);
 }
 rows.c1.cleanup.remainingProximity=1;fs.writeFileSync(path.join(dir,'c1'),JSON.stringify(rows.c1));
 run=cp.spawnSync(process.execPath,[tool,file],{encoding:'utf8'});assert.equal(run.status,2);assert.equal(JSON.parse(run.stdout).delta,null);
 run=cp.spawnSync(process.execPath,[tool,path.join(dir,'missing.json')],{encoding:'utf8'});assert.equal(run.status,1);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('NATIVE COMPARISON PASS: synthetic multi-run medians, mismatch/cleanup guards and CLI exit codes; no native measurement.');
