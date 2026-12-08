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
module.exports={profileFrames};
if(require.main===module){
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
 const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-frame-query-profile-'));
 try{
  cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp],{stdio:'pipe'});
  const {SplineProximityRegistry}=require(path.join(tmp,'Core/SplineProximity.js'));
  const {SplineFrameQueryScheduler}=require(path.join(tmp,'Core/SplineFrameQueryScheduler.js'));
  const scenarios=profileFrames(SplineProximityRegistry,SplineFrameQueryScheduler);
  const report={schema:'cocos-splines/frame-query-profile/v1',environment:'node-headless-not-native-cocos',
   generatedAt:new Date().toISOString(),node:process.version,commit:process.env.GITHUB_SHA||process.env.BUILD_SHA||null,
   notes:'Timing observational only. Deterministic work and fairness gates; partial cycles do not demonstrate complete service. No runtime clearance.',scenarios};
  const output=path.join(root,'builds','frame-query-profile-v2.json');
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  for(const [name,row] of Object.entries(scenarios))console.log('FRAME QUERY PROFILE',name,
   'p95ms='+row.latencyMs.p95.toFixed(3),'deferred='+row.budgetDeferralRate.toFixed(4),
   'served='+row.service.min+'..'+row.service.max);
  console.log('FRAME QUERY PROFILE PASS: '+output);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
