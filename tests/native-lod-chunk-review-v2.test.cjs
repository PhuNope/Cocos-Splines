'use strict';
const assert=require('node:assert/strict');
const {parseReport,validateReport,compareReports,reviewBudgets,reviewBudgetMatrix,validateBudgets,timing}=require('../docs/native-qa/review-native-lod-chunk.cjs');
const A='a'.repeat(40),B='b'.repeat(40),schedule=[[0,1,35],[1,2,90],[2,1,35],[1,0,5],[0,0,5]];
function fixture(buildSha,runLabel,chunked=true,collider=true,ms=1){
 const config={buildSha,runLabel,chunked,collider,warmupCycles:1,sampleCycles:3,samplesPerCurve:64,chunkTriangles:256};
 const steps=schedule.map(([from,to,distance])=>{
  const triangles=512/2**to,meshCount=chunked?Math.ceil(triangles/256):1,priorMeshCount=chunked?Math.ceil((512/2**from)/256):1;
  const row={from,to,expectedFrom:from,expectedTo:to,meshCount,priorMeshCount,triangles,vertices:triangles+2*meshCount,reusedMeshes:chunked&&from===to?meshCount:0,maxMeshTriangles:triangles/meshCount,colliderTriangles:collider?512:0,colliderReused:collider&&from!==to,frameBuilds:0,frameReuses:1,planParses:0,durationMs:ms,matched:true};
  return {from,to,distance,samples:Array.from({length:3},()=>({...row})),timing:timing([ms,ms,ms])};
 });
 return {schema:'cocos-splines-native-lod-chunk-v1',status:'matched',reason:'',config,clock:'performance.now',fullTriangles:512,steps,cleanupRequested:true,bindingsReleased:true,nativeAcceptance:'NOT_CERTIFIED',scope:'synchronous runtime graph update/rebuild; rendering disabled; deferred cleanup not measured'};
}
for(const chunked of [true,false])for(const collider of [true,false])assert.equal(validateReport(fixture(A,'r',chunked,collider),A).status,'matched-reported-evidence');
const fresh=()=>fixture(A,'r');
let r=fresh();assert.deepEqual(parseReport('prefix [CocosSplinesNativeLodChunk] '+JSON.stringify(r)),r);
assert.throws(()=>parseReport('x'.repeat(262145)));
r.steps[0].samples[0].triangles--;assert.throws(()=>validateReport(r),/matched flag/);
r=fresh();r.steps[0].timing.p95Ms=99;assert.throws(()=>validateReport(r),/Timing summary/);
r=fresh();r.bindingsReleased=false;assert.equal(validateReport(r).status,'review-required');
assert.equal(validateReport(fresh(),B).status,'review-required');
r=fresh();r.steps[2].samples.pop();r.steps[2].timing=timing([1,1]);assert.throws(()=>validateReport(r),/partial cycle/);
r=fresh();r.steps[0].samples[0].priorMeshCount=3;assert.equal(validateReport(r).status,'review-required');
const environment={creatorVersion:'3.8.8',target:'Web',device:'test',os:'test',physicsBackend:'none',settings:'same'};
const manifest={schema:'cocos-splines-lod-chunk-comparison-v1',baseline:{buildSha:A,environment,reports:['a1','a2','a3']},candidate:{buildSha:B,environment:{...environment},reports:['b1','b2','b3']}};
const load=file=>JSON.stringify(fixture(file[0]==='a'?A:B,file,true,true,file[0]==='a'?2:3));
let result=compareReports(manifest,load);assert.equal(result.status,'COMPARABLE');assert.equal(result.summary[0].metrics.p95Ms.deltaMs,1);
result=compareReports(manifest,f=>load(f[0]+'1'));assert.equal(result.status,'NOT_COMPARABLE');
result=compareReports(manifest,f=>JSON.stringify(fixture(f[0]==='a'?A:B,f,true,true,0)));assert.equal(result.status,'NOT_COMPARABLE');
manifest.candidate.environment.device='different';assert.equal(compareReports(manifest,load).summary,null);
// Every transition must meet both tail budgets; no averaging away regressions.
manifest.candidate.environment.device='test';
const rules=schedule.flatMap((_,step)=>['p95Ms','p99Ms'].map(metric=>({step,metric,maxIncreaseAbsolute:1,maxIncreasePercent:0})));
const budget={...manifest,schema:'cocos-splines-lod-chunk-budget-v1',budgets:rules};
let gate=reviewBudgets(budget,load);assert.equal(gate.status,'WITHIN_REPORTED_BUDGET');assert.equal(gate.checks.length,10);
rules[0].maxIncreaseAbsolute=.5;assert.equal(reviewBudgets(budget,load).status,'OVER_BUDGET');
rules[0].maxIncreasePercent=50;assert.equal(reviewBudgets(budget,load).status,'WITHIN_REPORTED_BUDGET');
rules[0].maxCandidateMedian=2.9;gate=reviewBudgets(budget,load);assert.equal(gate.status,'OVER_BUDGET');assert.equal(gate.checks.filter(c=>c.status==='over-budget').length,1);
delete rules[0].maxCandidateMedian;
assert.throws(()=>validateBudgets(rules.slice(1)),/P95 and P99/);
assert.throws(()=>validateBudgets([...rules,rules[0]]),/Duplicate/);
assert.throws(()=>validateBudgets([{...rules[0],maxIncreaseAbsolute:null},...rules.slice(1)]),/tolerance/);
assert.throws(()=>validateBudgets([{...rules[0],step:5},...rules.slice(1)]),/metric or step/);
gate=reviewBudgets(budget,f=>load(f[0]+'1'));assert.equal(gate.status,'NOT_COMPARABLE');assert.deepEqual(gate.checks,[]);
// Matrix requires all four workloads and independent evidence.
const matrix={schema:'cocos-splines-lod-chunk-budget-matrix-v1',baselineBuildSha:A,candidateBuildSha:B,environment,
 configurations:[false,true].flatMap(chunked=>[false,true].map(collider=>{
  const prefix=Number(chunked)+'-'+Number(collider);
  return {chunked,collider,baselineReports:[1,2,3].map(i=>prefix+'-a'+i),candidateReports:[1,2,3].map(i=>prefix+'-b'+i),budgets:rules.map(r=>({...r,maxIncreaseAbsolute:1,maxIncreasePercent:0}))};
 }))};
const matrixLoad=file=>{
 const [chunk,collider,run]=file.split('-');
 return JSON.stringify(fixture(run[0]==='a'?A:B,file,chunk==='1',collider==='1',run[0]==='a'?2:3));
};
let matrixResult=reviewBudgetMatrix(matrix,matrixLoad);
assert.equal(matrixResult.status,'WITHIN_REPORTED_BUDGET');
assert.equal(matrixResult.configurations.reduce((n,c)=>n+c.checks.length,0),40);
matrix.configurations[3].budgets[9].maxCandidateMedian=2;
matrixResult=reviewBudgetMatrix(matrix,matrixLoad);
assert.equal(matrixResult.status,'OVER_BUDGET');assert.equal(matrixResult.totals.OVER_BUDGET,1);
delete matrix.configurations[3].budgets[9].maxCandidateMedian;
matrixResult=reviewBudgetMatrix(matrix,file=>matrixLoad(file.startsWith('1-1-')?file.replace('1-1-','0-0-'):file));
assert.equal(matrixResult.status,'NOT_COMPARABLE');assert(matrixResult.issues.some(s=>s.includes('Declared configuration differs')));
assert(matrixResult.issues.some(s=>s.includes('Duplicate matrix report bytes')));
assert.throws(()=>reviewBudgetMatrix({...matrix,configurations:matrix.configurations.slice(1)},matrixLoad),/four configurations/);
assert.throws(()=>reviewBudgetMatrix({...matrix,configurations:[...matrix.configurations.slice(0,3),matrix.configurations[0]]},matrixLoad),/Duplicate LOD budget matrix/);
const reused=JSON.parse(JSON.stringify(matrix));reused.configurations[3].baselineReports[0]=reused.configurations[0].baselineReports[0];
assert.throws(()=>reviewBudgetMatrix(reused,matrixLoad),/reused matrix evidence path/);
matrixResult=reviewBudgetMatrix(matrix,file=>{
 const r=JSON.parse(matrixLoad(file));if(file.startsWith('1-1-'))r.clock='Date.now';return JSON.stringify(r);
});
assert.equal(matrixResult.status,'NOT_COMPARABLE');assert(matrixResult.issues.some(s=>s.includes('Matrix workload or clock differs')));
// Verify optional manifest matrix without changing legacy checklist IDs.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createManifest,review}=require('../docs/native-qa/lod-qa-acceptance.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lod-chunk-matrix-'));
try{
 const cp=require('node:child_process'),cli=path.resolve(__dirname,'../docs/native-qa/review-native-lod-chunk.cjs');
 for(const file of [...manifest.baseline.reports,...manifest.candidate.reports])fs.writeFileSync(path.join(dir,file),load(file));
 const budgetPath=path.join(dir,'budget.json');
 const runBudget=()=>cp.spawnSync(process.execPath,[cli,'budget',budgetPath],{encoding:'utf8'});
 fs.writeFileSync(budgetPath,JSON.stringify(budget));let run=runBudget();assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).status,'WITHIN_REPORTED_BUDGET');
 rules[0].maxCandidateMedian=2;fs.writeFileSync(budgetPath,JSON.stringify(budget));run=runBudget();assert.equal(run.status,1);assert.equal(JSON.parse(run.stdout).status,'OVER_BUDGET');
 rules[0].maxCandidateMedian=null;fs.writeFileSync(budgetPath,JSON.stringify(budget));assert.equal(runBudget().status,2);
 const matrixPath=path.join(dir,'budget-matrix.json');
 for(const c of matrix.configurations)for(const file of [...c.baselineReports,...c.candidateReports])fs.writeFileSync(path.join(dir,file),matrixLoad(file));
 fs.writeFileSync(matrixPath,JSON.stringify(matrix));
 const matrixRun=cp.spawnSync(process.execPath,[cli,'budget-matrix',matrixPath],{encoding:'utf8'});
 assert.equal(matrixRun.status,0,matrixRun.stderr);assert.equal(JSON.parse(matrixRun.stdout).status,'WITHIN_REPORTED_BUDGET');
 const env={buildSha:A,pluginVersion:'0.9.12',creator:'3.8.8',gizmos:'3.0.3',target:'editor',device:'synthetic'};
 const m=createManifest(env);
 assert.equal(review(m,dir).runtimeLodChunkMatrix,undefined);
 m.runtimeLodChunkEvidence=[];
 for(const chunked of [false,true])for(const collider of [false,true]){
  const file=Number(chunked)+'-'+Number(collider)+'.json';
  fs.writeFileSync(path.join(dir,file),JSON.stringify(fixture(A,file,chunked,collider)));
  m.runtimeLodChunkEvidence.push({path:file,chunked,collider});
 }
 assert.equal(review(m,dir).runtimeLodChunkMatrix.status,'matched-reported-matrix');
 const last=m.runtimeLodChunkEvidence.pop();
 assert.equal(review(m,dir).runtimeLodChunkMatrix.status,'review-required');
 m.runtimeLodChunkEvidence.push(last);
 fs.writeFileSync(path.join(dir,last.path),JSON.stringify(fixture(B,'wrong-build')));
 assert(review(m,dir).evidenceBlockers.some(x=>x.kind==='runtime-lod-chunk-matrix'));
 fs.writeFileSync(path.join(dir,last.path),JSON.stringify(fixture(A,'wrong-config',false,false)));
 assert(review(m,dir).runtimeLodChunkMatrix.issues.some(x=>x.includes('Configuration differs')));
 m.runtimeLodChunkEvidence[3]={...m.runtimeLodChunkEvidence[0]};
 assert.throws(()=>review(m,dir),/Duplicate runtime LOD/);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('NATIVE LOD CHUNK REVIEW PASS: synthetic evidence only.');
