'use strict';
// Actual controller, analytic spline and minimal Cocos stubs. Not native.
const assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module'),{performance}=require('node:perf_hooks');
module.exports=function profileDynamicController(dir){
 const math=require(path.join(dir,'Core/SplineTrainMath.js'));
 const zero=()=>({wheelbaseCalls:0,wheelbaseReads:0,couplerCalls:0,candidateProbes:0,positionReads:0,frameReads:0,frameBuilds:0,positionWrites:0,rotationWrites:0});
 let counts=zero();
 const wb=math.solveTrainWheelbase,cp=math.solveTrainCoupler,load=Module._load;
 class Vec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}clone(){return new Vec3(this.x,this.y,this.z);}static dot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}}
 class Quat{constructor(x=0,y=0,z=0,w=1){Object.assign(this,{x,y,z,w});}clone(){return Object.assign(new Quat(),this);}static fromEuler(o){return o;}static fromAxes(o,x,y,z){o.axes={x,y,z};return o;}static multiply(o,a){return Object.assign(o,a);}}
 class Node{constructor(){this.parent=null;this.isValid=true;this.activeInHierarchy=true;this.worldPosition=new Vec3();this.worldRotation=new Quat();}setWorldPosition(p){counts.positionWrites++;this.worldPosition=p.clone();}setWorldRotation(q){counts.rotationWrites++;this.worldRotation=q.clone();}}
 class Component{constructor(){this.node=new Node();this.enabled=true;}}
 class SplineContainer{}
 const cc={_decorator:{ccclass:()=>x=>x,menu:()=>x=>x,property:()=>{}},Component,Node,Vec3,Quat,CCBoolean:'boolean',CCInteger:'integer'};
 const radius=25,period=2*Math.PI*radius;
 const spline=(start,end,curved)=>{
  const sign=Math.sign(end-start),at=t=>start+(end-start)*t;
  const point=t=>curved?new Vec3(radius*Math.cos(at(t)/radius),0,radius*Math.sin(at(t)/radius)):new Vec3(at(t),0,0);
  const tangent=t=>curved?new Vec3(-sign*Math.sin(at(t)/radius),0,sign*Math.cos(at(t)/radius)):new Vec3(sign,0,0);
  return {node:new Node(),enabled:true,count:2,arc:[{progress:0,distance:0},{progress:1,distance:Math.abs(end-start)}],point,tangent,
   evaluateWorldPosition(t){counts.positionReads++;return point(t);}};
 };
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
 const anchor=(n,offset)=>{const p=n.worldPosition,f=n.worldRotation.axes.z;return new Vec3(p.x+offset*f.x,p.y+offset*f.y,p.z+offset*f.z);};
 const stats=values=>{const s=values.slice().sort((a,b)=>a-b);return {minMs:s[0],medianMs:(s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2,p95Ms:s[Math.ceil(.95*s.length)-1],maxMs:s.at(-1)};};
 const warmups=1,repeats=3,ticks=60,dt=.05;
 try{
  math.solveTrainWheelbase=(route,center,target,sample)=>{counts.wheelbaseCalls++;return wb(route,center,target,d=>{counts.wheelbaseReads++;return sample(d);});};
  math.solveTrainCoupler=(rear,forward,nominal,available,target,sample,...args)=>{
   counts.couplerCalls++;return cp(rear,forward,nominal,available,target,g=>{counts.candidateProbes++;return sample(g);},...args);
  };
  Module._load=function(name,parent,isMain){
   if(name==='cc')return cc;
   if(name==='cc/env')return {EDITOR_NOT_IN_PREVIEW:false};
   if(name==='../Core/SplineContainer')return {SplineContainer};
   if(name==='./SplineJunction')return {SplineJunction:{active:new Set()},JunctionExitDirection:{Preserve:0,Forward:1,Backward:2},JunctionTrafficSignal:{Green:0,Red:1,Yellow:2}};
   if(name==='../Core/SplineHeadwayWorldArc')return {headwayWorldArc:s=>s.arc};
   if(name==='../Core/SplineWorldFrames')return {createWorldFrameField:s=>{
    counts.frameBuilds++;return {at:t=>{counts.frameReads++;const tangent=s.tangent(t);return {position:s.point(t),tangent,right:new Vec3(tangent.z,0,-tangent.x),up:new Vec3(0,1,0)};}};
   }};
   return load.call(this,name,parent,isMain);
  };
  const {SplineTrainController,SplineTrainBogieBinding}=require(path.join(dir,'Components/SplineTrainController.js'));
  const execute=(mode,carCount)=>{
   const train=new SplineTrainController(),endpoint=mode==='dynamic-endpoint';
   train.legs=endpoint?[{spline:spline(0,60,false),backwards:false},{spline:spline(120,60,false),backwards:true}]:
    [{spline:spline(0,period/2,true),backwards:false},{spline:spline(period,period/2,true),backwards:true}];
   train.loopRoute=!endpoint;train.cars=Array.from({length:carCount},()=>new Node());
   Object.assign(train,{useCarLengths:true,defaultCarLength:4,couplingGap:1,couplerSlack:.4,orientationSpan:2,centerOnBogieChord:true,rigidWheelbase:true,constrainCouplers:true,
    dynamicCouplerSlack:mode!=='geometric-loop',propagateCouplerSlack:mode==='dynamic-propagated-loop'||endpoint,autoBrakeAtEnd:endpoint,speed:4});
   for(const [i,car] of train.cars.entries())if(i%4===0){
    const binding=new SplineTrainBogieBinding();binding.car=car;binding.front=new Node();binding.rear=new Node();
    binding.front.parent=binding.rear.parent=car;train.bogieBindings.push(binding);
   }
   counts=zero();
   const coldStart=performance.now();
   assert(train.seekRouteDistance(endpoint?112:period-.25),train.lastError);
   const seekMs=performance.now()-coldStart,coldCounts={...counts};
   assert.equal(coldCounts.frameBuilds,2);assert(train.play());
   const times=[],total=zero(),maximum=zero(),trace=[];
   let minGap=null,maxGap=null,sawBrake=false,lastSpeed=0;
   for(let i=0;i<ticks&&train.isPlaying;i++){
    if(!endpoint)train.speed=i<20||i>=40?4:0;
    counts=zero();
    const t=performance.now();train.lateUpdate(dt);times.push(performance.now()-t);
    assert.equal(train.lastError,'',mode+' '+carCount+' tick '+i+' '+train.lastError);
    assert.equal(counts.frameBuilds,0);
    assert.equal(counts.couplerCalls,carCount-1);
    assert(counts.candidateProbes<=100*(carCount-1));
    assert.equal(counts.wheelbaseCalls,1+counts.candidateProbes);
    assert(counts.wheelbaseReads<=128*counts.wheelbaseCalls);
    assert.equal(counts.positionReads,counts.wheelbaseReads+2*counts.wheelbaseCalls);
    assert.equal(counts.frameReads,counts.wheelbaseCalls+2*train.bogieBindings.length);
    assert.equal(counts.positionWrites,carCount+2*train.bogieBindings.length);
    assert.equal(counts.rotationWrites,counts.positionWrites);
    for(const key of Object.keys(total)){total[key]+=counts[key];maximum[key]=Math.max(maximum[key],counts[key]);}
    for(let j=1;j<carCount;j++){
     const gap=distance(anchor(train.cars[j-1],-2),anchor(train.cars[j],2));
     assert(gap>=.6-1e-9&&gap<=1.4+1e-9,'coupler gap outside interval');
     minGap=minGap===null?gap:Math.min(minGap,gap);maxGap=maxGap===null?gap:Math.max(maxGap,gap);
    }
    for(const b of train.bogieBindings)assert(Math.abs(distance(b.front.worldPosition,b.rear.worldPosition)-2)<=2e-6);
    const speed=train.dynamicSpeed;
    if(speed<lastSpeed&&speed>0)sawBrake=true;
    if(endpoint)assert(speed*speed/12<=118-train.currentDistance+1e-7);
    lastSpeed=speed;
    trace.push({head:train.currentDistance,speed,bias:train.getCouplerSlackBiases(),locations:train.getCarLocations(),counts:{...counts}});
   }
   if(endpoint){assert(sawBrake);assert.equal(train.currentDistance,118);assert.equal(train.dynamicSpeed,0);assert(!train.isPlaying);}
   else{assert.equal(times.length,ticks);assert(train.isPlaying);assert(train.currentDistance<period/2);}
   return {times,seekMs,coldCounts,total,maximum,trace,minGap,maxGap,arrived:!train.isPlaying};
  };
  const scenarios=[];
  for(const mode of ['geometric-loop','dynamic-shared-loop','dynamic-propagated-loop','dynamic-endpoint'])for(const cars of [1,4,8,16]){
   const baseline=execute(mode,cars),latency=[],seeks=[];
   for(let i=0;i<repeats;i++){
    const actual=execute(mode,cars);
    assert.deepEqual(actual.trace,baseline.trace,'nondeterministic controller trace');
    assert.deepEqual(actual.coldCounts,baseline.coldCounts);
    latency.push(...actual.times);seeks.push(actual.seekMs);
   }
   scenarios.push({mode,cars,boundPairs:Math.ceil(cars/4),ticks:baseline.times.length,arrived:baseline.arrived,
    minGap:baseline.minGap,maxGap:baseline.maxGap,coldCounts:baseline.coldCounts,totalCounts:baseline.total,maxPerTick:baseline.maximum,seekLatency:stats(seeks),tickLatency:stats(latency)});
  }
  return {schema:'cocos-splines/train-controller-profile/v1',environment:'node-headless-controller-stubs-not-native',warmups,repeats,ticks,dt,scenarios};
 }finally{math.solveTrainWheelbase=wb;math.solveTrainCoupler=cp;Module._load=load;}
};
