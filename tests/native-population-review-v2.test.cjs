'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const cli=path.resolve(__dirname,'../docs/native-qa/review-native-population.cjs');
const {CASES,MODES,PHASES,ENV,expectedFor,summarize,parseReport,inspectReport,reviewPopulation,template}=require(cli);
const clone=x=>JSON.parse(JSON.stringify(x));
function report(f,build,factor=1,sampleCount=3,runLabel=f.id){
 const e=expectedFor(f),n=e.accepted;
 const zero={active:0,idle:0,created:0,reused:0,destroyed:0};
 const modes=MODES.map(mode=>{
  const preview=mode==='preview',pool=mode==='respawn-on';
  const samples=Array.from({length:sampleCount},(_,i)=>{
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
  config:{count:f.count,graph:f.graph,workload:f.workload,buildSha:build,prefabUuid:'fixture-uuid',warmupCycles:3,sampleCycles:sampleCount,runLabel},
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

 // Budget gate must re-read raw evidence, not trust an earlier review result.
 const gateCli=path.resolve(__dirname,'../docs/native-qa/gate-native-population.cjs');
 const gate=require(gateCli),policy=gate.template();
 assert.equal(policy.rules.length,24);assert.throws(()=>gate.validateBudgets(policy),/tolerances/);
 for(const rule of policy.rules){rule.maxIncreaseAbsoluteMs=0;rule.maxIncreasePercent=0;}
 assert.equal(gate.validateBudgets(policy).size,24);
 const missing=clone(policy);missing.rules.pop();assert.throws(()=>gate.validateBudgets(missing));
 const dup=clone(policy);dup.rules[1]=dup.rules[0];assert.throws(()=>gate.validateBudgets(dup),/Duplicate/);
 const invalid=clone(policy);invalid.rules[0].maxIncreasePercent=-1;assert.throws(()=>gate.validateBudgets(invalid));
 const low=gate.reviewBudget(m,dir,policy);assert.equal(low.status,'NOT_COMPARABLE');assert.equal(low.checks.length,0);
 const full=clone(m);
 for(const side of ['baseline','candidate'])for(const f of CASES){
  const g=full[side];g.cases[f.id]=[];
  for(let i=0;i<3;i++){
   const file=side+'-'+f.id+'-budget-'+i+'.json';g.cases[f.id].push(file);
   fs.writeFileSync(path.join(dir,file),JSON.stringify(report(f,g.build,side==='baseline'?2:1,30,f.id+'-'+i)));
  }
 }
 let budget=gate.reviewBudget(full,dir,policy);
 assert.equal(budget.status,'WITHIN_REPORTED_BUDGET');assert.equal(budget.totals.evaluated,120);
 assert.equal(budget.totals.within,120);assert.equal(budget.totals.over,0);
 const rule=policy.rules.find(r=>r.workload==='physics'&&r.placement==='graph'&&r.mode==='preview'&&r.metric==='p95Ms');
 rule.maxCandidateMedianMs=1;
 budget=gate.reviewBudget(full,dir,policy);assert.equal(budget.status,'OVER_BUDGET');assert.equal(budget.totals.over,5);
 assert(budget.checks.filter(x=>x.status==='over-budget').every(x=>x.case>='NP16'&&x.relativeOk&&!x.capOk));
 delete rule.maxCandidateMedianMs;
 // Deliberate 50% regression for NP20 only, in all modes/tails.
 for(let i=0;i<3;i++)fs.writeFileSync(path.join(dir,full.candidate.cases.NP20[i]),JSON.stringify(report(CASES[19],full.candidate.build,3,30,'NP20-'+i)));
 budget=gate.reviewBudget(full,dir,policy);assert.equal(budget.totals.over,6);
 for(const r of policy.rules)r.maxIncreasePercent=50;
 assert.equal(gate.reviewBudget(full,dir,policy).status,'WITHIN_REPORTED_BUDGET');
 for(const r of policy.rules)r.maxIncreasePercent=49.9;
 assert.equal(gate.reviewBudget(full,dir,policy).status,'OVER_BUDGET');
 for(const r of policy.rules){r.maxIncreasePercent=0;r.maxIncreaseAbsoluteMs=100;}
 assert.equal(gate.reviewBudget(full,dir,policy).status,'WITHIN_REPORTED_BUDGET');
 const broken=clone(full);broken.candidate.cases.NP20.pop();
 assert.equal(gate.reviewBudget(broken,dir,policy).status,'NOT_COMPARABLE');
 const budgetPath=path.join(dir,'budgets.json'),fullPath=path.join(dir,'full.json'),budgetOut=path.join(dir,'budget-result.json');
 fs.writeFileSync(fullPath,JSON.stringify(full));fs.writeFileSync(budgetPath,JSON.stringify(policy));
 const gateRun=(...args)=>cp.spawnSync(process.execPath,[gateCli,...args],{encoding:'utf8'});
 assert.equal(gateRun('check',fullPath,budgetPath,budgetOut).status,0);
 assert.equal(JSON.parse(fs.readFileSync(budgetOut,'utf8')).inputSha256.budgets.length,64);
 assert.equal(gateRun('check',fullPath,budgetPath,budgetOut).status,2);
 assert.equal(gateRun('init',path.join(dir,'budget-template.json')).status,0);
 for(const r of policy.rules){r.maxIncreasePercent=0;r.maxIncreaseAbsoluteMs=0;}
 fs.writeFileSync(budgetPath,JSON.stringify(policy));
 assert.equal(gateRun('check',fullPath,budgetPath,path.join(dir,'over.json')).status,1);
 console.log('NATIVE POPULATION BUDGET PASS: raw evidence replay, 24 rules, 120 checks, repeat/sample floors, absolute/relative/cap gates, CLI; NOT_CERTIFIED.');


 // Acceptance pack replays the budget and PD reviewer; incomplete PD
 // remains blocked even when all 120 performance budgets are satisfied.
 const acceptCli=path.resolve(__dirname,'../docs/native-qa/review-population-acceptance.cjs'),accept=require(acceptCli);
 const {createManifest}=require('../docs/native-qa/population-qa-acceptance.cjs');
 for(const r of policy.rules)r.maxIncreaseAbsoluteMs=100;
 fs.writeFileSync(budgetPath,JSON.stringify(policy));
 const pd=createManifest({buildSha:full.candidate.build,creator:'same',gizmos:'same',os:'same',pluginVersion:'2.0.0',scene:'placement'});
 fs.writeFileSync(path.join(dir,'placement.json'),JSON.stringify(pd));
 const pack=accept.template();Object.assign(pack,{candidateBuild:full.candidate.build,operator:'QA',performanceManifest:'full.json',budgets:'budgets.json',placementManifest:'placement.json'});
 let reviewed=accept.reviewAcceptance(pack,dir);
 assert.equal(reviewed.performance.status,'WITHIN_REPORTED_BUDGET');assert.equal(reviewed.status,'INCOMPLETE_OR_INCONSISTENT');
 assert.equal(reviewed.placement.totals['NOT RUN'],10);assert.equal(reviewed.observations.length,7);
 assert.equal(reviewed.nativeAcceptance,'NOT_CERTIFIED');assert.equal(reviewed.releaseApproval,'NOT_GRANTED');
 pack.observations[0].status='PASS';pack.observations[0].notes='Reported import';
 assert.throws(()=>accept.reviewAcceptance(pack,dir),/independent evidence/);
 fs.writeFileSync(path.join(dir,'import.log'),'synthetic import observation');
 pack.observations[0].evidence=['import.log'];
 reviewed=accept.reviewAcceptance(pack,dir);assert.equal(reviewed.observations[0].evidence[0].sha256.length,64);
 pack.candidateBuild='d'.repeat(40);reviewed=accept.reviewAcceptance(pack,dir);
 assert(reviewed.issues.some(x=>x.includes('Performance candidate build'))&&reviewed.issues.some(x=>x.includes('Placement evidence build')));
 pack.candidateBuild=full.candidate.build;
 pack.observations[0].evidence=['../outside.log'];assert.throws(()=>accept.reviewAcceptance(pack,dir),/traversal/);
 pack.observations[0].evidence=['import.log'];
 fs.writeFileSync(path.join(dir,'acceptance.json'),JSON.stringify(pack));
 const arun=(...args)=>cp.spawnSync(process.execPath,[acceptCli,...args],{encoding:'utf8'});
 const aout=path.join(dir,'acceptance-result.json');
 assert.equal(arun('review',path.join(dir,'acceptance.json'),aout).status,1);
 assert.equal(arun('review',path.join(dir,'acceptance.json'),aout).status,2);
 assert.equal(arun('init',path.join(dir,'acceptance-template.json')).status,0);
 console.log('NATIVE POPULATION ACCEPTANCE PASS: raw budget replay, PD evidence binding, manual observations, build mismatch and CLI; NOT_CERTIFIED.');

 console.log('NATIVE POPULATION REVIEW PASS: 20-case matrix, raw counts/timing, pool continuity, incomplete/invalid evidence, CLI; NOT_CERTIFIED.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
