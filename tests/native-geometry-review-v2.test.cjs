'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const {parseGeometryReport,inspectGeometryReport,summarize,reviewGeometry}=require('../docs/native-qa/review-native-geometry.cjs');
const env={creator:'3.8.8',gizmos:'3.0.3',target:'preview',os:'test',cpu:'test',gpu:'test',resolution:'test',fpsCap:'60',vsync:'on',powerMode:'test',scene:'isolated',workload:'five knots'};
const modes=['stable-update','warm-rebuild','dirty-rebuild'],a='a'.repeat(40),b='b'.repeat(40);
const make=(build,ms,label)=>({schema:'cocos-splines-native-geometry-rebuild-v1',status:'matched',reason:'',config:{samplesPerCurve:32,warmupCycles:5,sampleCycles:3,runLabel:label,buildSha:build},clock:'performance.now',cleanupRequested:true,nativeAcceptance:'NOT_CERTIFIED',scope:'synchronous graph call; excludes rendering and deferred cleanup',
 modes:modes.map((mode,i)=>{
  const samples=[0,1,2].map(j=>({durationMs:ms+i+j*.01,mutationMs:i===2?.1:0,vertices:100,triangles:200,meshChanged:i!==0,computed:i===1?0:5,reused:i===1?5:0,frameBuilds:i===2?1:0,frameReuses:i===1?1:0,planParses:0,matched:true}));
  return {mode,samples,timing:summarize(samples.map(s=>s.durationMs))};
 })});
const manifest={schema:'cocos-splines-native-geometry-review-v1',baseline:{build:a,environment:{...env},reports:['a1.json','a2.json','a3.json']},candidate:{build:b,environment:{...env},reports:['b1.json','b2.json','b3.json']},budgets:modes.flatMap(m=>['p95Ms','p99Ms'].map(k=>({metric:m+'.'+k,maxIncreaseAbsolute:.1,maxIncreasePercent:5})))};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'geometry-review-'));
try{
 const rows={};for(const side of ['baseline','candidate'])for(const [i,file] of manifest[side].reports.entries())rows[file]=make(manifest[side].build,(side==='baseline'?3:2)+i*.1,file);
 const write=(file,r)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(r));
 for(const [file,r] of Object.entries(rows))write(file,r);
 const review=()=>reviewGeometry(manifest,dir);
 let r=review();assert.equal(r.status,'WITHIN_REPORTED_BUDGET');assert.equal(r.checks.length,6);assert.equal(r.inputs.length,6);
 assert.equal(r.nativeAcceptance,'NOT_CERTIFIED');
 assert.deepEqual(parseGeometryReport('log [CocosSplinesNativeGeometry] '+JSON.stringify(rows['a1.json'])),rows['a1.json']);
 const clone=x=>JSON.parse(JSON.stringify(x)),change=(edit,pattern)=>{const m=clone(rows['b1.json']);edit(m);write('b1.json',m);const result=review();assert.equal(result.status,'NOT_COMPARABLE');assert.match(result.blockers.join('\n'),pattern);write('b1.json',rows['b1.json']);};
 change(m=>m.config.buildSha=a,/SHA differs/);
 change(m=>m.modes[1].samples[0].frameBuilds=1,/raw cache/);
 change(m=>m.cleanupRequested=false,/cleanup/);
 change(m=>{m.modes[2].samples[0].vertices=101;},/Geometry counts drift/);
 change(m=>{for(const mode of m.modes)for(const s of mode.samples)s.vertices=101;},/geometry counts differ/i);
 change(m=>{m.modes[0].samples.forEach(s=>s.durationMs=0);m.modes[0].timing=summarize([0,0,0]);},/clock resolution/);
 change(m=>{m.status='blocked';delete m.config;delete m.modes;},/Reported probe status/);
 const wrong=clone(rows['b1.json']);wrong.modes[0].timing.p95Ms=100;assert.throws(()=>inspectGeometryReport(wrong,b),/summary disagrees/);
 manifest.budgets[0].maxCandidateMedian=1;assert.equal(review().status,'OVER_BUDGET');delete manifest.budgets[0].maxCandidateMedian;
 fs.copyFileSync(path.join(dir,'b1.json'),path.join(dir,'b2.json'));assert(review().blockers.some(s=>s.includes('Duplicate report bytes')));write('b2.json',rows['b2.json']);
 manifest.candidate.environment.gpu='other';assert.equal(review().status,'NOT_COMPARABLE');manifest.candidate.environment.gpu=env.gpu;
 manifest.candidate.reports[0]='../b1.json';assert.throws(review,/without traversal/);manifest.candidate.reports[0]='b1.json';
 const cli=path.join(__dirname,'../docs/native-qa/review-native-geometry.cjs'),file=path.join(dir,'manifest.json');
 fs.writeFileSync(file,JSON.stringify(manifest));assert.equal(cp.spawnSync(process.execPath,[cli,file]).status,0);
 manifest.budgets[0].maxCandidateMedian=1;fs.writeFileSync(file,JSON.stringify(manifest));assert.equal(cp.spawnSync(process.execPath,[cli,file]).status,1);
 manifest.budgets[0].maxIncreaseAbsolute=null;fs.writeFileSync(file,JSON.stringify(manifest));assert.equal(cp.spawnSync(process.execPath,[cli,file]).status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('NATIVE GEOMETRY REVIEW PASS: raw summary/cache checks, count parity, build and budget evidence; synthetic only.');
