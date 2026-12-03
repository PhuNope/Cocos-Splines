'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'population-probe-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,path.resolve(__dirname,'../examples/installable/Performance/NativePopulationProbeMath.ts')]);
 const {POPULATION_PROBE_MODES,POPULATION_PHASES,populationProbeStep,checkPopulationSample,summarizePopulationSamples,populationPhysicsFixture}=require(path.join(dir,'NativePopulationProbeMath.js'));
 const steps=Array.from({length:15},(_,i)=>populationProbeStep(i,2,3));
 assert.equal(steps.filter(s=>s.done).length,1);
 for(const m of POPULATION_PROBE_MODES){assert.equal(steps.filter(s=>s.mode===m&&s.record).length,3);assert.equal(steps.filter(s=>s.mode===m&&!s.record).length,2);}
 assert.deepEqual(steps.slice(3,6).map(s=>s.mode),['respawn-off','respawn-on','preview']);
 assert.throws(()=>populationProbeStep(0,1,3));assert.throws(()=>populationProbeStep(15,2,3));
 const empty={active:0,idle:0,created:0,reused:0,destroyed:0};
 function reading(mode,graph){
  const preview=mode==='preview',pool=mode==='respawn-on';
  return {valid:true,operation:preview?'preview':'respawn',mode:graph?'graph':'ordinary',accepted:128,totalCandidates:preview?128:null,totalMs:2,
   poolBefore:pool?{...empty,active:128,idle:128,created:256,reused:128}:{...empty},
   poolAfter:pool?{...empty,active:128,idle:128,created:256,reused:256}:{...empty},
   phases:Object.fromEntries(POPULATION_PHASES.map(k=>[k,{calls:Number(k==='report'?preview:k==='commit'?!preview:k==='graphHost'||k==='graphEvaluate'?graph:k==='ordinaryPrepare'?!graph:k==='ordinaryDiagnostics'?!graph&&preview:false),elapsedMs:0}]))};
 }
 for(const graph of [true,false])for(const mode of POPULATION_PROBE_MODES)assert(checkPopulationSample(mode,reading(mode,graph),128,graph,true));
 const pooled=reading('respawn-on',true);pooled.poolAfter.reused--;assert(!checkPopulationSample('respawn-on',pooled,128,true,true));
 const preview=reading('preview',false);preview.phases.physics.calls=1;assert(!checkPopulationSample('preview',preview,128,false,true));
 assert(!checkPopulationSample('preview',{...reading('preview',false),valid:false},128,false,true));
 const warm=reading('respawn-on',true);warm.poolBefore={...empty};warm.poolAfter={...empty,active:128,created:128};assert(checkPopulationSample('respawn-on',warm,128,true,false));assert(!checkPopulationSample('respawn-on',warm,128,true,true));
 for(const n of [8,9,128,256,512,1024,2048]){
  const f=populationPhysicsFixture(n);
  assert.equal(f.accepted+f.collider+f.peerRejected,n);
  for(let i=0;i<n;i++){
   const x=i*f.step,reason=Math.abs(x-f.obstacle.center)<=f.obstacle.half?'collider':Math.abs(x-f.peer.center)<=f.peer.half?'peer':'accepted';
   assert.equal(f.reasons[i],reason);
   assert(Math.abs(Math.abs(x-f.obstacle.center)-f.obstacle.half)>f.step*.49);
   assert(Math.abs(Math.abs(x-f.peer.center)-f.peer.half)>f.step*.49);
  }
 }
 assert.throws(()=>populationPhysicsFixture(7));assert.throws(()=>populationPhysicsFixture(2049));
 const physical=reading('respawn-on',true),f=populationPhysicsFixture(128);
 physical.accepted=f.accepted;physical.phases.physics.calls=128;
 physical.poolBefore={...empty,active:f.accepted,idle:f.accepted,created:2*f.accepted};
 physical.poolAfter={...physical.poolBefore,reused:f.accepted};
 assert(checkPopulationSample('respawn-on',physical,128,true,true,f.accepted,128));
 assert(!checkPopulationSample('respawn-on',physical,128,true,true,f.accepted,127));
 assert(!checkPopulationSample('respawn-on',physical,128,true,true,f.accepted+1,128));
 assert.deepEqual(summarizePopulationSamples([3,1,2]),{samples:3,totalMs:6,meanMs:2,minMs:1,p50Ms:2,p95Ms:3,p99Ms:3,maxMs:3});
 assert.throws(()=>summarizePopulationSamples([]));assert.throws(()=>summarizePopulationSamples([NaN]));
 console.log('NATIVE POPULATION PROBE PASS: schedule, operation/pool contracts and percentiles; no native timing.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
