'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const cli=path.resolve(__dirname,'../docs/native-qa/review-native-train.cjs');
const {CASES,ENV,parseReport,summarize,expectedMotion,inspectReport,reviewTrain,template}=require(cli);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'native-train-review-'));
const scope='synchronous controller call on native spline and Node transforms; no rendering or physics; deferred cleanup not attested';
const a='a'.repeat(40),b='b'.repeat(40);
function report(f,build,label,ms=2){
 const L=f.mode==='dynamic-endpoint'?120:157.1,samples=[];
 for(let tick=0;tick<60;tick++){
  const e=expectedMotion(f.mode,f.cars,L,tick);
  samples.push({tick,durationMs:ms,head:e.head,speed:e.speed,biases:e.biases,locations:Array.from({length:f.cars},(_,i)=>f.mode==='dynamic-endpoint'?e.head-i*5:((e.head-i*5)%L+L)%L),
   gaps:Array(f.cars-1).fill(1),wheelbases:Array(Math.ceil(f.cars/4)).fill(2),playing:e.playing});
  if(!e.playing)break;
 }
 return {schema:'cocos-splines-native-train-v1',nativeAcceptance:'NOT_CERTIFIED',status:'matched',reason:'',cleanupRequested:true,
  config:{mode:f.mode,cars:f.cars,warmup:5,runLabel:label,buildSha:build},clock:'performance.now',dt:.05,routeLength:L,coldSeekMs:ms*10,samples,timing:summarize(samples.map(x=>x.durationMs)),scope};
}
try{
 assert.equal(CASES.length,16);
 const first=expectedMotion('dynamic-propagated-loop',4,157.1,0);
 assert(Math.abs(first.speed-.2)<1e-12);assert(Math.abs(first.head-(157.1-.25+.005))<1e-10);
 assert(first.biases[0]>first.biases[1]&&first.biases[1]>first.biases[2]);
 const stop=expectedMotion('dynamic-endpoint',4,120,46);assert.equal(stop.head,118);assert.equal(stop.speed,0);assert.equal(stop.playing,false);
 const f=CASES[9],sample=report(f,a,'one');
 assert.equal(inspectReport(sample,f,a).issues.length,0);
 assert.deepEqual(parseReport('log\n[CocosSplinesNativeTrain] '+JSON.stringify(sample)+'\n'),sample);
 assert.throws(()=>parseReport('x'.repeat(262145)));
 assert.throws(()=>parseReport('[CocosSplinesNativeTrain] {}\n[CocosSplinesNativeTrain] {}'));
 for(const mutate of [r=>r.samples[0].head+=.01,r=>r.samples[0].biases[0]=0,r=>r.samples[0].gaps[0]=1.5,r=>r.samples[0].locations.reverse(),r=>r.cleanupRequested=false,r=>r.config.buildSha=b]){
  const r=structuredClone(sample);mutate(r);assert(inspectReport(r,f,a).issues.length);
 }
 const corrupt=structuredClone(sample);corrupt.timing.p95Ms=99;assert.throws(()=>inspectReport(corrupt,f,a),/Timing summary/);
 const partial=structuredClone(sample);partial.status='canceled';partial.reason='canceled';partial.samples.pop();partial.timing=summarize(partial.samples.map(x=>x.durationMs));assert(inspectReport(partial,f,a).issues.length);
 assert(inspectReport({schema:sample.schema,nativeAcceptance:'NOT_CERTIFIED',status:'blocked',reason:'startup error',cleanupRequested:false},f,a).issues.length);
 const m=template();
 for(const side of ['baseline','candidate']){
  const g=m[side];g.build=side==='baseline'?a:b;g.environment=Object.fromEntries(ENV.map(k=>[k,'fixture-'+k]));
  for(const f of CASES)for(let i=0;i<3;i++){
   const name=side+'-'+f.id+'-'+i+'.json';g.cases[f.id].push(name);
   fs.writeFileSync(path.join(dir,name),JSON.stringify(report(f,g.build,'run-'+i,side==='baseline'?2:1)));
  }
 }
 const good=reviewTrain(m,dir);assert.equal(good.status,'REPORTED_COMPARABLE');assert.equal(good.comparisons.length,16);
 assert.equal(good.inputs.length,96);assert.equal(good.comparisons[0].metrics.p95Ms.speedup,2);assert.equal(good.nativeAcceptance,'NOT_CERTIFIED');
 const bad=structuredClone(m);bad.candidate.cases.NT01.pop();assert.equal(reviewTrain(bad,dir).comparisons.length,0);
 bad.candidate.environment.cpu='changed';assert(reviewTrain(bad,dir).blockers.includes('Environment differs.'));
 const name=m.candidate.cases.NT10[0],file=path.join(dir,name),original=fs.readFileSync(file,'utf8');
 const changed=JSON.parse(original);changed.samples[0].gaps[0]=1.01;fs.writeFileSync(file,JSON.stringify(changed));
 assert(reviewTrain(m,dir).blockers.some(x=>x.includes('geometry trace differs')));
 fs.writeFileSync(file,original);
 const dup=structuredClone(m);dup.candidate.cases.NT01[1]=dup.candidate.cases.NT01[0];assert.throws(()=>reviewTrain(dup,dir),/path reused/);
 const traversal=structuredClone(m);traversal.candidate.cases.NT01[0]='../outside';assert.throws(()=>reviewTrain(traversal,dir),/traversal/);
 const manifest=path.join(dir,'manifest.json'),out=path.join(dir,'result.json');fs.writeFileSync(manifest,JSON.stringify(m));
 assert.equal(cp.spawnSync(process.execPath,[cli,'review',manifest,out]).status,0);
 assert.equal(cp.spawnSync(process.execPath,[cli,'review',manifest,out]).status,2);
 const blank=path.join(dir,'blank.json');assert.equal(cp.spawnSync(process.execPath,[cli,'init',blank]).status,0);
 assert.equal(JSON.parse(fs.readFileSync(blank)).schema,m.schema);
 // Budget gate shares the validated synthetic matrix and re-reads raw files.
 const gatePath=path.resolve(__dirname,'../docs/native-qa/gate-native-train.cjs'),gate=require(gatePath);
 const policy=gate.template();assert.equal(policy.rules.length,48);
 assert.throws(()=>gate.validateBudgets(policy),/explicit nonnegative/);
 for(const rule of policy.rules){rule.maxIncreaseAbsoluteMs=0;rule.maxIncreasePercent=0;}
 assert.equal(gate.validateBudgets(policy).size,48);
 const valid=gate.reviewBudget(m,dir,policy);
 assert.equal(valid.status,'WITHIN_REPORTED_BUDGET');assert.deepEqual(valid.totals,{expected:48,evaluated:48,within:48,over:0});
 assert.equal(valid.nativeAcceptance,'NOT_CERTIFIED');
 const cap=structuredClone(policy);cap.rules.find(r=>r.case==='NT16'&&r.metric==='p99Ms').maxCandidateMedianMs=.5;
 const capped=gate.reviewBudget(m,dir,cap);
 assert.equal(capped.status,'OVER_BUDGET');assert.equal(capped.totals.over,1);
 assert.equal(capped.checks.find(r=>r.status==='over-budget').case,'NT16');
 assert.equal(capped.checks.find(r=>r.status==='over-budget').relativeOk,true);
 const incomplete=structuredClone(m);incomplete.candidate.cases.NT16.pop();
 assert.equal(gate.reviewBudget(incomplete,dir,policy).status,'NOT_COMPARABLE');
 assert.equal(gate.reviewBudget(incomplete,dir,policy).checks.length,0);
 for(const mutate of [
  p=>p.rules.pop(),p=>p.rules[1]=p.rules[0],p=>p.rules[0].metric='meanMs',p=>p.rules[0].case='NT17',
  p=>p.rules[0].maxIncreaseAbsoluteMs=-1,p=>p.rules[0].maxIncreasePercent=NaN,
  p=>p.rules[0].maxCandidateMedianMs=null,p=>p.rules[0].maxIncreasePercent=1001
 ]){const invalid=structuredClone(policy);mutate(invalid);assert.throws(()=>gate.validateBudgets(invalid));}
 // Isolate a regression to one case; no average across cases may hide it.
 const changedFiles=m.candidate.cases.NT16.map(name=>path.join(dir,name));
 const originals=changedFiles.map(file=>fs.readFileSync(file,'utf8'));
 changedFiles.forEach((file,i)=>{
  const r=JSON.parse(originals[i]);r.coldSeekMs=21;r.samples.forEach(s=>s.durationMs=2.1);
  r.timing=summarize(r.samples.map(s=>s.durationMs));fs.writeFileSync(file,JSON.stringify(r));
 });
 const regression=gate.reviewBudget(m,dir,policy);assert.equal(regression.totals.over,3);
 assert(regression.checks.filter(r=>r.status==='over-budget').every(r=>r.case==='NT16'));
 const tolerant=structuredClone(policy);
 for(const r of tolerant.rules.filter(r=>r.case==='NT16')){r.maxIncreaseAbsoluteMs=r.metric==='coldSeekMs'?1.01:.11;r.maxIncreasePercent=0;}
 assert.equal(gate.reviewBudget(m,dir,tolerant).status,'WITHIN_REPORTED_BUDGET');
 const percent=structuredClone(policy);
 for(const r of percent.rules.filter(r=>r.case==='NT16'))r.maxIncreasePercent=6;
 assert.equal(gate.reviewBudget(m,dir,percent).status,'WITHIN_REPORTED_BUDGET');
 changedFiles.forEach((file,i)=>fs.writeFileSync(file,originals[i]));
 // Low resolution is comparable for observation but not budget evidence.
 const lowFiles=['baseline','candidate'].flatMap(side=>CASES.flatMap(f=>m[side].cases[f.id])).map(name=>path.join(dir,name));
 const lowOriginals=lowFiles.map(file=>fs.readFileSync(file,'utf8'));
 lowFiles.forEach((file,i)=>{const r=JSON.parse(lowOriginals[i]);r.clock='Date.now';fs.writeFileSync(file,JSON.stringify(r));});
 assert.equal(reviewTrain(m,dir).status,'REPORTED_COMPARABLE');
 const low=gate.reviewBudget(m,dir,policy);assert.equal(low.status,'NOT_COMPARABLE');assert.equal(low.checks.length,0);
 lowFiles.forEach((file,i)=>fs.writeFileSync(file,lowOriginals[i]));
 const budgetFile=path.join(dir,'budget.json'),gateOut=path.join(dir,'budget-result.json');fs.writeFileSync(budgetFile,JSON.stringify(policy));
 assert.equal(cp.spawnSync(process.execPath,[gatePath,'check',manifest,budgetFile,gateOut]).status,0);
 const hashes=JSON.parse(fs.readFileSync(gateOut)).inputSha256;assert.match(hashes.manifest,/^[a-f0-9]{64}$/);assert.match(hashes.budgets,/^[a-f0-9]{64}$/);
 assert.equal(cp.spawnSync(process.execPath,[gatePath,'check',manifest,budgetFile,gateOut]).status,2);
 fs.writeFileSync(budgetFile,JSON.stringify(cap));
 assert.equal(cp.spawnSync(process.execPath,[gatePath,'check',manifest,budgetFile,path.join(dir,'over.json')]).status,1);
 assert.equal(cp.spawnSync(process.execPath,[gatePath,'init',path.join(dir,'empty-budget.json')]).status,0);
 // Acceptance pack reuses the full synthetic raw matrix, never precomputed results.
 const packPath=path.resolve(__dirname,'../docs/native-qa/review-native-train-acceptance.cjs'),pack=require(packPath);
 const acceptance=pack.template();assert.equal(pack.CHECKS.length,12);
 assert(acceptance.observations.every(x=>x.status==='NOT RUN'&&!x.notes&&x.evidence.length===0));
 acceptance.candidateBuild=b;acceptance.operator='synthetic operator';acceptance.environment={...m.candidate.environment};
 acceptance.performanceManifest='manifest.json';acceptance.budgets='budget.json';
 fs.writeFileSync(budgetFile,JSON.stringify(policy));
 const notRun=pack.reviewAcceptance(acceptance,dir);assert.equal(notRun.status,'INCOMPLETE_OR_INCONSISTENT');
 assert.equal(notRun.totals.manualReportedPass,0);assert.equal(notRun.totals.budgetEvaluated,48);
 for(const r of acceptance.observations){
  r.status='PASS';r.notes='Synthetic test only '+r.id;r.evidence=[r.id+'.txt'];
  fs.writeFileSync(path.join(dir,r.evidence[0]),'Synthetic unique observation '+r.id);
 }
 const ready=pack.reviewAcceptance(acceptance,dir);
 assert.equal(ready.status,'REPORTED_READY_FOR_MANUAL_REVIEW');assert.equal(ready.nativeAcceptance,'NOT_CERTIFIED');assert.equal(ready.releaseApproval,'NOT_GRANTED');
 assert.equal(ready.totals.manualReportedPass,12);assert.equal(ready.performance.inputs.length,96);
 const wrong=structuredClone(acceptance);wrong.candidateBuild=a;wrong.environment.cpu='different';
 const inconsistent=pack.reviewAcceptance(wrong,dir);
 assert(inconsistent.issues.some(x=>x.includes('candidate build differs')));assert(inconsistent.issues.some(x=>x.includes('environment differs')));
 const failed=structuredClone(acceptance);failed.observations[0].status='FAIL';
 assert.equal(pack.reviewAcceptance(failed,dir).status,'INCOMPLETE_OR_INCONSISTENT');
 const blocked=structuredClone(acceptance);blocked.observations[0].status='BLOCKED';blocked.observations[0].evidence=[];
 assert(pack.reviewAcceptance(blocked,dir).issues.includes('install-and-import: BLOCKED'));
 for(const mutate of [x=>x.observations.pop(),x=>x.observations[1]=x.observations[0],x=>x.observations[0].evidence=[],x=>x.observations[0].notes='',x=>x.observations[0].status='NOT RUN',x=>x.observations[0].evidence=['../unsafe.txt']]){
  const invalid=structuredClone(acceptance);mutate(invalid);assert.throws(()=>pack.reviewAcceptance(invalid,dir));
 }
 const duplicated=structuredClone(acceptance);duplicated.observations[1].evidence=duplicated.observations[0].evidence;
 assert.throws(()=>pack.reviewAcceptance(duplicated,dir),/path reused/);
 const duplicateFile=path.join(dir,'duplicate.txt');fs.copyFileSync(path.join(dir,acceptance.observations[0].evidence[0]),duplicateFile);
 duplicated.observations[1].evidence=['duplicate.txt'];
 assert(pack.reviewAcceptance(duplicated,dir).issues.some(x=>x.includes('Duplicate acceptance input bytes')));
 const reused=structuredClone(acceptance);fs.copyFileSync(path.join(dir,m.candidate.cases.NT01[0]),path.join(dir,'copied-report.log'));reused.observations[0].evidence=['copied-report.log'];
 assert(pack.reviewAcceptance(reused,dir).issues.some(x=>x.includes('duplicates raw benchmark')));
 fs.symlinkSync(path.join(dir,acceptance.observations[0].evidence[0]),path.join(dir,'alias.txt'));
 reused.observations[0].evidence=['alias.txt'];assert.throws(()=>pack.reviewAcceptance(reused,dir),/symlink/);
 fs.writeFileSync(budgetFile,JSON.stringify(cap));assert.equal(pack.reviewAcceptance(acceptance,dir).performance.status,'OVER_BUDGET');
 fs.writeFileSync(budgetFile,JSON.stringify(policy));
 const packManifest=path.join(dir,'acceptance.json'),packResult=path.join(dir,'acceptance-result.json');fs.writeFileSync(packManifest,JSON.stringify(acceptance));
 assert.equal(cp.spawnSync(process.execPath,[packPath,'review',packManifest,packResult]).status,0);
 assert.match(JSON.parse(fs.readFileSync(packResult)).manifestSha256,/^[a-f0-9]{64}$/);
 assert.equal(cp.spawnSync(process.execPath,[packPath,'review',packManifest,packResult]).status,2);
 fs.writeFileSync(packManifest,JSON.stringify(failed));assert.equal(cp.spawnSync(process.execPath,[packPath,'review',packManifest,path.join(dir,'failed-acceptance.json')]).status,1);
 assert.equal(cp.spawnSync(process.execPath,[packPath,'init',path.join(dir,'blank-acceptance.json')]).status,0);
 console.log('NATIVE TRAIN REVIEW, BUDGET AND ACCEPTANCE PASS: synthetic matrix only; native execution NOT RUN.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
