'use strict';
/* Offline integration of the compiled SplineAnimate with engine/environment mocks.
 * This does NOT replace a live Cocos Creator scene test. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-splines-runtime-'));
try {
  cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
  class Vec3 {
    constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
    clone(){return new Vec3(this.x,this.y,this.z);}
    static add(out,a,b){out.x=a.x+b.x;out.y=a.y+b.y;out.z=a.z+b.z;return out;}
    static transformQuat(out,a,q){
      const tx=2*(q.y*a.z-q.z*a.y),ty=2*(q.z*a.x-q.x*a.z),tz=2*(q.x*a.y-q.y*a.x);
      out.x=a.x+q.w*tx+(q.y*tz-q.z*ty);
      out.y=a.y+q.w*ty+(q.z*tx-q.x*tz);
      out.z=a.z+q.w*tz+(q.x*ty-q.y*tx);
      return out;
    }
  }
  class Quat {
    constructor(x=0,y=0,z=0,w=1){this.x=x;this.y=y;this.z=z;this.w=w;}
    clone(){return new Quat(this.x,this.y,this.z,this.w);}
    static multiply(out,a,b){out.x=b.x;out.y=b.y;out.z=b.z;out.w=b.w;return out;}
  }
  const noOp=()=>{};
  const deco=(...args)=>args.length>1?undefined:noOp;
  class Color {constructor(r,g,b,a){Object.assign(this,{r,g,b,a});}}
  class Component {constructor(){this.enabled=true;}getComponent(type){return this.node.getComponent(type);}}
  class Collider extends Component {constructor(){super();this.worldBounds={center:new Vec3(),halfExtents:new Vec3(.5,.5,.5)};}}
  class BoxCollider extends Collider {constructor(){super();this.center=new Vec3();this.size=new Vec3(1,1,1);}}
  class CapsuleCollider extends Collider {constructor(){super();this.center=new Vec3();this.radius=.5;this.cylinderHeight=1;this.direction=1;}}
  class MeshCollider extends Collider {constructor(){super();this.mesh=null;this.center=new Vec3();this.convex=false;}}
  class Node {
    constructor(uuid){this.uuid=uuid;this.isValid=true;this.parent=null;this.worldPosition=new Vec3(4,0,0);this.worldRotation=new Quat();this.events=[];}
    emit(name,payload){this.events.push({name,payload});}
    getComponent(){return null;}
    setWorldPosition(x){this.worldPosition=x.clone();}
    setWorldRotation(x){this.worldRotation=x.clone();}
  }
  const handlers=[];
  class EventHandler { static emitEvents(events,...payload){for(const e of events||[])if(typeof e==='function')e(...payload);else if(typeof e?.handler==='function')e.handler(...payload);handlers.push(...payload);}}
  const env={EDITOR_NOT_IN_PREVIEW:true};
  const cc={_decorator:{ccclass:()=>cls=>cls,property:deco,menu:()=>cls=>cls,executeInEditMode:()=>cls=>cls},
    Component,Collider,BoxCollider,CapsuleCollider,MeshCollider,Node,Vec3,Quat,Color,EventHandler,Enum:x=>x,
    instantiate:prefab=>prefab.create(),
    gfx:{AttributeName:{ATTR_POSITION:'a_position'},Format:{RGB32F:1},PrimitiveMode:{TRIANGLE_LIST:4}}};
  const original=Module._load;
  Module._load=function(request,parent,isMain){if(request==='cc')return cc;if(request==='cc/env')return env;return original.call(this,request,parent,isMain);};
  try{
    // Module import of SplineContainer is safe with mocks; its geometry methods are never called here.
    const {SplineAnimate,AnimateMethod,LoopMode,JunctionMode,RouteCostSpace}=require(path.join(out,'Components','SplineAnimate.js'));
    const target=new Node('target');
    const sourceNode=new Node('path');
    sourceNode.worldMatrix={m12:0,m13:0,m14:0};
    const source={node:sourceNode,count:2,length:10,
      evaluateWorldPosition:t=>new Vec3(t*10,0,0),
      distanceAtT:t=>t*10,tAtProgress:t=>t,tAtDistance:d=>d/10,
      evaluateRotation:()=>new Quat(),
      getRevision:()=>'rev1'};
    const animate=new SplineAnimate();animate.node=new Node('animate-node');animate.target=target;animate.spline=source;
    animate.alignToSpline=false;
    assert.equal(target.worldPosition.x,4);
    animate.previewAt(.6);assert.equal(target.worldPosition.x,6);
    animate.previewAt(.2);assert.equal(target.worldPosition.x,2);
    animate.restorePreview();assert.equal(target.worldPosition.x,4);
    animate.previewInEditor=true;animate.previewProgress=.8;
    animate.onEnable();assert.equal(target.worldPosition.x,8);
    animate.previewProgress=.4;animate.update(0);assert.equal(target.worldPosition.x,4);
    animate.previewInEditor=false;animate.update(0);assert.equal(target.worldPosition.x,4);
    // A target co-located with the source must never move the source along itself.
    animate.target=sourceNode;assert.equal(animate.previewAt(.5),false);
    animate.target=target;
    env.EDITOR_NOT_IN_PREVIEW=false;
    target.worldPosition=new Vec3(4,0,0);
    animate.method=AnimateMethod.Time;animate.duration=4;animate.loopMode=LoopMode.Once;animate.startProgress=.25;
    animate.playOnStart=true;
    animate.onEnable();assert.equal(target.worldPosition.x,2.5);
    animate.update(1);assert.equal(target.worldPosition.x,5);
    animate.pause();animate.update(1);assert.equal(target.worldPosition.x,5);
    animate.play();animate.update(20);assert.equal(target.worldPosition.x,10);
    animate.restart();assert.equal(target.worldPosition.x,0);
    animate.method=AnimateMethod.Speed;animate.speed=5;animate.loopMode=LoopMode.PingPong;
    animate.restart();animate.update(1);assert.equal(target.worldPosition.x,5);
    animate.update(2);assert.equal(target.worldPosition.x,5);

    // Shared controller rate affects both Time and Speed without editing settings.
    const lease=require(path.join(out,'Core','SplineFollowerControlRegistry.js')),owner={};
    assert(lease.claimFollowerController(animate,owner));lease.setFollowerControllerRate(animate,owner,2);
    animate.method=AnimateMethod.Time;animate.duration=4;animate.loopMode=LoopMode.Once;animate.restart();animate.update(1);
    assert.equal(target.worldPosition.x,5);assert.equal(animate.duration,4);
    animate.method=AnimateMethod.Speed;animate.speed=5;animate.restart();animate.update(.5);assert.equal(target.worldPosition.x,5);assert.equal(animate.speed,5);
    lease.releaseFollowerController(animate,owner);animate.restart();animate.update(.5);assert.equal(target.worldPosition.x,2.5);
    {
    // World physical motion is independent of local normalized progress
    // and the legacy playback rate. An open nonuniform world arc is used.
    const physical=new SplineAnimate();physical.node=new Node('physical');physical.target=new Node('physical-target');
    const physNode=new Node('physical-source');physNode.worldMatrix={m00:2,m05:1,m10:1,m12:0,m13:0,m14:0};
    const physSource={...source,node:physNode,length:10,evaluateWorldPosition:t=>new Vec3(t<.5?t*10:5+(t-.5)*30,0,0)};
    physical.spline=physSource;physical.alignToSpline=false;physical.method=AnimateMethod.Speed;
    physical.loopMode=LoopMode.Once;physical.speed=6;physical.physicalAcceleration=2;physical.physicalDeceleration=4;
    assert.equal(physical.enablePhysicalMotion,false);
    physical.enablePhysicalMotion=true;physical.onEnable();physical.update(1);
    const pn=(a,b)=>assert(Math.abs(a-b)<1e-6,JSON.stringify({a,b,error:physical.physicalMotionError}));
    pn(physical.target.worldPosition.x,1);pn(physical.currentPhysicalSpeed,2);pn(physical.currentProgress,.1);
    physical.update(1);pn(physical.target.worldPosition.x,4);pn(physical.currentPhysicalSpeed,4);
    physical.pause();pn(physical.currentPhysicalSpeed,0);physical.update(1);pn(physical.target.worldPosition.x,4);
    physical.play();physical.update(1);pn(physical.target.worldPosition.x,5);pn(physical.currentPhysicalSpeed,2);
    physical.seek(.75);pn(physical.currentPhysicalSpeed,0);pn(physical.target.worldPosition.x,12.5);
    physical.reverseTravel();physical.update(1);pn(physical.target.worldPosition.x,11.5);pn(physical.currentPhysicalSpeed,2);
    physical.setCurrentSpline(physSource,.75,1);pn(physical.currentPhysicalSpeed,0);
    let ends=0;physical.onEndReached=[()=>ends++];physical.update(10);
    pn(physical.target.worldPosition.x,20);pn(physical.currentPhysicalSpeed,0);assert.equal(ends,1);assert(!physical.isPlaying);
    physical.update(1);assert.equal(ends,1);
    physical.restart();physical.enableProximityAvoidance=true;physical.proximityPredictAcceleration=true;physical.update(1);
    assert(!physical.isPlaying&&physical.physicalMotionError.includes('integration'));pn(physical.currentProgress,0);
    physical.enableProximityAvoidance=false;physical.proximityPredictAcceleration=false;physical.play();physical.target.worldPosition=new Vec3(50,0,0);physical.update(1);
    assert(!physical.isPlaying&&physical.physicalMotionError.includes('centerline'));
    physical.restart();physical.update(1);pn(physical.currentPhysicalSpeed,2);
    physical.enablePhysicalMotion=false;physical.update(.5);pn(physical.currentPhysicalSpeed,0);
    assert.equal(physical.physicalMotionError,'');physical.onDisable();
    }

    // Opt-in speed curve, capped combined rate and time-average ramp.
    const {SplineSpeedProfile}=require(path.join(out,'Components','SplineSpeedProfile.js'));
    const {compileSpeedProfile,sampleSpeedProfile,rampPlaybackRate,lookaheadSpeedZoneLimit,speedZoneTraversal,playbackRampTime,SpeedProfileInterpolation}=require(path.join(out,'Core','SplineSpeedProfileMath.js'));
    const curve=compileSpeedProfile([{progress:1,multiplier:2},{progress:0,multiplier:1}],[{start:.8,end:.2,maxMultiplier:.5}],SpeedProfileInterpolation.Linear);
    assert.equal(sampleSpeedProfile(curve,.5,true).multiplier,1.5);
    assert.equal(sampleSpeedProfile(curve,.9,true).limit,.5);assert.equal(sampleSpeedProfile(curve,1,true).limit,.5);
    assert.equal(sampleSpeedProfile(curve,.2,true).limit,Infinity);
    assert.throws(()=>sampleSpeedProfile(curve,.5,false),/closed/);
    assert.throws(()=>compileSpeedProfile([{progress:0,multiplier:1},{progress:0,multiplier:2}],[],0),/Duplicate/);
    assert.deepEqual(rampPlaybackRate(0,2,1,4,4),{end:2,average:1.5});
    assert.deepEqual(rampPlaybackRate(2,1,1,4,2),{end:1,average:1.25});
    const limits=[{start:.5,end:.6,maxMultiplier:.5}];
    const ahead=(p,d,wrap,look=4,length=10,zones=limits)=>lookaheadSpeedZoneLimit(zones,p,d,wrap,look,2,length,x=>x*length);
    assert.equal(ahead(0,1,false),Infinity);
    assert.equal(ahead(.5,1,false),.5);
    assert.equal(ahead(.6,-1,false),.5);
    assert(Math.abs(ahead(.3,1,false)-Math.sqrt(2.125))<1e-9);
    assert.equal(ahead(.8,1,false),Infinity);
    assert(Math.abs(ahead(.9,1,true,7)-Math.sqrt(.25+3.75*6/7))<1e-9);
    assert.equal(ahead(.3,1,false,4,30),Infinity);
    assert.equal(ahead(.3,1,false,0),Infinity);
    assert.equal(ahead(.5,1,false,4,10,[...limits,{start:.5,end:.7,maxMultiplier:.25}]),.25);
    assert.throws(()=>ahead(.5,1,false,-1),/Invalid/);
    const thin=[{start:.2,end:.21,maxMultiplier:.1}];
    assert.deepEqual(speedZoneTraversal(thin,.2,1,x=>x),{limit:.1,nextRaw:.21});
    assert.deepEqual(speedZoneTraversal(thin,.21,-1,x=>x),{limit:.1,nextRaw:.2});
    assert.deepEqual(speedZoneTraversal(thin,.2,-1,x=>x),{limit:Infinity,nextRaw:null});
    assert.deepEqual(speedZoneTraversal(thin,.21,1,x=>x),{limit:Infinity,nextRaw:null});
    assert.deepEqual(speedZoneTraversal([{start:.9,end:.1,maxMultiplier:.4}],1,-1,x=>x),{limit:.4,nextRaw:.9});
    assert.deepEqual(speedZoneTraversal([{start:.9,end:.1,maxMultiplier:.4}],0,1,x=>x),{limit:.4,nextRaw:.1});
    assert.deepEqual(speedZoneTraversal([...thin,{start:.19,end:.22,maxMultiplier:.05}],.2,1,x=>x),{limit:.05,nextRaw:.21});
    assert(Math.abs(playbackRampTime(0,2,1,4,4,.125)-.25)<1e-10);
    assert(Math.abs(playbackRampTime(0,2,1,4,4,1)-.75)<1e-10);
    const profile=new SplineSpeedProfile();profile.node=new Node('speed-profile');profile.spline=source;
    profile.keys=[{progress:0,multiplier:2}];profile.acceleration=2;profile.deceleration=2;
    animate.speedProfile=profile;animate.method=AnimateMethod.Time;animate.duration=4;animate.restart();animate.update(1);
    assert(Math.abs(target.worldPosition.x-2.5)<1e-7);assert(Math.abs(animate.currentProfileRate-2)<1e-7);
    animate.pause();assert.equal(animate.currentProfileRate,0);animate.play();animate.update(.5);
    assert(Math.abs(target.worldPosition.x-3.125)<1e-7);
    profile.zones=[{start:0,end:1,maxMultiplier:.5}];animate.update(.5);assert(Math.abs(target.worldPosition.x-3.75)<1e-7);
    assert.equal(animate.currentProfileRate,.5);
    profile.keys=[{progress:0,multiplier:NaN}];animate.update(.1);assert(!animate.isPlaying);assert.match(animate.speedProfileError,/Invalid speed profile key/);
    profile.keys=[{progress:0,multiplier:2}];profile.zones=[];profile.acceleration=0;animate.restart();
    assert(lease.claimFollowerController(animate,owner));lease.setFollowerControllerRate(animate,owner,.5);
    animate.update(1);assert(Math.abs(target.worldPosition.x-2.5)<1e-7);assert.equal(animate.currentProfileRate,1);
    lease.releaseFollowerController(animate,owner);
    profile.zoneLookaheadDistance=4;profile.zones=limits;animate.restart();animate.update(.6);
    assert(animate.isPlaying);assert(target.worldPosition.x>1&&target.worldPosition.x<3);
    assert(animate.currentProfileRate<2);
    profile.zoneLookaheadDistance=0;profile.zones=[];
    profile.spline={};animate.restart();animate.update(1);assert.equal(target.worldPosition.x,2.5);
    profile.spline=source;profile.keys=[];profile.zones=thin;profile.deceleration=0;
    animate.duration=.1;animate.loopMode=LoopMode.Once;animate.restart();animate.update(.05);
    assert(Math.abs(animate.currentProgress-.41)<1e-8,'narrow zone must consume real time');
    animate.seek(.5);animate.reverseTravel();animate.update(.05);
    assert(Math.abs(animate.currentProgress-.09)<1e-8,'reverse narrow zone must consume real time');
    profile.zones=[{start:.01,end:.02,maxMultiplier:.1}];
    animate.loopMode=LoopMode.Loop;animate.restart();animate.seek(.95);animate.update(.05);
    assert(Math.abs(animate.currentProgress-.36)<1e-8,'loop seam must resample destination zone');
    profile.zones=[{start:.98,end:1,maxMultiplier:.1}];
    animate.loopMode=LoopMode.PingPong;animate.restart();animate.seek(.95);animate.update(.05);
    assert(Math.abs(animate.currentProgress-.91)<1e-8,'reversal must resample directional membership');
    animate.speedProfile=null;animate.duration=4;animate.loopMode=LoopMode.Once;animate.restart();
    // Two named spline paths connected at progress 0.5; events must be called
    // when crossed even if the follower traverses the junction within one update.
    const {SplineTrigger,TriggerDirection}=require(path.join(out,'Components','SplineTrigger.js'));
    const {SplineJunction,SplineJunctionLink}=require(path.join(out,'Components','SplineJunction.js'));
    const follower=new SplineAnimate();follower.node=new Node('follower');follower.target=new Node('car');
    const a={...source,node:new Node('lane-a'),length:10};
    const b={...source,node:new Node('lane-b'),length:10,evaluateWorldPosition:t=>new Vec3(100+t*10,0,0)};
    const trigger=new SplineTrigger();trigger.node=new Node('checkpoint');trigger.spline=a;trigger.progress=.25;
    const triggerCalls=[];trigger.onCross=[payload=>triggerCalls.push(payload)];trigger.onEnable();
    const junction=new SplineJunction();junction.node=new Node('junction');
    const entry=new SplineJunctionLink();entry.spline=a;entry.progress=.5;
    const exit=new SplineJunctionLink();exit.spline=b;exit.progress=.1;
    junction.connections=[entry,exit];const reaches=[],switches=[];
    junction.onReach=[p=>reaches.push(p)];junction.onSwitch=[p=>switches.push(p)];junction.onEnable();
    follower.spline=a;follower.loopMode=LoopMode.Once;follower.duration=4;
    follower.junctionMode=1; // FirstOther
    follower.onEnable();follower.update(2.5);
    assert.equal(triggerCalls.length,1,'trigger fired crossing progress .25');
    assert.equal(triggerCalls[0].direction,1);
    assert.equal(reaches.length,1,'junction reached');
    assert.equal(switches.length,1,'junction switched');
    assert.equal(follower.currentSpline,b,'follower switched to other road');
    assert.equal(follower.target.worldPosition.x>100,true,'target moved along new spline');
    assert(follower.node.events.some(x=>x.name==='spline-junction-switch'));

    // Regression: Off must NEVER route even if On Reach requests an exit.
    // Previously the requested exit bypassed junctionMode altogether.
    const makeFollower=(mode,loopMode=LoopMode.Once)=>{
      const f=new SplineAnimate();f.node=new Node('junction-mode-'+mode);
      f.target=new Node('target-'+mode);f.spline=a;f.alignToSpline=false;
      f.duration=4;f.method=AnimateMethod.Time;f.loopMode=loopMode;
      f.junctionMode=mode;f.onEnable();return f;
    };
    // A profile restricted to the destination must be sampled immediately
    // after a junction transfer, not on the next frame.
    const destinationProfile=new SplineSpeedProfile();destinationProfile.node=new Node('destination-profile');
    destinationProfile.spline=b;destinationProfile.zones=[{start:.1,end:.2,maxMultiplier:.1}];
    const boundaryFollower=makeFollower(JunctionMode.FirstOther);
    boundaryFollower.speedProfile=destinationProfile;boundaryFollower.duration=.1;boundaryFollower.restart();
    boundaryFollower.update(.06);
    assert.equal(boundaryFollower.currentSpline,b);
    assert(Math.abs(boundaryFollower.currentProgress-.11)<1e-8,'junction destination zone must cap leftover time');
    boundaryFollower.onDisable();
    const originalReach=junction.onReach;
    const baselineSwitches=switches.length;
    const offReaches=[];
    junction.onReach=[event=>{
      offReaches.push(event);
      // A script might request a branch even when routing is disabled.
      event.follower.requestJunctionExit(1);
    }];
    const off=makeFollower(JunctionMode.Off,LoopMode.PingPong);
    off.update(2.5);
    assert.equal(off.currentSpline,a,'Off must stay on source spline despite requested exit');
    assert.equal(off.target.worldPosition.x,6.25,'Off remains on source geometric path');
    assert.equal(switches.length,baselineSwitches,'Off does not emit On Switch');
    off.update(5); // Reaches end, reverses, crosses same Junction backwards.
    assert.equal(off.currentSpline,a,'Off + PingPong cannot change source spline');
    assert.equal(switches.length,baselineSwitches,'Off + PingPong never emits On Switch');
    assert(offReaches.length>=2,'On Reach must still fire when routing is Off');

    // Manual with no exit request should not switch; with a valid request it should.
    junction.onReach=[];
    const manualStay=makeFollower(JunctionMode.Manual);
    manualStay.update(2.5);
    assert.equal(manualStay.currentSpline,a,'Manual without request stays on source');
    junction.onReach=[event=>event.follower.requestJunctionExit(1)];
    const manualGo=makeFollower(JunctionMode.Manual);
    manualGo.update(2.5);
    assert.equal(manualGo.currentSpline,b,'Manual honors an explicit valid exit');

    // Autonomous modes must ignore the manual callback override.
    junction.onReach=[event=>event.follower.requestJunctionExit(999)];
    const first=makeFollower(JunctionMode.FirstOther);
    first.update(2.5);
    assert.equal(first.currentSpline,b,'First Other ignores manual exit override');
    const round=makeFollower(JunctionMode.RoundRobin);
    round.update(2.5);
    assert.equal(round.currentSpline,b,'Round Robin ignores manual exit override');
    // ShortestRoute chooses the junction exit leading toward the requested spline.
    junction.onReach=[]; // no manual callback required
    const shortest=makeFollower(JunctionMode.ShortestRoute);
    shortest.routeDestination=b;shortest.routeDestinationProgress=.85;
    const previewRoute=shortest.planRouteTo(b,.85);
    assert(previewRoute&&previewRoute.switchCount===1,'Route planner finds one junction switch');
    assert.equal(shortest.routeCostSpace,RouteCostSpace.Local,
      'Existing scenes keep legacy LOCAL routing by default');
    shortest.routeCostSpace=RouteCostSpace.World;
    const worldPreview=shortest.planRouteTo(b,.85);
    assert(worldPreview&&worldPreview.switchCount===1);
    assert(Math.abs(worldPreview.distance-previewRoute.distance)<1e-4,
      'World and local costs match without spline scale');
    shortest.routeCostSpace=RouteCostSpace.Local;
    shortest.update(2.5);
    assert.equal(shortest.currentSpline,b,'ShortestRoute picks reachable destination');
    assert.equal(shortest.junctionMode,JunctionMode.ShortestRoute);
    const noDestination=makeFollower(JunctionMode.ShortestRoute);
    noDestination.update(2.5);
    assert.equal(noDestination.currentSpline,a,'ShortestRoute without target is inert');
    const guarded=makeFollower(JunctionMode.ShortestRoute);
    guarded.routeDestination=b;guarded.routeDestinationProgress=.85;
    guarded.routeMaxWorldGap=.5; // junction is 96 world units apart
    guarded.update(2.5);
    assert.equal(guarded.currentSpline,a,'World gap guard prevents teleport');
    const direct=makeFollower(JunctionMode.ShortestRoute);
    direct.followRouteTo(a,.9);
    assert.equal(direct.junctionMode,JunctionMode.ShortestRoute);
    direct.update(2.5);
    assert.equal(direct.currentSpline,a,'Shortest path on current spline needs no switch');
    // Phase 3.3 — arrive at the exact normalized route marker, including a
    // single update that switches between multiple splines.
    const near=(x,y)=>assert(Math.abs(x-y)<1e-5,String(x)+' != '+String(y));
    const ending=makeFollower(JunctionMode.ShortestRoute);
    const arrived=[],editorArrivals=[];
    ending.onRouteArrived=[event=>editorArrivals.push(event)];
    ending.AddOnRouteArrivedEvent(event=>arrived.push(event));
    ending.followRouteTo(a,.35,true);
    ending.update(3); // would overshoot .35 without route arrival clipping
    assert.strictEqual(ending.currentSpline,a);
    near(ending.currentProgress,.35);
    near(ending.target.worldPosition.x,3.5);
    assert(!ending.isPlaying);
    assert(ending.routeArrived);
    assert.equal(arrived.length,1);
    assert.equal(editorArrivals.length,1);
    assert.equal(arrived[0].stopped,true);
    assert.strictEqual(arrived[0].spline,a);
    assert.equal(arrived[0].direction,1);
    assert.equal(ending.node.events.filter(e=>e.name==='spline-route-arrived').length,1);
    // Resume without changing the destination must not emit a second arrival.
    ending.play();ending.update(.2);
    assert.equal(arrived.length,1);
    // A newly requested destination re-arms arrival even after auto-stop.
    ending.followRouteTo(a,.65,true);
    ending.update(2);
    assert(!ending.isPlaying);near(ending.currentProgress,.65);
    assert.equal(arrived.length,2);

    const continuous=makeFollower(JunctionMode.ShortestRoute);
    const uninterrupted=[];
    continuous.AddOnRouteArrivedEvent(event=>uninterrupted.push(event));
    continuous.followRouteTo(a,.3,false);
    continuous.update(1.7);
    assert.equal(uninterrupted.length,1,'Event fires even with auto-stop disabled');
    assert.equal(uninterrupted[0].stopped,false);
    near(continuous.currentProgress,.425);
    assert(continuous.isPlaying);
    continuous.update(.15);
    assert.equal(uninterrupted.length,1,'No duplicate On Arrived in subsequent frames');
    continuous.restart();continuous.update(1.7);
    assert.equal(uninterrupted.length,2,'Restart re-arms route arrival');

    const branchArrival=makeFollower(JunctionMode.ShortestRoute);
    let branches=0;branchArrival.AddOnRouteArrivedEvent(()=>branches++);
    branchArrival.followRouteTo(b,.3,true);
    branchArrival.update(4); // crosses A->B switch, then B .3, in same update
    assert.strictEqual(branchArrival.currentSpline,b);
    near(branchArrival.currentProgress,.3);
    near(branchArrival.target.worldPosition.x,103);
    assert.equal(branches,1);
    assert(!branchArrival.isPlaying);

    const sameJunction=makeFollower(JunctionMode.ShortestRoute);
    sameJunction.followRouteTo(a,.5,true);
    sameJunction.update(3);
    assert.strictEqual(sameJunction.currentSpline,a,
      'Do not switch away from a coincident Junction destination');
    near(sameJunction.currentProgress,.5);
    assert(sameJunction.routeArrived);

    const backwardArrival=makeFollower(JunctionMode.ShortestRoute);
    backwardArrival.setCurrentSpline(a,.9,-1);
    const backwardEvents=[];backwardArrival.AddOnRouteArrivedEvent(e=>backwardEvents.push(e));
    backwardArrival.followRouteTo(a,.7,true);backwardArrival.update(2);
    near(backwardArrival.currentProgress,.7);
    assert.equal(backwardEvents[0].direction,-1);
    assert(!backwardArrival.isPlaying);

    const atStart=makeFollower(JunctionMode.ShortestRoute);
    atStart.followRouteTo(a,0,true);
    atStart.update(.05);
    assert(atStart.routeArrived);
    near(atStart.currentProgress,0);
    assert(!atStart.isPlaying);
    assert.equal(atStart.node.events.filter(e=>e.name==='spline-route-arrived').length,1);

    const boundaryArrival=makeFollower(JunctionMode.ShortestRoute,LoopMode.Loop);
    let ends=0;boundaryArrival.onEndReached=[()=>ends++];
    boundaryArrival.followRouteTo(a,1,true);
    boundaryArrival.update(10);
    near(boundaryArrival.currentProgress,1);
    assert.equal(ends,1,'Boundary event is preserved at route destination 1');
    assert(!boundaryArrival.isPlaying);


    // Direction-constrained first-arrival command: choose a backward exit
    // instead of the cheaper forward exit, retain existing gate semantics.
    {
      const alt=new SplineJunction();alt.node=new Node('direction-alt');
      const e=new SplineJunctionLink();e.spline=a;e.progress=.8;
      const x=new SplineJunctionLink();x.spline=b;x.progress=.9;x.exitDirection=2;
      alt.connections=[e,x];alt.onEnable();
      const forward=makeFollower(JunctionMode.ShortestRoute);
      assert.equal(forward.planRouteTo(b,.4,1).steps.find(z=>z.kind==='switch').junctionId,junction.node.uuid);
      assert.equal(forward.planRouteTo(b,.4,-1).steps.find(z=>z.kind==='switch').junctionId,alt.node.uuid);
      const constrained=makeFollower(JunctionMode.ShortestRoute);
      let hits=[];constrained.onRouteArrived=[p=>hits.push(p.direction)];
      constrained.followRouteTo(b,.4,true,-1);assert.equal(constrained.routeArrivalDirection,-1);
      constrained.update(10);assert.equal(constrained.currentSpline,b);near(constrained.currentProgress,.4);
      assert.equal(constrained.travelDirection,-1);assert(constrained.routeArrived&&!constrained.isPlaying);
      assert.deepEqual(hits,[-1]);constrained.play();constrained.update(1);
      near(constrained.currentProgress,.4);assert.deepEqual(hits,[-1]);
      constrained.cancelRouteNavigation();assert.equal(constrained.routeArrivalDirection,null);
      constrained.onDisable();forward.onDisable();
      const invalid=makeFollower(JunctionMode.ShortestRoute);
      assert.throws(()=>invalid.followRouteTo(b,.4,false,-1),/Stop On Route Arrival/);
      assert.throws(()=>invalid.followRouteTo(b,.4,true,0),/direction/);
      invalid.followRouteTo(a,0,true,-1);invalid.update(1);
      near(invalid.currentProgress,0);assert(!invalid.isPlaying&&!invalid.routeArrived);assert(invalid.routeNavigationError);
      invalid.followRouteTo(a,.3,true);assert.equal(invalid.routeArrivalDirection,null);assert.equal(invalid.routeNavigationError,'');
      invalid.play();invalid.update(3);assert(invalid.routeArrived);invalid.onDisable();
      const {splineTrafficGate:directionGate}=require(path.join(out,'Core','SplineTrafficGate.js'));
      const {JunctionTrafficSignal:DirectionSignal}=require(path.join(out,'Components','SplineJunction.js'));
      x.maxFollowers=1;alt.setTrafficSignal(1,DirectionSignal.Red);
      const waiting=makeFollower(JunctionMode.ShortestRoute);waiting.enableTrafficCapacity=true;
      waiting.followRouteTo(b,.4,true,-1);waiting.update(10);
      assert(waiting.isWaitingForTraffic);near(waiting.currentProgress,.8);assert.equal(directionGate.waiting(alt,1),1);
      alt.setTrafficSignal(1,DirectionSignal.Green);waiting.update(10);
      assert(waiting.routeArrived&&waiting.travelDirection===-1);assert.equal(directionGate.count(alt,1),1);
      waiting.cancelRouteNavigation();assert.equal(directionGate.count(alt,1),1);
      waiting.onDisable();assert.equal(directionGate.count(alt,1),0);
      const changed=makeFollower(JunctionMode.ShortestRoute);changed.enableTrafficCapacity=true;
      alt.setTrafficSignal(1,DirectionSignal.Red);changed.followRouteTo(b,.4,true,-1);changed.update(10);
      assert(changed.isWaitingForTraffic);x.exitDirection=1;
      changed.update(1);assert(!changed.isPlaying&&!changed.routeArrived&&!changed.isWaitingForTraffic);
      near(changed.currentProgress,.8);assert.equal(directionGate.waiting(alt,1),0);
      changed.onDisable();alt.onDisable();
    }

    // End-to-end directional itinerary: use actual runtime components,
    // a two-road closed direction state, and coincident junction positions.
    // Only engine primitives and spline geometry are mocked.
    {
      const {SplineRouteController,SplineRouteWaypoint}=require(path.join(out,'Components','SplineRouteController.js'));
      const {JunctionTrafficSignal:CycleSignal}=require(path.join(out,'Components','SplineJunction.js'));
      const {splineTrafficGate:cycleGate}=require(path.join(out,'Core','SplineTrafficGate.js'));
      const matrix={m00:1,m05:1,m10:1,m12:0,m13:0,m14:0};
      const cycleRoad=id=>{
        const node=new Node(id);node.worldMatrix={...matrix};
        return {...source,node,enabled:true,closed:false,segmentCount:1,samplesPerCurve:32};
      };
      const forward=cycleRoad('itinerary-e2e-forward'),backward=cycleRoad('itinerary-e2e-backward');
      const makeJunction=(id,progress,capForward,capBackward)=>{
        const j=new SplineJunction();j.node=new Node(id);
        const x=new SplineJunctionLink(),y=new SplineJunctionLink();
        x.spline=forward;x.progress=progress;x.exitDirection=1;x.maxFollowers=capForward;
        y.spline=backward;y.progress=progress;y.exitDirection=2;y.maxFollowers=capBackward;
        j.connections=[x,y];j.onEnable();return j;
      };
      const high=makeJunction('itinerary-e2e-high',.8,1,1),low=makeJunction('itinerary-e2e-low',.2,1,1);
      const f=new SplineAnimate();f.node=new Node('itinerary-e2e-follower');f.target=new Node('itinerary-e2e-target');
      f.spline=forward;f.alignToSpline=false;f.method=AnimateMethod.Time;f.duration=4;
      f.loopMode=LoopMode.Once;f.startProgress=.3;f.playOnStart=false;f.enableTrafficCapacity=true;f.onEnable();
      const controller=new SplineRouteController();controller.node=new Node('itinerary-e2e-controller');
      controller.follower=f;controller.playOnStart=false;controller.repeat=true;controller.maxRouteRetries=2;controller.retryDelay=.25;
      const waypoint=(s,dwell)=>{const w=new SplineRouteWaypoint();w.spline=s;w.progress=.5;w.dwellSeconds=dwell;return w;};
      const rows=[waypoint(forward,.25),waypoint(backward,.5)];controller.waypoints=rows;controller.onEnable();
      const arrivals=[],switches=[],reaches=[];
      f.AddOnRouteArrivedEvent(e=>arrivals.push({spline:e.spline,progress:e.progress,direction:e.direction}));
      for(const j of [high,low]){
        j.onReach=[()=>reaches.push(j.node.uuid)];
        j.onSwitch=[()=>switches.push(j.node.uuid)];
      }
      const {validateRouteTelemetry,formatRouteTelemetry}=require(path.join(root,'dist','SplineRouteTelemetry.js'));
      let telemetrySamples=0;
      const gateSnapshot=()=>[cycleGate.count(high,1),cycleGate.waiting(high,1),cycleGate.count(low,0),cycleGate.waiting(low,0)];
      // Independent observation: arrival callbacks, actual follower command,
      // gate occupancy and physical pose, not just controller getter parity.
      const observe=(expected={})=>{
        const before=gateSnapshot(),pose=f.target.worldPosition.clone(),progress=f.currentProgress,
          current=f.currentSpline,playing=f.isPlaying,events=arrivals.length,switchCount=switches.length,
          reachCount=reaches.length,owner=lease.followerControllerOwner(f),destination=f.routeDestination;
        const q=validateRouteTelemetry(JSON.parse(JSON.stringify(controller.getItineraryTelemetry())));
        assert.equal(q.completedArrivals,events);
        assert.equal(q.arrivalCompletedPasses,Math.floor(events/2));
        assert.equal(q.completedDirectionalCycles,Math.max(0,Math.floor((events-1)/2)));
        assert.equal(q.ownsActiveCommand,owner===controller);
        assert.equal(q.waitingForTraffic,owner===controller&&f.isWaitingForTraffic);
        if(q.ownsActiveCommand){
          assert.equal(q.followerPlaying,playing);assert.equal(q.travelDirection,f.travelDirection);
          assert.equal(q.authoredWaypointIndex,q.executionIndex);
          assert.equal(destination,rows[q.authoredWaypointIndex].spline);
          assert.equal(q.targetProgress,.5);assert.equal(q.requiredArrivalDirection,f.routeArrivalDirection);
          const arrived=q.phase==='dwelling';
          assert.equal(q.executionIndex,(events+(arrived?1:0))%2);
          assert.equal(q.remainingArrivalsThisPass,2-q.executionIndex-Number(arrived));
          if(arrived){assert.equal(current,destination);near(progress,.5);assert.equal(q.travelDirection,q.requiredArrivalDirection);}
        }
        for(const [key,value] of Object.entries(expected))assert.equal(q[key],value,'Telemetry '+key);
        assert.match(formatRouteTelemetry(q),/Snapshot only/);
        assert.deepEqual(gateSnapshot(),before);assert.deepEqual(f.target.worldPosition,pose);
        assert.equal(f.currentSpline,current);near(f.currentProgress,progress);
        assert.equal(f.isPlaying,playing);assert.equal(f.routeDestination,destination);
        assert.equal(lease.followerControllerOwner(f),owner);assert.equal(arrivals.length,events);
        assert.equal(switches.length,switchCount);assert.equal(reaches.length,reachCount);
        assert.equal(controller.waypoints,rows);telemetrySamples++;
        return q;
      };
      const {parseRouteEvidence,compareRouteEvidence}=require(path.join(root,'dist','SplineRouteEvidence.js'));
      const {parseRouteTrace,analyzeRouteTrace}=require(path.join(root,'dist','SplineRouteTraceAnalysis.js'));
      const {renderRouteTraceHtml}=require(path.join(root,'dist','SplineRouteTraceViewer.js'));
      const {compareRouteTraces}=require(path.join(root,'dist','SplineRouteTraceComparison.js'));
      let expectedClock=0,expectedSamples=[],recording=false;
      const sampleOracle=()=>{
        // Read after the runtime tick, independently of the recorder's clock
        // and buffer bookkeeping. Arrival callbacks and gate state remain
        // separately verified by observe().
        const q=observe();
        expectedSamples.push({sequence:expectedSamples.length,elapsedSeconds:expectedClock,telemetry:q});
      };
      const controllerTick=dt=>{
        controller.lateUpdate(dt);
        if(recording){expectedClock+=dt;sampleOracle();}
      };
      const tick=dt=>{f.update(dt);controllerTick(dt);observe();};
      try{

        // Selected editor guide is authored, read-only and bounded, even
        // when the actual follower is stopped at a different progress.
        const {buildItineraryGuide}=require(path.join(out,'Editor','SplineRouteControllerGizmos.js'));
        controller.gizmoPreviewProgress=.3;
        const guideReport=controller.previewAuthoredItineraryGuide();
        assert.equal(guideReport.status,'reachable');
        const guide=buildItineraryGuide(guideReport,12,.18);
        assert.deepEqual(guide.markers.map(m=>m.ordinal),[0,1,2,1]);
        assert(guide.lines.some(l=>l.kind==='forward'&&l.to.x>l.from.x));
        assert(guide.lines.some(l=>l.kind==='backward'&&l.to.x<l.from.x));
        assert(guide.lines.some(l=>l.kind==='transfer'));
        assert(guide.lines.some(l=>l.kind==='return'&&l.to.x>l.from.x));
        assert.throws(()=>buildItineraryGuide(guideReport,33,.18),/settings/);
        const closedRoad={...forward,closed:true};
        const seam={...guideReport,legs:[{...guideReport.legs[0],from:{spline:closedRoad,progress:.9},
          to:{spline:closedRoad,progress:.1},route:{steps:[
            {kind:'travel',splineId:closedRoad.node.uuid,fromProgress:.9,toProgress:1,direction:1,distance:1},
            {kind:'travel',splineId:closedRoad.node.uuid,fromProgress:1,toProgress:0,direction:1,distance:0},
            {kind:'travel',splineId:closedRoad.node.uuid,fromProgress:0,toProgress:.1,direction:1,distance:1}
          ],splines:new Map([[closedRoad.node.uuid,closedRoad]])}}]};
        const seamGuide=buildItineraryGuide(seam,12,.18);
        assert(seamGuide.lines.every(l=>Math.abs(l.to.x-l.from.x)<2),'Do not connect the closed seam as a travel chord');
        const priorGizmo=globalThis.Gizmos3D,priorEditor=env.EDITOR_NOT_IN_PREVIEW,draws=[];
        try{
          globalThis.Gizmos3D={beginColor:(owner,color)=>assert.equal(owner,controller.node),
            drawLine:(owner,a,b)=>draws.push([a,b]),drawSphere:(owner,p)=>draws.push([p])};
          controller.showGizmos=true;controller.onDrawGizmosSelected();assert.equal(draws.length,0);
          env.EDITOR_NOT_IN_PREVIEW=true;controller.showGizmos=false;controller.onDrawGizmosSelected();assert.equal(draws.length,0);
          controller.showGizmos=true;controller.onDrawGizmosSelected();assert(draws.length>0);
          const count=draws.length;assert.equal(controller.state,'idle');assert.equal(lease.followerControllerOwner(f),undefined);
          near(f.currentProgress,.3);assert.equal(controller.waypoints,rows);assert.equal(cycleGate.count(high,1),0);
          controller.waypoints=Array(9).fill(rows[0]);controller.onDrawGizmosSelected();assert.equal(draws.length,count);
          controller.waypoints=rows;controller.gizmoPreviewProgress=NaN;controller.onDrawGizmosSelected();assert.equal(draws.length,count);
          controller.gizmoPreviewProgress=.3;
          const originalPosition=backward.evaluateWorldPosition;
          backward.evaluateWorldPosition=p=>p===.5?new Vec3(NaN,0,0):originalPosition(p);
          controller.onDrawGizmosSelected();assert.equal(draws.length,count);
          backward.evaluateWorldPosition=originalPosition;
          // Unreachable and unchecked legs have markers but no invented path.
          high.connections[1].exitDirection=1;
          const blocked=buildItineraryGuide(controller.previewAuthoredItineraryGuide(),12,.18);
          // Planner may select a forward arrival; a disabled source link
          // at both junctions removes every path to the second waypoint.
          high.enabled=false;low.enabled=false;
          const unreachable=buildItineraryGuide(controller.previewAuthoredItineraryGuide(),12,.18);
          assert(unreachable.markers.some(m=>m.kind==='unreachable'));
          assert(unreachable.markers.some(m=>m.kind==='unchecked'));
          high.enabled=true;low.enabled=true;high.connections[1].exitDirection=2;

          // Explicit editor optimization, selected guide, one-use apply,
          // no commands or mutation for stale/unchanged plans.
          controller.repeat=false;controller.waypoints=[rows[1],rows[0]];
          const authored=controller.prepareAuthoredWaypointOrder();
          assert.equal(authored.report.status,'reachable');assert.deepEqual(authored.report.order,[1,0]);
          assert.deepEqual(controller.previewSelectedItineraryGuide().legs.map(l=>l.waypointIndex),[1,0]);
          const reversed=controller.waypoints;
          controller.gizmoPreviewProgress=.31;
          assert.throws(()=>controller.previewSelectedItineraryGuide(),/stale/);
          assert.equal(controller.applyAuthoredWaypointOrder(authored.token).status,'rejected');
          assert.equal(controller.waypoints,reversed);
          controller.gizmoPreviewProgress=.3;
          const valid=controller.prepareAuthoredWaypointOrder();
          assert.equal(controller.applyAuthoredWaypointOrder(valid.token).status,'applied');
          assert.deepEqual(controller.waypoints,rows);assert.equal(controller.waypoints[0],rows[0]);
          assert.equal(controller.applyAuthoredWaypointOrder(valid.token).status,'rejected');
          const unchanged=controller.prepareAuthoredWaypointOrder(),sameRows=controller.waypoints;
          assert.equal(controller.applyAuthoredWaypointOrder(unchanged.token).status,'unchanged');assert.equal(controller.waypoints,sameRows);
          controller.clearAuthoredWaypointOrder();controller.repeat=true;controller.waypoints=rows;
          assert.equal(lease.followerControllerOwner(f),undefined);assert(!f.isPlaying);near(f.currentProgress,.3);

          // Directional preview uses the same authored anchor as the
          // order-only baseline; repeat requires matching first/return.
          const directional=controller.prepareAuthoredWaypointOrder(true);
          assert.equal(directional.report.status,'reachable');
          assert.equal(directional.ordinary.status,'reachable');
          assert(directional.report.requiresCycleClosure);
          assert.deepEqual(directional.report.preview.legs.map(l=>l.arrivalDirection),[1,-1,1]);
          const selectedGuide=controller.previewSelectedItineraryGuide();
          assert.deepEqual(selectedGuide.legs.map(l=>l.arrivalDirection),[1,-1,1]);
          assert(buildItineraryGuide(selectedGuide,12,.18).lines.some(l=>l.kind==='backward'));
          assert.equal(controller.applyAuthoredWaypointOrder(directional.token).status,'rejected');
          assert.equal(controller.waypoints,rows);assert.equal(lease.followerControllerOwner(f),undefined);
          const staleDirectional=controller.prepareAuthoredWaypointOrder(true);
          high.connections[1].exitDirection=1;
          assert.throws(()=>controller.previewSelectedItineraryGuide(),/stale/);
          high.connections[1].exitDirection=2;
          controller.clearAuthoredWaypointOrder();
          assert.throws(()=>controller.prepareAuthoredWaypointOrder('true'),/mode/);
          assert.equal(controller.waypoints,rows);assert(!f.isPlaying);near(f.currentProgress,.3);
          globalThis.Gizmos3D=undefined;assert.doesNotThrow(()=>controller.onDrawGizmosSelected());
        }finally{globalThis.Gizmos3D=priorGizmo;env.EDITOR_NOT_IN_PREVIEW=priorEditor;controller.waypoints=rows;}
        const plan=controller.prepareDirectionalItinerary();assert.equal(plan.status,'reachable',plan.message);
        assert(plan.requiresCycleClosure);assert.deepEqual(plan.order,[0,1]);
        assert.deepEqual(plan.preview.legs.map(l=>l.arrivalDirection),[1,-1,1]);
        assert.equal(controller.startPreparedDirectionalItinerary(plan).status,'started');
        assert.equal(lease.followerControllerOwner(f),controller);assert.equal(controller.waypoints,rows);
        observe({state:'traveling',completedArrivals:0,remainingArrivalsThisPass:2});
        controller.startItineraryTrace('e2e-full',64);recording=true;sampleOracle();
        const firstEvidenceJson=controller.exportItineraryEvidence('start',expectedClock);
        const firstEvidence=parseRouteEvidence(firstEvidenceJson);
        assert.deepEqual(firstEvidence.committedWaypoints.map(w=>[w.splineNodeUuid,w.requiredArrivalDirection]),[[forward.node.uuid,1],[backward.node.uuid,-1]]);
        assert.deepEqual(firstEvidence.telemetry,expectedSamples[0].telemetry);
        tick(1);assert.equal(controller.state,'dwelling');near(f.currentProgress,.5);
        assert.equal(controller.completedWaypoints,1);assert.equal(controller.completedDirectionalCycles,0);
        high.setTrafficSignal(1,CycleSignal.Red);
        tick(.25);assert.equal(controller.state,'traveling');assert.equal(f.routeArrivalDirection,-1);
        tick(3);assert(controller.isWaitingForTraffic);near(f.currentProgress,.8);
        assert.equal(cycleGate.waiting(high,1),1);assert.equal(arrivals.length,1);
        // Repeated scalar sampling must not call the planner, acquire a
        // different slot, trigger events or move the waiting follower.
        const inspect=f.inspectRouteFrom,inspectTo=f.inspectRouteTo;
        try{
          f.inspectRouteFrom=f.inspectRouteTo=()=>{throw Error('Telemetry invoked route planner');};
          for(let i=0;i<128;i++)observe({state:'traveling',waitingForTraffic:true,remainingArrivalsThisPass:1});
        }finally{f.inspectRouteFrom=inspect;f.inspectRouteTo=inspectTo;}
        const waitingEvidence=parseRouteEvidence(controller.exportItineraryEvidence('red',expectedClock));
        assert(waitingEvidence.telemetry.waitingForTraffic);
        assert.deepEqual(waitingEvidence.committedWaypoints,firstEvidence.committedWaypoints);
        const before=reaches.length;tick(.1);assert.equal(reaches.length,before);
        assert(!controller.replanCurrentWaypoint());assert(controller.pauseRoute());
        observe({state:'paused',phase:'traveling',followerPlaying:false});
        assert(controller.resumeRoute());observe({state:'traveling',phase:'traveling'});
        // Invalid topology cancels only the pending queue. Restoring it
        // retries from the exact marker, not by seeking or overshooting.
        high.connections[1].exitDirection=1;tick(.1);
        assert.equal(controller.state,'retrying');assert(!f.isWaitingForTraffic);
        near(f.currentProgress,.8);assert.equal(cycleGate.waiting(high,1),0);
        observe({state:'retrying',retryCount:0,retryRemainingSeconds:.25,waitingForTraffic:false});
        // Record retry itself and its paused phase as distinct observations.
        assert(controller.pauseRoute());controllerTick(5);
        observe({state:'paused',phase:'retrying',retryRemainingSeconds:.25});
        assert(controller.resumeRoute());
        high.connections[1].exitDirection=2;controllerTick(.25);
        assert.equal(controller.state,'traveling');assert.equal(controller.routeRetryCount,1);
        observe({state:'traveling',retryCount:1,retryRemainingSeconds:0});
        tick(.1);assert(controller.isWaitingForTraffic);near(f.currentProgress,.8);
        assert.equal(cycleGate.waiting(high,1),1);assert.equal(reaches.length,before+1);
        high.setTrafficSignal(1,CycleSignal.Green);tick(3);
        assert.equal(controller.state,'dwelling');assert.equal(f.currentSpline,backward);near(f.currentProgress,.5);
        assert.equal(f.travelDirection,-1);assert.equal(cycleGate.count(high,1),1);
        observe({state:'dwelling',arrivalCompletedPasses:1,completedDirectionalCycles:0,dwellRemainingSeconds:.5});
        assert(controller.pauseRoute());controllerTick(5);
        observe({state:'paused',phase:'dwelling',dwellRemainingSeconds:.5});
        assert(controller.resumeRoute());
        low.setTrafficSignal(0,CycleSignal.Red);tick(.5);tick(3);
        assert(controller.isWaitingForTraffic);near(f.currentProgress,.2);
        assert.equal(cycleGate.count(high,1),1,'occupied prior exit retained while awaiting next admission');
        assert.equal(cycleGate.waiting(low,0),1);
        low.setTrafficSignal(0,CycleSignal.Green);tick(3);
        assert.equal(controller.state,'dwelling');assert.equal(controller.completedDirectionalCycles,1);
        assert.equal(f.currentSpline,forward);near(f.currentProgress,.5);assert.equal(f.travelDirection,1);
        assert.equal(cycleGate.count(high,1),0);assert.equal(cycleGate.count(low,0),1);
        tick(.25);tick(3);assert.equal(controller.state,'dwelling');assert.equal(f.currentSpline,backward);
        tick(.5);tick(3);assert.equal(controller.completedDirectionalCycles,2);
        assert.deepEqual(arrivals.map(e=>e.direction),[1,-1,1,-1,1]);
        assert(arrivals.every(e=>Math.abs(e.progress-.5)<1e-8));
        assert.deepEqual(switches,[high.node.uuid,low.node.uuid,high.node.uuid,low.node.uuid]);
        assert.equal(controller.completedWaypoints,5);assert.equal(controller.waypoints,rows);
        observe({state:'dwelling',completedArrivals:5,arrivalCompletedPasses:2,completedDirectionalCycles:2});
        assert(telemetrySamples>=140);
        const gatesBefore=gateSnapshot(),poseBefore=f.target.worldPosition.clone(),eventsBefore=arrivals.length;
        const endEvidenceJson=controller.exportItineraryEvidence('end',expectedClock);
        const endEvidence=parseRouteEvidence(endEvidenceJson);
        assert.deepEqual(endEvidence.committedWaypoints,firstEvidence.committedWaypoints);
        assert.equal(endEvidence.telemetry.completedArrivals,eventsBefore);
        const evidenceComparison=compareRouteEvidence(firstEvidence,endEvidence);
        assert.equal(evidenceComparison.status,'OBSERVED_DIFFERENCES');
        assert.equal(evidenceComparison.configurationChanged,false);
        assert.equal(evidenceComparison.reportedCounterDeltas.completedArrivals,5);
        assert.equal(evidenceComparison.reportedCounterDeltas.completedDirectionalCycles,2);
        assert(controller.stopItineraryTrace());recording=false;sampleOracle();
        const raw=controller.exportItineraryTrace(),full=parseRouteTrace(raw);
        assert.equal(full.stopReason,'manual');assert.equal(full.droppedSamples,0);
        assert.deepEqual(full.samples,expectedSamples);
        assert.equal(full.elapsedSeconds,expectedClock);
        const analysis=analyzeRouteTrace(full);
        // Independent interval oracle: accumulate directly from the samples
        // read alongside real gate/arrival assertions, never use analyzer
        // segments to compute the expected result.
        const totals={idle:0,traveling:0,'traffic-wait':0,dwelling:0,retrying:0,paused:0,completed:0,failed:0,unowned:0};
        for(let i=1;i<expectedSamples.length;i++){
          const prev=expectedSamples[i-1],q=prev.telemetry;
          const mode=q.phase&&!q.ownsActiveCommand?'unowned':q.state==='traveling'&&q.waitingForTraffic?'traffic-wait':q.state;
          totals[mode]+=expectedSamples[i].elapsedSeconds-prev.elapsedSeconds;
        }
        for(const [mode,seconds] of Object.entries(totals))near(analysis.secondsByMode[mode],seconds);
        near(Object.values(totals).reduce((x,y)=>x+y,0),expectedClock);
        assert(totals['traffic-wait']>0&&totals.retrying>0&&totals.paused>0&&totals.dwelling>0);
        assert.equal(analysis.counters.lastObservedArrivals,5);
        assert.equal(analysis.counters.positiveArrivalChanges,5);
        assert.deepEqual(analysis.notes,[]);
        const html=renderRouteTraceHtml(full);
        assert.match(html,/Traffic wait/);assert.match(html,/Retry/);assert.match(html,/NOT CERTIFIED/);
        assert(html.includes('id="sample-'+(full.totalSamples-1)+'"'));
        const same=compareRouteTraces(full,full);
        assert.equal(same.status,'OBSERVED_WINDOWS_COMPARABLE');
        assert(same.durations.every(d=>d.deltaSeconds===0));
        assert.deepEqual(gateSnapshot(),gatesBefore);assert.deepEqual(f.target.worldPosition,poseBefore);
        assert.equal(arrivals.length,eventsBefore);assert.equal(lease.followerControllerOwner(f),controller);
        // A second actual captured window is deliberately truncated. It is
        // not an independent run or matched workload; comparison must gate
        // deltas even though its source controller and committed rows match.
        assert(controller.pauseRoute());
        controller.startItineraryTrace('e2e-wrapped',2);
        controller.lateUpdate(.125);controller.lateUpdate(.125);
        assert(controller.stopItineraryTrace());
        const wrappedRaw=controller.exportItineraryTrace(),wrapped=parseRouteTrace(wrappedRaw);
        assert.equal(wrapped.droppedSamples,2);
        const limited=compareRouteTraces(full,wrapped);
        assert.equal(limited.status,'LIMITED_OBSERVATIONS');
        assert(limited.blockers.includes('AFTER_DROPPED_PREFIX'));
        assert(limited.durations.every(d=>d.deltaSeconds===null));
        assert(controller.resumeRoute());
        // Execute the installed-style offline CLI chain over actual exports,
        // with separate temp files. The CLI uses the same strict reader.
        const folder=fs.mkdtempSync(path.join(os.tmpdir(),'route-diagnostics-e2e-'));
        try{
          const write=(name,raw)=>{const file=path.join(folder,name);fs.writeFileSync(file,raw);return file;};
          const beforeFile=write('before.json',firstEvidenceJson),afterFile=write('after.json',endEvidenceJson);
          const traceFile=write('trace.json',raw),wrappedFile=write('wrapped.json',wrappedRaw);
          const run=(name,args,code)=>{
            const p=cp.spawnSync(process.execPath,[path.join(root,'docs','native-qa',name),...args],{encoding:'utf8',maxBuffer:8*1024*1024});
            assert.equal(p.status,code,p.stderr);return p.stdout;
          };
          const cliEvidence=JSON.parse(run('compare-route-itinerary.cjs',[beforeFile,afterFile],1));
          assert.deepEqual(cliEvidence.reportedCounterDeltas,evidenceComparison.reportedCounterDeltas);
          const cliAnalysis=JSON.parse(run('analyze-route-trace.cjs',[traceFile],0));
          assert.deepEqual(cliAnalysis.secondsByMode,analysis.secondsByMode);
          const hash=require('node:crypto').createHash('sha256').update(raw).digest('hex');
          assert.equal(cliAnalysis.inputSha256,hash);
          const cliHtml=run('view-route-trace.cjs',[traceFile],0);
          assert.equal(cliHtml,renderRouteTraceHtml(full,hash)+'\n');
          const cliComparison=JSON.parse(run('compare-route-traces.cjs',[traceFile,wrappedFile],1));
          assert.deepEqual(cliComparison.blockers,limited.blockers);
          assert.equal(cliComparison.inputSha256.before,hash);
          assert.equal(JSON.parse(run('compare-route-traces.cjs',[traceFile,traceFile],0)).status,'OBSERVED_WINDOWS_COMPARABLE');
        }finally{fs.rmSync(folder,{recursive:true,force:true});}
        assert.deepEqual(gateSnapshot(),gatesBefore);assert.equal(arrivals.length,eventsBefore);
        controller.stopRoute();assert.equal(lease.followerControllerOwner(f),undefined);
        assert.equal(f.routeArrivalDirection,null);assert.equal(cycleGate.count(low,0),1);
        const stopped=validateRouteTelemetry(controller.getItineraryTelemetry());
        assert.equal(stopped.state,'idle');assert.equal(stopped.completedArrivals,0);
        assert.equal(stopped.ownsActiveCommand,false);assert.equal(stopped.remainingArrivalsThisPass,null);
        assert.equal(stopped.committedWaypointCount,0);assert.equal(stopped.retryBudget,0);
        f.onDisable();assert.equal(cycleGate.count(low,0),0);
      }finally{
        controller.onDestroy();f.onDestroy();high.onDisable();low.onDisable();
      }
      assert.equal(cycleGate.waiting(high,1),0);assert.equal(cycleGate.waiting(low,0),0);
      assert.equal(cycleGate.count(high,1),0);assert.equal(cycleGate.count(low,0),0);
      console.log('DIRECTIONAL ITINERARY E2E PASS: two cycles, gate waits, topology recovery, exact entry retry, reservation and lease cleanup, scalar telemetry/IPC parity, real recorder/evidence export, offline CLI chain and read-only gate/pose checks.');
    }
    const legacyArrival=makeFollower(JunctionMode.Off);
    legacyArrival.routeDestination=a;
    legacyArrival.routeDestinationProgress=.3;
    legacyArrival.stopOnRouteArrival=true;
    legacyArrival.update(1.5);
    assert(!legacyArrival.routeArrived);
    assert(legacyArrival.isPlaying);
    assert.equal(legacyArrival.node.events.filter(e=>e.name==='spline-route-arrived').length,0);
    // Phase 3.6 — opt-in exit occupancy with deterministic stall/resume.
    const {getSplineTrafficOccupancy,getSplineTrafficQueueLength,inspectSplineRoute}=require(path.join(out,'Core','SplineNetwork.js'));
    const {SplineJunctionLink:TrafficLink}=require(path.join(out,'Components','SplineJunction.js'));
    const {splineTrafficGate}=require(path.join(out,'Core','SplineTrafficGate.js'));
    splineTrafficGate.clear();
    exit.maxFollowers=1; // capacity applies only to followers that opted in
    assert.equal(exit.maxFollowers,1);
    const holder=makeFollower(JunctionMode.ShortestRoute);
    holder.enableTrafficCapacity=true;
    holder.followRouteTo(b,.85,false);
    holder.update(2.5);
    assert.equal(holder.currentSpline,b);
    assert.equal(getSplineTrafficOccupancy(junction,1),1);
    assert(holder.trafficReservation);
    const waiter=makeFollower(JunctionMode.ShortestRoute);
    waiter.enableTrafficCapacity=true;
    waiter.followRouteTo(b,.85,false);
    waiter.update(2.5);
    assert.equal(waiter.currentSpline,a);
    near(waiter.currentProgress,.5);
    assert(waiter.isWaitingForTraffic);
    assert(waiter.isPlaying);
    assert.equal(waiter.node.events.filter(e=>e.name==='spline-traffic-blocked').length,1);
    const diagnostics=waiter.inspectRouteTo(b,.85);
    assert.equal(diagnostics.status,'reachable',
      'Capacity saturation does not mark graph unreachable');
    assert.equal(diagnostics.saturatedExits,1);
    assert.equal(diagnostics.linkCount,2);
    assert.equal(diagnostics.waitingFollowers,1);
    const invalid=inspectSplineRoute(a,-.5,b,.85);
    assert.equal(invalid.status,'invalid');
    const disconnected=inspectSplineRoute(a,.1,b,.85,{junctions:[]});
    assert.equal(disconnected.status,'unreachable');
    waiter.update(.5);
    assert.equal(waiter.node.events.filter(e=>e.name==='spline-traffic-blocked').length,1,
      'Wait retry does not spam On Blocked');
    assert.equal(waiter.currentSpline,a);
    const later=makeFollower(JunctionMode.ShortestRoute);
    later.enableTrafficCapacity=true;later.followRouteTo(b,.85,false);
    later.update(2.5);
    assert.equal(waiter.trafficQueuePosition,1);
    assert.equal(later.trafficQueuePosition,2);
    assert.equal(getSplineTrafficQueueLength(junction,1),2);
    holder.onDisable();
    assert.equal(getSplineTrafficOccupancy(junction,1),0);
    later.update(.2); // Later update first must NOT cut ahead in FIFO.
    assert.equal(later.currentSpline,a);
    assert(later.isWaitingForTraffic);
    waiter.update(.2);
    assert.equal(waiter.currentSpline,b,'Waiter resumes after capacity is released');
    assert(!waiter.isWaitingForTraffic);
    assert.equal(getSplineTrafficOccupancy(junction,1),1);
    assert.equal(getSplineTrafficQueueLength(junction,1),1);
    const legacyTraffic=makeFollower(JunctionMode.FirstOther);
    legacyTraffic.update(2.5);
    assert.equal(legacyTraffic.currentSpline,b,
      'Legacy follower bypasses traffic gate without opt-in');
    assert.equal(getSplineTrafficOccupancy(junction,1),1);
    waiter.setCurrentSpline(a,0);
    later.update(.2);
    assert.equal(later.currentSpline,b,'Second waiter receives released slot');
    assert(!later.isWaitingForTraffic);
    later.onDisable();
    assert.equal(getSplineTrafficOccupancy(junction,1),0,
      'Manual teleport releases reserved traffic slot');
    const unrestricted=makeFollower(JunctionMode.ShortestRoute);
    unrestricted.enableTrafficCapacity=true;unrestricted.followRouteTo(b,.85,false);
    exit.maxFollowers=0;unrestricted.update(2.5);
    assert.equal(unrestricted.currentSpline,b);
    assert.equal(getSplineTrafficOccupancy(junction,1),0,
      'Unlimited exit requires no managed reservation');
    // When a waiting destination is removed, follower must not transfer.
    exit.maxFollowers=1;
    const holder2=makeFollower(JunctionMode.ShortestRoute);
    holder2.enableTrafficCapacity=true;holder2.followRouteTo(b,.85,false);
    holder2.update(2.5);
    const abandoned=makeFollower(JunctionMode.ShortestRoute);
    abandoned.enableTrafficCapacity=true;abandoned.followRouteTo(b,.85,false);
    abandoned.update(2.5);
    assert(abandoned.isWaitingForTraffic);
    exit.spline=null;
    abandoned.update(.2);
    assert(!abandoned.isWaitingForTraffic);
    assert.equal(abandoned.currentSpline,a);
    exit.spline=b;
    holder2.onDestroy();
    abandoned.onDestroy();unrestricted.onDestroy();waiter.onDestroy();
    assert.equal(getSplineTrafficOccupancy(junction,1),0);
    exit.maxFollowers=0;
    splineTrafficGate.clear();
    // Occupancy-aware alternative: two exits from the same Junction to B,
    // the closer exit is full but a farther one is still reachable.
    const alternative=new TrafficLink();
    alternative.spline=b;alternative.progress=0;alternative.maxFollowers=1;
    junction.connections=[entry,exit,alternative];exit.maxFollowers=1;
    const primary=makeFollower(JunctionMode.ShortestRoute);
    primary.enableTrafficCapacity=true;primary.followRouteTo(b,.85,false);
    primary.update(2.5);
    assert.equal(primary.currentSpline,b);
    near(primary.currentProgress,.225); // .1 + (.5 / duration 4)
    assert.equal(getSplineTrafficOccupancy(junction,1),1);
    const alternateFollower=makeFollower(JunctionMode.ShortestRoute);
    alternateFollower.enableTrafficCapacity=true;
    alternateFollower.rerouteAroundTraffic=true;
    alternateFollower.followRouteTo(b,.85,false);
    alternateFollower.update(2.5);
    assert.equal(alternateFollower.currentSpline,b);
    assert.equal(getSplineTrafficOccupancy(junction,2),1);
    assert.equal(alternateFollower.node.events.filter(e=>e.name==='spline-traffic-rerouted').length,1);
    assert.equal(alternateFollower.node.events.filter(e=>e.name==='spline-traffic-blocked').length,0);
    const congested=makeFollower(JunctionMode.ShortestRoute);
    congested.enableTrafficCapacity=true;congested.rerouteAroundTraffic=true;
    congested.followRouteTo(b,.85,false);congested.update(2.5);
    assert(congested.isWaitingForTraffic,'No alternate -> FIFO on shortest exit');
    assert.equal(congested.trafficQueuePosition,1);
    primary.onDisable();
    congested.update(.2);
    assert.equal(congested.currentSpline,b,
      'Recalculate at retry and admit oldest queued follower');
    assert(!congested.isWaitingForTraffic);
    alternateFollower.onDisable();congested.onDisable();primary.onDestroy();
    assert.equal(getSplineTrafficOccupancy(junction,1),0);
    assert.equal(getSplineTrafficOccupancy(junction,2),0);
    exit.maxFollowers=0;
    junction.connections=[entry,exit];
    splineTrafficGate.clear();
    // Phase 3.6b2b — manual red/green and priority tiers at a shared exit.
    const {JunctionTrafficSignal}=require(path.join(out,'Components','SplineJunction.js'));
    exit.maxFollowers=1;
    assert.equal(exit.trafficSignal,JunctionTrafficSignal.Green,
      'Existing links default to Green');
    assert(junction.setTrafficSignal(1,JunctionTrafficSignal.Red));
    assert.equal(junction.getTrafficSignal(1),JunctionTrafficSignal.Red);
    assert(!junction.setTrafficSignal(1,JunctionTrafficSignal.Red),
      'No duplicate signal change event');
    assert(!junction.setTrafficSignal(300,JunctionTrafficSignal.Green));
    assert.equal(junction.node.events.filter(x=>x.name==='spline-traffic-signal-changed').length,1);
    const low=makeFollower(JunctionMode.ShortestRoute);
    low.enableTrafficCapacity=true;low.trafficPriority=0;
    low.followRouteTo(b,.85,false);low.update(2.5);
    assert(low.isWaitingForTraffic);near(low.currentProgress,.5);
    assert.equal(low.node.events.at(-1).payload.trafficSignal,JunctionTrafficSignal.Red);
    const high=makeFollower(JunctionMode.ShortestRoute);
    high.enableTrafficCapacity=true;high.trafficPriority=9;
    high.followRouteTo(b,.85,false);high.update(2.5);
    assert(high.isWaitingForTraffic);
    assert.equal(high.trafficQueuePosition,1);
    assert.equal(low.trafficQueuePosition,2);
    assert.equal(getSplineTrafficQueueLength(junction,1),2);
    assert.equal(low.inspectRouteTo(b,.85).redExits,1);
    assert(junction.setTrafficSignal(1,JunctionTrafficSignal.Green));
    low.update(.2);
    assert(low.isWaitingForTraffic,'Low-priority cannot jump queue after Green');
    high.update(.2);
    assert.equal(high.currentSpline,b,'High priority crosses first');
    assert.equal(getSplineTrafficOccupancy(junction,1),1);
    assert.equal(low.trafficQueuePosition,1);
    high.onDisable();low.update(.2);
    assert.equal(low.currentSpline,b,'FIFO follower crosses after priority release');
    low.onDisable();
    assert.equal(getSplineTrafficOccupancy(junction,1),0);
    assert.equal(getSplineTrafficQueueLength(junction,1),0);
    // Red also reroutes around an unlimited exit; traffic on alternate
    // still goes through atomic admission, never mutates the graph.
    exit.maxFollowers=0;
    const greenAlternative=new TrafficLink();
    greenAlternative.spline=b;greenAlternative.progress=0;
    greenAlternative.maxFollowers=0;
    junction.connections=[entry,exit,greenAlternative];
    junction.setTrafficSignal(1,JunctionTrafficSignal.Red);
    const signalReroute=makeFollower(JunctionMode.ShortestRoute);
    signalReroute.enableTrafficCapacity=true;
    signalReroute.rerouteAroundTraffic=true;
    signalReroute.followRouteTo(b,.85,false);
    signalReroute.update(2.5);
    assert.equal(signalReroute.currentSpline,b,
      'Red primary exit reroutes over Green alternate');
    assert.equal(signalReroute.node.events.filter(x=>x.name==='spline-traffic-rerouted').length,1);
    const optOut=makeFollower(JunctionMode.FirstOther);
    optOut.update(2.5);
    assert.equal(optOut.currentSpline,b,
      'Legacy non-opt-in follower is unaffected by manual signal');
    signalReroute.onDestroy();optOut.onDestroy();
    junction.connections=[entry,exit];
    junction.setTrafficSignal(1,JunctionTrafficSignal.Green);
    exit.maxFollowers=0;
    splineTrafficGate.clear();
    // Phase 3.6b2 — opt-in world-arc headway works with gameplay traversal,
    // including paused obstacles, reverse direction, runtime toggling, cleanup.
    const {splineHeadwayRegistry}=require(path.join(out,'Core','SplineHeadway.js'));
    splineHeadwayRegistry.clear();
    const road={...source,node:new Node('headway-road'),closed:false,
      segmentCount:1,samplesPerCurve:32,
      evaluateWorldPosition:t=>new Vec3(t*10,0,0)};
    road.node.worldMatrix={m00:1,m05:1,m10:1,m12:0,m13:0,m14:0};
    const headFollower=(progress,direction=1)=>{
       const f=new SplineAnimate();f.node=new Node('headway-'+progress);
       f.target=new Node('headway-target-'+progress);
       f.spline=road;f.alignToSpline=false;f.duration=4;
       f.method=AnimateMethod.Time;f.loopMode=LoopMode.Once;
       f.startProgress=progress;f.playOnStart=true;
       f.enableHeadway=true;f.headwayWorldGap=2;f.headwayBrakeDistance=0;
       f.onEnable();
       if(direction===-1)f.setCurrentSpline(road,progress,-1);
       return f;
    };
    // Geometry witness uses fresh bounds and exact same-pose values.
    // Stub alignment eligibility only (native quaternion math is not
    // implemented by this mock); actual geometry adapter stays active.
    {
      const f=headFollower(0);f.enablePhysicalMotion=true;f.enableProximityAvoidance=true;
      f.alignToSpline=true;f.proximityUseColliderBounds=true;f.proximityUseBoxObb=true;
      const identity=(x=0)=>({m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,m08:0,m09:0,m10:1,m12:x,m13:0,m14:0});
      const saved=road.node.worldMatrix;road.node.worldMatrix=identity();
      f.target.worldMatrix=identity();
      const body=new BoxCollider();body.node=f.target;f.proximityCollider=body;
      f.inspectFrozenFrameAlignment=()=>({status:'eligible',revision:'fixture'});
      f.alignedWorldRotation=()=>new Quat();
      const witness=f.captureFrozenFrameGeometry(0,.2,1);
      assert.equal(witness.status,'eligible',witness.reason);
      assert(Object.isFrozen(witness.localShape.box.half));
      assert(f.isFrozenFrameGeometryCurrent(witness));
      const originalTargetMatrix=f.target.worldMatrix;
      for(const bad of [{...identity(),m00:2},{...identity(),m00:-1},
          {...identity(),m04:.5},{...identity(),m00:2,m05:2,m10:2}]){
        f.target.worldMatrix=bad;
        assert.equal(f.captureFrozenFrameGeometry(0,.2,1).reason,'target-transform');
        assert(!f.isFrozenFrameGeometryCurrent(witness));
        assert.equal(f.inspectFrozenFrameAdmissionCandidate(0,.2,{tolerance:.05,modelAllowance:.001},1).status,'unavailable');
      }
      f.target.worldMatrix=originalTargetMatrix;
      const originalParent=f.target.parent,parent=new Node('nonrigid-parent');
      parent.worldMatrix={...identity(),m00:2};f.target.parent=parent;
      assert.equal(f.captureFrozenFrameGeometry(0,.2,1).reason,'target-transform');
      f.target.parent=originalParent;
      assert(f.isFrozenFrameGeometryCurrent(witness));
      body.size.x=2;body.worldBounds.halfExtents.x=1;
      assert(!f.isFrozenFrameGeometryCurrent(witness));
      body.size.x=1;body.worldBounds.halfExtents.x=.5;
      assert(f.isFrozenFrameGeometryCurrent(witness));
      body.enabled=false;assert(!f.isFrozenFrameGeometryCurrent(witness));body.enabled=true;
      f.target.worldPosition.x=.01;assert(!f.isFrozenFrameGeometryCurrent(witness));f.target.worldPosition.x=0;
      road.node.worldMatrix.m12=.001;assert(!f.isFrozenFrameGeometryCurrent(witness));
      road.node.worldMatrix.m12=0;
      // Explicit diagnostic only. Mock compiler output here to test the
      // adapter/registry handoff independently of the native alignment stub.
      const originalCompiler=road.compileProgressFrozenFramePieces;
      const {splineProximityRegistry}=require(path.join(out,'Core','SplineProximity.js'));
      // Q2g4a: actual native-shape adapter with mocked alignment only.
      // Preparation cannot publish motion or write pose/progress.
      const oldMethod=f.method,oldHeadway=f.enableHeadway;
      f.method=AnimateMethod.Speed;f.enableHeadway=false;
      splineProximityRegistry.remove(f);
      assert.equal(f.captureMovingMotionProposal(.2,.1,.001).reason,'registered-start');
      const live=f.physicalPrimitive();
      splineProximityRegistry.setAnchoredPrimitive(f,live.anchor,live.primitive);
      const beforeProposalRevision=splineProximityRegistry.staticRevision;
      const moving=f.captureMovingMotionProposal(.2,.1,.001);
      assert.equal(moving.status,'prepared',moving.reason);
      assert.equal(moving.proposal.model,'position-then-rotation');
      assert.equal(moving.proposal.phases.length,2);
      assert.equal(moving.proposal.phases[0].motion.displacement.x,2);
      assert.equal(moving.proposal.phases[1].motion.displacement.x,0);
      assert.equal(moving.nativeCertified,false);
      assert(Object.isFrozen(moving.proposal.phases[0].motion.pivot));
      assert(f.isMovingMotionProposalCurrent(moving));
      const groupReport=SplineAnimate.inspectMovingMotionGroup([moving],
        {maxDispatches:2,maxPairTests:32,maxRigidIntervals:256,maxBroadphaseCells:4096,maxBroadphaseCandidates:1024});
      assert.equal(groupReport.status,'candidate-clear',groupReport.reason);
      assert.equal(groupReport.phases.length,2);
      assert.equal(groupReport.nativeCertified,false);
      const orderedReport=SplineAnimate.inspectMovingMotionWriteOrder([moving],
        {maxDispatches:4,maxPairTests:32,maxRigidIntervals:256,maxBroadphaseCells:8192,maxBroadphaseCandidates:2048});
      assert.equal(orderedReport.status,'candidate-clear',orderedReport.reason);
      assert.equal(orderedReport.sequential.steps.length,2);
      assert.equal(orderedReport.sequential.status,'clear');
      assert.equal(f.target.worldPosition.x,0);
      assert.equal(splineProximityRegistry.staticRevision,beforeProposalRevision);
      assert.equal(splineProximityRegistry.getExplicitMotion(f),null);
      assert.equal(f.target.worldPosition.x,0);assert.equal(f.currentProgress,0);
      f.proximityPredictAgents=true;
      assert.equal(f.captureMovingMotionProposal(.2,.1,.001).reason,'runtime-settings');
      assert(!f.isMovingMotionProposalCurrent(moving));f.proximityPredictAgents=false;
      assert(f.isMovingMotionProposalCurrent(moving));
      body.size.x=2;body.worldBounds.halfExtents.x=1;
      assert(!f.isMovingMotionProposalCurrent(moving));
      assert.equal(f.captureMovingMotionProposal(.2,.1,.001).reason,'registered-geometry');
      body.size.x=1;body.worldBounds.halfExtents.x=.5;
      splineProximityRegistry.setAnchoredPrimitive(f,live.anchor,live.primitive);
      assert(!f.isMovingMotionProposalCurrent(moving));
      assert.equal(f.captureMovingMotionProposal(.2,0,.001).reason,'settings');
      const stationaryProposal=f.captureMovingMotionProposal(0,.1,.001);
      assert.equal(stationaryProposal.status,'prepared',stationaryProposal.reason);
      assert.equal(stationaryProposal.proposal.phases.length,2);
      const commitCaps={maxDispatches:4,maxPairTests:32,maxRigidIntervals:256,maxBroadphaseCells:8192,maxBroadphaseCandidates:2048};
      const liveWriter={
        isContextCurrent:()=>f.target.isValid&&f.currentProgress===0,
        read(owner){
          assert.equal(owner,f);
          return {position:f.target.worldPosition,rotation:f.target.worldRotation,shape:f.physicalPrimitive().primitive};
        },
        writePosition(owner,p){
          assert.equal(owner,f);
          const value=new Vec3(p.x,p.y,p.z);
          f.target.setWorldPosition(value);body.worldBounds.center=value;
          f.target.worldMatrix=identity(p.x);
        },
        writeRotation(owner,q){
          assert.equal(owner,f);f.target.setWorldRotation(new Quat(q.x,q.y,q.z,q.w));
        },
      };
      const commitProposal=f.captureMovingMotionProposal(.2,.1,.001);
      assert.equal(commitProposal.status,'prepared',commitProposal.reason);
      const beforeCommitRevision=splineProximityRegistry.staticRevision;
      const written=SplineAnimate.commitMovingMotionWriteOrder([commitProposal],commitCaps,liveWriter);
      assert.equal(written.status,'committed',written.reason);
      assert.equal(written.verified,2);
      assert.equal(f.target.worldPosition.x,2);
      assert.equal(f.currentProgress,0,'External scheduler owns progress reconciliation');
      assert.equal(splineProximityRegistry.staticRevision,beforeCommitRevision);
      assert.equal(SplineAnimate.commitMovingMotionWriteOrder([commitProposal],commitCaps,liveWriter).status,'held');
      liveWriter.writePosition(f,new Vec3());
      splineProximityRegistry.remove(f);
      f.method=oldMethod;f.enableHeadway=oldHeadway;
      const registryBefore=splineProximityRegistry.size;
      road.compileProgressFrozenFramePieces=(_from,_to,shape)=>({
        status:'bounded',reason:'proved',visited:1,pieces:[{
          start:{x:0,y:0,z:0},end:{x:2,y:0,z:0},shape,padding:.01}]});
      const opts={tolerance:.05,modelAllowance:.001};
      f.proximitySafetyGap=.1;
      const shadow=f.compareFrozenFrameLookahead(0,.2,opts,1);
      assert.equal(shadow.status,'compared',shadow.reason);
      assert.equal(shadow.comparison,'both-clear');assert.equal(shadow.pieceCount,1);
      assert.equal(f.currentProgress,0);assert.equal(f.target.worldPosition.x,0);
      assert.equal(splineProximityRegistry.size,registryBefore);
      // Mock ideal samples only; native evaluator and current readback
      // are measured independently without writing a pose.
      const oldAlign=f.inspectFrozenFrameAlignment,oldIdeal=road.sampleProgressIdealFrozenFrame;
      f.inspectFrozenFrameAlignment=()=>({status:'eligible',revision:'fixture',segment:0,localUp:new Vec3(0,1,0)});
      road.sampleProgressIdealFrozenFrame=p=>({position:new Vec3(p*10+.002,0,0),
          axes:[new Vec3(1,0,0),new Vec3(0,1,0),new Vec3(0,0,1)],segment:0,u:p});
      const measured=f.measureFrozenFrameNativeError(0,.2,.001,5,1);
      assert.equal(measured.status,'measured',measured.reason);
      assert.equal(measured.samples.length,5);near(measured.observedMax,.002);
      assert.equal(measured.observedWithinAllowance,false);assert.equal(measured.continuousBound,false);
      assert.equal(measured.nativeCertified,false);assert.equal(f.target.worldPosition.x,0);
      assert.equal(f.measureFrozenFrameNativeError(0,.2,.003,5,1).observedWithinAllowance,true);
      assert.equal(f.measureFrozenFrameNativeError(0,.2,.003,258,1).status,'unavailable');
      f.inspectFrozenFrameAlignment=oldAlign;road.sampleProgressIdealFrozenFrame=oldIdeal;
      const candidate=f.inspectFrozenFrameAdmissionCandidate(0,.2,opts,1);
      assert.equal(candidate.status,'candidate-clear',candidate.reason);
      assert.equal(candidate.runtimeAuthority,'orbit-sphere');assert.equal(candidate.nativeCertified,false);
      assert.equal(candidate.orbitLimited,false);
      f.proximityPredictAgents=true;
      assert.equal(f.inspectFrozenFrameAdmissionCandidate(0,.2,opts,1).reason,'prediction-not-supported');
      f.proximityPredictAgents=false;
      assert.equal(f.inspectFrozenFrameAdmissionCandidate(.1,.2,opts,1).reason,'current-pose-required');
      const shadowObstacle={};
      splineProximityRegistry.set(shadowObstacle,new Vec3(1,.8,0),.05);
      const narrow=f.compareFrozenFrameLookahead(0,.2,opts,1);
      assert.equal(narrow.status,'compared',narrow.reason);
      assert.equal(narrow.comparison,'orbit-limited-only');
      const budget=f.compareFrozenFrameLookahead(0,.2,{...opts,maxPairTests:0},1);
      assert.equal(budget.comparison,'inconclusive');
      const write=f.inspectFrozenFramePoseWrite(0,.2,.001,256,1);
      assert.equal(write.status,'compared',write.reason);
      assert.equal(write.comparison,'orbit-limited-only');
      assert.equal(write.legs.length,2);
      assert(write.legs.every(l=>l.status==='clear'));
      const candidateNarrow=f.inspectFrozenFrameAdmissionCandidate(0,.2,opts,1);
      assert.equal(candidateNarrow.status,'candidate-clear',candidateNarrow.reason);
      assert.equal(candidateNarrow.orbitLimited,true);
      assert.equal(candidateNarrow.runtimeAuthority,'orbit-sphere');
      assert.equal(f.inspectFrozenFrameAdmissionCandidate(0,.2,{...opts,maxPairTests:0},1).status,'inconclusive');
      const originalShadow=f.compareFrozenFrameLookahead;
      f.compareFrozenFrameLookahead=function(...args){
        const result=originalShadow.apply(this,args);
        // Republish even identical obstacle geometry: the two queries
        // must never be combined across a registry publication.
        splineProximityRegistry.set(shadowObstacle,new Vec3(1,.8,0),.05);
        return result;
      };
      assert.equal(f.inspectFrozenFrameAdmissionCandidate(0,.2,opts,1).reason,'stale-context');
      f.compareFrozenFrameLookahead=originalShadow;
      const writeBudget=f.inspectFrozenFramePoseWrite(0,.2,.001,0,1);
      assert.equal(writeBudget.writeStatus,'budget');assert.equal(writeBudget.legs.length,1);
      assert.equal(writeBudget.intervals,0);
      assert.equal(f.target.worldPosition.x,0);assert.equal(f.currentProgress,0);
      assert.equal(f.inspectFrozenFramePoseWrite(0,.2,0,256,1).status,'unavailable');
      splineProximityRegistry.remove(shadowObstacle);
      const stationaryWrite=f.inspectFrozenFramePoseWrite(0,0,.001,256,1);
      assert.equal(stationaryWrite.writeStatus,'clear');
      assert.equal(stationaryWrite.legs.length,2);
      road.compileProgressFrozenFramePieces=()=>({status:'unresolved',reason:'budget',
          visited:1,pieces:[],covered:{segment:0,u:0}});
      assert.equal(f.compareFrozenFrameLookahead(0,.2,opts,1).status,'incomplete');
      assert.equal(f.compareFrozenFrameLookahead(0,.2,{...opts,modelAllowance:0},1).status,'unavailable');
      assert.equal(f.compareFrozenFrameLookahead(.2,0,opts,1).status,'unavailable');
      road.compileProgressFrozenFramePieces=originalCompiler;
      road.node.worldMatrix=saved;f.onDisable();
    }
    // Physical headway treats registered positions as stationary during
    // each proposal. Legacy brake range must not scale the analytic ramp.
    {
      const leader=headFollower(.8);leader.pause();
      const follower=headFollower(0);follower.enablePhysicalMotion=true;
      follower.method=AnimateMethod.Speed;follower.speed=6;follower.headwayBrakeDistance=100;
      follower.physicalAcceleration=2;follower.physicalDeceleration=4;
      follower.update(1);near(follower.target.worldPosition.x,1);near(follower.currentPhysicalSpeed,2);
      follower.update(1);assert(follower.currentPhysicalSpeed>2&&follower.currentProgress<.6);
      follower.update(5);near(follower.target.worldPosition.x,6);near(follower.currentPhysicalSpeed,0);
      assert(follower.isPlaying&&follower.isHeadwayBlocked&&!follower.physicalEmergencyStop);
      follower.update(.5);near(follower.currentProgress,.6);
      assert.equal(follower.node.events.filter(e=>e.name==='spline-headway-blocked').length,1);
      leader.seek(1);follower.update(.5);near(follower.target.worldPosition.x,6.25);near(follower.currentPhysicalSpeed,1);
      assert(!follower.isHeadwayBlocked);
      assert.equal(follower.node.events.filter(e=>e.name==='spline-headway-cleared').length,1);
      // A suddenly closer leader forces an explicit emergency clamp.
      follower.update(.5);leader.seek(.91);follower.update(1);
      assert(follower.currentProgress<=.71+1e-8);
      assert(follower.isHeadwayBlocked&&follower.physicalEmergencyStop);
      follower.pause();assert(!follower.physicalEmergencyStop);
      leader.onDisable();follower.onDisable();
      const backLeader=headFollower(.2,-1),backFollower=headFollower(.8,-1);backLeader.pause();
      backFollower.method=AnimateMethod.Speed;backFollower.enablePhysicalMotion=true;backFollower.speed=5;
      backFollower.update(5);near(backFollower.currentProgress,.4);near(backFollower.currentPhysicalSpeed,0);
      assert(backFollower.isPlaying&&backFollower.isHeadwayBlocked);
      backLeader.onDisable();backFollower.onDisable();
      // A marker callback can tighten the leader gap mid-tick. The final
      // pose must obey the new bound rather than the original proposal.
      const callbackLeader=headFollower(.9);callbackLeader.pause();
      const callbackFollower=headFollower(0);callbackFollower.method=AnimateMethod.Speed;
      callbackFollower.enablePhysicalMotion=true;callbackFollower.speed=6;
      const marker=new SplineTrigger();marker.node=new Node('physical-headway-marker');
      marker.spline=road;marker.progress=.2;marker.onEnable();
      marker.fire=()=>callbackLeader.seek(.45);
      callbackFollower.update(5);near(callbackFollower.currentProgress,.25);
      assert(callbackFollower.isHeadwayBlocked&&callbackFollower.physicalEmergencyStop);
      marker.onDisable();callbackLeader.onDisable();callbackFollower.onDisable();
      assert.equal(splineHeadwayRegistry.size,0);
    }
    // Physical FirstOther stops at the actual coincident junction before
    // touching FIFO. Denied transfers wait; successful ones resume from zero.
    {
      const {JunctionTrafficSignal:PhysicalSignal}=require(path.join(out,'Components','SplineJunction.js'));
      const src={...road,node:new Node('physical-junction-src')};
      let dstRevision=1;
      const dst={...road,node:new Node('physical-junction-dst'),getRevision:()=>dstRevision,
        evaluateWorldPosition:p=>new Vec3(5+p*10,0,0)};
      src.node.worldMatrix=road.node.worldMatrix;dst.node.worldMatrix=road.node.worldMatrix;
      const gate=new SplineJunction();gate.node=new Node('physical-gate');
      const from=new SplineJunctionLink();from.spline=src;from.progress=.5;
      const to=new SplineJunctionLink();to.spline=dst;to.progress=0;to.maxFollowers=1;
      to.trafficSignal=PhysicalSignal.Red;gate.connections=[from,to];gate.onEnable();
      let reaches=0,switches=0;
      gate.onReach=[()=>reaches++];gate.onSwitch=[e=>{switches++;near(e.target.worldPosition.x,5);}];
      const make=()=>{
        const f=new SplineAnimate();f.node=new Node('physical-gate-car');f.target=new Node('physical-gate-target');
        f.spline=src;f.alignToSpline=false;f.method=AnimateMethod.Speed;f.loopMode=LoopMode.Once;
        f.enablePhysicalMotion=true;f.enableTrafficCapacity=true;f.junctionMode=JunctionMode.FirstOther;
        f.speed=6;f.onEnable();return f;
      };
      const first=make(),second=make();
      first.update(1);near(first.target.worldPosition.x,1);near(first.currentPhysicalSpeed,2);
      assert.equal(splineTrafficGate.waiting(gate,1),0);
      first.update(5);near(first.currentProgress,.5);near(first.currentPhysicalSpeed,0);
      assert(first.isWaitingForTraffic&&first.isPlaying&&!first.physicalEmergencyStop);
      assert.equal(splineTrafficGate.waiting(gate,1),1);
      second.update(6);assert(second.isWaitingForTraffic);
      assert.equal(splineTrafficGate.waiting(gate,1),2);assert.equal(reaches,2);
      gate.setTrafficSignal(1,PhysicalSignal.Green);
      second.update(1);assert(second.isWaitingForTraffic);
      first.update(1);assert.equal(first.currentSpline,dst);near(first.currentPhysicalSpeed,0);
      assert.equal(switches,1);assert.equal(splineTrafficGate.count(gate,1),1);
      second.update(1);assert(second.isWaitingForTraffic);
      first.update(1);near(first.target.worldPosition.x,6);near(first.currentPhysicalSpeed,2);
      first.onDisable();second.update(1);assert.equal(second.currentSpline,dst);near(second.currentPhysicalSpeed,0);
      assert.equal(switches,2);assert.equal(reaches,2);second.onDisable();
      // Default mode remains stopped. Rolling is separate opt-in.
      const rolling=make();assert.equal(rolling.physicalRollingJunctions,false);
      rolling.physicalRollingJunctions=true;rolling.update(3);
      assert.equal(rolling.currentSpline,dst);near(rolling.target.worldPosition.x,9);
      near(rolling.currentPhysicalSpeed,6);assert(!rolling.physicalEmergencyStop);
      rolling.onDisable();
      // Same elapsed time split around the seam produces the same result
      // for this stationary, aligned two-leg geometry.
      const split=make();split.physicalRollingJunctions=true;
      for(let i=0;i<12;i++)split.update(.25);
      assert.equal(split.currentSpline,dst);near(split.target.worldPosition.x,9);
      near(split.currentPhysicalSpeed,6);split.onDisable();
      const reentrant=make();reentrant.physicalRollingJunctions=true;
      gate.onSwitch=[()=>reentrant.update(10)];
      reentrant.update(3);near(reentrant.target.worldPosition.x,9);
      reentrant.onDisable();
      gate.onSwitch=[e=>near(e.target.worldPosition.x,5)];
      const callbackPause=make();callbackPause.physicalRollingJunctions=true;
      gate.onSwitch=[()=>callbackPause.pause()];
      callbackPause.update(3);near(callbackPause.target.worldPosition.x,5);
      near(callbackPause.currentPhysicalSpeed,0);assert(!callbackPause.isPlaying);callbackPause.onDisable();
      gate.onSwitch=[e=>near(e.target.worldPosition.x,5)];
      const late=make();late.physicalRollingJunctions=true;
      gate.onReach=[()=>gate.setTrafficSignal(1,PhysicalSignal.Red)];
      late.update(3);assert(late.isWaitingForTraffic);near(late.currentPhysicalSpeed,0);
      assert(late.physicalEmergencyStop);gate.setTrafficSignal(1,PhysicalSignal.Green);
      late.update(.1);assert.equal(late.currentSpline,dst);near(late.currentPhysicalSpeed,0);late.onDisable();
      gate.onReach=[];
      // Corner: a coincident but perpendicular exit must stop.
      dst.evaluateWorldPosition=p=>new Vec3(5,p*10,0);dstRevision++;
      const corner=make();corner.physicalRollingJunctions=true;corner.update(5);
      assert.equal(corner.currentSpline,dst);near(corner.currentPhysicalSpeed,0);corner.onDisable();
      dst.evaluateWorldPosition=p=>new Vec3(5+p*10,0,0);dstRevision++;
      // A short destination must already be included in braking lookahead.
      const short=make();short.physicalRollingJunctions=true;
      dst.evaluateWorldPosition=p=>new Vec3(5+p,0,0);dstRevision++;
      short.update(2.4);
      assert.equal(short.currentSpline,dst);
      assert(short.target.worldPosition.x>5&&short.target.worldPosition.x<6);
      assert(short.currentPhysicalSpeed>0&&short.currentPhysicalSpeed<=Math.sqrt(8)+1e-7,
        JSON.stringify({speed:short.currentPhysicalSpeed,error:short.physicalMotionError}));
      short.update(1);near(short.target.worldPosition.x,6);near(short.currentPhysicalSpeed,0);short.onDisable();
      dst.evaluateWorldPosition=p=>new Vec3(5+p*10,0,0);dstRevision++;
      // ShortestRoute with a destination in the middle of the next spline.
      const routed=make();routed.followRouteTo(dst,.3,true,1);
      let arrived=0;routed.onRouteArrived=[e=>{arrived++;near(e.progress,.3);}];
      gate.setTrafficSignal(1,PhysicalSignal.Red);
      routed.update(5);assert(routed.isWaitingForTraffic&&routed.isPlaying);
      near(routed.currentProgress,.5);near(routed.currentPhysicalSpeed,0);
      gate.setTrafficSignal(1,PhysicalSignal.Green);
      routed.update(.1);assert.equal(routed.currentSpline,dst);
      routed.update(5);near(routed.target.worldPosition.x,8);near(routed.currentPhysicalSpeed,0);
      assert(!routed.isPlaying&&routed.routeArrived);assert.equal(arrived,1);assert.equal(routed.routeArrivalDirection,1);
      routed.update(1);assert.equal(arrived,1);routed.onDisable();
      // Rolling ShortestRoute uses the actual interior destination as its
      // braking boundary, not the end of the destination spline.
      const routeRolling=make();routeRolling.followRouteTo(dst,.3,true);
      routeRolling.physicalRollingJunctions=true;
      let rollingArrivals=0;routeRolling.onRouteArrived=[e=>{rollingArrivals++;near(e.progress,.3);}];
      routeRolling.update(2.4);
      assert.equal(routeRolling.currentSpline,dst);
      assert(routeRolling.target.worldPosition.x>5&&routeRolling.target.worldPosition.x<8);
      assert(routeRolling.currentPhysicalSpeed>0&&!routeRolling.physicalEmergencyStop,
        JSON.stringify({speed:routeRolling.currentPhysicalSpeed,error:routeRolling.physicalMotionError}));
      routeRolling.update(5);near(routeRolling.currentProgress,.3);near(routeRolling.currentPhysicalSpeed,0);
      assert(routeRolling.routeArrived&&!routeRolling.isPlaying);assert.equal(rollingArrivals,1);
      routeRolling.update(1);assert.equal(rollingArrivals,1);routeRolling.onDisable();
      // A goal at the destination entry cannot carry through the seam.
      const entryGoal=make();entryGoal.followRouteTo(dst,0,true);entryGoal.physicalRollingJunctions=true;
      entryGoal.update(5);assert.equal(entryGoal.currentSpline,dst);near(entryGoal.currentPhysicalSpeed,0);
      entryGoal.update(.1);assert(entryGoal.routeArrived&&!entryGoal.isPlaying);entryGoal.onDisable();
      // A late signal denial must discard the positive-speed suffix.
      const routeLate=make();routeLate.followRouteTo(dst,.8,true);routeLate.physicalRollingJunctions=true;
      gate.onReach=[()=>gate.setTrafficSignal(1,PhysicalSignal.Red)];
      routeLate.update(3);assert(routeLate.isWaitingForTraffic&&routeLate.physicalEmergencyStop);
      near(routeLate.target.worldPosition.x,5);near(routeLate.currentPhysicalSpeed,0);
      gate.onReach=[];gate.setTrafficSignal(1,PhysicalSignal.Green);
      routeLate.update(.1);assert.equal(routeLate.currentSpline,dst);near(routeLate.currentPhysicalSpeed,0);
      routeLate.onDisable();
      // Switch callback can program a different route goal; never publish
      // the old route's carried speed or replay its unused time.
      const routeEdit=make();routeEdit.followRouteTo(dst,.8,true);routeEdit.physicalRollingJunctions=true;
      gate.onSwitch=[()=>routeEdit.followRouteTo(dst,.05,true)];
      routeEdit.update(3);assert.equal(routeEdit.currentSpline,dst);
      near(routeEdit.target.worldPosition.x,5);near(routeEdit.currentPhysicalSpeed,0);
      routeEdit.update(5);near(routeEdit.currentProgress,.05);assert(routeEdit.routeArrived);
      routeEdit.onDisable();gate.onSwitch=[e=>near(e.target.worldPosition.x,5)];
      const direct=make();direct.followRouteTo(src,.3,true);
      direct.update(5);near(direct.currentProgress,.3);near(direct.currentPhysicalSpeed,0);
      assert(direct.routeArrived&&!direct.isPlaying);direct.onDisable();
      const immediate=make();immediate.followRouteTo(src,0,true);
      immediate.update(1);assert(immediate.routeArrived&&!immediate.isPlaying);immediate.onDisable();
      const unreachable=make();const isolated={...src,node:new Node('unreachable-physical')};
      isolated.node.worldMatrix=src.node.worldMatrix;
      unreachable.followRouteTo(isolated,.5,true);unreachable.update(1);
      assert(!unreachable.isPlaying&&unreachable.physicalMotionError.includes('unreachable'));
      near(unreachable.currentProgress,0);unreachable.onDisable();
      // Replan from an already reached marker. Alternate exits share the
      // exact entry but have independent FIFO state.
      const alt={...dst,node:new Node('physical-replan-alt'),
        evaluateWorldPosition:p=>new Vec3(5+p*10,0,0)};
      alt.node.worldMatrix=src.node.worldMatrix;
      const altLink=new SplineJunctionLink();altLink.spline=alt;altLink.progress=0;
      altLink.maxFollowers=1;altLink.trafficSignal=PhysicalSignal.Red;
      gate.connections=[from,to,altLink];
      gate.setTrafficSignal(1,PhysicalSignal.Red);
      let replansReached=0;gate.onReach=[()=>replansReached++];
      const replan=make();replan.followRouteTo(dst,.8,true);
      replan.update(5);assert(replan.isWaitingForTraffic);
      assert.equal(splineTrafficGate.waiting(gate,1),1);
      // Identical explicit programming keeps the existing FIFO request.
      replan.followRouteTo(dst,.8,true);assert.equal(splineTrafficGate.waiting(gate,1),1);
      replan.followRouteTo(alt,.4,true);
      assert(replan.isWaitingForTraffic);assert.equal(splineTrafficGate.waiting(gate,1),0);
      assert.equal(splineTrafficGate.waiting(gate,2),0);
      replan.update(1);assert(replan.isWaitingForTraffic);
      assert.equal(splineTrafficGate.waiting(gate,2),1);assert.equal(replansReached,1);
      gate.setTrafficSignal(2,PhysicalSignal.Green);
      replan.update(1);assert.equal(replan.currentSpline,alt);near(replan.currentPhysicalSpeed,0);
      assert.equal(splineTrafficGate.count(gate,1),0);assert.equal(splineTrafficGate.count(gate,2),1);
      replan.update(5);near(replan.currentProgress,.4);assert(replan.routeArrived);replan.onDisable();
      // Direct serialized destination edit is re-resolved on the next tick.
      const edited=make();edited.followRouteTo(dst,.8,true);edited.update(5);
      assert.equal(splineTrafficGate.waiting(gate,1),1);
      edited.routeDestination=alt;edited.routeDestinationProgress=.6;
      edited.update(1);assert.equal(edited.currentSpline,alt);
      assert.equal(splineTrafficGate.waiting(gate,1),0);edited.onDisable();
      // A new goal on the source beyond the marker abandons the queue,
      // resumes from rest and does not repeat Reach at the old marker.
      const forward=make();forward.followRouteTo(dst,.8,true);forward.update(5);
      const priorReaches=replansReached;forward.followRouteTo(src,.8,true);
      forward.update(1);assert(!forward.isWaitingForTraffic);near(forward.currentProgress,.5);
      forward.update(5);near(forward.currentProgress,.8);assert(forward.routeArrived);
      assert.equal(replansReached,priorReaches);forward.onDisable();
      const here=make();here.followRouteTo(dst,.8,true);here.update(5);
      here.followRouteTo(src,.5,true);here.update(1);here.update(1);
      assert(here.routeArrived&&!here.isPlaying);near(here.currentProgress,.5);here.onDisable();
      // Invalid route edits release the stale queue but leave the pose intact.
      const invalid=make();invalid.followRouteTo(dst,.8,true);invalid.update(5);
      invalid.routeDestination=isolated;invalid.update(1);
      assert(!invalid.isPlaying&&invalid.physicalMotionError.includes('unreachable'));
      assert.equal(splineTrafficGate.waiting(gate,1),0);near(invalid.currentProgress,.5);invalid.onDisable();
      // Manual decisions are made only after braking at Reach.
      // The first exit is not chosen speculatively.
      gate.setTrafficSignal(2,PhysicalSignal.Red);
      let manualReaches=0;
      gate.onReach=[e=>{manualReaches++;near(e.follower.currentPhysicalSpeed,0);
        near(e.follower.currentProgress,.5);e.follower.requestJunctionExit(2);}];
      const manual=make();manual.junctionMode=JunctionMode.Manual;manual.physicalRollingJunctions=true;
      manual.update(1);assert.equal(manualReaches,0);
      assert.equal(splineTrafficGate.waiting(gate,2),0);
      manual.update(5);assert(manual.isWaitingForTraffic&&manual.isPlaying);
      near(manual.currentPhysicalSpeed,0);assert.equal(manualReaches,1);
      assert.equal(splineTrafficGate.waiting(gate,1),0);assert.equal(splineTrafficGate.waiting(gate,2),1);
      manual.update(1);assert.equal(manualReaches,1);
      gate.setTrafficSignal(2,PhysicalSignal.Green);manual.update(1);
      assert.equal(manual.currentSpline,alt);near(manual.currentPhysicalSpeed,0);
      assert.equal(splineTrafficGate.count(gate,2),1);manual.onDisable();
      assert.equal(splineTrafficGate.count(gate,2),0);
      // No request and invalid index both continue along the original source.
      for(const requested of [-1,0,999]){
        const pass=make();pass.junctionMode=JunctionMode.Manual;
        let calls=0;gate.onReach=[e=>{calls++;if(requested>=0)e.follower.requestJunctionExit(requested);}];
        pass.update(5);near(pass.currentProgress,.5);near(pass.currentPhysicalSpeed,0);
        assert(!pass.isWaitingForTraffic);assert.equal(pass.currentSpline,src);
        pass.update(5);near(pass.currentProgress,1);assert.equal(calls,1);pass.onDisable();
      }
      // A callback pause cannot commit a requested exit.
      const manualPause=make();manualPause.junctionMode=JunctionMode.Manual;
      gate.onReach=[e=>{e.follower.requestJunctionExit(2);e.follower.pause();}];
      manualPause.update(5);assert(!manualPause.isPlaying&&!manualPause.isWaitingForTraffic);
      assert.equal(manualPause.currentSpline,src);near(manualPause.currentProgress,.5);
      assert.equal(splineTrafficGate.count(gate,2),0);manualPause.onDisable();
      // RoundRobin uses the shared cursor only at a materialized marker.
      // Preview, callback pause and repeated denied retries must not advance it.
      gate.setTrafficSignal(1,PhysicalSignal.Red);gate.setTrafficSignal(2,PhysicalSignal.Red);
      const makeRR=()=>{const f=make();f.junctionMode=JunctionMode.RoundRobin;
        f.physicalRollingJunctions=true;return f;};
      const rrPaused=makeRR();
      gate.onReach=[e=>e.follower.pause()];
      rrPaused.update(5);assert(!rrPaused.isPlaying&&!rrPaused.isWaitingForTraffic);
      rrPaused.onDisable();
      let rrReaches=0;
      gate.onReach=[e=>{rrReaches++;near(e.follower.currentPhysicalSpeed,0);
        // Manual request must not override RoundRobin.
        e.follower.requestJunctionExit(2);}];
      const rr1=makeRR(),rr2=makeRR(),rr3=makeRR();
      for(let i=0;i<4;i++){rr1.update(.2);rr2.update(.2);}
      assert.equal(rrReaches,0);assert.equal(splineTrafficGate.waiting(gate,1),0);
      assert.equal(splineTrafficGate.waiting(gate,2),0);
      rr1.update(5);assert(rr1.isWaitingForTraffic);
      assert.equal(splineTrafficGate.waiting(gate,1),1);
      for(let i=0;i<4;i++)rr1.update(.2);
      rr2.update(5);assert(rr2.isWaitingForTraffic);
      assert.equal(splineTrafficGate.waiting(gate,2),1);
      rr3.update(5);assert(rr3.isWaitingForTraffic);
      assert.equal(splineTrafficGate.waiting(gate,1),2);assert.equal(rrReaches,3);
      gate.setTrafficSignal(1,PhysicalSignal.Green);gate.setTrafficSignal(2,PhysicalSignal.Green);
      rr3.update(1);assert(rr3.isWaitingForTraffic);
      rr2.update(1);assert.equal(rr2.currentSpline,alt);near(rr2.currentPhysicalSpeed,0);
      rr1.update(1);assert.equal(rr1.currentSpline,dst);near(rr1.currentPhysicalSpeed,0);
      rr3.update(1);assert(rr3.isWaitingForTraffic);
      rr1.onDisable();rr3.update(1);assert.equal(rr3.currentSpline,dst);
      near(rr3.currentPhysicalSpeed,0);assert.equal(rrReaches,3);
      rr2.onDisable();rr3.onDisable();
      assert.equal(splineTrafficGate.count(gate,1),0);assert.equal(splineTrafficGate.count(gate,2),0);
      // A mode edit during wait may not reuse an already selected exit.
      gate.setTrafficSignal(2,PhysicalSignal.Red);
      const rrEdited=makeRR();rrEdited.update(5);assert(rrEdited.isWaitingForTraffic);
      assert.equal(splineTrafficGate.waiting(gate,2),1);
      rrEdited.junctionMode=JunctionMode.FirstOther;rrEdited.update(1);
      assert(!rrEdited.isPlaying&&rrEdited.physicalMotionError.includes('wait mode changed'));
      assert.equal(splineTrafficGate.waiting(gate,2),0);near(rrEdited.currentProgress,.5);
      rrEdited.onDisable();
      gate.connections=[from,to];gate.onReach=[];gate.setTrafficSignal(1,PhysicalSignal.Green);
      // Static proximity on routed physical followers. An obstacle arriving
      // during Reach must deny even a zero-gap transfer before gate admission.
      const {splineProximityRegistry:physicalProximity}=require(path.join(out,'Core','SplineProximity.js'));
      const seamObstacle={};
      const withProximity=(mode=JunctionMode.FirstOther)=>{
        const f=make();f.junctionMode=mode;f.enableProximityAvoidance=true;
        f.proximityRadius=.5;f.proximitySafetyGap=.25;
        if(mode===JunctionMode.ShortestRoute)f.followRouteTo(dst,.5,true);
        return f;
      };
      for(const mode of [JunctionMode.FirstOther,JunctionMode.Manual,JunctionMode.RoundRobin,JunctionMode.ShortestRoute]){
        const f=withProximity(mode);let calls=0;
        gate.onReach=[e=>{calls++;if(mode===JunctionMode.Manual)e.follower.requestJunctionExit(1);
          physicalProximity.set(seamObstacle,new Vec3(5,0,0),.5);}];
        f.update(5);assert(f.isWaitingForTraffic&&f.isProximityBlocked&&f.isPlaying,
          JSON.stringify({mode,error:f.physicalMotionError}));
        near(f.currentProgress,.5);near(f.currentPhysicalSpeed,0);
        assert.equal(physicalProximity.get(f).position.x,5);
        assert.equal(splineTrafficGate.count(gate,1),0);assert.equal(splineTrafficGate.waiting(gate,1),0);
        f.update(1);assert.equal(calls,1);
        physicalProximity.remove(seamObstacle);
        f.update(.1);assert(!f.isProximityBlocked&&f.isWaitingForTraffic);
        f.update(.1);assert.equal(f.currentSpline,dst);near(f.currentPhysicalSpeed,0);
        assert.equal(splineTrafficGate.count(gate,1),1);assert.equal(calls,1);
        f.onDisable();assert.equal(splineTrafficGate.count(gate,1),0);
      }
      // Rolling may borrow a clear source plus the obstacle-limited
      // destination prefix; it must not use the full destination length.
      gate.onReach=[];physicalProximity.set(seamObstacle,new Vec3(8,0,0),.5);
      const rollingProximity=withProximity();rollingProximity.physicalRollingJunctions=true;
      rollingProximity.update(2.4);assert.equal(rollingProximity.currentSpline,dst,
        rollingProximity.physicalMotionError);
      assert(rollingProximity.currentPhysicalSpeed>0&&rollingProximity.target.worldPosition.x>5);
      rollingProximity.update(5);
      assert(rollingProximity.target.worldPosition.x>6.72&&rollingProximity.target.worldPosition.x<=6.75);
      near(rollingProximity.currentPhysicalSpeed,0);assert(rollingProximity.isProximityBlocked);
      rollingProximity.onDisable();physicalProximity.remove(seamObstacle);
      // Source-side obstacle prohibits borrowing rolling clearance.
      const sourceBlocked=withProximity();sourceBlocked.physicalRollingJunctions=true;
      physicalProximity.set(seamObstacle,new Vec3(4,0,0),.5);
      sourceBlocked.update(5);assert.equal(sourceBlocked.currentSpline,src);
      assert(sourceBlocked.target.worldPosition.x<=2.75&&!sourceBlocked.isWaitingForTraffic);
      near(sourceBlocked.currentPhysicalSpeed,0);sourceBlocked.onDisable();physicalProximity.remove(seamObstacle);
      // Late obstacle in Switch callback invalidates any carried velocity.
      const lateSwitch=withProximity();lateSwitch.physicalRollingJunctions=true;
      gate.onSwitch=[()=>physicalProximity.set(seamObstacle,new Vec3(5,0,0),.5)];
      lateSwitch.update(3);assert.equal(lateSwitch.currentSpline,dst);
      near(lateSwitch.target.worldPosition.x,5);near(lateSwitch.currentPhysicalSpeed,0);
      assert(lateSwitch.physicalEmergencyStop);
      lateSwitch.onDisable();physicalProximity.remove(seamObstacle);
      gate.onSwitch=[e=>near(e.target.worldPosition.x,5)];
      // Predicted seam occupancy denies a transfer even when present
      // occupancy is clear. Reach inserts a crossing velocity snapshot.
      const movingSeam=withProximity();movingSeam.proximityPredictAgents=true;
      movingSeam.proximityPredictionHorizon=1;
      gate.onReach=[()=>{physicalProximity.set(seamObstacle,new Vec3(5,3,0),.5);
        physicalProximity.setVelocity(seamObstacle,{x:0,y:-4,z:0});}];
      movingSeam.update(5);assert(movingSeam.isWaitingForTraffic&&movingSeam.isProximityBlocked);
      near(movingSeam.currentProgress,.5);near(movingSeam.currentPhysicalSpeed,0);
      assert.equal(splineTrafficGate.count(gate,1),0);
      physicalProximity.clearVelocity(seamObstacle);
      movingSeam.update(.1);assert(movingSeam.isWaitingForTraffic&&!movingSeam.isProximityBlocked);
      movingSeam.update(.1);assert.equal(movingSeam.currentSpline,dst);near(movingSeam.currentPhysicalSpeed,0);
      movingSeam.onDisable();physicalProximity.remove(seamObstacle);gate.onReach=[];
      // Shape-based zero-distance seam admission: late obstacle overlaps
      // the actual forward-offset box, so no capacity may be acquired.
      const shapeSeam=withProximity(),seamBox=new BoxCollider();
      seamBox.node=shapeSeam.target;seamBox.center=new Vec3(.5,0,0);seamBox.size=new Vec3(2,.4,.4);
      Object.defineProperty(seamBox.node,'worldMatrix',{get:()=>{
        const p=shapeSeam.target.worldPosition;
        return {m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,m08:0,m09:0,m10:1,m12:p.x,m13:p.y,m14:p.z};
      }});
      Object.defineProperty(seamBox,'worldBounds',{get:()=>({
        center:new Vec3(shapeSeam.target.worldPosition.x+.5,0,0),halfExtents:new Vec3(1,.2,.2)})});
      shapeSeam.proximityUseColliderBounds=true;shapeSeam.proximityUseBoxObb=true;shapeSeam.proximityCollider=seamBox;
      gate.onReach=[()=>physicalProximity.set(seamObstacle,new Vec3(6.5,0,0),.5)];
      shapeSeam.update(5);assert(shapeSeam.isWaitingForTraffic&&shapeSeam.isProximityBlocked,
        shapeSeam.physicalMotionError);near(shapeSeam.currentProgress,.5);
      assert.equal(splineTrafficGate.count(gate,1),0);
      physicalProximity.remove(seamObstacle);shapeSeam.update(.1);shapeSeam.update(.1);
      assert.equal(shapeSeam.currentSpline,dst);shapeSeam.onDisable();gate.onReach=[];
      // Rotating shape seams must admit the destination orientation
      // before a slot is acquired. Cover each stopped routing mode.
      const rotatingSeam=(mode=JunctionMode.FirstOther,capsule=false)=>{
        const f=withProximity(mode),body=capsule?new CapsuleCollider():new BoxCollider();
        body.node=f.target;body.center=new Vec3(.5,0,0);
        if(capsule){body.radius=.2;body.cylinderHeight=2;body.direction=0;}
        else body.size=new Vec3(2,.4,.4);
        const angle=()=>2*Math.atan2(f.target.worldRotation.z,f.target.worldRotation.w);
        Object.defineProperty(body.node,'worldMatrix',{get:()=>{
          const c=Math.cos(angle()),s=Math.sin(angle()),p=f.target.worldPosition;
          return {m00:c,m01:s,m02:0,m04:-s,m05:c,m06:0,m08:0,m09:0,m10:1,m12:p.x,m13:p.y,m14:p.z};
        }});
        Object.defineProperty(body,'worldBounds',{get:()=>{
          const c=Math.cos(angle()),s=Math.sin(angle()),p=f.target.worldPosition;
          return {center:new Vec3(p.x+.5*c,p.y+.5*s,p.z),halfExtents:capsule?
            new Vec3(Math.abs(c)+.2,Math.abs(s)+.2,.2):
            new Vec3(Math.abs(c)+.2*Math.abs(s),Math.abs(s)+.2*Math.abs(c),.2)};
        }});
        f.proximityUseColliderBounds=true;f.proximityCollider=body;
        f.proximityUseBoxObb=!capsule;f.proximityUseCapsule=capsule;
        f.alignToSpline=true;f.physicalRollingJunctions=true;
        f.alignRotation=(s)=>s===dst?new Quat(0,0,Math.SQRT1_2,Math.SQRT1_2):new Quat(0,0,0,1);
        return f;
      };
      for(const mode of [JunctionMode.FirstOther,JunctionMode.Manual,JunctionMode.RoundRobin,JunctionMode.ShortestRoute]){
        const f=rotatingSeam(mode,mode===JunctionMode.RoundRobin);
        let reaches=0,switched=0;
        gate.onReach=[e=>{reaches++;if(mode===JunctionMode.Manual)e.follower.requestJunctionExit(1);
          // Source orientation misses the obstacle; destination and
          // conservative orbit sphere intersect it.
          physicalProximity.set(seamObstacle,new Vec3(5,1.4,0),.2);}];
        gate.onSwitch=[e=>{switched++;near(e.target.worldRotation.z,Math.SQRT1_2);}];
        f.update(5);assert(f.isWaitingForTraffic&&f.isProximityBlocked,f.physicalMotionError);
        near(f.currentProgress,.5);near(f.currentPhysicalSpeed,0);
        near(f.target.worldRotation.z,0);assert.equal(switched,0);
        assert.equal(splineTrafficGate.count(gate,1),0);assert.equal(splineTrafficGate.waiting(gate,1),0);
        physicalProximity.remove(seamObstacle);
        f.update(.1);assert(f.isWaitingForTraffic&&!f.isProximityBlocked);
        f.update(.1);assert.equal(f.currentSpline,dst);near(f.target.worldRotation.z,Math.SQRT1_2);
        near(f.currentPhysicalSpeed,0);assert.equal(reaches,1);assert.equal(switched,1);
        assert.equal(splineTrafficGate.count(gate,1),1);
        f.onDisable();assert.equal(splineTrafficGate.count(gate,1),0);
      }
      // Rigid budget denial holds before capacity without inventing a blocker.
      const budgetSeam=rotatingSeam(),savedRigid=physicalProximity.limitRigidPrimitive;
      gate.onReach=[()=>{
        physicalProximity.limitRigidPrimitive=()=>({fraction:0,limited:true,stopped:true,obstacle:null,
          nearestWorldDistance:null,rigidShapeSweep:{status:'budget',intervals:256,pairTests:1,
            fallbackIntervals:0,fallbackCandidates:0}});
      }];
      gate.onSwitch=[];
      try{
        budgetSeam.update(5);assert(budgetSeam.isWaitingForTraffic&&!budgetSeam.isProximityBlocked);
        near(budgetSeam.target.worldRotation.z,0);assert.equal(splineTrafficGate.count(gate,1),0);
      }finally{physicalProximity.limitRigidPrimitive=savedRigid;}
      budgetSeam.update(.1);assert.equal(budgetSeam.currentSpline,dst);near(budgetSeam.currentPhysicalSpeed,0);
      budgetSeam.onDisable();gate.onReach=[];gate.onSwitch=[];
      const bad=make();dst.evaluateWorldPosition=p=>new Vec3(6+p*10,0,0);dstRevision++;
      bad.update(1);assert(!bad.isPlaying&&bad.physicalMotionError.includes('coincident'));near(bad.currentProgress,0);
      assert.equal(splineTrafficGate.count(gate,1),0);bad.onDisable();gate.onDisable();
    }
    const leader=headFollower(.6);
    const following=headFollower(.2);
    assert.equal(splineHeadwayRegistry.size,2);
    following.update(3);
    near(following.currentProgress,.4);
    assert(following.isPlaying,'Following is not paused by headway limit');
    following.update(.1);
    assert(following.isHeadwayBlocked);
    assert.equal(following.node.events.filter(x=>x.name==='spline-headway-blocked').length,1);
    following.update(.1);
    assert.equal(following.node.events.filter(x=>x.name==='spline-headway-blocked').length,1,
      'Blocked event is not spammed every tick');
    leader.pause();
    following.update(.4);
    near(following.currentProgress,.4);
    leader.play();leader.update(.4); // .7, new clearance
    following.update(.4);
    near(following.currentProgress,.5);
    assert(!following.isHeadwayBlocked);
    assert.equal(following.node.events.filter(x=>x.name==='spline-headway-cleared').length,1);
    assert.equal(following.target.worldPosition.x,5);
    leader.onDisable();following.onDisable();
    assert.equal(splineHeadwayRegistry.size,0);
    // Direction-aware nearest leader in backward traversal.
    const frontBack=headFollower(.2,-1),rearBack=headFollower(.8,-1);
    rearBack.update(3.8);
    near(rearBack.currentProgress,.4);
    rearBack.onDestroy();frontBack.onDestroy();
    assert.equal(splineHeadwayRegistry.size,0);
    // Opt-in can change at runtime and must leave no ghost obstacles.
    const toggled=headFollower(.6);
    toggled.enableHeadway=false;toggled.update(.01);
    assert.equal(splineHeadwayRegistry.size,0);
    toggled.enableHeadway=true;toggled.update(.01);
    assert.equal(splineHeadwayRegistry.size,1);
    toggled.onDestroy();
    assert.equal(splineHeadwayRegistry.size,0);
    // Logical lanes on the same spline: unlike physical lane geometry,
    // this partitions only headway bookkeeping.
    const l1=headFollower(.6),l2=headFollower(.2);
    l1.headwayLaneId=3;l2.headwayLaneId=4;
    l1.update(.001);l2.update(2.4);
    assert(l2.currentProgress>.6,'Different lane IDs must not block each other');
    assert.equal(splineHeadwayRegistry.get(l1).laneId,3);
    const l3=headFollower(.2);l3.headwayLaneId=3;l3.update(2.4);
    assert(l3.currentProgress<.6,'Same lane ID must still obey headway gap');
    l1.onDisable();l2.onDisable();l3.onDisable();
    assert.equal(splineHeadwayRegistry.size,0);
    // Phase 3.6b2b2b2b1: actual lane CENTER positions, in spline-frame Right
    // (not world +X), with default opt-out preserving old centerline placement.
    const {splineProximityRegistry}=require(path.join(out,'Core','SplineProximity.js'));
    splineProximityRegistry.clear();
    // Static physical proximity is a braking boundary AND a fresh
    // admitted-prefix query. Cross-spline registered obstacles are visible.
    {
      const obstacle={};
      const makePhysical=(progress,direction=1)=>{
        const f=headFollower(progress,direction);
        f.enableHeadway=false;f.junctionMode=JunctionMode.Off;
        f.method=AnimateMethod.Speed;f.enablePhysicalMotion=true;f.speed=6;
        f.enableProximityAvoidance=true;f.proximityRadius=.5;f.proximitySafetyGap=.25;
        return f;
      };
      splineProximityRegistry.set(obstacle,new Vec3(8,0,0),.5);
      const f=makePhysical(0);
      f.update(1);near(f.target.worldPosition.x,1);near(f.currentPhysicalSpeed,2);
      f.update(5);
      assert(f.target.worldPosition.x>6.73&&f.target.worldPosition.x<=6.75);
      near(f.currentPhysicalSpeed,0);assert(f.isPlaying&&f.isProximityBlocked);
      const stopped=f.currentProgress;f.update(1);near(f.currentProgress,stopped);
      assert.equal(f.node.events.filter(e=>e.name==='spline-proximity-blocked').length,1);
      splineProximityRegistry.remove(obstacle);f.update(.5);
      assert(f.currentProgress>stopped&&!f.isProximityBlocked);near(f.currentPhysicalSpeed,1);
      assert.equal(f.node.events.filter(e=>e.name==='spline-proximity-cleared').length,1);
      f.onDisable();
      splineProximityRegistry.set(obstacle,new Vec3(2,0,0),.5);
      const reverse=makePhysical(1,-1);reverse.update(6);
      assert(reverse.target.worldPosition.x>=3.25&&reverse.target.worldPosition.x<3.27);
      near(reverse.currentPhysicalSpeed,0);assert(reverse.isProximityBlocked);reverse.onDisable();
      splineProximityRegistry.remove(obstacle);
      // A marker callback introduces an obstacle after the forecast.
      const late=makePhysical(0),marker=new SplineTrigger();
      marker.node=new Node('physical-proximity-marker');marker.spline=road;marker.progress=.2;marker.onEnable();
      marker.fire=()=>splineProximityRegistry.set(obstacle,new Vec3(4,0,0),.5);
      late.update(5);
      assert(late.target.worldPosition.x>=2&&late.target.worldPosition.x<=2.75);
      near(late.currentPhysicalSpeed,0);assert(late.physicalEmergencyStop);
      marker.onDisable();late.onDisable();splineProximityRegistry.remove(obstacle);
      const overlap=makePhysical(.5);splineProximityRegistry.set(obstacle,new Vec3(5,0,0),.5);
      overlap.update(1);near(overlap.currentProgress,.5);near(overlap.currentPhysicalSpeed,0);
      assert(overlap.isProximityBlocked);overlap.onDisable();splineProximityRegistry.remove(obstacle);
      // Moving envelope sees a crossing obstacle that is currently off-path.
      const moving=makePhysical(0);moving.proximityPredictAgents=true;moving.proximityPredictionHorizon=1;
      splineProximityRegistry.set(obstacle,new Vec3(7,3,0),.5);
      splineProximityRegistry.setVelocity(obstacle,{x:0,y:-4,z:0});
      moving.update(1);near(moving.target.worldPosition.x,1);
      near(splineProximityRegistry.get(moving).velocity.x,1);
      moving.update(5);
      assert(moving.target.worldPosition.x>5.73&&moving.target.worldPosition.x<=5.75);
      near(moving.currentPhysicalSpeed,0);assert(moving.isProximityBlocked);
      assert.equal(splineProximityRegistry.get(moving).velocity,undefined);
      splineProximityRegistry.clearVelocity(obstacle);moving.update(.5);
      assert(!moving.isProximityBlocked&&moving.currentPhysicalSpeed>0);
      moving.pause();assert.equal(splineProximityRegistry.get(moving).velocity,undefined);
      moving.onDisable();splineProximityRegistry.remove(obstacle);
      // Prediction changes in a marker callback are rechecked before the
      // next pose; the current obstacle remains outside the static path.
      const movingLate=makePhysical(0);movingLate.proximityPredictAgents=true;movingLate.proximityPredictionHorizon=1;
      const movingMarker=new SplineTrigger();movingMarker.node=new Node('physical-moving-marker');
      movingMarker.spline=road;movingMarker.progress=.2;movingMarker.onEnable();
      splineProximityRegistry.set(obstacle,new Vec3(4,3,0),.5);
      movingMarker.fire=()=>splineProximityRegistry.setVelocity(obstacle,{x:0,y:-4,z:0});
      movingLate.update(5);
      assert(movingLate.target.worldPosition.x>=2&&movingLate.target.worldPosition.x<=2.75);
      near(movingLate.currentPhysicalSpeed,0);assert(movingLate.physicalEmergencyStop);
      assert.equal(splineProximityRegistry.get(movingLate).velocity,undefined);
      movingMarker.onDisable();movingLate.onDisable();splineProximityRegistry.remove(obstacle);
      // Callback seek must not publish teleport displacement as velocity.
      const teleported=makePhysical(0);teleported.proximityPredictAgents=true;
      const teleportMarker=new SplineTrigger();teleportMarker.node=new Node('physical-prediction-seek');
      teleportMarker.spline=road;teleportMarker.progress=.2;teleportMarker.onEnable();
      teleportMarker.fire=()=>teleported.seek(.8);
      teleported.update(5);near(teleported.currentProgress,.8);
      assert.equal(splineProximityRegistry.get(teleported).velocity,undefined);
      teleportMarker.onDisable();teleported.onDisable();
      // Acceleration can introduce a crossing obstacle even with zero
      // instantaneous velocity. Existing Inspector flags opt in.
      const accelerated=makePhysical(0);accelerated.proximityPredictAgents=true;
      accelerated.proximityPredictAcceleration=true;accelerated.proximityPredictionHorizon=1;
      splineProximityRegistry.set(obstacle,new Vec3(7,3,0),.5);
      splineProximityRegistry.setVelocity(obstacle,{x:0,y:0,z:0});
      splineProximityRegistry.setAcceleration(obstacle,{x:0,y:-8,z:0});
      accelerated.update(1);near(accelerated.currentPhysicalSpeed,2);
      accelerated.update(5);
      assert(accelerated.target.worldPosition.x>5.67&&accelerated.target.worldPosition.x<=5.75);
      near(accelerated.currentPhysicalSpeed,0);assert(accelerated.isProximityBlocked);
      splineProximityRegistry.setVelocity(obstacle,{x:0,y:0,z:0});
      accelerated.update(.5);assert(!accelerated.isProximityBlocked&&accelerated.currentPhysicalSpeed>0);
      accelerated.onDisable();splineProximityRegistry.remove(obstacle);
      // A pure rotating obstacle can stop a follower before the current
      // static shape touches its path.
      const rotatingPhysical=makePhysical(0);rotatingPhysical.proximityPredictAgents=true;
      rotatingPhysical.proximityPredictRotationEnvelope=true;rotatingPhysical.proximityPredictionHorizon=1;
      splineProximityRegistry.set(obstacle,new Vec3(7,2.5,0),Math.hypot(3,.1,.1),
        {min:{x:4,y:2.4,z:-.1},max:{x:10,y:2.6,z:.1}});
      splineProximityRegistry.setVelocity(obstacle,{x:0,y:0,z:0});
      splineProximityRegistry.setAngularSpeed(obstacle,2);
      rotatingPhysical.update(5);
      assert(rotatingPhysical.target.worldPosition.x>4&&rotatingPhysical.target.worldPosition.x<5);
      near(rotatingPhysical.currentPhysicalSpeed,0);assert(rotatingPhysical.isProximityBlocked);
      splineProximityRegistry.clearVelocity(obstacle);rotatingPhysical.update(.5);
      assert(!rotatingPhysical.isProximityBlocked&&rotatingPhysical.currentPhysicalSpeed>0);
      rotatingPhysical.onDisable();splineProximityRegistry.remove(obstacle);
      const invalidRotation=makePhysical(0);invalidRotation.proximityPredictRotationEnvelope=true;
      invalidRotation.update(1);assert(!invalidRotation.isPlaying&&invalidRotation.physicalMotionError.includes('integration'));
      invalidRotation.onDisable();
      const badHorizon=makePhysical(0);badHorizon.proximityPredictAgents=true;badHorizon.proximityPredictionHorizon=2;
      badHorizon.update(1);assert(!badHorizon.isPlaying&&badHorizon.physicalMotionError.includes('prediction horizon'));
      near(badHorizon.currentProgress,0);badHorizon.onDisable();
      // Own physical collider uses a target-centered sphere, including
      // child offset. Mock world bounds follow the translated target.
      const withBounds=(progress=0)=>{
        const f=makePhysical(progress),body=new Collider();
        body.node=new Node('physical-body-child');body.node.parent=f.target;
        let half=.5;
        Object.defineProperty(body,'worldBounds',{get:()=>({
          center:new Vec3(f.target.worldPosition.x+.5,0,0),halfExtents:new Vec3(half,0,0)} )});
        f.proximityUseColliderBounds=true;f.proximityCollider=body;
        return {f,body,resize:v=>{half=v;}};
      };
      const bounded=withBounds();splineProximityRegistry.set(obstacle,new Vec3(8,0,0),.5);
      bounded.f.update(1);near(bounded.f.currentPhysicalSpeed,2);
      near(bounded.f.proximityEffectiveRadius,1);
      near(splineProximityRegistry.get(bounded.f).radius,1);
      assert.equal(splineProximityRegistry.get(bounded.f).bounds,undefined);
      bounded.f.update(5);
      assert(bounded.f.target.worldPosition.x>6.23&&bounded.f.target.worldPosition.x<=6.25);
      near(bounded.f.currentPhysicalSpeed,0);assert(bounded.f.isProximityBlocked);
      splineProximityRegistry.remove(obstacle);bounded.f.update(.5);assert(bounded.f.currentPhysicalSpeed>0);
      bounded.body.enabled=false;const held=bounded.f.currentProgress;
      bounded.f.update(.5);near(bounded.f.currentProgress,held);
      assert(!bounded.f.isPlaying&&bounded.f.physicalMotionError.includes('collider integration'));
      near(splineProximityRegistry.get(bounded.f).radius,1);bounded.f.onDisable();
      // Callback radius growth invalidates the old planned suffix.
      const resized=withBounds(),resizeMarker=new SplineTrigger();
      resizeMarker.node=new Node('physical-resize-marker');resizeMarker.spline=road;
      resizeMarker.progress=.2;resizeMarker.onEnable();
      resizeMarker.fire=()=>resized.resize(1.5);
      resized.f.update(5);near(resized.f.currentProgress,.2);near(resized.f.currentPhysicalSpeed,0);
      resizeMarker.onDisable();resized.f.update(.5);assert(resized.f.currentProgress>.2);
      near(splineProximityRegistry.get(resized.f).radius,2);resized.f.onDisable();
      const foreign=withBounds();foreign.body.node.parent=null;foreign.f.update(1);
      assert(!foreign.f.isPlaying&&foreign.f.physicalMotionError.includes('collider integration'));
      foreign.f.onDisable();
      // Aligned generic collider is still unsupported; a verified box
      // has an orientation-invariant sphere even as world AABB changes.
      const aligned=withBounds();aligned.f.alignToSpline=true;aligned.f.update(1);
      assert(!aligned.f.isPlaying&&aligned.f.physicalMotionError.includes('verified BoxCollider'));
      aligned.f.onDisable();
      const alignedBox=makePhysical(0),boxBody=new BoxCollider();
      boxBody.node=alignedBox.target;boxBody.center=new Vec3(.5,0,0);boxBody.size=new Vec3(2,.4,.4);
      const angle=()=>2*Math.atan2(alignedBox.target.worldRotation.z,alignedBox.target.worldRotation.w);
      Object.defineProperty(boxBody.node,'worldMatrix',{get:()=>{
        const c=Math.cos(angle()),s=Math.sin(angle()),p=alignedBox.target.worldPosition;
        return {m00:c,m01:s,m02:0,m04:-s,m05:c,m06:0,m08:0,m09:0,m10:1,m12:p.x,m13:p.y,m14:p.z};
      }});
      Object.defineProperty(boxBody,'worldBounds',{get:()=>{
        const c=Math.cos(angle()),s=Math.sin(angle()),p=alignedBox.target.worldPosition;
        return {center:new Vec3(p.x+.5*c,p.y+.5*s,p.z),
          halfExtents:new Vec3(Math.abs(c)+.2*Math.abs(s),Math.abs(s)+.2*Math.abs(c),.2)};
      }});
      alignedBox.proximityUseColliderBounds=true;alignedBox.proximityCollider=boxBody;
      alignedBox.alignToSpline=true;
      alignedBox.alignRotation=(_s,p)=>new Quat(0,0,Math.sin(p*Math.PI/4),Math.cos(p*Math.PI/4));
      const stableRadius=alignedBox.proximityEffectiveRadius;
      assert(stableRadius>1.53&&stableRadius<1.55);
      splineProximityRegistry.set(obstacle,new Vec3(8,0,0),.5);
      alignedBox.update(1);near(alignedBox.currentPhysicalSpeed,2);
      assert(alignedBox.target.worldRotation.z>0);near(alignedBox.proximityEffectiveRadius,stableRadius);
      alignedBox.update(5);
      assert(alignedBox.target.worldPosition.x>5.69&&alignedBox.target.worldPosition.x<5.73);
      near(alignedBox.currentPhysicalSpeed,0);assert(alignedBox.isProximityBlocked);
      near(splineProximityRegistry.get(alignedBox).radius,stableRadius);
      splineProximityRegistry.remove(obstacle);
      const nonuniformParent=new Node('physical-nonuniform-parent');
      nonuniformParent.worldMatrix={m00:2,m01:0,m02:0,m04:0,m05:1,m06:0,m08:0,m09:0,m10:1};
      alignedBox.target.parent=nonuniformParent;const alignedHeld=alignedBox.currentProgress;
      alignedBox.update(.5);near(alignedBox.currentProgress,alignedHeld);
      assert(!alignedBox.isPlaying&&alignedBox.physicalMotionError.includes('uniform parent'));
      alignedBox.onDisable();
      // Capsule geometry follows the actual mock world rotation. The
      // current AABB changes, but the target-centered enclosure is constant.
      const alignedCapsule=makePhysical(0),capsuleBody=new CapsuleCollider();
      capsuleBody.node=alignedCapsule.target;capsuleBody.center=new Vec3(.5,0,0);
      capsuleBody.radius=.3;capsuleBody.cylinderHeight=2;capsuleBody.direction=0;
      const capsuleAngle=()=>2*Math.atan2(alignedCapsule.target.worldRotation.z,alignedCapsule.target.worldRotation.w);
      let capsuleScale=1,staleCapsule=false;
      Object.defineProperty(capsuleBody.node,'worldMatrix',{get:()=>{
        const c=Math.cos(capsuleAngle()),s=Math.sin(capsuleAngle()),p=alignedCapsule.target.worldPosition;
        return {m00:c,m01:s,m02:0,m04:-s,m05:c,m06:0,m08:0,m09:0,m10:capsuleScale,m12:p.x,m13:p.y,m14:p.z};
      }});
      Object.defineProperty(capsuleBody,'worldBounds',{get:()=>{
        const c=Math.cos(capsuleAngle()),s=Math.sin(capsuleAngle()),p=alignedCapsule.target.worldPosition;
        const h=capsuleBody.cylinderHeight/2,r=capsuleBody.radius;
        return {center:new Vec3(p.x+.5*c+(staleCapsule?10:0),p.y+.5*s,p.z),
          halfExtents:new Vec3(h*Math.abs(c)+r,h*Math.abs(s)+r,r)};
      }});
      alignedCapsule.proximityUseColliderBounds=true;alignedCapsule.proximityCollider=capsuleBody;
      alignedCapsule.alignToSpline=true;
      alignedCapsule.alignRotation=(_s,p)=>new Quat(0,0,Math.sin(p*Math.PI/4),Math.cos(p*Math.PI/4));
      const capsuleRadius=alignedCapsule.proximityEffectiveRadius;
      near(capsuleRadius,1.8*1.001+.001);
      splineProximityRegistry.set(obstacle,new Vec3(8,0,0),.5);
      alignedCapsule.update(1);near(alignedCapsule.currentPhysicalSpeed,2);
      assert(alignedCapsule.target.worldRotation.z>0);near(alignedCapsule.proximityEffectiveRadius,capsuleRadius);
      alignedCapsule.update(5);
      assert(alignedCapsule.target.worldPosition.x>5.43&&alignedCapsule.target.worldPosition.x<5.45);
      near(alignedCapsule.currentPhysicalSpeed,0);assert(alignedCapsule.isProximityBlocked);
      near(splineProximityRegistry.get(alignedCapsule).radius,capsuleRadius);
      splineProximityRegistry.remove(obstacle);
      alignedCapsule.update(.5);assert(alignedCapsule.currentPhysicalSpeed>0&&!alignedCapsule.isProximityBlocked);
      staleCapsule=true;const capsuleHeld=alignedCapsule.currentProgress;
      alignedCapsule.update(.5);near(alignedCapsule.currentProgress,capsuleHeld);
      assert(!alignedCapsule.isPlaying&&alignedCapsule.physicalMotionError.includes('collider integration'));
      near(splineProximityRegistry.get(alignedCapsule).radius,capsuleRadius);
      staleCapsule=false;capsuleScale=2;alignedCapsule.play();alignedCapsule.update(.5);
      assert(!alignedCapsule.isPlaying&&alignedCapsule.physicalMotionError.includes('collider integration'));
      near(alignedCapsule.currentProgress,capsuleHeld);alignedCapsule.onDisable();
      // Fixed-orientation own shape sweep avoids conservative lateral
      // false positives while retaining the manual-sphere default.
      const fixedShape=(capsule=false)=>{
        const f=makePhysical(0),body=capsule?new CapsuleCollider():new BoxCollider();
        body.node=f.target;body.center=new Vec3(.5,0,0);
        if(capsule){body.radius=.2;body.cylinderHeight=4;body.direction=0;}
        else body.size=new Vec3(4,.4,.4);
        let turned=false;
        Object.defineProperty(body.node,'worldMatrix',{get:()=>{
          const p=f.target.worldPosition;
          return {m00:turned?0:1,m01:turned?1:0,m02:0,m04:turned?-1:0,m05:turned?0:1,m06:0,
            m08:0,m09:0,m10:1,m12:p.x,m13:p.y,m14:p.z};
        }});
        Object.defineProperty(body,'worldBounds',{get:()=>{
          const p=f.target.worldPosition,h=capsule?2.2:2;
          return {center:new Vec3(p.x+(turned?0:.5),p.y+(turned?.5:0),p.z),
            halfExtents:new Vec3(turned?.2:h,turned?h:.2,.2)};
        }});
        f.proximityUseColliderBounds=true;f.proximityCollider=body;
        f.proximityUseBoxObb=!capsule;f.proximityUseCapsule=capsule;
        return {f,body,turn:()=>{turned=true;}};
      };
      for(const capsule of [false,true]){
        const a=fixedShape(capsule);
        splineProximityRegistry.set(obstacle,new Vec3(5,1.2,0),.5);
        a.f.update(5);near(a.f.currentProgress,1);
        assert(!a.f.isProximityBlocked,a.f.physicalMotionError);
        a.f.onDisable();splineProximityRegistry.remove(obstacle);
        const b=fixedShape(capsule);
        splineProximityRegistry.set(obstacle,new Vec3(8,0,0),.5);
        b.f.update(5);
        const expected=capsule?4.55:4.75;
        assert(b.f.target.worldPosition.x>expected-.02&&b.f.target.worldPosition.x<=expected);
        near(b.f.currentPhysicalSpeed,0);assert(b.f.isProximityBlocked);
        const published=splineProximityRegistry.get(b.f);
        near(published.position.x,b.f.target.worldPosition.x);
        assert(capsule?published.capsule:published.obb);
        assert(published.radius>=b.f.proximityEffectiveRadius);
        splineProximityRegistry.remove(obstacle);b.f.update(.5);
        assert(!b.f.isProximityBlocked&&b.f.currentPhysicalSpeed>0);
        b.f.onDisable();
      }
      // Two physical followers can now see one another's actual fixed
      // shape. The paused publisher uses its actual target pose, not the
      // centerline it last traversed.
      for(const capsule of [false,true]){
        const parked=fixedShape(capsule),passing=fixedShape(!capsule);
        parked.f.pause();parked.f.target.worldPosition=new Vec3(5,1.2,0);
        parked.f.update(.01);
        const registered=splineProximityRegistry.get(parked.f);
        near(registered.position.y,1.2);
        assert(capsule?registered.capsule:registered.obb);
        passing.f.update(5);near(passing.f.currentProgress,1);
        assert(!passing.f.isProximityBlocked,passing.f.physicalMotionError);
        passing.f.onDisable();
        parked.body.enabled=false;parked.f.update(.01);
        const fallback=splineProximityRegistry.get(parked.f);
        assert(!fallback.obb&&!fallback.capsule);
        assert(fallback.radius>=registered.radius);
        near(fallback.position.y,1.2);
        parked.f.onDisable();
      }
      // Publication invalidates old velocity on shape edits and external
      // target movement; normal rigid translation retains the estimate.
      const lifecycle=fixedShape();lifecycle.f.proximityPredictAgents=true;
      lifecycle.f.update(.5);
      assert(splineProximityRegistry.get(lifecycle.f).velocity);
      lifecycle.turn();lifecycle.f.syncSpatialTraffic(true);
      assert.equal(splineProximityRegistry.get(lifecycle.f).velocity,undefined);
      splineProximityRegistry.setVelocity(lifecycle.f,new Vec3(1,0,0));
      lifecycle.f.target.worldPosition=new Vec3(4,0,0);
      lifecycle.f.syncSpatialTraffic(true);
      assert.equal(splineProximityRegistry.get(lifecycle.f).velocity,undefined);
      lifecycle.f.onDisable();
      // Orientation changes with identical AABB diagonal must invalidate
      // the already planned suffix, rather than just checking radius.
      const turnEdit=fixedShape(),turnMarker=new SplineTrigger();
      turnMarker.node=new Node('physical-shape-turn');turnMarker.spline=road;
      turnMarker.progress=.2;turnMarker.onEnable();turnMarker.fire=()=>turnEdit.turn();
      turnEdit.f.update(5);near(turnEdit.f.currentProgress,.2);near(turnEdit.f.currentPhysicalSpeed,0);
      turnMarker.onDisable();turnEdit.f.update(.5);assert(turnEdit.f.currentProgress>.2);
      turnEdit.f.onDisable();
      // Aligned shape runtime uses actual rigid pose registration and
      // sphere lookahead, with explicit pose-write admission. Native mock
      // matrix/bounds must follow the actual target's quaternion.
      for(const capsule of [false,true]){
        const f=makePhysical(0),body=capsule?new CapsuleCollider():new BoxCollider();
        body.node=f.target;body.center=new Vec3(.5,0,0);
        if(capsule){body.radius=.2;body.cylinderHeight=2;body.direction=0;}
        else body.size=new Vec3(2,.4,.4);
        const angle=()=>2*Math.atan2(f.target.worldRotation.z,f.target.worldRotation.w);
        Object.defineProperty(body.node,'worldMatrix',{get:()=>{
          const c=Math.cos(angle()),s=Math.sin(angle()),p=f.target.worldPosition;
          return {m00:c,m01:s,m02:0,m04:-s,m05:c,m06:0,m08:0,m09:0,m10:1,m12:p.x,m13:p.y,m14:p.z};
        }});
        Object.defineProperty(body,'worldBounds',{get:()=>{
          const c=Math.cos(angle()),s=Math.sin(angle()),p=f.target.worldPosition;
          return {center:new Vec3(p.x+.5*c,p.y+.5*s,p.z),halfExtents:capsule?
            new Vec3(Math.abs(c)+.2,Math.abs(s)+.2,.2):
            new Vec3(Math.abs(c)+.2*Math.abs(s),Math.abs(s)+.2*Math.abs(c),.2)};
        }});
        f.proximityUseColliderBounds=true;f.proximityCollider=body;f.proximityUseBoxObb=!capsule;
        f.proximityUseCapsule=capsule;f.alignToSpline=true;
        f.alignRotation=(_s,p)=>new Quat(0,0,Math.sin(p*Math.PI/4),Math.cos(p*Math.PI/4));
        const registry=splineProximityRegistry,originalRigid=registry.limitRigidPrimitive;
        let calls=0;
        registry.limitRigidPrimitive=function(...args){calls++;return originalRigid.apply(this,args);};
        try{
          f.update(1);near(f.currentProgress,.1);near(f.currentPhysicalSpeed,2);
          assert(f.target.worldRotation.z>0);assert(calls>=2,f.physicalMotionError);
          assert(capsule?registry.get(f).capsule:registry.get(f).obb);
          registry.set(obstacle,new Vec3(8,0,0),.5);
          f.update(5);assert(f.target.worldPosition.x<6&&f.target.worldPosition.x>5);
          near(f.currentPhysicalSpeed,0);assert(f.isProximityBlocked,f.physicalMotionError);
          registry.remove(obstacle);f.update(.5);assert(f.currentPhysicalSpeed>0);
        }finally{registry.limitRigidPrimitive=originalRigid;registry.remove(obstacle);f.onDisable();}
      }
      const invalidAligned=fixedShape();invalidAligned.f.alignToSpline=true;
      invalidAligned.f.upMode=2;invalidAligned.f.update(1);
      assert(!invalidAligned.f.isPlaying&&invalidAligned.f.physicalMotionError.includes('rotating shape sweep'));
      invalidAligned.f.onDisable();
      const unsupported=makePhysical(0);unsupported.proximityUseColliderBounds=true;unsupported.update(1);
      assert(!unsupported.isPlaying&&unsupported.physicalMotionError.includes('collider integration'));
      near(unsupported.currentProgress,0);unsupported.onDisable();
      assert.equal(splineProximityRegistry.size,0);
    }
    const physicalRoad={...road,node:new Node('physical-lane-road'),
      evaluateRotation:()=>new Quat(0,Math.SQRT1_2,0,Math.SQRT1_2)};
    physicalRoad.node.worldMatrix=road.node.worldMatrix;
    const left=headFollower(.5),right=headFollower(.5);
    left.enableHeadway=false;right.enableHeadway=false;
    left.enableLanePlacement=right.enableLanePlacement=true;
    left.laneCount=right.laneCount=2;
    left.laneWidth=right.laneWidth=3.5;
    left.headwayLaneId=0;right.headwayLaneId=1;
    left.setCurrentSpline(physicalRoad,.5);
    right.setCurrentSpline(physicalRoad,.5);
    near(left.target.worldPosition.x,5);
    near(right.target.worldPosition.x,5);
    near(Math.abs(right.target.worldPosition.z-left.target.worldPosition.z),3.5);
    assert(left.laneLayoutValid);
    right.headwayLaneId=31;
    assert.equal(right.laneLayoutValid,false,
      'Out-of-range lane settings cannot silently shift follower geometry');
    right.onDisable();left.onDisable();
    // Smooth adjacent lane changes: runtime lane ID, dual headway occupancy,
    // target front/rear admission, pause, obstruction and explicit reset.
    const laneRoad={...road,node:new Node('lane-change-road'),
        evaluateWorldPosition:p=>new Vec3(0,0,p*10),evaluateRotation:()=>new Quat()};
    const laneFollower=(p,id)=>{
        const f=headFollower(p);f.enableLanePlacement=true;f.enableLaneChange=true;
        f.headwayLaneId=id;f.enableProximityAvoidance=true;f.proximityRadius=.25;
        f.proximitySafetyGap=0;f.headwayWorldGap=.5;f.laneWidth=3.5;f.junctionMode=JunctionMode.Off;
        f.constantSpeedWithOffset=false;
        f.setCurrentSpline(laneRoad,p);return f;
    };
    const changer=laneFollower(.2,0),peer=laneFollower(.21,1);peer.pause();
    assert.equal(changer.requestLaneChange(1,1),false);assert(changer.isLaneChangeBlocked);
    peer.seek(.19);assert.equal(changer.requestLaneChange(1,1),false,'rear gap admission');
    peer.onDisable();assert.equal(changer.requestLaneChange(1,1),true);
    assert.equal(changer.requestLaneChange(1,1),false);
    assert.equal(splineHeadwayRegistry.get(changer).secondaryLaneId,1);
    changer.update(.25);assert(changer.currentProgress>.2);near(changer.laneChangeProgress,.25);
    assert(changer.target.worldPosition.x>-1.75&&changer.target.worldPosition.x<0);
    changer.pause();const frozen=changer.laneChangeProgress;changer.update(.25);near(changer.laneChangeProgress,frozen);
    changer.play();changer.update(.25);near(changer.target.worldPosition.x,0);
    const barrier={};splineProximityRegistry.set(barrier,new Vec3(.8,0,changer.currentProgress*10+.625),.25);
    changer.update(.25);assert(changer.isLaneChangeBlocked);near(changer.laneChangeProgress,.5);
    splineProximityRegistry.remove(barrier);changer.update(.25);changer.update(.25);
    assert.equal(changer.isChangingLane,false);assert.equal(changer.currentLaneId,1);
    assert.equal(changer.headwayLaneId,0,'serialized starting lane stays unchanged');
    near(changer.target.worldPosition.x,1.75);
    assert.equal(splineHeadwayRegistry.get(changer).secondaryLaneId,undefined);
    assert.equal(splineHeadwayRegistry.get(changer).laneId,1);
    changer.seek(.2);assert.equal(changer.currentLaneId,0);near(changer.target.worldPosition.x,-1.75);
    changer.constantSpeedWithOffset=true;assert(changer.requestLaneChange(1,1));changer.onDisable();
    assert.equal(splineHeadwayRegistry.get(changer),null);assert.equal(splineProximityRegistry.get(changer),null);
    // 5.5c1: changing the offset arc must not move progress beyond the
    // longitudinal traversal. Compare against a fixed-lane reference on
    // a curved, varying-frame path where lane length is not constant.
    const curvedLaneRoad={...laneRoad,node:new Node('curved-lane-road'),
        evaluateWorldPosition:p=>new Vec3(6*Math.sin(p*Math.PI/2),0,6*(1-Math.cos(p*Math.PI/2))),
        evaluateRotation:p=>new Quat(0,Math.sin(p*Math.PI/4),0,Math.cos(p*Math.PI/4))};
    curvedLaneRoad.node.worldMatrix=road.node.worldMatrix;
    const changingArc=laneFollower(.2,0),fixedArc=laneFollower(.2,0);
    fixedArc.enableHeadway=false;fixedArc.enableProximityAvoidance=false;
    for(const f of [changingArc,fixedArc]){
        f.constantSpeedWithOffset=true;f.method=AnimateMethod.Speed;f.speed=2;f.easing=1; // SmoothStep raw/progress inversion
        f.setCurrentSpline(curvedLaneRoad,.2);
    }
    assert(changingArc.requestLaneChange(1,1));
    fixedArc.update(.25);changingArc.update(.25);
    near(changingArc.currentProgress,fixedArc.currentProgress);
    assert(changingArc.laneChangeProgress>.2);
    // Explicit distance / geometric seeks must use the reset lane arc,
    // not the previous transient arc or offset-blend state.
    changingArc.seekDistance(3);near(changingArc.currentProgress,.3);
    assert.equal(changingArc.currentLaneId,0);assert(!changingArc.isChangingLane);
    assert(changingArc.requestLaneChange(1,1));changingArc.update(.25);
    changingArc.seekAtT(.6);near(changingArc.currentProgress,.6);
    changingArc.setCurrentSpline(curvedLaneRoad,.7,-1);fixedArc.setCurrentSpline(curvedLaneRoad,.7,-1);
    assert(changingArc.requestLaneChange(1,1));
    fixedArc.update(.25);changingArc.update(.25);
    near(changingArc.currentProgress,fixedArc.currentProgress);
    assert(changingArc.returnFromLaneChange(.25));
    changingArc.update(.25);assert.equal(changingArc.currentLaneId,0);assert(!changingArc.isChangingLane);
    changingArc.onDisable();fixedArc.onDisable();
    // A moving obstacle clear of the instantaneous lateral segment may
    // enter the sweep within the opt-in prediction horizon.
    const predictedLane=laneFollower(.2,0),movingObstacle={};
    splineProximityRegistry.set(movingObstacle,new Vec3(1.75,0,4),.25);
    splineProximityRegistry.setVelocity(movingObstacle,{x:0,y:0,z:-4});
    predictedLane.proximityPredictAgents=true;predictedLane.proximityPredictionHorizon=.5;
    assert(!predictedLane.requestLaneChange(1,1));assert(predictedLane.isLaneChangeBlocked);
    predictedLane.proximityPredictAgents=false;assert(predictedLane.requestLaneChange(1,1));
    predictedLane.onDisable();splineProximityRegistry.remove(movingObstacle);
    // 5.5c2a: a diagonal-only conflict is invisible to the initial
    // longitudinal sweep and final lateral segment, but must hold the lane.
    const diagonalCar=laneFollower(.2,0),diagonalObstacle={};
    assert(diagonalCar.requestLaneChange(1,.25));
    splineProximityRegistry.set(diagonalObstacle,new Vec3(0,0,2.3125),.05);
    diagonalCar.update(.25);near(diagonalCar.currentProgress,.2625);
    assert(diagonalCar.isLaneChangeBlocked);near(diagonalCar.laneChangeProgress,0);
    near(diagonalCar.target.worldPosition.x,-1.75);
    splineProximityRegistry.remove(diagonalObstacle);diagonalCar.update(.25);
    assert.equal(diagonalCar.currentLaneId,1);assert(!diagonalCar.isChangingLane);
    diagonalCar.setCurrentSpline(laneRoad,.8,-1);
    assert(diagonalCar.requestLaneChange(1,.25));
    splineProximityRegistry.set(diagonalObstacle,new Vec3(0,0,7.6875),.05);
    diagonalCar.update(.25);near(diagonalCar.currentProgress,.7375);
    assert(diagonalCar.isLaneChangeBlocked);near(diagonalCar.laneChangeProgress,0);
    splineProximityRegistry.remove(diagonalObstacle);diagonalCar.onDisable();
    // Controller: admission retries, single owner, cancel waiting, smooth
    // active return, previous lane, pause, stale command and cleanup.
    const {SplineLaneChanger}=require(path.join(out,'Components','SplineLaneChanger.js'));
    const car=laneFollower(.2,0),block=laneFollower(.21,1);block.pause();
    car.duration=8; // keep Once playback alive for all three transitions
    const lc=new SplineLaneChanger();lc.node=new Node('lane-controller');lc.follower=car;
    lc.changeDuration=1;lc.maxRetries=2;lc.retryDelay=.25;
    const rival=new SplineLaneChanger();rival.node=new Node('rival');rival.follower=car;
    assert(lc.request(1));assert.equal(lc.state,'waiting');assert(!rival.request(1));
    lc.lateUpdate(.1);assert.equal(lc.retryCount,0);
    car.pause();lc.lateUpdate(1);assert.equal(lc.retryCount,0);car.play();
    lc.lateUpdate(.15);assert.equal(lc.retryCount,1);assert.equal(lc.state,'waiting');
    assert(lc.cancel());assert.equal(lc.state,'cancelled');assert(!car.isChangingLane);
    assert(lc.request(1));lc.lateUpdate(.25);lc.lateUpdate(.25);assert.equal(lc.state,'failed');
    assert.equal(lc.retryCount,2);
    assert(lc.request(1));block.onDisable();lc.lateUpdate(.25);assert.equal(lc.state,'changing');
    car.update(.25);const xBefore=car.target.worldPosition.x;
    assert(lc.cancel());assert.equal(lc.state,'returning');assert.equal(car.target.worldPosition.x,xBefore);
    assert.equal(car.targetLaneId,0);assert.equal(splineHeadwayRegistry.get(car).secondaryLaneId,1);
    for(let i=0;i<4;i++)car.update(.25);
    lc.lateUpdate(.25);assert.equal(lc.state,'cancelled');assert.equal(car.currentLaneId,0);
    near(car.target.worldPosition.x,-1.75);
    assert(lc.request(1));for(let i=0;i<4;i++)car.update(.25);
    lc.lateUpdate(.25);assert.equal(lc.state,'completed');assert.equal(car.currentLaneId,1);
    assert(lc.returnToPreviousLane());for(let i=0;i<4;i++)car.update(.25);
    lc.lateUpdate(.25);assert.equal(lc.state,'completed');assert.equal(car.currentLaneId,0);
    car.seek(.2);assert(lc.request(1));car.seek(.3);lc.lateUpdate(.1);assert.equal(lc.state,'failed');
    assert(lc.request(1));lc.onDisable();assert.equal(lc.state,'idle');assert(car.isChangingLane);
    car.onDisable();rival.onDestroy();assert.equal(splineHeadwayRegistry.get(car),null);
    // Junction transfers preserve active transition identity and both lanes.
    // Destination clearance is required even when Traffic Capacity is disabled.
    const laneDest={...laneRoad,node:new Node('lane-destination'),
        evaluateWorldPosition:p=>new Vec3(0,0,5+10*p)};
    const lj=new SplineJunction();lj.node=new Node('lane-junction');
    const le=new SplineJunctionLink();le.spline=laneRoad;le.progress=.5;
    const lx=new SplineJunctionLink();lx.spline=laneDest;lx.progress=0;
    lj.connections=[le,lx];let laneReaches=0,laneSwitches=0;
    lj.onReach=[()=>laneReaches++];lj.onSwitch=[()=>laneSwitches++];lj.onEnable();
    const jc=laneFollower(.46,0);jc.junctionMode=JunctionMode.FirstOther;
    const jl=new SplineLaneChanger();jl.node=new Node('junction-lane-controller');jl.follower=jc;
    const destBlock={};splineHeadwayRegistry.set(destBlock,laneDest,.02,1,1);
    assert(jl.request(1));const commandRevision=jc.laneChangeRevision;
    jc.update(.25);jl.lateUpdate(.25);
    assert.equal(jc.currentSpline,laneRoad);near(jc.currentProgress,.5);
    assert(jc.isWaitingForTraffic);assert(jc.isLaneChangeBlocked);
    assert.equal(splineHeadwayRegistry.get(jc).secondaryLaneId,1);
    assert.equal(laneReaches,1);assert.equal(laneSwitches,0);
    jc.update(.25);assert.equal(laneReaches,1);near(jc.laneChangeProgress,0);
    splineHeadwayRegistry.remove(destBlock);
    jc.update(.25);jl.lateUpdate(.25);
    assert.equal(jc.currentSpline,laneDest);assert.equal(jc.laneChangeRevision,commandRevision);
    assert.equal(jl.state,'changing');assert.equal(laneSwitches,1);
    assert.equal(splineHeadwayRegistry.get(jc).track,laneDest);
    assert.equal(splineHeadwayRegistry.get(jc).secondaryLaneId,1);
    near(jc.laneChangeProgress,0);
    for(let i=0;i<4;i++)jc.update(.25);
    jl.lateUpdate(.25);assert.equal(jl.state,'completed');assert.equal(jc.currentLaneId,1);
    assert.equal(splineHeadwayRegistry.get(jc).secondaryLaneId,undefined);
    jc.onDisable();jl.onDisable();
    // A red signal still blocks an active lane transfer; the traffic gate
    // owns admission and the lane clock remains frozen while waiting.
    const redCar=laneFollower(.46,0);redCar.junctionMode=JunctionMode.FirstOther;
    redCar.enableTrafficCapacity=true;lx.maxFollowers=1;lj.setTrafficSignal(1,JunctionTrafficSignal.Red);
    assert(redCar.requestLaneChange(1,1));redCar.update(.25);
    assert(redCar.isWaitingForTraffic);assert.equal(redCar.trafficQueuePosition,1);
    near(redCar.laneChangeProgress,0);assert.equal(redCar.trafficReservation,null);
    lj.setTrafficSignal(1,JunctionTrafficSignal.Green);redCar.update(.25);
    assert.equal(redCar.currentSpline,laneDest);assert(redCar.trafficReservation);
    assert(redCar.isChangingLane);near(redCar.laneChangeProgress,0);
    redCar.onDisable();
    // Noncoincident entry must not snap. Keep lateral time frozen until
    // the destination correction settles, then resume the same command.
    const shiftedDest={...laneDest,node:new Node('lane-shifted-destination'),
        evaluateWorldPosition:p=>new Vec3(0,1,5+10*p)};
    lx.spline=shiftedDest;lx.maxFollowers=0;
    const blendCar=laneFollower(.46,0);blendCar.junctionMode=JunctionMode.FirstOther;
    blendCar.junctionOffsetBlendDistance=.5;
    assert(blendCar.requestLaneChange(1,1));blendCar.update(.25);
    assert.equal(blendCar.currentSpline,shiftedDest);
    assert(blendCar.target.worldPosition.y>0&&blendCar.target.worldPosition.y<1);
    near(blendCar.laneChangeProgress,0);
    blendCar.update(.25);near(blendCar.target.worldPosition.y,1);near(blendCar.laneChangeProgress,0);
    blendCar.update(.25);near(blendCar.laneChangeProgress,.25);
    blendCar.onDisable();
    const noBlendCar=laneFollower(.46,0);noBlendCar.junctionMode=JunctionMode.FirstOther;
    noBlendCar.junctionOffsetBlendDistance=0;
    assert(noBlendCar.requestLaneChange(1,1));noBlendCar.update(.25);
    assert.equal(noBlendCar.currentSpline,laneRoad);assert(noBlendCar.isWaitingForTraffic);
    noBlendCar.onDisable();
    // Settled mapped Junction: wait in source lane, respect destination
    // occupancy and signal, commit detached effective layout, blend pose.
    {
      lj.enableLaneMapping=true;le.laneCount=3;lx.laneCount=2;lx.laneWidth=4;
      lx.spline=laneDest;lx.maxFollowers=1;lj.setTrafficSignal(1,JunctionTrafficSignal.Red);
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:2,toLane:1}];
      const mapped=laneFollower(.46,2);mapped.laneCount=3;mapped.setCurrentSpline(laneRoad,.46);
      mapped.junctionMode=JunctionMode.FirstOther;mapped.enableTrafficCapacity=true;mapped.junctionOffsetBlendDistance=1;
      const occupied={};splineHeadwayRegistry.set(occupied,laneDest,.02,1,1);
      const beforeSwitch=laneSwitches;
      mapped.update(.25);assert(mapped.isWaitingForTraffic);assert.equal(mapped.currentSpline,laneRoad);
      near(mapped.currentProgress,.5);near(mapped.target.worldPosition.x,3.5);
      assert.equal(mapped.currentLaneCount,3);assert.equal(mapped.currentLaneId,2);assert.equal(mapped.trafficQueuePosition,0);
      assert.equal(mapped.trafficReservation,null);assert.equal(laneSwitches,beforeSwitch);
      splineHeadwayRegistry.remove(occupied);
      mapped.update(.25);assert(mapped.isWaitingForTraffic);assert.equal(mapped.trafficQueuePosition,1);
      assert.equal(mapped.currentLaneCount,3);near(mapped.target.worldPosition.x,3.5);
      lj.setTrafficSignal(1,JunctionTrafficSignal.Green);mapped.update(.25);
      assert.equal(mapped.currentSpline,laneDest);assert.equal(mapped.currentLaneId,1);assert.equal(mapped.currentLaneCount,2);
      assert.equal(mapped.currentLaneWidth,4);near(mapped.currentLateralOffset,2);
      assert.equal(mapped.laneCount,3);assert.equal(mapped.laneWidth,3.5);assert.equal(mapped.headwayLaneId,2);
      assert.equal(laneSwitches,beforeSwitch+1);assert(mapped.trafficReservation);
      assert.equal(splineHeadwayRegistry.get(mapped).track,laneDest);assert.equal(splineHeadwayRegistry.get(mapped).laneId,1);
      assert(mapped.target.worldPosition.x>=2&&mapped.target.worldPosition.x<=3.5);
      mapped.update(1);near(mapped.target.worldPosition.x,2);
      // The committed layout is detached from later authored changes.
      lx.laneWidth=6;assert.equal(mapped.currentLaneWidth,4);near(mapped.currentLateralOffset,2);
      mapped.setCurrentSpline(laneRoad,.25);assert.equal(mapped.currentLaneCount,3);assert.equal(mapped.currentLaneId,2);
      near(mapped.target.worldPosition.x,3.5);mapped.onDisable();
      lx.laneWidth=4;
      // Missing mapping holds even with traffic gate disabled; adding a row
      // permits retry without another Reach or an implicit nearest-lane choice.
      const missing=laneFollower(.46,0);missing.laneCount=3;missing.setCurrentSpline(laneRoad,.46);
      missing.junctionMode=JunctionMode.FirstOther;missing.junctionOffsetBlendDistance=1;
      missing.enableTrafficCapacity=false;missing.update(.25);assert(missing.isWaitingForTraffic);
      assert.equal(missing.currentSpline,laneRoad);assert.equal(missing.currentLaneId,0);
      assert.equal(missing.mappedJunctionWaitDiagnostic.reason,'missing-mapping');
      const diagnostic=missing.mappedJunctionWaitDiagnostic;diagnostic.reason='signal';
      assert.equal(missing.mappedJunctionWaitDiagnostic.reason,'missing-mapping');
      const reachCount=laneReaches;missing.update(.25);assert.equal(laneReaches,reachCount);
      lj.laneMappings.push({entryIndex:0,exitIndex:1,fromLane:0,toLane:0});
      missing.update(.25);assert.equal(missing.currentSpline,laneDest);assert.equal(missing.currentLaneId,0);assert.equal(laneReaches,reachCount);
      assert.equal(missing.mappedJunctionWaitDiagnostic,null);
      missing.onDisable();
      // Invalid source layout and missing blend fail closed.
      const mismatch=laneFollower(.46,0);mismatch.junctionMode=JunctionMode.FirstOther;
      mismatch.junctionOffsetBlendDistance=1;mismatch.update(.25);assert(mismatch.isWaitingForTraffic);assert.equal(mismatch.currentSpline,laneRoad);
      assert.equal(mismatch.mappedJunctionWaitDiagnostic.reason,'layout-mismatch');mismatch.onDisable();
      const noBlend=laneFollower(.46,0);noBlend.laneCount=3;noBlend.setCurrentSpline(laneRoad,.46);
      noBlend.junctionMode=JunctionMode.FirstOther;noBlend.junctionOffsetBlendDistance=0;noBlend.update(.25);
      assert(noBlend.isWaitingForTraffic);assert.equal(noBlend.currentSpline,laneRoad);
      assert.equal(noBlend.mappedJunctionWaitDiagnostic.reason,'blend-required');noBlend.onDisable();
      // A mapped wait cannot fall through to a legacy lane transfer when
      // authoring changes at the reached marker. Queue removal is not a
      // source reservation release; restoring the exact links permits retry.
      lj.setTrafficSignal(1,JunctionTrafficSignal.Red);
      const guarded=laneFollower(.46,2);guarded.laneCount=3;guarded.setCurrentSpline(laneRoad,.46);
      guarded.junctionMode=JunctionMode.FirstOther;guarded.enableTrafficCapacity=true;
      guarded.junctionOffsetBlendDistance=1;guarded.update(.25);
      assert(guarded.isWaitingForTraffic);assert.equal(guarded.trafficQueuePosition,1);
      assert.equal(guarded.mappedJunctionWaitDiagnostic.reason,'signal');
      const guardedReach=laneReaches,guardedSwitch=laneSwitches,guardedProgress=guarded.currentProgress;
      const held=()=>{
        guarded.update(.25);assert(guarded.isWaitingForTraffic);assert(guarded.isLaneChangeBlocked);
        assert.equal(guarded.currentSpline,laneRoad);near(guarded.currentProgress,guardedProgress);
        assert.equal(guarded.mappedJunctionWaitDiagnostic.reason,'stale-wait');
        assert.equal(guarded.currentLaneId,2);assert.equal(guarded.currentLaneCount,3);
        assert.equal(guarded.trafficQueuePosition,0);assert.equal(guarded.trafficReservation,null);
        assert.equal(splineHeadwayRegistry.get(guarded).track,laneRoad);
        assert.equal(laneReaches,guardedReach);assert.equal(laneSwitches,guardedSwitch);
      };
      lj.setTrafficSignal(1,JunctionTrafficSignal.Green);
      lj.enableLaneMapping=false;held();lj.enableLaneMapping=true;
      guarded.enableLanePlacement=false;held();guarded.enableLanePlacement=true;
      const replacement=Object.assign(Object.create(Object.getPrototypeOf(le)),le);
      lj.connections[0]=replacement;held();lj.connections[0]=le;
      lx.spline=laneRoad;held();lx.spline=laneDest;
      const savedProgress=lx.progress;lx.progress=.25;held();lx.progress=savedProgress;
      guarded.update(.25);
      assert.equal(guarded.currentSpline,laneDest);assert.equal(guarded.currentLaneId,1);
      assert(!guarded.isWaitingForTraffic);assert(!guarded.isLaneChangeBlocked);
      assert.equal(laneReaches,guardedReach);assert.equal(laneSwitches,guardedSwitch+1);
      guarded.onDisable();
      // A previous real TrafficGate reservation survives all rejected
      // mapped admissions; invalid settings lose FIFO priority, not occupancy.
      const previousGate=new SplineJunction();previousGate.node=new Node('mapped-previous-gate');
      const queued=laneFollower(.46,2);queued.laneCount=3;queued.setCurrentSpline(laneRoad,.46);
      queued.junctionMode=JunctionMode.FirstOther;queued.enableTrafficCapacity=true;
      queued.junctionOffsetBlendDistance=1;
      assert(splineTrafficGate.move(queued,previousGate,0,1));
      lj.setTrafficSignal(1,JunctionTrafficSignal.Red);queued.update(.25);
      assert.equal(queued.trafficQueuePosition,1);
      const queuedReach=laneReaches,queuedSwitch=laneSwitches;
      const rejectEdit=(object,key,value)=>{
        const original=object[key];object[key]=value;
        try{
          queued.update(.25);
          assert(queued.isWaitingForTraffic);assert(queued.isLaneChangeBlocked);
          assert.equal(queued.currentSpline,laneRoad);near(queued.currentProgress,.5);
          assert.equal(queued.trafficQueuePosition,0);
          assert.equal(splineTrafficGate.waiting(lj,1),0);
          assert.equal(splineTrafficGate.count(lj,1),0);
          assert.equal(splineTrafficGate.count(previousGate,0),1);
          assert.equal(queued.trafficReservation.junction,previousGate);
          assert.equal(splineHeadwayRegistry.get(queued).track,laneRoad);
          assert.equal(splineHeadwayRegistry.get(queued).laneId,2);
          assert.equal(laneReaches,queuedReach);assert.equal(laneSwitches,queuedSwitch);
        }finally{object[key]=original;}
        queued.update(.25);
        assert(queued.isWaitingForTraffic);assert.equal(queued.trafficQueuePosition,1);
      };
      rejectEdit(laneDest,'enabled',false);
      rejectEdit(laneDest,'count',1);
      rejectEdit(laneDest.node,'isValid',false);
      rejectEdit(lx,'maxFollowers',-1);
      rejectEdit(queued,'trafficPriority',11);
      rejectEdit(lx,'trafficSignal',99);
      lj.setTrafficSignal(1,JunctionTrafficSignal.Green);queued.update(.25);
      assert.equal(queued.currentSpline,laneDest);assert.equal(queued.currentLaneId,1);
      assert.equal(splineTrafficGate.count(previousGate,0),0);
      assert.equal(splineTrafficGate.count(lj,1),1);
      assert.equal(queued.trafficReservation.junction,lj);
      assert.equal(laneReaches,queuedReach);assert.equal(laneSwitches,queuedSwitch+1);
      queued.onSplinePoolRelease();
      assert.equal(queued.trafficReservation,null);assert.equal(splineTrafficGate.count(lj,1),0);
      assert.equal(splineHeadwayRegistry.get(queued),null);assert.equal(splineProximityRegistry.get(queued),null);
      assert.equal(queued.currentLaneCount,3);assert.equal(queued.currentLaneId,2);
      assert(!queued.isWaitingForTraffic&&!queued.isLaneChangeBlocked);
      queued.onDisable();
      // Reverse abandons the mapped wait without releasing the prior slot;
      // a subsequent explicit seek does release it.
      const reverse=laneFollower(.46,2);reverse.laneCount=3;reverse.setCurrentSpline(laneRoad,.46);
      reverse.junctionMode=JunctionMode.FirstOther;reverse.enableTrafficCapacity=true;
      reverse.junctionOffsetBlendDistance=1;
      assert(splineTrafficGate.move(reverse,previousGate,0,1));
      lj.setTrafficSignal(1,JunctionTrafficSignal.Red);reverse.update(.25);
      lx.maxFollowers=-1;reverse.update(.25);assert(reverse.isLaneChangeBlocked);
      reverse.reverseTravel();
      assert(!reverse.isWaitingForTraffic&&!reverse.isLaneChangeBlocked);
      assert.equal(splineTrafficGate.count(previousGate,0),1);
      assert.equal(splineTrafficGate.waiting(lj,1),0);
      reverse.seek(.25);assert.equal(reverse.trafficReservation,null);
      assert.equal(splineTrafficGate.count(previousGate,0),0);
      reverse.onDisable();lx.maxFollowers=1;
      lj.setTrafficSignal(1,JunctionTrafficSignal.Green);
      // Active identity mapping supports different lane widths/counts,
      // but requires explicit mappings and clearance for both reserved IDs.
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:0,toLane:0},
          {entryIndex:0,exitIndex:1,fromLane:1,toLane:1}];
      const active=laneFollower(.40,0);active.laneCount=3;active.setCurrentSpline(laneRoad,.40);
      active.junctionMode=JunctionMode.FirstOther;active.enableTrafficCapacity=true;
      active.junctionOffsetBlendDistance=.5;
      const controller=new SplineLaneChanger();controller.node=new Node('mapped-active-controller');controller.follower=active;
      assert(controller.request(1));const revision=active.laneChangeRevision;
      active.update(.25);controller.lateUpdate(.25);
      near(active.laneChangeProgress,.25);
      const blocked={};splineHeadwayRegistry.set(blocked,laneDest,.02,1,1);
      active.update(.25);controller.lateUpdate(.25);
      assert(active.isWaitingForTraffic);assert.equal(active.currentSpline,laneRoad);
      near(active.laneChangeProgress,.25);
      assert.equal(splineHeadwayRegistry.get(active).secondaryLaneId,1);
      assert.equal(active.trafficReservation,null);
      assert.equal(controller.mappedJunctionWaitDiagnostic.reason,'secondary-headway');
      assert.equal(controller.mappedJunctionWaitDiagnostic.secondaryLane,1);
      splineHeadwayRegistry.remove(blocked);
      lj.laneMappings[1].toLane=0;active.update(.25);
      assert(active.isWaitingForTraffic);near(active.laneChangeProgress,.25);
      assert.equal(active.mappedJunctionWaitDiagnostic.reason,'invalid-active-pair');
      lj.laneMappings[1].toLane=1;lj.setTrafficSignal(1,JunctionTrafficSignal.Red);
      active.update(.25);assert.equal(active.trafficQueuePosition,1);
      assert.equal(controller.mappedJunctionWaitDiagnostic.reason,'signal');
      assert.equal(controller.mappedJunctionWaitDiagnostic.queuePosition,1);
      assert(controller.isBlocked);
      lj.setTrafficSignal(1,JunctionTrafficSignal.Green);
      active.update(.25);controller.lateUpdate(.25);
      assert.equal(active.currentSpline,laneDest);assert.equal(active.currentLaneCount,2);
      assert.equal(active.currentLaneWidth,4);assert.equal(active.laneChangeRevision,revision);
      near(active.laneChangeProgress,.25);assert.equal(controller.state,'changing');
      assert.equal(controller.mappedJunctionWaitDiagnostic,null);
      assert.equal(splineHeadwayRegistry.get(active).laneId,0);
      assert.equal(splineHeadwayRegistry.get(active).secondaryLaneId,1);
      assert(active.trafficReservation);
      for(let i=0;i<8&&active.isChangingLane;i++){active.update(.25);controller.lateUpdate(.25);}
      assert.equal(controller.state,'completed');assert.equal(active.currentLaneId,1);
      near(active.currentLateralOffset,2);
      assert.equal(splineHeadwayRegistry.get(active).secondaryLaneId,undefined);
      active.onDisable();controller.onDisable();
      // Shift both reserved IDs from 0/1 to 2/3. A controller that skips
      // all lateUpdate calls until completion still observes the final pair.
      lx.laneCount=4;
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:0,toLane:2},
          {entryIndex:0,exitIndex:1,fromLane:1,toLane:3}];
      const remapped=laneFollower(.40,0);remapped.laneCount=3;remapped.setCurrentSpline(laneRoad,.40);
      remapped.junctionMode=JunctionMode.FirstOther;remapped.enableTrafficCapacity=true;
      remapped.junctionOffsetBlendDistance=.5;
      const remapControl=new SplineLaneChanger();remapControl.node=new Node('mapped-shift-controller');remapControl.follower=remapped;
      assert(remapControl.request(1));const remapRevision=remapped.laneChangeRevision;
      remapped.update(.25);
      near(remapped.laneChangeProgress,.25);assert.equal(remapControl.pendingLaneId,1);
      const occupiedPair={};splineHeadwayRegistry.set(occupiedPair,laneDest,.02,1,3);
      remapped.update(.25);assert(remapped.isWaitingForTraffic);
      assert.equal(remapped.currentLaneId,0);assert.equal(remapped.reservedSecondaryLaneId,1);
      splineHeadwayRegistry.remove(occupiedPair);
      remapped.update(.25);
      assert.equal(remapped.currentSpline,laneDest);assert.equal(remapped.currentLaneCount,4);
      assert.equal(remapped.currentLaneId,2);assert.equal(remapped.targetLaneId,3);
      assert.equal(remapped.laneChangeRevision,remapRevision);near(remapped.laneChangeProgress,.25);
      assert.equal(remapControl.pendingLaneId,3);
      assert.equal(splineHeadwayRegistry.get(remapped).laneId,2);
      assert.equal(splineHeadwayRegistry.get(remapped).secondaryLaneId,3);
      const detached=remapped.laneCommandEndpoints;detached.from=99;
      assert.deepEqual(remapped.laneCommandEndpoints,{from:2,to:3});
      for(let i=0;i<10&&remapped.isChangingLane;i++)remapped.update(.25);
      assert(!remapped.isChangingLane);assert.equal(remapped.currentLaneId,3);near(remapped.currentLateralOffset,6);
      remapControl.lateUpdate(.25);assert.equal(remapControl.state,'completed');
      assert(remapControl.returnToPreviousLane());assert.equal(remapControl.pendingLaneId,2);
      assert.equal(remapped.targetLaneId,2);
      remapped.seek(.2);assert.equal(remapped.laneCommandEndpoints,null);
      remapControl.lateUpdate(.25);assert.equal(remapControl.state,'failed');
      remapped.onDisable();remapControl.onDisable();
      // Return across two successive mapped Junctions, including an
      // overlapping correction and a second red signal. Exercise Cancel
      // both before admission and during the first destination blend.
      const laneThird={...laneDest,node:new Node('lane-third'),
          evaluateWorldPosition:p=>new Vec3(0,0,6.25+10*p)};
      const second=new SplineJunction();second.node=new Node('lane-second-junction');
      const secondIn=new SplineJunctionLink();secondIn.spline=laneDest;secondIn.progress=.125;
      secondIn.laneCount=4;secondIn.laneWidth=4;
      const secondOut=new SplineJunctionLink();secondOut.spline=laneThird;secondOut.progress=0;
      secondOut.laneCount=2;secondOut.laneWidth=3;secondOut.maxFollowers=1;
      second.connections=[secondIn,secondOut];second.enableLaneMapping=true;
      second.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:2,toLane:1},
          {entryIndex:0,exitIndex:1,fromLane:3,toLane:0}];
      second.onEnable();
      const samePose=(a,b)=>{near(a.x,b.x);near(a.y,b.y);near(a.z,b.z);};
      for(const cancelAt of ['wait','blend']){
        const f=laneFollower(.40,0);f.laneCount=3;f.setCurrentSpline(laneRoad,.40);
        f.junctionMode=JunctionMode.FirstOther;f.enableTrafficCapacity=true;
        f.junctionOffsetBlendDistance=2;
        const command=new SplineLaneChanger();command.node=new Node('mapped-return-'+cancelAt);command.follower=f;
        const previousSwitch=lj.onSwitch;let firstSwitches=0,secondSwitches=0,secondReaches=0;
        let firstMarker,secondMarker;
        lj.onSwitch=[()=>{firstSwitches++;samePose(f.target.worldPosition,firstMarker);
          assert.equal(f.currentSpline,laneDest);
          assert.equal(splineHeadwayRegistry.get(f).secondaryLaneId,3);}];
        second.onReach=[()=>secondReaches++];
        second.onSwitch=[()=>{secondSwitches++;samePose(f.target.worldPosition,secondMarker);
          assert.equal(f.currentSpline,laneThird);
          assert.equal(splineHeadwayRegistry.get(f).secondaryLaneId,0);}];
        try{
          lj.setTrafficSignal(1,JunctionTrafficSignal.Red);
          second.setTrafficSignal(1,JunctionTrafficSignal.Red);
          assert(command.request(1));f.update(.25);near(f.laneChangeProgress,.25);
          f.update(.25);assert(f.isWaitingForTraffic);near(f.currentProgress,.5);
          assert.equal(f.trafficQueuePosition,1);firstMarker=f.target.worldPosition.clone();
          const cancelWithoutSnap=()=>{
            const pose=f.target.worldPosition.clone(),p=f.currentProgress,offset=f.currentLateralOffset;
            assert(command.cancel());assert.equal(command.state,'returning');
            assert(f.isReturningLane&&f.isLaneChangeBlocked);near(f.laneChangeProgress,0);
            near(f.currentProgress,p);near(f.currentLateralOffset,offset);samePose(f.target.worldPosition,pose);
          };
          if(cancelAt==='wait'){cancelWithoutSnap();f.update(.25);samePose(f.target.worldPosition,firstMarker);}
          lj.setTrafficSignal(1,JunctionTrafficSignal.Green);f.update(.25);
          assert.equal(firstSwitches,1);assert.equal(f.currentSpline,laneDest);
          assert.equal(f.trafficReservation.junction,lj);
          assert.equal(f.currentLaneId,2);assert.equal(f.reservedSecondaryLaneId,3);
          if(cancelAt==='blend')cancelWithoutSnap();
          assert.equal(command.pendingLaneId,2);
          const revision=f.laneChangeRevision;
          for(let i=0;i<4&&!f.isWaitingForTraffic;i++)f.update(.25);
          assert(f.isWaitingForTraffic);assert.equal(f.currentSpline,laneDest);
          near(f.currentProgress,.125);near(f.laneChangeProgress,0);
          assert.equal(secondReaches,1);assert.equal(secondSwitches,0);
          assert.equal(splineTrafficGate.count(lj,1),1);
          assert.equal(splineTrafficGate.count(second,1),0);
          secondMarker=f.target.worldPosition.clone();
          f.update(.25);samePose(f.target.worldPosition,secondMarker);
          assert.equal(secondReaches,1);
          second.setTrafficSignal(1,JunctionTrafficSignal.Green);f.update(.25);
          assert.equal(secondSwitches,1);assert.equal(f.currentSpline,laneThird);
          assert.equal(f.laneChangeRevision,revision);near(f.laneChangeProgress,0);
          assert.deepEqual(f.laneCommandEndpoints,{from:1,to:0});
          assert.equal(command.pendingLaneId,1);assert.equal(f.targetLaneId,1);
          assert.equal(splineHeadwayRegistry.get(f).laneId,1);
          assert.equal(splineHeadwayRegistry.get(f).secondaryLaneId,0);
          assert.equal(splineTrafficGate.count(lj,1),0);
          assert.equal(splineTrafficGate.count(second,1),1);
          for(let i=0;i<16&&f.isChangingLane;i++)f.update(.25);
          command.lateUpdate(.25);assert.equal(command.state,'cancelled');
          assert(!f.isChangingLane);assert.equal(f.currentLaneId,1);
          near(f.currentLateralOffset,1.5);
          assert.equal(splineHeadwayRegistry.get(f).secondaryLaneId,undefined);
          assert.equal(secondReaches,1);assert.equal(secondSwitches,1);
        }finally{
          f.onDisable();command.onDisable();lj.onSwitch=previousSwitch;
        }
        assert.equal(splineTrafficGate.count(second,1),0);
        assert.equal(splineTrafficGate.waiting(second,1),0);
        assert.equal(splineHeadwayRegistry.get(f),null);
        assert.equal(splineProximityRegistry.get(f),null);
      }
      second.onDisable();
      lx.laneCount=2;
      // Selected authoring diagnostics are detached and never touch traffic.
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:0,toLane:0},
          {entryIndex:0,exitIndex:1,fromLane:1,toLane:0}];
      const report=lj.inspectLaneMapping();
      assert.equal(report.status,'valid');assert(report.rows.every(row=>row.merge));
      assert.deepEqual(report.uncovered.map(row=>[row.entryIndex,row.fromLane]),[[0,2],[1,0],[1,1]]);
      report.rows[0].toLane=1;assert.equal(lj.laneMappings[0].toLane,0);
      const backend=globalThis.Gizmos3D,draws=[];let color;
      const gateSnapshot=splineTrafficGate.getTelemetry();
      globalThis.Gizmos3D={beginColor:(owner,c)=>{color=[c.r,c.g,c.b];},
          drawLine:(owner,a,b)=>draws.push({color,a,b}),
          drawSphere:(owner,p)=>draws.push({color,p})};
      try{
        lj.onDrawGizmosSelected();
        assert.equal(draws.filter(x=>x.a&&x.color[0]===255&&x.color[1]===180).length,2);
        assert.equal(draws.filter(x=>x.p&&x.color[0]===245&&x.color[1]===95).length,3);
        lj.laneMappings[1].toLane=1;draws.length=0;lj.onDrawGizmosSelected();
        assert.equal(draws.filter(x=>x.a&&x.color[0]===75).length,2);
        lj.laneMappings.push({...lj.laneMappings[0]});
        assert.equal(lj.inspectLaneMapping().status,'invalid');
        draws.length=0;lj.onDrawGizmosSelected();
        assert(draws.some(x=>x.p&&x.color[0]===245&&x.color[1]===80));
        assert(!draws.some(x=>x.a&&x.color[0]===75));
        lj.enableLaneMapping=false;assert.equal(lj.inspectLaneMapping().status,'disabled');
        draws.length=0;lj.onDrawGizmosSelected();
        assert(draws.every(x=>x.color[0]===250));
        assert.deepEqual(splineTrafficGate.getTelemetry(),gateSnapshot);
      }finally{globalThis.Gizmos3D=backend;}
      // Lane-aware ShortestRoute holds the reached marker if the mapping is removed.
      lj.enableLaneMapping=true;
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:1,toLane:0}];
      lx.maxFollowers=1;lj.setTrafficSignal(1,JunctionTrafficSignal.Red);
      const routed=laneFollower(.46,1);routed.laneCount=3;routed.setCurrentSpline(laneRoad,.46);
      routed.enableTrafficCapacity=true;routed.junctionOffsetBlendDistance=1;
      assert.equal(routed.planRouteTo(laneDest,.6).arrivalLane.laneId,0);
      routed.followRouteTo(laneDest,.6,true);routed.update(.25);
      assert(routed.isWaitingForTraffic);assert.equal(routed.trafficQueuePosition,1);
      const routeReaches=laneReaches;
      lj.laneMappings=[];routed.update(.25);
      assert(routed.isWaitingForTraffic);near(routed.currentProgress,.5);
      assert.equal(routed.mappedJunctionWaitDiagnostic.reason,'route-unavailable');
      assert.equal(routed.trafficQueuePosition,0);assert.equal(laneReaches,routeReaches);
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:1,toLane:1}];
      lj.setTrafficSignal(1,JunctionTrafficSignal.Green);routed.update(.25);
      assert.equal(routed.currentSpline,laneDest);assert.equal(routed.currentLaneId,1);
      assert.equal(routed.currentLaneCount,2);
      assert.equal(routed.planRouteTo(laneDest,.6).arrivalLane.laneWidth,4);
      for(let i=0;i<20&&!routed.routeArrived;i++)routed.update(.25);
      assert(routed.routeArrived);near(routed.currentProgress,.6);routed.onDisable();
      const pairFollower=laneFollower(.5,0);pairFollower.laneCount=3;pairFollower.setCurrentSpline(laneRoad,.5);
      pairFollower.junctionOffsetBlendDistance=1;pairFollower.enableTrafficCapacity=true;
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:0,toLane:1},
        {entryIndex:0,exitIndex:1,fromLane:1,toLane:1}];
      assert(pairFollower.requestLaneChange(1,1));
      assert.equal(pairFollower.planRouteTo(laneDest,.6),null);
      lj.laneMappings[1].toLane=0;
      assert.equal(pairFollower.planRouteTo(laneDest,.6).arrivalLane.secondaryLaneId,0);
      pairFollower.followRouteTo(laneDest,.6,true);pairFollower.update(.25);
      assert.equal(pairFollower.currentSpline,laneDest);assert.equal(pairFollower.currentLaneId,1);
      assert.equal(pairFollower.reservedSecondaryLaneId,0);
      pairFollower.onDisable();
      // Two settled lanes merge into the same exit. Gate admission remains
      // independent from geometric clearance, cancellation and arrival.
      lj.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:2,toLane:1},
        {entryIndex:0,exitIndex:1,fromLane:0,toLane:1}];
      lj.setTrafficSignal(1,JunctionTrafficSignal.Red);
      const lead=laneFollower(.46,2),tail=laneFollower(.40,0);
      for(const f of [lead,tail]){
        f.laneCount=3;f.setCurrentSpline(laneRoad,f===lead?.46:.40);
        f.enableTrafficCapacity=true;f.junctionOffsetBlendDistance=1;
        f.followRouteTo(laneDest,f===lead?.30:.60,true);
      }
      try{
        lead.update(.25);tail.update(.25);tail.update(.25);
        assert(lead.isWaitingForTraffic&&tail.isWaitingForTraffic);
        assert.equal(lead.trafficQueuePosition,1);assert.equal(tail.trafficQueuePosition,2);
        assert.equal(splineTrafficGate.count(lj,1),0);
        lj.setTrafficSignal(1,JunctionTrafficSignal.Green);
        // Tail ticks first; FIFO must still preserve the leading request.
        tail.update(.25);assert(tail.isWaitingForTraffic);assert.equal(tail.trafficQueuePosition,2);
        lead.update(.25);assert.equal(lead.currentSpline,laneDest);
        for(let i=0;i<8&&!lead.routeArrived;i++)lead.update(.25);
        assert(lead.routeArrived);near(lead.currentProgress,.30);
        tail.update(.25);assert(tail.isWaitingForTraffic);
        assert.equal(tail.mappedJunctionWaitDiagnostic.reason,'capacity');
        assert.equal(splineTrafficGate.count(lj,1),1);
        assert.equal(tail.trafficQueuePosition,1);
        tail.cancelRouteNavigation();assert.equal(splineTrafficGate.waiting(lj,1),0);
        assert.equal(splineTrafficGate.count(lj,1),1);
        tail.followRouteTo(laneDest,.60,true);tail.play();tail.update(.25);
        assert(tail.isWaitingForTraffic);assert.equal(tail.trafficQueuePosition,1);
        lead.onDisable();assert.equal(splineTrafficGate.count(lj,1),0);
        tail.update(.25);assert.equal(tail.currentSpline,laneDest);
        assert.equal(tail.currentLaneId,1);assert.equal(splineTrafficGate.count(lj,1),1);
        assert.equal(splineTrafficGate.waiting(lj,1),0);
      }finally{lead.onDisable();tail.onDisable();}
      for(const f of [lead,tail]){
        assert.equal(splineTrafficGate.reservation(f),null);
        assert.equal(splineHeadwayRegistry.get(f),null);
        assert.equal(splineProximityRegistry.get(f),null);
      }
      assert.equal(splineTrafficGate.count(lj,1),0);assert.equal(splineTrafficGate.waiting(lj,1),0);
      lj.enableLaneMapping=false;lj.laneMappings=[];le.laneCount=2;lx.laneWidth=3.5;lx.maxFollowers=0;
    }
    lj.onDisable();
    {
    // Selected-only lane guide: preview and live states never mutate movement.
    const {buildLaneGuide}=require(path.join(out,'Editor','SplineLaneChangerGizmos.js'));
    const guideArc=[{progress:0,distance:0},{progress:1,distance:20}];
    const guideInput={progress:.9,direction:1,closed:true,currentLane:0,targetLane:1,reservedLane:null,
        laneCount:2,laneWidth:3.5,currentOffset:-1.75,distance:4,gap:2,samples:8,blocked:false};
    const plan=buildLaneGuide(guideInput,guideArc),candidate=plan.find(l=>l.kind==='candidate');
    near(candidate.points[0].progress,.9);near(candidate.points.at(-1).progress,.1);
    near(candidate.points[0].offset,-1.75);near(candidate.points.at(-1).offset,1.75);
    const rev=buildLaneGuide({...guideInput,progress:.1,direction:-1,closed:false,blocked:true},guideArc);
    near(rev.find(l=>l.kind==='blocked').points.at(-1).progress,0);
    assert(buildLaneGuide({...guideInput,targetLane:0,reservedLane:1},guideArc).some(l=>l.kind==='reserved'));
    assert(buildLaneGuide({...guideInput,samples:999},guideArc).every(l=>l.points.length<=65));
    assert.throws(()=>buildLaneGuide({...guideInput,targetLane:32},guideArc),/Invalid/);
    const gizCar=laneFollower(.2,0),gizController=new SplineLaneChanger();
    gizController.node=new Node('lane-gizmo');gizController.follower=gizCar;
    const priorGizmos=globalThis.Gizmos3D,calls=[];let rgb;
    globalThis.Gizmos3D={beginColor:(owner,color)=>{assert.equal(owner,gizController.node);rgb=[color.r,color.g,color.b];},
        drawLine:(owner,a,b)=>calls.push({rgb,a,b}),drawSphere:(owner,p,r)=>calls.push({rgb,p,r})};
    try{
        gizController.onDrawGizmosSelected();assert.equal(calls.length,0);
        gizController.showGizmos=true;gizController.gizmoSamples=8;
        env.EDITOR_NOT_IN_PREVIEW=true;gizController.gizmoPreviewProgress=.25;
        const before=gizCar.target.worldPosition.clone(),revision=gizCar.laneChangeRevision;
        gizController.onDrawGizmosSelected();
        assert(calls.some(x=>x.rgb[0]===70&&x.a?.x===-1.75));
        assert(calls.some(x=>x.rgb[0]===85&&x.a?.x===1.75));
        assert(calls.some(x=>x.p&&Math.abs(x.p.z-2.5)<1e-6&&x.r===.25));
        assert.deepEqual(gizCar.target.worldPosition,before);assert.equal(gizCar.laneChangeRevision,revision);
        assert.equal(gizController.state,'idle');assert(!gizCar.isChangingLane);
        env.EDITOR_NOT_IN_PREVIEW=false;
        assert(gizController.request(1));gizCar.update(.25);
        assert(gizController.cancel());calls.length=0;gizController.onDrawGizmosSelected();
        assert(calls.some(x=>x.rgb[0]===202));assert(gizCar.isReturningLane);
        assert(calls.some(x=>x.p&&x.p.x===gizCar.target.worldPosition.x));
        gizCar.onDisable();gizController.onDisable();
        const count=calls.length;gizController.gizmoTargetLane=99;gizController.onDrawGizmosSelected();
        assert.equal(calls.length,count);
        globalThis.Gizmos3D=null;assert.doesNotThrow(()=>gizController.onDrawGizmosSelected());
    }finally{env.EDITOR_NOT_IN_PREVIEW=false;globalThis.Gizmos3D=priorGizmos;}
    }
    // Swept sphere over actual world path clamps before a registered obstacle.
    const collisionLeader=headFollower(.55);
    collisionLeader.enableHeadway=false;
    collisionLeader.enableProximityAvoidance=true;
    collisionLeader.proximityRadius=.5;
    collisionLeader.setCurrentSpline(road,.55);
    const collisionMover=headFollower(.2);
    collisionMover.enableHeadway=false;
    collisionMover.enableProximityAvoidance=true;
    collisionMover.proximityRadius=.5;
    collisionMover.proximitySafetyGap=0;
    collisionMover.setCurrentSpline(road,.2);
    assert.equal(splineProximityRegistry.size,2);
    collisionMover.update(3);
    near(collisionMover.currentProgress,.45,.001);
    collisionMover.update(.1);
    assert(collisionMover.isProximityBlocked);
    assert.equal(collisionMover.node.events.filter(e=>e.name==='spline-proximity-blocked').length,1);
    collisionMover.update(.1);
    assert.equal(collisionMover.node.events.filter(e=>e.name==='spline-proximity-blocked').length,1);
    collisionLeader.pause();collisionMover.update(.2);
    near(collisionMover.currentProgress,.45,.001);
    collisionLeader.onDisable();collisionMover.update(.2);
    assert(collisionMover.currentProgress>.45);
    assert(!collisionMover.isProximityBlocked);
    assert.equal(collisionMover.node.events.filter(e=>e.name==='spline-proximity-cleared').length,1);
    collisionMover.onDestroy();assert.equal(splineProximityRegistry.size,0);
    // Dynamic prediction from WORLD frame displacement. Pausing, seeking,
    // and manual spline changes must not retain stale obstacle velocity.
    const predictiveLeader=headFollower(.75,-1);
    predictiveLeader.enableHeadway=false;
    predictiveLeader.enableProximityAvoidance=true;
    predictiveLeader.proximityPredictAgents=true;
    predictiveLeader.proximityRadius=.5;
    predictiveLeader.setCurrentSpline(road,.75,-1);
    predictiveLeader.update(.4);
    near(predictiveLeader.currentProgress,.65);
    near(splineProximityRegistry.get(predictiveLeader).velocity.x,-2.5);
    const predictiveMover=headFollower(.2);
    predictiveMover.enableHeadway=false;
    predictiveMover.enableProximityAvoidance=true;
    predictiveMover.proximityPredictAgents=true;
    predictiveMover.proximityPredictionHorizon=.25;
    predictiveMover.proximitySafetyGap=0;
    predictiveMover.setCurrentSpline(road,.2);
    predictiveMover.update(1.2);
    assert(predictiveMover.currentProgress<.5&&predictiveMover.currentProgress>.48,
      'Prediction should brake earlier for an oncoming follower');
    assert(splineProximityRegistry.getTelemetry().lastPredictedCandidates>=1);
    predictiveLeader.pause();
    assert.equal(splineProximityRegistry.get(predictiveLeader).velocity,undefined,
      'Pause must immediately drop stale prediction');
    predictiveLeader.play();predictiveLeader.update(.2);
    assert(splineProximityRegistry.get(predictiveLeader).velocity);
    predictiveLeader.seek(.3);
    assert.equal(splineProximityRegistry.get(predictiveLeader).velocity,undefined,
      'Seek/teleport must reset stale velocity');
    predictiveLeader.setCurrentSpline(road,.3,-1);
    assert.equal(splineProximityRegistry.get(predictiveLeader).velocity,undefined);
    predictiveLeader.onDisable();predictiveMover.onDestroy();
    assert.equal(splineProximityRegistry.size,0);
    // Phase 3.6 advanced prediction: measured acceleration uses two
    // velocity frames and never leaks through pause, seek or spline switch.
    const advanced=headFollower(.2);
    advanced.enableHeadway=false;
    advanced.enableProximityAvoidance=true;
    advanced.proximityPredictAgents=true;
    advanced.proximityPredictAcceleration=true;
    advanced.proximityPredictRotationEnvelope=true;
    advanced.proximitySafetyGap=0;
    assert.equal(advanced.proximityPredictAcceleration,true);
    advanced.setCurrentSpline(road,.2);
    assert.equal(splineProximityRegistry.get(advanced).acceleration,undefined);
    advanced.update(.2);
    near(splineProximityRegistry.get(advanced).velocity.x,2.5);
    assert.equal(splineProximityRegistry.get(advanced).acceleration,undefined,
      'First measured frame has no acceleration history');
    advanced.duration=2;
    advanced.update(.2);
    near(splineProximityRegistry.get(advanced).velocity.x,5);
    near(splineProximityRegistry.get(advanced).acceleration.x,12.5,.001);
    near(splineProximityRegistry.get(advanced).angularSpeed,0,.001);
    assert.deepEqual(splineProximityRegistry.get(advanced).angularVelocity,{x:0,y:0,z:0});
    advanced.pause();
    assert.equal(splineProximityRegistry.get(advanced).acceleration,undefined);
    assert.equal(splineProximityRegistry.get(advanced).angularSpeed,undefined);
    assert.equal(splineProximityRegistry.get(advanced).angularVelocity,undefined);
    advanced.play();advanced.update(.1);
    assert.equal(splineProximityRegistry.get(advanced).acceleration,undefined,
      'Resume cannot reuse pre-pause acceleration');
    advanced.seek(.5);
    assert.equal(splineProximityRegistry.get(advanced).velocity,undefined);
    assert.equal(splineProximityRegistry.get(advanced).angularVelocity,undefined);
    advanced.update(.1);
    advanced.setCurrentSpline(road,.6,-1);
    assert.equal(splineProximityRegistry.get(advanced).velocity,undefined);
    assert.equal(splineProximityRegistry.get(advanced).angularVelocity,undefined);
    advanced.onDisable();
    assert.equal(splineProximityRegistry.get(advanced),null);
    // Automatic pivot publisher: isolate native collider readback using a
    // rigid world OBB witness derived from the mock Target pose.
    const rotating=headFollower(.2);rotating.enableHeadway=false;
    rotating.enableProximityAvoidance=true;rotating.proximityPredictAgents=true;
    assert.equal(rotating.proximityPredictRotatingNarrowphase,false);
    rotating.proximityPredictRotatingNarrowphase=true;
    rotating.proximityUseColliderBounds=true;rotating.proximityUseBoxObb=true;
    const directBox=new BoxCollider();directBox.node=rotating.target;rotating.proximityCollider=directBox;
    let half=1,angle=0;
    const originalApply=rotating.apply.bind(rotating);
    rotating.apply=function(...args){originalApply(...args);angle+=.1;this.target.worldRotation=new Quat(0,0,Math.sin(angle/2),Math.cos(angle/2));};
    rotating.proximityBounds=function(){
      const p=this.target.worldPosition,q=this.target.worldRotation,c=1-2*q.z*q.z,s=2*q.w*q.z;
      return {radius:3,valid:true,obb:{center:new Vec3(p.x+2*c,p.y+2*s,p.z),half:new Vec3(half,.2,.2),
        axes:[new Vec3(c,s,0),new Vec3(-s,c,0),new Vec3(0,0,1)]}};
    };
    rotating.setCurrentSpline(road,.2);rotating.update(.2);
    let state=splineProximityRegistry.get(rotating);
    assert(state.rotationPivot);near(state.rotationPivot.x,rotating.target.worldPosition.x);
    assert(state.angularVelocity.z>0);near(state.angularVelocity.x,0);
    near(splineProximityRegistry.getMaximumTelemetry().pivotOffset,2);
    rotating.pause();assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    rotating.play();rotating.update(.1);assert(splineProximityRegistry.get(rotating).rotationPivot);
    // An authored shape edit during the observed frame invalidates the
    // rigid witness rather than publishing stale exact-shape motion.
    const rigidApply=rotating.apply;
    rotating.apply=function(...args){rigidApply.apply(this,args);half=1.25;};
    rotating.update(.1);assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    rotating.apply=rigidApply;
    // Stable descendant chain and independent local motion.
    const child=new Node('child-collider'),branch=new Node('child-branch');
    for(const n of [child,branch]){n.position=new Vec3(1,0,0);n.rotation=new Quat();n.scale=new Vec3(1,1,1);}
    branch.parent=rotating.target;child.parent=branch;directBox.node=child;
    rotating.update(.1);assert(splineProximityRegistry.get(rotating).rotationPivot);
    near(splineProximityRegistry.getMaximumTelemetry().pivotOffset,2);
    child.rotation=new Quat(0,0,0,-1);rotating.update(.1);
    assert(splineProximityRegistry.get(rotating).rotationPivot,'q/-q preserves relative pose');
    rotating.apply=function(...args){rigidApply.apply(this,args);child.position.x+=.1;};
    rotating.update(.1);assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    rotating.apply=rigidApply;rotating.update(.1);assert(splineProximityRegistry.get(rotating).rotationPivot);
    rotating.apply=function(...args){rigidApply.apply(this,args);child.parent=rotating.target;};
    rotating.update(.1);assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    rotating.apply=rigidApply;child.parent=branch;rotating.update(.1);
    assert(splineProximityRegistry.get(rotating).rotationPivot);
    rotating.proximityPredictAcceleration=true;
    branch.position.x+=.2;rotating.update(.1);
    assert.equal(splineProximityRegistry.get(rotating).acceleration,undefined,'Edited hierarchy invalidates previous motion history');
    assert(splineProximityRegistry.get(rotating).rotationPivot);
    branch.parent=child;rotating.update(.1);assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    branch.parent=new Node('foreign');rotating.update(.1);assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    directBox.node=rotating.target;rotating.update(.1);assert(splineProximityRegistry.get(rotating).rotationPivot);
    rotating.seek(.4);assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    rotating.update(.1);assert(splineProximityRegistry.get(rotating).rotationPivot);
    rotating.proximityPredictRotatingNarrowphase=false;rotating.update(.1);
    assert.equal(splineProximityRegistry.get(rotating).rotationPivot,undefined);
    rotating.onDisable();assert.equal(splineProximityRegistry.get(rotating),null);

    // Real adapter with rigid offset triangle mesh and changing world
    // matrix. No proximityBounds override: source/hash/cache are exercised.
    const meshRotator=headFollower(.2);meshRotator.enableHeadway=false;
    meshRotator.enableProximityAvoidance=true;meshRotator.proximityPredictAgents=true;
    meshRotator.proximityPredictRotatingNarrowphase=true;meshRotator.proximityPredictAcceleration=true;
    meshRotator.proximityUseColliderBounds=true;meshRotator.proximityUseMeshCollider=true;
    const movingMeshCollider=new MeshCollider();movingMeshCollider.node=meshRotator.target;
    meshRotator.proximityCollider=movingMeshCollider;
    const triangleMesh=()=>({allowDataAccess:true,hash:71,struct:{primitives:[{primitiveMode:4}]},
      readAttribute:()=>new Float32Array([2,-1,-1,2,1,-1,2,0,1]),
      readAttributeFormat:()=>({name:'RGB32F'}),readIndices:()=>new Uint16Array([0,1,2])});
    movingMeshCollider.mesh=triangleMesh();
    let meshAngle=0,meshScale=1,meshEdit=()=>{};
    const originalMeshApply=meshRotator.apply.bind(meshRotator);
    meshRotator.apply=function(...args){
      originalMeshApply(...args);meshAngle+=.05;meshEdit();
      const p=this.target.worldPosition,c=Math.cos(meshAngle),s=Math.sin(meshAngle);
      this.target.worldRotation=new Quat(0,0,Math.sin(meshAngle/2),Math.cos(meshAngle/2));
      movingMeshCollider.node.worldMatrix={m00:c*meshScale,m01:s*meshScale,m02:0,m04:-s,m05:c,m06:0,
        m08:0,m09:0,m10:1,m12:p.x,m13:p.y,m14:p.z};
      const offset=movingMeshCollider.center;
      const x=(2+offset.x)*meshScale,y=offset.y;
      movingMeshCollider.worldBounds={center:new Vec3(p.x+x*c-y*s,p.y+x*s+y*c,p.z+offset.z),
        halfExtents:new Vec3(Math.abs(s),Math.abs(c),1)};
    };
    meshRotator.setCurrentSpline(road,.2);meshRotator.update(.1);
    let ms=splineProximityRegistry.get(meshRotator);
    assert(ms.mesh&&ms.rotationPivot&&ms.angularVelocity.z>0);
    near(ms.rotationPivot.x,meshRotator.target.worldPosition.x);
    near(splineProximityRegistry.getMaximumTelemetry().pivotOffset,2);
    const originalMovingGeometry=ms.mesh;
    meshRotator.update(.1);ms=splineProximityRegistry.get(meshRotator);
    assert(ms.rotationPivot);assert.notStrictEqual(ms.mesh,originalMovingGeometry);
    meshEdit=()=>{movingMeshCollider.mesh.hash++;};
    meshRotator.update(.1);assert.equal(splineProximityRegistry.get(meshRotator).rotationPivot,undefined);
    meshEdit=()=>{};meshRotator.update(.1);assert(splineProximityRegistry.get(meshRotator).rotationPivot);
    meshEdit=()=>{movingMeshCollider.mesh=triangleMesh();};
    meshRotator.update(.1);assert.equal(splineProximityRegistry.get(meshRotator).rotationPivot,undefined);
    meshEdit=()=>{};meshRotator.update(.1);assert(splineProximityRegistry.get(meshRotator).rotationPivot);
    meshEdit=()=>{meshScale=1.2;};
    meshRotator.update(.1);assert.equal(splineProximityRegistry.get(meshRotator).rotationPivot,undefined);
    meshEdit=()=>{};meshRotator.update(.1);assert(splineProximityRegistry.get(meshRotator).rotationPivot);
    meshEdit=()=>{movingMeshCollider.center.x=.2;};
    meshRotator.update(.1);assert.equal(splineProximityRegistry.get(meshRotator).rotationPivot,undefined);
    meshEdit=()=>{};meshRotator.update(.1);assert(splineProximityRegistry.get(meshRotator).rotationPivot);
    movingMeshCollider.mesh.hash++;meshRotator.update(.1);
    assert.equal(splineProximityRegistry.get(meshRotator).acceleration,undefined);
    assert(splineProximityRegistry.get(meshRotator).rotationPivot);
    movingMeshCollider.convex=true;meshRotator.update(.1);
    assert(!splineProximityRegistry.get(meshRotator).mesh);assert.equal(splineProximityRegistry.get(meshRotator).rotationPivot,undefined);
    movingMeshCollider.convex=false;movingMeshCollider.mesh.allowDataAccess=false;meshRotator.update(.1);
    assert.equal(splineProximityRegistry.get(meshRotator).rotationPivot,undefined);
    movingMeshCollider.mesh.allowDataAccess=true;meshRotator.update(.1);
    assert(splineProximityRegistry.get(meshRotator).rotationPivot);
    meshRotator.pause();assert.equal(splineProximityRegistry.get(meshRotator).rotationPivot,undefined);
    meshRotator.onDisable();assert.equal(splineProximityRegistry.get(meshRotator),null);

    // Collider.worldBounds radius is conservative and off-center aware.
    const boundsFollower=headFollower(.3);
    boundsFollower.enableHeadway=false;boundsFollower.enableProximityAvoidance=true;
    boundsFollower.proximityUseColliderBounds=true;boundsFollower.proximityRadius=.25;
    const bodyCollider=new Collider();bodyCollider.node=boundsFollower.target;
    bodyCollider.worldBounds={center:new Vec3(3.5,0,0),halfExtents:new Vec3(1,.5,.25)};
    boundsFollower.proximityCollider=bodyCollider;
    assert(boundsFollower.proximityBoundsValid);
    const expectedBodyRadius=Math.hypot(1,.5,.25)+.5;
    near(boundsFollower.proximityEffectiveRadius,expectedBodyRadius);
    boundsFollower.pause();boundsFollower.update(.001);
    near(splineProximityRegistry.get(boundsFollower).radius,expectedBodyRadius);
    assert.equal(splineProximityRegistry.get(boundsFollower).bounds.min.x,2.5,
      'Valid Cocos 3D Collider bounds register as a real AABB obstacle');
    bodyCollider.worldBounds={center:new Vec3(Infinity,0,0),
      halfExtents:new Vec3(1,.5,.25)};
    assert.equal(boundsFollower.proximityBoundsValid,false);
    near(boundsFollower.proximityEffectiveRadius,.25);
    boundsFollower.update(.001);
    near(splineProximityRegistry.get(boundsFollower).radius,.25);
    assert.equal(splineProximityRegistry.get(boundsFollower).bounds,undefined,
      'Invalid Collider automatically restores legacy spherical narrowphase');
    // BoxCollider preview defaults off and uses AABB until opted in.
     const rotatedBox=new BoxCollider();rotatedBox.node=boundsFollower.target;
     const kObb=Math.SQRT1_2;
     rotatedBox.size=new Vec3(4,.4,.4);
     rotatedBox.node.worldMatrix={m00:kObb,m01:0,m02:kObb,m04:0,m05:1,m06:0,
       m08:-kObb,m09:0,m10:kObb,m12:3,m13:0,m14:0};
     rotatedBox.worldBounds={center:new Vec3(3,0,0),
       halfExtents:new Vec3(2.2*kObb,.2,2.2*kObb)};
     boundsFollower.proximityCollider=rotatedBox;
     assert.equal(boundsFollower.proximityUseBoxObb,false);
     boundsFollower.update(.001);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     boundsFollower.proximityUseBoxObb=true;boundsFollower.update(.001);
     assert(splineProximityRegistry.get(boundsFollower).obb);
     assert(boundsFollower.proximityEffectiveRadius>=2);
     rotatedBox.node.worldMatrix.m04=.4;
     boundsFollower.update(.001);
     assert(!splineProximityRegistry.get(boundsFollower).obb);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     rotatedBox.node.worldMatrix.m04=0;
     boundsFollower.update(.001);
     assert(splineProximityRegistry.get(boundsFollower).obb);
     boundsFollower.proximityUseBoxObb=false;boundsFollower.update(.001);
     assert(!splineProximityRegistry.get(boundsFollower).obb);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     // CapsuleCollider opt-in and safe AABB fallback.
     const cap=new CapsuleCollider();cap.node=boundsFollower.target;
     cap.cylinderHeight=2;cap.radius=.5;cap.direction=0;
     cap.node.worldMatrix={m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,
       m08:0,m09:0,m10:1,m12:3,m13:0,m14:0};
     cap.worldBounds={center:new Vec3(3,0,0),halfExtents:new Vec3(1.5,.5,.5)};
     boundsFollower.proximityCollider=cap;
     assert.equal(boundsFollower.proximityUseCapsule,false);
     boundsFollower.update(.001);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     boundsFollower.proximityUseCapsule=true;boundsFollower.update(.001);
     assert(splineProximityRegistry.get(boundsFollower).capsule);
     near(splineProximityRegistry.get(boundsFollower).capsule.a.x,2);
     near(splineProximityRegistry.get(boundsFollower).capsule.b.x,4);
     cap.node.worldMatrix.m10=2;boundsFollower.update(.001);
     assert(!splineProximityRegistry.get(boundsFollower).capsule);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     cap.node.worldMatrix.m10=1;boundsFollower.update(.001);
     assert(splineProximityRegistry.get(boundsFollower).capsule);
     boundsFollower.proximityUseCapsule=false;boundsFollower.update(.001);
     assert(!splineProximityRegistry.get(boundsFollower).capsule);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     // Native MeshCollider: double-sided triangle BVH, cached until transform or hash changes.
     const meshCollider=new MeshCollider();meshCollider.node=boundsFollower.target;
     meshCollider.node.worldMatrix={m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,
       m08:0,m09:0,m10:1,m12:3,m13:0,m14:0};
     meshCollider.worldBounds={center:new Vec3(4,0,0),halfExtents:new Vec3(0,1,1)};
     let meshReads=0;
     meshCollider.mesh={allowDataAccess:true,hash:4,
       struct:{primitives:[{primitiveMode:4}]},
       readAttribute:()=>{meshReads++;return new Float32Array([1,-1,-1,1,1,-1,1,0,1]);},
       readAttributeFormat:()=>({name:'RGB32F'}),readIndices:()=>new Uint16Array([0,1,2])};
     boundsFollower.proximityCollider=meshCollider;
     assert.equal(boundsFollower.proximityUseMeshCollider,false);
     boundsFollower.update(.001);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     boundsFollower.proximityUseMeshCollider=true;
     boundsFollower.update(.001);
     const firstMesh=splineProximityRegistry.get(boundsFollower).mesh;
     assert(firstMesh&&firstMesh.triangleCount===1);
     assert.equal(meshReads,1);
     boundsFollower.update(.001);
     assert.strictEqual(splineProximityRegistry.get(boundsFollower).mesh,firstMesh);
     assert.equal(meshReads,1,'Stationary mesh must reuse cached BVH');
     meshCollider.node.worldMatrix.m12=4;
     meshCollider.worldBounds={center:new Vec3(5,0,0),halfExtents:new Vec3(0,1,1)};
     boundsFollower.update(.001);
     assert.notStrictEqual(splineProximityRegistry.get(boundsFollower).mesh,firstMesh);
     assert.equal(meshReads,2,'Transform change must rebuild world BVH');
     meshCollider.mesh.hash=5;
     boundsFollower.update(.001);
     assert.equal(meshReads,3,'Mesh data revision hash invalidates cache');
     meshCollider.convex=true;boundsFollower.update(.001);
     assert(!splineProximityRegistry.get(boundsFollower).mesh);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     meshCollider.convex=false;meshCollider.mesh.allowDataAccess=false;
     boundsFollower.update(.001);
     assert(!splineProximityRegistry.get(boundsFollower).mesh);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     meshCollider.mesh.allowDataAccess=true;
     meshCollider.worldBounds={center:new Vec3(50,0,0),halfExtents:new Vec3(0,1,1)};
     boundsFollower.update(.001);
     assert(!splineProximityRegistry.get(boundsFollower).mesh);
     assert(splineProximityRegistry.get(boundsFollower).bounds);
     boundsFollower.proximityUseMeshCollider=false;
     boundsFollower.proximityUseColliderBounds=false;boundsFollower.onDisable();
     assert.equal(splineProximityRegistry.get(boundsFollower),null);
     assert.equal(splineProximityRegistry.get(boundsFollower),null);
    // Cross-spline follower at the same 3D intersection is a real blocker;
    // elevated bridge (Y=3) is not, even with identical XZ projection.
    const junctionBlocker=headFollower(.5);
    junctionBlocker.enableHeadway=false;junctionBlocker.enableProximityAvoidance=true;
    junctionBlocker.setCurrentSpline(road,.5);
    const crossingRoad={...road,node:new Node('crossing-road'),
      evaluateWorldPosition:p=>new Vec3(5,0,(p-.5)*10)};
    crossingRoad.node.worldMatrix=road.node.worldMatrix;
    const crossing=headFollower(.1);
    crossing.enableHeadway=false;crossing.enableProximityAvoidance=true;
    crossing.spline=crossingRoad;crossing.setCurrentSpline(crossingRoad,.1);
    crossing.update(3);
    assert(crossing.currentProgress<.5,
      'Proximity sweep prevents crossing a blocked intersection in one large dt');
    crossing.onDisable();
    const bridgeRoad={...crossingRoad,node:new Node('bridge-proximity'),
      evaluateWorldPosition:p=>new Vec3(5,3,(p-.5)*10)};
    bridgeRoad.node.worldMatrix=road.node.worldMatrix;
    const bridge=headFollower(.1);
    bridge.enableHeadway=false;bridge.enableProximityAvoidance=true;
    bridge.spline=bridgeRoad;bridge.setCurrentSpline(bridgeRoad,.1);
    bridge.update(3);
    assert(bridge.currentProgress>.5,'Elevated path clears 3D obstacle');
    bridge.onDisable();junctionBlocker.onDisable();
    assert.equal(splineProximityRegistry.size,0);
    // Headway is runtime-only: Scene Editor preview cannot register.
    env.EDITOR_NOT_IN_PREVIEW=true;
    const preview=headFollower(.4);
    assert.equal(splineHeadwayRegistry.size,0);
    preview.onDisable();
    env.EDITOR_NOT_IN_PREVIEW=false;
    junction.onReach=originalReach;
    const calls=triggerCalls.length;
    trigger.workOnce=true;trigger.resetTrigger();trigger.fire(follower,1);trigger.fire(follower,1);
    assert.equal(triggerCalls.length,calls+1,'workOnce prevents duplicate event');
    trigger.resetTrigger();trigger.direction=TriggerDirection.Backward;
    assert.equal(trigger.fire(follower,1),false,'direction filter');
    assert.equal(trigger.fire(follower,-1),true,'backward crossing');
    trigger.onDisable();junction.onDisable();
    {
        // Event tracks use the authoritative traversal interval, not polling.
        const {SplineEventTrack,SplineEventMarker,EventTrackRepeat}=require(path.join(out,'Components','SplineEventTrack.js'));
        const {SplinePositionMode}=require(path.join(out,'Core','SplinePosition.js'));
        const trackRoad={...source,node:new Node('event-track-road')};
        const eventTrack=new SplineEventTrack();eventTrack.node=new Node('event-track');eventTrack.spline=trackRoad;
        const mark=(id,progress,repeat=0,direction=0)=>{
            const m=new SplineEventMarker();Object.assign(m,{id,progress,repeat,direction});return m;
        };
        const local=mark('distance',.9);local.positionMode=SplinePositionMode.Distance;local.distance=3;
        const geometric=mark('geometry',.6);geometric.positionMode=SplinePositionMode.SplineT;
        const each=mark('every',.2),per=mark('per',.4,EventTrackRepeat.OncePerFollower);
        const global=mark('global',.5,EventTrackRepeat.OnceGlobally);
        const reverse=mark('reverse',.7,0,TriggerDirection.Backward);
        eventTrack.markers=[global,reverse,geometric,local,per,each];
        assert(eventTrack.configurationValid);eventTrack.onEnable();
        const delivered=[],handler=e=>delivered.push(e);
        eventTrack.addOnCrossEvent(handler);eventTrack.addOnCrossEvent(handler);
        const mcar=makeFollower(JunctionMode.Off);mcar.setCurrentSpline(trackRoad,0);
        mcar.update(3.2);
        assert.deepEqual(delivered.map(e=>e.id),['every','distance','per','global','geometry']);
        assert.equal(delivered[1].distance,3);assert.equal(delivered[1].reason,'traversal');
        assert.equal(delivered[1].follower,mcar);assert.equal(delivered[1].spline,trackRoad);
        assert.equal(mcar.node.events.filter(e=>e.name==='spline-track-event').length,5);
        delivered.length=0;mcar.seek(.1,false);assert.equal(delivered.length,0);
        mcar.seek(.8,true);assert.deepEqual(delivered.map(e=>e.id),['every','distance','geometry']);
        assert(delivered.every(e=>e.reason==='seek'));
        delivered.length=0;mcar.seek(.1,true);
        assert.deepEqual(delivered.map(e=>e.id),['reverse','geometry','distance','every']);
        assert(delivered.every(e=>e.direction===-1));
        const otherCar=makeFollower(JunctionMode.Off);otherCar.setCurrentSpline(trackRoad,0);
        delivered.length=0;otherCar.seek(.8,true);
        assert.deepEqual(delivered.map(e=>e.id),['every','distance','per','geometry']);
        eventTrack.resetEvents();delivered.length=0;otherCar.seek(0,false);otherCar.seek(.8,true);
        assert(delivered.some(e=>e.id==='global'));
        eventTrack.markers.push(mark('every',.1));assert(!eventTrack.configurationValid);
        delivered.length=0;otherCar.seek(0,true);assert.equal(delivered.length,0);eventTrack.markers.pop();
        local.distance=100;assert(!eventTrack.configurationValid);local.distance=3;
        // Loop crosses ordinary interior markers again; the start-exclusive
        // endpoint convention remains shared with SplineTrigger.
        eventTrack.markers=[each];mcar.loopMode=LoopMode.Loop;mcar.seek(0);
        mcar.play();delivered.length=0;mcar.update(8.9);
        assert.equal(delivered.filter(e=>e.id==='every').length,3);
        eventTrack.onDisable();delivered.length=0;mcar.seek(0);mcar.seek(.8,true);
        assert.equal(delivered.length,0);
        env.EDITOR_NOT_IN_PREVIEW=true;eventTrack.onEnable();assert(!SplineEventTrack.active.has(eventTrack));
        env.EDITOR_NOT_IN_PREVIEW=false;eventTrack.onEnable();
        // Opt-in entry events: start is deferred until the first playing update.
        const begin=mark('begin',0),finish=mark('finish',1),disabled=mark('disabled',0);
        begin.fireOnStart=true;begin.fireOnLoopEntry=true;finish.fireOnLoopEntry=true;
        disabled.fireOnStart=true;disabled.enabled=false;
        eventTrack.markers=[begin,finish,disabled];
        mcar.spline=trackRoad;mcar.loopMode=LoopMode.Loop;mcar.duration=4;
        delivered.length=0;mcar.restart();mcar.pause();mcar.update(.1);assert.equal(delivered.length,0);
        mcar.play();mcar.update(.1);mcar.update(.1);
        assert.deepEqual(delivered.map(e=>[e.id,e.reason]),[['begin','start']]);
        delivered.length=0;mcar.update(4);
        assert.deepEqual(delivered.map(e=>[e.id,e.reason]),[['finish','traversal'],['begin','loop-entry']]);
        delivered.length=0;mcar.seek(.1);mcar.reverseTravel();mcar.update(.8);
        assert.deepEqual(delivered.map(e=>[e.id,e.reason]),[['begin','traversal'],['finish','loop-entry']]);
        delivered.length=0;mcar.loopMode=LoopMode.PingPong;mcar.seek(.1);mcar.update(.8);
        assert.deepEqual(delivered.map(e=>[e.id,e.reason]),[['begin','traversal']]);
        delivered.length=0;mcar.restart();mcar.seek(.2);mcar.update(.1);assert.equal(delivered.length,0);
        // A blocked junction cannot emit entry events until admitted.
        const jTrack=new SplineEventTrack();jTrack.node=new Node('junction-event-track');jTrack.spline=b;
        const jm=mark('entry',.1);jm.fireOnJunctionEntry=true;
        jTrack.markers=[jm];jTrack.onEnable();
        const jEvents=[];jTrack.addOnCrossEvent(e=>jEvents.push(e));
        junction.connections=[entry,exit];junction.onEnable();exit.maxFollowers=1;
        junction.setTrafficSignal(1,JunctionTrafficSignal.Red);
        const eventCar=makeFollower(JunctionMode.FirstOther);eventCar.enableTrafficCapacity=true;
        eventCar.update(2.5);assert(eventCar.isWaitingForTraffic);assert.equal(jEvents.length,0);
        junction.setTrafficSignal(1,JunctionTrafficSignal.Green);eventCar.update(.25);
        assert.equal(jEvents.length,1);assert.equal(jEvents[0].reason,'junction-entry');assert.equal(jEvents[0].direction,1);
        eventCar.update(.25);assert.equal(jEvents.length,1);
        eventCar.onDisable();junction.onDisable();exit.maxFollowers=0;jTrack.onDestroy();
        // Selected-only gizmos resolve World coordinates without emitting events.
        const drawCalls=[],savedGizmos=globalThis.Gizmos3D;let drawColor;
        globalThis.Gizmos3D={beginColor:(owner,color)=>{assert.equal(owner,eventTrack.node);drawColor=color;},
            drawLine:(owner,a,b)=>drawCalls.push({color:drawColor,a,b}),
            drawSphere:(owner,p)=>drawCalls.push({color:drawColor,p})};
        try{
            env.EDITOR_NOT_IN_PREVIEW=true;delivered.length=0;
            eventTrack.onDrawGizmosSelected();assert.equal(drawCalls.length,0);
            eventTrack.showGizmos=true;eventTrack.onDrawGizmosSelected();
            assert(drawCalls.some(x=>x.p&&x.p.x===0&&x.color.r===70));
            assert(drawCalls.some(x=>x.p&&x.p.x===10));
            assert(drawCalls.some(x=>x.color.g===224));assert.equal(delivered.length,0);
            eventTrack.markers.push(mark('begin',.5));drawCalls.length=0;
            eventTrack.onDrawGizmosSelected();assert.equal(drawCalls.length,0);
        }finally{env.EDITOR_NOT_IN_PREVIEW=false;globalThis.Gizmos3D=savedGizmos;}
        eventTrack.markers=[per,global];eventTrack.resetEvents();delivered.length=0;
        const pooledCar=makeFollower(JunctionMode.Off);pooledCar.spline=trackRoad;
        pooledCar.onSplinePoolAcquire();pooledCar.setCurrentSpline(trackRoad,0);
        const externalTrigger=new SplineTrigger();externalTrigger.node=new Node('pooled-trigger');externalTrigger.spline=trackRoad;
        externalTrigger.oncePerFollower=true;
        assert(externalTrigger.fire(pooledCar,1));assert(!externalTrigger.fire(pooledCar,1));
        pooledCar.seek(.8,true);assert.deepEqual(delivered.map(e=>e.id),['per','global']);
        const leases=require(path.join(out,'Core','SplineFollowerControlRegistry.js')),oldOwner={},newOwner={};
        assert(leases.claimFollowerController(pooledCar,oldOwner));leases.setFollowerControllerRate(pooledCar,oldOwner,2);
        leases.laneControllerOwners.set(pooledCar,oldOwner);
        pooledCar.followRouteTo(b,.3,true);
        pooledCar.enableHeadway=true;pooledCar.enableProximityAvoidance=true;pooledCar.setCurrentSpline(trackRoad,.3);
        pooledCar.onSplinePoolRelease();
        assert.equal(leases.followerControllerOwner(pooledCar),undefined);
        assert.equal(leases.followerControllerRate(pooledCar),1);assert(!leases.laneControllerOwners.has(pooledCar));
        assert.equal(splineHeadwayRegistry.get(pooledCar),null);assert.equal(splineProximityRegistry.get(pooledCar),null);
        assert.equal(pooledCar.junctionMode,JunctionMode.Off);assert.equal(pooledCar.routeDestination,null);
        assert(!pooledCar.isPlaying);assert(!pooledCar.isChangingLane);
        pooledCar.onSplinePoolAcquire();pooledCar.onEnable();pooledCar.setCurrentSpline(trackRoad,0);
        assert(leases.claimFollowerController(pooledCar,newOwner));
        leases.releaseFollowerController(pooledCar,oldOwner);assert.equal(leases.followerControllerOwner(pooledCar),newOwner);
        assert(externalTrigger.fire(pooledCar,1));
        delivered.length=0;pooledCar.seek(.8,true);
        assert.deepEqual(delivered.map(e=>e.id),['per'],'external global event remains consumed, per-follower epoch resets');
        // Pooled track/trigger themselves begin with fresh local history.
        eventTrack.onSplinePoolRelease();externalTrigger.onSplinePoolRelease();
        assert(externalTrigger.fire(pooledCar,1));
        pooledCar.onSplinePoolRelease();pooledCar.onDisable();externalTrigger.onDestroy();
        eventTrack.onDestroy();mcar.onDisable();otherCar.onDisable();
        // Deterministic hot-path complexity regression: 256 geometric
        // markers, 1,024 repeated crossing queries (many followers sharing a track).
        const cachedTrack=new SplineEventTrack();cachedTrack.node=new Node('cached-track');
        let resolves=0,revision=0,curvePower=1,totalLength=10,lengthReads=0;
        const cachedRoad={...source,node:new Node('cached-road'),getRevision:()=>String(revision),
            distanceAtT:t=>{resolves++;return totalLength*Math.pow(t,curvePower);}};
        Object.defineProperty(cachedRoad,'length',{get(){lengthReads++;return totalLength;}});
        cachedTrack.spline=cachedRoad;cachedTrack.markers=Array.from({length:256},(_,i)=>{
            const m=mark('cache-'+i,i/255);m.positionMode=SplinePositionMode.SplineT;return m;
        });
        cachedTrack.onEnable();
        const {crosses}=require(path.join(out,'Core','SplineTraversal.js'));
        for(let i=0;i<1024;i++){
            const from=(i%100)/100,to=Math.min(1,from+.03),dir=i%2===0?1:-1;
            const a=dir===1?from:to,b=dir===1?to:from;
            const expected=cachedTrack.markers.filter(m=>crosses(a,b,m.progress,dir)).map(m=>m.id);
            assert.deepEqual(cachedTrack.collect(cachedRoad,a,b,dir).map(h=>h.id),expected);
        }
        assert.equal(resolves,256,'Only one coordinate resolution per marker in stable geometry');
        assert.equal(lengthReads,1024,'One spline length read per query');
        const snapshot=cachedTrack.resolvedMarkers();snapshot[0].progress=.99;
        assert.equal(cachedTrack.resolvedMarkers()[0].progress,0);
        cachedTrack.markers[1].enabled=false;
        assert(!cachedTrack.collect(cachedRoad,0,.1,1).some(h=>h.id==='cache-1'));
        assert.equal(resolves,256,'Enable changes do not re-resolve geometry');
        cachedTrack.markers[1].fireOnStart=true;cachedTrack.markers[1].enabled=true;
        assert.equal(cachedTrack.collectEntry(cachedRoad,1/255,1,'start').length,1);
        cachedTrack.markers[1].progress=.5;
        assert(cachedTrack.collect(cachedRoad,.49,.51,1).some(h=>h.id==='cache-1'));
        assert.equal(resolves,512);
        curvePower=2;revision++;assert.equal(cachedTrack.resolvedMarkers()[1].progress,.25);
        assert.equal(resolves,768);
        cachedTrack.markers[1].id=cachedTrack.markers[0].id;
        assert(!cachedTrack.configurationValid);assert.deepEqual(cachedTrack.collect(cachedRoad,0,1,1),[]);
        cachedTrack.markers[1].id='fixed';cachedTrack.markers[1].positionMode=SplinePositionMode.Distance;
        cachedTrack.markers[1].distance=4;assert.equal(cachedTrack.resolvedMarkers()[1].progress,.4);
        totalLength=20;assert.equal(cachedTrack.resolvedMarkers()[1].progress,.2);
        const beforeReverse=cachedTrack.resolvedMarkers().map(h=>h.id);
        cachedTrack.markers.reverse();
        assert.deepEqual(cachedTrack.resolvedMarkers().map(h=>h.id),beforeReverse.reverse());
        cachedTrack.onDestroy();
        console.log('EVENT TRACK COMPLEXITY PASS: 256 coordinate conversions vs 262144 uncached across 1024 stable queries.');
    }
    {
        // Real compiled components + actual pool lifecycle dispatcher.
        // This fixture models root activation under an active parent, not
        // native Cocos component scheduling, physics or destruction timing.
        const {SplinePrefabPool}=require(path.join(out,'Core','SplinePrefabPool.js'));
        const {splinePoolEpoch}=require(path.join(out,'Core','SplinePoolLifecycle.js'));
        const {SplineEventTrack,SplineEventMarker,EventTrackRepeat}=require(path.join(out,'Components','SplineEventTrack.js'));
        class PoolNode extends Node{
            constructor(name){super(name);this.children=[];this.components=[];this._active=true;
                this.position=new Vec3();this.rotation=new Quat();this.scale=new Vec3(1,1,1);}
            get active(){return this._active;}
            get activeInHierarchy(){return this._active&&this.parent!==null;}
            set active(value){
                const was=this.activeInHierarchy;this._active=value;
                const now=this.activeInHierarchy;
                if(was!==now)for(const c of this.components)c[now?'onEnable':'onDisable']?.();
            }
            setParent(parent){
                const was=this.activeInHierarchy;this.removeFromParent();this.parent=parent;
                parent.children.push(this);
                if(!was&&this.activeInHierarchy)for(const c of this.components)c.onEnable?.();
            }
            removeFromParent(){
                if(this.parent){const a=this.parent.children,i=a.indexOf(this);if(i>=0)a.splice(i,1);this.parent=null;}
            }
            setPosition(p){this.position=p.clone();}
            setRotation(q){this.rotation=q.clone();}
            setScale(s){this.scale=s.clone();}
            getComponents(type){return this.components.filter(c=>c instanceof type);}
            destroy(){this.active=false;this.removeFromParent();for(const c of this.components)c.onDestroy?.();this.isValid=false;}
        }
        // Keep the fixture independent from earlier test registrations.
        splineHeadwayRegistry.clear();splineProximityRegistry.clear();
        SplineJunction.active.clear();SplineTrigger.active.clear();SplineEventTrack.active.clear();
        const runStress=count=>{
            const tracks=count/100,root=new PoolNode('stress-root'),pool=new SplinePrefabPool();
            pool.setCapacity(count);const roads=[],eventTracks=[],counts=new Map();
            let serial=0,globalEvents=0,perEvents=0,changes=0;
            const prefab={create(){
                const node=new PoolNode('stress-prefab-'+serial++),f=new SplineAnimate(),lc=new SplineLaneChanger();
                f.node=node;lc.node=node;lc.follower=f;lc.changeDuration=1;lc.maxRetries=0;
                node.components=[f,lc];node.follower=f;node.changer=lc;return node;
            }};
            const marker=(id,progress,repeat)=>{
                const m=new SplineEventMarker();Object.assign(m,{id,progress,repeat});return m;
            };
            for(let k=0;k<tracks;k++){
                const node=new Node('stress-road-'+k);node.worldMatrix={m00:1,m05:1,m10:1,m12:k*100,m13:0,m14:0};
                const road={...source,node,length:1000,count:2,segmentCount:1,samplesPerCurve:32,closed:false,
                    evaluateWorldPosition:p=>new Vec3(k*100,0,p*1000),
                    distanceAtT:t=>t*1000,tAtProgress:p=>p,tAtDistance:d=>d/1000,
                    getRevision:()=> 'stress-road'};
                roads.push(road);
                const track=new SplineEventTrack();track.node=new Node('stress-event-'+k);track.spline=road;
                track.markers=Array.from({length:100},(_,i)=>marker('per-'+i,.02+i*.008+.0005,EventTrackRepeat.OncePerFollower));
                track.markers.push(marker('global',.0205,EventTrackRepeat.OnceGlobally));
                track.addOnCrossEvent(e=>{
                    if(e.id==='global'){globalEvents++;return;}
                    assert.equal(e.reason,'traversal');assert.equal(e.direction,1);
                    assert.equal(e.spline,road);
                    const key=e.follower.node.uuid+':'+splinePoolEpoch(e.follower);
                    counts.set(key,(counts.get(key)||0)+1);perEvents++;
                });
                track.onEnable();eventTracks.push(track);
            }
            const spawn=()=>Array.from({length:count},(_,i)=>pool.acquire(prefab,root,node=>{
                const f=node.follower,road=roads[Math.floor(i/100)];
                f.spline=road;f.target=node;f.alignToSpline=false;f.method=AnimateMethod.Speed;
                f.speed=4;f.loopMode=LoopMode.Once;f.startProgress=.02+(i%100)*.008;
                f.playOnStart=true;f.junctionMode=JunctionMode.Off;
                f.enableHeadway=true;f.headwayWorldGap=2;f.headwayBrakeDistance=0;
                f.enableLanePlacement=true;f.enableLaneChange=true;f.headwayLaneId=0;f.laneCount=2;f.laneWidth=3.5;
                f.constantSpeedWithOffset=true;f.enableProximityAvoidance=true;
                f.proximityRadius=.25;f.proximitySafetyGap=0;f.proximitySweepSamples=4;
                f.proximityPredictAgents=true;f.proximityPredictionHorizon=.1;
            }));
            try{
                let firstNodes;
                for(let generation=0;generation<2;generation++){
                    const nodes=spawn();
                    assert.equal(splineHeadwayRegistry.size,count);assert.equal(splineProximityRegistry.size,count);
                    if(generation===0)firstNodes=nodes.slice();
                    else assert(nodes.every((n,i)=>n===firstNodes[i]),'FIFO pool reuses the same cohort');
                    assert.equal(pool.stats.created,count);
                    const changing=nodes.filter((_,i)=>i%10===0);
                    for(const n of changing){
                        assert(n.changer.request(1));assert.equal(n.changer.state,'changing');
                        assert.equal(splineHeadwayRegistry.get(n.follower).secondaryLaneId,1);
                    }
                    for(let frame=0;frame<4;frame++){
                        for(const n of nodes){n.follower.update(.25);n.changer.lateUpdate(.25);}
                        for(let i=0;i<nodes.length;i++){
                            const f=nodes[i].follower,p=f.currentProgress,head=splineHeadwayRegistry.get(f),prox=splineProximityRegistry.get(f);
                            assert(head&&prox);near(head.progress,p);assert.equal(head.track,roads[Math.floor(i/100)]);
                            near(p,.02+(i%100)*.008+(frame+1)*.001);
                            near(prox.position.x,nodes[i].worldPosition.x);near(prox.position.z,nodes[i].worldPosition.z);
                            assert(!f.isHeadwayBlocked&&!f.isProximityBlocked);
                            if(i%10===0&&frame<3)assert.equal(head.secondaryLaneId,1);
                        }
                    }
                    for(const n of changing){
                        assert.equal(n.changer.state,'completed');assert.equal(n.follower.currentLaneId,1);
                        assert.equal(splineHeadwayRegistry.get(n.follower).secondaryLaneId,undefined);changes++;
                    }
                    assert.equal(perEvents,count*(generation+1));assert.equal(globalEvents,tracks);
                    assert.equal(counts.size,count*(generation+1));assert([...counts.values()].every(v=>v===1));
                    // Pause keeps occupancy, then actual pool release must clear it.
                    nodes[0].follower.pause();assert(splineHeadwayRegistry.get(nodes[0].follower));
                    for(const n of nodes)assert(pool.release(n));
                    assert.equal(pool.stats.active,0);assert.equal(pool.stats.idle,count);
                    assert.equal(splineHeadwayRegistry.size,0);assert.equal(splineProximityRegistry.size,0);
                    assert.equal(splineHeadwayRegistry.getTelemetry().tracks,0);
                    assert.equal(splineProximityRegistry.getMaximumTelemetry().radiusIndex.entries,0);
                    assert.equal(splineProximityRegistry.getMaximumTelemetry().speedIndex.entries,0);
                    assert.equal(root.children.length,0);
                    assert.equal(splinePoolEpoch(nodes[0].follower),generation+1);
                }
                const head=splineHeadwayRegistry.getTelemetry(),prox=splineProximityRegistry.getTelemetry();
                assert(head.indexedQueries>0&&prox.queries>0);assert.equal(pool.stats.reused,count);
                assert.equal(pool.lastLifecycleError,'');
                console.log('INTEGRATED RUNTIME STRESS PASS: '+JSON.stringify({followers:count,generations:2,
                    created:pool.stats.created,reused:pool.stats.reused,perEvents,globalEvents,laneChanges:changes,
                    headwayQueries:head.queries,headwayCandidates:head.totalCandidates,
                    proximityQueries:prox.queries,proximityCandidates:prox.totalCandidates}));
            }finally{
                pool.dispose();for(const track of eventTracks)track.onDestroy();
                splineHeadwayRegistry.clear();splineProximityRegistry.clear();
            }
        };
        runStress(100);runStress(1000);
    }
        console.log('ANIMATE + TRIGGER/JUNCTION RUNTIME PASS: editor scrub/restore, scene-only update, once/pause/restart, speed/pingpong, self-source guard.');
  }finally{Module._load=original;}
}finally{fs.rmSync(out,{recursive:true,force:true});}
