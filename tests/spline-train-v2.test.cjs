'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'spline-train-'));
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit','false','--outDir',dir],{stdio:'pipe'});
 const {compileTrainRoute,locateTrainCars,normalizeTrainHead,advanceTrainHead,trainProgressAtDistance,trainHistoryDiscardCount,locateTrainDistance,trainChordAxes,solveTrainWheelbase,trainWheelbaseSampleEnvelope,compileTrainAuthoredTrafficFootprint,compileTrainDynamicAuthoredTrafficFootprint,compileTrainCoupledTrafficFootprint,compileTrainDynamicCoupledTrafficFootprint,compileTrainDynamicBounds,solveTrainCoupler,trainCouplerGapRange,advanceTrainSlackMotion,advanceTrainSlackPropagation,reconcileTrainTrafficSlack,advanceTrainEndpointSlack,planTrainTrafficBrake,compileTrainCouplerBudget,compileTrainCouplerLayout,trainTrafficEnvelope,compileTrainSpacing,compileTrainLengthSpacing,normalizeSpacedTrainHead,locateSpacedTrainCars,advanceSpacedTrainHead}=require(dir+'/Core/SplineTrainMath.js');
 const arc=(length)=>[{progress:0,distance:0},{progress:.5,distance:length*.25},{progress:1,distance:length}];
 const leg=(length,backwards=false)=>({arc:arc(length),backwards});
 const route=compileTrainRoute([leg(10),leg(20,true)],false);
 assert.equal(trainHistoryDiscardCount(route,16.5,6,.5),0);
 assert.equal(trainHistoryDiscardCount(route,16.5001,6,.5),1);
 assert.equal(trainHistoryDiscardCount(route,30,0,0),1);
 assert.equal(route.length,30);assert.equal(trainProgressAtDistance(arc(10),2.5),.5);
 assert.equal(normalizeTrainHead(route,0,3,4),8);
 assert.deepEqual(locateTrainCars(route,14,3,4).map(x=>[x.legIndex,x.routeDistance]),[[1,14],[1,10],[0,6]]);
 assert.equal(locateTrainCars(route,10,1,1)[0].progress,1);
 assert.equal(locateTrainCars(route,30,1,1)[0].progress,0);
 assert.deepEqual(advanceTrainHead(route,28,4,2,3,4),{distance:30,arrived:true});
 assert.throws(()=>normalizeTrainHead(route,0,10,4),/fit/);
 const loop=compileTrainRoute([leg(10),leg(20)],true);
 assert.deepEqual(locateTrainCars(loop,2,3,4).map(x=>x.routeDistance),[2,28,24]);
 assert.deepEqual(advanceTrainHead(loop,28,4,2,3,4),{distance:6,arrived:false});
 assert.throws(()=>normalizeTrainHead(loop,0,8,4),/fit/);
 assert.equal(normalizeTrainHead(loop,4.1,3,1),4.1);
 assert.equal(normalizeTrainHead(loop,30-Number.EPSILON*16,1,1),30-Number.EPSILON*16);
 assert.deepEqual(locateTrainDistance(route,-4),{legIndex:0,progress:0,routeDistance:0});
 assert.deepEqual(locateTrainDistance(route,99),{legIndex:1,progress:0,routeDistance:30});
 assert.deepEqual(locateTrainDistance(loop,-2),locateTrainDistance(loop,28));
 assert.deepEqual(locateTrainDistance(loop,30),locateTrainDistance(loop,0));
 assert.throws(()=>locateTrainDistance(route,NaN));
 const layout=compileTrainSpacing([6,4,7]);
 assert.deepEqual(layout,{offsets:[0,4,11],tail:11,loopMinimum:17});
 assert(Object.isFrozen(layout)&&Object.isFrozen(layout.offsets));
 assert.equal(normalizeSpacedTrainHead(route,0,layout),11);
 assert.deepEqual(locateSpacedTrainCars(route,14,layout).map(x=>[x.legIndex,x.routeDistance]),[[1,14],[1,10],[0,3]]);
 assert.deepEqual(locateSpacedTrainCars(loop,2,layout).map(x=>x.routeDistance),[2,28,21]);
 assert.deepEqual(advanceSpacedTrainHead(route,28,4,2,layout),{distance:30,arrived:true});
 assert.deepEqual(advanceSpacedTrainHead(loop,28,4,2,layout),{distance:6,arrived:false});
 assert.equal(normalizeSpacedTrainHead(loop,0,compileTrainSpacing([19,4,7])),0);
 assert.throws(()=>normalizeSpacedTrainHead(loop,0,compileTrainSpacing([20,4,7])),/fit/);
 assert.throws(()=>normalizeSpacedTrainHead(route,0,compileTrainSpacing([1,31])),/fit/);
 assert.equal(normalizeSpacedTrainHead(route,0,compileTrainSpacing([10000])),0);
 for(const gaps of [[],[0],[NaN],[Infinity],[10001],Array(129).fill(1),Array(2)])assert.throws(()=>compileTrainSpacing(gaps));
 assert.equal(compileTrainSpacing(Array(128).fill(10000)).tail,1270000);
 // Uniform integer gaps reproduce old route math exactly.
 for(const r of [route,loop])for(const d of [-1,0,10,29,30,31])
  assert.deepEqual(locateSpacedTrainCars(r,d,compileTrainSpacing([4,4,4])),locateTrainCars(r,d,3,4));
 const lengthLayout=compileTrainLengthSpacing([6,4,2],1);
 assert.deepEqual(lengthLayout,{offsets:[0,6,10],tail:10,loopMinimum:15,openFront:3,openRear:1});
 assert.equal(normalizeSpacedTrainHead(route,0,lengthLayout),11);
 assert.equal(normalizeSpacedTrainHead(route,30,lengthLayout),27);
 assert.deepEqual(locateSpacedTrainCars(route,14,lengthLayout).map(x=>x.routeDistance),[14,8,4]);
 assert.deepEqual(locateSpacedTrainCars(loop,2,lengthLayout).map(x=>x.routeDistance),[2,26,22]);
 assert.deepEqual(advanceSpacedTrainHead(route,26,4,2,lengthLayout),{distance:27,arrived:true});
 assert.deepEqual(advanceSpacedTrainHead(loop,28,4,2,lengthLayout),{distance:6,arrived:false});
 const tight=compileTrainLengthSpacing([10,20],0);
 assert.equal(normalizeSpacedTrainHead(route,0,tight),25);
 assert.equal(normalizeSpacedTrainHead(route,30,tight),25);
 assert.equal(normalizeSpacedTrainHead(loop,0,tight),0);
 assert.throws(()=>normalizeSpacedTrainHead(route,0,compileTrainLengthSpacing([10,20],1)),/fit/);
 assert.throws(()=>normalizeSpacedTrainHead(loop,0,compileTrainLengthSpacing([10,20],1)),/fit/);
 const single=compileTrainLengthSpacing([6],1);
 assert.equal(normalizeSpacedTrainHead(route,0,single),3);
 assert.equal(normalizeSpacedTrainHead(route,30,single),27);
 assert.equal(single.loopMinimum,7);
 assert.equal(compileTrainLengthSpacing(Array(128).fill(5000),5000).loopMinimum,1280000);
 for(const lengths of [[],[NaN],[0],[5001],Array(129).fill(1),Array(2)])assert.throws(()=>compileTrainLengthSpacing(lengths,0));
 for(const gap of [-1,NaN,Infinity,5001])assert.throws(()=>compileTrainLengthSpacing([1],gap));
 const p=(x,y=0,z=0)=>({x,y,z}),up=p(0,1);
 const reference=require('./fixtures/train-wheelbase-reference.cjs');
 const straight=d=>p(d);
 // Mutable scratch output is safe because both solvers snapshot coordinates.
 const scratch=p(0);let oldReads=0,newReads=0;
 const oldSol=reference(route,0,3.1,d=>{oldReads++;return Object.assign(scratch,p(d));});
 const newSol=solveTrainWheelbase(route,0,3.1,d=>{newReads++;return Object.assign(scratch,p(d));});
 assert.deepEqual(newSol,oldSol);assert(newReads<oldReads);
 for(const center of [0,1,15,29,30]){
  const sol=solveTrainWheelbase(route,center,4,straight);
  assert(sol);assert(Math.abs(sol.measured-4)<=4e-6);
  assert(sol.rearDistance>=0&&sol.frontDistance<=30);
  assert(Math.abs((sol.frontDistance+sol.rearDistance)/2-Math.max(2,Math.min(28,center)))<1e-5);
 }
 const circular=compileTrainRoute([leg(20*Math.PI)],true);
 const onCircle=d=>p(10*Math.cos(d/10),0,10*Math.sin(d/10));
 // Foundation only: the arc-domain envelope covers every successful
 // wheelbase sample including open shifts, inner long cars and loop seam.
 {
  const sampleOffsets=[0,4,11],sampleTargets=[2,8,1];
  const openSampleEnvelope=trainWheelbaseSampleEnvelope(route,sampleOffsets,sampleTargets);
  assert.deepEqual(openSampleEnvelope,{frontOffset:26,rearOffset:34});
  assert(Object.isFrozen(openSampleEnvelope));
  assert.deepEqual(trainWheelbaseSampleEnvelope(loop,sampleOffsets,sampleTargets),{frontOffset:4,rearOffset:13});
  assert.deepEqual(trainWheelbaseSampleEnvelope(route,[0,4,11],[0,0,0]),{frontOffset:0,rearOffset:11});
  assert.deepEqual(trainWheelbaseSampleEnvelope(route,[0,4],[0,8]),{frontOffset:26,rearOffset:34});
  assert.deepEqual(trainWheelbaseSampleEnvelope(route,[0,30],[0,0]),{frontOffset:0,rearOffset:30});
  for(const [metric,sample,heads] of [[route,straight,[11,11.1,15,29,30]],[circular,onCircle,[0,.1,11,31,circular.length-.1]]]){
   const env=trainWheelbaseSampleEnvelope(metric,sampleOffsets,sampleTargets);
   for(const head of heads)for(let i=0;i<sampleOffsets.length;i++){
    const unwrapped=head-sampleOffsets[i];
    const center=metric.loop?locateTrainDistance(metric,unwrapped).routeDistance:unwrapped;
    const shift=unwrapped-center,sol=solveTrainWheelbase(metric,center,sampleTargets[i],sample);
    assert(sol);
    assert(sol.rearDistance+shift>=head-env.rearOffset-1e-9);
    assert(sol.frontDistance+shift<=head+env.frontOffset+1e-9);
   }
  }
  for(const [offsets,targets] of [[[],[]],[[1],[2]],[[0,0],[2,2]],[[0,31],[1,1]],[[0],[.001]],[[0],[NaN]],[[0],[10001]],[[0,2],[1]],[[0],Array(1)]])
   assert.throws(()=>trainWheelbaseSampleEnvelope(route,offsets,targets));
  assert.throws(()=>trainWheelbaseSampleEnvelope(loop,[0,30],[1,1]));
  assert.throws(()=>trainWheelbaseSampleEnvelope({...route,length:NaN},[0],[1]));
 }
 // Explicit authored arc footprint: additional asymmetric reach per car,
 // including interior cars, admission bounds and strict loop clearance.
 {
  const longOpen=compileTrainRoute([leg(100)],false),longLoop=compileTrainRoute([leg(100)],true);
  const offsets=[0,4,11],targets=[2,8,1],extents=[{front:1,rear:2},{front:3,rear:5},{front:0,rear:1}];
  const compile=(metric=longOpen,gate=80,margin=.5,clearance=2)=>compileTrainAuthoredTrafficFootprint(metric,offsets,targets,extents,margin,clearance,gate);
  const authored=compile();
  assert.deepEqual(authored,{frontOffset:31,rearOffset:41,tailOffset:41,stopGap:31.5,initialHeadMin:41,initialHeadMax:48.5,openHeadMax:69});
  assert(Object.isFrozen(authored));
  assert.deepEqual(compile(longLoop,80),{frontOffset:15,rearOffset:25,tailOffset:25,stopGap:15.5,initialHeadMin:25,initialHeadMax:64.5,openHeadMax:null});
  assert.equal(compile(longOpen,null).initialHeadMax,69);
  assert.equal(compile(longOpen,72.5).initialHeadMax,41);
  assert.throws(()=>compile(longOpen,72.49),/does not fit/);
  assert.throws(()=>compile(longLoop,null),/first gate/);
  for(const g of [NaN,0,-1,101,Infinity,undefined])assert.throws(()=>compileTrainAuthoredTrafficFootprint(longOpen,offsets,targets,extents,.5,2,g),/first gate/);
  for(const [m,c] of [[0,2],[1.01,2],[NaN,2],[.5,-1],[.5,10001],[.5,Infinity]])assert.throws(()=>compile(longOpen,80,m,c),/clearance/);
  assert.throws(()=>compile(longLoop,80,.5,59.5),/does not fit loop/);
  assert.equal(compile(longLoop,80,.5,59.49).openHeadMax,null);
  const zero=[{front:0,rear:0},{front:0,rear:0},{front:0,rear:0}];
  const zeroPlan=compileTrainAuthoredTrafficFootprint(longOpen,offsets,[0,0,0],zero,.5,2,80);
  assert.deepEqual(zeroPlan,{frontOffset:0,rearOffset:11,tailOffset:11,stopGap:.5,initialHeadMin:11,initialHeadMax:79.5,openHeadMax:100});
  const nominal=compileTrainAuthoredTrafficFootprint(longOpen,[0,6,10],[0,0,0],[{front:3,rear:3},{front:2,rear:2},{front:1,rear:1}],.5,2,80);
  assert.deepEqual({tailOffset:nominal.tailOffset,stopGap:nominal.stopGap},trainTrafficEnvelope(3,3,.5,compileTrainLengthSpacing([6,4,2],1)));
  const one=compileTrainAuthoredTrafficFootprint(compileTrainRoute([leg(10)],false),[0],[0],[{front:4,rear:6}],.5,2,null);
  assert.equal(one.initialHeadMin,6);assert.equal(one.initialHeadMax,6);
  for(const rows of [null,undefined,[],[{}],Array(3),[extents[0],{front:NaN,rear:0},extents[2]],[extents[0],{front:0,rear:-1},extents[2]],[extents[0],{front:10001,rear:0},extents[2]]])
   assert.throws(()=>compileTrainAuthoredTrafficFootprint(longOpen,offsets,targets,rows,.5,2,80));
  // Authored extensions are copied into scalar bounds; caller edits cannot mutate a compiled plan.
  extents[1].front=100;assert.equal(authored.frontOffset,31);
 }
 for(const center of [0,1,31,20*Math.PI-1])for(const target of [.01,4,8,20]){
  const sol=solveTrainWheelbase(circular,center,target,onCircle);
  assert(sol);assert(Math.abs(sol.measured-target)<=Math.max(1e-6,target*1e-6));
  assert(Math.abs((sol.frontDistance+sol.rearDistance)/2-center)<1e-10);
  if(target===8)assert(Math.abs(sol.frontDistance-sol.rearDistance-20*Math.asin(.4))<1e-4);
 }
 let samples=0;
 assert.equal(solveTrainWheelbase(circular,0,21,d=>{samples++;return onCircle(d);}),null);
 assert(samples<=128);
 assert.equal(solveTrainWheelbase(route,15,31,straight),null);
 assert.equal(solveTrainWheelbase(route,15,4,()=>p(0)),null);
 // A jump over the target cannot pass merely by shrinking the bracket.
 assert.equal(solveTrainWheelbase(route,15,4,d=>p(d<15?0:10)),null);
 assert.throws(()=>solveTrainWheelbase(route,0,0,straight));
 assert.throws(()=>solveTrainWheelbase(route,NaN,4,straight));
 assert.throws(()=>solveTrainWheelbase(route,15,4,()=>p(NaN)));
 // Coupled traffic feasibility uses the full sequential solver search
 // interval, not just nominal center offsets or the last car.
 {
  const longOpen=compileTrainRoute([leg(100)],false),longLoop=compileTrainRoute([leg(100)],true);
  const lengths=[4,6,2],targets=[2,4,1],extents=[{front:1,rear:2},{front:3,rear:4},{front:0,rear:1}];
  const plan=(metric=longOpen,gate=70,clearance=2)=>compileTrainCoupledTrafficFootprint(metric,lengths,1,targets,extents,.5,clearance,gate);
  const open=plan();
  assert.deepEqual(open,{frontOffset:16,rearOffset:32,tailOffset:32,stopGap:16.5,initialHeadMin:32,initialHeadMax:53.5,openHeadMax:84,minimumOffsets:[0,3,5.5],maximumOffsets:[0,12,22]});
  assert(Object.isFrozen(open)&&Object.isFrozen(open.minimumOffsets)&&Object.isFrozen(open.maximumOffsets));
  assert.deepEqual(plan(longLoop),{frontOffset:8,rearOffset:25,tailOffset:25,stopGap:8.5,initialHeadMin:25,initialHeadMax:61.5,openHeadMax:null,minimumOffsets:[0,3,5.5],maximumOffsets:[0,12,22]});
  assert.equal(plan(longOpen,null).initialHeadMax,84);
  assert.equal(plan(longOpen,48.5).initialHeadMax,32);
  assert.throws(()=>plan(longOpen,48.49),/does not fit/);
  assert.throws(()=>plan(longLoop,null),/first gate/);
  assert.throws(()=>plan(longLoop,70,66.5),/does not fit loop/);
  // Check sample windows at both extremes and inside the interval;
  // use unwrapped loop coordinates exactly as the controller does.
  for(const [metric,heads,sample] of [[longOpen,[32,53,84],straight],[longLoop,[0,1,25,99],d=>p(100/(2*Math.PI)*Math.cos(d*2*Math.PI/100),0,100/(2*Math.PI)*Math.sin(d*2*Math.PI/100))]]){
   const env=plan(metric);
   for(const head of heads)for(const fraction of [0,.25,.5,.75,1])for(let i=0;i<lengths.length;i++){
    const offset=env.minimumOffsets[i]+fraction*(env.maximumOffsets[i]-env.minimumOffsets[i]);
    const unwrapped=head-offset,center=metric.loop?locateTrainDistance(metric,unwrapped).routeDistance:unwrapped;
    const shift=unwrapped-center,sol=solveTrainWheelbase(metric,center,targets[i],sample);
    assert(sol);
    assert(sol.frontDistance+shift+extents[i].front<=head+env.frontOffset+1e-8);
    assert(sol.rearDistance+shift-extents[i].rear>=head-env.rearOffset-1e-8);
   }
  }
  const zero=[{front:0,rear:0},{front:0,rear:0},{front:0,rear:0}];
  const anchors=[{front:3,rear:2.5},{front:1.5,rear:3},{front:2.5,rear:4}];
  const asymmetric=compileTrainCoupledTrafficFootprint(longOpen,[4,4,4],1,[.01,.01,.01],zero,.5,2,70,anchors);
  assert.deepEqual(asymmetric.minimumOffsets,[0,2.5,5.75]);assert.deepEqual(asymmetric.maximumOffsets,[0,10,23]);
  assert.equal(asymmetric.frontOffset,3);assert(Math.abs(asymmetric.rearOffset-23.04)<1e-8);
  const single=compileTrainCoupledTrafficFootprint(longOpen,[10],1,[.01],[{front:0,rear:0}],.5,2,null);
  assert.equal(single.initialHeadMin,5);assert.equal(single.openHeadMax,95);
  assert.deepEqual(single.maximumOffsets,[0]); // no phantom pair at seam
  // The actual pair solver returns roots within these same bounds for
  // exact, slack, preferred-bias and reduced available-budget searches.
  for(const [i,nominal] of [[1,6],[2,5]])for(const slack of [0,.2])for(const preferred of [undefined,-1,1]){
   const root=solveTrainCoupler(p(0),p(1),nominal,nominal*1.5,1,
       travel=>({front:p(1.1-travel+nominal-1),forward:p(1)}),slack,preferred);
   assert(root);
   assert(root.gap>=open.minimumOffsets[i]-open.minimumOffsets[i-1]);
   assert(root.gap<=open.maximumOffsets[i]-open.maximumOffsets[i-1]);
  }
  for(const bad of [[0,4,1],[2,NaN,1],[2,100,1],[2,4],Array(3)])
   assert.throws(()=>compileTrainCoupledTrafficFootprint(longOpen,lengths,1,bad,extents,.5,2,70));
  assert.throws(()=>compileTrainCoupledTrafficFootprint(longOpen,lengths,0,targets,extents,.5,2,70));
  assert.throws(()=>compileTrainCoupledTrafficFootprint(longOpen,lengths,1,targets,[],.5,2,70));
  assert.throws(()=>compileTrainCoupledTrafficFootprint(longLoop,[60,60],1,[1,1],zero.slice(0,2),.5,2,70),/fit/);
 }
 // Dynamic coupled footprint: full wheelbase windows plus the complete
 // sequential pair budget survive appends and strict history rebases.
 {
  const make=n=>compileTrainRoute([leg(n)],false);
  const lengths=[4,4,4],anchors=[{front:3,rear:2.5},{front:1.5,rear:3},{front:2.5,rear:8}];
  const spans=[.5,.5,.5],rows=lengths.map(()=>({front:0,rear:0}));
  const layout=compileTrainCouplerLayout(lengths,1,anchors);
  const plan=metric=>compileTrainDynamicCoupledTrafficFootprint(metric,lengths,1,spans,rows,.5,.5,anchors);
  const fixed=compileTrainCoupledTrafficFootprint(make(60),lengths,1,spans,rows,.5,.5,null,anchors);
  assert.equal(fixed.rearOffset,25);
  const env=plan(make(60));
  assert.deepEqual(env,{frontOffset:3,rearOffset:31,tailOffset:31,stopGap:3.5,initialHeadMin:31,initialHeadMax:57,openHeadMax:57,minimumOffsets:[0,2.5,5.75],maximumOffsets:[0,10,23]});
  assert(Object.isFrozen(env)&&Object.isFrozen(env.maximumOffsets)&&Object.isFrozen(env.minimumOffsets));
  for(const n of [35,60,120]){
   const route=make(n),p=plan(route);
   assert.equal(p.tailOffset,31);assert.equal(p.stopGap,3.5);
   assert.equal(compileTrainDynamicBounds(route,3,4,.5,layout.spacing,false,p).pendingHeadMax,n-3.5);
   for(const head of [31,n-3.5,n-3]){
    const budget=compileTrainCouplerBudget(route,head,lengths,1,anchors);
    // Every maximum-prefix choice still leaves enough for the full next
    // pair interval, not merely the remaining minimum reserve.
    for(let i=1;i<lengths.length;i++){
     const available=budget.travelLimit-p.maximumOffsets[i-1]-budget.remainingMinimum[i];
     assert(available>=p.maximumOffsets[i]-p.maximumOffsets[i-1]);
    }
   }
  }
  assert.throws(()=>plan(make(33.99)),/does not fit/);
  assert.throws(()=>compileTrainDynamicBounds(make(34),3,4,.5,layout.spacing,false,plan(make(34))),/stop margin/);
  assert.equal(compileTrainDynamicBounds(make(34),3,4,.5,layout.spacing,true,plan(make(34))).finalHeadMax,31);
  assert.throws(()=>plan(compileTrainRoute([leg(60)],true)),/open route/);
  assert.throws(()=>compileTrainDynamicCoupledTrafficFootprint(make(60),lengths,1,[16,.5,.5],rows,.5,.5,anchors),/full wheelbase/);
  assert.throws(()=>compileTrainDynamicCoupledTrafficFootprint(make(60),lengths,1,[0,.5,.5],rows,.5,.5,anchors));
  // Authored rear reach may still dominate the nominal full pair budget.
  const longRear=compileTrainDynamicCoupledTrafficFootprint(make(80),lengths,1,spans,
    [{front:0,rear:0},{front:0,rear:30},{front:0,rear:0}],.5,.5,anchors);
  assert.equal(longRear.rearOffset,42);
  const single=compileTrainDynamicCoupledTrafficFootprint(make(20),[10],1,[.5],[{front:0,rear:0}],.5,.5);
  assert.equal(single.rearOffset,5);assert.deepEqual(single.maximumOffsets,[0]);
  // Run the actual sequential solver on identical world geometry across
  // a prefix rebase and append. Exact, static slack and biased roots must
  // use unchanged search intervals even at the lower head bound.
  const radius=40,point=d=>p(radius*Math.cos(d/radius),0,radius*Math.sin(d/radius));
  const forward=d=>p(-Math.sin(d/radius),0,Math.cos(d/radius));
  const geometry=(metric,origin,d,i)=>{
   const sample=x=>point(origin+x),wheel=solveTrainWheelbase(metric,d,spans[i],sample);assert(wheel);
   const a=sample(wheel.rearDistance),b=sample(wheel.frontDistance);
   const axes=trainChordAxes(a,b,forward(origin+d),up);assert(axes);
   return {position:p((a.x+b.x)/2,0,(a.z+b.z)/2),forward:axes.forward};
  };
  const anchorAt=(g,d)=>p(g.position.x+g.forward.x*d,g.position.y+g.forward.y*d,g.position.z+g.forward.z*d);
  const solve=(metric,origin,head,slack,bias)=>{
   const budget=compileTrainCouplerBudget(metric,head,lengths,1,anchors);
   let travelled=0,previous=geometry(metric,origin,head,0);
   const gaps=[],positions=[previous.position];
   for(let i=1;i<lengths.length;i++){
    const nominal=layout.gaps[i],available=budget.travelLimit-travelled-budget.remainingMinimum[i];
    assert(available>=nominal*2);
    const root=solveTrainCoupler(anchorAt(previous,-anchors[i-1].rear),previous.forward,nominal,available,1,gap=>{
     const body=geometry(metric,origin,head-travelled-gap,i);
     return {front:anchorAt(body,anchors[i].front),forward:body.forward,body};
    },slack,bias);
    assert(root);travelled+=root.gap;gaps.push(root.gap);previous=root.sample.body;positions.push(previous.position);
   }
   return {gaps,positions};
  };
  for(const slack of [0,.2])for(const bias of [undefined,-1,1]){
   const a=solve(make(100),0,61,slack,bias),b=solve(make(70),30,31,slack,bias),c=solve(make(140),0,61,slack,bias);
   for(const other of [b,c]){
    a.gaps.forEach((gap,i)=>assert(Math.abs(gap-other.gaps[i])<1e-7));
    a.positions.forEach((v,i)=>assert(Math.hypot(v.x-other.positions[i].x,v.y-other.positions[i].y,v.z-other.positions[i].z)<1e-7));
   }
  }
 }
 // Traffic motion reconciliation: consumed moving prefix, hard stop,
 // waiting freeze, bounded loop cap, stable acceleration/deceleration inverse.
 {
  const state={speed:0,bias:0},down=[0,.2];
  const run=(s,d,command,dt,admitted,stop)=>reconcileTrainTrafficSlack(s,d,command,4,6,.3,dt,admitted,stop);
  const free=advanceTrainSlackPropagation(state,down,4,4,6,.3,2);
  assert.deepEqual(run(state,down,4,2,free.distance,false),free);
  const prefix=advanceTrainSlackPropagation(state,down,4,4,6,.3,.5);
  assert.deepEqual(run(state,down,4,2,.5,true),{...prefix,speed:0});
  assert.deepEqual(run(state,down,4,2,.5,false),prefix);
  const frozen={speed:0,bias:prefix.bias};
  assert.deepEqual(run(frozen,prefix.downstream,4,20,0,true),{...frozen,distance:0,downstream:prefix.downstream});
  const braking={speed:4,bias:.2};
  for(const [s,command,dt,used] of [[braking,0,2,.25],[braking,1,2,1],[state,4,4,2.5]]){
   const expected=advanceTrainSlackPropagation(s,down,command,4,6,.3,used);
   const result=run(s,down,command,dt,expected.distance,false);
   assert(Math.abs(result.speed-expected.speed)<1e-8);assert(Math.abs(result.bias-expected.bias)<1e-8);
   result.downstream.forEach((v,i)=>assert(Math.abs(v-expected.downstream[i])<1e-8));
  }
  for(const bad of [-1,NaN,Infinity,free.distance+1])assert.throws(()=>run(state,down,4,2,bad,false));
 }
 // Traffic-aware braking proposal: exact moving profile, no gate side
 // effects, emergency clamp and bounded time-prefix truncation.
 {
  const state={speed:0,bias:0},down=[0,.2];
  const plan=(s=state,d=down,command=4,dt=10,remaining=3,cap=100)=>planTrainTrafficBrake(s,d,command,4,6,.3,dt,remaining,cap);
  const close=(a,b)=>assert(Math.abs(a-b)<1e-8);
  const stop=plan();assert(stop.stopped);assert(!stop.emergency);assert.equal(stop.speed,0);assert.equal(stop.distance,3);assert(stop.bias<0);
  const expected=advanceTrainEndpointSlack(state,down,4,4,6,.3,10,3);
  close(stop.bias,expected.bias);stop.downstream.forEach((x,i)=>close(x,expected.downstream[i]));
  const early=plan(state,down,4,.25,3);assert(!early.stopped);assert.equal(early.speed,1);assert.equal(early.distance,.125);
  const cap=plan(state,down,4,10,3,.5);assert(cap.capped);assert(!cap.stopped);close(cap.distance,.5);close(cap.speed,2);
  const duringBrake=plan(state,down,4,10,3,2.8);assert(duringBrake.capped);close(duringBrake.distance,2.8);assert(duringBrake.speed<4&&duringBrake.speed>0);
  const free=plan(state,down,4,2,null,100);assert(!free.stopped);assert.equal(free.distance,6);assert.equal(free.speed,4);
  const fast={speed:4,bias:.3},emergency=plan(fast,down,4,10,.25);
  assert(emergency.emergency&&emergency.stopped);assert.equal(emergency.speed,0);assert.equal(emergency.distance,.25);
  const braking=plan(fast,down,4,.01,.25);assert(braking.emergency&&!braking.stopped);close(braking.speed,3.94);assert(braking.distance<.25);
  const frozen=plan({speed:0,bias:stop.bias},stop.downstream,4,100,0);
  assert(frozen.stopped);assert.equal(frozen.bias,stop.bias);assert.deepEqual(frozen.downstream,stop.downstream);
  const zero=plan(state,down,0,10,3);assert(!zero.stopped);assert.equal(zero.distance,0);assert.equal(zero.speed,0);
  for(const invalid of [-1,NaN,Infinity]){assert.throws(()=>plan(state,down,4,1,invalid));assert.throws(()=>plan(state,down,4,1,3,invalid));}
 }
 // Deterministic stress: integrate the same fixed stop profile with
 // different time partitions, then check capped free and braking prefixes.
 {
  const close=(a,b)=>assert(Math.abs(a-b)<=2e-7, a+' != '+b);
  for(const initial of [{speed:0,bias:0},{speed:2,bias:.3}])
   for(const remaining of [3,10,35])for(const command of [2,4,8]){
    const down=[.1,-.2,.3],duration=.75;
    const whole=planTrainTrafficBrake(initial,down,command,4,6,.3,duration,remaining,100);
    for(const pieces of [3,15,75]){
     let state=initial,pairs=down.slice(),travel=0;
     for(let i=0;i<pieces;i++){
      const next=planTrainTrafficBrake(state,pairs,command,4,6,.3,duration/pieces,Math.max(0,remaining-travel),100);
      travel+=next.distance;state={speed:next.speed,bias:next.bias};pairs=next.downstream;
      assert(travel<=remaining+1e-8);assert(state.speed>=0);
      assert(pairs.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
     }
     close(travel,whole.distance);close(state.speed,whole.speed);close(state.bias,whole.bias);
     pairs.forEach((v,i)=>close(v,whole.downstream[i]));
    }
   }
  // The bounded-loop cap should preserve moving-prefix speed, not zero it.
  for(const dt of [10,100,10000,1e6]){
   const free=planTrainTrafficBrake({speed:0,bias:0},[0],4,4,6,.3,dt,null,6);
   assert(free.capped&&!free.stopped&&!free.emergency);
   close(free.distance,6);close(free.speed,4);
   const brake=planTrainTrafficBrake({speed:0,bias:0},[0],4,4,6,.3,dt,8,7.5);
   assert(brake.capped&&!brake.stopped&&!brake.emergency);close(brake.distance,7.5);
   close(brake.speed,Math.sqrt(6));assert(brake.bias<0);
  }
 }
 // Dynamic rigid search bounds must not depend on the available
 // history length. An otherwise clamped search cannot be admitted.
 {
  const offsets=[0,5],spans=[2,3],rows=[{front:1,rear:1},{front:1,rear:1}];
  const make=n=>compileTrainRoute([leg(n)],false);
  const compile=metric=>compileTrainDynamicAuthoredTrafficFootprint(metric,offsets,spans,rows,.5,.5);
  for(const n of [30,60,100]){
   const plan=compile(make(n));
   assert.equal(plan.frontOffset,9);assert.equal(plan.rearOffset,18);
   assert.equal(plan.stopGap,9.5);assert.equal(plan.initialHeadMin,18);
   assert.equal(plan.openHeadMax,n-9);
  }
  assert.throws(()=>compile(make(10)),/full wheelbase/);
  assert.throws(()=>compile(make(26)),/does not fit/);
  assert.throws(()=>compile(compileTrainRoute([leg(60)],true)),/open route/);
  // At the exact retained interval boundary, sample coordinates are
  // translation-invariant across the prefix removal and append.
  const old=make(60),retained=make(30),extended=make(90);
  const head=48.5,shift=30;
  for(let i=0;i<offsets.length;i++){
   const center=head-offsets[i];
   const a=solveTrainWheelbase(old,center,spans[i],straight);
   const b=solveTrainWheelbase(retained,center-shift,spans[i],d=>straight(d+shift));
   const d=solveTrainWheelbase(extended,center,spans[i],straight);
   assert(a&&b&&d);
   assert(Math.abs(a.rearDistance-(b.rearDistance+shift))<1e-8);
   assert(Math.abs(a.frontDistance-(b.frontDistance+shift))<1e-8);
   assert.deepEqual(a,d);
  }
 }
 // Open dynamic route limits share the same nominal envelope before
 // append, at an undecided endpoint and after compacting history.
 {
  const metric=compileTrainRoute([leg(30),leg(6),leg(25)],false);
  const lengths=compileTrainLengthSpacing([6,4,2],1),manual=compileTrainSpacing([4,4,7]);
  assert.deepEqual(compileTrainDynamicBounds(metric,3,4,.5,lengths),{tailOffset:11,stopGap:3.5,pendingHeadMax:57.5,finalHeadMax:58});
  assert.deepEqual(compileTrainDynamicBounds(metric,3,4,.5,manual),{tailOffset:11,stopGap:.5,pendingHeadMax:60.5,finalHeadMax:61});
  assert.deepEqual(compileTrainDynamicBounds(metric,3,4,.5),{tailOffset:8,stopGap:.5,pendingHeadMax:60.5,finalHeadMax:61});
  assert(Object.isFrozen(compileTrainDynamicBounds(metric,3,4,.5,lengths)));
  assert.deepEqual(compileTrainDynamicBounds(metric,3,4,.5,manual,false,{frontOffset:3,rearOffset:14}),
   {tailOffset:14,stopGap:3.5,pendingHeadMax:57.5,finalHeadMax:58});
  assert.deepEqual(compileTrainDynamicBounds(metric,3,4,.5,lengths,false,{frontOffset:0,rearOffset:0}),
   compileTrainDynamicBounds(metric,3,4,.5,lengths));
  assert.throws(()=>compileTrainDynamicBounds(metric,3,4,.5,manual,false,{frontOffset:NaN,rearOffset:14}),/footprint/);
  const tight=compileTrainRoute([leg(14)],false);
  assert.throws(()=>compileTrainDynamicBounds(tight,3,4,.5,lengths),/stop margin/);
  assert.equal(compileTrainDynamicBounds(tight,3,4,.5,lengths,true).finalHeadMax,11);
  assert.throws(()=>compileTrainDynamicBounds(compileTrainRoute([leg(13)],false),3,4,.5,lengths,true),/fit/);
  assert.throws(()=>compileTrainDynamicBounds(compileTrainRoute([leg(30)],true),3,4,.5,lengths),/bounds/);
  for(const bad of [0,NaN,Infinity])assert.throws(()=>compileTrainDynamicBounds(metric,3,4,bad,lengths));
  assert.equal(trainHistoryDiscardCount(metric,41.5,11,.5),0);
  assert.equal(trainHistoryDiscardCount(metric,41.75,11,.5),1);
  assert.equal(trainHistoryDiscardCount(metric,47.5,11,.5),1);
  assert.equal(trainHistoryDiscardCount(metric,47.75,11,.5),2);
 }
 // Sequential arc budgets reserve space for all downstream pairs and the uncoupled loop seam.
 const openBudget=compileTrainCouplerBudget(route,12,[4,4,4],1);
 assert.deepEqual(openBudget,{travelLimit:10,remainingMinimum:[5,2.5,0]});
 assert(Object.isFrozen(openBudget)&&Object.isFrozen(openBudget.remainingMinimum));
 assert.deepEqual(compileTrainCouplerBudget(loop,0,[6,4,2],1),{travelLimit:25,remainingMinimum:[5,2,0]});
 assert.equal(compileTrainCouplerBudget(loop,0,[10,10],5).travelLimit,15);
 assert.throws(()=>compileTrainCouplerBudget(route,0,[4,4,4],1));
 assert.throws(()=>compileTrainCouplerBudget(loop,0,[15,15],1));
 assert.throws(()=>compileTrainCouplerBudget(loop,0,[4],0));
 // Asymmetric anchors drive nominal gaps, while body extents are retained.
 const asymmetric=[{front:3,rear:2.5},{front:1.5,rear:3},{front:2.5,rear:4}];
 const asymLayout=compileTrainCouplerLayout([4,4,4],1,asymmetric);
 assert.deepEqual(asymLayout,{spacing:{offsets:[0,5,11.5],tail:11.5,loopMinimum:19.5,openFront:3,openRear:4},gaps:[8,5,6.5]});
 assert.equal(normalizeSpacedTrainHead(route,0,asymLayout.spacing),15.5);
 assert.equal(normalizeSpacedTrainHead(route,30,asymLayout.spacing),27);
 assert.deepEqual(compileTrainCouplerBudget(route,15.5,[4,4,4],1,asymmetric),{travelLimit:11.5,remainingMinimum:[5.75,3.25,0]});
 assert.deepEqual(compileTrainCouplerBudget(loop,0,[4,4,4],1,asymmetric),{travelLimit:22,remainingMinimum:[5.75,3.25,0]});
 const inner=compileTrainCouplerLayout([6,4],1,[{front:0,rear:0},{front:0,rear:0}]);
 assert.equal(inner.spacing.openFront,3);assert.equal(inner.spacing.openRear,2);assert.deepEqual(inner.gaps,[6,1]);
 assert.deepEqual(compileTrainCouplerLayout([4,4,4],1).spacing,compileTrainLengthSpacing([4,4,4],1));
 for(const invalid of [[],[null],[{front:NaN,rear:0}],[{front:1,rear:-1}],[{front:5001,rear:1}],Array(1)])
  assert.throws(()=>compileTrainCouplerLayout([4],1,invalid));
 assert.throws(()=>compileTrainCouplerLayout([4],1,[{front:5000,rear:5000}]));
 // Signed ordering rejects a backwards anchor even at the requested distance.
 const couplerReference=require('./fixtures/train-coupler-reference.cjs');
 let refProbes=0,fastProbes=0;
 const probeAt=g=>({front:p(15.5-g),forward:p(1)});
 const refCoupler=couplerReference(p(10),p(1),6,9,1,g=>{refProbes++;return probeAt(g);});
 const fastCoupler=solveTrainCoupler(p(10),p(1),6,9,1,g=>{fastProbes++;return probeAt(g);});
 assert.deepEqual(fastCoupler,refCoupler);assert(fastProbes<refProbes);
 const straightCoupler=solveTrainCoupler(p(10),p(1),6,12,1,g=>({front:p(15-g),forward:p(1)}));
 assert(straightCoupler&&Math.abs(straightCoupler.gap-6)<1e-5);
 const shiftedCoupler=solveTrainCoupler(p(10),p(1),6,12,1,g=>({front:p(15.5-g),forward:p(1)}));
 assert(shiftedCoupler&&Math.abs(shiftedCoupler.gap-6.5)<1e-5);
 assert.equal(solveTrainCoupler(p(10),p(1),6,3,1,g=>({front:p(15-g),forward:p(1)})),null);
 assert.equal(solveTrainCoupler(p(10),p(1),6,12,1,()=>({front:p(11),forward:p(1)})),null);
 assert.equal(solveTrainCoupler(p(10),p(1),6,12,1,()=>({front:p(9),forward:p(-1)})),null);
 assert.throws(()=>solveTrainCoupler(p(10),p(1),6,12,0,()=>({front:p(9),forward:p(1)})));
 // Slack is a strict geometric interval, not a force or accumulated state.
 assert.deepEqual(trainCouplerGapRange(1,.25),{minimum:.75,maximum:1.25});
 assert.deepEqual(trainCouplerGapRange(.01,0),{minimum:.01,maximum:.01});
 assert.deepEqual(trainCouplerGapRange(5000,0),{minimum:5000,maximum:5000});
 assert.deepEqual(trainCouplerGapRange(1,.99),{minimum:Math.max(.01,1-.99),maximum:1.99});
 for(const [target,slack] of [[1,1],[1,-1],[1,NaN],[1,Infinity],[5000,.01],[0,0],[NaN,0]])
  assert.throws(()=>trainCouplerGapRange(target,slack));
 assert.deepEqual(solveTrainCoupler(p(10),p(1),6,12,1,g=>({front:p(15.5-g),forward:p(1)}),0),shiftedCoupler);
 let slackReads=0;
 const compressed=solveTrainCoupler(p(10),p(1),6,12,1,g=>{slackReads++;return {front:p(15.5-g),forward:p(1)};},.5);
 assert(compressed&&compressed.gap===6&&compressed.measured===.5);assert.equal(slackReads,1);
 const stretched=solveTrainCoupler(p(10),p(1),6,12,1,g=>({front:p(14.5-g),forward:p(1)}),.5);
 assert(stretched&&stretched.gap===6&&stretched.measured===1.5);
 const adjusted=solveTrainCoupler(p(10),p(1),6,12,1,g=>({front:p(15.5-g),forward:p(1)}),.1);
 assert(adjusted&&adjusted.measured>=.9&&adjusted.measured<=1.1);
 assert.equal(solveTrainCoupler(p(10),p(1),6,12,1,()=>({front:p(9),forward:p(-1)}),.5),null);
 assert.equal(solveTrainCoupler(p(10),p(1),6,12,1,()=>({front:p(11),forward:p(1)}),.5),null);
 assert.equal(solveTrainCoupler(p(10),p(1),6,12,1,()=>({front:p(7),forward:p(1)}),.5),null);
 assert.throws(()=>solveTrainCoupler(p(10),p(1),6,0,1,()=>({front:p(9),forward:p(1)}),-1));
 // Exact speed ramp integration and time-based bias (split-step parity).
 const motion0={speed:0,bias:0},step1=advanceTrainSlackMotion(motion0,4,4,6,.3,.5);
 assert.equal(step1.speed,2);assert.equal(step1.distance,.5);assert(step1.bias>0&&step1.bias<1);
 const whole=advanceTrainSlackMotion(motion0,4,4,6,.3,2);
 let split=motion0,total=0;
 for(let i=0;i<4;i++){split=advanceTrainSlackMotion(split,4,4,6,.3,.5);total+=split.distance;}
 assert.equal(whole.distance,6);assert.equal(total,whole.distance);assert.equal(split.speed,whole.speed);
 assert(Math.abs(split.bias-whole.bias)<1e-12);
 const braking=advanceTrainSlackMotion({speed:4,bias:0},0,4,6,.3,.5);
 assert.equal(braking.speed,1);assert.equal(braking.distance,1.25);assert(braking.bias<0);
 const stop=advanceTrainSlackMotion({speed:4,bias:0},0,4,6,.3,2);
 assert.equal(stop.speed,0);assert(Math.abs(stop.distance-4/3)<1e-12);
 assert(Math.abs(stop.bias)<Math.abs(braking.bias));
 assert.throws(()=>advanceTrainSlackMotion(motion0,4,0,6,.3,1));
 assert.throws(()=>advanceTrainSlackMotion(motion0,4,4,6,NaN,1));
 assert.throws(()=>advanceTrainSlackMotion(motion0,4,4,6,.3,-1));
 const pref=solveTrainCoupler(p(10),p(1),6,12,1,g=>({front:p(15-g),forward:p(1)}),.5,1);
 assert(pref&&Math.abs(pref.measured-1.45)<2e-5);
 const fallback=solveTrainCoupler(p(10),p(1),6,6,1,g=>({front:p(15-g),forward:p(1)}),.5,1);
 assert(fallback&&fallback.measured===1);
 assert.throws(()=>solveTrainCoupler(p(10),p(1),6,12,1,g=>({front:p(15-g),forward:p(1)}),.5,2));
 // Exact cascade: each pair lags its predecessor, including through
 // ramp-to-cruise transitions, without a frame-count-dependent delay.
 const cascade=advanceTrainSlackPropagation(motion0,[0,0],4,4,6,.3,.5);
 assert.equal(cascade.speed,step1.speed);assert.equal(cascade.bias,step1.bias);
 assert(cascade.bias>cascade.downstream[0]&&cascade.downstream[0]>cascade.downstream[1]&&cascade.downstream[1]>0);
 const x=.5/.3;
 assert(Math.abs(cascade.downstream[0]-(1-Math.exp(-x)*(1+x)))<1e-12);
 assert(Math.abs(cascade.downstream[1]-(1-Math.exp(-x)*(1+x+x*x/2)))<1e-12);
 const fullCascade=advanceTrainSlackPropagation(motion0,[0,0],4,4,6,.3,2);
 let splitCascade={...motion0,downstream:[0,0]},cascadeDistance=0;
 for(let i=0;i<8;i++){
  splitCascade=advanceTrainSlackPropagation(splitCascade,splitCascade.downstream,4,4,6,.3,.25);cascadeDistance+=splitCascade.distance;
 }
 assert.equal(cascadeDistance,fullCascade.distance);
 for(let i=0;i<2;i++)assert(Math.abs(splitCascade.downstream[i]-fullCascade.downstream[i])<1e-12);
 const negativeCascade=advanceTrainSlackPropagation({speed:4,bias:0},[0,0],0,4,6,.3,.25);
 assert(negativeCascade.bias<negativeCascade.downstream[0]&&negativeCascade.downstream[0]<negativeCascade.downstream[1]&&negativeCascade.downstream[1]<0);
 const hugeCascade=advanceTrainSlackPropagation(motion0,Array(14).fill(1),4,4,6,.01,1e6);
 assert(hugeCascade.downstream.every(v=>Number.isFinite(v)&&v===0));
 assert.deepEqual(advanceTrainSlackPropagation(motion0,[.2,-.3],4,4,6,.3,0).downstream,[.2,-.3]);
 for(const invalid of [[NaN],[2],Array(15).fill(0),Array(1)])assert.throws(()=>advanceTrainSlackPropagation(motion0,invalid,4,4,6,.3,1));
 // Endpoint profile: exact phase boundaries, triangular and trapezoidal
 // cases, explicit stop-short command, unsafe edited speed/remaining.
 const endpoint=(state,downstream,command,dt,left)=>advanceTrainEndpointSlack(state,downstream,command,4,6,.3,dt,left);
 const longStop=endpoint(motion0,[0,0],4,10,20);
 assert(longStop.arrived&&longStop.speed===0&&longStop.distance===20);
 const shortStop=endpoint(motion0,[0,0],10,10,2);
 assert(shortStop.arrived&&shortStop.speed===0&&shortStop.distance===2);
 const cruiseStep=endpoint(motion0,[],4,2,20);assert.equal(cruiseStep.distance,6);assert.equal(cruiseStep.speed,4);assert(!cruiseStep.arrived);
 const brakingStep=endpoint({speed:4,bias:0},[],4,.25,4/3);
 assert(!brakingStep.arrived);assert.equal(brakingStep.speed,2.5);assert(brakingStep.bias<0);
 const stopShort=endpoint({speed:4,bias:0},[],0,2,20);
 assert(!stopShort.arrived&&stopShort.speed===0);assert(Math.abs(stopShort.distance-4/3)<1e-12);
 assert(endpoint(motion0,[],4,1,0).arrived);
 assert.throws(()=>endpoint({speed:4,bias:0},[],4,1,1),/infeasible/);
 assert.throws(()=>endpoint(motion0,[],4,1,NaN));
 for(const [command,length] of [[4,20],[10,2],[4,4/3],[.1,.05]]){
  const expected=endpoint(motion0,[0,0],command,100,length);
  let state={...motion0,downstream:[0,0]},left=length;
  for(let i=0;i<10000;i++){
   state=endpoint(state,state.downstream,command,.013,left);
   left-=state.distance;
   assert(left>=-1e-10);
   if(state.arrived)break;
   assert(state.speed*state.speed/12<=left+1e-7);
  }
  assert(state.arrived&&Math.abs(left)<1e-9);
  assert(Math.abs(state.bias-expected.bias)<1e-7);
  for(let i=0;i<2;i++)assert(Math.abs(state.downstream[i]-expected.downstream[i])<1e-7);
 }
 // Length traffic uses nominal outer extents, not only car centers.
 assert.deepEqual(trainTrafficEnvelope(3,3,.5),{tailOffset:6,stopGap:.5});
 const manualTrafficLayout=compileTrainSpacing([4,4,7]);
 assert.deepEqual(trainTrafficEnvelope(3,3,.5,manualTrafficLayout),{tailOffset:11,stopGap:.5});
 assert.throws(()=>trainTrafficEnvelope(2,3,.5,manualTrafficLayout));
 const trafficLengths=compileTrainLengthSpacing([6,4,2],1);
 assert.deepEqual(trainTrafficEnvelope(3,NaN,.5,trafficLengths),{tailOffset:11,stopGap:3.5});
 assert.deepEqual(trainTrafficEnvelope(1,3,.5,compileTrainLengthSpacing([4],0)),{tailOffset:2,stopGap:2.5});
 assert.throws(()=>trainTrafficEnvelope(2,3,.5,trafficLengths));
 assert.throws(()=>trainTrafficEnvelope(3,3,0,trafficLengths));
 const chord=trainChordAxes(p(0),p(1,0,1),p(1),up);
 assert(Math.abs(chord.forward.x-Math.SQRT1_2)<1e-12&&Math.abs(chord.forward.z-Math.SQRT1_2)<1e-12);
 assert.equal(chord.up.y,1);
 assert.equal(trainChordAxes(p(0),p(0),p(1),up),null);
 assert.equal(trainChordAxes(p(1),p(0),p(1),up),null);
 assert.equal(trainChordAxes(p(0),p(0,1),p(0,1),up),null);
 assert.throws(()=>trainChordAxes(p(NaN),p(0),p(1),up));
 assert.throws(()=>compileTrainRoute([{arc:[{progress:0,distance:0},{progress:1,distance:0}],backwards:false}],false));
 class Vec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}clone(){return new Vec3(this.x,this.y,this.z);}static dot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}}
 class Quat{constructor(x=0,y=0,z=0,w=1){Object.assign(this,{x,y,z,w});}clone(){return Object.assign(new Quat(),this);}static fromEuler(o){return o;}static fromAxes(o,x,y,z){o.axes={x,y,z};return o;}static multiply(o,a){return Object.assign(o,a);}}
 class Node{constructor(){this.parent=null;this.isValid=true;this.activeInHierarchy=true;this.worldPosition=new Vec3();this.worldRotation=new Quat();}setWorldPosition(p){if(this.fail){this.fail=false;throw Error('injected transform failure');}this.worldPosition=p.clone();}setWorldRotation(q){this.worldRotation=q.clone();}}
 class Component{constructor(){this.node=new Node();this.enabled=true;}}
 class SplineContainer{}
 let editor=false,frameBuilds=0,frameReads=0,positionReads=0;const activeJunctions=new Set();
 const cc={_decorator:{ccclass:()=>x=>x,menu:()=>x=>x,property:()=>{}},Component,Node,Vec3,Quat,CCBoolean:'boolean',CCInteger:'integer'};
 const original=Module._load;
 Module._load=function(name,parent,isMain){
  if(name==='cc')return cc;
  if(name==='cc/env')return {get EDITOR_NOT_IN_PREVIEW(){return editor;}};
  if(name==='../Core/SplineContainer')return {SplineContainer};
  if(name==='./SplineJunction')return {SplineJunction:{active:activeJunctions},JunctionExitDirection:{Preserve:0,Forward:1,Backward:2},JunctionTrafficSignal:{Green:0,Red:1,Yellow:2}};
  if(name==='../Core/SplineHeadwayWorldArc')return {headwayWorldArc:s=>s.arc};
  if(name==='../Core/SplineWorldFrames')return {createWorldFrameField:s=>{frameBuilds++;return {at:p=>{frameReads++;return {position:s.point?s.point(p):new Vec3(s.start+(s.end-s.start)*p),tangent:s.tangent?s.tangent(p):new Vec3(Math.sign(s.end-s.start)),right:s.right?s.right(p):new Vec3(0,0,-Math.sign(s.end-s.start)),up:new Vec3(0,1,0)};}};}};
  return original.call(this,name,parent,isMain);
 };
 try{
  const {SplineTrainController,SplineTrainBogieBinding,SplineTrainOrientationOverride,SplineTrainSpacingOverride,SplineTrainLengthOverride,SplineTrainCouplerOffset,SplineTrainTrafficFootprint}=require(dir+'/Components/SplineTrainController.js');
  const spline=(start,end)=>({start,end,evaluateWorldPosition(p){positionReads++;return this.point?this.point(p):new Vec3(start+(end-start)*p);},arc:[{progress:0,distance:0},{progress:1,distance:Math.abs(end-start)}],count:2,node:new Node(),enabled:true});
  const a=spline(0,10),b=spline(30,10),train=new SplineTrainController();
  train.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];train.cars=[new Node(),new Node(),new Node()];
  train.centerSpacing=4;train.startDistance=0;train.speed=4;train.onEnable();
  assert.equal(train.currentDistance,8);assert.deepEqual(train.cars.map(c=>c.worldPosition.x),[8,4,0]);
  train.lateUpdate(1.5);assert.equal(train.currentDistance,14);assert.deepEqual(train.cars.map(c=>c.worldPosition.x),[14,10,6]);assert.equal(frameBuilds,2);
  assert(train.cars.every(c=>c.worldRotation.axes.z.x===1));
  train.pause();train.lateUpdate(1);assert.equal(train.currentDistance,14);
  assert(train.play());train.lateUpdate(10);assert.equal(train.currentDistance,30);assert.equal(train.isPlaying,false);
  assert.deepEqual(train.cars.map(c=>c.worldPosition.x),[30,26,22]);
  const before=train.cars.map(c=>c.worldPosition.x);
  train.cars[1].fail=true;assert.equal(train.seekRouteDistance(12),false);assert.deepEqual(train.cars.map(c=>c.worldPosition.x),before);assert.equal(train.currentDistance,30);
  train.legs[1]={spline:spline(50,40),backwards:true};assert.equal(train.seekRouteDistance(12),false);assert.match(train.lastError,/discontinuity/i);
  assert.deepEqual(train.cars.map(c=>c.worldPosition.x),before);
  train.legs[1]={spline:b,backwards:true};assert(train.seekRouteDistance(12));assert.equal(train.lastError,'');
  train.cars[1].parent=train.cars[0];assert.equal(train.seekRouteDistance(16),false);assert.match(train.lastError,/ancestors/i);train.cars[1].parent=null;
  train.loopRoute=true;assert.equal(train.seekRouteDistance(16),false);assert.match(train.lastError,/discontinuity/i);
  train.loopRoute=false;editor=true;assert.equal(train.seekRouteDistance(20),false);editor=false;
  train.onDisable();assert.equal(train.isPlaying,false);
  // Opt-in virtual bogie chord. The mocked curve has a distinct chord and
  // tangent, so assert actual controller axes, not just pure helper output.
  const curved=spline(0,10);
  curved.point=p=>new Vec3(10*p,0,10*p*p);
  curved.tangent=p=>new Vec3(1/Math.hypot(1,2*p),0,2*p/Math.hypot(1,2*p));
  curved.right=p=>new Vec3(2*p/Math.hypot(1,2*p),0,-1/Math.hypot(1,2*p));
  const orient=new SplineTrainController();orient.legs=[{spline:curved,backwards:false}];orient.cars=[new Node()];
  assert(orient.seekRouteDistance(1));const center=orient.cars[0].worldPosition.clone(),tangent=orient.cars[0].worldRotation.axes.z;
  orient.orientationSpan=4;assert(orient.seekRouteDistance(1));
  assert.deepEqual(orient.cars[0].worldPosition,center);
  assert(Math.abs(orient.cars[0].worldRotation.axes.z.z/ orient.cars[0].worldRotation.axes.z.x-.3)<1e-12);
  assert(Math.abs(tangent.z/tangent.x-.2)<1e-12);
  assert(orient.seekRouteDistance(0));assert(orient.cars[0].worldRotation.axes.z.x>0);
  assert(orient.seekRouteDistance(10));assert(orient.cars[0].worldRotation.axes.z.x>0);
  orient.legs[0].backwards=true;assert(orient.seekRouteDistance(1));assert(orient.cars[0].worldRotation.axes.z.x<0);
  orient.alignToRoute=false;const saved=orient.cars[0].worldRotation;assert(orient.seekRouteDistance(2));assert.equal(orient.cars[0].worldRotation,saved);
  orient.alignToRoute=true;orient.orientationSpan=10;assert.equal(orient.seekRouteDistance(2),false);assert.match(orient.lastError,/shorter/);
  orient.orientationSpan=NaN;assert.equal(orient.seekRouteDistance(2),false);assert.match(orient.lastError,/orientation span/);
  orient.orientationSpan=2;orient.enableTraffic=true;assert.equal(orient.seekRouteDistance(2),false);assert.match(orient.lastError,/non-traffic/);
  orient.enableTraffic=false;orient.orientationSpan=0;assert(orient.seekRouteDistance(2));

  // Optional direct-child bogie pivots are sampled independently; car
  // identity, not array index, selects the binding.
  const visual=new SplineTrainController();
  visual.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  visual.cars=[new Node(),new Node()];visual.centerSpacing=4;visual.orientationSpan=4;
  const body=visual.cars[1],front=new Node(),rear=new Node();
  front.parent=body;rear.parent=body;
  const binding=new SplineTrainBogieBinding();binding.car=body;binding.front=front;binding.rear=rear;
  visual.bogieBindings=[binding];
  assert(visual.seekRouteDistance(14),visual.lastError);
  assert.deepEqual(visual.cars.map(c=>c.worldPosition.x),[14,10]);
  assert.equal(front.worldPosition.x,12);assert.equal(rear.worldPosition.x,8);
  assert.equal(front.worldRotation.axes.z.x,1);assert.equal(rear.worldRotation.axes.z.x,1);
  visual.alignToRoute=false;const bodyRotation=body.worldRotation;
  assert(visual.seekRouteDistance(16));assert.equal(body.worldRotation,bodyRotation);
  assert.equal(front.worldPosition.x,14);assert.equal(rear.worldPosition.x,10);
  visual.alignToRoute=true;
  // A failed rear write must restore the body before restoring its children.
  const order=[],nodes=[...visual.cars,front,rear],old=nodes.map(n=>[n.worldPosition.clone(),n.worldRotation.clone()]);
  for(const [i,n] of nodes.entries()){
   const set=n.setWorldPosition.bind(n);n.setWorldPosition=p=>{order.push(i);set(p);};
  }
  rear.fail=true;assert.equal(visual.seekRouteDistance(18),false);
  assert.deepEqual(nodes.map(n=>[n.worldPosition,n.worldRotation]),old);
  assert.deepEqual(order.slice(-4),[1,0,2,3]);assert.equal(visual.currentDistance,16);
  const rejected=()=>{
   const prior=nodes.map(n=>n.worldPosition.clone());order.length=0;
   assert.equal(visual.seekRouteDistance(18),false);assert.deepEqual(nodes.map(n=>n.worldPosition),prior);assert.equal(order.length,0);
  };
  binding.rear=front;rejected();binding.rear=rear;
  rear.parent=visual.cars[0];rejected();rear.parent=body;
  binding.car=new Node();rejected();binding.car=body;
  binding.rotationOffset.x=NaN;rejected();binding.rotationOffset.x=0;
  visual.orientationSpan=0;rejected();visual.orientationSpan=4;
  visual.enableTraffic=true;rejected();visual.enableTraffic=false;
  // Open end clamps to route; reversing car order still follows identity.
  visual.cars.reverse();assert(visual.seekRouteDistance(30));
  assert.equal(front.worldPosition.x,30);assert.equal(rear.worldPosition.x,28);
  assert.equal(body.worldPosition.x,30);
  assert(visual.seekRouteDistance(4));assert.equal(front.worldPosition.x,6);assert.equal(rear.worldPosition.x,2);
  // Opt-in chord midpoint shifts only the visual center at an open end.
  visual.centerOnBogieChord=true;
  assert(visual.seekRouteDistance(30));assert.equal(body.worldPosition.x,29);
  assert.equal(front.worldPosition.x,30);assert.equal(rear.worldPosition.x,28);
  assert.equal(visual.getCarLocations()[0].routeDistance,30);
  visual.alignToRoute=false;assert(!visual.seekRouteDistance(12));assert.equal(body.worldPosition.x,29);
  visual.alignToRoute=true;visual.centerOnBogieChord=false;
  assert(visual.seekRouteDistance(30));assert.equal(body.worldPosition.x,30);
  visual.bogieBindings=[];const savedFront=front.worldPosition.clone();
  assert(visual.seekRouteDistance(12));assert.deepEqual(front.worldPosition,savedFront);

  // Exact arc-length circle with a backwards-authored second leg.
  const radius=10,period=2*Math.PI*radius;
  const point=d=>new Vec3(radius*Math.cos(d/radius),0,radius*Math.sin(d/radius));
  const tangentAt=d=>new Vec3(-Math.sin(d/radius),0,Math.cos(d/radius));
  const circleLeg=(start,end)=>{
   const s=spline(start,end),sign=Math.sign(end-start),at=p=>start+(end-start)*p;
   s.point=p=>point(at(p));s.tangent=p=>{const t=tangentAt(at(p));return new Vec3(t.x*sign,0,t.z*sign);};
   s.right=p=>{const t=s.tangent(p);return new Vec3(t.z,0,-t.x);};return s;
  };
  const circle=new SplineTrainController();
  circle.legs=[{spline:circleLeg(0,period/2),backwards:false},{spline:circleLeg(period,period/2),backwards:true}];
  circle.loopRoute=true;circle.cars=[new Node(),new Node()];circle.centerSpacing=5;circle.orientationSpan=4;
  const override=new SplineTrainOrientationOverride();override.car=circle.cars[1];override.span=8;
  circle.orientationOverrides=[override];
  const pivotBinding=new SplineTrainBogieBinding();pivotBinding.car=override.car;
  pivotBinding.front=new Node();pivotBinding.rear=new Node();pivotBinding.front.parent=pivotBinding.rear.parent=override.car;
  circle.bogieBindings=[pivotBinding];circle.centerOnBogieChord=true;
  const near=(a,b)=>assert(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<1e-8);
  const checkCircle=head=>{
   assert(circle.seekRouteDistance(head),circle.lastError);
   for(const [i,car] of circle.cars.entries()){
    const d=head-i*5,half=car===override.car?4:2;
    const a=point(d-half),b=point(d+half);
    near(car.worldPosition,new Vec3((a.x+b.x)/2,0,(a.z+b.z)/2));
    near(car.worldRotation.axes.z,tangentAt(d));
    if(car===override.car){near(pivotBinding.front.worldPosition,b);near(pivotBinding.rear.worldPosition,a);}
   }
   assert.equal(circle.currentDistance,head);
  };
  for(const head of [0,1,period/2,period/2+1,period-1])checkCircle(head);
  circle.cars.reverse();checkCircle(1);
  const priorCircle=circle.cars.map(n=>n.worldPosition.clone());
  const rejectCircle=()=>{assert(!circle.seekRouteDistance(2));assert.deepEqual(circle.cars.map(n=>n.worldPosition),priorCircle);assert.equal(circle.currentDistance,1);};
  override.span=0;rejectCircle();override.span=period;rejectCircle();override.span=NaN;rejectCircle();override.span=8;
  circle.orientationOverrides=[override,override];rejectCircle();circle.orientationOverrides=[override];
  override.car=new Node();rejectCircle();override.car=circle.cars[0];
  circle.enableTraffic=true;rejectCircle();circle.enableTraffic=false;
  circle.centerOnBogieChord=false;circle.orientationSpan=0;assert(circle.seekRouteDistance(1),circle.lastError);
  near(circle.cars[0].worldPosition,point(1));near(circle.cars[1].worldPosition,point(-4));
  near(pivotBinding.front.worldPosition,point(5));near(pivotBinding.rear.worldPosition,point(-3));
  const zero=new SplineTrainOrientationOverride();zero.car=circle.cars[1];zero.span=0;
  circle.orientationSpan=4;circle.orientationOverrides.push(zero);
  assert(circle.seekRouteDistance(2),circle.lastError);near(circle.cars[1].worldPosition,point(-3));
  // Coincident front/rear samples retain center pose.
  const folded=spline(0,10);folded.point=p=>new Vec3(Math.abs(p-.5)*10);
  folded.tangent=()=>new Vec3(1);folded.right=()=>new Vec3(0,0,-1);
  const fallback=new SplineTrainController();fallback.legs=[{spline:folded,backwards:false}];fallback.cars=[new Node()];
  fallback.orientationSpan=4;fallback.centerOnBogieChord=true;
  assert(fallback.seekRouteDistance(5),fallback.lastError);near(fallback.cars[0].worldPosition,new Vec3());
  near(fallback.cars[0].worldRotation.axes.z,new Vec3(1));

  // Variable gaps remain logical world-arc offsets across reversed legs.
  const spaced=new SplineTrainController();spaced.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  spaced.cars=[new Node(),new Node(),new Node()];spaced.centerSpacing=3;spaced.speed=4;
  const gap=new SplineTrainSpacingOverride();gap.car=spaced.cars[1];gap.spacing=7;
  spaced.spacingOverrides=[gap];
  assert(spaced.seekRouteDistance(0),spaced.lastError);
  assert.equal(spaced.currentDistance,10);assert.deepEqual(spaced.cars.map(n=>n.worldPosition.x),[10,3,0]);
  assert(spaced.play());spaced.lateUpdate(1);
  assert.equal(spaced.currentDistance,14);assert.deepEqual(spaced.cars.map(n=>n.worldPosition.x),[14,7,4]);
  spaced.cars.reverse();assert(spaced.seekRouteDistance(20));
  assert.deepEqual(spaced.cars.map(n=>n.worldPosition.x),[20,13,10]);
  // The override follows the Node; if moved to head it is a loop-only gap.
  spaced.cars=[gap.car,spaced.cars[0],spaced.cars[2]];assert(spaced.seekRouteDistance(20));
  assert.deepEqual(spaced.cars.map(n=>n.worldPosition.x),[20,17,14]);
  const oldSpaced=spaced.cars.map(n=>n.worldPosition.clone());
  const rejectSpacing=()=>{assert(!spaced.seekRouteDistance(25));assert.deepEqual(spaced.cars.map(n=>n.worldPosition),oldSpaced);assert.equal(spaced.currentDistance,20);};
  gap.spacing=0;rejectSpacing();gap.spacing=NaN;rejectSpacing();gap.spacing=7;
  spaced.spacingOverrides=[gap,gap];rejectSpacing();spaced.spacingOverrides=[gap];
  const savedCar=gap.car;gap.car=new Node();rejectSpacing();gap.car=savedCar;
  spaced.enableTraffic=true;rejectSpacing();assert.match(spaced.lastError,/active junction/);spaced.enableTraffic=false;
  spaced.dynamicRouting=true;rejectSpacing();spaced.dynamicRouting=false;
  spaced.centerSpacing=20;rejectSpacing();spaced.centerSpacing=3;
  spaced.cars[2].fail=true;rejectSpacing();
  spaced.spacingOverrides=[];assert(spaced.seekRouteDistance(25));
  assert.deepEqual(spaced.cars.map(n=>n.worldPosition.x),[25,22,19]);
  // Loop seam, nonuniform spacing and individual bogie span compose.
  const circleGap=new SplineTrainSpacingOverride();circleGap.car=circle.cars[1];circleGap.spacing=9;
  circle.spacingOverrides=[circleGap];circle.centerOnBogieChord=false;
  assert(circle.seekRouteDistance(2),circle.lastError);
  near(circle.cars[0].worldPosition,point(2));near(circle.cars[1].worldPosition,point(-7));
  assert(Math.abs(circle.getCarLocations()[1].routeDistance-(period-7))<1e-8);
  near(pivotBinding.front.worldPosition,point(6));near(pivotBinding.rear.worldPosition,point(-2));
  const headGap=new SplineTrainSpacingOverride();headGap.car=circle.cars[0];headGap.spacing=period-9+1;
  circle.spacingOverrides.push(headGap);assert(!circle.seekRouteDistance(3));assert.equal(circle.currentDistance,2);
  headGap.spacing=period-9-1;assert(circle.seekRouteDistance(3),circle.lastError);

  // Nominal length mode constrains open endpoints by body extents.
  const sized=new SplineTrainController();sized.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  sized.cars=[new Node(),new Node(),new Node()];sized.useCarLengths=true;sized.defaultCarLength=4;sized.couplingGap=1;sized.speed=4;
  const engineLength=new SplineTrainLengthOverride(),tailLength=new SplineTrainLengthOverride();
  engineLength.car=sized.cars[0];engineLength.length=6;tailLength.car=sized.cars[2];tailLength.length=2;
  sized.lengthOverrides=[engineLength,tailLength];
  assert(sized.seekRouteDistance(0),sized.lastError);
  assert.equal(sized.currentDistance,11);assert.deepEqual(sized.cars.map(n=>n.worldPosition.x),[11,5,1]);
  assert(sized.play());sized.lateUpdate(10);
  assert.equal(sized.currentDistance,27);assert(!sized.isPlaying);
  assert.deepEqual(sized.cars.map(n=>n.worldPosition.x),[27,21,17]);
  sized.cars.reverse();assert(sized.seekRouteDistance(30),sized.lastError);
  assert.deepEqual(sized.cars.map(n=>n.worldPosition.x),[29,25,19]);
  const oldSized=sized.cars.map(n=>n.worldPosition.clone());
  const rejectLength=()=>{assert(!sized.seekRouteDistance(20));assert.deepEqual(sized.cars.map(n=>n.worldPosition),oldSized);assert.equal(sized.currentDistance,29);};
  engineLength.length=0;rejectLength();engineLength.length=6;
  sized.couplingGap=-1;rejectLength();sized.couplingGap=1;
  sized.defaultCarLength=NaN;rejectLength();sized.defaultCarLength=4;
  sized.lengthOverrides=[engineLength,engineLength];rejectLength();sized.lengthOverrides=[engineLength,tailLength];
  const engineNode=engineLength.car;engineLength.car=new Node();rejectLength();engineLength.car=engineNode;
  sized.spacingOverrides=[Object.assign(new SplineTrainSpacingOverride(),{car:engineNode,spacing:3})];rejectLength();sized.spacingOverrides=[];
  sized.enableTraffic=true;rejectLength();sized.enableTraffic=false;
  sized.dynamicRouting=true;rejectLength();sized.dynamicRouting=false;
  engineLength.length=30;rejectLength();engineLength.length=6;
  sized.cars[1].fail=true;rejectLength();
  sized.useCarLengths=false;assert(sized.seekRouteDistance(30));
  assert.deepEqual(sized.cars.map(n=>n.worldPosition.x),[30,27,24]);
  // Length mode composes with independent bogie spans on the curved loop.
  circle.spacingOverrides=[];circle.useCarLengths=true;circle.defaultCarLength=4;circle.couplingGap=1;
  const loopLength=new SplineTrainLengthOverride();loopLength.car=circle.cars[0];loopLength.length=8;circle.lengthOverrides=[loopLength];
  assert(circle.seekRouteDistance(2),circle.lastError);
  near(circle.cars[0].worldPosition,point(2));near(circle.cars[1].worldPosition,point(-5));
  near(pivotBinding.front.worldPosition,point(6));near(pivotBinding.rear.worldPosition,point(-2));
  assert(Math.abs(circle.getCarLocations()[1].routeDistance-(period-5))<1e-8);
  circle.couplingGap=period;assert(!circle.seekRouteDistance(3));assert.equal(circle.currentDistance,2);

  // Rigid wheelbase mode: exact world distance, not fixed arc separation.
  circle.couplingGap=1;circle.centerOnBogieChord=true;circle.rigidWheelbase=true;zero.span=4;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  for(const head of [0,1,period/2,period-1]){
   assert(circle.seekRouteDistance(head),circle.lastError);
   assert(Math.abs(dist(pivotBinding.front.worldPosition,pivotBinding.rear.worldPosition)-8)<=8e-6);
   near(circle.cars[0].worldPosition,new Vec3((pivotBinding.front.worldPosition.x+pivotBinding.rear.worldPosition.x)/2,0,(pivotBinding.front.worldPosition.z+pivotBinding.rear.worldPosition.z)/2));
   assert.equal(circle.currentDistance,head);
   assert(Math.abs(circle.getCarLocations()[1].routeDistance-((head-7+period)%period))<1e-8);
  }
  // Warm route: exactly one center and two final full frames per car.
  const beforeFrames=frameReads,beforePositions=positionReads;
  assert(circle.seekRouteDistance(period-1),circle.lastError);
  assert.equal(frameReads-beforeFrames,6);assert(positionReads-beforePositions>6);
  const rigidNodes=[...circle.cars,pivotBinding.front,pivotBinding.rear];
  const priorRigid=rigidNodes.map(n=>[n.worldPosition.clone(),n.worldRotation.clone()]);
  const oldHead=circle.currentDistance;
  const rejectRigid=()=>{assert(!circle.seekRouteDistance(2));assert.deepEqual(rigidNodes.map(n=>[n.worldPosition,n.worldRotation]),priorRigid);assert.equal(circle.currentDistance,oldHead);};
  // Fail the second car after the first has solved; no transform is written.
  zero.span=21;rejectRigid();zero.span=4;
  circle.centerOnBogieChord=false;rejectRigid();circle.centerOnBogieChord=true;
  circle.alignToRoute=false;rejectRigid();circle.alignToRoute=true;
  circle.enableTraffic=true;rejectRigid();circle.enableTraffic=false;
  pivotBinding.rear.fail=true;rejectRigid();
  circle.rigidWheelbase=false;assert(circle.seekRouteDistance(2));
  assert(dist(pivotBinding.front.worldPosition,pivotBinding.rear.worldPosition)<8);
  // Open endpoints slide the sampling window without leaving the route.
  const rigidOpen=new SplineTrainController();rigidOpen.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  rigidOpen.cars=[new Node()];rigidOpen.orientationSpan=4;rigidOpen.centerOnBogieChord=true;rigidOpen.rigidWheelbase=true;
  const endBinding=new SplineTrainBogieBinding();endBinding.car=rigidOpen.cars[0];endBinding.front=new Node();endBinding.rear=new Node();
  endBinding.front.parent=endBinding.rear.parent=endBinding.car;rigidOpen.bogieBindings=[endBinding];
  for(const d of [0,1,10,29,30]){
   assert(rigidOpen.seekRouteDistance(d),rigidOpen.lastError);
   assert(Math.abs(dist(endBinding.front.worldPosition,endBinding.rear.worldPosition)-4)<=4e-6);
   assert(endBinding.rear.worldPosition.x>=0&&endBinding.front.worldPosition.x<=30);
   assert(Math.abs(endBinding.car.worldPosition.x-Math.max(2,Math.min(28,d)))<1e-5);
   assert.equal(rigidOpen.currentDistance,d);
  }
  fallback.rigidWheelbase=true;assert(!fallback.seekRouteDistance(5));
  assert.equal(fallback.currentDistance,5);near(fallback.cars[0].worldPosition,new Vec3());

  // Open-route coupler solve uses the actual nominal body anchors.
  const coupled=new SplineTrainController();coupled.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  coupled.cars=[new Node(),new Node(),new Node()];coupled.useCarLengths=true;coupled.defaultCarLength=4;coupled.couplingGap=1;
  coupled.orientationSpan=2;coupled.centerOnBogieChord=true;coupled.rigidWheelbase=true;coupled.constrainCouplers=true;
  const checkCouplers=()=>{
   for(let i=1;i<coupled.cars.length;i++){
    const ahead=coupled.cars[i-1],behind=coupled.cars[i],axisA=ahead.worldRotation.axes.z,axisB=behind.worldRotation.axes.z;
    const rear=p(ahead.worldPosition.x-axisA.x*2,ahead.worldPosition.y-axisA.y*2,ahead.worldPosition.z-axisA.z*2);
    const front=p(behind.worldPosition.x+axisB.x*2,behind.worldPosition.y+axisB.y*2,behind.worldPosition.z+axisB.z*2);
    assert(Math.abs(dist(rear,front)-1)<1e-5);
   }
  };
  assert(coupled.seekRouteDistance(12),coupled.lastError);checkCouplers();
  assert.deepEqual(coupled.getCarLocations().map(x=>x.routeDistance),[12,7,2]);
  let coupledFrames=frameReads;assert(coupled.seekRouteDistance(12));
  assert.equal(frameReads-coupledFrames,3); // no unbound bogie frames
  const coupledBinding=new SplineTrainBogieBinding();coupledBinding.car=coupled.cars[1];
  coupledBinding.front=new Node();coupledBinding.rear=new Node();coupledBinding.front.parent=coupledBinding.rear.parent=coupledBinding.car;
  coupled.bogieBindings=[coupledBinding];coupledFrames=frameReads;assert(coupled.seekRouteDistance(12));
  assert.equal(frameReads-coupledFrames,5); // one accepted pair only
  assert(Math.abs(dist(coupledBinding.front.worldPosition,coupledBinding.rear.worldPosition)-2)<=2e-6);
  coupled.legs=[{spline:circleLeg(0,period/2),backwards:false}];
  assert(coupled.seekRouteDistance(22),coupled.lastError);checkCouplers();
  assert(Math.abs(dist(coupledBinding.front.worldPosition,coupledBinding.rear.worldPosition)-2)<=2e-6);
  const coupledLocations=coupled.getCarLocations();
  assert(Math.abs(coupledLocations[1].routeDistance-17)>1e-4);
  const previousCoupled=coupled.cars.map(n=>[n.worldPosition.clone(),n.worldRotation.clone()]);
  const rejectCoupled=()=>{assert(!coupled.seekRouteDistance(20));assert.deepEqual(coupled.cars.map(n=>[n.worldPosition,n.worldRotation]),previousCoupled);assert.deepEqual(coupled.getCarLocations(),coupledLocations);};
  coupled.rotationOffset.y=5;rejectCoupled();coupled.rotationOffset.y=0;
  coupled.couplingGap=0;rejectCoupled();coupled.couplingGap=1;
  coupled.loopRoute=true;rejectCoupled();assert.match(coupled.lastError,/discontinuity/i);coupled.loopRoute=false;
  coupled.useCarLengths=false;rejectCoupled();coupled.useCarLengths=true;
  coupled.cars[2].fail=true;rejectCoupled();
  coupled.constrainCouplers=false;assert(coupled.seekRouteDistance(22));
  assert.equal(coupled.getCarLocations()[1].routeDistance,17);

  // Full fixed loop with a backwards-authored leg. Adjacent pairs remain
  // coupled across the seam; the tail-to-head gap is deliberately uncoupled.
  coupled.legs=[{spline:circleLeg(0,period/2),backwards:false},{spline:circleLeg(period,period/2),backwards:true}];
  coupled.loopRoute=true;coupled.constrainCouplers=true;coupled.speed=4;
  const checkLoopCouplers=head=>{
   assert(coupled.seekRouteDistance(head),coupled.lastError);checkCouplers();
   const loc=coupled.getCarLocations(),unwrap=d=>(head-d+period)%period;
   const offsets=loc.map(l=>unwrap(l.routeDistance));
   assert(Math.abs(offsets[0])<1e-8);
   assert(offsets[1]>0&&offsets[2]>offsets[1]&&offsets[2]<=period-5+1e-8);
   assert(Math.abs(dist(coupledBinding.front.worldPosition,coupledBinding.rear.worldPosition)-2)<=2e-6);
  };
  for(const head of [0,.1,1,period/2,period/2+1,period-1])checkLoopCouplers(head);
  assert(coupled.play());coupled.lateUpdate(.5);
  assert(coupled.isPlaying);assert(Math.abs(coupled.currentDistance-1)<1e-8);checkCouplers();
  const loopCoupledLocations=coupled.getCarLocations(),loopCoupledPoses=coupled.cars.map(n=>n.worldPosition.clone());
  coupled.couplingGap=period;assert(!coupled.seekRouteDistance(2));
  assert.deepEqual(coupled.getCarLocations(),loopCoupledLocations);assert.deepEqual(coupled.cars.map(n=>n.worldPosition),loopCoupledPoses);
  coupled.couplingGap=1;coupled.cars[2].fail=true;assert(!coupled.seekRouteDistance(2));
  assert.deepEqual(coupled.getCarLocations(),loopCoupledLocations);assert.deepEqual(coupled.cars.map(n=>n.worldPosition),loopCoupledPoses);
  // Open route: retain head and fail closed if shifted endpoint bogies
  // cannot meet the coupler target within the remaining arc.
  coupled.loopRoute=false;coupled.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  const longTail=new SplineTrainOrientationOverride();longTail.car=coupled.cars[2];longTail.span=8;
  coupled.orientationOverrides=[longTail];
  assert(coupled.seekRouteDistance(22),coupled.lastError);checkCouplers();
  const openCoupledLocations=coupled.getCarLocations(),openCoupledPoses=coupled.cars.map(n=>n.worldPosition.clone());
  assert(!coupled.seekRouteDistance(0));assert.match(coupled.lastError,/coupler/i);
  assert.deepEqual(coupled.getCarLocations(),openCoupledLocations);assert.deepEqual(coupled.cars.map(n=>n.worldPosition),openCoupledPoses);
  coupled.orientationOverrides=[];assert(coupled.seekRouteDistance(0),coupled.lastError);checkCouplers();
  assert.equal(coupled.currentDistance,12);
  assert(coupled.seekRouteDistance(30),coupled.lastError);checkCouplers();assert.equal(coupled.currentDistance,28);

  // Coupler anchors are associated by Node identity, not by array index.
  const offsetTrain=new SplineTrainController();offsetTrain.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  offsetTrain.cars=[new Node(),new Node(),new Node()];offsetTrain.useCarLengths=true;offsetTrain.defaultCarLength=4;
  offsetTrain.couplingGap=1;offsetTrain.orientationSpan=2;offsetTrain.centerOnBogieChord=true;offsetTrain.rigidWheelbase=true;offsetTrain.constrainCouplers=true;
  const rows=offsetTrain.cars.map((car,i)=>Object.assign(new SplineTrainCouplerOffset(),{car,...asymmetric[i]}));
  offsetTrain.couplerOffsets=rows;
  const checkOffsetGap=()=>{
   const anchor=(car,offset)=>{const pos=car.worldPosition,axis=car.worldRotation.axes.z;return p(pos.x+axis.x*offset,pos.y+axis.y*offset,pos.z+axis.z*offset);};
   for(let i=1;i<offsetTrain.cars.length;i++){
    const ahead=offsetTrain.cars[i-1],behind=offsetTrain.cars[i];
    const rear=rows.find(r=>r.car===ahead)?.rear??2,front=rows.find(r=>r.car===behind)?.front??2;
    assert(Math.abs(dist(anchor(ahead,-rear),anchor(behind,front))-1)<=1e-5);
   }
  };
  assert(offsetTrain.seekRouteDistance(20),offsetTrain.lastError);checkOffsetGap();
  assert.deepEqual(offsetTrain.getCarLocations().map(x=>x.routeDistance),[20,15,8.5]);
  assert(offsetTrain.seekRouteDistance(0));assert.equal(offsetTrain.currentDistance,15.5);checkOffsetGap();
  assert(offsetTrain.seekRouteDistance(30));assert.equal(offsetTrain.currentDistance,27);checkOffsetGap();
  offsetTrain.cars.reverse();assert(offsetTrain.seekRouteDistance(20),offsetTrain.lastError);checkOffsetGap();
  assert.deepEqual(offsetTrain.getCarLocations().map(x=>x.routeDistance),[20,13.5,6.5]);
  const savedOffsets=offsetTrain.getCarLocations(),savedOffsetPoses=offsetTrain.cars.map(n=>n.worldPosition.clone());
  const rejectOffsets=()=>{assert(!offsetTrain.seekRouteDistance(22));assert.deepEqual(offsetTrain.getCarLocations(),savedOffsets);assert.deepEqual(offsetTrain.cars.map(n=>n.worldPosition),savedOffsetPoses);};
  rows[0].front=NaN;rejectOffsets();rows[0].front=3;
  rows[0].rear=-1;rejectOffsets();rows[0].rear=2.5;
  offsetTrain.couplerOffsets=[rows[0],rows[0]];rejectOffsets();offsetTrain.couplerOffsets=rows;
  const originalOffsetCar=rows[0].car;rows[0].car=new Node();rejectOffsets();rows[0].car=originalOffsetCar;
  rows[0].front=5000;rejectOffsets();rows[0].front=3;
  offsetTrain.cars[1].fail=true;rejectOffsets();
  offsetTrain.legs=[{spline:circleLeg(0,period/2),backwards:false},{spline:circleLeg(period,period/2),backwards:true}];offsetTrain.loopRoute=true;
  for(const d of [0,.5,period/2,period-1]){assert(offsetTrain.seekRouteDistance(d),offsetTrain.lastError);checkOffsetGap();}
  offsetTrain.couplerOffsets=[rows[0]];assert(offsetTrain.seekRouteDistance(.5),offsetTrain.lastError);
  // Unlisted cars inherit half-length anchors, even after reordering.
  const remainingRows=rows.splice(1);checkOffsetGap();rows.push(...remainingRows);
  offsetTrain.couplerOffsets=rows;offsetTrain.constrainCouplers=false;rows[0].front=NaN;
  assert(offsetTrain.seekRouteDistance(10),offsetTrain.lastError);
  assert.deepEqual(offsetTrain.getCarLocations().map(x=>x.routeDistance),[10,5,0]);
  rows[0].front=3;
  // Disabling overrides restores the former coupled path.
  offsetTrain.constrainCouplers=true;offsetTrain.couplerOffsets=[];
  assert(offsetTrain.seekRouteDistance(10),offsetTrain.lastError);

  // Slack accepts a nominal curved placement inside its allowed interval.
  const slackTrain=new SplineTrainController();
  slackTrain.legs=[{spline:circleLeg(0,period/2),backwards:false},{spline:circleLeg(period,period/2),backwards:true}];
  slackTrain.loopRoute=true;slackTrain.cars=[new Node(),new Node(),new Node()];
  slackTrain.useCarLengths=true;slackTrain.defaultCarLength=4;slackTrain.couplingGap=1;slackTrain.orientationSpan=2;
  slackTrain.centerOnBogieChord=true;slackTrain.rigidWheelbase=true;slackTrain.constrainCouplers=true;
  const slackMeasured=()=>{
   const anchor=(car,offset)=>{const pos=car.worldPosition,axis=car.worldRotation.axes.z;return p(pos.x+axis.x*offset,pos.y+axis.y*offset,pos.z+axis.z*offset);};
   return slackTrain.cars.slice(1).map((car,i)=>dist(anchor(slackTrain.cars[i],-2),anchor(car,2)));
  };
  assert(slackTrain.seekRouteDistance(1),slackTrain.lastError);
  const exactSlackLocations=slackTrain.getCarLocations();
  for(const g of slackMeasured())assert(Math.abs(g-1)<=1e-5);
  slackTrain.couplerSlack=.2;
  for(const d of [0,1,period/2,period-1]){
   assert(slackTrain.seekRouteDistance(d),slackTrain.lastError);
   const expected=[d,(d-5+period)%period,(d-10+period)%period];
   slackTrain.getCarLocations().forEach((l,i)=>assert(Math.abs(l.routeDistance-expected[i])<1e-8));
   for(const g of slackMeasured())assert(g>=.8&&g<=1.2);
   assert(slackMeasured().some(g=>Math.abs(g-1)>1e-4));
  }
  slackTrain.speed=4;assert(slackTrain.play());slackTrain.lateUpdate(.5);
  assert(slackTrain.isPlaying);assert(Math.abs(slackTrain.currentDistance-1)<1e-8);
  for(const g of slackMeasured())assert(g>=.8&&g<=1.2);
  const priorSlack=slackTrain.getCarLocations(),priorSlackPoses=slackTrain.cars.map(n=>n.worldPosition.clone());
  for(const invalid of [-1,1,NaN,Infinity]){
   slackTrain.couplerSlack=invalid;assert(!slackTrain.seekRouteDistance(3));assert.match(slackTrain.lastError,/slack/i);
   assert.deepEqual(slackTrain.getCarLocations(),priorSlack);assert.deepEqual(slackTrain.cars.map(n=>n.worldPosition),priorSlackPoses);
  }
  slackTrain.couplerSlack=.2;slackTrain.cars[2].fail=true;assert(!slackTrain.seekRouteDistance(3));
  assert.deepEqual(slackTrain.getCarLocations(),priorSlack);assert.deepEqual(slackTrain.cars.map(n=>n.worldPosition),priorSlackPoses);
  slackTrain.couplerSlack=0;assert(slackTrain.seekRouteDistance(1));
  assert.deepEqual(slackTrain.getCarLocations(),exactSlackLocations);
  slackTrain.constrainCouplers=false;slackTrain.couplerSlack=NaN;
  assert(slackTrain.seekRouteDistance(1),slackTrain.lastError);
  // Nominal route budget is unchanged; slack does not authorize oversize consists.
  slackTrain.constrainCouplers=true;slackTrain.couplerSlack=.2;slackTrain.loopRoute=false;
  slackTrain.legs=[{spline:a,backwards:false}];assert(!slackTrain.seekRouteDistance(8));

  // Dynamic slack is a transactional drive ramp plus preferred anchor gap.
  const drive=new SplineTrainController();
  drive.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];drive.cars=[new Node(),new Node()];
  drive.useCarLengths=true;drive.defaultCarLength=4;drive.couplingGap=1;drive.couplerSlack=.4;
  drive.orientationSpan=2;drive.centerOnBogieChord=true;drive.rigidWheelbase=true;drive.constrainCouplers=true;
  drive.dynamicCouplerSlack=true;drive.speed=4;drive.driveAcceleration=4;drive.driveDeceleration=6;drive.slackResponseTime=.3;
  const measuredDrive=()=>drive.cars[0].worldPosition.x-drive.cars[1].worldPosition.x-4;
  assert(drive.seekRouteDistance(12),drive.lastError);assert.equal(drive.dynamicSpeed,0);assert.equal(drive.dynamicSlackBias,0);
  assert(drive.play());drive.lateUpdate(.5);assert(drive.isPlaying,drive.lastError);
  assert.equal(drive.currentDistance,12.5);assert.equal(drive.dynamicSpeed,2);
  assert(drive.dynamicSlackBias>0);assert(measuredDrive()>1&&measuredDrive()<=1.4);
  drive.lateUpdate(.5);assert.equal(drive.dynamicSpeed,4);assert.equal(drive.currentDistance,14);
  drive.speed=0;drive.lateUpdate(.5);assert(drive.isPlaying,drive.lastError);
  assert.equal(drive.dynamicSpeed,1);assert.equal(drive.currentDistance,15.25);
  assert(drive.dynamicSlackBias<0);assert(measuredDrive()<1&&measuredDrive()>=.6);
  const stateBefore=[drive.currentDistance,drive.dynamicSpeed,drive.dynamicSlackBias,drive.getCarLocations(),drive.cars.map(n=>n.worldPosition.clone())];
  drive.cars[1].fail=true;drive.lateUpdate(.2);assert(!drive.isPlaying);
  assert.deepEqual([drive.currentDistance,drive.dynamicSpeed,drive.dynamicSlackBias,drive.getCarLocations(),drive.cars.map(n=>n.worldPosition)],stateBefore);
  assert(drive.play());drive.pause();assert.equal(drive.dynamicSpeed,stateBefore[1]);assert.equal(drive.dynamicSlackBias,stateBefore[2]);
  drive.driveAcceleration=NaN;assert(!drive.seekRouteDistance(15));
  drive.driveAcceleration=4;assert(drive.seekRouteDistance(15));assert.equal(drive.dynamicSpeed,0);assert.equal(drive.dynamicSlackBias,0);
  drive.speed=4;assert(drive.seekRouteDistance(27));assert(drive.play());drive.lateUpdate(1);
  assert(!drive.isPlaying);assert.equal(drive.currentDistance,28);assert.equal(drive.dynamicSpeed,0);
  drive.dynamicCouplerSlack=false;drive.driveAcceleration=NaN;
  assert(drive.seekRouteDistance(12));assert(drive.play());drive.lateUpdate(.5);assert.equal(drive.currentDistance,14);
  drive.dynamicCouplerSlack=true;drive.driveAcceleration=4;drive.couplerSlack=0;assert(!drive.seekRouteDistance(12));
  drive.couplerSlack=.4;drive.constrainCouplers=false;assert(!drive.seekRouteDistance(12));
  drive.constrainCouplers=true;drive.loopRoute=true;drive.legs=[{spline:circleLeg(0,period/2),backwards:false},{spline:circleLeg(period,period/2),backwards:true}];
  assert(drive.seekRouteDistance(period-.25),drive.lastError);assert(drive.play());drive.lateUpdate(.5);
  assert(drive.isPlaying,drive.lastError);assert(Math.abs(drive.currentDistance-.25)<1e-8);assert.equal(drive.dynamicSpeed,2);
  drive.onDisable();assert.equal(drive.dynamicSpeed,0);assert.equal(drive.dynamicSlackBias,0);

  // Propagation state follows ordered pairs, resets on seek, and is
  // committed only after successful body and bogie transform writes.
  const propagatedTrain=new SplineTrainController();
  propagatedTrain.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  propagatedTrain.cars=[new Node(),new Node(),new Node(),new Node()];
  propagatedTrain.useCarLengths=true;propagatedTrain.defaultCarLength=4;propagatedTrain.couplingGap=1;propagatedTrain.couplerSlack=.4;
  propagatedTrain.orientationSpan=2;propagatedTrain.centerOnBogieChord=true;propagatedTrain.rigidWheelbase=true;propagatedTrain.constrainCouplers=true;
  propagatedTrain.dynamicCouplerSlack=true;propagatedTrain.propagateCouplerSlack=true;propagatedTrain.speed=4;
  assert(propagatedTrain.seekRouteDistance(20),propagatedTrain.lastError);
  assert.deepEqual(propagatedTrain.getCouplerSlackBiases(),[0,0,0]);
  assert(propagatedTrain.play());propagatedTrain.lateUpdate(.5);
  assert(propagatedTrain.isPlaying,propagatedTrain.lastError);
  const biases=propagatedTrain.getCouplerSlackBiases();
  assert(biases[0]>biases[1]&&biases[1]>biases[2]&&biases[2]>0);
  assert.equal(biases[0],propagatedTrain.dynamicSlackBias);
  const actualGaps=propagatedTrain.cars.slice(1).map((car,i)=>propagatedTrain.cars[i].worldPosition.x-car.worldPosition.x-4);
  actualGaps.forEach((g,i)=>assert(Math.abs(g-(1+.36*biases[i]))<2e-5));
  biases[0]=-1;assert(propagatedTrain.getCouplerSlackBiases()[0]>0);
  const snapshot=()=>[propagatedTrain.currentDistance,propagatedTrain.dynamicSpeed,propagatedTrain.getCouplerSlackBiases(),propagatedTrain.getCarLocations(),propagatedTrain.cars.map(n=>n.worldPosition.clone())];
  const committed=snapshot();
  propagatedTrain.cars[3].fail=true;propagatedTrain.lateUpdate(.25);assert(!propagatedTrain.isPlaying);
  assert.deepEqual(snapshot(),committed);
  propagatedTrain.cars.reverse();assert(propagatedTrain.play());propagatedTrain.lateUpdate(.25);
  assert(!propagatedTrain.isPlaying);assert.match(propagatedTrain.lastError,/seek or restart/i);
  assert(propagatedTrain.seekRouteDistance(20));assert.deepEqual(propagatedTrain.getCouplerSlackBiases(),[0,0,0]);
  propagatedTrain.propagateCouplerSlack=false;assert(propagatedTrain.play());propagatedTrain.lateUpdate(.25);
  assert(propagatedTrain.isPlaying,propagatedTrain.lastError);assert(propagatedTrain.getCouplerSlackBiases().every(v=>v===propagatedTrain.dynamicSlackBias));
  propagatedTrain.propagateCouplerSlack=true;propagatedTrain.lateUpdate(.25);
  assert(!propagatedTrain.isPlaying);assert.match(propagatedTrain.lastError,/seek or restart/i);
  propagatedTrain.legs=[{spline:circleLeg(0,period/2),backwards:false},{spline:circleLeg(period,period/2),backwards:true}];propagatedTrain.loopRoute=true;
  assert(propagatedTrain.seekRouteDistance(period-.25),propagatedTrain.lastError);assert(propagatedTrain.play());propagatedTrain.lateUpdate(.5);
  assert(propagatedTrain.isPlaying,propagatedTrain.lastError);assert(Math.abs(propagatedTrain.currentDistance-.25)<1e-8);
  assert(propagatedTrain.getCouplerSlackBiases()[2]>0);
  propagatedTrain.onDisable();assert.deepEqual(propagatedTrain.getCouplerSlackBiases(),[]);

  // Auto braking stops at the body-aware nominal endpoint without a
  // high-speed clamp. A failed tick preserves all committed motion state.
  const auto=new SplineTrainController();auto.legs=[{spline:a,backwards:false},{spline:b,backwards:true}];
  auto.cars=[new Node(),new Node(),new Node()];auto.useCarLengths=true;auto.defaultCarLength=4;auto.couplingGap=1;auto.couplerSlack=.4;
  auto.orientationSpan=2;auto.centerOnBogieChord=true;auto.rigidWheelbase=true;auto.constrainCouplers=true;
  auto.dynamicCouplerSlack=true;auto.propagateCouplerSlack=true;auto.autoBrakeAtEnd=true;auto.speed=4;
  assert(auto.seekRouteDistance(20),auto.lastError);assert(auto.play());
  let sawBrake=false,lastSpeed=0;
  for(let i=0;i<200&&auto.isPlaying;i++){
   auto.lateUpdate(.05);assert.equal(auto.lastError,'');
   assert(auto.currentDistance<=28);assert(auto.dynamicSpeed*auto.dynamicSpeed/12<=28-auto.currentDistance+1e-7);
   if(auto.dynamicSpeed<lastSpeed&&auto.dynamicSpeed>0)sawBrake=true;
   lastSpeed=auto.dynamicSpeed;
  }
  assert(sawBrake&&!auto.isPlaying);assert.equal(auto.currentDistance,28);assert.equal(auto.dynamicSpeed,0);
  assert(auto.dynamicSlackBias<0);
  assert(auto.seekRouteDistance(27));assert(auto.play());auto.lateUpdate(10);
  assert.equal(auto.currentDistance,28);assert(!auto.isPlaying);assert.equal(auto.dynamicSpeed,0);
  assert(auto.seekRouteDistance(20));assert(auto.play());auto.lateUpdate(.5);
  const autoSnapshot=()=>[auto.currentDistance,auto.dynamicSpeed,auto.getCouplerSlackBiases(),auto.getCarLocations(),auto.cars.map(n=>n.worldPosition.clone())];
  const beforeAuto=autoSnapshot();
  auto.cars[2].fail=true;auto.lateUpdate(.1);assert(!auto.isPlaying);assert.deepEqual(autoSnapshot(),beforeAuto);
  auto.driveDeceleration=.01;assert(auto.play());auto.lateUpdate(.1);assert(!auto.isPlaying);assert.match(auto.lastError,/infeasible/);
  assert.deepEqual(autoSnapshot(),beforeAuto);auto.driveDeceleration=6;
  auto.speed=0;assert(auto.play());auto.lateUpdate(2);assert(auto.isPlaying);assert(auto.currentDistance<28);assert.equal(auto.dynamicSpeed,0);
  auto.speed=4;auto.loopRoute=true;assert(!auto.seekRouteDistance(20));assert.match(auto.lastError,/endpoint braking/);
  auto.loopRoute=false;auto.dynamicCouplerSlack=false;assert(!auto.seekRouteDistance(20));
  auto.autoBrakeAtEnd=false;assert(auto.seekRouteDistance(20));

  const {splineTrafficGate:gate}=require(dir+'/Core/SplineTrafficGate.js');
  // Lookahead is observational: no queue or slot until prepare; current
  // held occurrences bypass signals, next lap occurrences cannot overwrite.
  {
   const {SplineTrainTrafficBinding}=require(dir+'/Core/SplineTrainTrafficBinding.js');
   const binding=new SplineTrainTrafficBinding(),ja={},jb={};
   const first={distance:20,junction:ja,exitIndex:0,capacity:1,green:true};
   const second={distance:40,junction:jb,exitIndex:0,capacity:1,green:false};
   const rows=[first,second];
   const inspect=(from=5,period=0)=>binding.firstBlockedStop(rows,from,2,period);
   assert.deepEqual(inspect(),{index:1,gateDistance:40,stopDistance:38});
   assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
   const other={};assert(gate.move(other,ja,0,1));
   assert.deepEqual(inspect(),{index:0,gateDistance:20,stopDistance:18});
   assert.equal(gate.size,1);assert.equal(gate.waitingCount,0);
   const waiting=binding.prepare(rows,5,18,4,.5,2);assert(waiting.blocked);waiting.commit();
   assert.equal(gate.waiting(ja,0),1);gate.release(other);
   const behind={};assert(!gate.move(behind,ja,0,1));
   assert.deepEqual(inspect(18),{index:1,gateDistance:40,stopDistance:38});
   assert.equal(gate.waiting(ja,0),2);assert.equal(gate.size,0);
   binding.prepare(rows,18,19,4,.5,2).commit();assert.equal(gate.count(ja,0),1);
   first.green=false;assert.deepEqual(inspect(19),{index:1,gateDistance:40,stopDistance:38});
   assert.equal(gate.count(ja,0),1);
   first.green=true;second.green=true;
   assert.deepEqual(inspect(21,60),{index:0,gateDistance:80,stopDistance:78});
   assert.equal(gate.count(ja,0),1);
   binding.clear();gate.release(behind);assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
   assert.equal(inspect(21,60),null);
   second.green=false;assert.deepEqual(inspect(39,60),{index:1,gateDistance:40,stopDistance:39});
   assert.deepEqual(inspect(41,60),{index:1,gateDistance:100,stopDistance:98});
   assert.throws(()=>binding.firstBlockedStop(rows,60,2,60),/lookahead/);
   binding.prepare(rows,5,19,4,.5,2).commit();gate.releaseJunction(ja);
   assert.throws(()=>inspect(19),/invalidated/);binding.clear();
   assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  }
  const junction=(from,to,reverse=false)=>{const j={node:new Node(),enabled:true,connections:[{spline:from,getProgress:()=>1},{spline:to,getProgress:()=>reverse?1:0,exitDirection:reverse?2:1,maxFollowers:1,trafficSignal:0}]};activeJunctions.add(j);return j;};
  const x=spline(0,10),y=spline(10,13),z=spline(13,40),j1=junction(x,y),j2=junction(y,z);
  const t=new SplineTrainController();t.legs=[{spline:x,backwards:false},{spline:y,backwards:false,entryJunction:j1,junctionEntryIndex:0,junctionExitIndex:1},{spline:z,backwards:false,entryJunction:j2,junctionEntryIndex:0,junctionExitIndex:1}];
  t.cars=[new Node(),new Node(),new Node()];t.centerSpacing=3;t.startDistance=6;t.speed=4;t.enableTraffic=true;t.trafficStopGap=.1;t.trafficTailClearance=.5;
  j1.connections[1].trafficSignal=1;t.onEnable();assert.equal(t.currentDistance,6);t.lateUpdate(2);
  assert.equal(t.currentDistance,9.9);assert(t.trafficWaiting);assert.equal(gate.waiting(j1,1),1);assert.equal(gate.count(j1,1),0);
  t.lateUpdate(2);assert.equal(gate.waiting(j1,1),1);assert.equal(t.currentDistance,9.9);
  j1.connections[1].trafficSignal=0;const competitor={};assert(!gate.move(competitor,j1,1,1));
  t.lateUpdate(1);assert.equal(t.currentDistance,13.9);assert.equal(t.trafficReservations,2);assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),1);assert(!t.trafficWaiting);
  assert(!gate.move(competitor,j1,1,1));t.lateUpdate(.65);assert.equal(gate.count(j1,1),1); // tail exactly at clearance boundary
  t.lateUpdate(.1);assert.equal(gate.count(j1,1),0);assert.equal(gate.count(j2,1),1);assert(gate.move(competitor,j1,1,1));
  t.pause();assert.equal(gate.count(j2,1),1);assert.equal(t.seekRouteDistance(0),false);assert.equal(gate.count(j2,1),1);
  t.play();t.lateUpdate(1);assert.equal(gate.count(j2,1),0);assert.equal(t.trafficReservations,0);
  t.onDisable();gate.release(competitor);assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  t.onEnable();t.cars[1].fail=true;t.lateUpdate(2);assert.equal(t.currentDistance,6);assert.equal(gate.size,0);assert.equal(t.isPlaying,false);
  t.play();t.lateUpdate(2);assert.equal(gate.size,2);gate.releaseJunction(j1);t.lateUpdate(.1);assert.match(t.lastError,/invalidated/);assert.equal(t.isPlaying,false);assert.equal(gate.count(j2,1),1);
  t.onDestroy();assert.equal(gate.size,0);
  t.startDistance=15;t.onEnable();assert.match(t.lastError,/before the first junction/);assert.equal(gate.size,0);
  // Fixed length-derived traffic: stop front extent before a red gate,
  // retain both occupied exits until the nominal rear extent clears.
  const fa=spline(0,25),fb=spline(25,30),fc=spline(30,60),fj1=junction(fa,fb),fj2=junction(fb,fc);
  const lengthTraffic=new SplineTrainController();
  lengthTraffic.legs=[{spline:fa,backwards:false},{spline:fb,backwards:false,entryJunction:fj1,junctionEntryIndex:0,junctionExitIndex:1},{spline:fc,backwards:false,entryJunction:fj2,junctionEntryIndex:0,junctionExitIndex:1}];
  lengthTraffic.cars=[new Node(),new Node(),new Node()];lengthTraffic.useCarLengths=true;lengthTraffic.defaultCarLength=4;lengthTraffic.couplingGap=1;
  lengthTraffic.lengthOverrides=[Object.assign(new SplineTrainLengthOverride(),{car:lengthTraffic.cars[0],length:6}),Object.assign(new SplineTrainLengthOverride(),{car:lengthTraffic.cars[2],length:2})];
  lengthTraffic.enableTraffic=true;lengthTraffic.speed=1;lengthTraffic.trafficStopGap=.5;lengthTraffic.trafficTailClearance=.5;
  // A train too long to fit before the first gate rejects before writes.
  lengthTraffic.lengthOverrides[0].length=30;
  assert(!lengthTraffic.seekRouteDistance(11));assert.match(lengthTraffic.lastError,/stop margin|first traffic junction/);
  lengthTraffic.lengthOverrides[0].length=6;
  fj1.connections[1].trafficSignal=1;
  assert(lengthTraffic.seekRouteDistance(0),lengthTraffic.lastError);assert.equal(lengthTraffic.currentDistance,11);
  assert.deepEqual(lengthTraffic.cars.map(n=>n.worldPosition.x),[11,5,1]);
  assert(lengthTraffic.play());lengthTraffic.lateUpdate(100);
  assert.equal(lengthTraffic.currentDistance,21.5);assert(lengthTraffic.trafficWaiting);assert.equal(gate.count(fj1,1),0);
  assert.equal(lengthTraffic.cars[0].worldPosition.x+3,24.5);
  fj1.connections[1].trafficSignal=0;
  const queued={};assert(!gate.move(queued,fj1,1,1));
  lengthTraffic.lateUpdate(8.5);assert.equal(lengthTraffic.currentDistance,30);assert.equal(lengthTraffic.trafficReservations,2);
  assert.equal(gate.count(fj1,1),1);assert.equal(gate.count(fj2,1),1);
  lengthTraffic.lateUpdate(6.5);assert.equal(lengthTraffic.currentDistance,36.5);assert.equal(gate.count(fj1,1),1);
  lengthTraffic.lateUpdate(.5);assert.equal(gate.count(fj1,1),0);assert(gate.move(queued,fj1,1,1));gate.release(queued);
  const committedLengthPoses=lengthTraffic.cars.map(n=>n.worldPosition.clone());
  lengthTraffic.lengthOverrides[0].length=7;lengthTraffic.lateUpdate(1);
  assert(!lengthTraffic.isPlaying);assert.match(lengthTraffic.lastError,/consist changed/);
  assert.equal(gate.count(fj2,1),1);assert.deepEqual(lengthTraffic.cars.map(n=>n.worldPosition),committedLengthPoses);
  lengthTraffic.lengthOverrides[0].length=6;assert(lengthTraffic.play());lengthTraffic.lateUpdate(100);
  assert.equal(lengthTraffic.currentDistance,57);assert(!lengthTraffic.isPlaying);assert.equal(gate.size,0);
  lengthTraffic.onDisable();assert(lengthTraffic.seekRouteDistance(11));assert(lengthTraffic.play());
  lengthTraffic.cars[1].fail=true;lengthTraffic.lateUpdate(100);
  assert(!lengthTraffic.isPlaying);assert.equal(lengthTraffic.currentDistance,11);assert.equal(gate.size,0);
  lengthTraffic.onDisable();assert(!lengthTraffic.seekRouteDistance(23));assert.match(lengthTraffic.lastError,/before the first junction/);
  lengthTraffic.dynamicRouting=true;assert(!lengthTraffic.seekRouteDistance(11));lengthTraffic.onDisable();
  // Manual spacing traffic uses actual cumulative center gaps, not body lengths.
  const manual=new SplineTrainController();
  manual.legs=lengthTraffic.legs;manual.cars=[new Node(),new Node(),new Node()];
  manual.centerSpacing=4;manual.enableTraffic=true;manual.speed=1;manual.trafficStopGap=.5;manual.trafficTailClearance=.5;
  const mg=Object.assign(new SplineTrainSpacingOverride(),{car:manual.cars[2],spacing:7});
  manual.spacingOverrides=[mg];
  fj1.connections[1].trafficSignal=1;
  assert(!manual.seekRouteDistance(25));assert.match(manual.lastError,/before the first junction/);
  manual.spacingOverrides=[mg,mg];assert(!manual.seekRouteDistance(0));manual.spacingOverrides=[mg];
  assert(manual.seekRouteDistance(0),manual.lastError);assert.equal(manual.currentDistance,11);
  manual.cars.forEach((n,i)=>near(n.worldPosition,new Vec3([11,7,0][i])));
  assert(manual.play());manual.lateUpdate(100);
  assert.equal(manual.currentDistance,24.5);assert(manual.trafficWaiting);assert.equal(gate.count(fj1,1),0);
  fj1.connections[1].trafficSignal=0;
  const mq={};assert(!gate.move(mq,fj1,1,1));
  manual.lateUpdate(5.5);assert.equal(manual.currentDistance,30);assert.equal(manual.trafficReservations,2);
  manual.cars.forEach((n,i)=>near(n.worldPosition,new Vec3([30,26,19][i])));
  manual.lateUpdate(6.5);assert.equal(gate.count(fj1,1),1);
  manual.lateUpdate(.5);assert.equal(gate.count(fj1,1),0);assert(gate.move(mq,fj1,1,1));gate.release(mq);
  const savedManual=manual.cars.map(n=>n.worldPosition.clone());
  mg.spacing=8;manual.lateUpdate(1);assert(!manual.isPlaying);assert.match(manual.lastError,/consist changed/);
  assert.equal(gate.count(fj2,1),1);assert.deepEqual(manual.cars.map(n=>n.worldPosition),savedManual);
  mg.spacing=7;assert(manual.play());manual.lateUpdate(100);assert.equal(manual.currentDistance,60);assert(!manual.isPlaying);assert.equal(gate.size,0);
  manual.onDisable();assert(manual.seekRouteDistance(0));assert(manual.play());manual.cars[1].fail=true;
  manual.lateUpdate(100);assert(!manual.isPlaying);assert.equal(manual.currentDistance,11);assert.equal(gate.size,0);
  manual.onDisable();manual.dynamicRouting=true;assert(!manual.seekRouteDistance(0));manual.onDisable();
  // Authored center-only traffic: asymmetric interior extent dominates the
  // front margin; rear extent delays strict release; all rows follow Nodes.
  {
   const authored=new SplineTrainController();
   authored.legs=lengthTraffic.legs;authored.cars=[new Node(),new Node(),new Node()];
   authored.enableTraffic=true;authored.useAuthoredTrafficFootprint=true;authored.speed=1;
   authored.centerSpacing=4;authored.trafficStopGap=.5;authored.trafficTailClearance=.5;
   authored.spacingOverrides=[Object.assign(new SplineTrainSpacingOverride(),{car:authored.cars[2],spacing:7})];
   const rows=authored.cars.map((car,i)=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:[2,7,0][i],rear:[1,1,2][i]}));
   authored.trafficFootprints=rows.slice().reverse();
   fj1.connections[1].trafficSignal=1;
   assert(!authored.seekRouteDistance(22));assert.match(authored.lastError,/first junction/);
   authored.trafficFootprints=[rows[0],rows[1],rows[1]];
   assert(!authored.seekRouteDistance(0));assert.match(authored.lastError,/duplicate/);
   authored.trafficFootprints=rows.slice(0,2);assert(!authored.seekRouteDistance(0));assert.match(authored.lastError,/one row/);
   authored.trafficFootprints=rows.slice().reverse();
   authored.useCarLengths=true;assert(!authored.seekRouteDistance(0));authored.useCarLengths=false;
   authored.dynamicRouting=true;assert(!authored.seekRouteDistance(0));authored.dynamicRouting=false;
   assert(authored.seekRouteDistance(0),authored.lastError);assert.equal(authored.currentDistance,13);
   assert.deepEqual(authored.getCarLocations().map(p=>p.routeDistance),[13,9,2]);
   assert(authored.play());authored.lateUpdate(100);
   assert.equal(authored.currentDistance,21.5);assert(authored.trafficWaiting);assert.equal(gate.count(fj1,1),0);
   fj1.connections[1].trafficSignal=0;
   const queued={};assert(!gate.move(queued,fj1,1,1));
   authored.lateUpdate(8.5);assert.equal(authored.currentDistance,30);assert.equal(authored.trafficReservations,2);
   authored.lateUpdate(8.5);assert.equal(gate.count(fj1,1),1);
   authored.lateUpdate(.5);assert.equal(gate.count(fj1,1),0);assert(gate.move(queued,fj1,1,1));gate.release(queued);
   const before=authored.cars.map(n=>n.worldPosition.clone());
   // Even a row edit that leaves the aggregate unchanged is rejected.
   rows[0].front=1;authored.lateUpdate(1);assert(!authored.isPlaying);assert.match(authored.lastError,/consist changed/);
   assert.equal(gate.count(fj2,1),1);assert.deepEqual(authored.cars.map(n=>n.worldPosition),before);
   rows[0].front=2;assert(authored.play());
   authored.useAuthoredTrafficFootprint=false;authored.lateUpdate(1);assert(!authored.isPlaying);assert.equal(gate.count(fj2,1),1);
   authored.useAuthoredTrafficFootprint=true;assert(authored.play());authored.lateUpdate(100);
   assert.equal(authored.currentDistance,57);assert(!authored.isPlaying);assert.equal(gate.size,0);
   authored.onDisable();assert(authored.seekRouteDistance(0));assert(authored.play());
   authored.cars[1].fail=true;authored.lateUpdate(100);assert(!authored.isPlaying);assert.equal(authored.currentDistance,13);assert.equal(gate.size,0);
   authored.onDisable();
   // Open single leg with no junction, inclusive endpoint clamp.
   authored.legs=[{spline:fa,backwards:false}];assert(authored.seekRouteDistance(100),authored.lastError);assert.equal(authored.currentDistance,22);
   authored.onDisable();rows[1].front=30;assert(!authored.seekRouteDistance(0));assert.match(authored.lastError,/does not fit/);
   rows[1].front=7;authored.useAuthoredTrafficFootprint=false;assert(authored.seekRouteDistance(0));assert.equal(authored.currentDistance,11);authored.onDisable();
  }
  // Authored rigid traffic on open and reversed curved loop routes.
  {
   const ra=spline(0,80),rb=spline(80,120),rc=spline(120,160),rj1=junction(ra,rb),rj2=junction(rb,rc);
   const rigidTraffic=new SplineTrainController();
   rigidTraffic.legs=[{spline:ra,backwards:false},{spline:rb,backwards:false,entryJunction:rj1,junctionEntryIndex:0,junctionExitIndex:1},{spline:rc,backwards:false,entryJunction:rj2,junctionEntryIndex:0,junctionExitIndex:1}];
   rigidTraffic.cars=[new Node(),new Node(),new Node()];rigidTraffic.centerSpacing=10;
   rigidTraffic.enableTraffic=true;rigidTraffic.rigidWheelbase=true;rigidTraffic.centerOnBogieChord=true;
   rigidTraffic.orientationSpan=2;rigidTraffic.speed=1;rigidTraffic.trafficStopGap=.5;rigidTraffic.trafficTailClearance=.5;
   const middle=Object.assign(new SplineTrainOrientationOverride(),{car:rigidTraffic.cars[1],span:4});
   rigidTraffic.orientationOverrides=[middle];
   rigidTraffic.trafficFootprints=rigidTraffic.cars.map((car,i)=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:[1,3,0][i],rear:[2,1,1][i]}));
   assert(!rigidTraffic.seekRouteDistance(0));rigidTraffic.useAuthoredTrafficFootprint=true;
   rigidTraffic.rotationOffset=new Vec3(0,1,0);assert(!rigidTraffic.seekRouteDistance(0));rigidTraffic.rotationOffset=new Vec3();
   rigidTraffic.alignToRoute=false;assert(!rigidTraffic.seekRouteDistance(0));rigidTraffic.alignToRoute=true;
   middle.span=0;assert(!rigidTraffic.seekRouteDistance(0));middle.span=4;
   middle.span=30;assert(!rigidTraffic.seekRouteDistance(0));middle.span=4;
   assert(!rigidTraffic.seekRouteDistance(71));assert.match(rigidTraffic.lastError,/first junction/);
   const bound=rigidTraffic.cars.slice(0,2).map(car=>{
    const binding=new SplineTrainBogieBinding();binding.car=car;
    binding.front=new Node();binding.rear=new Node();binding.front.parent=binding.rear.parent=car;
    return binding;
   });
   rigidTraffic.bogieBindings=bound.slice();
   bound[0].front.parent=null;assert(!rigidTraffic.seekRouteDistance(0));assert.match(rigidTraffic.lastError,/direct children/);
   bound[0].front.parent=bound[0].car;
   rigidTraffic.bogieBindings=[bound[0],bound[0]];assert(!rigidTraffic.seekRouteDistance(0));
   rigidTraffic.bogieBindings=bound.slice();
   rj1.connections[1].trafficSignal=1;
   assert(rigidTraffic.seekRouteDistance(0),rigidTraffic.lastError);assert.equal(rigidTraffic.currentDistance,29);
   assert.deepEqual(rigidTraffic.getCarLocations().map(p=>p.routeDistance),[29,19,9]);
   assert(rigidTraffic.play());rigidTraffic.lateUpdate(100);assert.equal(rigidTraffic.currentDistance,70.5);assert(rigidTraffic.trafficWaiting);
   rj1.connections[1].trafficSignal=0;const waiter={};assert(!gate.move(waiter,rj1,1,1));
   rigidTraffic.lateUpdate(39);assert.equal(rigidTraffic.currentDistance,109.5);assert.equal(gate.count(rj1,1),1);
   rigidTraffic.lateUpdate(.25);assert.equal(gate.count(rj1,1),0);assert(gate.move(waiter,rj1,1,1));gate.release(waiter);
   rigidTraffic.lateUpdate(10.25);assert.equal(rigidTraffic.currentDistance,120);assert.equal(gate.count(rj2,1),1);
   const nodes=[...rigidTraffic.cars,...bound.flatMap(b=>[b.front,b.rear])];
   const poseSnapshot=()=>nodes.map(n=>({p:n.worldPosition.clone(),q:n.worldRotation.clone()}));
   const old=rigidTraffic.cars.map(n=>n.worldPosition.clone());
   const oldPoses=poseSnapshot();
   const rejectBogieEdit=()=>{
    assert(rigidTraffic.play());rigidTraffic.lateUpdate(1);
    assert(!rigidTraffic.isPlaying);assert.match(rigidTraffic.lastError,/consist changed/);
    assert.equal(rigidTraffic.currentDistance,120);assert.equal(gate.count(rj2,1),1);
    assert.deepEqual(poseSnapshot(),oldPoses);
   };
   const firstFront=bound[0].front;
   bound[0].front=bound[0].rear;bound[0].rear=firstFront;rejectBogieEdit();
   bound[0].rear=bound[0].front;bound[0].front=firstFront;
   bound[0].rotationOffset.y=10;rejectBogieEdit();bound[0].rotationOffset.y=0;
   rigidTraffic.bogieBindings=[bound[0]];rejectBogieEdit();rigidTraffic.bogieBindings=bound.slice().reverse();
   assert(rigidTraffic.play());
   // Valid span edit that leaves the aggregate unchanged must still stop.
   middle.span=3.9;rigidTraffic.lateUpdate(1);assert(!rigidTraffic.isPlaying);assert.match(rigidTraffic.lastError,/consist changed/);
   assert.equal(gate.count(rj2,1),1);assert.deepEqual(rigidTraffic.cars.map(n=>n.worldPosition),old);
   middle.span=4;assert(rigidTraffic.play());rigidTraffic.lateUpdate(100);assert.equal(rigidTraffic.currentDistance,151);
   assert(!rigidTraffic.isPlaying);assert.equal(gate.size,0);
   rigidTraffic.onDisable();assert(rigidTraffic.seekRouteDistance(0));assert(rigidTraffic.play());rigidTraffic.cars[1].fail=true;
   rigidTraffic.lateUpdate(100);assert(!rigidTraffic.isPlaying);assert.equal(rigidTraffic.currentDistance,29);assert.equal(gate.size,0);
   // Fail a pivot write after all body writes while acquiring a new gate.
   const initial=poseSnapshot();assert(rigidTraffic.play());bound[1].rear.fail=true;
   rigidTraffic.lateUpdate(60);assert(!rigidTraffic.isPlaying);assert.equal(rigidTraffic.currentDistance,29);
   assert.equal(gate.size,0);assert.deepEqual(poseSnapshot(),initial);
   // Fail after a previous slot is committed; only newly acquired slots roll back.
   assert(rigidTraffic.play());rigidTraffic.lateUpdate(51);assert.equal(rigidTraffic.currentDistance,80);assert.equal(gate.count(rj1,1),1);
   const admitted=poseSnapshot();bound[0].front.fail=true;
   rigidTraffic.lateUpdate(40);assert(!rigidTraffic.isPlaying);assert.equal(rigidTraffic.currentDistance,80);
   assert.equal(gate.count(rj1,1),1);assert.equal(gate.count(rj2,1),0);assert.deepEqual(poseSnapshot(),admitted);
   rigidTraffic.onDisable();assert.equal(gate.size,0);
   const ca=circleLeg(0,period/2),cb=circleLeg(period,period/2),cj=junction(ca,cb,true),cs=junction(cb,ca);
   cs.connections[0].getProgress=()=>0;
   const rtLoop=new SplineTrainController();
   rtLoop.legs=[{spline:ca,backwards:false,entryJunction:cs,junctionEntryIndex:0,junctionExitIndex:1},{spline:cb,backwards:true,entryJunction:cj,junctionEntryIndex:0,junctionExitIndex:1}];
   rtLoop.loopRoute=true;rtLoop.enableTraffic=true;rtLoop.useAuthoredTrafficFootprint=true;
   rtLoop.rigidWheelbase=true;rtLoop.centerOnBogieChord=true;rtLoop.cars=[new Node(),new Node()];rtLoop.centerSpacing=5;
   rtLoop.orientationSpan=2;rtLoop.orientationOverrides=[Object.assign(new SplineTrainOrientationOverride(),{car:rtLoop.cars[1],span:4})];
   rtLoop.trafficFootprints=rtLoop.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   const loopBinding=new SplineTrainBogieBinding();loopBinding.car=rtLoop.cars[1];
   loopBinding.front=new Node();loopBinding.rear=new Node();loopBinding.front.parent=loopBinding.rear.parent=loopBinding.car;
   rtLoop.bogieBindings=[loopBinding];
   rtLoop.trafficStopGap=.5;rtLoop.trafficTailClearance=.5;rtLoop.speed=1;
   assert(!rtLoop.seekRouteDistance(13));assert.match(rtLoop.lastError,/after the seam/);
   assert(rtLoop.seekRouteDistance(14),rtLoop.lastError);assert(rtLoop.play());
   cj.connections[1].trafficSignal=1;rtLoop.lateUpdate(100);assert(Math.abs(rtLoop.currentDistance-(period/2-5.5))<1e-8);
   cj.connections[1].trafficSignal=0;cs.connections[1].trafficSignal=1;rtLoop.lateUpdate(100);
   assert(Math.abs(rtLoop.currentDistance-(period-5.5))<1e-8);assert.equal(gate.count(cj,1),0);
   cs.connections[1].trafficSignal=0;rtLoop.lateUpdate(6.5);assert(Math.abs(rtLoop.currentDistance-1)<1e-8);
   assert.equal(rtLoop.trafficCompletedLaps,1);assert.equal(gate.count(cs,1),1);
   for(const [i,car] of rtLoop.cars.entries()){
    const d=rtLoop.currentDistance-i*5,half=radius*Math.asin((i?4:2)/(2*radius)),a=point(d-half),b=point(d+half);
    assert(Math.hypot(car.worldPosition.x-(a.x+b.x)/2,car.worldPosition.z-(a.z+b.z)/2)<1e-5);
   }
   const loopD=rtLoop.currentDistance-5,loopHalf=radius*Math.asin(4/(2*radius));
   const loopFront=point(loopD+loopHalf),loopRear=point(loopD-loopHalf);
   for(const [actual,expected] of [[loopBinding.front.worldPosition,loopFront],[loopBinding.rear.worldPosition,loopRear]])
    assert(Math.hypot(actual.x-expected.x,actual.y-expected.y,actual.z-expected.z)<1e-5);
   assert(Math.abs(Math.hypot(loopBinding.front.worldPosition.x-loopBinding.rear.worldPosition.x,loopBinding.front.worldPosition.z-loopBinding.rear.worldPosition.z)-4)<1e-5);
   rtLoop.lateUpdate(13.49);assert.equal(gate.count(cs,1),1);rtLoop.lateUpdate(.02);assert.equal(gate.count(cs,1),0);
   rtLoop.onDisable();assert.equal(gate.size,0);
  }
  // Static coupled traffic: variable logical centers, conservative gate
  // envelope, effective geometry snapshot, and transactional solver failure.
  {
   const sa=spline(0,100),sb=spline(100,160),sc=spline(160,240),sj1=junction(sa,sb),sj2=junction(sb,sc);
   const train=new SplineTrainController();
   train.legs=[{spline:sa,backwards:false},{spline:sb,backwards:false,entryJunction:sj1,junctionEntryIndex:0,junctionExitIndex:1},{spline:sc,backwards:false,entryJunction:sj2,junctionEntryIndex:0,junctionExitIndex:1}];
   train.cars=[new Node(),new Node(),new Node()];
   train.useCarLengths=true;train.defaultCarLength=4;train.couplingGap=1;
   const lengths=train.cars.map((car,i)=>Object.assign(new SplineTrainLengthOverride(),{car,length:[4,6,2][i]}));
   train.lengthOverrides=lengths;
   const anchors=train.cars.map((car,i)=>Object.assign(new SplineTrainCouplerOffset(),{car,front:[2,3,1][i],rear:[2,3,1][i]}));
   train.couplerOffsets=anchors;
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.constrainCouplers=true;train.orientationSpan=2;
   train.orientationOverrides=[Object.assign(new SplineTrainOrientationOverride(),{car:train.cars[1],span:4}),Object.assign(new SplineTrainOrientationOverride(),{car:train.cars[2],span:1})];
   train.trafficFootprints=train.cars.map((car,i)=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:[1,3,0][i],rear:[2,4,1][i]}));
   const binding=new SplineTrainBogieBinding();binding.car=train.cars[1];binding.front=new Node();binding.rear=new Node();binding.front.parent=binding.rear.parent=binding.car;
   train.bogieBindings=[binding];
   train.enableTraffic=true;train.speed=1;train.trafficStopGap=.5;train.trafficTailClearance=.5;
   assert(!train.seekRouteDistance(0));train.useAuthoredTrafficFootprint=true;
   train.dynamicCouplerSlack=true;train.couplerSlack=.2;train.autoBrakeAtEnd=true;assert(!train.seekRouteDistance(0));assert.match(train.lastError,/endpoint braking/);train.autoBrakeAtEnd=false;train.dynamicCouplerSlack=false;
   train.couplerSlack=.2;train.constrainCouplers=false;assert(!train.seekRouteDistance(0));train.constrainCouplers=true;
   assert(!train.seekRouteDistance(84));assert.match(train.lastError,/first junction/);
   sj1.connections[1].trafficSignal=1;
   assert(train.seekRouteDistance(0),train.lastError);assert.equal(train.currentDistance,32);
   assert.deepEqual(train.getCarLocations().map(x=>x.routeDistance),[32,26,21]);
   const checkGap=()=>{
    for(let i=1;i<train.cars.length;i++){
     const ahead=train.cars[i-1],behind=train.cars[i];
     const anchor=(car,d)=>{const p=car.worldPosition,v=car.worldRotation.axes.z;return {x:p.x+v.x*d,y:p.y+v.y*d,z:p.z+v.z*d};};
     const value=dist(anchor(ahead,-anchors[i-1].rear),anchor(behind,anchors[i].front));
     assert(value>=.8&&value<=1.2);
    }
    assert(Math.abs(dist(binding.front.worldPosition,binding.rear.worldPosition)-4)<4e-6);
   };
   checkGap();assert(train.play());train.lateUpdate(100);assert.equal(train.currentDistance,83.5);assert(train.trafficWaiting);checkGap();
   sj1.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,sj1,1,1));
   train.lateUpdate(49);assert.equal(train.currentDistance,132.5);assert.equal(gate.count(sj1,1),1);
   train.lateUpdate(.25);assert.equal(gate.count(sj1,1),0);assert(gate.move(queued,sj1,1,1));gate.release(queued);
   train.lateUpdate(27.25);assert.equal(train.currentDistance,160);assert.equal(gate.count(sj2,1),1);checkGap();
   const nodes=[...train.cars,binding.front,binding.rear];
   const snapshot=()=>({head:train.currentDistance,locations:train.getCarLocations(),poses:nodes.map(n=>[n.worldPosition.clone(),n.worldRotation.clone()])});
   const before=snapshot();
   const rejectEdit=()=>{assert(train.play());train.lateUpdate(1);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);assert.deepEqual(snapshot(),before);assert.equal(gate.count(sj2,1),1);};
   // The interior length edit leaves explicit anchor spacing unchanged.
   lengths[1].length=5;rejectEdit();lengths[1].length=6;
   // Counterbalancing anchor edits preserve both pair gaps and outer bounds.
   anchors[0].rear=2.1;anchors[1].front=2.9;rejectEdit();anchors[0].rear=2;anchors[1].front=3;
   train.couplerSlack=.1;rejectEdit();train.couplerSlack=.2;
   train.couplerOffsets=anchors.slice().reverse();train.lengthOverrides=lengths.slice().reverse();
   assert(train.play());train.lateUpdate(100);assert.equal(train.currentDistance,224);assert(!train.isPlaying);assert.equal(gate.size,0);checkGap();
   train.onDisable();assert(train.seekRouteDistance(0));assert(train.play());train.lateUpdate(68);
   assert.equal(train.currentDistance,100);assert.equal(gate.count(sj1,1),1);
   const admitted=snapshot();
   // A degenerate candidate geometry fails the solve after gate acquisition.
   const savedPoint=sc.point;sc.point=()=>new Vec3(160);
   train.lateUpdate(70);assert(!train.isPlaying);assert.match(train.lastError,/wheelbase|coupler/i);
   assert.deepEqual(snapshot(),admitted);assert.equal(gate.count(sj1,1),1);assert.equal(gate.count(sj2,1),0);sc.point=savedPoint;
   assert(train.play());binding.rear.fail=true;train.lateUpdate(60);assert(!train.isPlaying);
   assert.deepEqual(snapshot(),admitted);assert.equal(gate.count(sj1,1),1);assert.equal(gate.count(sj2,1),0);
   train.onDisable();assert.equal(gate.size,0);
   // Curved reversed loop, exact geometric coupling, no seam pair.
   const ca=circleLeg(0,period/2),cb=circleLeg(period,period/2),cj=junction(ca,cb,true),cs=junction(cb,ca);
   cs.connections[0].getProgress=()=>0;
   train.legs=[{spline:ca,backwards:false,entryJunction:cs,junctionEntryIndex:0,junctionExitIndex:1},{spline:cb,backwards:true,entryJunction:cj,junctionEntryIndex:0,junctionExitIndex:1}];
   train.loopRoute=true;train.lengthOverrides=[];train.couplerOffsets=[];train.orientationOverrides=[];train.couplerSlack=0;
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   assert(!train.seekRouteDistance(24));assert.match(train.lastError,/after the seam/);
   assert(train.seekRouteDistance(25),train.lastError);assert(train.play());
   cj.connections[1].trafficSignal=1;train.lateUpdate(100);assert(Math.abs(train.currentDistance-(period/2-5.5))<1e-8);
   cj.connections[1].trafficSignal=0;cs.connections[1].trafficSignal=1;train.lateUpdate(100);
   assert(Math.abs(train.currentDistance-(period-5.5))<1e-8);assert.equal(gate.count(cj,1),0);
   cs.connections[1].trafficSignal=0;train.lateUpdate(6.5);
   assert(Math.abs(train.currentDistance-1)<1e-8);assert.equal(train.trafficCompletedLaps,1);assert.equal(gate.count(cs,1),1);
   const positions=train.getCarLocations().map(x=>(train.currentDistance-x.routeDistance+period)%period);
   for(let i=1;i<positions.length;i++){
    const a=train.cars[i-1],b=train.cars[i],pa=a.worldPosition,pb=b.worldPosition,va=a.worldRotation.axes.z,vb=b.worldRotation.axes.z;
    const gap=dist({x:pa.x-2*va.x,y:pa.y-2*va.y,z:pa.z-2*va.z},{x:pb.x+2*vb.x,y:pb.y+2*vb.y,z:pb.z+2*vb.z});
    assert(Math.abs(gap-1)<1e-5);assert(positions[i]-positions[i-1]>=2.5&&positions[i]-positions[i-1]<=10);
   }
   train.lateUpdate(24.49);assert.equal(gate.count(cs,1),1);train.lateUpdate(.02);assert.equal(gate.count(cs,1),0);
   train.onDisable();assert.equal(gate.size,0);
  }
  // Dynamic slack traffic: free drive ramp, hard stop and frozen wait,
  // per-pair propagation, resume from zero and atomic rollback.
  {
   const a=spline(0,100),b=spline(100,160),c=spline(160,240),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false},{spline:b,backwards:false,entryJunction:j1,junctionEntryIndex:0,junctionExitIndex:1},{spline:c,backwards:false,entryJunction:j2,junctionEntryIndex:0,junctionExitIndex:1}];
   train.cars=[new Node(),new Node(),new Node()];train.useCarLengths=true;train.defaultCarLength=4;
   train.couplingGap=1;train.couplerSlack=.4;train.orientationSpan=2;train.rigidWheelbase=true;train.centerOnBogieChord=true;
   train.constrainCouplers=true;train.dynamicCouplerSlack=true;train.propagateCouplerSlack=true;
   train.enableTraffic=true;train.useAuthoredTrafficFootprint=true;
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=4;
   train.driveAcceleration=4;train.driveDeceleration=6;train.slackResponseTime=.3;
   j1.connections[1].trafficSignal=1;
   assert(train.seekRouteDistance(90),train.lastError);assert.equal(train.dynamicSpeed,0);
   const snapshot=()=>({head:train.currentDistance,speed:train.dynamicSpeed,bias:train.dynamicSlackBias,pairs:train.getCouplerSlackBiases(),poses:train.cars.map(n=>[n.worldPosition.clone(),n.worldRotation.clone()]),locations:train.getCarLocations()});
   assert(train.play());train.lateUpdate(.25);assert.equal(train.currentDistance,90.125);assert.equal(train.dynamicSpeed,1);
   const prior=snapshot();train.lateUpdate(1);assert.equal(train.currentDistance,90.5);assert.equal(train.dynamicSpeed,0);assert(train.trafficWaiting);
   const expected=reconcileTrainTrafficSlack({speed:prior.speed,bias:prior.bias},prior.pairs.slice(1),4,4,6,.3,1,.375,true);
   assert(Math.abs(train.dynamicSlackBias-expected.bias)<1e-8);
   const waiting=snapshot();train.lateUpdate(20);assert.deepEqual(snapshot(),waiting);assert.equal(gate.waiting(j1,1),1);
   j1.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,j1,1,1));
   train.lateUpdate(.5);assert.equal(train.currentDistance,91);assert.equal(train.dynamicSpeed,2);assert.equal(gate.count(j1,1),1);
   const admitted=snapshot();train.propagateCouplerSlack=false;train.lateUpdate(.5);
   assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);assert.equal(gate.count(j1,1),1);
   train.propagateCouplerSlack=true;assert.deepEqual(snapshot(),admitted);
   train.dynamicCouplerSlack=false;assert(train.play());train.lateUpdate(.5);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);
   train.dynamicCouplerSlack=true;assert.deepEqual(snapshot(),admitted);
   assert(train.play());train.cars[1].fail=true;train.lateUpdate(30);
   assert(!train.isPlaying);assert.deepEqual(snapshot(),admitted);assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),0);
   assert(train.play());train.lateUpdate(10);assert.equal(gate.count(j1,1),0);assert(gate.move(queued,j1,1,1));gate.release(queued);
   train.lateUpdate(100);assert.equal(train.currentDistance,231);assert.equal(train.dynamicSpeed,0);assert(!train.isPlaying);assert.equal(gate.size,0);
   train.onDisable();assert.equal(train.dynamicSpeed,0);assert.equal(train.dynamicSlackBias,0);
  }
  // Opt-in traffic braking: predictive deceleration, observational
  // capacity/FIFO lookahead, exact admission boundary, emergency and rollback.
  {
   const a=spline(0,100),b=spline(100,160),c=spline(160,240),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false},{spline:b,backwards:false,entryJunction:j1,junctionEntryIndex:0,junctionExitIndex:1},{spline:c,backwards:false,entryJunction:j2,junctionEntryIndex:0,junctionExitIndex:1}];
   train.cars=[new Node(),new Node(),new Node()];train.useCarLengths=true;train.defaultCarLength=4;
   train.couplingGap=1;train.couplerSlack=.4;train.orientationSpan=2;train.rigidWheelbase=true;train.centerOnBogieChord=true;
   train.constrainCouplers=true;train.dynamicCouplerSlack=true;train.propagateCouplerSlack=true;
   train.enableTraffic=true;train.useAuthoredTrafficFootprint=true;train.autoBrakeForTraffic=true;
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=4;
   train.driveAcceleration=4;train.driveDeceleration=4;train.slackResponseTime=.3;
   const close=(a,b)=>assert(Math.abs(a-b)<1e-8, String(a)+' != '+b);
   const snapshot=()=>({head:train.currentDistance,speed:train.dynamicSpeed,bias:train.dynamicSlackBias,pairs:train.getCouplerSlackBiases(),poses:train.cars.map(n=>[n.worldPosition.clone(),n.worldRotation.clone()]),locations:train.getCarLocations()});
   train.dynamicCouplerSlack=false;assert(!train.seekRouteDistance(85.5));assert.match(train.lastError,/Auto Brake For Traffic/);train.dynamicCouplerSlack=true;
   j1.connections[1].trafficSignal=1;
   assert(train.seekRouteDistance(85.5),train.lastError);assert(train.play());
   for(const [dt,head,speed] of [[.5,86,2],[.5,87.5,4],[.25,88.5,4],[.5,90,2]]){
    train.lateUpdate(dt);assert(train.isPlaying,train.lastError);close(train.currentDistance,head);close(train.dynamicSpeed,speed);
    assert.equal(gate.waiting(j1,1),0);assert.equal(gate.count(j1,1),0);
   }
   train.lateUpdate(.5);close(train.currentDistance,90.5);assert.equal(train.dynamicSpeed,0);assert(train.trafficWaiting);assert(train.dynamicSlackBias<0);
   const waiting=snapshot();train.lateUpdate(20);assert.deepEqual(snapshot(),waiting);
   j1.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,j1,1,1));
   train.lateUpdate(.5);close(train.currentDistance,91);close(train.dynamicSpeed,2);assert.equal(gate.count(j1,1),1);
   const admitted=snapshot();train.autoBrakeForTraffic=false;train.lateUpdate(.5);
   assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);assert.equal(gate.count(j1,1),1);
   train.autoBrakeForTraffic=true;assert.deepEqual(snapshot(),admitted);assert(train.play());
   train.cars[1].fail=true;train.lateUpdate(30);assert(!train.isPlaying);assert.deepEqual(snapshot(),admitted);
   assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),0);
   assert(train.play());train.lateUpdate(10);assert.equal(gate.count(j1,1),0);assert(gate.move(queued,j1,1,1));gate.release(queued);
   train.lateUpdate(100);close(train.currentDistance,231);assert.equal(train.dynamicSpeed,0);assert(!train.isPlaying);assert.equal(gate.size,0);
   train.onDisable();
   // Capacity forecast prevents late hard stop without joining a queue early.
   const occupant={};assert(gate.move(occupant,j1,1,1));
   assert(train.seekRouteDistance(85.5));assert(train.play());train.lateUpdate(1.75);
   close(train.currentDistance,90);close(train.dynamicSpeed,2);assert.equal(gate.waiting(j1,1),0);
   train.lateUpdate(.5);close(train.currentDistance,90.5);assert(train.trafficWaiting);assert.equal(train.dynamicSpeed,0);
   gate.release(occupant);train.lateUpdate(.5);close(train.currentDistance,91);assert.equal(gate.count(j1,1),1);
   train.onDisable();assert.equal(gate.size,0);
   // Red switches too late for a smooth stop: emergency clamp at contact.
   assert(train.seekRouteDistance(88));assert(train.play());train.lateUpdate(1);
   close(train.currentDistance,90);close(train.dynamicSpeed,4);
   j1.connections[1].trafficSignal=1;train.lateUpdate(1);
   close(train.currentDistance,90.5);assert.equal(train.dynamicSpeed,0);assert(train.trafficWaiting);
   train.onDisable();j1.connections[1].trafficSignal=0;assert.equal(gate.waitingCount,0);
   // Open endpoint braking without any junction.
   train.legs=[{spline:a,backwards:false}];assert(train.seekRouteDistance(86),train.lastError);assert(train.play());
   train.lateUpdate(1.75);close(train.currentDistance,90.5);close(train.dynamicSpeed,2);
   train.lateUpdate(.5);close(train.currentDistance,91);assert(!train.isPlaying);assert.equal(train.dynamicSpeed,0);
   train.onDisable();
  }
  // Periodic coupled traffic stress: two independent train controllers
  // share exit capacity and FIFO. No inter-train body/headway collision
  // claim: only the junction reservation contract is tested here.
  {
   const ca=circleLeg(0,period/2),cb=circleLeg(period,period/2),cj=junction(ca,cb,true),cs=junction(cb,ca);
   cs.connections[0].getProgress=()=>0;
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   const joinStop=period/2-5.5,seamStop=period-5.5;
   const make=head=>{
    const train=new SplineTrainController();
    train.legs=[{spline:ca,backwards:false,entryJunction:cs,junctionEntryIndex:0,junctionExitIndex:1},{spline:cb,backwards:true,entryJunction:cj,junctionEntryIndex:0,junctionExitIndex:1}];
    train.loopRoute=true;train.cars=[new Node(),new Node()];train.useCarLengths=true;train.defaultCarLength=4;
    train.couplingGap=1;train.couplerSlack=.4;train.orientationSpan=2;train.rigidWheelbase=true;train.centerOnBogieChord=true;
    train.constrainCouplers=true;train.dynamicCouplerSlack=true;train.propagateCouplerSlack=true;
    train.enableTraffic=true;train.useAuthoredTrafficFootprint=true;train.autoBrakeForTraffic=true;
    train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
    train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=4;
    train.driveAcceleration=4;train.driveDeceleration=4;train.slackResponseTime=.3;
    assert(train.seekRouteDistance(head),train.lastError);assert(train.play());return train;
   };
   const tick=(train,dt)=>{
    const before=train.currentDistance,laps=train.trafficCompletedLaps;
    train.lateUpdate(dt);assert(train.isPlaying,train.lastError);
    const delta=train.currentDistance-before+(train.trafficCompletedLaps-laps)*period;
    assert(delta>=-1e-7&&delta<=period-5.5+1e-7);
    assert(train.trafficCompletedLaps-laps<=1);
    assert(train.currentDistance>=0&&train.currentDistance<period);
    assert(train.dynamicSpeed>=0&&train.dynamicSpeed<=4+1e-8);
    assert(train.getCouplerSlackBiases().every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
    for(const j of [cj,cs])assert(gate.count(j,1)<=1);
    const a=train.cars[0],b=train.cars[1],pa=a.worldPosition,pb=b.worldPosition,va=a.worldRotation.axes.z,vb=b.worldRotation.axes.z;
    const gap=dist({x:pa.x-2*va.x,y:pa.y-2*va.y,z:pa.z-2*va.z},{x:pb.x+2*vb.x,y:pb.y+2*vb.y,z:pb.z+2*vb.z});
    assert(gap>=.6-1e-6&&gap<=1.4+1e-6);
   };
   cj.connections[1].trafficSignal=1;cs.connections[1].trafficSignal=1;
   const first=make(15),second=make(20);
   tick(first,100);tick(second,100);close(first.currentDistance,joinStop);close(second.currentDistance,joinStop);
   assert(first.trafficWaiting&&second.trafficWaiting);assert.equal(gate.waiting(cj,1),2);assert.equal(gate.size,0);
   cj.connections[1].trafficSignal=0;
   tick(second,.5);assert(second.trafficWaiting);close(second.currentDistance,joinStop);
   tick(first,.5);assert.equal(gate.count(cj,1),1);assert(!first.trafficWaiting);close(first.dynamicSpeed,2);
   tick(second,100);assert(second.trafficWaiting);close(second.dynamicSpeed,0);
   tick(first,100);close(first.currentDistance,seamStop);assert(first.trafficWaiting);assert.equal(gate.count(cj,1),0);
   tick(second,100);close(second.currentDistance,seamStop);assert(second.trafficWaiting);assert.equal(gate.waiting(cs,1),2);
   cs.connections[1].trafficSignal=0;
   tick(second,.5);close(second.currentDistance,seamStop);
   tick(first,.5);assert.equal(gate.count(cs,1),1);assert(!first.trafficWaiting);
   tick(first,100);assert.equal(first.trafficCompletedLaps,1);assert.equal(gate.count(cs,1),0);
   tick(second,.5);assert.equal(gate.count(cs,1),1);assert(!second.trafficWaiting);
   // Mixed dt, reversed update order and unlimited loop repetition.
   for(let i=0;i<24;i++){
    const dt=[.016,.125,.5,1,10,100][i%6];
    if(i%2){tick(first,dt);tick(second,dt);}else{tick(second,dt);tick(first,dt);}
   }
   assert(first.trafficCompletedLaps>=2);assert(second.trafficCompletedLaps>=1);
   first.onDisable();second.onDisable();assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
   cj.connections[1].trafficSignal=0;cs.connections[1].trafficSignal=0;
   // A single train with green gates must make progress despite huge ticks.
   const solo=make(15);
   for(let i=0;i<12;i++)tick(solo,10000);
   assert(solo.trafficCompletedLaps>=4);
   solo.onDestroy();assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  }
  // Manual dynamic branch history. A branch may be changed while waiting,
  // but never after admission; wagons sample the committed prefix.
  const main=spline(0,10),left=spline(10,25),right=spline(35,10),end=spline(35,60);
  const fork=junction(main,left);fork.connections.push({spline:right,getProgress:()=>1,exitDirection:2,maxFollowers:1,trafficSignal:0});
  const nextFork=junction(right,end);nextFork.connections[0].getProgress=()=>0;
  const d=new SplineTrainController();d.legs=[{spline:main,backwards:false}];d.cars=[new Node(),new Node(),new Node()];d.centerSpacing=3;d.startDistance=6;d.speed=1;d.enableTraffic=true;d.dynamicRouting=true;d.trafficStopGap=.1;d.trafficTailClearance=.5;
  d.onEnable();d.lateUpdate(10);assert.equal(d.currentDistance,9.9);assert(d.awaitingRouteChoice);assert.equal(d.getRouteHistory().length,1);
  fork.connections[1].trafficSignal=1;assert(d.requestJunctionExit(fork,0,1));d.lateUpdate(.01);
  assert.equal(d.currentDistance,9.9);assert(d.trafficWaiting);assert.equal(gate.waiting(fork,1),1);
  assert(d.requestJunctionExit(fork,0,2));assert.equal(gate.waiting(fork,1),0);d.lateUpdate(.01);
  assert.equal(d.getRouteHistory().length,2);assert.equal(d.getRouteHistory()[1].spline,right);assert.equal(gate.count(fork,2),1);assert(d.currentDistance<10);
  assert(!d.requestJunctionExit(fork,0,1)); // already committed branch
  fork.connections[2].exitDirection=1; // later switch change must not redirect wagons
  d.lateUpdate(3);assert(d.currentDistance>12);assert(d.getCarLocations()[1].legIndex===0);assert(d.getRouteHistory()[1].backwards);
  assert(d.requestJunctionExit(nextFork,0,1));d.lateUpdate(100);
  assert.equal(d.getRouteHistory().length,1);assert.equal(d.getRouteHistory()[0].spline,end);assert.equal(d.historyStartDistance,35);assert.equal(d.historyDiscardedLegs,2);assert.equal(d.currentDistance,59.9);assert(d.awaitingRouteChoice);assert.equal(gate.size,0);
  assert(d.finishDynamicRoute());d.lateUpdate(1);assert.equal(d.currentDistance,60);assert(!d.isPlaying);assert(!d.requestJunctionExit(fork,0,1));
  d.onDestroy();assert.equal(gate.size,0);
  // Failed transform while admitting must roll back the proposed history and slot.
  fork.connections[2].exitDirection=2;const rollback=new SplineTrainController();rollback.legs=[{spline:main,backwards:false}];rollback.cars=[new Node(),new Node()];rollback.centerSpacing=3;rollback.startDistance=6;rollback.enableTraffic=true;rollback.dynamicRouting=true;rollback.speed=4;
  rollback.onEnable();assert(rollback.requestJunctionExit(fork,0,2));rollback.cars[1].fail=true;rollback.lateUpdate(2);
  assert.equal(rollback.currentDistance,6);assert.equal(rollback.getRouteHistory().length,1);assert.equal(gate.size,0);assert(!rollback.isPlaying);
  rollback.play();rollback.lateUpdate(1.25);assert.equal(rollback.getRouteHistory().length,2);assert.equal(gate.count(fork,2),1);rollback.onDisable();assert.equal(gate.size,0);
  // Dynamic repeat: compact cleared legs, retain absolute coordinates,
  // reuse an earlier spline only after its tail clearance has passed.
  const da=spline(0,10),db=spline(10,0),dj1=junction(da,db),dj2=junction(db,da);
  const dyn=new SplineTrainController();dyn.legs=[{spline:da,backwards:false}];dyn.cars=[new Node(),new Node(),new Node()];dyn.centerSpacing=2;dyn.startDistance=4;dyn.speed=1;dyn.enableTraffic=true;dyn.dynamicRouting=true;dyn.maxJoinAngle=180;dyn.trafficStopGap=.1;dyn.trafficTailClearance=.5;
  dyn.onEnable();assert(dyn.requestJunctionExit(dj1,0,1));dyn.lateUpdate(10.5);
  assert.equal(dyn.currentDistance,14.5);assert.equal(dyn.historyDiscardedLegs,0);assert.equal(gate.count(dj1,1),1);
  assert(!dyn.requestJunctionExit(dj2,0,1));assert.match(dyn.lastError,/retained history/);
  dyn.lateUpdate(.1);assert.equal(dyn.historyDiscardedLegs,1);assert.equal(dyn.historyStartDistance,10);assert.equal(gate.count(dj1,1),0);
  assert.equal(dyn.getRouteHistory()[0].entryJunction,null);assert.equal(dyn.getRouteHistory()[0].start,10);assert.equal(dyn.getRouteHistory()[0].spline,db);
  assert(Math.abs(dyn.getCarLocations()[2].routeDistance-10.6)<1e-8);
  assert(dyn.getCarLocations().every(p=>p.legIndex===0));
  assert(dyn.requestJunctionExit(dj2,0,1));dyn.lateUpdate(100);
  assert.equal(dyn.historyDiscardedLegs,2);assert.equal(dyn.getRouteHistory()[0].spline,da);
  for(let i=0;i<200;i++){
   const last=dyn.currentDistance,origin=dyn.historyStartDistance;
   const j=dyn.getRouteHistory()[0].spline===da?dj1:dj2;
   assert(dyn.requestJunctionExit(j,0,1),dyn.lastError);dyn.lateUpdate(100);
   assert.equal(dyn.lastError,'');assert(dyn.currentDistance>last);assert(dyn.historyStartDistance>origin);
   assert.equal(dyn.getRouteHistory().length,1);assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  }
  assert.equal(dyn.historyDiscardedLegs,202);assert.equal(dyn.historyStartDistance,2020);
  dyn.onDisable();assert.equal(dyn.historyStartDistance,0);assert.equal(dyn.getRouteHistory().length,0);
  // Rebase while a later reservation remains held and a subsequent exit
  // is queued. Preserve exact FIFO ownership, do not release/reacquire.
  const ca=spline(0,10),cb=spline(10,13),ccs=spline(13,18),cd=spline(18,40),cj1=junction(ca,cb),cj2=junction(cb,ccs),cj3=junction(ccs,cd);
  const compact=new SplineTrainController();compact.legs=[{spline:ca,backwards:false}];compact.cars=[new Node(),new Node(),new Node()];compact.centerSpacing=3;compact.startDistance=6;compact.speed=1;compact.enableTraffic=true;compact.dynamicRouting=true;compact.trafficStopGap=.1;compact.trafficTailClearance=.5;
  compact.onEnable();assert(compact.requestJunctionExit(cj1,0,1));compact.lateUpdate(100);assert.equal(compact.currentDistance,12.9);
  assert(compact.requestJunctionExit(cj2,0,1));compact.lateUpdate(3);assert.equal(compact.trafficReservations,2);
  cj3.connections[1].trafficSignal=1;assert(compact.requestJunctionExit(cj3,0,1));compact.lateUpdate(100);
  assert.equal(compact.historyStartDistance,10);assert.equal(compact.getRouteHistory().length,2);assert.equal(gate.count(cj1,1),0);assert.equal(gate.count(cj2,1),1);assert.equal(gate.waiting(cj3,1),1);assert(compact.trafficWaiting);
  const queuedOther={};cj3.connections[1].trafficSignal=0;assert(!gate.move(queuedOther,cj3,1,1));
  compact.lateUpdate(.2);assert.equal(gate.count(cj3,1),1);assert.equal(gate.waiting(cj3,1),1);assert.equal(compact.getRouteHistory().length,3);
  compact.lateUpdate(100);assert.equal(compact.getRouteHistory().length,1);assert.equal(gate.size,0);assert(gate.move(queuedOther,cj3,1,1));gate.release(queuedOther);compact.onDestroy();
  // Nominal lengths and manual spacing both survive dynamic appends,
  // red/capacity waits, strict tail release and absolute history rebase.
  for(const lengthMode of [true,false]){
   const a=spline(0,30),b=spline(30,36),c=spline(36,61),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node(),new Node()];
   train.centerSpacing=4;train.useCarLengths=lengthMode;train.defaultCarLength=4;train.couplingGap=1;
   const lengths=train.cars.map((car,i)=>Object.assign(new SplineTrainLengthOverride(),{car,length:[6,4,2][i]}));
   const gap=Object.assign(new SplineTrainSpacingOverride(),{car:train.cars[2],spacing:7});
   if(lengthMode)train.lengthOverrides=lengths;else train.spacingOverrides=[gap];
   train.enableTraffic=true;train.dynamicRouting=true;train.speed=1;train.trafficStopGap=.5;train.trafficTailClearance=.5;
   const front=lengthMode?3:0,stop=30-.5-front,second=36-.5-front;
   const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b);
   assert(!train.seekRouteDistance(stop+.1));assert.match(train.lastError,/stop margin/);
   assert(train.seekRouteDistance(0),train.lastError);assert.equal(train.currentDistance,11);assert(train.play());
   train.lateUpdate(100);close(train.currentDistance,stop);assert(train.awaitingRouteChoice);
   j1.connections[1].trafficSignal=1;assert(train.requestJunctionExit(j1,0,1),train.lastError);
   train.lateUpdate(100);close(train.currentDistance,stop);assert(train.trafficWaiting);assert.equal(train.getRouteHistory().length,1);
   j1.connections[1].trafficSignal=0;const waiter={};assert(!gate.move(waiter,j1,1,1));
   train.lateUpdate(100);close(train.currentDistance,second);assert(train.awaitingRouteChoice);assert.equal(gate.count(j1,1),1);
   assert(train.requestJunctionExit(j2,0,1));train.lateUpdate(41.5-second);
   close(train.currentDistance,41.5);assert.equal(train.historyDiscardedLegs,0);assert.equal(train.trafficReservations,2);
   const before=train.getCarLocations(),poses=train.cars.map(n=>n.worldPosition.clone());
   if(lengthMode)lengths[1].length=5;else gap.spacing=6;
   train.lateUpdate(.25);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);
   assert.deepEqual(train.getCarLocations(),before);assert.deepEqual(train.cars.map(n=>n.worldPosition),poses);assert.equal(train.trafficReservations,2);
   if(lengthMode)lengths[1].length=4;else gap.spacing=7;
   assert(train.play());train.lateUpdate(.25);close(train.currentDistance,41.75);
   assert.equal(train.historyStartDistance,30);assert.equal(train.historyDiscardedLegs,1);assert.equal(gate.count(j1,1),0);assert.equal(gate.count(j2,1),1);
   assert(gate.move(waiter,j1,1,1));gate.release(waiter);
   const expected=lengthMode?[41.75,35.75,31.75]:[41.75,37.75,30.75];
   train.getCarLocations().forEach((p,i)=>close(p.routeDistance,expected[i]));
   train.lateUpdate(5.75);close(train.currentDistance,47.5);assert.equal(gate.count(j2,1),1);
   train.lateUpdate(.25);assert.equal(train.historyStartDistance,36);assert.equal(train.historyDiscardedLegs,2);assert.equal(gate.size,0);
   train.lateUpdate(100);close(train.currentDistance,61-.5-front);assert(train.awaitingRouteChoice);
   assert(train.finishDynamicRoute());train.lateUpdate(1);close(train.currentDistance,61-front);assert(!train.isPlaying);
   train.onDisable();assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  }
  // Dynamic authored center-only footprint, including an interior front
  // extent and a trailing rear extension. Rebase can retain a short first
  // leg: do not re-apply fresh first-gate admission to committed history.
  {
   const a=spline(0,30),b=spline(30,36),c=spline(36,70),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node(),new Node()];
   train.centerSpacing=4;train.spacingOverrides=[Object.assign(new SplineTrainSpacingOverride(),{car:train.cars[2],spacing:7})];
   train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
   train.speed=1;train.trafficStopGap=.5;train.trafficTailClearance=.5;
   const rows=train.cars.map((car,i)=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:[1,7,0][i],rear:[1,1,3][i]}));
   train.trafficFootprints=rows.slice().reverse();
   const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b);
   train.useCarLengths=true;assert(!train.seekRouteDistance(0));train.useCarLengths=false;
   train.trafficFootprints=[rows[0],rows[1],rows[1]];assert(!train.seekRouteDistance(0));train.trafficFootprints=rows.slice();
   assert(!train.seekRouteDistance(27));assert.match(train.lastError,/stop margin/);
   assert(train.seekRouteDistance(0),train.lastError);close(train.currentDistance,14);assert(train.play());
   train.lateUpdate(100);close(train.currentDistance,26.5);assert(train.awaitingRouteChoice);
   j1.connections[1].trafficSignal=1;assert(train.requestJunctionExit(j1,0,1),train.lastError);
   train.lateUpdate(100);close(train.currentDistance,26.5);assert(train.trafficWaiting);assert.equal(train.getRouteHistory().length,1);
   j1.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,j1,1,1));
   train.lateUpdate(100);close(train.currentDistance,32.5);assert(train.awaitingRouteChoice);assert.equal(gate.count(j1,1),1);
   assert(train.requestJunctionExit(j2,0,1));train.lateUpdate(12);close(train.currentDistance,44.5);
   assert.equal(train.trafficReservations,2);assert.equal(train.historyDiscardedLegs,0);
   const before=train.getCarLocations(),poses=train.cars.map(n=>n.worldPosition.clone());
   rows[0].front=0;train.lateUpdate(.25);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);
   assert.deepEqual(train.getCarLocations(),before);assert.deepEqual(train.cars.map(n=>n.worldPosition),poses);assert.equal(train.trafficReservations,2);
   rows[0].front=1;train.trafficFootprints=rows.slice().reverse();assert(train.play());
   train.lateUpdate(.25);close(train.currentDistance,44.75);assert.equal(train.historyStartDistance,30);assert.equal(gate.count(j1,1),0);
   assert(gate.move(queued,j1,1,1));gate.release(queued);
   // Retained history starts with a six-unit leg, shorter than the footprint.
   train.lateUpdate(5.75);close(train.currentDistance,50.5);assert.equal(gate.count(j2,1),1);
   train.lateUpdate(.25);close(train.currentDistance,50.75);assert.equal(train.historyStartDistance,36);assert.equal(gate.size,0);
   train.getCarLocations().forEach((p,i)=>close(p.routeDistance,[50.75,46.75,39.75][i]));
   train.lateUpdate(100);close(train.currentDistance,66.5);assert(train.awaitingRouteChoice);
   assert(train.finishDynamicRoute());train.lateUpdate(100);close(train.currentDistance,67);assert(!train.isPlaying);
   train.onDisable();assert.equal(gate.waitingCount,0);
   // Failed branch pose transaction must not commit the extension or slot.
   assert(train.seekRouteDistance(0));assert(train.play());assert(train.requestJunctionExit(j1,0,1));
   train.cars[1].fail=true;train.lateUpdate(100);assert(!train.isPlaying);close(train.currentDistance,14);
   assert.equal(train.getRouteHistory().length,1);assert.equal(gate.size,0);train.onDisable();
  }
  // Rigid dynamic traffic across a reversed curved leg and history rebase.
  // The two car centers keep nominal spacing; the solved chord positions
  // must remain unchanged by the discarded prefix.
  {
   const ca=circleLeg(0,period/2),cb=circleLeg(period,period/2),cj=junction(ca,cb,true),cs=junction(cb,ca);
   cs.connections[0].getProgress=()=>0;
   const train=new SplineTrainController();
   train.legs=[{spline:ca,backwards:false}];train.cars=[new Node(),new Node()];train.centerSpacing=5;
   train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.orientationSpan=2;
   const span=Object.assign(new SplineTrainOrientationOverride(),{car:train.cars[1],span:3});
   train.orientationOverrides=[span];
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=1;
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   const checkPose=()=>{
    const head=train.currentDistance;
    train.getCarLocations().forEach((p,i)=>close(p.routeDistance,head-i*5));
    train.cars.forEach((car,i)=>{
     const d=head-i*5,half=radius*Math.asin((i?3:2)/(2*radius)),a=point(d-half),b=point(d+half);
     assert(Math.hypot(car.worldPosition.x-(a.x+b.x)/2,car.worldPosition.z-(a.z+b.z)/2)<1e-5);
     const binding=train.bogieBindings.find(row=>row.car===car);
     if(binding){
      for(const [pivot,arc] of [[binding.rear,d-half],[binding.front,d+half]]){
       assert(dist(pivot.worldPosition,point(arc))<1e-5);
       // Headless Quat mock preserves frame axes, not Euler correction.
       assert(dist(pivot.worldRotation.axes.z,tangentAt(arc))<1e-5);
      }
      assert(Math.abs(dist(binding.front.worldPosition,binding.rear.worldPosition)-(i?3:2))<1e-5);
     }
    });
   };
   const nodes=[...train.cars];
   const snapshot=()=>({distance:train.currentDistance,locations:train.getCarLocations(),history:train.getRouteHistory(),poses:nodes.map(n=>[n.worldPosition.clone(),n.worldRotation.clone()])});
   train.useAuthoredTrafficFootprint=false;assert(!train.seekRouteDistance(0));train.useAuthoredTrafficFootprint=true;
   train.rotationOffset.y=1;assert(!train.seekRouteDistance(0));train.rotationOffset.y=0;
   span.span=0;assert(!train.seekRouteDistance(0));span.span=3;
   const bound=train.cars.map(car=>{
    const binding=new SplineTrainBogieBinding();binding.car=car;binding.front=new Node();binding.rear=new Node();
    binding.front.parent=binding.rear.parent=car;return binding;
   });
   train.bogieBindings=bound.slice();
   nodes.push(...bound.flatMap(b=>[b.front,b.rear]));
   bound[0].front.parent=null;assert(!train.seekRouteDistance(0));assert.match(train.lastError,/direct children/);bound[0].front.parent=bound[0].car;
   train.bogieBindings=[bound[0],bound[0]];assert(!train.seekRouteDistance(0));train.bogieBindings=bound.slice();
   train.rigidWheelbase=false;train.centerOnBogieChord=false;train.orientationSpan=0;span.span=0;
   assert(!train.seekRouteDistance(0));assert.match(train.lastError,/orientation overrides|bogie bindings/);
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.orientationSpan=2;span.span=3;
   assert(train.seekRouteDistance(0),train.lastError);close(train.currentDistance,18);checkPose();
   assert(train.play());train.lateUpdate(100);close(train.currentDistance,period/2-9.5);assert(train.awaitingRouteChoice);checkPose();
   // A branch source must not be driven by the very train that samples it.
   const atChoice=snapshot();
   cj.node.parent=bound[0].front;assert(!train.requestJunctionExit(cj,0,1));assert.match(train.lastError,/junction source/);
   cj.node.parent=null;cb.node.parent=bound[1].rear;assert(!train.requestJunctionExit(cj,0,1));assert.match(train.lastError,/route\/controller sources|route source/);
   cb.node.parent=null;assert.deepEqual(snapshot(),atChoice);
   cj.connections[1].trafficSignal=1;assert(train.requestJunctionExit(cj,0,1),train.lastError);train.lateUpdate(100);
   assert(train.trafficWaiting);assert.equal(train.getRouteHistory().length,1);checkPose();
   cj.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,cj,1,1));
   const before=snapshot();bound[1].rear.fail=true;train.lateUpdate(1);
   assert(!train.isPlaying);assert.deepEqual(snapshot(),before);assert.equal(gate.count(cj,1),0);
   // The failed tick relinquishes its attempted admission; a queued peer
   // can proceed before retrying the same pending branch.
   assert(gate.move(queued,cj,1,1));gate.release(queued);
   assert(train.play());train.lateUpdate(27.99);close(train.currentDistance,period/2+18.49);
   assert.equal(train.getRouteHistory().length,2);assert.equal(train.historyDiscardedLegs,0);assert.equal(gate.count(cj,1),1);checkPose();
   const held=snapshot();
   const reject=()=>{
    assert(train.play());train.lateUpdate(.25);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);
    assert.deepEqual(snapshot(),held);assert.equal(gate.count(cj,1),1);
   };
   span.span=2.9;reject();span.span=3;
   const front=bound[0].front,rear=bound[0].rear;
   bound[0].front=rear;bound[0].rear=front;reject();bound[0].front=front;bound[0].rear=rear;
   bound[1].rotationOffset.y=10;reject();bound[1].rotationOffset.y=0;
   train.bogieBindings=[bound[0]];reject();train.bogieBindings=bound.slice().reverse();
   assert(train.play());bound[0].front.fail=true;train.lateUpdate(.26);
   assert(!train.isPlaying);assert.deepEqual(snapshot(),held);assert.equal(gate.count(cj,1),1);
   assert.equal(train.historyDiscardedLegs,0);
   assert(train.play());train.lateUpdate(.26);close(train.currentDistance,period/2+18.75);
   close(train.historyStartDistance,period/2);assert.equal(train.historyDiscardedLegs,1);assert.equal(gate.count(cj,1),0);checkPose();
   train.lateUpdate(100);close(train.currentDistance,period-9.5);assert(train.awaitingRouteChoice);checkPose();
   assert(train.requestJunctionExit(cs,0,1),train.lastError);train.lateUpdate(100);
   close(train.currentDistance,period+period/2-9.5);close(train.historyStartDistance,period);assert.equal(train.historyDiscardedLegs,2);checkPose();
   assert(train.finishDynamicRoute());train.lateUpdate(100);close(train.currentDistance,period+period/2-9);assert(!train.isPlaying);checkPose();
   train.onDisable();assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  }
  // Dynamic bogie rollback with one existing reservation and a pending
  // second branch. Also revalidate candidate junction hierarchy at admission.
  {
   const a=spline(0,80),b=spline(80,100),c=spline(100,160),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node()];train.centerSpacing=5;
   train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.orientationSpan=2;
   train.orientationOverrides=[Object.assign(new SplineTrainOrientationOverride(),{car:train.cars[1],span:3})];
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   const binding=new SplineTrainBogieBinding();binding.car=train.cars[1];binding.front=new Node();binding.rear=new Node();
   binding.front.parent=binding.rear.parent=binding.car;train.bogieBindings=[binding];
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=1;
   const snapshot=()=>({head:train.currentDistance,history:train.getRouteHistory(),locations:train.getCarLocations(),poses:[...train.cars,binding.front,binding.rear].map(n=>[n.worldPosition.clone(),n.worldRotation.clone()])});
   assert(train.seekRouteDistance(0),train.lastError);assert(train.play());
   assert(train.requestJunctionExit(j1,0,1));train.lateUpdate(100);
   assert.equal(train.currentDistance,90.5);assert.equal(gate.count(j1,1),1);
   assert(train.requestJunctionExit(j2,0,1));const before=snapshot();
   j2.node.parent=binding.rear;train.lateUpdate(9.5);
   assert(!train.isPlaying);assert.match(train.lastError,/junction source/);assert.deepEqual(snapshot(),before);
   assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),0);
   j2.node.parent=null;assert(train.play());binding.rear.fail=true;train.lateUpdate(9.5);
   assert(!train.isPlaying);assert.deepEqual(snapshot(),before);
   assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),0);
   assert(train.play());train.lateUpdate(9.5);
   assert.equal(train.currentDistance,100);assert.equal(train.historyStartDistance,80);
   assert.equal(gate.count(j1,1),0);assert.equal(gate.count(j2,1),1);
   assert.equal(binding.front.worldPosition.x,96.5);assert.equal(binding.rear.worldPosition.x,93.5);
   train.lateUpdate(18.5);assert.equal(gate.count(j2,1),1);
   train.lateUpdate(.25);assert.equal(train.historyStartDistance,100);assert.equal(gate.size,0);
   train.onDisable();assert.equal(gate.waitingCount,0);
  }
  // Static coupled dynamic routing: full pair budget, multiple held
  // slots, branch rollback, immutable effective layout, and final fit.
  {
   const a=spline(0,80),b=spline(80,105),c=spline(105,180),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node(),new Node()];
   train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
   train.useCarLengths=true;train.defaultCarLength=4;train.couplingGap=1;train.couplerSlack=.2;
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.constrainCouplers=true;train.orientationSpan=2;
   const lengths=train.cars.map((car,i)=>Object.assign(new SplineTrainLengthOverride(),{car,length:[4,6,2][i]}));
   const anchors=train.cars.map((car,i)=>Object.assign(new SplineTrainCouplerOffset(),{car,front:[2,3,1][i],rear:[2,3,1][i]}));
   train.lengthOverrides=lengths;train.couplerOffsets=anchors;
   train.orientationOverrides=[Object.assign(new SplineTrainOrientationOverride(),{car:train.cars[1],span:4}),Object.assign(new SplineTrainOrientationOverride(),{car:train.cars[2],span:1})];
   train.trafficFootprints=train.cars.map((car,i)=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:[1,3,0][i],rear:[2,4,1][i]}));
   const binding=new SplineTrainBogieBinding();binding.car=train.cars[1];binding.front=new Node();binding.rear=new Node();
   binding.front.parent=binding.rear.parent=binding.car;train.bogieBindings=[binding];
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=1;
   const snapshot=()=>({head:train.currentDistance,history:train.getRouteHistory(),locations:train.getCarLocations(),poses:[...train.cars,binding.front,binding.rear].map(n=>[n.worldPosition.clone(),n.worldRotation.clone()])});
   const check=()=>{
    const loc=train.getCarLocations();
    for(let i=1;i<train.cars.length;i++){
     const a=train.cars[i-1],b=train.cars[i],pa=a.worldPosition,pb=b.worldPosition,va=a.worldRotation.axes.z,vb=b.worldRotation.axes.z;
     const rear=anchors[i-1].rear,front=anchors[i].front;
     const gap=dist({x:pa.x-rear*va.x,y:pa.y-rear*va.y,z:pa.z-rear*va.z},{x:pb.x+front*vb.x,y:pb.y+front*vb.y,z:pb.z+front*vb.z});
     assert(gap>=.8-1e-6&&gap<=1.2+1e-6);
     const nominal=rear+front+1,actual=loc[i-1].routeDistance-loc[i].routeDistance;
     assert(actual>=nominal*.5&&actual<=nominal*2);
    }
    assert(Math.abs(dist(binding.front.worldPosition,binding.rear.worldPosition)-4)<1e-5);
   };
   train.useAuthoredTrafficFootprint=false;assert(!train.seekRouteDistance(0));train.useAuthoredTrafficFootprint=true;
   train.autoBrakeForTraffic=true;assert(!train.seekRouteDistance(0));assert.match(train.lastError,/Auto Brake For Traffic/);train.autoBrakeForTraffic=false;
   assert(!train.seekRouteDistance(64));assert.match(train.lastError,/stop margin/);
   assert(train.seekRouteDistance(0),train.lastError);assert.equal(train.currentDistance,32);assert(train.play());check();
   train.lateUpdate(100);assert.equal(train.currentDistance,63.5);assert(train.awaitingRouteChoice);
   j1.connections[1].trafficSignal=1;assert(train.requestJunctionExit(j1,0,1),train.lastError);train.lateUpdate(100);
   assert(train.trafficWaiting);assert.equal(train.getRouteHistory().length,1);check();
   j1.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,j1,1,1));
   train.lateUpdate(100);assert.equal(train.currentDistance,88.5);assert.equal(gate.count(j1,1),1);check();
   assert(train.requestJunctionExit(j2,0,1));const before=snapshot();
   binding.rear.fail=true;train.lateUpdate(24);
   assert(!train.isPlaying);assert.deepEqual(snapshot(),before);assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),0);
   assert(train.play());train.lateUpdate(24);assert.equal(train.currentDistance,112.5);assert.equal(train.trafficReservations,2);check();
   const held=snapshot();
   const reject=()=>{assert(train.play());train.lateUpdate(.25);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);assert.deepEqual(snapshot(),held);assert.equal(train.trafficReservations,2);};
   lengths[1].length=5;reject();lengths[1].length=6;
   anchors[0].rear=2.1;anchors[1].front=2.9;reject();anchors[0].rear=2;anchors[1].front=3;
   train.couplerSlack=.1;reject();train.couplerSlack=.2;
   train.lengthOverrides=lengths.slice().reverse();train.couplerOffsets=anchors.slice().reverse();
   assert(train.play());train.lateUpdate(.25);assert.equal(train.currentDistance,112.75);assert.equal(train.historyStartDistance,80);assert.equal(gate.count(j1,1),0);check();
   assert(gate.move(queued,j1,1,1));gate.release(queued);
   train.lateUpdate(24.75);assert.equal(train.currentDistance,137.5);assert.equal(gate.count(j2,1),1);
   train.lateUpdate(.25);assert.equal(train.historyStartDistance,105);assert.equal(gate.size,0);check();
   train.lateUpdate(100);assert.equal(train.currentDistance,163.5);assert(train.awaitingRouteChoice);check();
   assert(train.finishDynamicRoute());train.lateUpdate(100);assert.equal(train.currentDistance,164);assert(!train.isPlaying);check();
   train.onDisable();assert.equal(gate.waitingCount,0);
  }
  // Reversed curved dynamic history: exact and static-slack coupling
  // with the same full solver search after clearing and reusing a spline.
  for(const slack of [0,.2]){
   const a=circleLeg(0,period/2),b=circleLeg(period,period/2),j1=junction(a,b,true),j2=junction(b,a);
   j2.connections[0].getProgress=()=>0;
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node()];
   train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
   train.useCarLengths=true;train.defaultCarLength=2;train.couplingGap=1;train.couplerSlack=slack;
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.constrainCouplers=true;train.orientationSpan=1;
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=1;
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   const check=()=>{
    const [a,b]=train.cars,pa=a.worldPosition,pb=b.worldPosition,va=a.worldRotation.axes.z,vb=b.worldRotation.axes.z;
    const measured=dist({x:pa.x-va.x,y:pa.y-va.y,z:pa.z-va.z},{x:pb.x+vb.x,y:pb.y+vb.y,z:pb.z+vb.z});
    // Exact root tolerance is 1e-5; nonzero static slack must stay in the configured interval.
    const tolerance=slack===0?1e-5+1e-10:1e-9;
    assert(measured>=1-slack-tolerance&&measured<=1+slack+tolerance, 'coupler gap '+measured);
   };
   assert(train.seekRouteDistance(0),train.lastError);close(train.currentDistance,11);assert(train.play());check();
   train.lateUpdate(100);close(train.currentDistance,period/2-5.5);assert(train.awaitingRouteChoice);
   assert(train.requestJunctionExit(j1,0,1),train.lastError);train.lateUpdate(100);
   close(train.currentDistance,period-5.5);close(train.historyStartDistance,period/2);check();
   assert(train.requestJunctionExit(j2,0,1),train.lastError);train.lateUpdate(100);
   close(train.currentDistance,period+period/2-5.5);close(train.historyStartDistance,period);check();
   assert(train.finishDynamicRoute());train.lateUpdate(100);close(train.currentDistance,period+period/2-5);assert(!train.isPlaying);check();
   train.onDisable();assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  }
  // Dynamic slack with dynamic routing: hard stop at the undecided
  // endpoint, frozen FIFO wait, one branch per tick, rollback and rebase.
  for(const propagate of [false,true]){
   const a=spline(0,100),b=spline(100,130),c=spline(130,220),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node(),new Node()];
   train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
   train.useCarLengths=true;train.defaultCarLength=4;train.couplingGap=1;train.couplerSlack=.4;
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.constrainCouplers=true;train.orientationSpan=2;
   train.dynamicCouplerSlack=true;train.propagateCouplerSlack=propagate;
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   const binding=new SplineTrainBogieBinding();binding.car=train.cars[1];binding.front=new Node();binding.rear=new Node();
   binding.front.parent=binding.rear.parent=binding.car;train.bogieBindings=[binding];
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=4;
   train.driveAcceleration=4;train.driveDeceleration=6;train.slackResponseTime=.3;
   const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b);
   const snapshot=()=>({head:train.currentDistance,history:train.getRouteHistory(),locations:train.getCarLocations(),
    speed:train.dynamicSpeed,bias:train.dynamicSlackBias,pairs:train.getCouplerSlackBiases(),
    poses:[...train.cars,binding.front,binding.rear].map(n=>[n.worldPosition.clone(),n.worldRotation.clone()])});
   assert(train.seekRouteDistance(89.5),train.lastError);assert(train.play());assert.equal(train.dynamicSpeed,0);
   train.lateUpdate(.5);close(train.currentDistance,90);close(train.dynamicSpeed,2);assert(!train.awaitingRouteChoice);
   const moving=snapshot(),expected=reconcileTrainTrafficSlack({speed:moving.speed,bias:moving.bias},propagate?moving.pairs.slice(1):[],4,4,6,.3,.5,.5,true);
   train.lateUpdate(.5);close(train.currentDistance,90.5);assert(train.awaitingRouteChoice);assert.equal(train.dynamicSpeed,0);
   close(train.dynamicSlackBias,expected.bias);
   if(propagate)train.getCouplerSlackBiases().slice(1).forEach((v,i)=>close(v,expected.downstream[i]));
   const stopped=snapshot();train.lateUpdate(20);assert.deepEqual(snapshot(),stopped);assert.equal(gate.waitingCount,0);
   j1.connections[1].trafficSignal=1;assert(train.requestJunctionExit(j1,0,1),train.lastError);
   train.lateUpdate(20);assert.deepEqual(snapshot(),stopped);assert(train.trafficWaiting);assert.equal(gate.waiting(j1,1),1);
   j1.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,j1,1,1));
   train.lateUpdate(.5);close(train.currentDistance,91);close(train.dynamicSpeed,2);
   assert.equal(gate.count(j1,1),1);assert.equal(train.getRouteHistory().length,2);
   const admitted=snapshot();
   train.dynamicCouplerSlack=false;train.lateUpdate(.5);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);
   train.dynamicCouplerSlack=true;assert.deepEqual(snapshot(),admitted);
   train.propagateCouplerSlack=!propagate;assert(train.play());train.lateUpdate(.5);assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);
   train.propagateCouplerSlack=propagate;assert.deepEqual(snapshot(),admitted);assert.equal(gate.count(j1,1),1);
   assert(train.play());train.lateUpdate(100);close(train.currentDistance,120.5);assert.equal(train.dynamicSpeed,0);
   assert(train.awaitingRouteChoice);assert.equal(gate.count(j1,1),1);
   assert(train.requestJunctionExit(j2,0,1));const prior=snapshot();
   binding.rear.fail=true;train.lateUpdate(3);assert(!train.isPlaying);assert.deepEqual(snapshot(),prior);
   assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),0);
   assert(train.play());train.lateUpdate(2.75);close(train.currentDistance,129.5);close(train.dynamicSpeed,4);
   assert.equal(train.trafficReservations,2);assert.equal(train.historyDiscardedLegs,0);
   train.lateUpdate(.0625);close(train.currentDistance,129.75);assert.equal(train.historyStartDistance,100);
   assert.equal(gate.count(j1,1),0);assert.equal(gate.count(j2,1),1);close(train.dynamicSpeed,4);
   assert(gate.move(queued,j1,1,1));gate.release(queued);
   train.lateUpdate(100);close(train.currentDistance,210.5);assert.equal(train.dynamicSpeed,0);assert(train.awaitingRouteChoice);
   assert.equal(train.historyStartDistance,130);assert.equal(gate.size,0);
   assert(train.finishDynamicRoute());train.lateUpdate(100);close(train.currentDistance,211);
   assert(!train.isPlaying);assert.equal(train.dynamicSpeed,0);
   train.onDisable();assert.equal(train.dynamicSlackBias,0);assert.equal(gate.waitingCount,0);
  }
  // Opt-in predictive braking on dynamic history. A selected branch
  // is only a preview until its admission margin is reached and granted.
  {
   const a=spline(0,100),b=spline(100,130),c=spline(130,220),j1=junction(a,b),j2=junction(b,c);
   const train=new SplineTrainController();
   train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node(),new Node()];
   train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
   train.useCarLengths=true;train.defaultCarLength=4;train.couplingGap=1;train.couplerSlack=.4;
   train.rigidWheelbase=true;train.centerOnBogieChord=true;train.constrainCouplers=true;train.orientationSpan=2;
   train.dynamicCouplerSlack=true;train.propagateCouplerSlack=true;train.autoBrakeForTraffic=true;
   train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
   const binding=new SplineTrainBogieBinding();binding.car=train.cars[1];binding.front=new Node();binding.rear=new Node();
   binding.front.parent=binding.rear.parent=binding.car;train.bogieBindings=[binding];
   train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=4;
   train.driveAcceleration=4;train.driveDeceleration=4;train.slackResponseTime=.3;
   const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' != '+b);
   const snapshot=()=>({head:train.currentDistance,history:train.getRouteHistory(),locations:train.getCarLocations(),
    speed:train.dynamicSpeed,bias:train.dynamicSlackBias,pairs:train.getCouplerSlackBiases(),
    poses:[...train.cars,binding.front,binding.rear].map(n=>[n.worldPosition.clone(),n.worldRotation.clone()])});
   const begin=()=>{assert(train.seekRouteDistance(85.5),train.lastError);assert(train.play());};
   // Unknown endpoint: complete smooth profile, no phantom FIFO entry.
   begin();
   for(const [dt,head,speed] of [[.5,86,2],[.5,87.5,4],[.25,88.5,4],[.5,90,2]]){
    train.lateUpdate(dt);assert(train.isPlaying,train.lastError);close(train.currentDistance,head);close(train.dynamicSpeed,speed);
    assert.equal(train.getRouteHistory().length,1);assert.equal(gate.waitingCount,0);assert.equal(gate.size,0);
   }
   train.lateUpdate(.5);close(train.currentDistance,90.5);assert.equal(train.dynamicSpeed,0);
   assert(train.awaitingRouteChoice);assert(train.dynamicSlackBias<0);
   const stopped=snapshot();train.lateUpdate(100);assert.deepEqual(snapshot(),stopped);
   j1.connections[1].trafficSignal=1;assert(train.requestJunctionExit(j1,0,1));train.lateUpdate(10);
   assert.deepEqual(snapshot(),stopped);assert(train.trafficWaiting);assert.equal(gate.waiting(j1,1),1);
   j1.connections[1].trafficSignal=0;const queued={};assert(!gate.move(queued,j1,1,1));
   train.lateUpdate(.5);close(train.currentDistance,91);close(train.dynamicSpeed,2);assert.equal(gate.count(j1,1),1);
   const admitted=snapshot();train.autoBrakeForTraffic=false;train.lateUpdate(.5);
   assert(!train.isPlaying);assert.match(train.lastError,/consist changed/);assert.deepEqual(snapshot(),admitted);
   train.autoBrakeForTraffic=true;assert(train.play());
   train.lateUpdate(100);close(train.currentDistance,120.5);assert.equal(train.dynamicSpeed,0);assert(train.dynamicSlackBias<0);
   assert(train.awaitingRouteChoice);assert.equal(gate.count(j1,1),1);
   assert(train.requestJunctionExit(j2,0,1));const before=snapshot();
   binding.rear.fail=true;train.lateUpdate(3);
   assert(!train.isPlaying);assert.deepEqual(snapshot(),before);assert.equal(gate.count(j1,1),1);assert.equal(gate.count(j2,1),0);
   assert(train.play());train.lateUpdate(2.75);close(train.currentDistance,129.5);close(train.dynamicSpeed,4);
   assert.equal(train.trafficReservations,2);assert.equal(train.historyDiscardedLegs,0);
   train.lateUpdate(.0625);close(train.currentDistance,129.75);close(train.dynamicSpeed,4);assert.equal(train.historyStartDistance,100);
   assert(gate.move(queued,j1,1,1));gate.release(queued);
   train.lateUpdate(100);close(train.currentDistance,210.5);assert.equal(train.dynamicSpeed,0);
   assert(train.awaitingRouteChoice);assert.equal(train.historyStartDistance,130);assert.equal(gate.size,0);
   assert(train.finishDynamicRoute());train.lateUpdate(.25);close(train.currentDistance,210.625);close(train.dynamicSpeed,1);
   train.lateUpdate(100);close(train.currentDistance,211);assert.equal(train.dynamicSpeed,0);assert(!train.isPlaying);
   train.onDisable();
   // A green pending branch permits uninterrupted travel; preview must
   // not append, occupy a gate, or expose the uncommitted route publicly.
   begin();assert(train.requestJunctionExit(j1,0,1));
   train.lateUpdate(1.5);close(train.currentDistance,89.5);close(train.dynamicSpeed,4);
   assert.equal(train.getRouteHistory().length,1);assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
   train.lateUpdate(.5);close(train.currentDistance,91.5);close(train.dynamicSpeed,4);
   assert.equal(train.getRouteHistory().length,2);assert.equal(gate.count(j1,1),1);
   train.onDisable();
   // Capacity denial is predicted without joining FIFO before contact.
   const occupant={};assert(gate.move(occupant,j1,1,1));
   begin();assert(train.requestJunctionExit(j1,0,1));
   train.lateUpdate(1.75);close(train.currentDistance,90);close(train.dynamicSpeed,2);
   assert.equal(train.getRouteHistory().length,1);assert.equal(gate.waitingCount,0);
   train.lateUpdate(.5);close(train.currentDistance,90.5);assert.equal(train.dynamicSpeed,0);assert(train.trafficWaiting);
   gate.release(occupant);train.lateUpdate(.5);close(train.currentDistance,91);close(train.dynamicSpeed,2);
   assert.equal(gate.count(j1,1),1);train.onDisable();
   // Late red switch: infeasible smooth stop must clamp at the margin.
   begin();assert(train.requestJunctionExit(j1,0,1));train.lateUpdate(1.5);
   close(train.currentDistance,89.5);close(train.dynamicSpeed,4);
   j1.connections[1].trafficSignal=1;train.lateUpdate(10);
   close(train.currentDistance,90.5);assert.equal(train.dynamicSpeed,0);assert(train.trafficWaiting);
   assert.equal(train.getRouteHistory().length,1);assert.equal(gate.size,0);
   // Declaring the route finished cancels the pending FIFO token and
   // extends the final stop by exactly the configured extra stop gap.
   assert(train.finishDynamicRoute());assert.equal(gate.waitingCount,0);
   train.lateUpdate(100);close(train.currentDistance,91);assert(!train.isPlaying);assert.equal(train.dynamicSpeed,0);
   train.onDisable();j1.connections[1].trafficSignal=0;assert.equal(gate.size,0);
  }
  // Dynamic braking stress: switching a queued branch cancels exactly
  // that wait, while repeated/invalid requests preserve the existing FIFO.
  {
   const a=spline(0,100),b=spline(100,180),c=spline(100,200),j=junction(a,b);
   j.connections.push({...j.connections[1],spline:c});
   const make=()=>{
    const train=new SplineTrainController();
    train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node(),new Node()];
    train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
    train.useCarLengths=true;train.defaultCarLength=4;train.couplingGap=1;train.couplerSlack=.4;
    train.rigidWheelbase=true;train.centerOnBogieChord=true;train.constrainCouplers=true;train.orientationSpan=2;
    train.dynamicCouplerSlack=true;train.propagateCouplerSlack=true;train.autoBrakeForTraffic=true;
    train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
    train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=4;
    train.driveAcceleration=4;train.driveDeceleration=4;train.slackResponseTime=.3;
    assert(train.seekRouteDistance(85.5),train.lastError);assert(train.play());return train;
   };
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   const tick=(train,dt)=>{train.lateUpdate(dt);assert(train.isPlaying,train.lastError);};
   j.connections[1].trafficSignal=1;j.connections[2].trafficSignal=2;
   const first=make(),second=make();
   assert(first.requestJunctionExit(j,0,1));assert(second.requestJunctionExit(j,0,1));
   tick(first,100);tick(second,100);
   for(const train of [first,second]){
    close(train.currentDistance,90.5);assert.equal(train.dynamicSpeed,0);
    assert(train.trafficWaiting);assert.equal(train.getRouteHistory().length,1);
   }
   assert.equal(gate.waiting(j,1),2);assert.equal(gate.size,0);
   assert(first.requestJunctionExit(j,0,1));assert(!first.requestJunctionExit(j,0,0));
   assert.equal(gate.waiting(j,1),2);
   assert(second.requestJunctionExit(j,0,2));assert.equal(gate.waiting(j,1),1);
   assert(!second.trafficWaiting);assert.equal(gate.waiting(j,2),0);
   const peer={};assert(!gate.move(peer,j,1,1,false));
   tick(second,100);assert(second.trafficWaiting);assert.equal(gate.waiting(j,2),1);
   // Pausing releases only the queue entry, not other trains' slots.
   second.pause();assert.equal(gate.waiting(j,2),0);assert.equal(gate.waiting(j,1),2);
   assert(second.play());tick(second,100);assert.equal(gate.waiting(j,2),1);
   j.connections[1].trafficSignal=0;j.connections[2].trafficSignal=0;
   assert(!gate.move(peer,j,1,1)); // repeated request did not lose first's priority
   tick(second,.5);close(second.currentDistance,91);assert.equal(gate.count(j,2),1);
   assert.equal(second.getRouteHistory()[1].spline,c);assert.equal(gate.waiting(j,1),2);
   tick(first,.5);close(first.currentDistance,91);assert.equal(gate.count(j,1),1);
   assert.equal(first.getRouteHistory()[1].spline,b);assert.equal(gate.size,2);
   tick(first,1e6);close(first.currentDistance,170.5);assert(first.awaitingRouteChoice);assert.equal(gate.count(j,1),0);
   assert(gate.move(peer,j,1,1));gate.release(peer);
   tick(second,1e6);close(second.currentDistance,190.5);assert(second.awaitingRouteChoice);assert.equal(gate.size,0);
   for(const train of [first,second]){
    assert.equal(train.historyStartDistance,100);assert.equal(train.getRouteHistory().length,1);
    assert.equal(train.dynamicSpeed,0);assert(train.finishDynamicRoute());
    train.lateUpdate(100);assert(!train.isPlaying);assert.equal(train.dynamicSpeed,0);train.onDisable();
   }
   assert.equal(gate.waitingCount,0);assert.equal(gate.size,0);
  }
  // Repeated curved dynamic history, two independent consists, alternating
  // FIFO arrival order and mixed timesteps. Each selected half-circle is
  // long enough for the committed envelope to clear the prior gate.
  {
   const a=circleLeg(0,period/2),b=circleLeg(period,period/2),j1=junction(a,b,true),j2=junction(b,a);
   j2.connections[0].getProgress=()=>0;
   const make=propagate=>{
    const train=new SplineTrainController();
    train.legs=[{spline:a,backwards:false}];train.cars=[new Node(),new Node()];
    train.enableTraffic=true;train.dynamicRouting=true;train.useAuthoredTrafficFootprint=true;
    train.useCarLengths=true;train.defaultCarLength=2;train.couplingGap=1;train.couplerSlack=.2;
    train.rigidWheelbase=true;train.centerOnBogieChord=true;train.constrainCouplers=true;train.orientationSpan=1;
    train.dynamicCouplerSlack=true;train.propagateCouplerSlack=propagate;train.autoBrakeForTraffic=true;
    train.trafficFootprints=train.cars.map(car=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:1,rear:1}));
    train.trafficStopGap=.5;train.trafficTailClearance=.5;train.speed=4;
    train.driveAcceleration=4;train.driveDeceleration=6;train.slackResponseTime=.3;
    assert(train.seekRouteDistance(11),train.lastError);assert(train.play());return train;
   };
   const first=make(false),second=make(true),half=period/2;
   const close=(a,b)=>assert(Math.abs(a-b)<2e-7,a+' != '+b);
   const tick=(train,dt)=>{
    const before=train.currentDistance,previousOrigin=train.historyStartDistance,previousEnd=train.routeLength;
    train.lateUpdate(dt);assert(train.isPlaying,train.lastError);
    const history=train.getRouteHistory(),locations=train.getCarLocations();
    assert(train.currentDistance>=before-1e-8&&train.historyStartDistance>=previousOrigin-1e-8);
    assert(train.routeLength>=previousEnd-1e-8&&train.routeLength<=previousEnd+half+1e-7);
    assert(history.length>=1&&history.length<=2);close(history[0].start,train.historyStartDistance);
    close(history[history.length-1].end,train.routeLength);
    assert(history[0].entryJunction===null);
    assert(train.currentDistance<=train.routeLength-5.5+1e-7);
    assert(train.dynamicSpeed>=0&&train.dynamicSpeed<=4+1e-8);
    assert(train.getCouplerSlackBiases().every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
    for(const p of locations){
     assert(p.legIndex>=0&&p.legIndex<history.length);
     assert(p.routeDistance>=history[p.legIndex].start-1e-7&&p.routeDistance<=history[p.legIndex].end+1e-7);
    }
    close(locations[0].routeDistance,train.currentDistance);
    const [a,b]=train.cars,pa=a.worldPosition,pb=b.worldPosition,va=a.worldRotation.axes.z,vb=b.worldRotation.axes.z;
    const gap=dist({x:pa.x-va.x,y:pa.y-va.y,z:pa.z-va.z},{x:pb.x+vb.x,y:pb.y+vb.y,z:pb.z+vb.z});
    assert(gap>=.8-1e-8&&gap<=1.2+1e-8);
    assert(gate.count(j1,1)<=1&&gate.count(j2,1)<=1);
    assert.equal(gate.size,first.trafficReservations+second.trafficReservations);
    assert.equal(gate.waitingCount,Number(first.trafficWaiting)+Number(second.trafficWaiting));
   };
   tick(first,100);tick(second,100);
   for(let round=0;round<32;round++){
    const j=round%2?j2:j1,leader=round%2?second:first,follower=round%2?first:second;
    const origin=round*half,margin=(round+1)*half-5.5,nextMargin=(round+2)*half-5.5;
    j.connections[1].trafficSignal=round%3===0?2:1;
    for(const train of [leader,follower]){
     assert(train.awaitingRouteChoice);close(train.currentDistance,margin);
     assert(train.requestJunctionExit(j,0,1),train.lastError);tick(train,100);
     assert(train.trafficWaiting);assert.equal(train.dynamicSpeed,0);close(train.currentDistance,margin);
    }
    assert.equal(gate.waiting(j,1),2);assert.equal(gate.size,0);
    j.connections[1].trafficSignal=0;
    tick(follower,.125);assert(follower.trafficWaiting);close(follower.currentDistance,margin);
    tick(leader,.5);assert(!leader.trafficWaiting);close(leader.currentDistance,margin+.5);
    assert.equal(gate.count(j,1),1);close(leader.dynamicSpeed,2);
    tick(follower,100);assert(follower.trafficWaiting);close(follower.currentDistance,margin);
    for(const dt of [.016,.125,.5,1,10000])tick(leader,dt);
    close(leader.currentDistance,nextMargin);close(leader.historyStartDistance,origin+half);
    assert.equal(leader.historyDiscardedLegs,round+1);assert.equal(gate.count(j,1),0);
    tick(follower,.5);assert(!follower.trafficWaiting);assert.equal(gate.count(j,1),1);
    tick(follower,1e6);close(follower.currentDistance,nextMargin);close(follower.historyStartDistance,origin+half);
    assert.equal(follower.historyDiscardedLegs,round+1);assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
   }
   for(const train of [first,second]){
    assert(train.awaitingRouteChoice);assert.equal(train.getRouteHistory().length,1);
    close(train.historyStartDistance,32*half);assert(train.finishDynamicRoute());
    train.lateUpdate(100);assert(!train.isPlaying,train.lastError);close(train.currentDistance,33*half-5);
    assert.equal(train.dynamicSpeed,0);train.onDestroy();
   }
   assert.equal(gate.size,0);assert.equal(gate.waitingCount,0);
  }
  // Fixed loop: seam gate, wrap, tail retention and bounded repeated history.
  const la=spline(0,10),lb=spline(10,0),join=junction(la,lb),seam=junction(lb,la);
  const cyc=new SplineTrainController();cyc.legs=[{spline:la,backwards:false,entryJunction:seam,junctionEntryIndex:0,junctionExitIndex:1},{spline:lb,backwards:false,entryJunction:join,junctionEntryIndex:0,junctionExitIndex:1}];
  cyc.cars=[new Node(),new Node(),new Node()];cyc.centerSpacing=2;cyc.startDistance=4;cyc.speed=1;cyc.enableTraffic=true;cyc.loopRoute=true;cyc.maxJoinAngle=180;cyc.trafficStopGap=.1;cyc.trafficTailClearance=.5;
  cyc.onEnable();assert.equal(cyc.lastError,'');assert.equal(cyc.currentDistance,4);
  join.connections[1].trafficSignal=1;cyc.lateUpdate(5.95);assert(Math.abs(cyc.currentDistance-9.9)<1e-8);assert(cyc.trafficWaiting);
  join.connections[1].trafficSignal=0;cyc.lateUpdate(.01);assert.equal(gate.count(join,1),1);assert(cyc.currentDistance<10);
  cyc.lateUpdate(5);assert.equal(gate.count(join,1),0);
  seam.connections[1].trafficSignal=2;cyc.lateUpdate(10);assert(Math.abs(cyc.currentDistance-19.9)<1e-8);assert.equal(cyc.trafficCompletedLaps,0);assert.equal(gate.waiting(seam,1),1);
  seam.connections[1].trafficSignal=0;cyc.lateUpdate(1.1);assert(Math.abs(cyc.currentDistance-1)<1e-8);assert.equal(cyc.trafficCompletedLaps,1);assert.equal(gate.count(seam,1),1);
  assert.deepEqual(cyc.getCarLocations().map(p=>p.legIndex),[0,1,1]);
  const other={};assert(!gate.move(other,seam,1,1));cyc.lateUpdate(3);assert.equal(gate.count(seam,1),1);
  cyc.lateUpdate(1);assert.equal(gate.count(seam,1),0);assert(gate.move(other,seam,1,1));gate.release(other);
  for(let i=0;i<200;i++){cyc.lateUpdate(100);assert.equal(cyc.lastError,'');assert(cyc.trafficReservations<=2);assert.equal(cyc.getRouteHistory().length,2);assert.equal(gate.waitingCount,0);}
  assert(cyc.trafficCompletedLaps>100);assert(cyc.isPlaying);
  cyc.onDisable();assert.equal(gate.size,0);assert.equal(cyc.trafficCompletedLaps,0);
  cyc.startDistance=1;cyc.onEnable();assert.match(cyc.lastError,/after the seam/);assert.equal(gate.size,0);
  cyc.startDistance=4;cyc.trafficTailClearance=16;cyc.onEnable();assert.match(cyc.lastError,/tail clearance/);assert.equal(gate.size,0);
  cyc.trafficTailClearance=.5;
  cyc.useCarLengths=true;cyc.defaultCarLength=2;cyc.couplingGap=1;cyc.trafficStopGap=.5;cyc.startDistance=7;
  cyc.onEnable();assert.equal(cyc.lastError,'');assert.equal(cyc.currentDistance,7);
  join.connections[1].trafficSignal=1;cyc.lateUpdate(10);assert.equal(cyc.currentDistance,8.5);assert(cyc.trafficWaiting);
  join.connections[1].trafficSignal=0;cyc.lateUpdate(9);assert.equal(cyc.currentDistance,17.5);assert.equal(gate.count(join,1),1);
  seam.connections[1].trafficSignal=1;cyc.lateUpdate(5);assert.equal(cyc.currentDistance,18.5);assert.equal(gate.count(join,1),0);
  seam.connections[1].trafficSignal=0;cyc.lateUpdate(2.5);assert.equal(cyc.currentDistance,1);assert.equal(cyc.trafficCompletedLaps,1);assert.equal(gate.count(seam,1),1);
  cyc.lateUpdate(6.5);assert.equal(cyc.currentDistance,7.5);assert.equal(gate.count(seam,1),1);
  cyc.lateUpdate(.25);assert.equal(gate.count(seam,1),0);cyc.onDisable();assert.equal(gate.size,0);
  cyc.startDistance=6;cyc.onEnable();assert.match(cyc.lastError,/after the seam/);
  cyc.useCarLengths=false;cyc.trafficStopGap=.5;
  const trafficLoopHeadGap=Object.assign(new SplineTrainSpacingOverride(),{car:cyc.cars[0],spacing:4});
  const trafficLoopMidGap=Object.assign(new SplineTrainSpacingOverride(),{car:cyc.cars[1],spacing:3});
  cyc.spacingOverrides=[trafficLoopHeadGap,trafficLoopMidGap];cyc.startDistance=4;
  cyc.onEnable();assert.match(cyc.lastError,/after the seam/);assert.equal(gate.size,0);
  cyc.startDistance=5;trafficLoopHeadGap.spacing=16;cyc.onEnable();assert.match(cyc.lastError,/does not fit/);assert.equal(gate.size,0);
  trafficLoopHeadGap.spacing=4;cyc.onEnable();assert.equal(cyc.lastError,'');assert.equal(cyc.currentDistance,5);
  assert.deepEqual(cyc.getCarLocations().map(p=>p.routeDistance),[5,2,0]);
  join.connections[1].trafficSignal=1;cyc.lateUpdate(10);assert.equal(cyc.currentDistance,9.5);assert(cyc.trafficWaiting);
  join.connections[1].trafficSignal=0;seam.connections[1].trafficSignal=1;
  cyc.lateUpdate(10);assert.equal(cyc.currentDistance,19.5);assert.equal(gate.count(join,1),0);assert(cyc.trafficWaiting);
  seam.connections[1].trafficSignal=0;cyc.lateUpdate(1.5);assert.equal(cyc.currentDistance,1);assert.equal(cyc.trafficCompletedLaps,1);
  assert.deepEqual(cyc.getCarLocations().map(p=>p.routeDistance),[1,18,16]);assert.equal(gate.count(seam,1),1);
  cyc.lateUpdate(4.5);assert.equal(gate.count(seam,1),1);cyc.lateUpdate(.25);assert.equal(gate.count(seam,1),0);
  cyc.onDisable();assert.equal(gate.size,0);cyc.spacingOverrides=[];
  {
   cyc.useAuthoredTrafficFootprint=true;cyc.startDistance=7;cyc.trafficStopGap=.5;
   cyc.spacingOverrides=[Object.assign(new SplineTrainSpacingOverride(),{car:cyc.cars[1],spacing:3})];
   const rows=cyc.cars.map((car,i)=>Object.assign(new SplineTrainTrafficFootprint(),{car,front:i===0?1:0,rear:i===2?2:0}));
   cyc.trafficFootprints=rows;cyc.startDistance=6;cyc.onEnable();assert.match(cyc.lastError,/after the seam/);
   cyc.startDistance=7;cyc.onEnable();assert.equal(cyc.lastError,'');assert.equal(cyc.currentDistance,7);
   join.connections[1].trafficSignal=1;cyc.lateUpdate(10);assert.equal(cyc.currentDistance,8.5);
   join.connections[1].trafficSignal=0;seam.connections[1].trafficSignal=1;
   cyc.lateUpdate(10);assert.equal(cyc.currentDistance,18.5);assert.equal(gate.count(join,1),0);
   seam.connections[1].trafficSignal=0;cyc.lateUpdate(2.5);assert.equal(cyc.currentDistance,1);
   assert.equal(cyc.trafficCompletedLaps,1);assert.equal(gate.count(seam,1),1);
   cyc.lateUpdate(6.5);assert.equal(gate.count(seam,1),1);cyc.lateUpdate(.25);assert.equal(gate.count(seam,1),0);
   cyc.onDisable();assert.equal(gate.size,0);cyc.useAuthoredTrafficFootprint=false;cyc.spacingOverrides=[];
  }
  cyc.startDistance=4;cyc.trafficStopGap=.1;cyc.legs[0].entryJunction=null;cyc.onEnable();assert.match(cyc.lastError,/active junction/);assert.equal(gate.size,0);
 }finally{Module._load=original;}
 console.log('TRAIN CONTROLLER V2 PASS: world arc route math, reversed legs, fixed consist, loop fitting, cache, rollback and runtime-only placement.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
