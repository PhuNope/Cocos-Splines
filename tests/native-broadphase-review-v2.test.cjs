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
