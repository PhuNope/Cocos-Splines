'use strict';
// Deterministic work/fairness gates plus observational headless timings.
const assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const p=(x,y=0,z=0)=>({x,y,z});
function profileFrames(SplineProximityRegistry,SplineFrameQueryScheduler,options={}){
 const scenarios={};
 const measure=(name,n,frames,limits,dense=false)=>{
  const registry=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(registry);
  const owners=Array.from({length:n},(_,i)=>({i}));
  // Sparse participants have independent corridors. Dense participants
  // start overlapped, a deliberate adversarial possible-contact case.
  const point=i=>p(dense?0:(i%32)*12,0,dense?0:Math.floor(i/32)*12);
  for(const owner of owners)registry.set(owner,point(owner.i),.2);
  const buildRequests=()=>owners.map(owner=>{
   const start=point(owner.i),end=p(start.x+2,start.y,start.z),shape={kind:'sphere',center:start,radius:.2};
   return owner.i%2===0?{owner,kind:'frozen',pieces:[{start,end,shape,padding:0}],safetyGap:0,modelAllowance:0}:
    {owner,kind:'rigid',shape,motion:{pivot:start,displacement:p(2),axis:p(0,1),angle:0},safetyGap:0};
  });
  const first=new Uint32Array(n),served=new Uint32Array(n),last=new Int32Array(n).fill(-1),wait=new Uint32Array(n);
  const statuses={clear:0,uncertain:0,budget:0,failed:0,stale:0};
  const max={dispatches:0,pairTests:0,rigidIntervals:0},total={dispatches:0,pairTests:0,rigidIntervals:0};
  const caps={dispatches:limits.maxDispatches,pairTests:limits.maxPairTests,rigidIntervals:limits.maxRigidIntervals};
  const times=[];let maxGap=0;
  for(let f=0;f<frames;f++){
   const requests=buildRequests();
   if(f%2)requests.reverse();
   const before=registry.getTelemetry().queries,start=performance.now(),r=scheduler.runFrame(requests,limits);
   times.push(performance.now()-start);
   assert(r.stable&&r.budget.closed&&!r.nativeCertified&&r.runtimeAuthority==='orbit-sphere');
   assert.equal(r.results.length,n);assert.equal(new Set(r.results.map(x=>x.owner)).size,n);
   assert.equal(r.results[0].owner,owners[f%n]);
   first[r.results[0].owner.i]++;
   assert.equal(registry.getTelemetry().queries-before,r.budget.dispatches);
   for(const k of Object.keys(max)){
    assert(r.budget[k]<=caps[k],name+' budget exceeded: '+k);
    max[k]=Math.max(max[k],r.budget[k]);total[k]+=r.budget[k];
   }
   assert.equal(r.budget.failed,0);
   for(const result of r.results){
    statuses[result.status]++;
    const i=result.owner.i;
    if(result.status==='clear'||result.status==='uncertain'){
     if(dense)assert.equal(result.status,'uncertain','Overlapping participants must not be cleared.');
     else assert.equal(result.status,'clear','Independent sparse corridors should clear.');
     served[i]++;if(last[i]>=0)maxGap=Math.max(maxGap,f-last[i]);
     last[i]=f;wait[i]=0;
    }else{
     assert.equal(result.status,'budget');wait[i]++;
     if(result.report&&result.kind==='rigid')assert.equal(result.report.fraction,0);
    }
   }
  }
  const minFirst=Math.min(...first),maxFirst=Math.max(...first),minServed=Math.min(...served),maxServed=Math.max(...served);
  assert(maxFirst-minFirst<=1);
  if(dense){
   assert(statuses.uncertain>0,'Crowded start contacts must complete conservative holds.');
   assert.equal(statuses.clear,0);
  }
  if(!dense&&frames%n===0){
   assert(minServed>0);assert.equal(minServed,maxServed,'Complete round-robin cycles must distribute equal-cost service equally.');
   assert.equal(statuses.clear,frames*Math.min(n,limits.maxDispatches));
   assert(maxGap<=n);
  }
  assert.equal(Object.values(statuses).reduce((a,b)=>a+b,0),n*frames);
  const sorted=times.sort((a,b)=>a-b),pct=q=>sorted[Math.max(0,Math.ceil(q*sorted.length)-1)];
  scenarios[name]={owners:n,frames,limits,statuses,firstOpportunity:{min:minFirst,max:maxFirst},
   service:{min:minServed,max:maxServed,neverServed:Array.from(served).filter(x=>x===0).length,
    maxGapBetweenServices:maxGap,maxTrailingWait:Math.max(...wait)},
   budgetDeferralRate:statuses.budget/(n*frames),maxWork:max,totalWork:total,
   utilization:Object.fromEntries(Object.keys(total).map(k=>[k,caps[k]?total[k]/(caps[k]*frames):null])),
   latencyMs:{p50:pct(.5),p95:pct(.95),p99:pct(.99),max:sorted.at(-1)}};
  scheduler.reset();registry.clear();
 };
 measure('sparse_64_full_cycle',64,64,{maxDispatches:8,maxPairTests:64,maxRigidIntervals:64});
 if(!options.quick){
  measure('sparse_256_full_cycle',256,256,{maxDispatches:16,maxPairTests:128,maxRigidIntervals:128});
  measure('sparse_1024_partial_cycle',1024,32,{maxDispatches:32,maxPairTests:256,maxRigidIntervals:256});
  measure('dense_128_contention',128,64,{maxDispatches:16,maxPairTests:32,maxRigidIntervals:32},true);
 }
 return scenarios;
}

/** Paired policy comparison. Separate identical registries and fresh
 * requests prevent carry-over from one policy to the other. No timing
 * ratio or assumption that adaptive always wins is a correctness gate. */
function comparePolicies(Registry,Scheduler,options={}){
 const policy={initialPairTests:4,initialRigidIntervals:4,headroom:1.5,...options.adaptivePolicy};
 const workloads=[
  {name:'mixed_cost',owners:64,frames:96,limits:{maxDispatches:16,maxPairTests:96,maxRigidIntervals:96}},
  {name:'changing_contention',owners:64,frames:128,limits:{maxDispatches:16,maxPairTests:64,maxRigidIntervals:64}},
  {name:'dense_overlaps',owners:32,frames:64,limits:{maxDispatches:16,maxPairTests:64,maxRigidIntervals:64}}
 ];
 const result={};
 const measure=(spec,adaptive)=>{
  const registry=new Registry(),scheduler=new Scheduler(registry,options.stopAtStart??true),n=spec.owners;
  const owners=Array.from({length:n},(_,i)=>({i}));
  const position=i=>p((i%16)*12,0,Math.floor(i/16)*12);
  const obstacleIds=owners.map(()=>Array.from({length:8},()=>({})));
  for(const owner of owners)registry.set(owner,position(owner.i),.2);
  const state=owners.map(()=>({served:0,wait:0,maxWait:0,first:0}));
  const counts={clear:0,uncertain:0,budget:0,failed:0,stale:0};
  const byKind={frozen:{requests:0,completed:0,budget:0},rigid:{requests:0,completed:0,budget:0}};
  const work={dispatches:0,pairTests:0,rigidIntervals:0},peak={...work};
  const caps={dispatches:spec.limits.maxDispatches,pairTests:spec.limits.maxPairTests,rigidIntervals:spec.limits.maxRigidIntervals};
  const wasted={pairTests:0,rigidIntervals:0},times=[];
  let peakWait=0,firstMaxAge=0,packingSkipped=0;
  for(let frame=0;frame<spec.frames;frame++){
   const requests=[],contact=new Set();
   for(const owner of owners){
    const i=owner.i,start=position(i),end=p(start.x+2,0,start.z),shape={kind:'sphere',center:start,radius:.2};
    // Vary actual indexed obstacle work without sharing overlapping
    // corridors between owners. An independent contact oracle knows
    // which owners have a centered obstacle at the starting pivot.
    const count=spec.name==='changing_contention'?((i+Math.floor(frame/16)*3)%8):
      spec.name==='dense_overlaps'?8:i%8;
    const blocked=spec.name==='dense_overlaps'||(i+Math.floor(frame/16))%11===0;
    if(blocked)contact.add(owner);
    for(let j=0;j<8;j++){
     const id=obstacleIds[i][j];
     if(j<count||(j===0&&blocked)){
      // Near broadphase but outside the exact swept sphere except
      // for the known start overlap. Keep all positions deterministic.
      const center=j===0&&blocked?start:p(start.x+.25+j*.2,.5,start.z);
      registry.set(id,center,.2);
     }else registry.remove(id);
    }
    requests.push(i%2===0?{owner,kind:'frozen',pieces:[{start,end,shape,padding:0}],safetyGap:0,modelAllowance:0}:
     {owner,kind:'rigid',shape,motion:{pivot:start,displacement:p(2),axis:p(0,1),angle:0},safetyGap:0});
   }
   if(frame%2)requests.reverse();
   const before=registry.getTelemetry().queries,start=performance.now();
   const r=scheduler.runFrame(requests,spec.limits,adaptive?policy:undefined);
   times.push(performance.now()-start);
   assert(r.stable&&r.budget.closed&&!r.nativeCertified&&r.runtimeAuthority==='orbit-sphere');
   assert.equal(r.policy,adaptive?'adaptive':'round-robin');
   packingSkipped+=r.packingSkipped;
   assert.equal(r.results.length,n);assert.equal(new Set(r.results.map(x=>x.owner)).size,n);
   assert.equal(registry.getTelemetry().queries-before,r.budget.dispatches);
   const first=state[r.results[0].owner.i];first.first++;firstMaxAge=Math.max(firstMaxAge,first.wait);
   for(const k of Object.keys(work)){assert(r.budget[k]<=caps[k]);work[k]+=r.budget[k];peak[k]=Math.max(peak[k],r.budget[k]);}
   for(const row of r.results){
    const a=state[row.owner.i],kind=byKind[row.kind];kind.requests++;counts[row.status]++;
    if(adaptive){assert(row.allocation);assert(row.allocation.effectiveWorkCap<=row.allocation.requestedWorkCap);}
    if(row.status==='clear'||row.status==='uncertain'){
     if(contact.has(row.owner))assert.equal(row.status,'uncertain','Known overlap must never clear.');
     kind.completed++;a.served++;a.wait=0;
    }else{
     assert.equal(row.status,'budget');kind.budget++;a.wait++;a.maxWait=Math.max(a.maxWait,a.wait);peakWait=Math.max(peakWait,a.wait);
     if(row.kind==='frozen')wasted.pairTests+=row.report?.pairTests??0;
     else{wasted.rigidIntervals+=row.report?.rigidShapeSweep?.intervals??0;assert.equal(row.report.fraction,0);}
    }
   }
  }
  assert.equal(Object.values(counts).reduce((a,b)=>a+b,0),n*spec.frames);
  if(!adaptive)assert(Math.max(...state.map(x=>x.first))-Math.min(...state.map(x=>x.first))<=1);
  assert(wasted.pairTests<=work.pairTests&&wasted.rigidIntervals<=work.rigidIntervals);
  const served=state.map(x=>x.served),sum=served.reduce((a,b)=>a+b,0),squares=served.reduce((a,b)=>a+b*b,0);
  const sorted=times.sort((a,b)=>a-b),pct=q=>sorted[Math.max(0,Math.ceil(q*sorted.length)-1)];
  const report={policy:adaptive?'adaptive':'round-robin',counts,byKind,completed:sum,
   completionRate:sum/(n*spec.frames),deferralRate:counts.budget/(n*spec.frames),
   service:{min:Math.min(...served),max:Math.max(...served),neverServed:served.filter(x=>x===0).length,
    maxConsecutiveDeferrals:peakWait,jain:squares?sum*sum/(n*squares):null,firstMaxAge},
   totalWork:work,peakWork:peak,wastedOnBudget:wasted,packingSkipped,
   utilization:Object.fromEntries(Object.keys(work).map(k=>[k,caps[k]?work[k]/(caps[k]*spec.frames):null])),
   latencyMs:{p50:pct(.5),p95:pct(.95),p99:pct(.99),max:sorted.at(-1)}};
  scheduler.reset();registry.clear();return report;
 };
 for(const spec of (options.quick?[{...workloads[0],owners:16,frames:24}]:workloads)){
  const roundRobin=measure(spec,false),adaptive=measure(spec,true);
  result[spec.name]={configuration:spec,roundRobin,adaptive,
   delta:{completed:adaptive.completed-roundRobin.completed,
    deferralRate:adaptive.deferralRate-roundRobin.deferralRate,
    maxConsecutiveDeferrals:adaptive.service.maxConsecutiveDeferrals-roundRobin.service.maxConsecutiveDeferrals,
    p95Ms:adaptive.latencyMs.p95-roundRobin.latencyMs.p95}};
 }
 return {adaptivePolicy:policy,stopAtStart:options.stopAtStart??true,scenarios:result};
}

module.exports={profileFrames,comparePolicies};
if(require.main===module){
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
 const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-frame-query-profile-'));
 try{
  cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp],{stdio:'pipe'});
  const {SplineProximityRegistry}=require(path.join(tmp,'Core/SplineProximity.js'));
  const {SplineFrameQueryScheduler}=require(path.join(tmp,'Core/SplineFrameQueryScheduler.js'));
  const scenarios=profileFrames(SplineProximityRegistry,SplineFrameQueryScheduler);
  const comparison=comparePolicies(SplineProximityRegistry,SplineFrameQueryScheduler);
  const exhaustiveComparison=comparePolicies(SplineProximityRegistry,SplineFrameQueryScheduler,{stopAtStart:false});
  const hysteresisComparison=comparePolicies(SplineProximityRegistry,SplineFrameQueryScheduler,
   {adaptivePolicy:{costLearning:'hysteresis',shrinkAfter:3}});
  const packingComparison=comparePolicies(SplineProximityRegistry,SplineFrameQueryScheduler,
   {adaptivePolicy:{costLearning:'hysteresis',shrinkAfter:3,workPacking:true,protectAfter:8}});
  const {SplineSpatialHash3D}=require(path.join(tmp,'Core/SplineSpatialHash3D.js'));
  const broadphaseCollection=require('./profile-broadphase-collection.cjs').profileBroadphaseCollection(SplineSpatialHash3D);
  const cappedBroadphase=require('./profile-capped-broadphase.cjs').profileCappedBroadphase(SplineProximityRegistry,SplineFrameQueryScheduler);
  const broadphaseStress=require('./profile-broadphase-stress.cjs').profileBroadphaseStress(SplineProximityRegistry,SplineFrameQueryScheduler);
  const broadphaseRecovery=require('./profile-broadphase-recovery.cjs').profileBroadphaseRecovery(SplineProximityRegistry,SplineFrameQueryScheduler);
  const report={schema:'cocos-splines/frame-query-profile/v13',environment:'node-headless-not-native-cocos',
   generatedAt:new Date().toISOString(),node:process.version,commit:process.env.GITHUB_SHA||process.env.BUILD_SHA||null,
   notes:'Timing observational only. Deterministic work and fairness gates; partial cycles do not demonstrate complete service. No runtime clearance.',scenarios,comparison,exhaustiveComparison,hysteresisComparison,packingComparison,broadphaseCollection,cappedBroadphase,broadphaseStress,broadphaseRecovery};
  const output=path.join(root,'builds','frame-query-profile-v2.json');
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  for(const [name,row] of Object.entries(scenarios))console.log('FRAME QUERY PROFILE',name,
   'p95ms='+row.latencyMs.p95.toFixed(3),'deferred='+row.budgetDeferralRate.toFixed(4),
   'served='+row.service.min+'..'+row.service.max);
  for(const [name,row] of Object.entries(comparison.scenarios))console.log('FRAME POLICY COMPARISON',name,
   'completed='+row.roundRobin.completed+'/'+row.adaptive.completed,
   'maxWait='+row.roundRobin.service.maxConsecutiveDeferrals+'/'+row.adaptive.service.maxConsecutiveDeferrals,
   'p95ms='+row.roundRobin.latencyMs.p95.toFixed(3)+'/'+row.adaptive.latencyMs.p95.toFixed(3));
  for(const [name,row] of Object.entries(exhaustiveComparison.scenarios))console.log('FRAME POLICY EXHAUSTIVE',name,
   'completed='+row.roundRobin.completed+'/'+row.adaptive.completed,
   'maxWait='+row.roundRobin.service.maxConsecutiveDeferrals+'/'+row.adaptive.service.maxConsecutiveDeferrals);
  for(const [name,row] of Object.entries(hysteresisComparison.scenarios))console.log('FRAME POLICY HYSTERESIS',name,
   'completed='+row.roundRobin.completed+'/'+row.adaptive.completed,
   'maxWait='+row.roundRobin.service.maxConsecutiveDeferrals+'/'+row.adaptive.service.maxConsecutiveDeferrals,
   'p95ms='+row.roundRobin.latencyMs.p95.toFixed(3)+'/'+row.adaptive.latencyMs.p95.toFixed(3));
  for(const [name,row] of Object.entries(packingComparison.scenarios))console.log('FRAME POLICY PACKING',name,
   'completed='+row.roundRobin.completed+'/'+row.adaptive.completed,
   'maxWait='+row.roundRobin.service.maxConsecutiveDeferrals+'/'+row.adaptive.service.maxConsecutiveDeferrals,
   'skipped='+row.adaptive.packingSkipped,'p95ms='+row.adaptive.latencyMs.p95.toFixed(3));
  for(const [name,row] of Object.entries(broadphaseCollection.scenarios))console.log('BROADPHASE COLLECTION',name,
   'queries='+row.queries,'cells='+row.visitedCells,'fallback='+row.fallbackQueries,
   'candidates='+row.selectedCandidates,'entriesAvoided='+row.intermediateOwnerEntriesAvoided,
   'p95BatchMeanMs='+row.batchMeanMsPerQuery.legacy.p95.toFixed(4)+'/'+row.batchMeanMsPerQuery.streamed.p95.toFixed(4));
  for(const [name,row] of Object.entries(cappedBroadphase.scenarios))console.log('CAPPED BROADPHASE',name,
   'completed='+row.reference.completed+'/'+row.roundRobin.completed+'/'+row.agePriority.completed,
   'maxWait='+row.roundRobin.service.maxConsecutiveDeferrals+'/'+row.agePriority.service.maxConsecutiveDeferrals,
   'exhaustions='+row.roundRobin.broadphaseExhaustions+'/'+row.agePriority.broadphaseExhaustions,
   'peakCells='+row.roundRobin.peakWork.cells+'/'+row.agePriority.peakWork.cells,
   'peakCandidates='+row.roundRobin.peakWork.candidates+'/'+row.agePriority.peakWork.candidates);
  for(const [name,row] of Object.entries(cappedBroadphase.scenarios))console.log('BROADPHASE PACKING',name,
   'completed='+row.agePriority.completed+'/'+row.broadphasePacking.completed,
   'maxWait='+row.agePriority.service.maxConsecutiveDeferrals+'/'+row.broadphasePacking.service.maxConsecutiveDeferrals,
   'exhaustions='+row.agePriority.broadphaseExhaustions+'/'+row.broadphasePacking.broadphaseExhaustions,
   'skipped='+row.broadphasePacking.broadphasePackingSkipped);
  for(const [name,row] of Object.entries(broadphaseStress.scenarios))console.log('BROADPHASE STRESS',name,
   'feasibleCompleted='+[row.roundRobin,row.agePriority,row.packing].map(p=>p.feasible.completed).join('/'),
   'feasibleNeverServed='+[row.roundRobin,row.agePriority,row.packing].map(p=>p.feasible.neverServed).join('/'),
   'noFeasibleServiceFrames='+[row.roundRobin,row.agePriority,row.packing].map(p=>p.framesWithoutFeasibleService).join('/'),
   'maxWait='+[row.roundRobin,row.agePriority,row.packing].map(p=>p.feasible.maxConsecutiveDeferrals).join('/'));
  for(const [name,row] of Object.entries(broadphaseStress.scenarios))console.log('BROADPHASE RETRY',name,
   'feasibleCompleted='+row.packing.feasible.completed+'/'+row.retry.feasible.completed,
   'noFeasibleServiceFrames='+row.packing.framesWithoutFeasibleService+'/'+row.retry.framesWithoutFeasibleService,
   'fullExhaustions='+row.retry.fullExhaustions,'retrySkipped='+row.retry.retrySkipped);
  for(const [name,row] of Object.entries(broadphaseStress.scenarios))console.log('BROADPHASE BACKOFF',name,
   'feasibleCompleted='+row.retry.feasible.completed+'/'+row.backoff.feasible.completed,
   'noFeasibleServiceFrames='+row.retry.framesWithoutFeasibleService+'/'+row.backoff.framesWithoutFeasibleService,
   'fullExhaustions='+row.retry.fullExhaustions+'/'+row.backoff.fullExhaustions,
   'retrySkipped='+row.retry.retrySkipped+'/'+row.backoff.retrySkipped);
  for(const [name,row] of Object.entries(broadphaseStress.scenarios))console.log('BROADPHASE COHORT',name,
   'feasibleCompleted='+row.backoff.feasible.completed+'/'+row.cohort.feasible.completed,
   'noFeasibleServiceFrames='+row.backoff.framesWithoutFeasibleService+'/'+row.cohort.framesWithoutFeasibleService,
   'cohortProbes='+row.cohort.cohortProbes,'cohortDeferred='+row.cohort.cohortDeferred);
  for(const [name,row] of Object.entries(broadphaseRecovery.scenarios))console.log('BROADPHASE RECOVERY',name,
   'firstCompletedFrame='+row.baseline.recoveredAt+'/'+row.revisionHint.recoveredAt,
   'holds='+row.baseline.holds+'/'+row.revisionHint.holds);
  console.log('FRAME QUERY PROFILE PASS: '+output);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
