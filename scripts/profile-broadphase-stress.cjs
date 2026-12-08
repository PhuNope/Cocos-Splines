'use strict';
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const p=(x,y=0,z=0)=>({x,y,z});
/** Stress bounded scheduler work, not native wall-clock/GC or guaranteed
 * service. Impossible cohorts are known by construction, not inferred from
 * a previous failure, which might have been a clipped frame remainder. */
function profileBroadphaseStress(Registry,Scheduler,{quick=false}={}){
 const specs=[
  {name:'sparse_max_owners',owners:4096,frames:32,obstacles:0,cells:128,candidates:128,dispatches:32},
  {name:'dense_large_bucket',owners:1024,frames:64,obstacles:2048,cells:128,candidates:4096,dispatches:16},
  {name:'mixed_impossible_cells',owners:64,frames:64,impossible:8,obstacles:0,cells:32,candidates:128,dispatches:16},
  {name:'mixed_impossible_candidates',owners:64,frames:64,impossible:8,obstacles:65,cells:128,candidates:64,dispatches:16}
 ];
 const age={initialPairTests:16,initialRigidIntervals:16,costLearning:'hysteresis'};
 const scenarios={};
 for(const original of specs){
  const spec=quick?{...original,owners:16,frames:16,impossible:original.impossible?2:undefined,
   ...(original.name==='dense_large_bucket'?{obstacles:128,candidates:256}:{})}:original;
  const limits={maxDispatches:spec.dispatches,maxPairTests:256,maxRigidIntervals:256,
   maxBroadphaseCells:spec.cells,maxBroadphaseCandidates:spec.candidates};
  const dense=spec.name==='dense_large_bucket',mixed=!!spec.impossible;
  const impossible=i=>mixed&&i<spec.impossible;
  const contact=i=>dense||spec.name==='mixed_impossible_candidates'&&impossible(i)||
   mixed&&!impossible(i)&&i%3===0;
  const position=i=>p(dense||impossible(i)?0:(i+1)*24);
  const request=owner=>{
   const i=owner.i,start=position(i),length=spec.name==='mixed_impossible_cells'&&impossible(i)?80:2;
   const shape={kind:'sphere',center:start,radius:.2},end=p(start.x+length);
   return i%2===0?{owner,kind:'frozen',pieces:[{start,end,shape,padding:0}],safetyGap:0,modelAllowance:0}:
    {owner,kind:'rigid',shape,motion:{pivot:start,displacement:p(length),axis:p(0,1),angle:0},safetyGap:0};
  };
  const measure=policy=>{
   const reg=new Registry(),scheduler=new Scheduler(reg),owners=Array.from({length:spec.owners},(_,i)=>({i}));
   for(let i=0;i<spec.obstacles;i++)reg.set({},p(0),.2);
   if(mixed)for(const owner of owners)if(!impossible(owner.i)&&contact(owner.i))reg.set({},position(owner.i),.2);
   // 4096th sparse owner is within the supported frozen-frame world domain.
   assert(position(owners.length-1).x+2<=100000);
   const service=owners.map(()=>({completed:0,wait:0,maxWait:0,first:0,attempted:0,broadphaseHolds:0,packed:0,retrySkipped:0}));
   const total={dispatches:0,pairTests:0,rigidIntervals:0,cells:0,candidates:0},peak={...total};
   const counts={clear:0,uncertain:0,budget:0,failed:0,stale:0};
   const times=[];let framesWithoutFeasibleService=0,framesFirstImpossible=0,exhaustions=0,packingSkipped=0,retrySkipped=0,fullExhaustions=0,cohortDeferred=0,cohortProbes=0;
   for(let f=0;f<spec.frames;f++){
    const requests=owners.map(request);if(f%2)requests.reverse();
    const before=reg.getTelemetry().queries,start=performance.now();
    const frame=scheduler.runFrame(requests,limits,policy);
    times.push(performance.now()-start);
    assert(frame.stable&&frame.budget.closed&&!frame.nativeCertified&&frame.runtimeAuthority==='orbit-sphere');
    assert.equal(frame.results.length,owners.length);
    assert.equal(new Set(frame.results.map(r=>r.owner)).size,owners.length);
    assert.equal(frame.budget.failed,0);
    assert.equal(reg.getTelemetry().queries-before,frame.budget.dispatches);
    const b=frame.budget.broadphase;
    const work={dispatches:frame.budget.dispatches,pairTests:frame.budget.pairTests,
     rigidIntervals:frame.budget.rigidIntervals,cells:b.cells,candidates:b.candidates};
    const hard={dispatches:limits.maxDispatches,pairTests:limits.maxPairTests,rigidIntervals:limits.maxRigidIntervals,
     cells:limits.maxBroadphaseCells,candidates:limits.maxBroadphaseCandidates};
    for(const k of Object.keys(work)){
     assert(work[k]>=0&&work[k]<=hard[k],spec.name+' exceeded '+k);
     total[k]+=work[k];peak[k]=Math.max(peak[k],work[k]);
    }
    assert.equal(b.remainingCells,limits.maxBroadphaseCells-b.cells);
    assert.equal(b.remainingCandidates,limits.maxBroadphaseCandidates-b.candidates);
    const first=frame.results[0].owner.i;service[first].first++;
    if(!policy)assert.equal(first,f%owners.length);
    framesFirstImpossible+=Number(impossible(first));
    let feasibleCompleted=0,held=0,packed=0,attempted=0,cooled=0,cohortHeld=0;
    for(const row of frame.results){
     const i=row.owner.i,a=service[i];counts[row.status]++;
     const complete=row.status==='clear'||row.status==='uncertain';
     // One-piece requests make every completed or broadphase-exhausted
     // query exactly one indexed dispatch. Narrowphase caps are ample.
     if(complete){
      assert(!impossible(i),'Constructed impossible request must not complete under original caps.');
      assert.equal(row.status,contact(i)?'uncertain':'clear',spec.name+' contact oracle');
      assert(!row.report.broadphaseBudgetExhausted);
      a.completed++;a.wait=0;a.attempted++;attempted++;feasibleCompleted++;
     }else{
      assert.equal(row.status,'budget');
      a.wait++;a.maxWait=Math.max(a.maxWait,a.wait);
      if(row.kind==='frozen')assert.equal(row.report.clearedPieces,0);
      else assert.equal(row.report.fraction,0);
      if(row.reason==='broadphase-budget'){
       assert.equal(row.report.broadphaseBudgetExhausted,true);
       if(row.kind==='frozen')assert.equal(row.report.pairTests,0);
       else assert.equal(row.report.rigidShapeSweep.intervals,0);
       a.broadphaseHolds++;a.attempted++;held++;attempted++;
      }else if(row.reason==='broadphase-packing-tail'){
       assert(!row.report.broadphaseBudgetExhausted);
       a.packed++;packed++;
      }else if(row.reason==='broadphase-retry-cooldown'){
       assert(!row.report.broadphaseBudgetExhausted);a.retrySkipped++;cooled++;
      }else if(row.reason==='broadphase-retry-cohort'){
       assert(!row.report.broadphaseBudgetExhausted);assert(row.allocation.broadphaseRetryPending);cohortHeld++;
      }else assert.equal(row.reason,'','Unexpected deferral reason');
     }
    }
    assert.equal(held,b.exhaustedQueries);assert.equal(packed,frame.broadphasePackingSkipped);
    assert.equal(attempted,frame.budget.dispatches);
    assert.equal(cooled,frame.broadphaseRetrySkipped);
    assert.equal(cohortHeld,frame.broadphaseRetryCohortDeferred);
    assert(frame.broadphaseRetryProbeSelected<=1);
    cohortDeferred+=cohortHeld;cohortProbes+=frame.broadphaseRetryProbeSelected;
    retrySkipped+=cooled;fullExhaustions+=frame.fullBroadphaseBudgetExhaustions;
    exhaustions+=held;packingSkipped+=packed;
    framesWithoutFeasibleService+=Number(feasibleCompleted===0);
   }
   const cohort=indices=>{
    if(!indices.length)return null;
    const records=indices.map(i=>service[i]),served=records.map(a=>a.completed);
    const completed=served.reduce((a,b)=>a+b,0),square=served.reduce((a,b)=>a+b*b,0);
    return {owners:records.length,completed,min:Math.min(...served),max:Math.max(...served),
     neverServed:served.filter(v=>v===0).length,neverAttempted:records.filter(a=>a.attempted===0).length,
     firstOpportunities:records.reduce((s,a)=>s+a.first,0),
     maxConsecutiveDeferrals:Math.max(...records.map(a=>a.maxWait)),
     broadphaseHolds:records.reduce((s,a)=>s+a.broadphaseHolds,0),
     packingSkips:records.reduce((s,a)=>s+a.packed,0),
     retrySkips:records.reduce((s,a)=>s+a.retrySkipped,0),
     jain:square?completed*completed/(records.length*square):null};
   };
   const ids=owners.map(o=>o.i),feasible=cohort(ids.filter(i=>!impossible(i))),blocked=cohort(ids.filter(impossible));
   assert.equal(counts.clear+counts.uncertain,feasible.completed);
   assert.equal(feasible.completed+counts.budget,spec.owners*spec.frames);
   if(blocked)assert.equal(blocked.completed,0);
   if(!mixed){
    const expected=dense?2:Math.min(16,spec.owners);
    assert.equal(feasible.completed,spec.frames*expected);
    assert.equal(framesWithoutFeasibleService,0);
   }
   // A new frame with adequate caps must retry a previously impossible
   // request. No permanent blacklist, stale clearance or cap increase
   // inside the scheduler. This recovery probe is excluded from metrics.
   let recovery=null;
   if(mixed){
    const recovered=scheduler.runFrame([request(owners[0])],{...limits,maxBroadphaseCells:128,
     maxBroadphaseCandidates:256},policy);
    assert.equal(recovered.results[0].status,contact(0)?'uncertain':'clear');
    assert.equal(recovered.budget.broadphase.exhaustedQueries,0);
    recovery={status:recovered.results[0].status,cells:recovered.budget.broadphase.cells,
     candidates:recovered.budget.broadphase.candidates};
   }
   const sorted=times.sort((a,b)=>a-b),pct=q=>sorted[Math.ceil(q*sorted.length)-1];
   scheduler.reset();reg.clear();
   return {counts,feasible,impossible:blocked,framesFirstImpossible,framesWithoutFeasibleService,
    exhaustions,packingSkipped,retrySkipped,fullExhaustions,cohortDeferred,cohortProbes,totalWork:total,peakWork:peak,recovery,
    latencyMs:{p50:pct(.5),p95:pct(.95),p99:pct(.99),max:sorted.at(-1)}};
  };
  const roundRobin=measure(undefined),agePriority=measure(age),packing=measure({...age,broadphasePacking:true});
  const retry=measure({...age,broadphasePacking:true,broadphaseRetryFrames:4});
  if(mixed)assert(retry.fullExhaustions>0&&retry.retrySkipped>0);
  else assert.equal(retry.retrySkipped,0);
  const backoff=measure({...age,broadphasePacking:true,broadphaseRetryFrames:4,broadphaseRetryMaxFrames:16});
  if(mixed)assert(backoff.fullExhaustions>0&&backoff.retrySkipped>0);
  else assert.equal(backoff.retrySkipped,0);
  const cohort=measure({...age,broadphasePacking:true,broadphaseRetryFrames:4,broadphaseRetryMaxFrames:16,broadphaseRetryProbePeriod:4});
  if(mixed)assert(cohort.fullExhaustions>0&&cohort.retrySkipped>0);
  else assert.equal(cohort.cohortProbes+cohort.cohortDeferred,0);
  scenarios[spec.name]={configuration:spec,limits,roundRobin,agePriority,packing,retry,backoff,cohort};
 }
 return {schema:'cocos-splines/broadphase-stress/v4',environment:'node-headless-not-native-cocos',
  notes:'Partial cycles are not starvation proofs. Impossible cohorts known by constructed work cost; feasible no-service frames are observations, not policy correctness failures. Recovery uses explicit larger caps. No runtime clearance or native timing claim.',scenarios};
}
module.exports={profileBroadphaseStress};
