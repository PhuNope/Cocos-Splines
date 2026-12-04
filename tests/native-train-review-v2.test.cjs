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
 console.log('NATIVE TRAIN REVIEW PASS: synthetic matrix only; native execution NOT RUN.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
