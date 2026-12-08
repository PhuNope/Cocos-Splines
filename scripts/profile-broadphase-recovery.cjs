'use strict';
const assert=require('node:assert/strict');
const p=(x,y=0,z=0)=>({x,y,z});
/** Deterministic recovery-latency probes; not native timing or a
 * guarantee of recovery under arbitrary contention. */
function profileBroadphaseRecovery(Registry,Scheduler){
 const limits={maxDispatches:4,maxPairTests:64,maxRigidIntervals:64,maxBroadphaseCells:32,maxBroadphaseCandidates:4};
 const policy={broadphaseRetryFrames:4,broadphaseRetryMaxFrames:16,broadphaseRetryProbePeriod:4};
 const scenarios={};
 for(const kind of ['geometry','obstacles']){
  const run=hint=>{
   const registry=new Registry(),scheduler=new Scheduler(registry),owner={},obstacles=Array.from({length:5},()=>({}));
   if(kind==='obstacles')for(const id of obstacles)registry.set(id,p(0),.2);
   const request=(changed=false,revision=0)=>{
    const length=kind==='geometry'&&!changed?80:2,shape={kind:'sphere',center:p(0),radius:.2};
    const base=kind==='geometry'?{owner,kind:'frozen',pieces:[{start:p(0),end:p(length),shape,padding:0}],safetyGap:0,modelAllowance:0}:
     {owner,kind:'rigid',shape,motion:{pivot:p(0),displacement:p(2),axis:p(0,1),angle:0},safetyGap:0};
    return hint?{...base,recoveryRevision:revision}:base;
   };
   const step=r=>{
    const before=registry.getTelemetry().queries,f=scheduler.runFrame([r],limits,policy);
    assert(f.stable&&f.budget.closed&&!f.nativeCertified&&f.runtimeAuthority==='orbit-sphere');
    assert(f.budget.broadphase.cells<=32&&f.budget.broadphase.candidates<=4);
    assert.equal(registry.getTelemetry().queries-before,f.budget.dispatches);
    return f;
   };
   const blocked=step(request());
   assert.equal(blocked.fullBroadphaseBudgetExhaustions,1);
   assert.equal(blocked.results[0].allocation.broadphaseRetryRemaining,4);
   if(kind==='obstacles')for(const id of obstacles.slice(1))registry.remove(id);
   let recoveredAt=null,woken=0,holds=0;
   for(let f=1;f<=8;f++){
    const r=step(request(true,1)),row=r.results[0];
    woken+=r.broadphaseRecoveryWoken;
    if(row.status==='clear'||row.status==='uncertain'){
     assert.equal(row.status,kind==='geometry'?'clear':'uncertain');
     assert.equal(row.allocation.broadphaseRetryPending,false);
     recoveredAt=f;break;
    }
    assert.equal(row.status,'budget');holds++;
    if(row.kind==='frozen')assert.equal(row.report.clearedPieces,0);
    else assert.equal(row.report.fraction,0);
   }
   assert.equal(recoveredAt,hint?1:5);
   assert.equal(woken,hint?1:0);
   scheduler.reset();registry.clear();
   return {recoveredAt,holds,woken};
  };
  scenarios[kind]={baseline:run(false),revisionHint:run(true)};
 }
 return {schema:'cocos-splines/broadphase-recovery/v1',scope:'deterministic single-owner recovery',
  notes:'Frame counts from first changed request, not elapsed milliseconds. Mixed-cohort recovery still subject to probe quota.',scenarios};
}
module.exports={profileBroadphaseRecovery};
