'use strict';
/** Parameter conversion regression suite. Mocked Cocos runtime, not a live Editor test. */
const assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spline-position-'));
const near=(a,b,eps=1e-6)=>assert(Math.abs(a-b)<eps,`${a} should ~= ${b}`);
try {
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {SplinePositionMode:Mode,toNormalizedDistance,toNormalizedRange}=require(path.join(out,'Core','SplinePosition.js'));
 const math=require(path.join(out,'Core','SplineMath.js'));
 const line=math.buildArcLUT([
  {position:math.v(0),tangentIn:math.v(),tangentOut:math.v(),mode:1},
  {position:math.v(2),tangentIn:math.v(),tangentOut:math.v(),mode:1},
  {position:math.v(12),tangentIn:math.v(),tangentOut:math.v(),mode:1},
 ],false,128);
 near(line.total,12);
 near(math.distanceAtParameter(line,.5),2,0.00001); // 50% of cubic segments, not 50% length
 near(math.parameterAtDistance(line,2),.5,0.00001);
 near(math.distanceAtParameter(line,1),12);
 near(math.distanceAtParameter(line,-1),0);
 near(math.distanceAtParameter(line,3),12);
 for(const fraction of [.001,.02,.2,.35,.5,.75,.987,1]) {
  const param=math.parameterAtDistance(line,line.total*fraction);
  near(math.distanceAtParameter(line,param)/line.total,fraction,1e-5);
 }
 const spline={length:20,distanceAtT:t=>20*t*t}; // intentionally non-constant speed
 near(toNormalizedDistance(spline,Mode.NormalizedDistance,.5,123),.5);
 near(toNormalizedDistance(spline,Mode.Distance,0,5),.25);
 near(toNormalizedDistance(spline,Mode.SplineT,.5,100),.25);
 near(toNormalizedDistance(spline,Mode.Distance,0,100),1);
 near(toNormalizedDistance(spline,Mode.Distance,0,-5),0);
 near(toNormalizedDistance(spline,Mode.NormalizedDistance,NaN,0),0);
 near(toNormalizedDistance({length:0,distanceAtT:()=>0},Mode.Distance,0,1),0);
 assert.deepEqual(toNormalizedRange(spline,Mode.Distance,0,1,5,15),[.25,.75]);
 assert.deepEqual(toNormalizedRange(spline,Mode.SplineT,.5,1,0,0),[.25,1]);
 // Bounded world projection: geometric t, explicit closed seam and no
 // accidental global fallback on malformed ranges.
 {
  const {closestParameter,closestParameterInRange}=require(path.join(out,'Core','SplineProjectionMath.js'));
  const point=(x,y=0,z=0)=>({x,y,z}),sample=t=>point(20*t,3*t,0);
  const query=point(15,0,0);
  const expected=300/409;
  const global=closestParameter(sample,query,128),full=closestParameterInRange(sample,query,0,1,false,128);
  near(full.t,expected,1e-6);near(full.t,global.t,1e-6);
  near(closestParameterInRange(sample,query,.1,.4).t,.4);
  near(closestParameterInRange(sample,query,.8,.95).t,.8);
  near(closestParameterInRange(sample,query,.3,.3).t,.3);
  // Figure-eight crossing at 0, .5 and 1; restrict to the desired branch.
  const figure=t=>point(Math.sin(2*Math.PI*t),Math.sin(4*Math.PI*t));
  near(closestParameterInRange(figure,point(0),.35,.65).t,.5,1e-6);
  near(closestParameterInRange(figure,point(0),.8,1).t,1,1e-6);
  const circle=t=>point(3*Math.cos(2*Math.PI*t),2*Math.sin(2*Math.PI*t));
  for(const t of [.96,.04]){
   const visited=[];
   const hit=closestParameterInRange(u=>{visited.push(u);return circle(u);},circle(t),.9,.1,true,128);
   near(hit.t,t,1e-6);assert(visited.every(u=>u>=.9||u<=.1));
  }
  const tie=closestParameterInRange(()=>point(1),point(0),.8,.2,true);
  assert.equal(tie.t,.8);
  assert.equal(closestParameterInRange(()=>point(1),point(0),1,0,true).t,1);
  for(const [a,b,closed] of [[.9,.1,false],[-.1,.4,false],[0,1.01,true],[NaN,.1,true],[0,Infinity,false]])
   assert.throws(()=>closestParameterInRange(sample,query,a,b,closed),/range/);
  assert.throws(()=>closestParameterInRange(sample,point(NaN),0,1),/point/);
  assert.throws(()=>closestParameterInRange(()=>point(Infinity),query,0,1),/sample/);
  const reused=point(0);
  const reusedHit=closestParameterInRange(t=>Object.assign(reused,point(t*20,t*3)),query,0,1);
  near(reusedHit.t,expected,1e-6);
  let calls=0;
  closestParameterInRange(t=>{calls++;return circle(t);},circle(.99),.6,.4,true,1e9);
  assert(calls<5500,'bounded coarse plus refinement work');
 }
 // Runtime integration (decorators are no-ops, movement uses a deterministic path).
 class Vec3 {
  constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
  clone(){return new Vec3(this.x,this.y,this.z);}
  static add(out,a,b){return Object.assign(out,{x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});}
 }
 class Quat {constructor(){this.x=0;this.y=0;this.z=0;this.w=1;}clone(){return new Quat();}}
 class Node {
  constructor(name){this.uuid=name;this.name=name;this.worldPosition=new Vec3();this.worldRotation=new Quat();this.isValid=true;this.parent=null;this.events=[];this.worldMatrix={};}
  setWorldPosition(v){this.worldPosition=v.clone();}
  setWorldRotation(q){this.worldRotation=q.clone();}
  emit(name,payload){this.events.push({name,payload});}
  getComponent(){return null;}
 }
 const handlers=[];
 class EventHandler {static emitEvents(events,...payload){for(const event of events||[])if(typeof event==='function')event(...payload);handlers.push(...payload);}}
 const deco=(...args)=>args.length>1?undefined:()=>{};
 const env={EDITOR_NOT_IN_PREVIEW:false};
 const cc={_decorator:{ccclass:()=>cls=>cls,property:deco,menu:()=>cls=>cls,executeInEditMode:()=>cls=>cls},
  Component:class Component{constructor(){this.enabled=true;}getComponent(){return null;}},Node,Vec3,Quat,EventHandler,Color:class Color{constructor(r,g,b,a){Object.assign(this,{r,g,b,a});}},Enum:x=>x};
 const original=Module._load;
 Module._load=function(name,parent,isMain){if(name==='cc')return cc;if(name==='cc/env')return env;return original.call(this,name,parent,isMain);};
 try {
  // Invoke actual Container method with analytic world sampler and independent
  // local distance conversion. No native transform or geometry claim.
  {
   const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
   const source={count:2,closed:false,length:10,distanceAtT:t=>10*t*t,
    evaluateWorldPositionAtT:t=>new Vec3(20*t,3*t,0)};
   const project=(a,b)=>SplineContainer.prototype.projectWorldInRange.call(source,new Vec3(15,0,0),a,b);
   const hit=project(.1,.4);near(hit.t,.4);near(hit.distance,1.6);near(hit.progress,.16);
   near(hit.worldPosition.x,8);near(hit.worldPosition.y,1.2);near(hit.squaredDistance,49+1.44);
   assert.throws(()=>project(.8,.2),/range/);
   source.closed=true;const seam=project(.8,.2);near(seam.t,.8);
   source.count=1;assert.throws(()=>project(0,1),/two knots/);
  }
  const {SplineAnimate,LoopMode,Easing,JunctionMode}=require(path.join(out,'Components','SplineAnimate.js'));
  const {SplineTrigger}=require(path.join(out,'Components','SplineTrigger.js'));
  const {SplineJunction,SplineJunctionLink,SplineJunctionLaneMapping}=require(path.join(out,'Components','SplineJunction.js'));
  const a={...spline,node:new Node('RoadA'),count:2,
    distanceAtT(t){return this.length*t*t;},
    evaluateWorldPosition:p=>new Vec3(20*p,0,0),tAtProgress:p=>Math.sqrt(p),getRevision:()=>String(spline.length)};
  const b={length:12,distanceAtT:t=>12*t*t,node:new Node('RoadB'),count:2,
    evaluateWorldPosition:p=>new Vec3(100+12*p,0,0),tAtProgress:p=>Math.sqrt(p),getRevision:()=>'road-b'};
  const anim=new SplineAnimate();anim.node=new Node('Follower');anim.target=new Node('Car');anim.spline=a;anim.alignToSpline=false;
  anim.loopMode=LoopMode.Once;anim.duration=10;anim.startPositionMode=Mode.Distance;anim.startDistance=8;
  anim.easing=Easing.EaseIn;anim.onEnable();near(anim.target.worldPosition.x,8);near(anim.currentDistance,8);
  anim.seekDistance(6);near(anim.target.worldPosition.x,6);near(anim.currentT,Math.sqrt(.3));
  anim.seekAtT(.5);near(anim.target.worldPosition.x,5);near(anim.currentDistance,5);
  anim.setCurrentSplineAtDistance(b,6);near(anim.target.worldPosition.x,106);near(anim.currentT,Math.sqrt(.5));
  anim.spline=a;anim.setCurrentSpline(a,0);
  const trigger=new SplineTrigger();trigger.node=new Node('Trigger');trigger.spline=a;
  trigger.positionMode=Mode.SplineT;trigger.progress=.5;
  near(trigger.getProgress(),.25);
  let triggerPayload=null;trigger.onCross=[payload=>triggerPayload=payload];trigger.onEnable();
  anim.seekDistance(8,true);
  assert(triggerPayload,'trigger fired when seekDistance crosses t=.5');
  near(triggerPayload.progress,.25);near(triggerPayload.distance,5);near(triggerPayload.t,.5);
  trigger.positionMode=Mode.Distance;trigger.distance=10;
  near(trigger.getProgress(),.5);
  // Junction authoring consumes the pure compiler without touching route
  // choice, events, active registry or follower state.
  {
   const j=new SplineJunction();j.node=new Node('LaneMappingJunction');
   const links=[a,b].map(spline=>Object.assign(new SplineJunctionLink(),{spline}));
   j.connections=links;
   assert.equal(links[0].laneCount,2);assert.equal(links[0].laneWidth,3.5);
   assert.equal(j.enableLaneMapping,false);assert.deepEqual(j.laneMappings,[]);
   assert.deepEqual(j.validateLaneMapping(),{status:'disabled'});
   assert.deepEqual(j.queryLaneMapping(-1,99,NaN),{status:'disabled'});
   j.enableLaneMapping=true;links[0].laneCount=3;links[1].laneWidth=4;
   const row=(entryIndex,exitIndex,fromLane,toLane)=>Object.assign(new SplineJunctionLaneMapping(),{entryIndex,exitIndex,fromLane,toLane});
   j.laneMappings=[row(0,1,0,0),row(0,1,1,0),row(0,1,2,1),row(1,0,0,2)];
   assert.deepEqual(j.validateLaneMapping(),{status:'valid',connections:2,rows:4});
   const before=SplineJunction.active.size;
   const hit=j.queryLaneMapping(0,1,2);assert.equal(hit.status,'mapped');assert.equal(hit.transfer.toLane,1);
   near(hit.transfer.fromOffset,3.5);near(hit.transfer.toOffset,2);
   assert.equal(j.queryLaneMapping(1,0,1).status,'unmapped');
   assert.equal(j.queryLaneMapping(1,0,0).transfer.toLane,2);
   hit.transfer.destinationLayout.laneWidth=123;near(j.queryLaneMapping(0,1,2).transfer.toOffset,2);
   links[1].laneWidth=6;near(j.queryLaneMapping(0,1,2).transfer.toOffset,3);
   j.laneMappings[2].toLane=0;assert.equal(j.queryLaneMapping(0,1,2).transfer.toLane,0);
   j.laneMappings.push(row(0,1,2,1));assert.equal(j.validateLaneMapping().status,'invalid');
   assert.match(j.queryLaneMapping(0,1,0).error,/Duplicate/);j.laneMappings.pop();
   const old=links[1].spline;links[1].spline=null;assert.equal(j.validateLaneMapping().status,'invalid');links[1].spline=old;
   links[1].laneCount=1;assert.equal(j.validateLaneMapping().status,'valid');
   links[0].laneCount=1;assert.equal(j.validateLaneMapping().status,'invalid');links[0].laneCount=3;links[1].laneCount=2;
   assert.equal(j.queryLaneMapping(0,1,NaN).status,'invalid');
   assert.equal(j.queryLaneMapping(0,0,0).status,'invalid');
   j.connections=[links[0],null,links[1]];assert.equal(j.validateLaneMapping().status,'invalid');j.connections=links;
   j.laneMappings=[];assert.equal(j.validateLaneMapping().status,'valid');assert.equal(j.queryLaneMapping(0,1,0).status,'unmapped');
   assert.equal(j.pick(0,'first').link,links[1]);assert.equal(j.node.events.length,0);assert.equal(SplineJunction.active.size,before);
   j.onDestroy();
   const panel=require('../dist/contributions/inspector/Junction');
   for(const field of ['enableLaneMapping','laneMappings'])assert(panel.template.includes('spl-field-'+field));
  }
  const junction=new SplineJunction();junction.node=new Node('Junction');
  const entry=new SplineJunctionLink();entry.spline=a;entry.positionMode=Mode.Distance;entry.distance=10;
  const exit=new SplineJunctionLink();exit.spline=b;exit.positionMode=Mode.SplineT;exit.progress=.5;
  junction.connections=[entry,exit];
  let reach=null,switchEvent=null;
  junction.onReach=[p=>reach=p];junction.onSwitch=[p=>switchEvent=p];junction.onEnable();
  anim.setCurrentSpline(a,0);anim.duration=10;anim.easing=Easing.Linear;anim.junctionMode=JunctionMode.FirstOther;
  anim.play();anim.update(6); // cross A at 10/20, then 1 second on B
  assert(reach&&switchEvent,'junction events triggered');
  near(reach.distance,10);near(reach.progress,.5);
  near(switchEvent.nextDistance,3);near(switchEvent.nextT,.5);
  assert.equal(anim.currentSpline,b);near(anim.currentDistance,4.2,1e-4);near(anim.target.worldPosition.x,104.2,1e-4);
  // Changing spline length should keep Distance marker at 10, now halfway->quarter etc.
  a.length=40;near(entry.getProgress(),.25);near(trigger.getProgress(),.25);
  // Local remains default; World length observes nonuniform world scale,
  // source/metric changes rebaseline, and unchanged polls reuse the cache.
  {
   const {SplineLengthMonitor,SplineLengthSpace}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const {buildWorldArcLength}=require(path.join(out,'Core','SplineWorldArcLength.js'));
   const reused=new Vec3();
   near(buildWorldArcLength(p=>{reused.x=p*8;return reused;},1,32).at(-1).distance,8);
   assert.throws(()=>buildWorldArcLength(()=>new Vec3(),1,32),/zero length/);
   near(buildWorldArcLength(()=>new Vec3(),1,32,true).at(-1).distance,0);
   const monitor=new SplineLengthMonitor();monitor.node=new Node('LengthMonitor');
   const node=new Node('LengthRoad');
   node.worldMatrix={m00:1,m01:0,m02:0,m03:0,m04:0,m05:1,m06:0,m07:0,m08:0,m09:0,m10:1,m11:0,m12:0,m13:0,m14:0,m15:1};
   let revision=0,reads=0,invalid=false;
   const source={node,length:10,segmentCount:1,samplesPerCurve:32,getRevision:()=>String(revision),
    evaluateWorldPosition:p=>{reads++;return new Vec3(invalid?NaN:6*p*node.worldMatrix.m00+node.worldMatrix.m12,8*p*node.worldMatrix.m05,0);}};
   monitor.spline=source;monitor.threshold=12;monitor.onEnable();
   assert.equal(monitor.lengthSpace,SplineLengthSpace.Local);near(monitor.currentLength,10);assert.equal(reads,0);
   const changes=[],above=[],below=[];
   monitor.AddOnChangedEvent(e=>changes.push(e));monitor.AddOnCrossAboveEvent(e=>above.push(e));monitor.AddOnCrossBelowEvent(e=>below.push(e));
   source.length=13;near(monitor.checkNow(),3);assert.equal(changes[0].space,SplineLengthSpace.Local);
   assert.equal(above.length,1);source.length=10;near(monitor.checkNow(),-3);assert.equal(below.length,1);
   monitor.setLengthSpace(SplineLengthSpace.World);near(monitor.currentLength,10);
   const firstReads=reads;for(let i=0;i<100;i++)assert.equal(monitor.checkNow(),0);assert.equal(reads,firstReads);
   node.worldMatrix.m00=2;node.worldMatrix.m05=.5;
   near(monitor.checkNow(),Math.hypot(12,4)-10);assert.equal(above.length,2);
   assert.equal(changes.at(-1).space,SplineLengthSpace.World);
   node.worldMatrix.m12=100;near(monitor.checkNow(),0);assert.equal(changes.length,3);
   node.worldMatrix.m00=node.worldMatrix.m05=0;
   near(monitor.checkNow(),-Math.hypot(12,4));near(monitor.currentLength,0);assert.equal(below.length,2);
   invalid=true;revision++;assert.equal(monitor.measureLength(),null);assert.equal(monitor.checkNow(),0);
   invalid=false;revision++;node.worldMatrix.m00=node.worldMatrix.m05=1;
   assert.equal(monitor.checkNow(),0,'recover with new baseline');near(monitor.currentLength,10);
   monitor.spline={...source,length:20,getRevision:()=> 'other',evaluateWorldPosition:p=>new Vec3(20*p,0,0)};
   assert.equal(monitor.checkNow(),0,'different source must rebaseline');near(monitor.currentLength,20);
   monitor.setLengthSpace(SplineLengthSpace.Local);assert.equal(monitor.checkNow(),0);
   assert.throws(()=>monitor.setLengthSpace(99),/space/);
   env.EDITOR_NOT_IN_PREVIEW=true;try{monitor.spline.length=21;near(monitor.checkNow(),1);assert.equal(changes.length,4);}finally{env.EDITOR_NOT_IN_PREVIEW=false;}
   monitor.onDisable();monitor.spline.length=22;monitor.onEnable();assert.equal(monitor.checkNow(),0);
   // A native serialized property write does not call setLengthSpace().
   // Reading currentLength must not consume or alter the event baseline.
   monitor.spline=source;source.length=10;monitor.lengthSpace=SplineLengthSpace.Local;
   monitor.reset();const beforeModeEvents=changes.length;
   node.worldMatrix.m00=2;node.worldMatrix.m05=.5;
   monitor.lengthSpace=SplineLengthSpace.World;
   near(monitor.measureLength(),Math.hypot(12,4));assert.equal(monitor.checkNow(),0);
   assert.equal(changes.length,beforeModeEvents);
   node.worldMatrix.m00=1;near(monitor.checkNow(),Math.hypot(6,4)-Math.hypot(12,4));
   assert.equal(changes.at(-1).space,SplineLengthSpace.World);
   monitor.lengthSpace=SplineLengthSpace.Local;near(monitor.currentLength,10);assert.equal(monitor.checkNow(),0);
   monitor.lengthSpace=99;assert.equal(monitor.measureLength(),null);assert.equal(monitor.checkNow(),0);
   monitor.lengthSpace=SplineLengthSpace.Local;assert.equal(monitor.checkNow(),0);
   const afterModeEvents=changes.length;
   const loaded=new SplineLengthMonitor();loaded.node=new Node('Loaded');loaded.spline=source;
   loaded.lengthSpace=SplineLengthSpace.World;loaded.onEnable();
   near(loaded.currentLength,Math.hypot(6,4));assert.equal(loaded.checkNow(),0);
   assert.equal(changes.length,afterModeEvents);loaded.onDestroy();
   const sourceText=fs.readFileSync(path.join(root,'assets/splines/Components/SplineLengthMonitor.ts'),'utf8');
   assert.match(sourceText,/@property\(\{type:Enum\(SplineLengthSpace\)[^\n]*lengthSpace:SplineLengthSpace=SplineLengthSpace.Local/);
   for(const dir of ['src','dist']){
    const inspector=fs.readFileSync(path.join(root,dir,'contributions/inspector/common.js'),'utf8');
    assert(inspector.includes("fields:['spline','lengthSpace','threshold','hysteresis','tolerance','autoCheck']"));
   }
   monitor.onDestroy();
  }
  // Length hysteresis: positive deadband latches on accepted samples only;
  // zero preserves legacy exact-threshold behavior. Config edits and invalid
  // samples rebaseline without fabricated crossing events.
  {
   const {SplineLengthMonitor,SplineLengthSpace}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const monitor=new SplineLengthMonitor();monitor.node=new Node('Hysteresis');
   const source={node:new Node('Length'),length:9};
   monitor.spline=source;monitor.threshold=10;monitor.hysteresis=1;monitor.onEnable();
   const up=[],down=[],changes=[];
   monitor.AddOnCrossAboveEvent(e=>up.push(e));monitor.AddOnCrossBelowEvent(e=>down.push(e));monitor.AddOnChangedEvent(e=>changes.push(e));
   const at=n=>{source.length=n;return monitor.checkNow();};
   for(const n of [9.9,10.1,9.9,10.5,10.998])at(n);
   assert.equal(up.length,0);assert.equal(down.length,0);
   at(11);assert.equal(up.length,1);assert.equal(up[0].lowerThreshold,9);assert.equal(up[0].upperThreshold,11);assert.equal(up[0].hysteresis,1);
   for(const n of [10,9.1,10.2,10.99,11.2,9.1])at(n);
   assert.equal(up.length,1);assert.equal(down.length,0);
   at(9);assert.equal(down.length,1);
   at(12);assert.equal(up.length,2);at(8);assert.equal(down.length,2);
   assert(changes.length>10,'ordinary changes remain active inside deadband');
   monitor.tolerance=.1;at(10.95);at(11.01);assert.equal(up.length,2,'crossing waits for accepted change');
   at(11.1);assert.equal(up.length,3);
   monitor.threshold=20;at(25);assert.equal(up.length,3,'configuration edit must not synthesize crossing');
   at(18);assert.equal(down.length,3);at(21);assert.equal(up.length,4);
   monitor.hysteresis=NaN;at(15);at(30);assert.equal(up.length,4);assert.equal(down.length,3);assert.equal(changes.at(-1).upperThreshold,null);
   monitor.hysteresis=2;at(23);assert.equal(up.length,4);at(18);assert.equal(down.length,4);
   at(NaN);at(30);assert.equal(up.length,4);at(18);assert.equal(down.length,5);
   monitor.threshold=1;monitor.hysteresis=2;at(4);assert.equal(up.length,4);
   at(0);assert.equal(down.length,6);assert.equal(down.at(-1).lowerThreshold,0);
   at(3);assert.equal(up.length,5);
   monitor.spline={node:new Node('Other'),length:0};assert.equal(monitor.checkNow(),0);
   monitor.spline.length=3;monitor.checkNow();assert.equal(up.length,6);
   monitor.onDisable();monitor.spline.length=0;monitor.onEnable();assert.equal(down.length,6);
   env.EDITOR_NOT_IN_PREVIEW=true;try{monitor.spline.length=3;monitor.checkNow();assert.equal(up.length,6);}finally{env.EDITOR_NOT_IN_PREVIEW=false;}
   monitor.spline.length=2;monitor.checkNow();assert.equal(up.length,6);
   monitor.spline.length=0;monitor.checkNow();assert.equal(down.length,7);
   monitor.spline=source;source.length=9;monitor.threshold=10;monitor.hysteresis=0;monitor.tolerance=.001;monitor.reset();
   at(10);assert.equal(up.length,7);at(9);assert.equal(down.length,7,'legacy equality behavior retained');
   at(11);at(10);assert.equal(up.length,8);assert.equal(down.length,8);
   monitor.onDestroy();
  }
  // Multiple authored thresholds: independent latches, authored dispatch
  // order, row identity under reorder, validation and callback isolation.
  {
   const {SplineLengthMonitor,SplineLengthThreshold,MAX_LENGTH_THRESHOLDS}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const monitor=new SplineLengthMonitor();monitor.node=new Node('MultiLength');
   const source={node:new Node('Road'),length:0};monitor.spline=source;monitor.threshold=10;
   const row=(id,threshold,hysteresis=0)=>Object.assign(new SplineLengthThreshold(),{id,threshold,hysteresis});
   const high=row('high',15,1),low=row('low',5,1),disabled=row('disabled',1);disabled.enabled=false;
   monitor.thresholds=[high,low,disabled];
   const events=[],native=[],primary=[];
   high.onCrossAbove=[e=>native.push(e.id)];low.onCrossAbove=[e=>native.push(e.id)];
   monitor.AddOnThresholdCrossEvent(e=>events.push([e.id,e.direction,e.index,e.threshold,e.delta]));
   monitor.AddOnCrossAboveEvent(e=>primary.push(e.current));monitor.onEnable();
   const at=n=>{source.length=n;return monitor.checkNow();};
   at(20);assert.deepEqual(events,[['high','above',0,15,20],['low','above',1,5,20]]);
   assert.deepEqual(native,['high','low']);assert.deepEqual(primary,[20]);
   at(14);assert.deepEqual(events.at(-1),['high','below',0,15,-6]);
   at(15.5);assert.equal(events.length,3);
   monitor.thresholds=[low,high,disabled];at(16);assert.deepEqual(events.at(-1),['high','above',1,15,.5]);
   at(4);assert.deepEqual(events.slice(-2).map(e=>e.slice(0,3)),[['low','below',0],['high','below',1]]);
   low.threshold=2;at(4);assert.equal(events.length,6,'edited row rebaselines without firing');
   at(1);assert.deepEqual(events.at(-1).slice(0,2),['low','below']);
   low.enabled=false;at(20);assert.deepEqual(events.at(-1).slice(0,2),['high','above']);
   low.enabled=true;at(20);assert.equal(events.length,8);
   at(0);assert.deepEqual(events.slice(-2).map(e=>e.slice(0,2)),[['low','below'],['high','below']]);
   const n=events.length;monitor.thresholds=[low,row('low',7)];at(30);assert.equal(events.length,n);
   monitor.thresholds=[low,high];at(30);assert.equal(events.length,n);
   at(0);assert.equal(events.length,n+2);
   const before=events.length;monitor.thresholds=Array.from({length:MAX_LENGTH_THRESHOLDS+1},(_,k)=>row(String(k),1));
   at(50);assert.equal(events.length,before);
   monitor.thresholds=[low,high];at(0);assert.equal(events.length,before);
   // Dispatch was prepared before callbacks. Removing the second row and
   // changing its handler during the first event does not alter this batch.
   low.onCrossAbove=[()=>{high.onCrossAbove=[];monitor.thresholds=[low];assert.equal(monitor.checkNow(),0);}];
   const nativeBefore=native.length;at(20);assert.deepEqual(events.slice(-2).map(e=>e[0]),['low','high']);
   assert.equal(native.length,nativeBefore+1);
   at(0);assert.equal(events.at(-1)[0],'low');
   const count=events.length;env.EDITOR_NOT_IN_PREVIEW=true;
   try{at(20);}finally{env.EDITOR_NOT_IN_PREVIEW=false;}
   assert.equal(events.length,count);at(0);assert.equal(events.length,count+1);
   at(NaN);at(20);assert.equal(events.length,count+1);
   monitor.onDisable();source.length=0;monitor.onEnable();at(20);assert.equal(events.length,count+2);
   monitor.onDestroy();
  }
  // Length ruler is a total-length diagnostic, never a follower coordinate.
  // Uses actual monitor metric, independent of threshold event state.
  {
   const {SplineLengthMonitor,SplineLengthThreshold,SplineLengthSpace}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const {buildLengthGuide}=require(path.join(out,'Editor','SplineLengthMonitorGizmos.js'));
   const row=(id,threshold,hysteresis=0)=>Object.assign(new SplineLengthThreshold(),{id,threshold,hysteresis});
   const a=row('long',20,2),b=row('short',4,6),disabled=row('off',1000);disabled.enabled=false;
   const plan=buildLengthGuide(10,10,1,[a,b,disabled]);
   assert.equal(plan.extent,22);near(plan.current,10/22);
   assert.deepEqual(plan.rows.map(r=>r.id),[null,'long','short']);
   near(plan.rows[1].upper,1);near(plan.rows[2].lower,0);
   assert.deepEqual(buildLengthGuide(0,0,0,[]),{extent:1,current:0,rows:[{id:null,threshold:0,lower:0,upper:0}]});
   assert.equal(buildLengthGuide(10,10,1,[a,row('long',8)]).rows.length,1);
   assert.equal(buildLengthGuide(10,10,1,Array.from({length:65},(_,j)=>row(String(j),1))).rows.length,1);
   assert.equal(buildLengthGuide(10,NaN,1,[a]).rows.length,1);
   assert.throws(()=>buildLengthGuide(NaN,10,1,[]));
   const monitor=new SplineLengthMonitor();monitor.node=new Node('Ruler');monitor.node.worldPosition=new Vec3(3,4,5);
   const sourceNode=new Node('RulerSource');
   sourceNode.worldMatrix={m00:2,m01:0,m02:0,m03:0,m04:0,m05:1,m06:0,m07:0,m08:0,m09:0,m10:1,m11:0,m12:0,m13:0,m14:0,m15:1};
   let reads=0,revision=0,invalid=false;
   const source={node:sourceNode,count:2,length:10,segmentCount:1,samplesPerCurve:32,getRevision:()=>String(revision),
    evaluateWorldPosition:p=>{reads++;return new Vec3(invalid?NaN:p*10*sourceNode.worldMatrix.m00,0,0);}};
   monitor.spline=source;monitor.threshold=10;monitor.hysteresis=1;monitor.thresholds=[a,b,disabled];monitor.onEnable();
   const prev=globalThis.Gizmos3D,draws=[],events=[];
   monitor.AddOnChangedEvent(e=>events.push(e));monitor.AddOnThresholdCrossEvent(e=>events.push(e));
   try{
    globalThis.Gizmos3D={beginColor(owner,color){assert.equal(owner,monitor.node);this.color=color;},
     drawLine(owner,a,b){draws.push({a,b,color:this.color});}};
    monitor.onDrawGizmosSelected();assert.equal(draws.length,0);
    monitor.showGizmos=true;monitor.onDrawGizmosSelected();
    assert.equal(draws.length,19);assert.equal(reads,0);
    near(draws[1].b.x,3+4*10/22);near(draws[1].b.y,4.36);
    assert.deepEqual(monitor.node.worldPosition,new Vec3(3,4,5));
    monitor.lengthSpace=SplineLengthSpace.World;draws.length=0;monitor.onDrawGizmosSelected();
    near(draws[1].b.x,3+4*20/22);assert(reads>0);const sampled=reads;
    for(let j=0;j<10;j++)monitor.onDrawGizmosSelected();assert.equal(reads,sampled);
    assert.equal(events.length,0);assert.equal(monitor.node.events.length,0);
    assert.equal(monitor.checkNow(),0,'draw must not consume metric-change baseline');
    sourceNode.worldMatrix.m00=2.5;
    monitor.onDrawGizmosSelected();near(monitor.checkNow(),5);assert(events.length>0,'draw must not consume length change');
    const count=draws.length;invalid=true;revision++;monitor.onDrawGizmosSelected();assert.equal(draws.length,count);
    invalid=false;revision++;monitor.enabled=false;monitor.onDrawGizmosSelected();assert.equal(draws.length,count);monitor.enabled=true;
    sourceNode.activeInHierarchy=false;monitor.onDrawGizmosSelected();assert.equal(draws.length,count);sourceNode.activeInHierarchy=true;
    monitor.node.worldPosition.x=NaN;monitor.onDrawGizmosSelected();assert.equal(draws.length,count);
    globalThis.Gizmos3D={drawLine:true};assert.doesNotThrow(()=>monitor.onDrawGizmosSelected());
   }finally{globalThis.Gizmos3D=prev;monitor.onDestroy();}
  }
  // Opt-in recorded hysteresis overlay is a runtime observation, not a
  // crossing predictor. Current geometry and recorded samples can differ.
  {
   const {SplineLengthMonitor,SplineLengthThreshold,MAX_LENGTH_THRESHOLDS}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const {buildLengthStateGuide}=require(path.join(out,'Editor','SplineLengthMonitorGizmos.js'));
   const monitor=new SplineLengthMonitor();monitor.node=new Node('StateRuler');monitor.node.worldPosition=new Vec3(0,0,0);
   const source={node:new Node('StateSource'),count:2,length:9};
   monitor.spline=source;monitor.threshold=10;monitor.hysteresis=1;monitor.showGizmos=true;monitor.autoCheck=false;
   const row=(id,threshold,hysteresis=0)=>Object.assign(new SplineLengthThreshold(),{id,threshold,hysteresis});
   const off=row('disabled',99);off.enabled=false;
   const zero=row('zero',10),high=row('high',12,1);
   monitor.thresholds=[off,zero,high];monitor.onEnable();
   source.length=10.5;monitor.checkNow();
   const d=monitor.getLengthDiagnostics();
   assert.equal(d.primary.sampleSide,'above');assert.equal(d.primary.latchedSide,'below');
   source.length=7;
   let plan=buildLengthStateGuide(7,10,1,monitor.thresholds,d);
   assert.equal(plan.guide.extent,13);near(plan.guide.current,7/13);near(plan.baseline,10.5/13);
   assert.deepEqual(plan.markers.map(m=>[m.row,m.side]),[[0,'below'],[1,null],[2,'below']]);
   for(const m of plan.markers)near(m.baseline,10.5/13);
   // Historical baseline beyond all current bands must extend the ruler.
   source.length=30;monitor.checkNow();source.length=5;
   plan=buildLengthStateGuide(5,10,1,monitor.thresholds,monitor.getLengthDiagnostics());
   assert.equal(plan.guide.extent,30);near(plan.guide.current,5/30);near(plan.baseline,1);
   assert.deepEqual(plan.markers.map(m=>m.side),['above',null,'above']);
   const old=globalThis.Gizmos3D,draws=[],events=[];
   monitor.AddOnChangedEvent(e=>events.push(e));monitor.AddOnCrossBelowEvent(e=>events.push(e));
   try{
    globalThis.Gizmos3D={beginColor(owner,color){this.color=color;},drawLine(owner,a,b){draws.push({a,b,color:this.color});}};
    const color=(r,g,b)=>draws.filter(x=>x.color.r===r&&x.color.g===g&&x.color.b===b);
    monitor.onDrawGizmosSelected();const baseCount=draws.length;
    assert.equal(monitor.showHysteresisState,false);assert.equal(color(70,220,235).length,0);
    monitor.showHysteresisState=true;draws.length=0;
    const before=monitor.getLengthDiagnostics();
    monitor.onDrawGizmosSelected();assert.equal(draws.length,baseCount+6);
    assert.equal(color(70,220,235).length,5);assert.equal(color(215,220,230).length,1);
    const cyan=color(70,220,235)[0];near(cyan.a.x,4);near(cyan.b.x,4);near(cyan.a.y,.47);
    near(draws[1].b.x,4*5/30);
    assert.deepEqual(monitor.getLengthDiagnostics(),before);assert.equal(events.length,0);
    // Pending edits hide only the changed marker. Invalid list hides its
    // additional markers, and edit mode retains the original ruler.
    monitor.threshold=11;draws.length=0;monitor.onDrawGizmosSelected();
    assert.equal(color(70,220,235).length,3);
    monitor.thresholds=[zero,row('zero',11)];draws.length=0;monitor.onDrawGizmosSelected();
    assert.equal(color(70,220,235).length,1);assert.equal(color(215,220,230).length,0);
    monitor.thresholds=[off,zero,high];monitor.threshold=10;
    env.EDITOR_NOT_IN_PREVIEW=true;
    try{draws.length=0;monitor.onDrawGizmosSelected();assert.equal(draws.length,baseCount);assert.equal(color(70,220,235).length,0);}
    finally{env.EDITOR_NOT_IN_PREVIEW=false;}
    near(monitor.checkNow(),-25);assert.equal(events.length,2);
    draws.length=0;monitor.onDrawGizmosSelected();assert.equal(color(245,120,145).length,4);
    monitor.thresholds=Array.from({length:MAX_LENGTH_THRESHOLDS},(_,i)=>row(String(i),10,1));
    monitor.reset();draws.length=0;monitor.onDrawGizmosSelected();
    assert.equal(draws.length,4+65*5+1+65*2);
    assert(draws.every(l=>[l.a.x,l.a.y,l.a.z,l.b.x,l.b.y,l.b.z].every(Number.isFinite)));
    monitor.onDisable();draws.length=0;monitor.onDrawGizmosSelected();assert.equal(color(70,220,235).length,0);
   }finally{globalThis.Gizmos3D=old;monitor.onDestroy();}
  }
  // A configuration edit below tolerance resets the crossing baseline only,
  // not the ordinary change baseline. Test both false positives and missed
  // crossings at zero hysteresis, including invalid config recovery.
  {
   const {SplineLengthMonitor,SplineLengthThreshold}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const monitor=new SplineLengthMonitor();monitor.node=new Node('ThresholdBaseline');
   const source={node:new Node('Source'),length:9.75};
   monitor.spline=source;monitor.threshold=20;monitor.tolerance=.5;
   const row=Object.assign(new SplineLengthThreshold(),{id:'mirror',threshold:20});
   monitor.thresholds=[row];
   const primary=[],extra=[],changes=[],serialized=[];
   monitor.AddOnCrossAboveEvent(e=>primary.push(['above',e.previous,e.current,e.delta]));
   monitor.AddOnCrossBelowEvent(e=>primary.push(['below',e.previous,e.current,e.delta]));
   monitor.onCrossAbove=[e=>serialized.push(['above',e.previous,e.current,e.delta])];
   monitor.onCrossBelow=[e=>serialized.push(['below',e.previous,e.current,e.delta])];
   monitor.AddOnThresholdCrossEvent(e=>extra.push([e.direction,e.previous,e.current,e.delta]));
   monitor.AddOnChangedEvent(e=>changes.push([e.previous,e.current,e.delta]));
   const at=n=>{source.length=n;return monitor.checkNow();};
   const configure=n=>{monitor.threshold=n;row.threshold=n;};
   const clear=()=>{primary.length=extra.length=changes.length=serialized.length=0;monitor.node.events.length=0;};
   monitor.onEnable();configure(10);
   assert.equal(at(10.125),0);
   near(at(10.5),.75);
   assert.deepEqual(primary,[],'no false above after rebaseline above');
   assert.deepEqual(extra,[]);
   assert.deepEqual(changes,[[9.75,10.5,.75]]);
   source.length=9.75;configure(20);monitor.reset();clear();configure(10);
   assert.equal(at(10.125),0);
   near(at(9.25),-.5);
   assert.deepEqual(primary,[['below',10.125,9.25,-.875]]);
   assert.deepEqual(extra,primary);assert.deepEqual(serialized,primary);
   assert.deepEqual(changes,[[9.75,9.25,-.5]]);
   const below=monitor.node.events.find(e=>e.name==='spline-length-below').payload;
   assert.deepEqual([below.previous,below.current,below.delta],[10.125,9.25,-.875]);
   source.length=10.25;configure(20);monitor.reset();clear();configure(10);
   assert.equal(at(9.875),0);
   near(at(10.75),.5);
   assert.deepEqual(primary,[['above',9.875,10.75,.875]]);
   assert.deepEqual(extra,primary);
   assert.deepEqual(changes,[[10.25,10.75,.5]]);
   source.length=10.25;configure(20);monitor.reset();clear();configure(10);
   assert.equal(at(9.875),0);
   near(at(9.5),-.75);
   assert.deepEqual(primary,[],'no false below after rebaseline below');
   assert.deepEqual(extra,[]);
   source.length=9.75;configure(NaN);monitor.reset();clear();configure(10);
   assert.equal(at(10.125),0);near(at(9.25),-.5);
   assert.deepEqual(primary,[['below',10.125,9.25,-.875]]);
   assert.deepEqual(extra,primary);
   // Positive band, clamped lower edge: changing tolerance cannot cause a
   // crossing from an unchanged threshold baseline even if ordinary delta
   // has not been consumed.
   source.length=.25;configure(10);monitor.reset();clear();
   monitor.hysteresis=row.hysteresis=1;configure(0);
   assert.equal(at(0),0);monitor.tolerance=.125;
   near(at(0),-.25);assert.deepEqual(primary,[]);assert.deepEqual(extra,[]);
   near(at(2),2);near(at(0),-2);
   assert.deepEqual(primary,[['below',2,0,-2]]);assert.deepEqual(extra,primary);
   monitor.onDestroy();
  }
  // Read-only Length Monitor diagnostics: inspect recorded baselines without
  // reading geometry or changing the next crossing. Positive-band latch and
  // zero-band sample relation are distinct.
  {
   const {SplineLengthMonitor,SplineLengthThreshold,SplineLengthSpace,MAX_LENGTH_THRESHOLDS}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const monitor=new SplineLengthMonitor();monitor.node=new Node('LengthDiagnostics');
   let length=9,reads=0;
   const source={node:new Node('Source'),get length(){reads++;return length;},
    getRevision(){throw Error('diagnostics must not query revision');}};
   const row=(id,threshold,hysteresis=0)=>Object.assign(new SplineLengthThreshold(),{id,threshold,hysteresis});
   const a=row('band',10,1),b=row('zero',10),off=row('off',4);off.enabled=false;
   monitor.spline=source;monitor.threshold=10;monitor.hysteresis=1;monitor.thresholds=[a,b,off];monitor.autoCheck=false;
   const events=[];monitor.AddOnCrossAboveEvent(e=>events.push('primary above'));
   monitor.AddOnThresholdCrossEvent(e=>events.push(e.id+' '+e.direction));
   assert.equal(monitor.getLengthDiagnostics().baselineStatus,'pending');
   assert.equal(reads,0);
   monitor.onEnable();
   let d=monitor.getLengthDiagnostics();
   assert.equal(d.baselineStatus,'ready');assert.equal(d.lengthBaseline,9);
   assert.equal(d.autoCheck,false);assert.equal(d.space,SplineLengthSpace.Local);
   assert.deepEqual(d.primary,{id:null,index:null,status:'ready',threshold:10,hysteresis:1,lowerThreshold:9,upperThreshold:11,
    baselineLength:9,latchedSide:'below',sampleSide:'below'});
   assert.deepEqual(d.thresholds.map(r=>[r.id,r.index,r.status,r.latchedSide,r.sampleSide]),[
    ['band',0,'ready','below','below'],['zero',1,'ready',null,'below'],['off',2,'disabled',null,null]]);
   const validate=require('../dist/SplineLengthDiagnostics').validateLengthDiagnostics;
   assert.deepEqual(validate(d),d);
   const readBefore=reads;length=10.5;
   for(let i=0;i<256;i++)assert.deepEqual(monitor.getLengthDiagnostics(),d);
   assert.equal(reads,readBefore);assert.equal(events.length,0);
   near(monitor.checkNow(),1.5);assert.deepEqual(events,['zero above']);
   d=monitor.getLengthDiagnostics();
   assert.equal(d.primary.latchedSide,'below');assert.equal(d.primary.sampleSide,'above');
   assert.equal(d.primary.baselineLength,10.5);assert.equal(d.thresholds[1].latchedSide,null);
   assert.deepEqual(validate(d),d);
   d.primary.threshold=999;d.thresholds[0].id='bad';d.thresholds.pop();
   assert.equal(monitor.getLengthDiagnostics().primary.threshold,10);assert.equal(monitor.getLengthDiagnostics().thresholds.length,3);
   length=11;near(monitor.checkNow(),.5);assert.deepEqual(events,['zero above','primary above','band above']);
   monitor.thresholds=[b,a,off];d=monitor.getLengthDiagnostics();
   assert.equal(d.thresholds[1].index,1);assert.equal(d.thresholds[1].latchedSide,'above');
   a.threshold=12;assert.equal(monitor.getLengthDiagnostics().thresholds[1].status,'pending');
   assert.equal(monitor.getLengthDiagnostics().thresholds[1].baselineLength,null);
   monitor.threshold=12;assert.equal(monitor.getLengthDiagnostics().primary.status,'pending');
   assert.equal(monitor.checkNow(),0);assert.equal(monitor.getLengthDiagnostics().primary.baselineLength,11);
   assert.equal(monitor.getLengthDiagnostics().thresholds[1].latchedSide,'below');
   off.enabled=true;assert.equal(monitor.getLengthDiagnostics().thresholds[2].status,'pending');
   monitor.checkNow();assert.equal(monitor.getLengthDiagnostics().thresholds[2].status,'ready');
   monitor.thresholds=[a,row('band',2)];d=monitor.getLengthDiagnostics();
   assert.equal(d.additionalStatus,'invalid');assert.deepEqual(d.thresholds,[]);assert.equal(d.primary.status,'ready');
   assert.deepEqual(validate(d),d);
   monitor.checkNow();monitor.thresholds=[a];assert.equal(monitor.getLengthDiagnostics().thresholds[0].status,'pending');
   monitor.threshold=NaN;d=monitor.getLengthDiagnostics();assert.equal(d.primary.status,'invalid');
   assert.equal(d.primary.threshold,null);assert.equal(d.primary.baselineLength,null);
   monitor.threshold=10;monitor.hysteresis=0;monitor.tolerance=NaN;monitor.checkNow();
   d=monitor.getLengthDiagnostics();assert.equal(d.effectiveTolerance,.001);assert.equal(d.primary.latchedSide,null);
   length=10;monitor.checkNow();assert.equal(monitor.getLengthDiagnostics().primary.sampleSide,'equal');
   monitor.lengthSpace=SplineLengthSpace.World;d=monitor.getLengthDiagnostics();
   assert.equal(d.baselineStatus,'pending');assert.equal(d.lengthBaseline,null);assert.equal(d.primary.status,'pending');
   monitor.lengthSpace=99;assert.equal(monitor.getLengthDiagnostics().space,null);
   assert.equal(monitor.getLengthDiagnostics().baselineStatus,'unavailable');
   monitor.lengthSpace=SplineLengthSpace.Local;
   monitor.spline={node:new Node('New'),length:3};assert.equal(monitor.getLengthDiagnostics().baselineStatus,'pending');
   monitor.checkNow();assert.equal(monitor.getLengthDiagnostics().lengthBaseline,3);
   monitor.spline.enabled=false;assert.equal(monitor.getLengthDiagnostics().baselineStatus,'unavailable');
   monitor.spline.enabled=true;monitor.enabled=false;assert.equal(monitor.getLengthDiagnostics().baselineStatus,'inactive');
   monitor.enabled=true;monitor.onDisable();assert.equal(monitor.getLengthDiagnostics().baselineStatus,'pending');
   monitor.thresholds=Array.from({length:MAX_LENGTH_THRESHOLDS},(_,i)=>row(String(i),i));
   monitor.onEnable();d=monitor.getLengthDiagnostics();assert.equal(d.thresholds.length,MAX_LENGTH_THRESHOLDS);
   assert.equal(d.thresholds.at(-1).index,63);assert.deepEqual(validate(d),d);
   monitor.thresholds.push(row('overflow',1));assert.equal(monitor.getLengthDiagnostics().additionalStatus,'invalid');
   monitor.thresholds.pop();monitor.onDestroy();assert.equal(monitor.getLengthDiagnostics().lengthBaseline,null);
   assert.equal(monitor.getLengthDiagnostics().primary.status,'pending');
  }
  // LM02 integration: use the real monitor, world arc sampler and event
  // dispatch with the installed V30 configuration. The straight source and
  // affine matrix are independent analytic mocks, not native Creator.
  {
   assert.equal(env.EDITOR_NOT_IN_PREVIEW,false,'LM02 requires Play Mode');
   const {SplineLengthMonitor,SplineLengthThreshold,SplineLengthSpace}=require(path.join(out,'Components','SplineLengthMonitor.js'));
   const fixture=JSON.parse(fs.readFileSync(path.join(root,'examples/installable/LengthMonitor/PortableLengthMonitorV30.json'),'utf8'));
   const record=fixture.roots[0].components[0],settings=record.settings;
   const node=new Node('LM02 source');
   node.worldMatrix={m00:1,m01:0,m02:0,m03:0,m04:0,m05:1,m06:0,m07:0,m08:0,m09:0,m10:1,m11:0,m12:0,m13:0,m14:0,m15:1};
   let reads=0;
   const source={node,count:2,length:10,segmentCount:1,samplesPerCurve:32,getRevision:()=> 'fixed',
    evaluateWorldPosition:p=>{reads++;return new Vec3(6*p*node.worldMatrix.m00,8*p*node.worldMatrix.m05,0);}};
   const make=space=>{
    const monitor=new SplineLengthMonitor();monitor.node=new Node('LM02 '+space);
    Object.assign(monitor,settings,{spline:source,lengthSpace:space,autoCheck:false});
    monitor.thresholds=record.arrays.thresholds.map(row=>Object.assign(new SplineLengthThreshold(),row));
    const typed=[],serialized=[];
    const capture=(id,direction,e)=>({id,direction,current:e.current,previous:e.previous,delta:e.delta,space:e.space,lower:e.lowerThreshold,upper:e.upperThreshold});
    monitor.AddOnCrossAboveEvent(e=>typed.push(capture('primary','above',e)));
    monitor.AddOnCrossBelowEvent(e=>typed.push(capture('primary','below',e)));
    monitor.AddOnThresholdCrossEvent(e=>typed.push(capture(e.id,e.direction,e)));
    monitor.onCrossAbove=[e=>serialized.push(capture('primary','above',e))];
    monitor.onCrossBelow=[e=>serialized.push(capture('primary','below',e))];
    for(const row of monitor.thresholds){
     row.onCrossAbove=[e=>serialized.push(capture(row.id,'above',e))];
     row.onCrossBelow=[e=>serialized.push(capture(row.id,'below',e))];
    }
    monitor.onEnable();
    return {monitor,typed,serialized,capture};
   };
   const local=make(SplineLengthSpace.Local),world=make(SplineLengthSpace.World);
   // Same real monitor instance feeds Scene IPC, Inspector formatter and
   // registered Gizmos drawer. Only Cocos Node/matrix/backend are mocks.
   const {validateLengthDiagnostics,formatLengthDiagnostics}=require('../dist/SplineLengthDiagnostics');
   const lengthPanel=require('../dist/contributions/inspector/LengthMonitor');
   const scene=require('../dist/scene').methods;
   const oldDirector=cc.director,oldJs=cc.js,oldGizmos=globalThis.Gizmos3D;
   const draws=[];
   for(const {monitor} of [local,world]){
    monitor.node.children=[];monitor.node.components=[monitor];
    monitor.showGizmos=true;monitor.showHysteresisState=true;
   }
   cc.director={getScene:()=>({uuid:'LM02 scene',children:[local.monitor.node,world.monitor.node]})};
   cc.js={getClassName:c=>c instanceof SplineLengthMonitor?'Splines.SplineLengthMonitor':'unknown'};
   globalThis.Gizmos3D={beginColor(owner,color){this.color=color;},drawLine(owner,a,b){draws.push({owner,a,b,color:this.color});}};
   try{
   const steps=[
    [1,1,[]],[2,.5,[]],[2.2,.5,['primary:above']],[2,.5,[]],[1.8,.5,[]],
    [1.6,.5,['primary:below']],[3,.5,['primary:above','high:above']],
    [.5,.5,['primary:below','low:below','high:below']],[1,1,['low:above']],
   ];
   const bands={primary:[11,13],low:[7.5,8.5],high:[15,17]};
   // Explicit independent oracle, not the runtime threshold algorithm.
   const latchOracle=[
    ['below','above','below'],['below','above','below'],['above','above','below'],
    ['above','above','below'],['above','above','below'],['below','above','below'],
    ['above','above','above'],['below','below','below'],['below','above','below'],
   ];
   const rgb=(line,r,g,b)=>line.color.r===r&&line.color.g===g&&line.color.b===b;
   const verifyObservation=(monitor,measured,baseline,latches)=>{
    const eventCount=monitor.node.events.length,readCount=reads;
    const diagnostics=monitor.getLengthDiagnostics();
    const result=scene.queryLengthRuntimeDiagnostics(monitor.node.uuid);
    assert.deepEqual(result,{ok:true,diagnostics});
    assert.deepEqual(validateLengthDiagnostics(result.diagnostics),diagnostics);
    assert.equal(reads,readCount,'diagnostics and Scene query must not read geometry');
    const formatted=lengthPanel.formatLengthDiagnostics(result.diagnostics);
    assert.equal(formatted,formatLengthDiagnostics(diagnostics));
    assert(formatted.includes('Length baseline: '+String(diagnostics.lengthBaseline)));
    const rows=[diagnostics.primary,...diagnostics.thresholds];
    assert.equal(diagnostics.baselineStatus,'ready');near(diagnostics.lengthBaseline,baseline);
    assert.deepEqual(rows.map(r=>r.latchedSide),latches);
    for(const [i,r] of rows.entries()){
     assert.equal(r.status,'ready');near(r.baselineLength,baseline);
     assert.equal(r.sampleSide,r.baselineLength===r.threshold?'equal':r.baselineLength>r.threshold?'above':'below');
     assert(formatted.includes('Sample: '+r.sampleSide+' · Latch: '+latches[i]));
    }
    draws.length=0;monitor.onDrawGizmosSelected();
    assert.equal(reads,readCount,'ruler must reuse the measured world arc cache');
    assert.equal(draws.length,26,'three positive-band rows plus baseline and six chevron strokes');
    assert(draws.every(l=>l.owner===monitor.node&&[l.a.x,l.a.y,l.a.z,l.b.x,l.b.y,l.b.z].every(Number.isFinite)));
    const extent=Math.max(measured,baseline,17),x=4*baseline/extent;
    near(draws[1].b.x,4*measured/extent);
    const baselineTick=draws.find(l=>rgb(l,70,220,235)&&Math.abs(l.a.y-.47)<1e-6);
    assert(baselineTick);near(baselineTick.a.x,x);near(baselineTick.b.x,x);
    for(let i=0;i<3;i++){
     const y=.1-i*.24,above=latches[i]==='above';
     const color=above?[70,220,235]:[245,120,145];
     const tip=above?y-.105:y-.17,edge=above?y-.17:y-.105;
     const strokes=draws.filter(l=>rgb(l,...color)&&
       ((Math.abs(l.a.y-edge)<1e-6&&Math.abs(l.b.y-tip)<1e-6)||
        (Math.abs(l.a.y-tip)<1e-6&&Math.abs(l.b.y-edge)<1e-6)));
     assert.equal(strokes.length,2,'row '+i+' latch shape/color');
     near(strokes[0].b.x,x);near(strokes[1].a.x,x);
    }
    assert.deepEqual(monitor.getLengthDiagnostics(),diagnostics,'read and draw do not change baseline');
    assert.equal(monitor.node.events.length,eventCount);
   };
   let previous=10,previousLatches=latchOracle[0],stepIndex=0;
   for(const [x,y,expected] of steps){
    node.worldMatrix.m00=x;node.worldMatrix.m05=y;
    const length=Math.hypot(6*x,8*y),before=world.typed.length,eventStart=world.monitor.node.events.length;
    near(local.monitor.measureLength(),10);near(world.monitor.measureLength(),length);
    const afterMeasure=reads;
    verifyObservation(local.monitor,10,10,latchOracle[0]);
    verifyObservation(world.monitor,length,previous,previousLatches);
    assert.equal(world.typed.length,before,'pre-check observations do not consume crossings');
    assert.equal(local.monitor.checkNow(),0);
    near(world.monitor.checkNow(),length-previous);
    assert.equal(reads,afterMeasure,'read-only measurement and check share cached world arc');
    const actual=world.typed.slice(before);
    assert.deepEqual(actual.map(e=>e.id+':'+e.direction),expected);
    assert.deepEqual(world.serialized.slice(before),actual,'EventHandler parity');
    const nodeCross=world.monitor.node.events.slice(eventStart).flatMap(({name,payload:e})=>{
     if(name==='spline-length-above'||name==='spline-length-below')return [world.capture('primary',name.endsWith('above')?'above':'below',e)];
     if(name==='spline-length-threshold-cross')return [world.capture(e.id,e.direction,e)];
     return [];
    });
    assert.deepEqual(nodeCross,actual,'Node event parity and dispatch order');
    for(const e of actual){
     near(e.current,length);near(e.delta,length-e.previous);
     assert.equal(e.space,SplineLengthSpace.World);
     assert.deepEqual([e.lower,e.upper],bands[e.id]);
     if(e.id==='primary')near(e.previous,previous);
    }
    assert.equal(world.monitor.checkNow(),0,'duplicate poll cannot emit a crossing');
    assert.equal(world.typed.length,before+expected.length);
    verifyObservation(world.monitor,length,length,latchOracle[stepIndex]);
    verifyObservation(local.monitor,10,10,latchOracle[0]);
    assert.equal(world.typed.length,before+expected.length);
    previous=length;previousLatches=latchOracle[stepIndex++];
   }
   assert.equal(world.typed.length,8);assert.equal(stepIndex,9);
   // A config change leaves a recorded ordinary baseline, but hides only
   // the pending row marker until the real runtime check processes it.
   world.monitor.threshold=13;
   const pending=scene.queryLengthRuntimeDiagnostics(world.monitor.node.uuid);
   assert.equal(pending.ok,true);assert.equal(pending.diagnostics.primary.status,'pending');
   assert.match(lengthPanel.formatLengthDiagnostics(pending.diagnostics),/Primary · pending/);
   draws.length=0;world.monitor.onDrawGizmosSelected();assert.equal(draws.length,24);
   assert.equal(world.typed.length,8);
   world.monitor.threshold=12;
   // An invalid additional list is suppressed by both views, not the primary.
   const originalRows=world.monitor.thresholds;
   world.monitor.thresholds=[originalRows[0],originalRows[0]];
   const invalid=scene.queryLengthRuntimeDiagnostics(world.monitor.node.uuid);
   assert.equal(invalid.ok,true);assert.equal(invalid.diagnostics.additionalStatus,'invalid');
   assert.match(lengthPanel.formatLengthDiagnostics(invalid.diagnostics),/invalid list/);
   draws.length=0;world.monitor.onDrawGizmosSelected();assert.equal(draws.length,12);
   world.monitor.thresholds=originalRows;
   assert.equal(world.typed.length,8);
   assert.deepEqual(local.typed,[]);assert.deepEqual(local.serialized,[]);assert.deepEqual(local.monitor.node.events,[]);
   // A source change in Edit Mode updates baseline without gameplay dispatch.
   const n=world.monitor.node.events.length;
   env.EDITOR_NOT_IN_PREVIEW=true;
   try{
    assert.equal(scene.queryLengthRuntimeDiagnostics(world.monitor.node.uuid).ok,false);
    node.worldMatrix.m00=3;near(world.monitor.checkNow(),Math.hypot(18,8)-10);
    draws.length=0;world.monitor.onDrawGizmosSelected();
    assert.equal(draws.length,19,'Edit Mode shows ordinary ruler only');
   }
   finally{env.EDITOR_NOT_IN_PREVIEW=false;}
   assert.equal(world.typed.length,8);assert.equal(world.monitor.node.events.length,n);
   assert.equal(world.monitor.checkNow(),0,'Editor baseline already consumed');
   world.monitor.onDisable();node.worldMatrix.m00=1;world.monitor.onEnable();
   assert.equal(world.monitor.checkNow(),0,'re-enable baselines without dispatch');
   assert.equal(world.typed.length,8);
   }finally{cc.director=oldDirector;cc.js=oldJs;globalThis.Gizmos3D=oldGizmos;local.monitor.onDestroy();world.monitor.onDestroy();}
  }
  // Bounded Projector uses the actual Container range method, never falls
  // back to a global hit on invalid ranges, and rebaselines proximity on
  // policy/source changes without fabricating enter/exit.
  {
   const {SplineProjector}=require(path.join(out,'Components','SplineProjector.js'));
   const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
   const p=new SplineProjector();p.node=new Node('RangeProjector');
   const source=new Node('RangeSource'),target=new Node('RangeTarget');target.worldPosition=new Vec3(99,0,0);
   p.sourceNode=source;p.projectedNode=target;p.notifyOnProject=true;p.enterExitRadius=2;
   let globals=0,ranges=0,requested=0;
   const spline={node:new Node('RangeRoad'),count:2,closed:false,length:10,distanceAtT:t=>10*t,
    evaluateWorldPositionAtT:t=>new Vec3(10*t,0,0),
    projectWorld(w){globals++;return {t:w.x/10,progress:w.x/10,distance:w.x,worldPosition:new Vec3(w.x,0,0),squaredDistance:w.y*w.y};},
    projectWorldInRange(w,a,b,n){ranges++;requested=n;return SplineContainer.prototype.projectWorldInRange.call(this,w,a,b,n);}};
   p.spline=spline;source.worldPosition=new Vec3(8,0,0);
   const events=[],serial=[];
   p.AddOnProjectEvent(e=>events.push('project'));p.AddOnEnterEvent(e=>events.push('enter'));p.AddOnExitEvent(e=>events.push('exit'));
   p.onEnter=[e=>serial.push('enter')];p.onExit=[e=>serial.push('exit')];
   assert.equal(p.useProjectionRange,false);near(p.projectNow().t,.8);assert.equal(globals,1);
   p.useProjectionRange=true;p.rangeStartT=.2;p.rangeEndT=.4;
   near(p.projectNow().t,.4);near(p.lastProjection.separation,4);assert.deepEqual(events,['project','project']);
   source.worldPosition=new Vec3(5,0,0);near(p.projectNow().separation,1);assert.deepEqual(events.slice(-2),['enter','project']);
   source.worldPosition=new Vec3(9,0,0);near(p.projectNow().separation,5);assert.deepEqual(events.slice(-2),['exit','project']);
   assert.deepEqual(serial,['enter','exit']);assert.equal(globals,1);
   const before=events.length;
   p.rangeStartT=.9;p.rangeEndT=.1;assert.equal(p.projectNow(),null);assert.equal(p.lastProjection,null);
   assert.equal(events.length,before);assert.equal(globals,1);
   spline.closed=true;near(p.projectNow().t,.9);assert.equal(events.length,before+1);
   p.rangeStartT=.3;p.rangeEndT=.3;near(p.projectNow().t,.3);
   p.samples=100000;p.projectNow();assert.equal(requested,1024);
   p.samples=NaN;assert.equal(p.projectNow(),null);p.samples=128;
   const range=spline.projectWorldInRange;
   spline.projectWorldInRange=()=>{throw Error('bad geometry');};assert.equal(p.projectNow(),null);
   spline.projectWorldInRange=()=>({t:.7,progress:.7,distance:7,worldPosition:new Vec3(7,0,0),squaredDistance:0});
   assert.equal(p.projectNow(),null);spline.projectWorldInRange=range;
   p.rangeStartT=.2;p.rangeEndT=.4;source.worldPosition=new Vec3(3,0,0);p.projectNow();
   const prior=p.lastProjection,count=events.length,old=globalThis.Gizmos3D,draws=[];
   try{
    globalThis.Gizmos3D={drawLine(owner,a,b){draws.push({a,b});},drawSphere(owner,point){draws.push({point});}};
    source.worldPosition=new Vec3(9,0,0);p.onDrawGizmosSelected();
    assert.equal(draws.length,2);near(draws[0].b.x,4);assert.equal(p.lastProjection,prior);assert.equal(events.length,count);
    p.rangeEndT=NaN;p.onDrawGizmosSelected();assert.equal(draws.length,2);
    p.rangeEndT=.4;p.projectNow();assert.deepEqual(events.slice(-2),['exit','project']);
   }finally{globalThis.Gizmos3D=old;}
   // Placement and preview restore with minimal deterministic frame mocks.
   const qm=Quat.multiply,vt=Vec3.transformQuat;
   Quat.multiply=out=>out;Vec3.transformQuat=(out,v)=>Object.assign(out,v);
   spline.evaluateRotation=()=>new Quat();
   try{
    p.snapToSpline=true;p.splineOffset=new Vec3(0,2,0);p.projectNow();near(target.worldPosition.x,4);near(target.worldPosition.y,2);
    target.worldPosition=new Vec3(99,0,0);p.previewInEditor=true;env.EDITOR_NOT_IN_PREVIEW=true;
    const n=events.length;p.projectNow();near(target.worldPosition.x,4);assert.equal(events.length,n);
    p.rangeEndT=NaN;assert.equal(p.projectNow(),null);near(target.worldPosition.x,99);
   }finally{env.EDITOR_NOT_IN_PREVIEW=false;Quat.multiply=qm;Vec3.transformQuat=vt;}
   p.snapToSpline=false;p.rangeEndT=.4;p.useProjectionRange=false;p.projectNow();assert.equal(globals,2);
   assert(ranges>0);p.onDestroy();
   const panel=require('../dist/contributions/inspector/Projector');
   for(const field of ['useProjectionRange','rangeStartT','rangeEndT'])assert(panel.template.includes('spl-field-'+field));
  }
  // Continuous tracking: bounded moving geometric window, independent of
  // mutable event payloads and read-only Gizmos. No automatic global fallback.
  {
   const {projectionTrackingWindow:window}=require(path.join(out,'Core','SplineProjectionMath.js'));
   const {SplineProjector}=require(path.join(out,'Components','SplineProjector.js'));
   const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
   assert.deepEqual(window(0,.1,false),{startT:0,endT:.1});
   assert.deepEqual(window(1,.1,false),{startT:.9,endT:1});
   assert.deepEqual(window(.5,.5,true),{startT:0,endT:1});
   near(window(.98,.05,true).endT,.03);near(window(.02,.05,true).startT,.97);
   for(const args of [[NaN,.1,false],[.5,0,false],[.5,.51,true],[-1,.1,true]])
    assert.throws(()=>window(...args),/tracking window/);
   const p=new SplineProjector();p.node=new Node('TrackingProjector');p.sourceNode=new Node('TrackingSource');
   let fail=false,globalCalls=0,windows=[];
   const line=t=>new Vec3(10*t,0,0),circle=t=>new Vec3(Math.cos(2*Math.PI*t),Math.sin(2*Math.PI*t),0);
   const figure=t=>new Vec3(Math.sin(2*Math.PI*t),Math.sin(4*Math.PI*t),0);
   let curve=figure;
   const spline={node:new Node('TrackingRoad'),count:2,closed:false,reversed:false,length:10,distanceAtT:t=>10*t,
    evaluateWorldPositionAtT:t=>curve(t),projectWorld(){globalCalls++;return {t:0,progress:0,distance:0,worldPosition:new Vec3(),squaredDistance:0};},
    projectWorldInRange(w,a,b,n){windows.push([a,b]);if(fail)throw Error('invalid geometry');return SplineContainer.prototype.projectWorldInRange.call(this,w,a,b,n);}};
   p.spline=spline;p.continuousTracking=true;p.trackingSeedT=.45;p.trackingHalfWidthT=.08;
   p.useProjectionRange=true;p.rangeStartT=.8;p.rangeEndT=.9;p.notifyOnProject=true;
   const events=[];p.AddOnProjectEvent(e=>events.push(e.t));
   const at=t=>{p.sourceNode.worldPosition=curve(t);return p.projectNow();};
   for(const t of [.45,.48,.5,.52,.55])near(at(t).t,t,1e-6);
   assert.equal(globalCalls,0);assert.equal(events.length,5);
   near(windows[0][0],.37);near(windows[0][1],.53);
   // Mutating lastProjection cannot move the internal tracking anchor.
   p.lastProjection.t=.99;
   p.sourceNode.worldPosition=curve(.58);
   const before=events.length;
   const old=globalThis.Gizmos3D,draws=[];
   try{
    globalThis.Gizmos3D={drawLine(owner,a,b){draws.push(b);},drawSphere(){}};
    for(let j=0;j<3;j++)p.onDrawGizmosSelected();
    assert.equal(draws.length,3);assert.equal(events.length,before);
    for(const q of draws)near(q.x,curve(.58).x,1e-5);
    near(windows.at(-1)[0],.47,1e-6);
    fail=true;assert.equal(p.projectNow(),null);assert.equal(p.lastProjection,null);
    assert.equal(events.length,before);fail=false;
    near(p.projectNow().t,.58,1e-6);near(windows.at(-1)[0],.47,1e-6);
    // Changed config reseeds, even on a different valid branch.
    p.trackingSeedT=.1;near(at(.1).t,.1,1e-6);
    p.trackingSeedT=.45;near(at(.45).t,.45,1e-6);
    p.resetProjectionTracking();assert.equal(p.lastProjection,null);
    near(at(.51).t,.51,1e-6);near(windows.at(-1)[0],.37);
    // Closed seam in both directions, with topology context reset.
    curve=circle;spline.closed=true;p.trackingSeedT=.96;p.trackingHalfWidthT=.08;
    for(const t of [.96,.99,.02,.05,.99,.96])near(at(t).t,t,1e-6);
    assert(windows.some(([a,b])=>a>b));
    // Same source/geometry context keeps T; count/reversal or source
    // identity changes reseed. Open windows clamp at endpoints.
    curve=line;spline.closed=false;p.trackingSeedT=.2;p.trackingHalfWidthT=.1;
    near(at(.29).t,.29,1e-6);near(at(.38).t,.38,1e-6);
    spline.reversed=true;near(at(.2).t,.2,1e-6);
    near(at(.29).t,.29,1e-6);spline.count=3;near(at(.2).t,.2,1e-6);
    near(at(.29).t,.29,1e-6);p.sourceNode=new Node('Other');near(at(.2).t,.2,1e-6);
    p.trackingHalfWidthT=NaN;const n=events.length;assert.equal(at(.2),null);assert.equal(events.length,n);
    p.trackingHalfWidthT=.1;near(at(.2).t,.2,1e-6);
    p.onDisable();assert.equal(p.lastProjection,null);near(at(.2).t,.2,1e-6);
    env.EDITOR_NOT_IN_PREVIEW=true;
    try{const k=events.length;near(at(.29).t,.29,1e-6);assert.equal(events.length,k);}
    finally{env.EDITOR_NOT_IN_PREVIEW=false;}
    near(at(.2).t,.2,1e-6);near(windows.at(-1)[0],.1,1e-6);
    p.continuousTracking=false;p.useProjectionRange=false;p.projectNow();assert.equal(globalCalls,1);
   }finally{globalThis.Gizmos3D=old;p.onDestroy();}
   const panel=require('../dist/contributions/inspector/Projector');
   for(const field of ['continuousTracking','trackingSeedT','trackingHalfWidthT'])assert(panel.template.includes('spl-field-'+field));
  }
  // Tracking loss and bounded reacquisition: the local window remains
  // anchored when a hit is too far; only explicit opt-in may search all T.
  {
   const {SplineProjector}=require(path.join(out,'Components','SplineProjector.js'));
   const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
   const p=new SplineProjector();p.node=new Node('LossProjector');p.sourceNode=new Node('LossSource');
   const target=new Node('LossMarker');p.projectedNode=target;
   const queries=[],events=[],serial=[];
   let failLocal=false,failFull=false,globalCalls=0;
   const spline={node:new Node('LossRoad'),count:2,closed:false,reversed:false,length:16,distanceAtT:t=>16*t,
    evaluateWorldPositionAtT:t=>new Vec3(16*t,0,0),evaluateRotation:()=>new Quat(),
    projectWorld(){globalCalls++;throw Error('Legacy global projection must not run');},
    projectWorldInRange(w,a,b,n){const full=a===0&&b===1;queries.push([a,b,n]);
     if(full?failFull:failLocal)throw Error('bad geometry');
     return SplineContainer.prototype.projectWorldInRange.call(this,w,a,b,n);}};
   p.spline=spline;p.continuousTracking=true;p.trackingSeedT=.25;p.trackingHalfWidthT=.125;
   p.notifyOnProject=true;p.enterExitRadius=.5;
   p.AddOnProjectEvent(e=>events.push('project'));p.AddOnEnterEvent(e=>events.push('enter'));p.AddOnExitEvent(e=>events.push('exit'));
   p.onProject=[()=>serial.push('project')];p.onEnter=[()=>serial.push('enter')];p.onExit=[()=>serial.push('exit')];
   const at=(x,y=0)=>{p.sourceNode.worldPosition=new Vec3(x,y,0);return p.projectNow();};
   const fullCount=()=>queries.filter(q=>q[0]===0&&q[1]===1).length;
   assert.equal(p.trackingMaxSeparation,0);assert.equal(p.trackingAutoReacquire,false);
   assert.equal(p.lastTrackingOutcome,'idle');near(at(4).t,.25);
   // Default threshold zero preserves the old edge-clamping behavior.
   near(at(12).t,.375);assert.equal(p.lastTrackingOutcome,'tracked');assert.equal(fullCount(),0);
   p.resetProjectionTracking();assert.equal(p.lastTrackingOutcome,'idle');
   p.trackingMaxSeparation=1;near(at(4,1).separation,1);assert.equal(p.lastTrackingOutcome,'tracked');
   const qm=Quat.multiply,vt=Vec3.transformQuat;
   Quat.multiply=out=>out;Vec3.transformQuat=(out,v)=>Object.assign(out,v);
   const old=globalThis.Gizmos3D,draws=[];
   try{
    p.snapToSpline=true;near(at(4).t,.25);near(target.worldPosition.x,4);
    const n=events.length,nodeCount=p.node.events.length;
    assert.equal(at(12),null);assert.equal(p.lastTrackingOutcome,'lost');assert.equal(p.lastProjection,null);
    assert.equal(at(12),null);near(target.worldPosition.x,4);
    assert.equal(events.length,n);assert.equal(p.node.events.length,nodeCount);assert.equal(fullCount(),0);
    near(queries.at(-1)[0],.125);near(queries.at(-1)[1],.375);
    // Read-only candidate and Gizmos use the same policy but cannot commit it.
    p.trackingAutoReacquire=true;
    globalThis.Gizmos3D={drawLine(owner,a,b){draws.push(b);},drawSphere(){}};
    p.onDrawGizmosSelected();assert.equal(draws.length,1);near(draws[0].x,12,1e-5);
    assert.equal(p.lastTrackingOutcome,'lost');assert.equal(p.lastProjection,null);
    assert.equal(events.length,n);near(target.worldPosition.x,4);
    const b=fullCount();near(at(12).t,.75,1e-6);
    assert.equal(fullCount(),b+1);assert.equal(p.lastTrackingOutcome,'reacquired');
    near(target.worldPosition.x,12,1e-5);assert.deepEqual(events.slice(n),['project']);
    near(at(13).t,.8125,1e-6);assert.equal(p.lastTrackingOutcome,'tracked');
    assert.equal(fullCount(),b+1);
    // Same-tick reacquisition suppresses fake proximity transitions.
    near(at(13,.75).separation,.75,1e-6);assert.equal(events.at(-2),'exit');
    const beforeJump=events.length;near(at(2).t,.125,1e-6);
    assert.equal(p.lastTrackingOutcome,'reacquired');assert.deepEqual(events.slice(beforeJump),['project']);
    const beforeLoss=events.length,fullBefore=fullCount();
    assert.equal(at(15,3),null);assert.equal(p.lastTrackingOutcome,'lost');
    assert.equal(fullCount(),fullBefore+1);assert.equal(events.length,beforeLoss);near(target.worldPosition.x,2,1e-5);
    // Malformed local geometry is not distance loss; no whole-spline query.
    failLocal=true;const f0=fullCount();assert.equal(at(12),null);assert.equal(p.lastTrackingOutcome,'invalid');
    assert.equal(fullCount(),f0);failLocal=false;failFull=true;
    assert.equal(at(12),null);assert.equal(p.lastTrackingOutcome,'invalid');assert.equal(fullCount(),f0+1);
    failFull=false;near(at(2).t,.125,1e-6);assert.equal(p.lastTrackingOutcome,'tracked');
    // Turning fallback off retains normal local recovery and same anchor.
    p.trackingAutoReacquire=false;assert.equal(at(14),null);near(at(2).t,.125,1e-6);
    p.trackingMaxSeparation=NaN;const badCount=queries.length;
    assert.equal(at(2),null);assert.equal(p.lastTrackingOutcome,'invalid');assert.equal(queries.length,badCount);
    p.trackingMaxSeparation=1;p.trackingAutoReacquire=true;p.trackingSeedT=.5;p.trackingHalfWidthT=.5;
    const fullWindow=fullCount();assert.equal(at(8,2),null);assert.equal(p.lastTrackingOutcome,'lost');
    assert.equal(fullCount(),fullWindow+1,'no duplicate whole-spline fallback');
    p.trackingHalfWidthT=.125;p.trackingSeedT=.25;p.trackingMaxSeparation=0;
    const disabledFull=fullCount();near(at(12).t,.375);assert.equal(fullCount(),disabledFull);
    assert.equal(globalCalls,0);assert.deepEqual(serial,events);
    p.onDisable();assert.equal(p.lastTrackingOutcome,'idle');assert.equal(p.lastProjection,null);
   }finally{globalThis.Gizmos3D=old;Quat.multiply=qm;Vec3.transformQuat=vt;p.onDestroy();}
   const panel=require('../dist/contributions/inspector/Projector');
   for(const field of ['trackingMaxSeparation','trackingAutoReacquire'])assert(panel.template.includes('spl-field-'+field));
  }
  // Positioner uses the shared checked projection policy. Read-only
  // getProgress/Gizmos must not advance the follow tracking anchor.
  {
   const {SplinePositioner}=require(path.join(out,'Components','SplinePositioner.js'));
   const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
   const p=new SplinePositioner();p.node=new Node('FollowPositioner');p.target=new Node('FollowMarker');
   p.followTarget=new Node('FollowSource');p.alignToSpline=false;
   const q=[],spline={node:new Node('FollowRoad'),count:2,closed:false,reversed:false,length:16,
    distanceAtT:t=>16*t,evaluateWorldPositionAtT:t=>new Vec3(16*t,0,0),
    evaluateWorldPosition:t=>new Vec3(16*t,0,0),evaluateRotation:()=>new Quat(),getRevision:()=> 'fixed',
    projectWorld(w){q.push('global');const t=w.x/16;return {t,progress:t,distance:w.x,worldPosition:new Vec3(w.x,0,0),squaredDistance:w.y*w.y};},
    projectWorldInRange(w,a,b,n){q.push([a,b,n]);return SplineContainer.prototype.projectWorldInRange.call(this,w,a,b,n);}};
   p.spline=spline;p.followDistance=1;
   const qm=Quat.multiply,vt=Vec3.transformQuat,old=globalThis.Gizmos3D,draws=[];
   Quat.multiply=out=>out;Vec3.transformQuat=(out,v)=>Object.assign(out,v);
   const source=(x,y=0)=>{p.followTarget.worldPosition=new Vec3(x,y,0);};
   try{
    source(12);assert(p.applyPosition());near(p.target.worldPosition.x,13);assert.deepEqual(q,['global']);
    p.useProjectionRange=true;p.rangeStartT=.125;p.rangeEndT=.375;assert(p.applyPosition());near(p.target.worldPosition.x,7);
    p.rangeEndT=NaN;assert.equal(p.applyPosition(),false);near(p.target.worldPosition.x,7);
    assert(Number.isNaN(p.getProgress()));
    p.continuousTracking=true;p.trackingSeedT=.25;p.trackingHalfWidthT=.125;p.trackingMaxSeparation=1;
    source(4);assert(p.applyPosition());near(p.target.worldPosition.x,5);assert.equal(p.lastTrackingOutcome,'tracked');
    source(12);assert.equal(p.applyPosition(),false);assert.equal(p.lastTrackingOutcome,'lost');near(p.target.worldPosition.x,5);
    p.trackingAutoReacquire=true;globalThis.Gizmos3D={drawSphere(owner,v){draws.push(v);}};
    near(p.getProgress(),13/16,1e-6);p.onDrawGizmosSelected();near(draws[0].x,13,1e-5);
    assert.equal(p.lastTrackingOutcome,'lost');near(p.target.worldPosition.x,5);
    assert(p.applyPosition());assert.equal(p.lastTrackingOutcome,'reacquired');near(p.target.worldPosition.x,13,1e-5);
    source(13);assert(p.applyPosition());assert.equal(p.lastTrackingOutcome,'tracked');near(p.target.worldPosition.x,14,1e-5);
    near(q.at(-1)[0],.625,1e-6);
    p.followDistance=NaN;assert.equal(p.applyPosition(),false);near(p.target.worldPosition.x,14,1e-5);
    p.followDistance=1;p.followTarget.isValid=false;assert.equal(p.applyPosition(),false);near(p.target.worldPosition.x,14,1e-5);
    p.followTarget.isValid=true;
    p.resetProjectionTracking();assert.equal(p.lastTrackingOutcome,'idle');
    source(4);assert(p.applyPosition());near(p.target.worldPosition.x,5);
    // The tracking anchor is the un-offset projection, never placement T.
    source(5);assert(p.applyPosition());near(q.at(-1)[0],.125);near(p.target.worldPosition.x,6,1e-5);
    // Editor restores the original pose on loss without changing the policy.
    env.EDITOR_NOT_IN_PREVIEW=true;p.previewInEditor=true;p.trackingAutoReacquire=false;
    p.target.worldPosition=new Vec3(99,0,0);source(4);assert(p.preview());near(p.target.worldPosition.x,5);
    source(15);assert.equal(p.preview(),false);near(p.target.worldPosition.x,99);
    assert.equal(p.lastTrackingOutcome,'lost');
    env.EDITOR_NOT_IN_PREVIEW=false;p.onDisable();assert.equal(p.lastTrackingOutcome,'idle');
    p.followTarget=null;p.positionMode=Mode.NormalizedDistance;p.progress=.5;assert(p.applyPosition());near(p.target.worldPosition.x,8);
   }finally{env.EDITOR_NOT_IN_PREVIEW=false;Quat.multiply=qm;Vec3.transformQuat=vt;globalThis.Gizmos3D=old;p.onDestroy();}
   const panel=require('../dist/contributions/inspector/Positioner');
   for(const field of ['projectionSamples','useProjectionRange','rangeStartT','rangeEndT','continuousTracking','trackingSeedT','trackingHalfWidthT','trackingMaxSeparation','trackingAutoReacquire'])assert(panel.template.includes('spl-field-'+field));
  }
  // Shared projection guide: bounded seam split, no tracking mutation.
  {
   const {SplineProjector}=require(path.join(out,'Components','SplineProjector.js'));
   const {SplinePositioner}=require(path.join(out,'Components','SplinePositioner.js'));
   const {drawProjectionSearchWindow}=require(path.join(out,'Editor','SplineGizmoUtils.js'));
   const p=new SplineProjector();p.node=new Node('GuideProjector');
   const s=new SplinePositioner();s.node=new Node('GuidePositioner');s.followTarget=p.node;
   const visited=[],lines=[],spheres=[],old=globalThis.Gizmos3D;
   const spline={node:new Node('GuideRoad'),count:2,closed:true,reversed:false,length:1,
    evaluateWorldPositionAtT(t){visited.push(t);return new Vec3(t,0,0);},
    projectWorldInRange(){throw Error('No valid hit');}};
   for(const c of [p,s]){c.spline=spline;c.continuousTracking=true;c.trackingSeedT=.95;c.trackingHalfWidthT=.1;}
   try{
    globalThis.Gizmos3D={drawLine(owner,a,b){lines.push([a,b]);},drawSphere(owner,a){spheres.push(a);}};
    const w=p.getProjectionSearchWindow();assert.deepEqual(s.getProjectionSearchWindow(),w);
    near(w.startT,.85);near(w.endT,.05);near(w.anchorT,.95);
    assert.equal(visited.length,0);
    drawProjectionSearchWindow(p.node,spline,w);
    assert.equal(lines.length,64);assert.equal(spheres.length,5);
    assert(visited.every(t=>t>=w.startT||t<=w.endT));
    assert(lines.every(([a,b])=>Math.abs(b.x-a.x)<.01));
    assert.equal(p.lastTrackingOutcome,'idle');assert.equal(s.lastTrackingOutcome,'idle');
    assert.deepEqual(p.getProjectionSearchWindow(),w);
    lines.length=spheres.length=visited.length=0;
    p.continuousTracking=false;p.useProjectionRange=true;p.rangeStartT=.3;p.rangeEndT=.3;
    drawProjectionSearchWindow(p.node,spline,p.getProjectionSearchWindow());
    assert.equal(lines.length,0);assert.equal(spheres.length,1);near(spheres[0].x,.3);
    assert.equal(p.showProjectionRangeGizmos,false);p.showProjectionRangeGizmos=true;
    p.onDrawGizmosSelected();assert.equal(spheres.length,2);
    s.showProjectionRangeGizmos=true;lines.length=spheres.length=0;
    s.onDrawGizmosSelected();assert.equal(lines.length,64);assert.equal(spheres.length,5);
    s.followTarget=null;assert.equal(s.getProjectionSearchWindow(),null);
    p.rangeStartT=NaN;assert.equal(p.getProjectionSearchWindow(),null);
   }finally{globalThis.Gizmos3D=old;p.onDestroy();s.onDestroy();}
  }
  // Selected tracking decision guide: red rejected local candidate,
  // violet reacquisition, green follow-offset connector; no commits.
  {
   const {SplineProjector}=require(path.join(out,'Components','SplineProjector.js'));
   const {SplinePositioner}=require(path.join(out,'Components','SplinePositioner.js'));
   const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
   const p=new SplineProjector();p.node=new Node('DecisionProjector');
   const s=new SplinePositioner();s.node=new Node('DecisionPositioner');s.followTarget=p.node;
   const q=[],draws=[],old=globalThis.Gizmos3D;
   let fail=false;
   const spline={node:new Node('DecisionRoad'),count:2,closed:false,reversed:false,length:16,
    distanceAtT:t=>16*t,evaluateWorldPositionAtT:t=>new Vec3(16*t,0,0),
    evaluateWorldPosition:t=>new Vec3(16*t,0,0),
    projectWorldInRange(w,a,b,n){q.push([a,b]);if(fail)throw Error('invalid geometry');return SplineContainer.prototype.projectWorldInRange.call(this,w,a,b,n);}};
   for(const c of [p,s]){c.spline=spline;c.continuousTracking=true;c.trackingSeedT=.25;c.trackingHalfWidthT=.125;
    c.trackingMaxSeparation=1;c.showProjectionRangeGizmos=true;}
   p.node.worldPosition=new Vec3(12,0,0);s.followDistance=1;
   const rgb=(l,r,g,b)=>l.color.r===r&&l.color.g===g&&l.color.b===b;
   try{
    globalThis.Gizmos3D={beginColor(owner,color){this.color=color;},drawLine(owner,a,b){draws.push({a,b,color:this.color});},drawSphere(){}};
    for(const c of [p,s]){
     draws.length=q.length=0;c.onDrawGizmosSelected();assert.equal(q.length,1);
     const red=draws.filter(l=>rgb(l,245,95,115));assert.equal(red.length,1);near(red[0].a.x,12);near(red[0].b.x,6);
     assert.equal(c.lastTrackingOutcome,'idle');near(c.getProjectionSearchWindow().anchorT,.25);
     c.trackingAutoReacquire=true;draws.length=q.length=0;c.onDrawGizmosSelected();assert.equal(q.length,2);
     const violet=draws.filter(l=>rgb(l,195,120,255));assert.equal(violet.length,1);near(violet[0].b.x,12,1e-5);
     assert.equal(c.lastTrackingOutcome,'idle');near(c.getProjectionSearchWindow().anchorT,.25);
     const offset=draws.filter(l=>rgb(l,87,235,190));assert.equal(offset.length,c===s?1:0);
     if(c===s){near(offset[0].a.x,12,1e-5);near(offset[0].b.x,13,1e-5);}
     fail=true;draws.length=q.length=0;c.onDrawGizmosSelected();assert.equal(q.length,1);
     assert.equal(draws.length,32,'only local window when invalid');fail=false;
    }
    assert.equal(p.lastProjection,null);assert.equal(p.node.events.length,0);
    near(p.projectNow().t,.75,1e-6);assert.equal(p.lastTrackingOutcome,'reacquired');
    near(p.getProjectionSearchWindow().anchorT,.75,1e-6);
   }finally{globalThis.Gizmos3D=old;p.onDestroy();s.onDestroy();}
  }
  // PT integration: parse the shipped V31 fixture, restore references with
  // the real interop binder, run real Projector/Positioner and Bezier/arc math.
  // Only the engine Node/TRS/frame layer is mocked; independent polyline oracle.
  {
   const {SplineProjector}=require(path.join(out,'Components','SplineProjector.js'));
   const {SplinePositioner}=require(path.join(out,'Components','SplinePositioner.js'));
   const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
   const interop=require('../src/SplineJsonInterop');
   const fixture=interop.parseSplineAuthoringGroupJSON(fs.readFileSync(path.join(root,'examples/installable/Projection/PortableProjectionV31.json'),'utf8'));
   const row=fixture.roots[0],auth=row.authoring,points=auth.knots.map(k=>k.localTransform.position);
   const vec=a=>new Vec3(...a),plain=a=>math.v(...a);
   const lut=math.buildArcLUT(auth.knots.map(k=>({position:plain(k.localTransform.position),
      tangentIn:plain(k.tangentIn),tangentOut:plain(k.tangentOut),mode:k.mode,tension:k.tension})),auth.closed,auth.samplesPerCurve);
   const lens=points.slice(1).map((p,i)=>Math.hypot(...p.map((v,j)=>v-points[i][j])));
   const total=lens.reduce((a,b)=>a+b,0);near(lut.total,total);
   const pointAt=t=>{const i=Math.min(2,Math.floor(t*3)),u=t*3-i;return vec(points[i].map((a,j)=>a+(points[i+1][j]-a)*u));};
   const distanceAt=t=>{const i=Math.min(2,Math.floor(t*3));return lens.slice(0,i).reduce((a,b)=>a+b,0)+lens[i]*(t*3-i);};
   const atDistance=d=>{let i=0;d=Math.max(0,Math.min(total,d));while(i<2&&d>lens[i])d-=lens[i++];return pointAt((i+d/lens[i])/3);};
   const nearVec=(a,b,eps=1e-4)=>{near(a.x,b.x,eps);near(a.y,b.y,eps);near(a.z,b.z,eps);};
   const fromMath=p=>new Vec3(p.x,p.y,p.z);
   const nodes=[new Node(row.name),...row.children.map(n=>new Node(n.name))];
   const queries=[];
   const spline={node:nodes[0],count:auth.knots.length,closed:auth.closed,reversed:auth.reversed,length:lut.total,
    distanceAtT:t=>math.distanceAtParameter(lut,t),evaluateWorldPositionAtT:t=>fromMath(math.sample(lut.knots,auth.closed,t).position),
    evaluateWorldPosition:p=>fromMath(math.sampleNormalizedDistance(lut,p).position),evaluateRotation:()=>new Quat(),
    projectWorld(){throw Error('Unexpected legacy global projection');},
    projectWorldInRange(w,a,b,n){queries.push([a,b]);return SplineContainer.prototype.projectWorldInRange.call(this,w,a,b,n);}};
   const p=new SplineProjector(),f=new SplinePositioner();
   p.node=f.node=nodes[0];nodes[0].components=[p,f];
   const classOf=c=>c===p?'Splines.SplineProjector':c===f?'Splines.SplinePositioner':'unknown';
   for(const c of [p,f]){
    const record=row.components.find(r=>r.type===classOf(c));c.spline=spline;c.enabled=record.enabled;
    for(const [key,value] of Object.entries(record.settings))c[key]=typeof value==='object'?new Vec3(value.x,value.y,value.z):value;
    for(const [field,index] of Object.entries(record.nodeBindings))if(index!==null)
     assert(interop.restorePortableSplineReference(nodes[0],nodes[index],record.type,classOf,field));
   }
   assert.equal(p.sourceNode,f.followTarget);assert.notEqual(p.projectedNode,f.target);
   assert.equal(p.projectedNode,nodes[2]);assert.equal(f.target,nodes[3]);
   p.notifyOnProject=true;
   const events=[];p.AddOnProjectEvent(e=>events.push(e.t));
   const qm=Quat.multiply,vt=Vec3.transformQuat,old=globalThis.Gizmos3D;
   Quat.multiply=out=>out;Vec3.transformQuat=(out,v)=>Object.assign(out,v);
   const steps=[[.12,false,'tracked'],[1/6,false,'tracked'],[.2,false,'tracked'],[.95,false,'lost'],[.95,true,'reacquired'],[.9,true,'tracked'],[.85,true,'tracked']];
   let previous=.12,accepted=0;
   try{
    globalThis.Gizmos3D={beginColor(){},drawLine(){},drawSphere(){}};
    for(const [t,reacquire,expected] of steps){
     const world=pointAt(t);nearVec(spline.evaluateWorldPositionAtT(t),world);
     nodes[1].setWorldPosition(world);p.trackingAutoReacquire=f.trackingAutoReacquire=reacquire;
     const pp=nodes[2].worldPosition.clone(),fp=nodes[3].worldPosition.clone(),n=events.length;
     const beforeP=p.lastTrackingOutcome,beforeF=f.lastTrackingOutcome;
     const windows=[p.getProjectionSearchWindow(),f.getProjectionSearchWindow()];
     for(const w of windows)near(w.anchorT,previous,1e-5);
     // Inspect before committing: same decision and no mutation or extra fallback.
     queries.length=0;const pd=p.queryTrackingDecision(spline,nodes[1],world),fd=f.queryFollowProjectionGuide();
     assert.equal(pd.outcome,expected);assert.equal(fd.decision.outcome,expected);
     assert.equal(queries.length,expected==='reacquired'?4:2);
     p.onDrawGizmosSelected();f.onDrawGizmosSelected();
     assert.equal(events.length,n);assert.equal(p.lastTrackingOutcome,beforeP);assert.equal(f.lastTrackingOutcome,beforeF);
     assert.deepEqual(p.getProjectionSearchWindow(),windows[0]);assert.deepEqual(f.getProjectionSearchWindow(),windows[1]);
     nearVec(nodes[2].worldPosition,pp);nearVec(nodes[3].worldPosition,fp);
     queries.length=0;const hit=p.projectNow(),ok=f.applyPosition();
     assert.equal(p.lastTrackingOutcome,expected);assert.equal(f.lastTrackingOutcome,expected);
     assert.equal(queries.length,expected==='reacquired'?4:2);
     if(expected==='lost'){
      assert.equal(hit,null);assert.equal(ok,false);assert.equal(p.lastProjection,null);
      assert.equal(events.length,n);nearVec(nodes[2].worldPosition,pp);nearVec(nodes[3].worldPosition,fp);
     }else{
      assert(hit&&ok);near(hit.t,t,1e-6);near(hit.distance,distanceAt(t),1e-4);
      nearVec(nodes[2].worldPosition,world);nearVec(nodes[3].worldPosition,atDistance(distanceAt(t)+1));
      assert.equal(events.length,++accepted);previous=t;
     }
     for(const c of [p,f])near(c.getProjectionSearchWindow().anchorT,previous,1e-5);
    }
    assert.equal(accepted,6);assert.equal(nodes[0].events.filter(e=>e.name==='spline-project').length,6);
    p.resetProjectionTracking();f.resetProjectionTracking();
    for(const c of [p,f]){assert.equal(c.lastTrackingOutcome,'idle');near(c.getProjectionSearchWindow().anchorT,.12);}
   }finally{globalThis.Gizmos3D=old;Quat.multiply=qm;Vec3.transformQuat=vt;p.onDestroy();f.onDestroy();}
  }
  // Editor preview uses distance and does not dispatch gameplay events.
  env.EDITOR_NOT_IN_PREVIEW=true;
  const scrubbing=new SplineAnimate();scrubbing.node=new Node('Scrubber');scrubbing.target=new Node('PreviewCar');scrubbing.spline=a;
  scrubbing.alignToSpline=false;scrubbing.previewInEditor=true;
  scrubbing.previewPositionMode=Mode.Distance;scrubbing.previewDistance=16;
  scrubbing.onEnable();near(scrubbing.target.worldPosition.x,8); // 16 / new length 40 * 20 world units
  scrubbing.previewPositionMode=Mode.SplineT;scrubbing.previewProgress=.5;scrubbing.update(0);
  near(scrubbing.target.worldPosition.x,5);
  scrubbing.previewInEditor=false;scrubbing.update(0);
  near(scrubbing.target.worldPosition.x,0);
  // Shared editor backend is resolved on demand, rejects non-callable
  // members and preserves the receiver. No import-time backend snapshot.
  {
   const {getGizmoBackend,finiteGizmoPoint,copyGizmoPoint,activeGizmoSpline,validGizmoProgress}=require(path.join(out,'Editor','SplineGizmoUtils.js'));
   const prior=globalThis.Gizmos3D;
   try{
    globalThis.Gizmos3D=null;assert.equal(getGizmoBackend('3D',['drawLine']),null);
    globalThis.Gizmos3D={drawLine:true};assert.equal(getGizmoBackend('3D',['drawLine']),null);
    const backend={drawLine(){assert.equal(this,backend);}};
    globalThis.Gizmos3D=backend;const g=getGizmoBackend('3D',['drawLine']);assert.equal(g,backend);g.drawLine();
    globalThis.Gizmos3D={drawSphere(){}};assert.equal(getGizmoBackend('3D',['drawLine']),null);
    assert(finiteGizmoPoint(new Vec3(1,2,3)));assert(!finiteGizmoPoint(null));assert(!finiteGizmoPoint(new Vec3(Infinity,0,0)));
    const v=new Vec3(1,2,3),copy=copyGizmoPoint(v);assert.deepEqual(copy,v);assert.notEqual(copy,v);
    assert(activeGizmoSpline(a));assert(!activeGizmoSpline({...a,count:NaN}));assert(!activeGizmoSpline({...a,enabled:false}));
    for(const n of [0,.5,1])assert(validGizmoProgress(n));
    for(const n of [-1,2,NaN,Infinity])assert(!validGizmoProgress(n));
   }finally{globalThis.Gizmos3D=prior;}
  }
  // Selected-only Positioner/Projector drawers must not call gameplay
  // placement or projection APIs. Test real registered hooks through the
  // Gizmos decorator mock, including detached coordinates and invalid data.
  const {SplinePositioner}=require(path.join(out,'Components','SplinePositioner.js'));
  const {SplineProjector}=require(path.join(out,'Components','SplineProjector.js'));
  const positioner=new SplinePositioner();positioner.node=new Node('Positioner');
  const projector=new SplineProjector();projector.node=new Node('Projector');
  const target=new Node('Target');target.worldPosition=new Vec3(9,4,3);
  const origin=new Node('ProjectionSource');origin.worldPosition=new Vec3(3,5,7);
  const hit=new Vec3(3,0,0),center=new Vec3(5,0,0);let projections=0,requestedSamples=0;
  const road={node:new Node('GuideRoad'),count:2,length:20,distanceAtT:t=>20*t*t,
   evaluateWorldPosition:p=>{near(p,.25);return center;},
   projectWorld:(p,samples)=>{projections++;requestedSamples=samples;near(p.x,3);return {worldPosition:hit};}};
  positioner.spline=road;positioner.target=target;positioner.positionMode=Mode.SplineT;positioner.progress=.5;
  projector.spline=road;projector.sourceNode=origin;projector.projectedNode=target;
  projector.snapToSpline=true;projector.notifyOnProject=true;projector.previewInEditor=true;
  positioner.applyPosition=positioner.preview=()=>{throw Error('Drawer invoked placement');};
  projector.projectNow=()=>{throw Error('Drawer invoked projection gameplay');};
  const prior=globalThis.Gizmos3D,draws=[];
  try{
   globalThis.Gizmos3D={beginColor:(owner,color)=>draws.push({owner,color}),
    drawLine:(owner,a,b)=>draws.push({owner,a,b}),drawSphere:(owner,p,size)=>draws.push({owner,p,size})};
   positioner.onDrawGizmosSelected();projector.onDrawGizmosSelected();
   assert.equal(draws.length,5);assert.equal(draws[0].owner,positioner.node);
   assert.equal(draws[1].size,.13);assert.deepEqual(draws[1].p,center);assert.notEqual(draws[1].p,center);
   assert.equal(draws[2].owner,projector.node);assert.equal(draws[3].owner,projector.node);
   assert.deepEqual(draws[3].a,origin.worldPosition);assert.notEqual(draws[3].a,origin.worldPosition);
   assert.deepEqual(draws[3].b,hit);assert.notEqual(draws[3].b,hit);
   assert.equal(draws[4].size,.14);assert.equal(projections,1);assert.equal(requestedSamples,128);
   assert.equal(projector.lastProjection,null);
   assert.deepEqual(target.worldPosition,new Vec3(9,4,3));assert.equal(projector.node.events.length,0);
   projector.samples=100000;projector.onDrawGizmosSelected();assert.equal(requestedSamples,1024);
   const count=draws.length;
   road.enabled=false;positioner.onDrawGizmosSelected();projector.onDrawGizmosSelected();
   road.enabled=true;origin.isValid=false;projector.onDrawGizmosSelected();origin.isValid=true;
   projector.samples=NaN;projector.onDrawGizmosSelected();projector.samples=128;
   hit.x=NaN;projector.onDrawGizmosSelected();hit.x=3;
   center.x=NaN;positioner.onDrawGizmosSelected();center.x=5;
   positioner.enabled=false;positioner.onDrawGizmosSelected();positioner.enabled=true;
   projector.node.activeInHierarchy=false;projector.onDrawGizmosSelected();projector.node.activeInHierarchy=true;
   road.projectWorld=()=>{throw Error('stale geometry');};assert.doesNotThrow(()=>projector.onDrawGizmosSelected());
   assert.equal(draws.length,count);
   globalThis.Gizmos3D=null;assert.doesNotThrow(()=>positioner.onDrawGizmosSelected());assert.doesNotThrow(()=>projector.onDrawGizmosSelected());
  }finally{globalThis.Gizmos3D=prior;}
  // Registered Junction/Trigger marker drawers retain XY circles and
  // world-space spheres for XZ/3D, without events, admission or registry writes.
  {
   const old3=globalThis.Gizmos3D,old2=globalThis.Gizmos2D,draws=[];
   const api=kind=>({beginColor:(owner,color)=>draws.push({kind,owner,color}),
    drawLine:(owner,a,b)=>draws.push({kind,owner,a,b}),
    drawCircle:(owner,p,r)=>draws.push({kind,owner,p,r}),
    drawSphere:(owner,p,r)=>draws.push({kind,owner,p,r})});
   const marker=new SplineTrigger();marker.node=new Node('Marker');marker.node.worldPosition=new Vec3(1,2,3);
   const joint=new SplineJunction();joint.node=new Node('Joint');
   const xy={node:new Node('XY'),count:2,dimension:1,length:20,distanceAtT:t=>20*t*t,evaluateWorldPosition:p=>new Vec3(p*20,2,0)};
   const xz={...xy,node:new Node('XZ'),dimension:2,evaluateWorldPosition:p=>new Vec3(p*20,0,3)};
   const link=s=>{const l=new SplineJunctionLink();l.spline=s;l.positionMode=Mode.Distance;l.distance=5;return l;};
   const links=[link(xy),link(xz)];joint.connections=links;
   marker.spline=xy;marker.positionMode=Mode.SplineT;marker.progress=.5;
   const triggerCount=SplineTrigger.active.size,junctionCount=SplineJunction.active.size;
   marker.fire=()=>{throw Error('Gizmo dispatched trigger');};
   joint.reaches=joint.switched=joint.pick=()=>{throw Error('Gizmo dispatched junction');};
   try{
    globalThis.Gizmos2D=api('2D');globalThis.Gizmos3D=api('3D');
    marker.onDrawGizmosSelected();joint.onDrawGizmosSelected();
    assert.equal(draws.length,9);
    assert.equal(draws[1].kind,'2D');assert.equal(draws[1].r,8);near(draws[1].p.x,5);
    assert.equal(draws[4].kind,'2D');assert.equal(draws[7].kind,'3D');assert.equal(draws[7].r,.16);
    assert.equal(draws[7].p.z,3);
    assert.notEqual(draws[2].a,marker.node.worldPosition);
    assert.deepEqual(marker.node.worldPosition,new Vec3(1,2,3));
    assert.equal(marker.node.events.length,0);assert.equal(joint.node.events.length,0);
    assert.equal(SplineTrigger.active.size,triggerCount);assert.equal(SplineJunction.active.size,junctionCount);
    assert.equal(joint.connections,links);assert.equal(links[0].distance,5);
    globalThis.Gizmos2D={beginColor(){throw Error('Incomplete XY API');},drawLine(){},drawCircle:true};
    marker.onDrawGizmosSelected();assert.equal(draws.at(-2).kind,'3D');assert.equal(draws.at(-2).r,.17);
    const count=draws.length;
    marker.enabled=false;marker.onDrawGizmosSelected();marker.enabled=true;
    joint.node.activeInHierarchy=false;joint.onDrawGizmosSelected();joint.node.activeInHierarchy=true;
    xy.enabled=false;marker.onDrawGizmosSelected();xy.enabled=true;
    xy.evaluateWorldPosition=()=>new Vec3(NaN,0,0);marker.onDrawGizmosSelected();
    assert.equal(draws.length,count);
    xy.evaluateWorldPosition=()=>{throw Error('Stale link');};
    joint.onDrawGizmosSelected();assert.equal(draws.length,count+3);
    joint.connections=Array.from({length:300},()=>link(xz));
    const bounded=draws.length;joint.onDrawGizmosSelected();assert.equal(draws.length-bounded,256*3);
    assert.equal(joint.connections.length,300);
    globalThis.Gizmos3D=null;globalThis.Gizmos2D=null;
    assert.doesNotThrow(()=>marker.onDrawGizmosSelected());assert.doesNotThrow(()=>joint.onDrawGizmosSelected());
   }finally{globalThis.Gizmos3D=old3;globalThis.Gizmos2D=old2;}
  }
  trigger.onDisable();junction.onDisable();
 }finally {Module._load=original;}
 console.log('POSITION MODES PASS: arc LUT inverse, t vs distance, clamp, Trigger/Junction routing, Animate seek/start/preview.');
}finally {fs.rmSync(out,{recursive:true,force:true});}
