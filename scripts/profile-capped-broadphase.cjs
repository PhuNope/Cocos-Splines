'use strict';
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const p=(x,y=0,z=0)=>({x,y,z});
/** Identical deterministic publications and fresh requests for all policies.
 * High-cap baseline still meters broadphase, isolating cap effects from
 * instrumentation. Counts bound work units, not elapsed/native CPU time. */
function profileCappedBroadphase(Registry,Scheduler,{quick=false}={}){
 const specs=[
  {name:'sparse_cell_bound',owners:64,frames:64,cells:32,candidates:256},
  {name:'dense_candidate_bound',owners:64,frames:64,cells:64,candidates:320,obstacles:128},
  {name:'mixed_fallback',owners:64,frames:64,cells:64,candidates:144,obstacles:64},
  {name:'changing_density',owners:64,frames:64,cells:48,candidates:24},
  {name:'impossible_single_query',owners:16,frames:16,cells:7,candidates:256}
 ];
 const base={maxDispatches:8,maxPairTests:256,maxRigidIntervals:256};
 const adaptive={initialPairTests:16,initialRigidIntervals:16,costLearning:'hysteresis'};
 const scenarios={};
 for(const original of specs){
  const spec=quick?{...original,owners:16,frames:16}:original;
  const limits={...base,maxBroadphaseCells:spec.cells,maxBroadphaseCandidates:spec.candidates};
  const referenceLimits={...base,maxBroadphaseCells:1000000,maxBroadphaseCandidates:1000000};
  const measure=(caps,policy)=>{
   const reg=new Registry(),scheduler=new Scheduler(reg),owners=Array.from({length:spec.owners},(_,i)=>({i}));
   const local=i=>p(i*24);
   const shared=spec.name==='dense_candidate_bound'||spec.name==='mixed_fallback';
   if(shared)for(let i=0;i<spec.obstacles;i++)reg.set({},spec.name==='mixed_fallback'&&i>0?p(i*24,24,24):p(0),.2);
   const moving=owners.map(()=>Array.from({length:8},()=>({})));
   const service=owners.map(()=>({completed:0,wait:0,maxWait:0,first:0}));
   const byKind={frozen:{requests:0,completed:0,broadphaseDeferred:0},rigid:{requests:0,completed:0,broadphaseDeferred:0}};
   const counts={clear:0,uncertain:0,budget:0,failed:0,stale:0};
   const reasons={broadphase:0,other:0};
   const total={dispatches:0,pairTests:0,rigidIntervals:0,cells:0,candidates:0},peak={...total};
   const times=[];let broadphaseExhaustions=0,framesWithBroadphaseExhaustion=0;
   let knownContacts=0,completedContacts=0,zeroNarrowphaseHolds=0,broadphasePackingSkipped=0;
   for(let frame=0;frame<spec.frames;frame++){
    const contact=new Set(),requests=[];
    for(const owner of owners){
     const i=owner.i,start=shared?p(0):local(i);
     if(shared)contact.add(owner);
     if(spec.name==='changing_density'){
      const n=(i+Math.floor(frame/4)*3)%9;
      if(n>0)contact.add(owner);
      for(let j=0;j<8;j++){
       if(j<n)reg.set(moving[i][j],start,.2);
       else reg.remove(moving[i][j]);
      }
     }
     const shape={kind:'sphere',center:start,radius:.2};
     const end=p(start.x+(spec.name==='mixed_fallback'&&i%2===0?100000:2));
     requests.push(i%2===0?{owner,kind:'frozen',pieces:[{start,end,shape,padding:0}],safetyGap:0,modelAllowance:0}:
      {owner,kind:'rigid',shape,motion:{pivot:start,displacement:p(2),axis:p(0,1),angle:0},safetyGap:0});
    }
    knownContacts+=contact.size;
    if(frame%2)requests.reverse();
    const before=reg.getTelemetry().queries,start=performance.now();
    const result=scheduler.runFrame(requests,caps,policy);
    times.push(performance.now()-start);
    assert(result.stable&&result.budget.closed&&!result.nativeCertified&&result.runtimeAuthority==='orbit-sphere');
    assert.equal(result.results.length,spec.owners);
    assert.equal(new Set(result.results.map(r=>r.owner)).size,spec.owners);
    assert.equal(result.budget.failed,0);
    assert.equal(reg.getTelemetry().queries-before,result.budget.dispatches);
    broadphasePackingSkipped+=result.broadphasePackingSkipped;
    const b=result.budget.broadphase;assert(b);
    assert.equal(b.remainingCells,caps.maxBroadphaseCells-b.cells);
    assert.equal(b.remainingCandidates,caps.maxBroadphaseCandidates-b.candidates);
    const work={dispatches:result.budget.dispatches,pairTests:result.budget.pairTests,
     rigidIntervals:result.budget.rigidIntervals,cells:b.cells,candidates:b.candidates};
    const hard={dispatches:caps.maxDispatches,pairTests:caps.maxPairTests,rigidIntervals:caps.maxRigidIntervals,
     cells:caps.maxBroadphaseCells,candidates:caps.maxBroadphaseCandidates};
    for(const k of Object.keys(work)){
     assert(work[k]>=0&&work[k]<=hard[k],spec.name+' exceeded '+k);
     total[k]+=work[k];peak[k]=Math.max(peak[k],work[k]);
    }
    if(!policy)assert.equal(result.results[0].owner,owners[frame%owners.length]);
    service[result.results[0].owner.i].first++;
    let frameExhausted=0;
    for(const row of result.results){
     const owner=service[row.owner.i],kind=byKind[row.kind];
     kind.requests++;counts[row.status]++;
     if(row.status==='clear'||row.status==='uncertain'){
      assert.equal(row.status,contact.has(row.owner)?'uncertain':'clear',spec.name+' independent contact oracle');
      if(contact.has(row.owner))completedContacts++;
      assert(!row.report.broadphaseBudgetExhausted);
      owner.completed++;owner.wait=0;kind.completed++;
     }else{
      assert.equal(row.status,'budget');
      owner.wait++;owner.maxWait=Math.max(owner.maxWait,owner.wait);
      if(row.kind==='frozen')assert.equal(row.report.clearedPieces,0);
      else assert.equal(row.report.fraction,0);
      if(row.reason==='broadphase-budget'){
       assert.equal(row.report.broadphaseBudgetExhausted,true);
       if(row.kind==='frozen')assert.equal(row.report.pairTests,0);
       else assert.equal(row.report.rigidShapeSweep.intervals,0);
       zeroNarrowphaseHolds++;kind.broadphaseDeferred++;frameExhausted++;reasons.broadphase++;
      }else{
       assert(!row.report.broadphaseBudgetExhausted);reasons.other++;
      }
     }
    }
    assert.equal(frameExhausted,b.exhaustedQueries);
    broadphaseExhaustions+=b.exhaustedQueries;
    framesWithBroadphaseExhaustion+=Number(frameExhausted>0);
   }
   const served=service.map(a=>a.completed),completed=served.reduce((a,b)=>a+b,0);
   const square=served.reduce((a,b)=>a+b*b,0),ordered=[...times].sort((a,b)=>a-b),pct=q=>ordered[Math.ceil(q*ordered.length)-1];
   assert.equal(completed+counts.budget,spec.owners*spec.frames);
   assert.equal(reasons.broadphase+reasons.other,counts.budget);
   assert.equal(zeroNarrowphaseHolds,broadphaseExhaustions);
   assert.equal(counts.uncertain,completedContacts);
   if(!policy&&spec.frames%spec.owners===0)assert(service.every(a=>a.first===spec.frames/spec.owners));
   scheduler.reset();reg.clear();
   return {counts,reasons,byKind,completed,completionRate:completed/(spec.owners*spec.frames),
    knownContacts,completedContacts,zeroNarrowphaseHolds,broadphaseExhaustions,framesWithBroadphaseExhaustion,broadphasePackingSkipped,
    totalWork:total,peakWork:peak,
    service:{min:Math.min(...served),max:Math.max(...served),neverServed:served.filter(n=>n===0).length,
     maxConsecutiveDeferrals:Math.max(...service.map(a=>a.maxWait)),jain:square?completed*completed/(spec.owners*square):null},
    latencyMs:{p50:pct(.5),p95:pct(.95),p99:pct(.99),max:ordered.at(-1)}};
  };
  const reference=measure(referenceLimits,undefined),roundRobin=measure(limits,undefined),agePriority=measure(limits,adaptive);
  assert.equal(reference.broadphaseExhaustions,0);
  assert.equal(reference.completed,spec.frames*base.maxDispatches);
  for(const row of [roundRobin,agePriority]){
   assert(row.broadphaseExhaustions>0,spec.name+' must exercise cap');
   assert(row.completed<=reference.completed);
   if(spec.name==='sparse_cell_bound'){
    assert.equal(row.completed,spec.frames*4);assert.equal(row.peakWork.cells,32);
   }
   if(spec.name==='dense_candidate_bound'){
    assert.equal(row.completed,spec.frames*2);assert.equal(row.peakWork.candidates,320);
   }
   if(spec.name==='impossible_single_query'){
    assert.equal(row.completed,0);assert.equal(row.service.neverServed,spec.owners);
   }
  }
  if(spec.name==='sparse_cell_bound'||spec.name==='dense_candidate_bound'){
   assert.equal(roundRobin.service.min,roundRobin.service.max);
   assert.equal(roundRobin.service.neverServed,0);
  }
  const broadphasePacking=measure(limits,{...adaptive,broadphasePacking:true});
  assert(broadphasePacking.completed<=reference.completed);
  scenarios[spec.name]={configuration:spec,limits,referenceLimits,reference,roundRobin,agePriority,broadphasePacking};
 }
 return {schema:'cocos-splines/capped-broadphase/v2',environment:'node-headless-not-native-cocos',
  notes:'High-cap metered round-robin baseline. Timings observational. Start-contact oracle only for constructed workload. No guarantee of service for requests larger than caps, native performance or motion admission.',adaptivePolicy:adaptive,scenarios};
}
module.exports={profileCappedBroadphase};
