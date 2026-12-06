'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),
  fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(
  path.join(os.tmpdir(),'spline-advanced-prediction-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),
   '--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {SplineProximityRegistry,planSplineProximity}=
   require(path.join(out,'Core/SplineProximity.js'));
 const {validPredictionAcceleration,measuredPredictionAngularSpeed,measuredPredictionAngularVelocity:angular,validPredictionAngularVelocity,
   relativeAcceleratedPredictionSegment}=require(
   path.join(out,'Core/SplineProximityPrediction.js'));
 const p=(x,y=0,z=0)=>({x,y,z}),near=(a,b,eps=.002)=>
   assert(Math.abs(a-b)<eps, a+' != '+b);
 const reg=new SplineProximityRegistry(),obstacle={},mover={},path10=t=>p(10*t);
 const q0={x:0,y:0,z:0,w:1};
 const q90={x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2};
 near(measuredPredictionAngularSpeed(q0,q90,.5),Math.PI,1e-8);
 near(measuredPredictionAngularSpeed(q0,
   {x:-q0.x,y:-q0.y,z:-q0.z,w:-q0.w},.5),0,1e-8);
 assert.equal(measuredPredictionAngularSpeed(q0,q90,0),null);
 assert.equal(measuredPredictionAngularSpeed(q0,{...q90,w:NaN},.5),null);
 assert.equal(measuredPredictionAngularSpeed(q0,q90,.01),null,'Outlier rate');
 const negate=q=>({x:-q.x,y:-q.y,z:-q.z,w:-q.w});
 const qmul=(a,b)=>({x:a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,y:a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,z:a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,w:a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z});
 const around=(axis,angle)=>({x:axis.x*Math.sin(angle/2),y:axis.y*Math.sin(angle/2),z:axis.z*Math.sin(angle/2),w:Math.cos(angle/2)});
 const nearVec=(a,b)=>{assert(a);for(const k of ['x','y','z'])near(a[k],b[k],1e-8);};
 nearVec(angular(q0,q90,.5),p(0,Math.PI));
 nearVec(angular(q90,q0,.5),p(0,-Math.PI));
 for(const a of [q0,negate(q0)])for(const b of [q90,negate(q90)])nearVec(angular(a,b,.5),p(0,Math.PI));
 const base=around(p(0,1),1.2),delta=around(p(1),.4),end=qmul(delta,base);
 nearVec(angular(base,end,.2),p(2));
 const scaled=(q,k)=>Object.fromEntries(Object.entries(q).map(([a,v])=>[a,v*k]));
 nearVec(angular(scaled(base,2),scaled(end,-3),.2),p(2));
 nearVec(angular(q0,around(p(0,0,1),1e-10),1e-8),p(0,0,.01));
 nearVec(angular(q0,negate(q0),.5),p(0));
 assert.equal(angular(q0,around(p(1),Math.PI),.5),null);
 assert.equal(angular(q0,around(p(1),1),.01),null);
 assert.equal(angular(q0,q90,0),null);
 assert.equal(angular(q0,{...q90,w:NaN},.5),null);
 assert.equal(angular({x:0,y:0,z:0,w:0},q90,.5),null);
 assert(validPredictionAngularVelocity(p(-30)));assert(!validPredictionAngularVelocity(p(31)));
 assert(validPredictionAcceleration(p(-80)));
 assert(!validPredictionAcceleration(p(-81)));
 const curve=relativeAcceleratedPredictionSegment(
   p(0),p(10),p(-5),p(-20),1,0,1);
 near(curve.end.x,25);
 near(curve.maxChordError,2.5);
 assert.throws(()=>relativeAcceleratedPredictionSegment(
   p(0),p(10),p(0),p(-81),1,0,1),/Invalid/);
 assert.throws(()=>relativeAcceleratedPredictionSegment(
   p(0),p(10),p(0),p(0),1,.8,.5),/Invalid/);
 reg.set(obstacle,p(6),.5);
 assert.equal(reg.setAcceleration({},p(0)),false);
 assert.equal(reg.setAngularSpeed({},1),false);
 assert.throws(()=>reg.setAcceleration(obstacle,p(-81)),/acceleration/);
 assert.throws(()=>reg.setAngularSpeed(obstacle,-1),/angular/);
 reg.setVelocity(obstacle,p(-5));
 reg.setAcceleration(obstacle,p(-20));
 near(reg.limit(mover,path10,.5,0,16,1).fraction,1/3,
   .001); // Legacy velocity-only calculation is unchanged.
 const accelerating=reg.limit(mover,path10,.5,0,16,1,{acceleration:true});
 assert(accelerating.limited);
 assert(accelerating.fraction>.27&&accelerating.fraction<.281,
   'Quadratic path should make the approaching obstacle reach earlier');
 assert.equal(reg.getTelemetry().lastAcceleratedCandidates,1);
 near(reg.getTelemetry().lastPredictionSeconds,1);
 const direct=new Map([[obstacle,{...reg.get(obstacle)}]]);
 assert(planSplineProximity(mover,path10,direct,.5,0,16,undefined,1,
   {acceleration:true}).fraction<1/3);
 const snapshot=reg.get(obstacle);
 snapshot.acceleration.x=99;
 assert.equal(reg.get(obstacle).acceleration.x,-20);
 // Prediction-only acceleration expands candidate search even with v = 0.
 reg.set(obstacle,p(30),.5);reg.setVelocity(obstacle,p(0));
 reg.setAcceleration(obstacle,p(-80));
 assert.equal(reg.limit(mover,path10,.5,0,16,1).limited,false);
 const incoming=reg.limit(mover,path10,.5,0,16,1,{acceleration:true});
 assert(incoming.limited&&incoming.fraction>.72&&incoming.fraction<.75);
 assert.equal(reg.getTelemetry().lastCandidates,1);
 // A coarse 2-segment quadratic sweep must be conservative (never later
 // than the mathematical first contact of a constant-acceleration model).
 const coarse=reg.limit(mover,path10,.5,0,2,1,{acceleration:true});
 const trueContact=(-10+Math.sqrt(100+4*40*29))/(2*40);
 assert(coarse.fraction<=trueContact+1e-6);
 // Each setVelocity drops stale acceleration and angular speed, so a
 // follower that changes opt-in modes cannot retain old motion estimates.
 reg.setVelocity(obstacle,p(1));
 assert.equal(reg.get(obstacle).acceleration,undefined);
 assert.equal(reg.getTelemetry().lastAcceleratedCandidates,1,
    'Last query counters are snapshot statistics');
 reg.clearVelocity(obstacle);
 assert.equal(reg.get(obstacle).velocity,undefined);
 assert.equal(reg.get(obstacle).acceleration,undefined);
 // Rotating OBB: an orientation-fixed test misses the passing sphere;
 // angular opt-in uses a conservative enclosing sphere instead.
 const obb={center:p(5),half:p(1.5,.1,.1),
   axes:[p(1),p(0,1),p(0,0,1)]};
 reg.setObb(obstacle,obb);reg.setVelocity(obstacle,p(0));
 assert.equal(reg.setAngularVelocity({},p(1)),false);
 const vector=p(0,0,-3);reg.setAngularVelocity(obstacle,vector);vector.z=99;
 assert.deepEqual(reg.get(obstacle).angularVelocity,p(0,0,-3));assert.equal(reg.get(obstacle).angularSpeed,3);
 reg.get(obstacle).angularVelocity.z=99;assert.equal(reg.get(obstacle).angularVelocity.z,-3);
 assert.throws(()=>reg.setAngularVelocity(obstacle,p(31)),/angular velocity/);
 assert.equal(reg.get(obstacle).angularVelocity.z,-3);
 reg.setObb(obstacle,obb);assert.deepEqual(reg.get(obstacle).angularVelocity,p(0,0,-3));
 reg.setAngularSpeed(obstacle,3);assert.equal(reg.get(obstacle).angularVelocity,undefined);
 reg.setAngularVelocity(obstacle,p(0,0,3));
 const passing=t=>p(10*t,1,0);
 assert.equal(reg.limit(mover,passing,.2,0,16,.5).limited,false);
 const envelope=reg.limit(mover,passing,.2,0,16,.5,
   {rotationEnvelope:true});
 assert(envelope.limited);
 assert.equal(reg.getTelemetry().lastRotationEnvelopeCandidates,1);
 assert.equal(reg.getTelemetry().lastAcceleratedCandidates,0);
 reg.setVelocity(obstacle,p(0));
 assert.equal(reg.get(obstacle).angularSpeed,undefined);
 assert.equal(reg.get(obstacle).angularVelocity,undefined);
 reg.setAngularVelocity(obstacle,p(1));reg.clearVelocity(obstacle);assert.equal(reg.get(obstacle).angularVelocity,undefined);
 assert.equal(reg.limit(mover,passing,.2,0,16,.5,
   {rotationEnvelope:true}).limited,false);
 // Bounded acceleration must still be safe with very large clearance
 // values: fallback to enclosing-sphere sweep, not a radius>200 exception.
 reg.set(obstacle,p(4),.5);reg.setVelocity(obstacle,p(0));
 reg.setAcceleration(obstacle,p(-80));
 assert.doesNotThrow(()=>reg.limit(mover,path10,100,100,2,1,
   {acceleration:true}));
 reg.remove(obstacle);assert.equal(reg.size,0);
 reg.clear();
 assert.equal(reg.getTelemetry().lastAcceleratedCandidates,0);
 assert.equal(reg.getTelemetry().lastRotationEnvelopeCandidates,0);
 assert.equal(reg.limit(mover,path10,.5,0,16,1,{acceleration:true}).limited,false);
 console.log('ADVANCED PREDICTION PASS: quadratic curvature, broadphase, rotation envelope, lifecycle, quaternions.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
