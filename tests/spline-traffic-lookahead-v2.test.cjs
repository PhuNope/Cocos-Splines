'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-traffic-lookahead-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {compileTrafficWorldArc:compile,trafficArcSpan:span,forecastTrafficStop:forecast,forecastTrafficProximity:proximity}=require(path.join(out,'Core/SplineTrafficLookahead.js'));
 const {SplineHeadwayRegistry}=require(path.join(out,'Core/SplineHeadway.js'));
 const {SplineTrafficGate}=require(path.join(out,'Core/SplineTrafficGate.js'));
 const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
 const {planTrafficMotion}=require(path.join(out,'Core/SplineTrafficMotion.js'));
 const near=(a,b)=>assert(Math.abs(a-b)<1e-8,JSON.stringify({a,b}));
 const rows=[{progress:0,distance:0},{progress:.25,distance:2},{progress:.5,distance:8},{progress:.75,distance:8},{progress:1,distance:12}];
 const arc=compile(rows);rows[1].distance=99;assert.equal(arc.samples[1].distance,2);
 assert(Object.isFrozen(arc)&&Object.isFrozen(arc.samples)&&Object.isFrozen(arc.samples[1]));
 let s=span(arc,.25,1);near(s.availableDistance,10);near(s.distanceTo(.5),6);near(s.progressAtTravel(6),.5);
 near(s.progressAtTravel(10),1);near(s.progressAtTravel(0),.25);
 s=span(arc,1,-1,.25);near(s.progressAtTravel(4),.75);near(s.progressAtTravel(10),.25);
 assert.throws(()=>s.progressAtTravel(11),/outside/);assert.throws(()=>s.distanceTo(0),/outside/);
 s=span(arc,.6,1,.7);near(s.availableDistance,0);near(s.progressAtTravel(0),.6);
 for(const dir of [1,-1])for(let i=0;i<=100;i++){
   const s=span(arc,dir===1?.1:.9,dir),d=s.availableDistance*i/100;
   near(s.distanceTo(s.progressAtTravel(d)),d);
 }
 for(const bad of [[],[{progress:0,distance:1},{progress:1,distance:2}],[{progress:0,distance:0},{progress:1,distance:0}],
   [{progress:0,distance:0},{progress:.5,distance:2},{progress:1,distance:1}]])assert.throws(()=>compile(bad),/Invalid/);
 const owner={},track={},leader={},otherLane={},junction={},held={},queued={};
 const h=new SplineHeadwayRegistry(),g=new SplineTrafficGate();
 const base={owner,track,arc,progress:.25,direction:1,closed:false,stopAtBoundary:true,minGap:1,laneIds:[0],gates:[],headway:h,gate:g};
 let r=forecast(base);assert.equal(r.reason,'boundary');near(r.stopDistance,10);
 h.set(leader,track,.5,1,0);h.set(otherLane,track,.3,1,1);
 const before=h.getTelemetry();r=forecast(base);near(r.stopDistance,5);assert.equal(r.leader,leader);
 assert.deepEqual(h.getTelemetry(),before);
 r=forecast({...base,laneIds:[0,1]});near(r.stopDistance,.2);assert.equal(r.leader,otherLane);
 const row={junction,exitIndex:0,progress:.4,capacity:1,green:true};
 g.move(held,junction,0,1);g.enqueue(queued,junction,0);
 const gateBefore=g.getTelemetry();
 r=forecast({...base,gates:[row]});near(r.stopDistance,3.6);assert.equal(r.reason,'junction');
 assert(Object.isFrozen(r.blockedGate));assert.equal(g.queuePosition(owner,junction,0),-1);
 assert.deepEqual(g.getTelemetry(),gateBefore);assert.equal(g.reservation(held).exitIndex,0);
 g.release(held);r=forecast({...base,gates:[row]});assert.equal(r.reason,'junction'); // FIFO
 r=forecast({...base,gates:[{...row,priority:1}]});assert.equal(r.reason,'headway');
 assert.equal(g.queuePosition(queued,junction,0),0);
 r=forecast({...base,gates:[{...row,capacity:0,green:false}]});assert.equal(r.reason,'junction');
 r=forecast({...base,gates:[{...row,progress:.1,green:false}]});assert.equal(r.reason,'headway');
 r=forecast({...base,laneIds:[],boundary:.4,gates:[{...row,green:false}]});assert.equal(r.reason,'junction');
 r=forecast({...base,laneIds:[],gates:[],stopAtBoundary:false});assert.equal(r.stopDistance,null);
 // Across the closed seam the leader is visible, but the span still
 // cannot wrap until actual traversal admits the boundary.
 h.clear();h.set(leader,track,.25,1,0);
 r=forecast({...base,progress:.9,closed:true,stopAtBoundary:false});assert(r.stopDistance>r.span.availableDistance);
 near(r.span.progressAtTravel(r.span.availableDistance),1);
 r=forecast({...base,progress:.75,direction:-1,closed:false});near(r.stopDistance,5);
 const motion=planTrafficMotion({speed:3,targetSpeed:10,acceleration:2,deceleration:4,seconds:5,stopDistance:r.stopDistance});
 assert(motion.distance<=r.stopDistance);near(motion.endSpeed,0);
 assert.throws(()=>forecast({...base,gates:[{...row,capacity:-1}]}),/Invalid/);
 assert.throws(()=>forecast({...base,laneIds:[0,0]}),/Invalid/);
 // Static proximity: sample equal WORLD distance, not equal progress.
 const registry=new SplineProximityRegistry(),obstacle={};
 const evalPosition=p=>({x:p<=.25?p*8:p<=.5?2+(p-.25)*24:p<=.75?8:8+(p-.75)*16,y:0,z:0});
 const input={owner,registry,span:span(arc,0,1),evaluateWorldPosition:evalPosition,
   requestedDistance:12,radius:.5,safetyGap:.25,samples:8,maxSampleDistance:.25,maxWindows:8};
 registry.set(obstacle,{x:7,y:0,z:0},.5);
 let q=proximity(input);
 assert.equal(q.reason,'obstacle');assert.equal(q.obstacle,obstacle);
 assert(q.availableDistance>5.74&&q.availableDistance<5.75);
 near(q.coveredDistance,6);assert.equal(q.windows,3);assert(Object.isFrozen(q));
 assert.equal(registry.size,1);near(registry.get(obstacle).position.x,7);
 const brake=planTrafficMotion({speed:2,targetSpeed:8,acceleration:2,deceleration:2,
   seconds:8,stopDistance:q.availableDistance});
 near(brake.distance,q.availableDistance);near(brake.endSpeed,0);
 q=proximity({...input,span:span(arc,1,-1)});
 assert.equal(q.reason,'obstacle');assert(q.availableDistance>3.74&&q.availableDistance<3.75);
 q=proximity({...input,requestedDistance:3});assert.equal(q.reason,'clear');near(q.availableDistance,3);
 q=proximity({...input,maxWindows:1});assert.equal(q.reason,'budget');near(q.availableDistance,2);
 near(q.coveredDistance,2);assert.equal(q.obstacle,null);
 registry.remove(obstacle);
 q=proximity({...input,span:span(arc,0,1,.25)});assert.equal(q.reason,'clear');near(q.requestedDistance,2);
 q=proximity({...input,span:span(arc,.6,1,.7)});near(q.availableDistance,0);assert.equal(q.windows,0);
 // Existing overlap blocks at zero; reusable evaluator vectors must not
 // alias the registry's sampled polyline.
 registry.set(obstacle,{x:0,y:0,z:0},.5);
 q=proximity(input);assert.equal(q.reason,'obstacle');near(q.availableDistance,0);
 registry.set(obstacle,{x:7,y:0,z:0},.5);
 const reused={x:0,y:0,z:0};
 q=proximity({...input,evaluateWorldPosition:p=>Object.assign(reused,evalPosition(p))});
 assert(q.availableDistance>5.74&&q.availableDistance<5.75);
 assert.throws(()=>proximity({...input,maxWindows:9}),/budget/);
 assert.throws(()=>proximity({...input,requestedDistance:-1}),/Invalid/);
 assert.throws(()=>proximity({...input,evaluateWorldPosition:()=>({x:NaN,y:0,z:0})}),/Invalid/);
 assert.throws(()=>proximity({...input,registry:{limit:()=>({fraction:NaN,limited:false})}}),/result/);
 // A shape query that exhausts its budget cannot mark that window
 // as covered or fabricate a blocker. Earlier windows stay available.
 let budgetWindows=0;
 q=proximity({...input,registry:{limit:()=>{
   budgetWindows++;
   return budgetWindows===1?{fraction:1,limited:false,shapeSweep:{pairTests:8,fallbackTests:0,budgetExhausted:false}}:
     {fraction:0,limited:true,shapeSweep:{pairTests:1,fallbackTests:0,budgetExhausted:true}};
 }}});
 assert.equal(q.reason,'budget');near(q.coveredDistance,2);near(q.availableDistance,2);
 assert.equal(q.windows,2);assert.equal(q.obstacle,null);
 // Linear spatial envelope uses the entire velocity sweep, not an
 // artificial uniform speed along the query path or per-window time reset.
 registry.set(obstacle,{x:7,y:3,z:0},.5);
 registry.setVelocity(obstacle,{x:0,y:-4,z:0});
 assert.equal(proximity(input).reason,'clear');
 const predicted=proximity({...input,predictionSeconds:1});
 assert.equal(predicted.reason,'obstacle');assert.equal(predicted.obstacle,obstacle);
 assert(predicted.availableDistance>5.74&&predicted.availableDistance<5.75);
 const otherWindows=proximity({...input,samples:16,predictionSeconds:1});
 assert(otherWindows.availableDistance>5.74&&otherWindows.availableDistance<5.75);
 assert.equal(proximity({...input,predictionSeconds:.1}).reason,'clear');
 assert.equal(registry.size,1);near(registry.get(obstacle).position.y,3);
 near(registry.get(obstacle).velocity.y,-4);
 // Approaching vs receding direction, while the present position is
 // always included in the envelope even if the obstacle moves away.
 registry.set(obstacle,{x:7,y:0,z:0},.5);
 registry.setVelocity(obstacle,{x:-3,y:0,z:0});
 q=proximity({...input,predictionSeconds:1});
 assert(q.availableDistance>2.74&&q.availableDistance<2.75);
 registry.setVelocity(obstacle,{x:3,y:0,z:0});
 q=proximity({...input,predictionSeconds:1});
 assert(q.availableDistance>5.74&&q.availableDistance<5.75);
 q=proximity({...input,span:span(arc,1,-1),predictionSeconds:1});
 assert(q.availableDistance>.74&&q.availableDistance<.75);
 registry.clearVelocity(obstacle);
 q=proximity({...input,predictionSeconds:1});
 assert(q.availableDistance>5.74&&q.availableDistance<5.75);
 // Broadphase includes obstacles initially outside the path's AABB.
 registry.set(obstacle,{x:7,y:12,z:0},.5);
 registry.setVelocity(obstacle,{x:0,y:-12,z:0});
 assert.equal(proximity({...input,predictionSeconds:1}).reason,'obstacle');
 assert.throws(()=>proximity({...input,predictionSeconds:1.01}),/horizon/);
 assert.throws(()=>registry.limit(owner,f=>({x:f,y:0,z:0}),.5,0,2,1,
   {translationEnvelope:true,acceleration:true}),/cannot combine/);
 // Acceleration from rest, curved turning path, and broadphase expansion.
 registry.set(obstacle,{x:7,y:3,z:0},.5);
 registry.setVelocity(obstacle,{x:0,y:0,z:0});
 registry.setAcceleration(obstacle,{x:0,y:-8,z:0});
 assert.equal(proximity({...input,predictionSeconds:1}).reason,'clear');
 q=proximity({...input,predictionSeconds:1,predictionAcceleration:true});
 assert.equal(q.reason,'obstacle');assert(q.availableDistance>5.68&&q.availableDistance<5.75);
 assert(registry.getTelemetry().lastAcceleratedCandidates>=1);
 near(registry.get(obstacle).acceleration.y,-8);
 registry.set(obstacle,{x:7,y:0,z:0},.5);
 registry.setVelocity(obstacle,{x:-8,y:0,z:0});
 registry.setAcceleration(obstacle,{x:16,y:0,z:0});
 q=proximity({...input,predictionSeconds:1,predictionAcceleration:true});
 // Position returns to x=7 at the horizon but reaches x=5 midway.
 assert(q.availableDistance>3.62&&q.availableDistance<3.75);
 registry.set(obstacle,{x:7,y:30,z:0},.5);
 registry.setVelocity(obstacle,{x:0,y:0,z:0});
 registry.setAcceleration(obstacle,{x:0,y:-80,z:0});
 assert.equal(proximity({...input,predictionSeconds:1,predictionAcceleration:true}).reason,'obstacle');
 registry.setVelocity(obstacle,{x:0,y:-40,z:0}); // clears acceleration, linear fallback
 assert.equal(proximity({...input,predictionSeconds:1,predictionAcceleration:true}).reason,'obstacle');
 assert.throws(()=>registry.limit(owner,f=>({x:f,y:0,z:0}),.5,0,2,1,
   {accelerationEnvelope:true}),/requires translation/);
 // Maximum legal query radius plus chord inflation falls back safely.
 registry.set(obstacle,{x:0,y:220,z:0},.5);
 registry.setVelocity(obstacle,{x:0,y:0,z:0});
 registry.setAcceleration(obstacle,{x:0,y:-80,z:0});
 assert(registry.limit(owner,()=>({x:0,y:0,z:0}),100,100,2,1,
   {translationEnvelope:true,accelerationEnvelope:true}).limited);
 // Rotation: stationary slender shape is clear at its current orientation,
 // but its circumscribed sphere can occupy the path after turning.
 const box={center:{x:7,y:2.5,z:0},half:{x:3,y:.1,z:.1},
   axes:[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}]};
 // Use a registered AABB to cover the same shape without OBB conventions.
 registry.set(obstacle,box.center,Math.hypot(3,.1,.1),
   {min:{x:4,y:2.4,z:-.1},max:{x:10,y:2.6,z:.1}});
 registry.setVelocity(obstacle,{x:0,y:0,z:0});registry.setAngularSpeed(obstacle,2);
 assert.equal(proximity({...input,predictionSeconds:1}).reason,'clear');
 q=proximity({...input,predictionSeconds:1,predictionRotation:true});
 assert.equal(q.reason,'obstacle');assert(q.availableDistance<7);
 assert(registry.getTelemetry().lastRotationEnvelopeCandidates>=1);
 assert.equal(proximity({...input,predictionSeconds:0,predictionRotation:true}).reason,'clear');
 // Offset pivot must expand the center-based index, even for a sphere.
 registry.set(obstacle,{x:7,y:10,z:0},.5);
 registry.setVelocity(obstacle,{x:0,y:0,z:0});
 registry.setAngularVelocity(obstacle,{x:0,y:0,z:2},{x:7,y:5,z:0});
 assert.equal(proximity({...input,predictionSeconds:1}).reason,'clear');
 q=proximity({...input,predictionSeconds:1,predictionRotation:true});
 assert.equal(q.reason,'obstacle');assert(q.availableDistance<7);
 near(registry.get(obstacle).rotationPivot.y,5);
 // Combining translation, acceleration and rotation must retain the orbit.
 registry.setVelocity(obstacle,{x:1,y:0,z:0});
 registry.setAcceleration(obstacle,{x:0,y:-2,z:0});
 registry.setAngularVelocity(obstacle,{x:0,y:0,z:2},{x:7,y:5,z:0});
 assert.equal(proximity({...input,predictionSeconds:1,predictionAcceleration:true,predictionRotation:true}).reason,'obstacle');
 registry.clearVelocity(obstacle);
 assert.equal(proximity({...input,predictionSeconds:1,predictionRotation:true}).reason,'clear');
 assert.throws(()=>registry.limit(owner,f=>({x:f,y:0,z:0}),.5,0,2,1,
   {spatialRotationEnvelope:true}),/requires translation/);
 console.log('TRAFFIC LOOKAHEAD PASS: world arc, lane/priority/FIFO, static, linear, acceleration and rotation envelopes, motion boundary.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
