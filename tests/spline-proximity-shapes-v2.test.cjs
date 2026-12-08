'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),
 fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spline-shape-narrowphase-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),
     '--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {sweptSphereAabbEntry,aabbFromCenterHalfExtents,sweptSphereObbEntry,validProximityObb,sweptSphereCapsuleEntry,validProximityCapsule,sweepTranslatedPrimitive,sweepRigidPrimitive,compilePrimitivePoseMotion,rebasePrimitivePose,compilePositionThenRotation,snapshotTargetLocalPrimitive,sameFrozenGeometryValues,measureLocalPrimitiveDiscrepancy}=
     require(path.join(out,'Core/SplineProximityShapes.js'));
 const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
 const {SplineFrameQueryScheduler}=require(path.join(out,'Core/SplineFrameQueryScheduler.js'));
 const {boundCubicChordEnvelope,planPiecewiseChordEnvelope,planProgressChordEnvelope,boundCubicTangentEnvelope,boundCubicFixedUpEnvelope,planPiecewisePoseEnvelope,planProgressPoseEnvelope,compileFrozenFramePieces,compileCrossKnotFrozenFramePieces,compileAdaptiveKnotFrozenFramePieces,compileClosedLoopFrozenFramePieces,compileAdaptiveClosedLoopFrozenFramePieces,analyzeClosedLoopSeamContinuity,analyzeKnotFrameContinuity,analyzeCrossKnotFrameContinuity,inspectFixedUpWorldBasis,idealWorldUpAxes,sampleIdealFrozenFrame,measureFrozenFrameSampleError}=require(path.join(out,'Core/SplineCubicDeviation.js'));
 const {bezier,segment,buildArcLUT,parameterAtDistance,bezierTangent,norm,cross,sub,mag,mul}=require(path.join(out,'Core/SplineMath.js'));
 const {buildProximityTriangleMesh,sweptSphereTriangleEntry,sweptSphereMeshEntry}=
     require(path.join(out,'Core/SplineProximityMesh.js'));
 const p=(x,y=0,z=0)=>({x,y,z});
 const near=(v,expected,epsilon=1e-5)=>assert(Math.abs(v-expected)<=epsilon,
     v+' != '+expected);
 const box=aabbFromCenterHalfExtents(p(5,0,0),p(1,.2,.2));
 assert.deepEqual(box,{min:p(4,-.2,-.2),max:p(6,.2,.2)});
 near(sweptSphereAabbEntry(p(0),p(10),box,.5),.35);
 assert.equal(sweptSphereAabbEntry(p(0,1.2),p(10,1.2),box,.5),null,
   'Long, thin World Collider must not have spherical false-positive off to one side');
 assert.equal(sweptSphereAabbEntry(p(0,1.2,1.2),p(10,1.2,1.2),box,.5),null,
   'Diagonal inflated-AABB corner is not inside a rounded sphere sweep');
 near(sweptSphereAabbEntry(p(0,0,0),p(10,0,0),box,.5),.35);
 assert.equal(sweptSphereAabbEntry(p(4.2,0,0),p(5,0,0),box,.5),0);
 assert.equal(sweptSphereAabbEntry(p(0),p(-10),box,.5),null);
 assert.equal(sweptSphereAabbEntry(p(0,4),p(10,4),box,.5),null);
 near(sweptSphereAabbEntry(p(10),p(0),box,.5),.35);
 assert.equal(aabbFromCenterHalfExtents(p(NaN),p(1)),null);
 assert.equal(aabbFromCenterHalfExtents(p(0),p(-1)),null);
 assert.throws(()=>sweptSphereAabbEntry(p(0),p(1),
     {min:p(2),max:p(1)},.5),/Invalid/);

 const registry=new SplineProximityRegistry();
 const obstacle={},mover={};
 const radius=Math.hypot(1,.2,.2);
 registry.set(obstacle,p(5),radius,box);
 let frames=0;
 let report=registry.limit(mover,t=>{frames++;return p(10*t,1.2);},.5,0);
 assert.equal(report.limited,false,'AABB shape resolves false positive from bounding sphere');
 assert.equal(frames,17,'Swept path samples once per query');
 assert.equal(registry.getTelemetry().lastCandidates,1,
   'Conservative sphere broadphase must retain collider candidate');
 const oldSphere=new SplineProximityRegistry();
 oldSphere.set(obstacle,p(5),radius);
 assert(oldSphere.limit(mover,t=>p(10*t,1.2),.5,0).limited,
   'Legacy sphere broadphase intentionally remains conservative');
 report=registry.limit(mover,t=>p(10*t),.5,0);
 assert(report.limited);near(report.fraction,.35,3e-4);
 const readonly=registry.get(obstacle);
 readonly.bounds.min.x=-99;
 assert.equal(registry.get(obstacle).bounds.min.x,4,
   'World bounds cannot be mutated through registry snapshots');
 // Moving or resized Colliders update the existing spatial record without leaking cells.
 const relocated=aabbFromCenterHalfExtents(p(100,3),p(1,.2,.2));
 registry.set(obstacle,p(100,3),radius,relocated);
 assert(!registry.limit(mover,t=>p(10*t),.5,0).limited);
 registry.set(obstacle,p(5),radius,box);
 assert(registry.limit(mover,t=>p(10*t),.5,0).limited);
 registry.remove(obstacle);
 assert.equal(registry.size,0);
 assert.equal(registry.getTelemetry().spatialCells,0);
 assert.throws(()=>registry.set({},p(0),.5,{min:p(1),max:p(0)}),/Invalid/);

 // Rotated long thin obstacle: the world AABB includes empty corners.
 const k=Math.SQRT1_2;
 const obb={center:p(5,0,0),half:p(2,.2,.2),axes:[p(k,0,k),p(0,1,0),p(-k,0,k)]};
 const world=(x,y,z)=>p(5+k*(x-z),y,k*(x+z));
 assert(validProximityObb(obb));
 near(sweptSphereObbEntry(world(-5,0,0),world(5,0,0),obb,.5),.25);
 near(sweptSphereObbEntry(world(5,0,0),world(-5,0,0),obb,.5),.25);
 assert.equal(sweptSphereObbEntry(world(-5,0,1),world(5,0,1),obb,.5),null);
 assert.equal(sweptSphereObbEntry(world(0,0,0),world(0,0,0),obb,.5),0);
 assert.equal(sweptSphereObbEntry(world(0,0,1),world(0,0,1),obb,.5),null);
 near(sweptSphereObbEntry(world(-5,0,0),world(-2.5,0,0),obb,.5),1);
 const bad={...obb,axes:[p(1),p(1),p(0,0,1)]};
 assert(!validProximityObb(bad));
 assert.throws(()=>registry.setObb(obstacle,bad),/Invalid/);
 registry.setObb(obstacle,obb);
 assert.equal(registry.limit(mover,t=>world(-5+10*t,0,1),.5,0).limited,false);
 assert.equal(registry.getTelemetry().lastCandidates,1);
 report=registry.limit(mover,t=>world(-5+10*t,0,0),.5,0);
 assert(report.limited);near(report.fraction,.25,3e-4);
 // Input and read-back are independent snapshots, including nested axes.
 obb.center.x=500;obb.axes[0].x=0;
 const copy=registry.get(obstacle);
 assert.equal(copy.obb.center.x,5);near(copy.obb.axes[0].x,k);
 copy.obb.axes[0].x=123;
 near(registry.get(obstacle).obb.axes[0].x,k);
 registry.set(obstacle,p(5),2);
 assert.equal(registry.get(obstacle).obb,undefined);
 // Combined moving sphere radius and safety gap may legally exceed 100.
 registry.set(obstacle,p(5),2,box);
 assert(registry.limit(mover,t=>p(10*t),80,80).stopped);
 // Endpoint-only touch must still apply the conservative stop margin.
 registry.set(obstacle,p(5),1);
 assert(registry.limit(mover,t=>p(3.5*t),.5,0).limited);

 // Stationary capsule: side, rounded caps, tangent, axial/reverse and sphere limit.
 const cap={a:p(3),b:p(7),radius:.5};
 assert(validProximityCapsule(cap));
 near(sweptSphereCapsuleEntry(p(0),p(10),cap,.5),.2);
 near(sweptSphereCapsuleEntry(p(10),p(0),cap,.5),.2);
 near(sweptSphereCapsuleEntry(p(5,3),p(5,-3),cap,.5),1/3);
 near(sweptSphereCapsuleEntry(p(0,1),p(10,1),cap,.5),.3,1e-5);
 assert.equal(sweptSphereCapsuleEntry(p(0,1.01),p(10,1.01),cap,.5),null);
 assert.equal(sweptSphereCapsuleEntry(p(5),p(5),cap,.5),0);
 assert.equal(sweptSphereCapsuleEntry(p(5,2),p(5,2),cap,.5),null);
 near(sweptSphereCapsuleEntry(p(0),p(2),cap,.5),1);
 near(sweptSphereCapsuleEntry(p(0),p(10),{a:p(5),b:p(5),radius:.5},.5),.4);
 const diagonal={a:p(3,0,3),b:p(7,0,7),radius:.5};
 near(sweptSphereCapsuleEntry(p(5,3,5),p(5,-3,5),diagonal,.5),1/3);
 assert.throws(()=>registry.setCapsule(obstacle,{...cap,radius:-1}),/Invalid/);
 registry.setCapsule(obstacle,cap);
 report=registry.limit(mover,t=>p(t*10),.5,0);
 assert(report.limited);near(report.fraction,.2,3e-4);
 assert(!registry.limit(mover,t=>p(t*10,1.2),.5,0).limited);
 assert.equal(registry.getTelemetry().lastCandidates,1);
 report=registry.limit(mover,t=>p(t*10),.5,.5);
 near(report.fraction,.15,3e-4);
 cap.a.x=99;
 assert.equal(registry.get(obstacle).capsule.a.x,3);
 registry.get(obstacle).capsule.b.x=99;
 assert.equal(registry.get(obstacle).capsule.b.x,7);
 registry.setCapsule(obstacle,{a:p(103),b:p(107),radius:.5});
 assert(!registry.limit(mover,t=>p(t*10),.5,0).limited);
 registry.set(obstacle,p(5),1);
 assert.equal(registry.get(obstacle).capsule,undefined);
 registry.remove(obstacle);assert.equal(registry.size,0);
 assert.equal(registry.getTelemetry().spatialCells,0);

 // Fixed-orientation own primitive sweep: relative motion swaps a moving
 // primitive with the stationary sphere, retaining the same contact time.
 const axes=[p(1),p(0,1),p(0,0,1)];
 const movingBox={kind:'obb',box:{center:p(0),half:p(2,.2,.2),axes}};
 const ball={kind:'sphere',center:p(5),radius:.5};
 const query=(a,d,b,gap=0)=>sweepTranslatedPrimitive(a,d,b,gap);
 let pair=query(movingBox,p(10),ball);
 near(pair.fraction,.25);assert.equal(pair.method,'sphere-relative');assert(Object.isFrozen(pair));
 near(query(movingBox,p(10),ball,.5).fraction,.2);
 near(query(ball,p(-10),movingBox).fraction,.25);
 const sideBall={...ball,center:p(5,1)};
 assert.equal(query(movingBox,p(10),sideBall).fraction,null);
 assert.notEqual(query({kind:'sphere',center:p(0),radius:Math.hypot(2,.2,.2)},p(10),sideBall).fraction,null);
 assert.equal(query(movingBox,p(0),{...ball,center:p(1)}).fraction,0);
 assert.equal(query(movingBox,p(0),ball).fraction,null);
 near(query(movingBox,p(2.5),ball).fraction,1);
 const ownCap={kind:'capsule',capsule:{a:p(-2),b:p(2),radius:.3}};
 near(query(ownCap,p(10),ball).fraction,.22);
 assert.equal(query(ownCap,p(10),sideBall).fraction,null);
 near(query(ball,p(-10),ownCap).fraction,.22);
 near(query({kind:'capsule',capsule:{a:p(0),b:p(0),radius:.3}},p(10),ball).fraction,.42);
 // SAT clipping for two fixed boxes, including rotated and reverse paths.
 const otherBox={kind:'obb',box:{center:p(5),half:p(1,.2,.2),axes}};
 pair=query(movingBox,p(10),otherBox);assert.equal(pair.method,'box-sat');near(pair.fraction,.2);
 near(query(otherBox,p(-10),movingBox).fraction,.2);
 near(query(movingBox,p(10),otherBox,.5).fraction,.15);
 assert.equal(query(movingBox,p(10),{kind:'obb',box:{...otherBox.box,center:p(5,1)}}).fraction,null);
 assert.equal(query(movingBox,p(0),{kind:'obb',box:{...otherBox.box,center:p(1)}}).fraction,0);
 near(query(movingBox,p(2),otherBox).fraction,1);
 const turned={kind:'obb',box:{center:p(5),half:p(1,.2,.2),axes:[p(0,1),p(-1),p(0,0,1)]}};
 near(query(movingBox,p(10),turned).fraction,.28);
 // Non-axis-aligned parallel thin boxes: broad spherical false positive
 // must not be treated as an actual box SAT contact.
 const diagAxes=[p(k,k),p(-k,k),p(0,0,1)];
 const diagA={kind:'obb',box:{center:p(0),half:p(2,.1,.1),axes:diagAxes}};
 const diagB={kind:'obb',box:{center:p(5*k-k,5*k+k),half:p(2,.1,.1),axes:diagAxes}};
 assert.equal(query(diagA,p(10*k,10*k),diagB).fraction,null);
 // Mixed primitive narrowphase: axial rounded extrusion, relative
 // symmetry and conservative skew SAT with a bounded covering union.
 let mixed=query(ownCap,p(10),otherBox);
 assert.equal(mixed.method,'box-capsule-axis');near(mixed.fraction,.17);
 near(query(otherBox,p(-10),ownCap).fraction,.17);
 near(query(ownCap,p(10),otherBox,.2).fraction,.15);
 near(query(ownCap,p(1.7),otherBox).fraction,1);
 assert.equal(query(ownCap,p(0),otherBox).fraction,null);
 const overlappingBox={kind:'obb',box:{...otherBox.box,center:p(1)}};
 assert.equal(query(ownCap,p(0),overlappingBox).fraction,0);
 const capShape=(a,b,r=.3)=>({kind:'capsule',capsule:{a,b,radius:r}});
 const side=capShape(p(5,1.2),p(7,1.2));
 assert.equal(query(movingBox,p(10),side).fraction,null);
 // Rounded axial extrusion does not include sharp inflated corners.
 assert.equal(query(movingBox,p(10),capShape(p(5,.45,.45),p(7,.45,.45))).fraction,null);
 const skew=capShape(p(5,1.2,-1),p(7,1.2,1));
 mixed=query(movingBox,p(10),skew);
 assert.equal(mixed.method,'box-capsule-sat');assert.equal(mixed.fraction,null);
 assert.equal(query(skew,p(-10),movingBox).fraction,null);
 const skewHit=capShape(p(5,-1,0),p(7,1,0));
 mixed=query(movingBox,p(10),skewHit);
 assert.equal(mixed.method,'box-capsule-sat');assert(mixed.fraction!==null&&mixed.fraction>.24&&mixed.fraction<.4);
 near(query(skewHit,p(-10),movingBox).fraction,mixed.fraction);
 assert.equal(query(overlappingBox,p(0),capShape(p(0,-1),p(2,1))).fraction,0);
 // Rotated box and matching capsule: local axis projection (including
 // tiny floating transverse components) must not miss a known overlap.
 const rotatedCap=capShape(p(5*k,5*k),p(7*k,7*k));
 const rotatedMover={kind:'obb',box:{center:p(0),half:p(2,.2,.2),axes:diagAxes}};
 const rotatedHit=query(rotatedMover,p(10*k,10*k),rotatedCap);
 assert(rotatedHit.fraction!==null&&rotatedHit.fraction<=.270001);
 near(query(rotatedCap,p(-10*k,-10*k),rotatedMover).fraction,rotatedHit.fraction);
 const pointMixed=query(movingBox,p(10),capShape(p(5),p(5)));
 near(pointMixed.fraction,.27);assert.equal(pointMixed.method,'box-capsule-axis');
 // Capsule Minkowski: parallel, perpendicular interior face, edges,
 // rounded corners, overlap, stationary and near-parallel fallback.
 const capPair=(a,b,r=.3)=>({kind:'capsule',capsule:{a,b,radius:r}});
 const parallelCap=capPair(p(5),p(7));
 pair=query(ownCap,p(10),parallelCap);
 assert.equal(pair.method,'capsule-minkowski');near(pair.fraction,.24);
 near(query(parallelCap,p(-10),ownCap).fraction,.24);
 near(query(ownCap,p(10),parallelCap,.4).fraction,.2);
 assert.equal(query(ownCap,p(10),capPair(p(5,1),p(7,1))).fraction,null);
 assert.equal(query(ownCap,p(0),capPair(p(1),p(3))).fraction,0);
 assert.equal(query(ownCap,p(0),parallelCap).fraction,null);
 near(query(ownCap,p(2.4),parallelCap).fraction,1);
 near(query(ownCap,p(10),capPair(p(5,.6),p(7,.6))).fraction,.3);
 assert.equal(query(ownCap,p(10),capPair(p(5,.601),p(7,.601))).fraction,null);
 const across=capPair(p(0,-2,3),p(0,2,3));
 near(query(ownCap,p(0,0,6),across).fraction,.4);
 near(query(across,p(0,0,-6),ownCap).fraction,.4);
 // Orthogonal cores, contact along the interior face at t=1.
 near(query(ownCap,p(0,0,2.4),across).fraction,1);
 assert.equal(query(ownCap,p(0,0,2.3),across).fraction,null);
 near(query(ownCap,p(0,0,6),capPair(p(2.3,-2,3),p(2.3,2,3))).fraction,
    (3-Math.sqrt(.36-.09))/6);
 const pointCap=capPair(p(0),p(0));
 near(query(pointCap,p(10),parallelCap).fraction,.44);
 near(query(pointCap,p(10),capPair(p(5),p(5))).fraction,.44);
 const thin=capPair(p(5),p(7,1e-9));
 pair=query(ownCap,p(10),thin);assert.equal(pair.method,'sphere-fallback');
 assert(pair.fraction!==null&&pair.fraction<=.24+1e-5);
 assert.equal(query(ownCap,p(10),capPair(p(5,5),p(7,5))).fraction,null);
 assert.throws(()=>query(movingBox,p(NaN),ball),/Invalid/);
 assert.throws(()=>query(movingBox,p(1),ball,-1),/Invalid/);
 assert.throws(()=>query({kind:'obb',box:{...movingBox.box,axes:[p(1),p(1),p(0,0,1)]}},p(1),ball),/Invalid/);
 assert.throws(()=>query({kind:'sphere',center:p(0),radius:101},p(1),ball),/Invalid/);
 assert.throws(()=>query({kind:'mesh'},p(1),ball),/Invalid/);
 assert.equal(movingBox.box.center.x,0);assert.equal(ball.center.x,5);

 // Indexed own-shape query: samples refer to Target, not collider center.
 const shapeReg=new SplineProximityRegistry(),shapeOwner={},shapeObstacle={};
 shapeReg.set(shapeOwner,p(0),1);
 shapeReg.set(shapeObstacle,p(5,1),.5);
 let shapeSamples=0;
 const anchored={kind:'obb',box:{center:p(1),half:p(2,.2,.2),axes}};
 let shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>{shapeSamples++;return p(f*10);},
    anchored,p(0),0,16);
 assert(!shapeReport.limited);assert.equal(shapeSamples,17);
 assert.equal(shapeReg.getTelemetry().lastCandidates,1);
 assert.equal(shapeReport.shapeSweep.pairTests,16);
 assert(shapeReg.limit(shapeOwner,f=>p(f*10),3.1,0).limited);
 shapeReg.set(shapeObstacle,p(5),.5);
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0,16);
 near(shapeReport.fraction,.15,2e-5);assert.equal(shapeReport.obstacle,shapeObstacle);
 assert(!shapeReport.shapeSweep.budgetExhausted);
 // A later window starts at x=1, but the snapshot anchor remains x=0.
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(1+f*4),anchored,p(0),0,16);
 near(shapeReport.fraction,.125,2e-5);
 const reused=p(0);
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>Object.assign(reused,p(f*10)),anchored,p(0),0,16);
 near(shapeReport.fraction,.15,2e-5);
 shapeReg.setObb(shapeObstacle,{center:p(5),half:p(1,.2,.2),axes});
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0,16);
 near(shapeReport.fraction,.1,2e-5);assert.equal(shapeReport.shapeSweep.fallbackTests,0);
 shapeReg.setCapsule(shapeObstacle,{a:p(5),b:p(6),radius:.3});
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0,16);
 near(shapeReport.fraction,.17,2e-5);assert.equal(shapeReport.shapeSweep.fallbackTests,0);
 shapeReg.setCapsule(shapeObstacle,{a:p(5,1.2,-1),b:p(7,1.2,1),radius:.3});
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0,16);
 assert(!shapeReport.limited);assert.equal(shapeReport.shapeSweep.fallbackTests,0);
 shapeReg.setObb(shapeObstacle,{center:p(5),half:p(1,.2,.2),axes});
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),ownCap,p(0),0,16);
 near(shapeReport.fraction,.17,2e-5);assert.equal(shapeReport.shapeSweep.fallbackTests,0);
 // Registry automatically dispatches supported capsule pairs without fallback.
 shapeReg.setCapsule(shapeObstacle,{a:p(5,1),b:p(7,1),radius:.3});
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),ownCap,p(0),0,16);
 assert(!shapeReport.limited);assert.equal(shapeReport.shapeSweep.fallbackTests,0);
 shapeReg.setCapsule(shapeObstacle,{a:p(5),b:p(7),radius:.3});
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),ownCap,p(0),0,16);
 near(shapeReport.fraction,.24,2e-5);assert.equal(shapeReport.shapeSweep.fallbackTests,0);
 shapeReg.setMesh(shapeObstacle,[p(5,-1,-1),p(5,1,-1),p(5,0,1)],[0,1,2]);
 shapeReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0,16);
 assert(shapeReport.limited&&shapeReport.shapeSweep.fallbackTests>0);
 // AABB centered far from its registered position must not be culled by
 // an undersized caller-supplied radius.
 shapeReg.set(shapeObstacle,p(80),.1,{min:p(4,-1,-1),max:p(6,1,1)});
 assert(shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0).limited);
 shapeReg.set(shapeObstacle,p(5,1),.5);
 const budgetReport=shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0,16,1);
 assert(budgetReport.stopped&&budgetReport.shapeSweep.budgetExhausted);
 assert.equal(budgetReport.obstacle,null);assert.equal(budgetReport.shapeSweep.pairTests,1);
 // No obstacle candidates: even a zero pair budget may prove clear.
 shapeReg.remove(shapeObstacle);
 assert(!shapeReg.limitPrimitive(shapeOwner,f=>p(f*10),anchored,p(0),0,16,0).limited);
 assert.throws(()=>shapeReg.limitPrimitive(shapeOwner,f=>p(f),anchored,p(0),0,16,4097),/budget/);
 assert.throws(()=>shapeReg.limitPrimitive(shapeOwner,f=>p(f),anchored,p(200),0),/radius/);
 assert.throws(()=>shapeReg.limitPrimitive(shapeOwner,f=>p(1e8),anchored,p(0),0),/position/);
 assert.equal(anchored.box.center.x,1);assert.equal(shapeReg.size,1);shapeReg.clear();

 // Anchored publication keeps prediction centered on Target, while
 // static narrowphase uses the actual offset primitive.
 const published=new SplineProximityRegistry(),publisher={},observer={};
 const offsetBox={kind:'obb',box:{center:p(5,2),half:p(2,.2,.2),axes}};
 published.setAnchoredPrimitive(publisher,p(5),offsetBox);
 let pub=published.get(publisher);
 near(pub.position.x,5);near(pub.position.y,0);near(pub.obb.center.y,2);
 assert(pub.radius>=Math.hypot(2,.2,.2)+2);
 assert(!published.limit(observer,f=>p(10*f),.3,0).limited);
 published.setVelocity(publisher,p(0,-2));
 assert(published.limit(observer,f=>p(10*f),.3,0,16,1,{translationEnvelope:true}).limited);
 offsetBox.box.center.y=99;near(published.get(publisher).obb.center.y,2);
 const offsetCapsule={kind:'capsule',capsule:{a:p(4,2),b:p(6,2),radius:.3}};
 published.setAnchoredPrimitive(publisher,p(5),offsetCapsule,4);
 pub=published.get(publisher);near(pub.radius,4);assert(pub.capsule&&!pub.obb);
 assert.equal(pub.velocity,undefined);assert(!published.limit(observer,f=>p(10*f),.3,0).limited);
 published.setVelocity(publisher,p(1));
 published.setAcceleration(publisher,p(2));
 const shiftedCapsule={kind:'capsule',capsule:{a:p(5,2),b:p(7,2),radius:.3}};
 published.setAnchoredPrimitive(publisher,p(6),shiftedCapsule,4);
 near(published.get(publisher).velocity.x,1);near(published.get(publisher).acceleration.x,2);
 published.setAnchoredPrimitive(publisher,p(7),{kind:'capsule',capsule:{a:p(6,2),b:p(8,2),radius:.3}},4,true);
 assert.equal(published.get(publisher).velocity,undefined);
 published.setAnchoredPrimitive(publisher,p(5),offsetCapsule,4);
 assert.throws(()=>published.setAnchoredPrimitive(publisher,p(500),offsetCapsule),/radius/);
 assert(published.get(publisher).capsule);near(published.get(publisher).position.x,5);
 published.set(publisher,p(5),4);assert(!published.get(publisher).capsule);
 assert(published.limit(observer,f=>p(10*f),.3,0).limited);
 published.clear();

 // Rotating own primitive: explicit signed fixed-axis motion, not just
 // endpoint poses. An intermediate turn may collide even if both ends clear.
 const rigid=(shape,obstacle,angle,displacement=p(0),pivot=p(0),opts={},gap=0)=>
    sweepRigidPrimitive(shape,{pivot,displacement,axis:p(0,0,1),angle},obstacle,gap,opts);
 const turningBall={kind:'sphere',center:p(0,1.7),radius:.2};
 let rotatingResult=rigid(movingBox,turningBall,Math.PI);
 assert.equal(rotatingResult.status,'uncertain');
 assert(rotatingResult.lower>0&&rotatingResult.lower<.5);
 assert(rotatingResult.upper-rotatingResult.lower<=.001);
 assert.equal(rotatingResult.reason,'tolerance');assert(Object.isFrozen(rotatingResult));
 assert.equal(query(movingBox,p(0),turningBall).fraction,null);
 assert.equal(rigid(movingBox,{...turningBall,center:p(0,4)},Math.PI).status,'clear');
 // Signed angle and full revolution, not shortest quaternion arc.
 const orbitSphere={kind:'sphere',center:p(2),radius:.2};
 const quarterBall={kind:'sphere',center:p(0,2),radius:.2};
 rotatingResult=rigid(orbitSphere,quarterBall,2*Math.PI);
 assert.equal(rotatingResult.status,'uncertain');
 assert(rotatingResult.lower>.20&&rotatingResult.lower<.25);
 assert.equal(rigid(orbitSphere,quarterBall,-Math.PI/2).status,'clear');
 assert.equal(rigid(orbitSphere,quarterBall,Math.PI/2).status,'uncertain');
 const swingCap={kind:'capsule',capsule:{a:p(1),b:p(3),radius:.2}};
 assert.equal(rigid(swingCap,{kind:'sphere',center:p(0,2.5),radius:.2},Math.PI).status,'uncertain');
 assert.equal(rigid(swingCap,{kind:'sphere',center:p(0,4),radius:.2},Math.PI).status,'clear');
 // Combined rotation and translation crosses an intermediate target.
 rotatingResult=rigid(orbitSphere,{kind:'sphere',center:p(5,2),radius:.2},Math.PI,p(10));
 assert.equal(rotatingResult.status,'uncertain');
 assert(rotatingResult.lower>.35&&rotatingResult.lower<.5);
 // Zero angle retains the same conservative first-contact neighborhood.
 rotatingResult=rigid(movingBox,ball,0,p(10));
 assert.equal(rotatingResult.status,'uncertain');
 assert(rotatingResult.lower<=.25&&rotatingResult.upper>=.249);
 // Existing overlap cannot be cleared; zero budget fails closed.
 rotatingResult=rigid(movingBox,{kind:'sphere',center:p(0),radius:.2},0);
 assert.equal(rotatingResult.status,'uncertain');near(rotatingResult.lower,0);
 rotatingResult=rigid(movingBox,turningBall,Math.PI,p(0),p(0),{maxIntervals:1});
 assert.equal(rotatingResult.status,'uncertain');assert.equal(rotatingResult.reason,'budget');
 assert.equal(rotatingResult.intervals,1);near(rotatingResult.lower,0);
 rotatingResult=rigid(movingBox,turningBall,Math.PI,p(0),p(0),{maxIntervals:0});
 assert.equal(rotatingResult.status,'uncertain');assert.equal(rotatingResult.intervals,0);
 // Gap beyond the inflated-kernel domain uses whole pivot sphere.
 rotatingResult=rigid(movingBox,{kind:'sphere',center:p(0,150),radius:.2},Math.PI,p(0),p(0),{},100);
 assert.equal(rotatingResult.status,'clear');assert.equal(rotatingResult.fallbackIntervals,1);
 assert.throws(()=>rigid(movingBox,ball,NaN),/Invalid/);
 assert.throws(()=>rigid(movingBox,ball,0,p(0),p(500)),/orbit/);
 assert.throws(()=>rigid(movingBox,ball,0,p(0),p(0),{maxIntervals:257}),/budget/);
 assert.throws(()=>sweepRigidPrimitive(movingBox,{pivot:p(0),displacement:p(0),axis:p(0),angle:1},ball),/axis/);
 assert.deepEqual(movingBox.box.center,p(0));assert.deepEqual(orbitSphere.center,p(2));

 // Indexed rigid sweep: rotation-only broadphase covers remote pivot
 // offsets and intermediate orientations; no self-collision or writes.
 const rigidReg=new SplineProximityRegistry(),rigidOwner={},rigidObstacle={},farOwner={};
 const motion={pivot:p(0),displacement:p(0),axis:p(0,0,1),angle:Math.PI};
 rigidReg.set(rigidOwner,p(0),2.1);
 rigidReg.set(rigidObstacle,p(0,1.7),.2);
 rigidReg.set(farOwner,p(500,500),.2);
 let indexedRigid=rigidReg.limitRigidPrimitive(rigidOwner,movingBox,motion,0);
 assert(indexedRigid.limited);assert.equal(indexedRigid.obstacle,rigidObstacle);
 assert.equal(indexedRigid.rigidShapeSweep.status,'uncertain');
 assert(indexedRigid.fraction>0&&indexedRigid.fraction<.5);
 assert.equal(rigidReg.getTelemetry().lastCandidates,1);
 assert.equal(rigidReg.getTelemetry().lastSegmentTests,indexedRigid.rigidShapeSweep.intervals);
 assert(Object.isFrozen(indexedRigid.rigidShapeSweep));
 // Budget cannot be renewed for each owner. A zero-cap query cannot
 // claim clearance with a candidate, but an empty index may.
 indexedRigid=rigidReg.limitRigidPrimitive(rigidOwner,movingBox,motion,0,{maxIntervals:1});
 assert(indexedRigid.stopped);assert.equal(indexedRigid.obstacle,null);
 assert.equal(indexedRigid.rigidShapeSweep.status,'budget');assert.equal(indexedRigid.rigidShapeSweep.intervals,1);
 rigidReg.set(rigidObstacle,p(0,2.4),.1);
 const secondRigid={};rigidReg.set(secondRigid,p(0,-2.4),.1);
 indexedRigid=rigidReg.limitRigidPrimitive(rigidOwner,movingBox,{...motion,angle:0},0,{maxIntervals:1});
 assert(indexedRigid.stopped);assert.equal(indexedRigid.rigidShapeSweep.status,'budget');
 assert.equal(indexedRigid.rigidShapeSweep.pairTests,1);
 rigidReg.remove(secondRigid);rigidReg.remove(rigidObstacle);
 indexedRigid=rigidReg.limitRigidPrimitive(rigidOwner,movingBox,motion,0,{maxIntervals:0});
 assert(!indexedRigid.limited);assert.equal(indexedRigid.rigidShapeSweep.status,'clear');
 assert.equal(indexedRigid.rigidShapeSweep.intervals,0);
 // Explicit primitive and mesh-AABB dispatch. Full rotation of an
 // offset sphere can hit a capsule that its initial pose misses.
 rigidReg.setCapsule(rigidObstacle,{a:p(0,2),b:p(0,3),radius:.2});
 indexedRigid=rigidReg.limitRigidPrimitive(rigidOwner,orbitSphere,{...motion,angle:2*Math.PI},0);
 assert(indexedRigid.limited);assert.equal(indexedRigid.obstacle,rigidObstacle);
 assert(indexedRigid.fraction>.20&&indexedRigid.fraction<.25);
 rigidReg.setMesh(rigidObstacle,[p(-.3,1.7,-.3),p(.3,1.7,-.3),p(0,1.7,.3)],[0,1,2]);
 indexedRigid=rigidReg.limitRigidPrimitive(rigidOwner,movingBox,motion,0);
 assert(indexedRigid.limited);assert.equal(indexedRigid.rigidShapeSweep.fallbackCandidates,1);
 // Out-of-domain obstacle box exceeds the precise primitive radius.
 // Its large AABB still intersects the full pivot sphere.
 rigidReg.set(rigidObstacle,p(90),.1,{min:p(-1,-150,-1),max:p(190,150,1)});
 indexedRigid=rigidReg.limitRigidPrimitive(rigidOwner,movingBox,motion,0);
 assert(indexedRigid.stopped);assert.equal(indexedRigid.obstacle,rigidObstacle);
 assert(indexedRigid.rigidShapeSweep.fallbackCandidates>=1);
 assert(indexedRigid.rigidShapeSweep.intervals<=4096);
 assert.throws(()=>rigidReg.limitRigidPrimitive(rigidOwner,movingBox,motion,0,{maxIntervals:4097}),/budget/);
 rigidReg.clear();
 assert.throws(()=>rigidReg.limitRigidPrimitive(rigidOwner,movingBox,{...motion,axis:p(0)},0),/axis/);
 assert.throws(()=>rigidReg.limitRigidPrimitive(rigidOwner,movingBox,motion,-1),/Invalid/);
 assert.equal(rigidReg.size,0);assert.deepEqual(movingBox.box.center,p(0));

 // Pose adapter reconstructs rigid world shapes from an original
 // snapshot, retaining target offset and avoiding accumulated drift.
 const qz=angle=>({x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)});
 const pose=(position,rotation=qz(0))=>({position,rotation});
 const sample=(fraction,position,angle=0)=>({fraction,...pose(position,qz(angle))});
 const sourcePose=pose(p(0));
 const posed=compilePrimitivePoseMotion(orbitSphere,sourcePose,[
    sample(0,p(0)),sample(.5,p(5),Math.PI/2),sample(1,p(10),Math.PI)]);
 assert.equal(posed.model,'linear-pivot-shortest-arc');assert.equal(posed.segments.length,2);
 const [leg0,leg1]=posed.segments;
 near(leg0.motion.angle,Math.PI/2);near(leg0.motion.axis.z,1);
 near(leg1.shape.center.x,5);near(leg1.shape.center.y,2);
 near(leg1.motion.pivot.x,5);near(leg1.motion.displacement.x,5);
 near(leg1.fromFraction,.5);near(leg1.toFraction,1);
 assert(Object.isFrozen(posed.segments));assert(Object.isFrozen(leg1.shape.center));
 assert(Object.isFrozen(leg1.motion.axis));
 const turnedShape=rebasePrimitivePose(movingBox,sourcePose,pose(p(3),qz(Math.PI/2)));
 near(turnedShape.box.center.x,3);near(turnedShape.box.axes[0].y,1);
 near(turnedShape.box.axes[1].x,-1);near(turnedShape.box.half.x,2);
 const capRebased=rebasePrimitivePose(ownCap,sourcePose,pose(p(3),qz(Math.PI/2)));
 near(capRebased.capsule.a.x,3);near(capRebased.capsule.a.y,-2);
 near(capRebased.capsule.b.y,2);near(capRebased.capsule.radius,.3);
 // Relative world rotation with a nonidentity source (qTo * qFrom^-1).
 const rx={x:k,y:0,z:0,w:k};
 const rzrx={x:.5,y:.5,z:.5,w:.5};
 const worldDelta=compilePrimitivePoseMotion(movingBox,pose(p(0),rx),[
    {fraction:0,...pose(p(0),rx)},{fraction:1,...pose(p(0),rzrx)}]);
 near(worldDelta.segments[0].motion.axis.z,1);near(worldDelta.segments[0].motion.axis.x,0);
 near(worldDelta.segments[0].motion.angle,Math.PI/2);
 const signFlipped={x:0,y:0,z:-k,w:-k};
 const signPlan=compilePrimitivePoseMotion(orbitSphere,sourcePose,[
    sample(.2,p(0)),{fraction:.6,...pose(p(0),signFlipped)},sample(1,p(0),0)]);
 near(signPlan.segments[0].motion.axis.z,1);near(signPlan.segments[1].motion.axis.z,-1);
 near(signPlan.segments[1].motion.angle,Math.PI/2);
 const sameRotation=compilePrimitivePoseMotion(orbitSphere,sourcePose,[
    sample(0,p(0)),{fraction:1,...pose(p(1),{x:0,y:0,z:0,w:-1})}]);
 near(sameRotation.segments[0].motion.angle,0);
 // Later lookahead starts at a future pose, not the original anchor.
 const later=compilePrimitivePoseMotion(orbitSphere,sourcePose,[
    sample(.5,p(5),Math.PI/2),sample(1,p(10),Math.PI)]);
 near(later.segments[0].shape.center.y,2);near(later.segments[0].shape.center.x,5);
 const pathInput=[sample(0,p(0)),sample(1,p(0),Math.PI/2)];
 const pathPlan=compilePrimitivePoseMotion(orbitSphere,sourcePose,pathInput);
 pathInput[0].position.x=99;near(pathPlan.segments[0].motion.pivot.x,0);
 const adapterReg=new SplineProximityRegistry(),adapterOwner={},adapterObstacle={};
 adapterReg.set(adapterObstacle,p(0,2),.2);
 const adapterLeg=pathPlan.segments[0];
 assert(adapterReg.limitRigidPrimitive(adapterOwner,adapterLeg.shape,adapterLeg.motion,0).limited);
 adapterReg.clear();
 // Do not infer winding or silently accept half-turn ambiguity.
 assert.throws(()=>compilePrimitivePoseMotion(orbitSphere,sourcePose,[sample(0,p(0)),sample(1,p(0),Math.PI)]),/subdivision/);
 assert.throws(()=>compilePrimitivePoseMotion(orbitSphere,sourcePose,[sample(0,p(0)),sample(0,p(0))]),/fraction/);
 assert.throws(()=>compilePrimitivePoseMotion(orbitSphere,sourcePose,[sample(0,p(0)),{fraction:1,...pose(p(0),{x:0,y:0,z:0,w:0})}]),/norm/);
 assert.throws(()=>compilePrimitivePoseMotion(orbitSphere,sourcePose,[sample(0,p(0)),sample(1,p(1e6))]),/pose/);
 assert.throws(()=>compilePrimitivePoseMotion(orbitSphere,pose(p(500)),[sample(0,p(0)),sample(1,p(1))]),/orbit/);
 assert.throws(()=>compilePrimitivePoseMotion(orbitSphere,sourcePose,[sample(0,p(0))]),/budget/);
 assert.deepEqual(orbitSphere.center,p(2));

 // Continuous cubic chord envelope: endpoints alone cannot certify a
 // curved path. Check full, restricted, reverse and degenerate intervals
 // under a nonuniform/sheared world linear metric.
 const curved=[p(0),p(0,6,2),p(10,-6,-2),p(10)];
 const metric=[2,.4,0,0,3,.2,0,0,.5];
 const transform=v=>p(2*v.x+.4*v.y,3*v.y+.2*v.z,.5*v.z);
 const checkChord=(controls,from,to,matrix)=>{
    const envelope=boundCubicChordEnvelope(controls,from,to,matrix);
    assert.equal(envelope.status,'bounded');assert(Object.isFrozen(envelope.start));
    for(let i=0;i<=1000;i++){
        const u=i/1000,v=bezier(...controls,from+(to-from)*u);
        let error=p(v.x-(envelope.start.x+(envelope.end.x-envelope.start.x)*u),
            v.y-(envelope.start.y+(envelope.end.y-envelope.start.y)*u),
            v.z-(envelope.start.z+(envelope.end.z-envelope.start.z)*u));
        if(matrix)error=transform(error);
        assert(Math.hypot(error.x,error.y,error.z)<=envelope.upperDistance+1e-10);
    }
    return envelope;
 };
 const fullChord=checkChord(curved,0,1);
 const partialChord=checkChord(curved,.25,.5);
 assert(partialChord.upperDistance<fullChord.upperDistance);
 const reverseChord=checkChord(curved,.5,.25);
 near(reverseChord.start.x,partialChord.end.x);near(reverseChord.end.x,partialChord.start.x);
 near(reverseChord.upperDistance,partialChord.upperDistance);
 checkChord(curved,.17,.83,metric);checkChord(curved,.83,.17,metric);
 assert(checkChord(curved,.41,.41).upperDistance<1e-10);
 assert(checkChord([p(0),p(1),p(2),p(3)],0,1).upperDistance<1e-12);
 const loopChord=checkChord([p(0),p(5,9),p(-5,9),p(0)],0,1);
 assert(loopChord.upperDistance>=6.75);
 assert(checkChord([p(1),p(1),p(1),p(1)],0,1).upperDistance<1e-12);
 assert.equal(boundCubicChordEnvelope([p(1e308),p(-1e308),p(1e308),p(-1e308)]).status,'unresolved');
 assert.throws(()=>boundCubicChordEnvelope(curved,-.1,.5),/interval/);
 assert.throws(()=>boundCubicChordEnvelope(curved,0,1,[1,2]),/metric/);
 assert.throws(()=>boundCubicChordEnvelope([p(NaN),...curved.slice(1)]),/controls/);

 // Piecewise position proof over actual resolved controls, with a
 // single adaptive work budget and no skipping unproved subintervals.
 const knots=[
    {position:p(0),tangentIn:p(0),tangentOut:p(0,6),mode:0,tension:0},
    {position:p(10),tangentIn:p(0,-6),tangentOut:p(2,4),mode:0,tension:0},
    {position:p(20,2),tangentIn:p(-2,4),tangentOut:p(0),mode:0,tension:0}
 ];
 const chordLut=buildArcLUT(knots,false,32);
 const chordOpts={tolerance:.05,maxNodes:2048,maxPieces:256,worldLinear:metric};
 const pathProof=planPiecewiseChordEnvelope(chordLut,.12,.91,chordOpts);
 assert.equal(pathProof.status,'bounded');assert(pathProof.pieces.length>2);
 assert(pathProof.maxUpperDistance<=.05);assert(Object.isFrozen(pathProof.pieces));
 near(pathProof.from.u,.24);near(pathProof.to.u,.82);
 assert.equal(pathProof.from.segment,0);assert.equal(pathProof.to.segment,1);
 assert.deepEqual(pathProof.covered,pathProof.to);
 const verifyPieces=(proof,dir)=>{
    let prev=proof.from;
    for(const piece of proof.pieces){
        const e=piece.envelope;
        assert(dir*(e.to-e.from)>=0);
        if(piece.segment===prev.segment)near(e.from,prev.u);
        else{assert.equal(piece.segment,prev.segment+dir);near(prev.u,dir===1?1:0);near(e.from,dir===1?0:1);}
        const controls=segment(chordLut.knots,piece.segment,false);
        for(let i=0;i<=32;i++){
            const u=i/32,v=bezier(...controls,e.from+(e.to-e.from)*u);
            const err=transform(p(v.x-(e.start.x+(e.end.x-e.start.x)*u),
                v.y-(e.start.y+(e.end.y-e.start.y)*u),v.z-(e.start.z+(e.end.z-e.start.z)*u)));
            assert(Math.hypot(err.x,err.y,err.z)<=e.upperDistance+1e-9);
        }
        prev={segment:piece.segment,u:e.to};
    }
    if(proof.pieces.length)assert.deepEqual(prev,proof.covered);
 };
 verifyPieces(pathProof,1);
 const backProof=planPiecewiseChordEnvelope(chordLut,.91,.12,chordOpts);
 assert.equal(backProof.status,'bounded');verifyPieces(backProof,-1);
 const partial=planPiecewiseChordEnvelope(chordLut,.12,.91,{...chordOpts,maxPieces:2});
 assert.equal(partial.status,'unresolved');assert.equal(partial.reason,'budget');
 assert.equal(partial.pieces.length,2);verifyPieces(partial,1);
 assert.notDeepEqual(partial.covered,partial.to);
 const noProof=planPiecewiseChordEnvelope(chordLut,.12,.91,{...chordOpts,maxNodes:1});
 assert.equal(noProof.reason,'budget');assert.equal(noProof.pieces.length,0);
 assert.deepEqual(noProof.covered,noProof.from);assert.equal(noProof.visited,1);
 const depthProof=planPiecewiseChordEnvelope(chordLut,.12,.91,{...chordOpts,maxDepth:0});
 assert.equal(depthProof.reason,'depth');assert.equal(depthProof.pieces.length,0);
 const progressProof=planProgressChordEnvelope(chordLut,.2,.8,chordOpts);
 assert.equal(progressProof.status,'bounded');
 near((progressProof.from.segment+progressProof.from.u)/chordLut.segments,
    parameterAtDistance(chordLut,.2*chordLut.total));
 near((progressProof.to.segment+progressProof.to.u)/chordLut.segments,
    parameterAtDistance(chordLut,.8*chordLut.total));
 verifyPieces(progressProof,1);
 const knotProof=planPiecewiseChordEnvelope(chordLut,.5,0,chordOpts);
 assert.equal(knotProof.status,'bounded');assert.equal(knotProof.pieces[0].segment,0);
 near(knotProof.pieces[0].envelope.from,1);
 const stationaryProof=planPiecewiseChordEnvelope(chordLut,.5,.5,chordOpts);
 assert.equal(stationaryProof.status,'bounded');assert.equal(stationaryProof.pieces.length,1);
 assert.deepEqual(stationaryProof.from,stationaryProof.covered);
 assert.throws(()=>planProgressChordEnvelope(chordLut,-.1,.8,chordOpts),/progress/);
 assert.throws(()=>planPiecewiseChordEnvelope(chordLut,0,1,{tolerance:0}),/budget/);
 assert.throws(()=>planPiecewiseChordEnvelope(chordLut,0,1,{...chordOpts,maxNodes:65536}),/budget/);

 // Continuous tangent and fixed-up envelopes: compare all sampled
 // ideal frame axes against the certified midpoint-relative bound.
 const tangentCurve=[p(0),p(1,0),p(2,1),p(3,1)];
 const planarUp=p(0,0,1);
 const frameAt=(controls,u,dir=1,hint=planarUp)=>{
    const forward=norm(mul(bezierTangent(...controls,u),dir));
    const right=norm(cross(hint,forward)),correctedUp=cross(forward,right);
    return [right,correctedUp,forward];
 };
 const checkFrame=(controls,from,to,dir=1,hint=planarUp)=>{
    const bound=boundCubicFixedUpEnvelope(controls,hint,from,to,dir);
    assert.equal(bound.status,'bounded',bound.reason);assert(Object.isFrozen(bound));
    const reference=frameAt(controls,bound.referenceU,dir,hint);
    for(let j=0;j<=500;j++){
        const u=from+(to-from)*j/500,f=frameAt(controls,u,dir,hint);
        assert(mag(sub(f[2],reference[2]))<=bound.unitDeviation+1e-10);
        assert(mag(bezierTangent(...controls,u))+1e-10>=bound.minDerivative);
        assert(mag(cross(norm(hint),f[2]))+1e-10>=bound.minUpCross);
        const frobenius=Math.hypot(...f.map((axis,i)=>mag(sub(axis,reference[i]))));
        // Frobenius can exceed 2; operator norm of rotation difference
        // cannot. For a non-saturated bound the Frobenius proof applies.
        if(bound.frameDisplacementFactor<2)
            assert(frobenius<=bound.frameDisplacementFactor+1e-10);
        for(const v of [p(1),p(0,1),p(0,0,1),norm(p(1,2,3))]){
            const transform=(basis)=>p(...['x','y','z'].map(k=>basis[0][k]*v.x+basis[1][k]*v.y+basis[2][k]*v.z));
            assert(mag(sub(transform(f),transform(reference)))<=bound.frameDisplacementFactor+1e-10);
        }
    }
    return bound;
 };
 const straightFrame=checkFrame([p(0),p(1),p(2),p(3)],0,1);
 assert(straightFrame.frameDisplacementFactor<1e-10);
 const broadFrame=checkFrame(tangentCurve,0,1);
 const narrowFrame=checkFrame(tangentCurve,.4,.6);
 assert(narrowFrame.frameDisplacementFactor<broadFrame.frameDisplacementFactor);
 assert(narrowFrame.frameDisplacementFactor<.3);
 checkFrame(tangentCurve,.6,.4,-1);
 checkFrame(tangentCurve,.5,.5);
 checkFrame([p(0),p(1,0,.1),p(2,.1,.2),p(3,.2,.3)],.2,.4,1,p(0,1));
 const tangentOnly=boundCubicTangentEnvelope(tangentCurve,.4,.6);
 assert.equal(tangentOnly.status,'bounded');near(tangentOnly.unitDeviation,narrowFrame.unitDeviation);
 const cusp=[p(0),p(1),p(1),p(0)];
 assert.equal(boundCubicTangentEnvelope(cusp,0,1).reason,'degenerate-tangent');
 assert.equal(boundCubicTangentEnvelope(cusp,.1,.2).status,'bounded');
 assert.equal(boundCubicFixedUpEnvelope([p(0),p(0,1),p(0,2),p(0,3)],p(0,1)).reason,'parallel-up');
 assert.equal(boundCubicFixedUpEnvelope([p(0),p(.001,1),p(.002,2),p(.003,3)],p(0,1)).reason,'parallel-up');
 assert.equal(boundCubicTangentEnvelope([p(0),p(0),p(1),p(2)]).reason,'degenerate-tangent');
 assert.equal(boundCubicTangentEnvelope([p(1e308),p(-1e308),p(1e308),p(-1e308)]).reason,'numeric-range');
 assert.throws(()=>boundCubicTangentEnvelope(tangentCurve,-.1,.5),/interval/);
 assert.throws(()=>boundCubicTangentEnvelope(tangentCurve,0,1,0),/direction/);
 assert.throws(()=>boundCubicFixedUpEnvelope(tangentCurve,p(NaN)),/hint/);

 // Combined ideal pose envelope: test points of a rigid object against
 // the frozen midpoint frame translated along the paired chord.
 const poseKnots=[
    {position:p(0),tangentIn:p(0),tangentOut:p(1,0),mode:4},
    {position:p(3,1),tangentIn:p(-1,0),tangentOut:p(1,0),mode:4},
    {position:p(6,0),tangentIn:p(-1,0),tangentOut:p(0),mode:4}
 ];
 const poseLut=buildArcLUT(poseKnots,false,32);
 {
 const opts={upHint:p(0,1,0)},left=[p(-3),p(-2),p(-1),p(0)],
     aligned=[p(0),p(2),p(3),p(4)],corner=[p(0),p(0,0,1),p(0,0,2),p(0,0,3)],
     reversal=[p(0),p(-1),p(-2),p(-3)];
 const a=analyzeKnotFrameContinuity(left,aligned,opts);
 assert.equal(a.status,'bounded');assert.equal(a.classification,'aligned');
 assert(a.frameUpper<1e-6);assert(a.outgoingMinDerivative>a.incomingMinDerivative);
 assert(Object.isFrozen(a));
 const b=analyzeKnotFrameContinuity(left,corner,opts);
 assert.equal(b.status,'bounded');assert.equal(b.classification,'corner');
 assert(b.tangentLower<=Math.SQRT2&&b.tangentUpper>=Math.SQRT2);
 assert(b.frameUpper>=Math.SQRT2&&b.frameUpper<=2);
 const reverse=analyzeKnotFrameContinuity(left,aligned,{...opts,direction:-1});
 assert.equal(reverse.classification,'aligned');assert(reverse.incomingMinDerivative>reverse.outgoingMinDerivative);
 const rev=analyzeKnotFrameContinuity(left,reversal,opts);
 assert.equal(rev.classification,'reversal');assert.equal(rev.frameUpper,2);
 const oblique=[p(0),p(.3,.4,1),p(1,1,2),p(2,1,3)];
 const ob=analyzeKnotFrameContinuity(left,oblique,opts);
 assert.equal(ob.status,'bounded');
 const f1=frameAt(left,1,1,opts.upHint),f2=frameAt(oblique,0,1,opts.upHint);
 for(const v of [p(1),p(0,1),p(0,0,1),norm(p(1,2,3))]){
  const transform=basis=>p(...['x','y','z'].map(k=>basis[0][k]*v.x+basis[1][k]*v.y+basis[2][k]*v.z));
  assert(mag(sub(transform(f1),transform(f2)))<=ob.frameUpper+1e-12);
 }
 assert.equal(analyzeKnotFrameContinuity(left,[p(0),p(0),p(1),p(2)],opts).reason,'degenerate-tangent');
 assert.equal(analyzeKnotFrameContinuity(left,[p(0),p(0,1),p(0,2),p(0,3)],opts).reason,'parallel-up');
 assert.equal(analyzeKnotFrameContinuity(left,[p(.01),p(1),p(2),p(3)],opts).reason,'disconnected');
 assert.throws(()=>analyzeKnotFrameContinuity(left,aligned,{...opts,alignedTolerance:1}),/threshold/);
 const span=analyzeCrossKnotFrameContinuity(poseLut,.1,.9,{upHint:planarUp});
 assert.equal(span.status,'bounded');assert.equal(span.expectedKnots,1);assert.equal(span.knots[0].knot,1);
 assert.equal(span.knots[0].continuity.classification,'aligned');
 assert(Object.isFrozen(span.knots));
 const backward=analyzeCrossKnotFrameContinuity(poseLut,.5,.25,{upHint:planarUp,direction:-1});
 assert.equal(backward.examined,1);assert.equal(backward.status,'bounded');
 assert.equal(analyzeCrossKnotFrameContinuity(poseLut,.25,.5,{upHint:planarUp,maxKnots:0}).reason,'budget');
 assert.equal(analyzeCrossKnotFrameContinuity(poseLut,.5,.5,{upHint:planarUp}).examined,0);
 assert.equal(analyzeCrossKnotFrameContinuity(poseLut,.9,.1,{upHint:planarUp}).reason,'unsupported-range');
 }

 const poseOpts={tolerance:.05,upHint:planarUp,pivotRadius:2,maxNodes:2048,maxPieces:256};
 const poseEnvelope=planPiecewisePoseEnvelope(poseLut,.1,.9,poseOpts);
 assert.equal(poseEnvelope.status,'bounded',poseEnvelope.reason);
 assert.equal(poseEnvelope.model,'cubic-fixed-up-frozen-frame');
 assert(poseEnvelope.pieces.length>2);assert(poseEnvelope.maxPadding<=poseOpts.tolerance);
 assert(Object.isFrozen(poseEnvelope.pieces));assert(Object.isFrozen(poseEnvelope.upHint));
 const verifyPoseEnvelope=(plan,affine)=>{
    for(const piece of plan.pieces){
        const e=piece.envelope,controls=segment(poseLut.knots,piece.segment,false),
            ref=frameAt(controls,piece.frame.referenceU,plan.direction,plan.upHint);
        assert(piece.totalPadding>=e.upperDistance+piece.rotationPadding);
        assert(piece.totalPadding<=poseOpts.tolerance);
        for(let j=0;j<=32;j++){
            const u=j/32,t=e.from+(e.to-e.from)*u,center=bezier(...controls,t),
                chord=p(e.start.x+(e.end.x-e.start.x)*u,e.start.y+(e.end.y-e.start.y)*u,e.start.z+(e.end.z-e.start.z)*u),
                f=frameAt(controls,t,plan.direction,plan.upHint);
            const delta=affine?transform(sub(center,chord)):sub(center,chord);
            for(const v of [p(2),p(0,2),p(0,0,2),mul(norm(p(1,2,3)),2)]){
                const rotation=(basis)=>p(...['x','y','z'].map(k=>basis[0][k]*v.x+basis[1][k]*v.y+basis[2][k]*v.z));
                const moved=sub(rotation(f),rotation(ref));
                assert(mag(p(delta.x+moved.x,delta.y+moved.y,delta.z+moved.z))<=piece.totalPadding+1e-9);
            }
        }
    }
 };
 verifyPoseEnvelope(poseEnvelope,false);
 const reversePose=planPiecewisePoseEnvelope(poseLut,.9,.1,{...poseOpts,direction:-1});
 assert.equal(reversePose.status,'bounded');assert.equal(reversePose.direction,-1);
 verifyPoseEnvelope(reversePose,false);
 const affinePose=planPiecewisePoseEnvelope(poseLut,.2,.8,{...poseOpts,worldLinear:metric});
 assert.equal(affinePose.status,'bounded');verifyPoseEnvelope(affinePose,true);
 const smallOrbit=planPiecewisePoseEnvelope(poseLut,.1,.9,{...poseOpts,pivotRadius:.1});
 assert.equal(smallOrbit.status,'bounded');assert(smallOrbit.pieces.length<poseEnvelope.pieces.length);
 const limitedPose=planPiecewisePoseEnvelope(poseLut,.1,.9,{...poseOpts,maxPieces:2});
 assert.equal(limitedPose.reason,'budget');assert.equal(limitedPose.pieces.length,2);
 assert.deepEqual(limitedPose.covered,{segment:limitedPose.pieces[1].segment,u:limitedPose.pieces[1].envelope.to});
 assert.notDeepEqual(limitedPose.covered,limitedPose.to);
 const nodeLimited=planPiecewisePoseEnvelope(poseLut,.1,.9,{...poseOpts,maxNodes:1});
 assert.equal(nodeLimited.reason,'budget');assert.equal(nodeLimited.pieces.length,0);
 assert.equal(nodeLimited.visited,1);assert.deepEqual(nodeLimited.covered,nodeLimited.from);
 const poseProgress=planProgressPoseEnvelope(poseLut,.2,.8,poseOpts);
 assert.equal(poseProgress.status,'bounded');
 near((poseProgress.from.segment+poseProgress.from.u)/poseLut.segments,parameterAtDistance(poseLut,.2*poseLut.total));
 const knotPose=planPiecewisePoseEnvelope(poseLut,.25,.5,poseOpts);
 assert.equal(knotPose.status,'bounded');
 assert.equal(knotPose.pieces.at(-1).segment,1);near(knotPose.pieces.at(-1).envelope.from,0);
 near(knotPose.pieces.at(-1).envelope.to,0);
 const reverseKnotPose=planPiecewisePoseEnvelope(poseLut,.5,.25,{...poseOpts,direction:-1});
 assert.equal(reverseKnotPose.status,'bounded');assert.equal(reverseKnotPose.pieces[0].segment,1);
 near(reverseKnotPose.pieces[0].envelope.to,0);
 const singularLut=buildArcLUT([{position:p(0),tangentIn:p(0),tangentOut:p(0),mode:4},
    {position:p(3),tangentIn:p(-1),tangentOut:p(0),mode:4}],false,32);
 const singularPose=planPiecewisePoseEnvelope(singularLut,0,1,{...poseOpts,maxDepth:16});
 assert.equal(singularPose.status,'unresolved');assert.equal(singularPose.reason,'degenerate-tangent');
 assert.equal(singularPose.pieces.length,0);
 const parallelPose=planPiecewisePoseEnvelope(poseLut,0,0,{...poseOpts,upHint:p(1)});
 assert.equal(parallelPose.reason,'parallel-up');
 assert.throws(()=>planPiecewisePoseEnvelope(poseLut,0,1,{...poseOpts,pivotRadius:101}),/settings/);
 assert.throws(()=>planProgressPoseEnvelope(poseLut,-.1,1,poseOpts),/progress/);

 {
 const revisionRegistry=new SplineProximityRegistry(),o={};
 const initial=revisionRegistry.staticRevision;
 revisionRegistry.set(o,p(2),.2);
 const published=revisionRegistry.staticRevision;assert.notEqual(published,initial);
 revisionRegistry.limit({},()=>p(0),.1,0,2);
 assert.equal(revisionRegistry.staticRevision,published);
 revisionRegistry.set(o,p(2),.2);assert.notEqual(revisionRegistry.staticRevision,published);
 const republished=revisionRegistry.staticRevision;
 revisionRegistry.remove(o);assert.notEqual(revisionRegistry.staticRevision,republished);
 const removed=revisionRegistry.staticRevision;
 revisionRegistry.clear();assert.notEqual(revisionRegistry.staticRevision,removed);
 }

 {
 // Explicit frame budget shared across owners and query families.
 const reg=new SplineProximityRegistry(),one={},two={},obstacle={};
 const piece={start:p(0),end:p(2),shape:{kind:'sphere',center:p(0),radius:.2},padding:0};
 const shape=piece.shape,motion={pivot:p(0),displacement:p(2),axis:p(0,1),angle:0};
 const limits={maxDispatches:3,maxPairTests:2,maxRigidIntervals:8};
 const frame=reg.createFrameQueryBudget(limits);
 limits.maxPairTests=99; // detached configuration
 reg.set(obstacle,p(1,.5),.2);
 const before=reg.getTelemetry().queries;
 const first=frame.limitFrozenFramePieces(one,[piece],0,0);
 assert.equal(first.status,'clear');assert.equal(first.pairTests,2);
 assert.equal(frame.snapshot().pairTests,2);
 assert.equal(frame.snapshot().remainingPairTests,0);
 const blocked=frame.limitFrozenFramePieces(two,[piece],0,0);
 assert.equal(blocked.status,'budget');assert.equal(blocked.clearedPieces,0);
 assert.equal(reg.getTelemetry().queries,before+1);
 const rigid=frame.limitRigidPrimitive(two,shape,motion,0);
 assert(rigid.rigidShapeSweep);assert(frame.snapshot().rigidIntervals<=8);
 assert.equal(frame.snapshot().dispatches,2);
 const snap=frame.close();assert(snap.closed);assert(Object.isFrozen(snap));
 assert.equal(frame.limitRigidPrimitive(one,shape,motion,0).fraction,0);
 assert.equal(frame.limitFrozenFramePieces(one,[piece],0,0).status,'budget');
 assert.equal(frame.snapshot().denied,3);
 assert.equal(reg.getTelemetry().queries,before+2);
 const next=reg.createFrameQueryBudget({maxDispatches:1,maxPairTests:10,maxRigidIntervals:10});
 assert.equal(next.limitFrozenFramePieces(one,[piece],0,0).status,'clear');
 assert.equal(next.limitRigidPrimitive(two,shape,motion,0).rigidShapeSweep.status,'budget');
 assert.equal(next.snapshot().dispatches,1);
 // Reserve whole dispatch count; no partial admission if it cannot fit.
 const small=reg.createFrameQueryBudget({maxDispatches:1,maxPairTests:10,maxRigidIntervals:10});
 assert.equal(small.limitFrozenFramePieces(one,[piece,{...piece,start:p(2),end:p(4),shape:{...shape,center:p(2)}}],0,0).status,'budget');
 assert.equal(small.snapshot().dispatches,0);
 // Empty registry still charges dispatch, but refunds unused narrowphase.
 const empty=new SplineProximityRegistry(),refund=empty.createFrameQueryBudget({maxDispatches:2,maxPairTests:1,maxRigidIntervals:1});
 assert.equal(refund.limitFrozenFramePieces(one,[piece],0,0).status,'clear');
 assert.equal(refund.snapshot().pairTests,0);
 assert.equal(refund.limitRigidPrimitive(two,shape,motion,0).rigidShapeSweep.status,'clear');
 assert.equal(refund.snapshot().rigidIntervals,0);assert.equal(refund.snapshot().dispatches,2);
 // Exceptions retain conservative reservations, even before dispatch.
 const failed=empty.createFrameQueryBudget({maxDispatches:2,maxPairTests:5,maxRigidIntervals:4});
 assert.throws(()=>failed.limitFrozenFramePieces(one,[{...piece,padding:NaN}],0,0),/piece/);
 assert.equal(failed.snapshot().pairTests,5);assert.equal(failed.snapshot().dispatches,1);
 assert.equal(failed.snapshot().failed,1);assert.equal(failed.snapshot().busy,false);
 assert.equal(failed.limitFrozenFramePieces(two,[piece],0,0).status,'budget');
 // A profiling callback may reenter. The reservation remains active.
 const reentrant=empty.createFrameQueryBudget({maxDispatches:2,maxPairTests:5,maxRigidIntervals:4});
 let called=0;
 empty.startProfiling(()=>{
    if(called++===0)assert.equal(reentrant.limitRigidPrimitive(two,shape,motion,0).rigidShapeSweep.status,'budget');
    return called;
 });
 assert.equal(reentrant.limitFrozenFramePieces(one,[piece],0,0).status,'clear');
 empty.stopProfiling();
 assert.equal(reentrant.snapshot().denied,1);assert.equal(reentrant.snapshot().dispatches,1);
 assert.equal(reentrant.snapshot().rigidIntervals,0);
 assert.throws(()=>reg.createFrameQueryBudget({maxDispatches:-1,maxPairTests:0,maxRigidIntervals:0}),/budget/);
 }


 {
 // Shared broadphase budget: charge cell lookups and owner entries before
 // work, including self. Never run narrowphase on an incomplete candidate map.
 const reg=new SplineProximityRegistry(),owner={},other={},late={};
 const shape={kind:'sphere',center:p(0),radius:.2},piece={start:p(0),end:p(2),shape,padding:0};
 const motion={pivot:p(0),displacement:p(2),axis:p(0,1),angle:0};
 const limits={maxDispatches:8,maxPairTests:32,maxRigidIntervals:32};
 const zero=reg.createFrameQueryBudget({...limits,maxBroadphaseCells:0});
 assert.equal(zero.limitFrozenFramePieces(owner,[piece],0,0).broadphaseBudgetExhausted,true);
 assert.equal(zero.snapshot().broadphase.cells,0);
 assert.equal(zero.snapshot().pairTests,0);assert.equal(zero.snapshot().dispatches,1);
 reg.set(owner,p(0),.2);reg.set(other,p(1,.5),.2);reg.set(late,p(1),.2);
 const cap=reg.createFrameQueryBudget({...limits,maxBroadphaseCandidates:2});
 const partial=cap.limitFrozenFramePieces(owner,[piece],0,0);
 assert.equal(partial.status,'budget');assert.equal(partial.broadphaseBudgetExhausted,true);
 assert.equal(partial.clearedPieces,0);assert.equal(partial.pairTests,0);
 assert.equal(cap.snapshot().broadphase.candidates,2);
 assert.equal(cap.snapshot().broadphase.remainingCandidates,0);
 const rigid=cap.limitRigidPrimitive(other,shape,motion,0);
 assert.equal(rigid.fraction,0);assert.equal(rigid.rigidShapeSweep.status,'budget');
 assert.equal(rigid.broadphaseBudgetExhausted,true);
 assert.equal(cap.snapshot().broadphase.exhaustedQueries,2);
 assert.equal(cap.snapshot().broadphase.candidates,2);
 assert.equal(cap.snapshot().rigidIntervals,0);
 assert(Object.isFrozen(cap.close().broadphase));
 // Exactly sufficient budget completes and retains the late obstacle.
 const enough=reg.createFrameQueryBudget({...limits,maxBroadphaseCells:8,maxBroadphaseCandidates:3});
 const expected=reg.limitFrozenFramePieces(owner,[piece],0,0);
 assert.equal(expected.status,'uncertain');
 assert.deepEqual(enough.limitFrozenFramePieces(owner,[piece],0,0),expected);
 assert.equal(enough.snapshot().broadphase.cells,8);
 assert.equal(enough.snapshot().broadphase.candidates,3);
 assert.equal(enough.snapshot().broadphase.remainingCells,0);
 // Oversized query falls back to all entries; no cell lookup is charged.
 const far={...piece,end:p(100000)};
 const fallback=reg.createFrameQueryBudget({...limits,maxBroadphaseCells:0,maxBroadphaseCandidates:2});
 assert.equal(fallback.limitFrozenFramePieces(owner,[far],0,0).broadphaseBudgetExhausted,true);
 assert.equal(fallback.snapshot().broadphase.cells,0);
 assert.equal(fallback.snapshot().broadphase.candidates,2);
 assert(reg.getTelemetry().lastFallback);
 const completeFallback=reg.createFrameQueryBudget({...limits,maxBroadphaseCells:0,maxBroadphaseCandidates:3});
 assert.equal(completeFallback.limitFrozenFramePieces(owner,[far],0,0).status,'uncertain');
 assert.equal(completeFallback.snapshot().broadphase.candidates,3);
 // Multi-piece budget preserves diagnostic prefix accounting but no full
 // clearance; second dispatch may not use its incomplete candidate map.
 const multi=new SplineProximityRegistry();
 multi.set(late,p(100),.2);
 const second={start:p(2),end:p(100),shape:{...shape,center:p(2)},padding:0};
 const shared=multi.createFrameQueryBudget({...limits,maxBroadphaseCandidates:0});
 const prefix=shared.limitFrozenFramePieces(owner,[piece,second],0,0);
 assert.equal(prefix.status,'budget');assert.equal(prefix.clearedPieces,1);
 assert.equal(prefix.broadphaseBudgetExhausted,true);assert.equal(shared.snapshot().dispatches,2);
 // Scheduler propagates the reason and does not treat broadphase failure
 // as evidence for increasing the narrowphase learned cap.
 const scheduler=new SplineFrameQueryScheduler(reg);
 const scheduled=scheduler.runFrame([{owner,kind:'frozen',pieces:[piece],safetyGap:0,modelAllowance:0}],
    {...limits,maxBroadphaseCandidates:0},{initialPairTests:4});
 assert.equal(scheduled.results[0].reason,'broadphase-budget');
 assert.equal(scheduled.results[0].allocation.nextWorkCap,4);
 assert.equal(scheduled.budget.broadphase.exhaustedQueries,1);
 assert.equal(reg.createFrameQueryBudget(limits).snapshot().broadphase,undefined);
 assert.throws(()=>reg.createFrameQueryBudget({...limits,maxBroadphaseCells:-1}),/broadphase/);
 assert.throws(()=>reg.createFrameQueryBudget({...limits,maxBroadphaseCandidates:1.5}),/broadphase/);
 }

 {
 // Round-robin opportunity, independent of input ordering and budget
 // exhaustion. Use real registry queries, not mocked query costs.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const owners=Array.from({length:4},()=>({})),piece={start:p(0),end:p(2),
    shape:{kind:'sphere',center:p(0),radius:.2},padding:0};
 const requests=owners.map(owner=>({owner,kind:'frozen',pieces:[piece],safetyGap:0,modelAllowance:0}));
 const limits={maxDispatches:1,maxPairTests:8,maxRigidIntervals:8};
 for(let i=0;i<8;i++){
    const frame=scheduler.runFrame(i%2?[...requests].reverse():requests,limits);
    assert.equal(frame.results[0].owner,owners[i%4]);
    assert.equal(frame.results[0].status,'clear');
    assert(frame.results.slice(1).every(x=>x.status==='budget'));
    assert.equal(frame.budget.dispatches,1);assert(frame.budget.closed);
    assert(frame.stable);assert.equal(frame.nativeCertified,false);
    assert.equal(frame.runtimeAuthority,'orbit-sphere');assert(Object.isFrozen(frame.results));
 }
 const newcomer={owner:{},kind:'rigid',shape:piece.shape,
    motion:{pivot:p(0),displacement:p(2),axis:p(0,1),angle:0},safetyGap:0};
 const churn=scheduler.runFrame([newcomer,requests[2],requests[1]],limits);
 assert.equal(churn.results[0].owner,owners[1]);
 assert.equal(churn.results[1].owner,owners[2]);assert.equal(churn.results[2].owner,newcomer.owner);
 assert.equal(scheduler.runFrame([newcomer,requests[1],requests[2]],limits).results[0].owner,owners[2]);
 const rigidFirst=scheduler.runFrame([requests[2],newcomer,requests[1]],limits);
 assert.equal(rigidFirst.results[0].owner,newcomer.owner);assert.equal(rigidFirst.results[0].status,'clear');
 assert.throws(()=>scheduler.runFrame([requests[0],requests[0]],limits),/duplicate/);
 scheduler.reset();
 const malformed={...requests[0],pieces:[{...piece,padding:NaN}]};
 const failed=scheduler.runFrame([malformed,requests[1]],limits);
 assert.equal(failed.results[0].status,'failed');assert.equal(failed.results[0].report,null);
 assert.equal(failed.results[1].status,'budget');assert.equal(failed.budget.failed,1);
 // A publication in a profiling callback invalidates earlier and
 // current diagnostics, even though the numerical query was clear.
 scheduler.reset();let calls=0;
 reg.startProfiling(()=>{
    if(++calls===2){
        assert.throws(()=>scheduler.runFrame(requests,limits),/busy/);
        reg.set({},p(100),.2);
    }
    return calls;
 });
 const stale=scheduler.runFrame(requests.slice(0,2),{...limits,maxDispatches:2});
 reg.stopProfiling();
 assert(!stale.stable);assert(stale.results.every(x=>x.status==='stale'));
 assert(stale.results.every(x=>x.report.status==='clear'));
 scheduler.runFrame([],limits);
 assert.equal(scheduler.runFrame([requests[3],requests[0]],limits).results[0].owner,owners[3]);
 }


 {
 // Adaptive learning is opt-in. A real indexed pair query needs two
 // segment tests; initially allow one, then escalate after exhaustion.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const a={},b={},c={},piece={start:p(0),end:p(2),shape:{kind:'sphere',center:p(0),radius:.2},padding:0};
 reg.set({},p(1,.5),.2);
 const request=(owner,part=piece)=>({owner,kind:'frozen',pieces:[part],safetyGap:0,modelAllowance:0});
 const cheap={...piece,start:p(30),end:p(32),shape:{...piece.shape,center:p(30)}};
 const requests=[request(a),request(b,cheap),request(c,cheap)],limits={maxDispatches:2,maxPairTests:8,maxRigidIntervals:8};
 const policy={initialPairTests:1,initialRigidIntervals:1,headroom:1.5};
 const first=scheduler.runFrame(requests,limits,policy);
 assert.equal(first.policy,'adaptive');
 assert.equal(first.results[0].status,'budget');assert.equal(first.results[0].report.pairTests,1);
 assert.equal(first.results[0].allocation.nextWorkCap,2);
 assert.equal(first.results[1].status,'clear');assert.equal(first.results[2].status,'budget');
 assert.equal(first.results[2].allocation.nextWorkCap,1);
 const second=scheduler.runFrame([...requests].reverse(),limits,policy);
 assert.equal(second.results[0].owner,c);assert.equal(second.results[1].owner,a);
 assert.equal(second.results[1].status,'clear');assert.equal(second.results[1].allocation.effectiveWorkCap,2);
 assert.equal(second.results[1].allocation.nextWorkCap,3);
 assert.equal(second.results[0].allocation.deferredFrames,1);
 assert(Object.isFrozen(second.results[1].allocation));
 // Explicit caller caps remain authoritative even as history grows.
 const clamped=scheduler.runFrame([{...requests[0],maxPairTests:1}],limits,policy);
 assert.equal(clamped.results[0].allocation.effectiveWorkCap,1);
 assert.equal(clamped.results[0].status,'budget');
 assert(clamped.budget.pairTests<=limits.maxPairTests);
 // Absent owners lose history; changing kind also resets the estimate.
 const again=scheduler.runFrame([requests[1]],limits,policy);
 assert.equal(again.results[0].allocation.deferredFrames,0);
 assert.equal(again.results[0].allocation.effectiveWorkCap,1);
 const rigid={owner:b,kind:'rigid',shape:cheap.shape,
    motion:{pivot:cheap.start,displacement:p(2),axis:p(0,1),angle:0},safetyGap:0};
 const switched=scheduler.runFrame([rigid],limits,{...policy,initialRigidIntervals:5});
 assert.equal(switched.results[0].allocation.effectiveWorkCap,5);
 assert.equal(switched.results[0].status,'clear');
 const rr=scheduler.runFrame([requests[0]],limits);
 assert.equal(rr.policy,'round-robin');assert.equal(rr.results[0].allocation,undefined);
 const reset=scheduler.runFrame([requests[0]],limits,policy);
 assert.equal(reset.results[0].allocation.effectiveWorkCap,1);
 assert.throws(()=>scheduler.runFrame(requests,limits,{headroom:0}),/policy/);
 // Stale results must not lower a learned cap, even when zero work
 // was observed. Publication happens inside an indexed query.
 scheduler.reset();let calls=0;
 reg.startProfiling(()=>{if(++calls===2)reg.set({},p(100),.2);return calls;});
 const stale=scheduler.runFrame([request(b,cheap)],limits,{...policy,initialPairTests:6});
 reg.stopProfiling();
 assert.equal(stale.results[0].status,'stale');
 assert.equal(stale.results[0].allocation.nextWorkCap,6);
 }


 {
 // Hysteresis: learn a high cap with real pair work, preserve it across
 // transient cheap start holds and empty corridors, then decay slowly.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg),owner={};
 const shape={kind:'sphere',center:p(0),radius:.2},piece={start:p(0),end:p(2),shape,padding:0};
 const request={owner,kind:'frozen',pieces:[piece],safetyGap:0,modelAllowance:0};
 const policy={initialPairTests:2,initialRigidIntervals:2,headroom:1.5,costLearning:'hysteresis',shrinkAfter:3};
 const limits={maxDispatches:1,maxPairTests:32,maxRigidIntervals:32};
 const near=Array.from({length:4},()=>({}));
 for(let i=0;i<4;i++)reg.set(near[i],p(.3+i*.3,.5),.2);
 const run=(l=limits,r=request)=>scheduler.runFrame([r],l,policy).results[0];
 const a=run();assert.equal(a.status,'budget');assert.equal(a.allocation.nextWorkCap,4);
 const b=run();assert.equal(b.status,'budget');assert.equal(b.allocation.nextWorkCap,8);
 const learned=run();assert.equal(learned.status,'clear');assert.equal(learned.report.pairTests,8);
 assert.equal(learned.allocation.nextWorkCap,12);
 // Frame clipping is not evidence that the owner needs more than its
 // learned cap. Nor is an explicitly smaller caller cap.
 const clipped=run({...limits,maxPairTests:2});
 assert.equal(clipped.status,'budget');assert(clipped.allocation.frameClipped);
 assert.equal(clipped.allocation.nextWorkCap,12);
 const caller=run(limits,{...request,maxPairTests:2});
 assert.equal(caller.status,'budget');assert(!caller.allocation.frameClipped);
 assert.equal(caller.allocation.nextWorkCap,12);
 for(const id of near)reg.remove(id);
 const cheap1=run(),cheap2=run(),cheap3=run();
 assert.equal(cheap1.status,'clear');assert.equal(cheap1.allocation.nextWorkCap,12);
 assert.equal(cheap2.allocation.lowCostStreak,2);
 assert.equal(cheap3.allocation.nextWorkCap,6);assert.equal(cheap3.allocation.lowCostStreak,0);
 for(let i=0;i<3;i++)run();
 const floor=run();assert(floor.allocation.nextWorkCap>=2);
 // New learning policy resets prior cap and age; legacy remains default.
 const old=scheduler.runFrame([request],limits,{initialPairTests:7}).results[0];
 assert.equal(old.allocation.effectiveWorkCap,7);assert.equal(old.allocation.nextWorkCap,1);
 assert.throws(()=>scheduler.runFrame([request],limits,{...policy,shrinkAfter:1}),/policy/);
 }


 {
 // Packing defers a previously expensive request when only a tail
 // remains, then serves a cheap request and an independent rigid one.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const owners=[{},{},{},{}];
 const frozen=(owner,x)=>{const start=p(x),end=p(x+2),shape={kind:'sphere',center:start,radius:.2};
    return {owner,kind:'frozen',pieces:[{start,end,shape,padding:0}],safetyGap:0,modelAllowance:0};};
 const rigid={owner:owners[0],kind:'rigid',shape:{kind:'sphere',center:p(90),radius:.2},
    motion:{pivot:p(90),displacement:p(2),axis:p(0,1),angle:0},safetyGap:0};
 const cheap1=frozen(owners[1],0),expensive=frozen(owners[2],30),cheap2=frozen(owners[3],60);
 reg.set({},p(1,.5),.2);reg.set({},p(30.5,.5),.2);reg.set({},p(31.5,.5),.2);reg.set({},p(61,.5),.2);
 const requests=[rigid,cheap1,expensive,cheap2];
 const policy={initialPairTests:8,initialRigidIntervals:8,workPacking:true,protectAfter:2};
 const limits={maxDispatches:4,maxPairTests:8,maxRigidIntervals:8};
 const warm=scheduler.runFrame(requests,limits,policy);
 assert(warm.results.every(r=>r.status==='clear'));assert.equal(warm.packingSkipped,0);
 assert.equal(warm.budget.pairTests,8);
 const constrained={...limits,maxPairTests:4},before=reg.getTelemetry().queries;
 const packed=scheduler.runFrame(requests,constrained,policy);
 assert.equal(packed.packingSkipped,1);assert.equal(packed.results[0].owner,cheap1.owner);
 const skipped=packed.results.find(r=>r.owner===expensive.owner);
 assert.equal(skipped.status,'budget');assert.equal(skipped.reason,'packing-tail');
 assert.equal(skipped.report.clearedPieces,0);assert.equal(skipped.report.pairTests,0);
 assert.equal(skipped.allocation.estimatedWork,4);assert.equal(skipped.allocation.effectiveWorkCap,0);
 assert.equal(skipped.allocation.nextWorkCap,6);assert(skipped.allocation.packingSkipped);
 assert.equal(packed.results.find(r=>r.owner===cheap2.owner).status,'clear');
 assert.equal(packed.results.find(r=>r.owner===rigid.owner).status,'clear');
 assert.equal(packed.budget.pairTests,4);assert.equal(packed.budget.dispatches,3);
 assert.equal(reg.getTelemetry().queries-before,3);
 // A deferred owner is first next frame and protected from packing.
 const next=scheduler.runFrame(requests,constrained,policy);
 assert.equal(next.results[0].owner,expensive.owner);assert.equal(next.results[0].status,'clear');
 assert.equal(next.results[0].allocation.deferredFrames,1);
 // Default/disabled policy still attempts clipped work.
 const baseline=new SplineFrameQueryScheduler(reg);
 baseline.runFrame(requests,limits,{...policy,workPacking:false});
 const old=baseline.runFrame(requests,constrained,{...policy,workPacking:false});
 assert.equal(old.packingSkipped,0);
 assert.equal(old.results.find(r=>r.owner===expensive.owner).report.pairTests,2);
 assert.equal(old.results.find(r=>r.owner===cheap2.owner).status,'budget');
 assert.throws(()=>scheduler.runFrame(requests,limits,{...policy,protectAfter:0}),/policy/);
 }

 {
 // Broadphase packing learns only stable completed queries. A predicted
 // expensive tail can defer without spending cells and leave work for cheap
 // owners; the aged expensive owner receives the next frame's first attempt.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const make=(x,length)=>({owner:{},kind:'frozen',pieces:[{start:p(x),end:p(x+length),
    shape:{kind:'sphere',center:p(x),radius:.2},padding:0}],safetyGap:0,modelAllowance:0});
 const cheap1=make(0,2),expensive=make(48,26),cheap2=make(120,2);
 const requests=[cheap1,expensive,cheap2],limits={maxDispatches:3,maxPairTests:64,maxRigidIntervals:64,
    maxBroadphaseCells:40,maxBroadphaseCandidates:64};
 const policy={broadphasePacking:true,protectAfter:8};
 // Warm then rotate ring to its original first slot (three requests).
 for(let i=0;i<3;i++){
   const warm=scheduler.runFrame(requests,limits,policy);
   assert(warm.results.every(r=>r.status==='clear'));assert.equal(warm.broadphasePackingSkipped,0);
 }
 const constrained={...limits,maxBroadphaseCells:24};
 const packed=scheduler.runFrame(requests,constrained,policy);
 assert.equal(packed.results[0].owner,cheap1.owner);
 const skipped=packed.results.find(r=>r.owner===expensive.owner);
 assert.equal(skipped.status,'budget');assert.equal(skipped.reason,'broadphase-packing-tail');
 assert.equal(skipped.report.clearedPieces,0);assert.equal(skipped.allocation.usedBroadphase,null);
 assert.equal(skipped.allocation.estimatedBroadphase.cells,20);
 assert.equal(packed.broadphasePackingSkipped,1);assert.equal(packed.packingSkipped,1);
 assert.equal(packed.results.find(r=>r.owner===cheap2.owner).status,'clear');
 assert.equal(packed.budget.broadphase.cells,16);assert.equal(packed.budget.broadphase.exhaustedQueries,0);
 const next=scheduler.runFrame(requests,constrained,policy);
 assert.equal(next.results[0].owner,expensive.owner);assert.equal(next.results[0].status,'clear');
 // First per kind is protected, and disabling the feature forgets estimates.
 const switched={owner:expensive.owner,kind:'rigid',shape:expensive.pieces[0].shape,
    motion:{pivot:p(48),displacement:p(26),axis:p(0,1),angle:0},safetyGap:0};
 const switchedFrame=scheduler.runFrame([switched],limits,policy);
 assert.equal(switchedFrame.results[0].allocation.estimatedBroadphase,null);
 assert.equal(switchedFrame.results[0].status,'clear');
 scheduler.runFrame([switched],limits,{broadphasePacking:false});
 const enabled=scheduler.runFrame([switched],limits,policy);
 assert.equal(enabled.results[0].allocation.estimatedBroadphase,null);
 assert.throws(()=>scheduler.runFrame([],limits,{broadphasePacking:'yes'}),/policy/);
 // Candidate-only pressure, with the contact oracle behind the skipped tail.
 const candidateScheduler=new SplineFrameQueryScheduler(reg);
 const a=make(0,2),b=make(48,2),c=make(120,2);
 reg.set({},p(0),.2);for(let i=0;i<4;i++)reg.set({},p(48),.2);reg.set({},p(120),.2);
 const all=[a,b,c],candidateLimits={...limits,maxBroadphaseCandidates:6};
 for(let i=0;i<3;i++)assert(candidateScheduler.runFrame(all,candidateLimits,policy).results.every(r=>r.status==='uncertain'));
 const tail=candidateScheduler.runFrame(all,{...candidateLimits,maxBroadphaseCandidates:4},policy);
 assert.equal(tail.broadphasePackingSkipped,1);assert.equal(tail.results[1].reason,'broadphase-packing-tail');
 assert.equal(tail.results[1].allocation.estimatedBroadphase.candidates,4);
 assert.equal(tail.results[2].status,'uncertain');assert.equal(tail.budget.broadphase.candidates,2);
 const retry=candidateScheduler.runFrame(all,{...candidateLimits,maxBroadphaseCandidates:4},policy);
 assert.equal(retry.results[0].owner,b.owner);assert.equal(retry.results[0].status,'uncertain');
 }

 {
 // Full-budget evidence only; clipped-tail failures never enter cooldown.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const make=(x,length)=>({owner:{},kind:'frozen',pieces:[{start:p(x),end:p(x+length),
    shape:{kind:'sphere',center:p(x),radius:.2},padding:0}],safetyGap:0,modelAllowance:0});
 const expensive=make(0,80),cheap=make(240,2);
 const limits={maxDispatches:4,maxPairTests:64,maxRigidIntervals:64,maxBroadphaseCells:32,maxBroadphaseCandidates:64};
 const policy={broadphaseRetryFrames:2,broadphasePacking:true};
 const first=scheduler.runFrame([expensive,cheap],limits,policy);
 assert.equal(first.fullBroadphaseBudgetExhaustions,1);
 assert.equal(first.results[0].allocation.fullBroadphaseBudgetExhausted,true);
 assert.equal(first.results[0].allocation.broadphaseRetryRemaining,2);
 assert.equal(first.results[1].allocation.fullBroadphaseBudgetExhausted,false);
 for(let i=0;i<2;i++){
    const f=scheduler.runFrame([expensive,cheap],limits,policy);
    const held=f.results.find(r=>r.owner===expensive.owner);
    assert.equal(held.reason,'broadphase-retry-cooldown');assert.equal(held.report.clearedPieces,0);
    assert.equal(held.allocation.broadphaseRetryRemaining,1-i);
    assert.equal(f.broadphaseRetrySkipped,1);assert.equal(f.budget.dispatches,1);
    assert.equal(f.results.find(r=>r.owner===cheap.owner).status,'clear');
 }
 const retry=scheduler.runFrame([expensive,cheap],limits,policy);
 assert.equal(retry.results[0].owner,expensive.owner);
 assert.equal(retry.fullBroadphaseBudgetExhaustions,1);
 // Changed caps cancel cooldown immediately; no permanent blacklist.
 const recovery=scheduler.runFrame([expensive],{...limits,maxBroadphaseCells:128},policy);
 assert.equal(recovery.results[0].status,'clear');assert.equal(recovery.broadphaseRetrySkipped,0);
 // A cheaper fresh payload also recovers at the next eligible retry.
 scheduler.reset();scheduler.runFrame([expensive],limits,policy);
 const fresh={...make(0,2),owner:expensive.owner};
 assert.equal(scheduler.runFrame([fresh],limits,policy).results[0].reason,'broadphase-retry-cooldown');
 assert.equal(scheduler.runFrame([fresh],limits,policy).results[0].reason,'broadphase-retry-cooldown');
 assert.equal(scheduler.runFrame([fresh],limits,policy).results[0].status,'clear');
 // Tail failure after a cheap dispatch is not full-budget evidence.
 scheduler.reset();
 const clipped=scheduler.runFrame([cheap,expensive],limits,policy);
 assert.equal(clipped.fullBroadphaseBudgetExhaustions,0);
 assert.equal(clipped.results[1].allocation.broadphaseRetryRemaining,0);
 // Candidate exhaustion, rigid zero-prefix hold, cap-only configuration.
 scheduler.reset();for(let i=0;i<3;i++)reg.set({},p(0),.2);
 const rigid={owner:expensive.owner,kind:'rigid',shape:expensive.pieces[0].shape,
    motion:{pivot:p(0),displacement:p(2),axis:p(0,1),angle:0},safetyGap:0};
 const candidateLimits={maxDispatches:4,maxPairTests:64,maxRigidIntervals:64,maxBroadphaseCandidates:2};
 const blocked=scheduler.runFrame([rigid],candidateLimits,policy);
 assert.equal(blocked.fullBroadphaseBudgetExhaustions,1);
 const cooled=scheduler.runFrame([rigid],candidateLimits,policy);
 assert.equal(cooled.results[0].report.fraction,0);assert.equal(cooled.budget.dispatches,0);
 assert.equal(cooled.broadphaseRetrySkipped,1);
 assert.equal(scheduler.runFrame([rigid],{...candidateLimits,maxBroadphaseCandidates:3},policy).results[0].status,'uncertain');
 // Disabling cooldown or dropping the owner resets retry history.
 scheduler.reset();scheduler.runFrame([rigid],candidateLimits,policy);
 assert.equal(scheduler.runFrame([rigid],candidateLimits,{broadphaseRetryFrames:0}).broadphaseRetrySkipped,0);
 scheduler.runFrame([rigid],candidateLimits,policy);scheduler.runFrame([],candidateLimits,policy);
 assert.equal(scheduler.runFrame([rigid],candidateLimits,policy).broadphaseRetrySkipped,0);
 assert.throws(()=>scheduler.runFrame([],limits,{broadphaseRetryFrames:33}),/policy/);
 }

 {
 // Optional backoff doubles only on repeated stable full-cap failures.
 // A clipped/denied retry neither grows the streak nor clears due status.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const make=(x,length)=>({owner:{},kind:'frozen',pieces:[{start:p(x),end:p(x+length),
    shape:{kind:'sphere',center:p(x),radius:.2},padding:0}],safetyGap:0,modelAllowance:0});
 const expensive=make(0,80),cheap=make(240,2);
 const limits={maxDispatches:4,maxPairTests:64,maxRigidIntervals:64,maxBroadphaseCells:32,maxBroadphaseCandidates:64};
 const policy={broadphaseRetryFrames:1,broadphaseRetryMaxFrames:4,broadphasePacking:true};
 const run=(request=expensive,caps=limits)=>scheduler.runFrame([request],caps,policy).results[0];
 for(const [index,delay] of [1,2,4,4].entries()){
   const exhausted=run();
   assert.equal(exhausted.allocation.fullBroadphaseBudgetExhausted,true);
   assert.equal(exhausted.allocation.broadphaseRetryStreak,index+1);
   assert.equal(exhausted.allocation.broadphaseRetryRemaining,delay);
   for(let i=0;i<delay;i++){
     const held=run();
     assert.equal(held.reason,'broadphase-retry-cooldown');
     assert.equal(held.allocation.broadphaseRetryRemaining,delay-i-1);
     assert.equal(held.allocation.broadphaseRetryStreak,index+1);
   }
 }
 // Denial by dispatch cap keeps the due retry pending, without learning.
 const denied=run(expensive,{...limits,maxDispatches:0});
 assert.equal(denied.status,'budget');assert.equal(denied.allocation.fullBroadphaseBudgetExhausted,false);
 assert.equal(denied.allocation.broadphaseRetryStreak,4);
 assert.equal(denied.allocation.broadphaseRetryRemaining,0);
 assert.equal(denied.allocation.broadphaseRetryPending,true);
 const fresh={...make(0,2),owner:expensive.owner};
 const recovered=run(fresh);
 assert.equal(recovered.status,'clear');assert.equal(recovered.allocation.broadphaseRetryStreak,0);
 assert.equal(recovered.allocation.broadphaseRetryPending,false);
 assert.equal(run().allocation.broadphaseRetryRemaining,1);
 // Change caps or policy cancels the retained backoff.
 assert.equal(run(expensive,{...limits,maxBroadphaseCells:128}).status,'clear');
 scheduler.reset();
 const first=scheduler.runFrame([cheap,expensive],limits,policy);
 assert.equal(first.fullBroadphaseBudgetExhaustions,0);
 assert.equal(first.results[1].allocation.broadphaseRetryStreak,0);
 assert.throws(()=>scheduler.runFrame([],limits,{broadphaseRetryFrames:4,broadphaseRetryMaxFrames:2}),/policy/);
 assert.throws(()=>scheduler.runFrame([],limits,{broadphaseRetryMaxFrames:4}),/policy/);
 assert.throws(()=>scheduler.runFrame([],limits,{broadphaseRetryFrames:1,broadphaseRetryMaxFrames:33}),/policy/);
 }

 {
 // Cohort probes isolate known full-cap failures and rotate due owners.
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const make=(x,length)=>({owner:{},kind:'frozen',pieces:[{start:p(x),end:p(x+length),
    shape:{kind:'sphere',center:p(x),radius:.2},padding:0}],safetyGap:0,modelAllowance:0});
 const a=make(0,80),b=make(120,80),cheap=make(240,2);
 const limits={maxDispatches:4,maxPairTests:64,maxRigidIntervals:64,maxBroadphaseCells:32,maxBroadphaseCandidates:64};
 const policy={broadphaseRetryFrames:1,broadphaseRetryMaxFrames:1,broadphaseRetryProbePeriod:3};
 // First two frames establish separate full-cap failures: a is cooling
 // when b gets its first full budget. Cheap stays ordinary.
 const f1=scheduler.runFrame([a,b,cheap],limits,policy);
 assert.equal(f1.fullBroadphaseBudgetExhaustions,1);
 const f2=scheduler.runFrame([a,b,cheap],limits,policy);
 assert.equal(f2.fullBroadphaseBudgetExhaustions,1);
 assert.equal(f2.results.find(r=>r.owner===b.owner).allocation.fullBroadphaseBudgetExhausted,true);
 const seen=new Set();let ordinaryFrames=0,probes=0;
 for(let i=0;i<24;i++){
   const f=scheduler.runFrame(i%2?[cheap,b,a]:[a,b,cheap],limits,policy);
   assert(f.broadphaseRetryProbeSelected<=1);
   const selected=f.results.filter(r=>r.allocation.broadphaseRetryProbeSelected);
   assert.equal(selected.length,f.broadphaseRetryProbeSelected);
   if(selected.length){seen.add(selected[0].owner);probes++;assert.equal(f.results[0],selected[0]);}
   else{
     ordinaryFrames++;assert.equal(f.results[0].owner,cheap.owner);
     assert.equal(f.results[0].status,'clear');
   }
   for(const row of f.results.filter(r=>r.allocation.broadphaseRetryCohortDeferred)){
     assert.equal(row.reason,'broadphase-retry-cohort');assert.equal(row.report.clearedPieces,0);
     assert(row.allocation.broadphaseRetryPending);
   }
   assert(f.budget.broadphase.cells<=32);
 }
 assert.equal(seen.size,2);assert(probes<=8);assert(ordinaryFrames>=16);
 // All-retry frames still select a due probe; changed caps erase cohort.
 const recovery=scheduler.runFrame([a,b],{...limits,maxBroadphaseCells:128},policy);
 assert(recovery.results.every(r=>r.status==='clear'));
 assert.equal(recovery.broadphaseRetryProbeSelected,0);
 // A cohort member that becomes cheaper recovers on a later fresh probe.
 scheduler.reset();scheduler.runFrame([a],limits,policy);
 const fresh={...make(0,2),owner:a.owner};
 assert.equal(scheduler.runFrame([fresh],limits,policy).results[0].reason,'broadphase-retry-cooldown');
 const retry=scheduler.runFrame([fresh],limits,policy);
 assert.equal(retry.broadphaseRetryProbeSelected,1);assert.equal(retry.results[0].status,'clear');
 assert.equal(retry.results[0].allocation.broadphaseRetryPending,false);
 assert.throws(()=>scheduler.runFrame([],limits,{...policy,broadphaseRetryProbePeriod:1}),/policy/);
 assert.throws(()=>scheduler.runFrame([],limits,{broadphaseRetryProbePeriod:3}),/policy/);
 }

 {
 // Recovery hint wakes a pending request, not a clearance witness.
 const {profileBroadphaseRecovery}=require('../scripts/profile-broadphase-recovery.cjs');
 const recovery=profileBroadphaseRecovery(SplineProximityRegistry,SplineFrameQueryScheduler);
 for(const row of Object.values(recovery.scenarios)){
   assert.equal(row.baseline.recoveredAt,5);assert.equal(row.revisionHint.recoveredAt,1);
 }
 const reg=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(reg);
 const make=(owner,x,length,revision)=>({owner,kind:'frozen',pieces:[{start:p(x),end:p(x+length),
    shape:{kind:'sphere',center:p(x),radius:.2},padding:0}],safetyGap:0,modelAllowance:0,
    ...(revision===undefined?{}:{recoveryRevision:revision})});
 const a={},b={},cheap={};
 const limits={maxDispatches:4,maxPairTests:64,maxRigidIntervals:64,maxBroadphaseCells:32,maxBroadphaseCandidates:64};
 const policy={broadphaseRetryFrames:4,broadphaseRetryMaxFrames:16,broadphaseRetryProbePeriod:4};
 const requests=(revision=0,length=80)=>[make(a,0,length,revision),make(b,120,length,revision),make(cheap,240,2)];
 assert.equal(scheduler.runFrame(requests(),limits,policy).fullBroadphaseBudgetExhaustions,1);
 assert.equal(scheduler.runFrame(requests(),limits,policy).fullBroadphaseBudgetExhaustions,1);
 // Both get a new revision; at most one gets the mixed-frame probe.
 const wake=scheduler.runFrame(requests(1,2),limits,policy);
 assert.equal(wake.broadphaseRecoveryWoken,2);assert.equal(wake.broadphaseRetryProbeSelected,1);
 assert.equal(wake.broadphaseRetryCohortDeferred,1);
 assert.equal(wake.results.filter(r=>r.allocation.broadphaseRecoveryWoken).length,2);
 const deferred=wake.results.find(r=>r.reason==='broadphase-retry-cohort');
 assert.equal(deferred.report.clearedPieces,0);assert(deferred.allocation.broadphaseRetryPending);
 const next=scheduler.runFrame(requests(1,2),limits,policy);
 assert.equal(next.broadphaseRecoveryWoken,0);assert.equal(next.broadphaseRetryProbeSelected,0);
 // Omission and unrelated registry publications do not wake old history.
 scheduler.reset();const expensive=make(a,0,80,0);
 scheduler.runFrame([expensive],limits,policy);
 reg.set({},p(1000),.2);
 const omitted=scheduler.runFrame([make(a,0,80)],limits,policy);
 assert.equal(omitted.broadphaseRecoveryWoken,0);
 assert.equal(omitted.results[0].reason,'broadphase-retry-cooldown');
 assert.equal(scheduler.runFrame([expensive],limits,policy).broadphaseRecoveryWoken,0);
 // New hint without cost reduction still cannot pass or raise caps.
 const stillBlocked=scheduler.runFrame([make(a,0,80,1)],limits,policy);
 assert.equal(stillBlocked.broadphaseRecoveryWoken,1);
 assert.equal(stillBlocked.fullBroadphaseBudgetExhaustions,1);
 assert.equal(stillBlocked.results[0].allocation.broadphaseRetryStreak,1);
 assert.equal(stillBlocked.results[0].status,'budget');
 assert.throws(()=>scheduler.runFrame([make(a,0,2,-1)],limits,policy),/recovery revision/);
 assert.throws(()=>scheduler.runFrame([make(a,0,2,NaN)],limits,policy),/recovery revision/);
 }

 {
 // Exercise the installed native fixture against the actual headless core.
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',path.join(out,'native-probe'),
   path.join(root,'examples/installable/Performance/NativeBroadphaseProbeMath.ts')],{stdio:'pipe'});
 const native=require(path.join(out,'native-probe/NativeBroadphaseProbeMath.js'));
 for(let mode=0;mode<3;mode++)for(let policy=0;policy<3;policy++){
   const fixture=native.makeBroadphaseFixture(native.validateBroadphaseConfig(mode,policy,64,0,16));
   const registry=new SplineProximityRegistry(),scheduler=new SplineFrameQueryScheduler(registry);
   for(const o of fixture.obstacles)registry.set(o.owner,o.position,.2);
   for(let tick=0;tick<16;tick++){
     const before=registry.getTelemetry().queries,frame=scheduler.runFrame(fixture.requests(tick),fixture.limits,fixture.adaptive);
     const row=native.inspectBroadphaseFrame(fixture,tick,frame,registry.getTelemetry().queries-before);
     assert.equal(row.clear+row.uncertain+row.held,64);
     if(mode===0)assert.equal(row.clear,16);
     if(mode===1)assert.equal(row.uncertain,2);
     assert.throws(()=>native.inspectBroadphaseFrame(fixture,tick,frame,-1),/accounting/);
   }
   scheduler.reset();registry.clear();assert.equal(registry.getTelemetry().occupants,0);
 }
 assert.throws(()=>native.validateBroadphaseConfig(0,0,63,0,16),/configuration/);
 assert.throws(()=>native.validateBroadphaseConfig(0,0,64,0,17),/configuration/);
 const {profileFrames,comparePolicies}=require('../scripts/profile-frame-query.cjs');
 const stress=profileFrames(SplineProximityRegistry,SplineFrameQueryScheduler,{quick:true});
 const row=stress.sparse_64_full_cycle;
 assert.equal(row.statuses.clear,512);assert.equal(row.statuses.budget,3584);
 assert.equal(row.service.min,8);assert.equal(row.service.max,8);
 assert.equal(row.firstOpportunity.min,1);assert.equal(row.firstOpportunity.max,1);
 const compare=comparePolicies(SplineProximityRegistry,SplineFrameQueryScheduler,{quick:true}).scenarios.mixed_cost;
 for(const policy of [compare.roundRobin,compare.adaptive]){
    assert.equal(policy.byKind.frozen.requests,192);assert.equal(policy.byKind.rigid.requests,192);
    assert.equal(policy.counts.failed,0);assert.equal(policy.counts.stale,0);
    assert(policy.peakWork.dispatches<=compare.configuration.limits.maxDispatches);
 }
 assert.equal(compare.delta.completed,compare.adaptive.completed-compare.roundRobin.completed);
 const capped=require('../scripts/profile-capped-broadphase.cjs').profileCappedBroadphase(SplineProximityRegistry,SplineFrameQueryScheduler,{quick:true});
 assert.equal(capped.schema,'cocos-splines/capped-broadphase/v2');
 assert.equal(capped.scenarios.sparse_cell_bound.roundRobin.completed,64);
 assert.equal(capped.scenarios.dense_candidate_bound.agePriority.completed,32);
 assert.equal(capped.scenarios.impossible_single_query.agePriority.completed,0);
 assert(capped.scenarios.mixed_fallback.roundRobin.broadphaseExhaustions>0);
 assert(capped.scenarios.changing_density.agePriority.broadphaseExhaustions>0);
 const broadphaseStress=require('../scripts/profile-broadphase-stress.cjs').profileBroadphaseStress(
    SplineProximityRegistry,SplineFrameQueryScheduler,{quick:true});
 assert.equal(broadphaseStress.schema,'cocos-splines/broadphase-stress/v4');
 assert.equal(broadphaseStress.scenarios.sparse_max_owners.packing.feasible.completed,256);
 assert.equal(broadphaseStress.scenarios.dense_large_bucket.roundRobin.feasible.completed,32);
 for(const name of ['mixed_impossible_cells','mixed_impossible_candidates']){
   const row=broadphaseStress.scenarios[name];
   for(const policy of [row.roundRobin,row.agePriority,row.packing,row.retry,row.backoff,row.cohort]){
     assert.equal(policy.impossible.completed,0);
     assert.equal(policy.impossible.neverServed,2);
     assert(policy.recovery);
   }
   assert(row.roundRobin.feasible.completed>0);
 }
 }

 {
 // Crowded start contacts: the scheduler can return a conservative
 // zero-prefix hold with one work unit, rather than exhaust the budget
 // on additional candidates. Direct/exhaustive behavior is unchanged.
 const reg=new SplineProximityRegistry(),owner={},other={};
 for(let i=0;i<64;i++)reg.set({i},p(0),.2);
 const shape={kind:'sphere',center:p(0),radius:.2},piece={start:p(0),end:p(2),shape,padding:0},
    motion={pivot:p(0),displacement:p(2),axis:p(0,1),angle:0};
 const limits={maxDispatches:2,maxPairTests:1,maxRigidIntervals:1};
 const requests=[{owner,kind:'frozen',pieces:[piece],safetyGap:0,modelAllowance:0},
    {owner:other,kind:'rigid',shape,motion,safetyGap:0}];
 const exhaustive=new SplineFrameQueryScheduler(reg,false).runFrame(requests,limits);
 assert(exhaustive.results.every(r=>r.status==='budget'));
 const fast=new SplineFrameQueryScheduler(reg).runFrame(requests,limits);
 assert(fast.results.every(r=>r.status==='uncertain'));
 assert.equal(fast.results[0].report.clearedPieces,0);
 assert.equal(fast.results[0].report.pairTests,1);
 assert.equal(fast.results[1].report.fraction,0);
 assert.equal(fast.results[1].report.rigidShapeSweep.intervals,1);
 assert.equal(fast.results[1].report.nearestWorldDistance,null);
 assert.equal(fast.budget.dispatches,2);assert.equal(fast.budget.pairTests,1);assert.equal(fast.budget.rigidIntervals,1);
 assert.equal(reg.limitFrozenFramePieces(owner,[piece],0,0,1).status,'budget');
 assert.equal(reg.limitRigidPrimitive(other,shape,motion,0,{maxIntervals:1}).rigidShapeSweep.status,'budget');
 // No shortcut on a rotating root envelope hit (orientation at midpoint
 // may be different from start). A one-interval budget remains unresolved.
 const turning=reg.limitRigidPrimitive(other,shape,{...motion,angle:.5},0,{maxIntervals:1,stopAtStart:true});
 assert.equal(turning.rigidShapeSweep.status,'budget');
 // Positive-fraction contacts still use the normal proof/candidate loop.
 reg.clear();reg.set({},p(1),.2);
 const partial=reg.limitRigidPrimitive(other,shape,motion,0,{maxIntervals:256,stopAtStart:true});
 assert(partial.fraction>0&&partial.fraction<1);
 assert.equal(partial.rigidShapeSweep.status,'uncertain');
 }

 // Frozen midpoint frame chords: padding is authoritative even when
 // the uninflated primitive misses; only whole pieces may be cleared.
 const frozenRegistry=new SplineProximityRegistry(),frozenOwner={},frozenObstacle={};
 const frozenPiece=(a,b,padding=0)=>({start:a,end:b,shape:{kind:'sphere',center:a,radius:.2},padding});
 const frozenPieces=[frozenPiece(p(0),p(2)),frozenPiece(p(2),p(4),.6)];
 frozenRegistry.set(frozenObstacle,p(3,.7),.2);
 let frozen=frozenRegistry.limitFrozenFramePieces(frozenOwner,frozenPieces,0,0);
 assert.equal(frozen.status,'uncertain');assert.equal(frozen.clearedPieces,1);
 assert.equal(frozen.possibleObstacle,frozenObstacle);assert(Object.isFrozen(frozen));
 const unpadded=frozenRegistry.limitFrozenFramePieces(frozenOwner,
     [frozenPiece(p(0),p(2)),frozenPiece(p(2),p(4))],0,0);
 assert.equal(unpadded.status,'clear');assert.equal(unpadded.clearedPieces,2);
 assert.equal(frozenRegistry.limitFrozenFramePieces(frozenOwner,
     [frozenPiece(p(2),p(4))],0,.6).status,'uncertain');
 const reverseFrozen=frozenRegistry.limitFrozenFramePieces(frozenOwner,
     [frozenPiece(p(4),p(2),.6),frozenPiece(p(2),p(0))],0,0);
 assert.equal(reverseFrozen.status,'uncertain');assert.equal(reverseFrozen.clearedPieces,0);
 frozen=frozenRegistry.limitFrozenFramePieces(frozenOwner,frozenPieces,0,0,2);
 assert.equal(frozen.status,'budget');assert.equal(frozen.clearedPieces,1);
 assert.equal(frozen.pairTests,2);assert.equal(frozen.possibleObstacle,null);
 frozenRegistry.set(frozenOwner,p(0),.2);
 assert.equal(frozenRegistry.limitFrozenFramePieces(frozenOwner,[frozenPiece(p(0),p(0))],0,0).status,'clear');
 frozenRegistry.set(frozenObstacle,p(0,.3),.2);
 assert.equal(frozenRegistry.limitFrozenFramePieces(frozenOwner,[frozenPiece(p(0),p(0))],0,0).status,'uncertain');
 const beforeFrozenQueries=frozenRegistry.getTelemetry().queries;
 assert.throws(()=>frozenRegistry.limitFrozenFramePieces(frozenOwner,
     [frozenPiece(p(0),p(2)),frozenPiece(p(3),p(4))],0,0),/disconnected/);
 assert.throws(()=>frozenRegistry.limitFrozenFramePieces(frozenOwner,
     [frozenPiece(p(0),p(2),NaN)],0,0),/Invalid/);
 assert.throws(()=>frozenRegistry.limitFrozenFramePieces(frozenOwner,[],0,0),/settings/);
 assert.throws(()=>frozenRegistry.limitFrozenFramePieces(frozenOwner,
     [frozenPiece(p(0),p(2),101)],0,0),/domain/);
 assert.equal(frozenRegistry.getTelemetry().queries,beforeFrozenQueries);
 // An offset elongated shape can clear a lateral obstacle that the pivot
 // sphere would reject, provided the caller's frozen envelope is small.
 frozenRegistry.set(frozenObstacle,p(1,1),.2);
 const frozenBox={start:p(0),end:p(2),padding:.1,shape:{kind:'obb',box:{
     center:p(.5),half:p(1,.1,.1),axes:[p(1),p(0,1),p(0,0,1)]}}};
 assert.equal(frozenRegistry.limitFrozenFramePieces(frozenOwner,[frozenBox],0,0).status,'clear');
 assert.equal(frozenRegistry.limitFrozenFramePieces(frozenOwner,[{...frozenBox,padding:.8}],0,0).status,'uncertain');


 {
 // Restricted compiler reconstructs the target-local shape at each
 // ideal midpoint frame in world coordinates, not the endpoint frame.
 const rigidMatrix=[0,-1,0,1,0,0,0,0,1],rigidOrigin=p(10,20,3);
 const compileOpts={tolerance:.05,upHint:planarUp,worldLinear:rigidMatrix,worldOrigin:rigidOrigin};
 const localCapsule={kind:'capsule',capsule:{a:p(0,0,-1),b:p(0,0,1),radius:.1}};
 const compiled=compileFrozenFramePieces(poseLut,.1,.4,localCapsule,compileOpts);
 assert.equal(compiled.status,'bounded',compiled.reason);assert(compiled.pieces.length>1);
 assert.equal(compiled.model,'ideal-fixed-up-world-chords');
 assert(Object.isFrozen(compiled.pieces));assert(Object.isFrozen(compiled.pieces[0].shape.capsule.a));
 const mapRigid=v=>p(-v.y,v.x,v.z);
 const compiledControl=segment(poseLut.knots,0,false);
 const referencePlan=planPiecewisePoseEnvelope(poseLut,.1,.4,{
     ...compileOpts,worldLinear:rigidMatrix,pivotRadius:1.1*(1+1e-7)+Number.EPSILON});
 for(let i=0;i<compiled.pieces.length;i++){
     const piece=compiled.pieces[i],ref=referencePlan.pieces[i];
     const fw=mapRigid(frameAt(compiledControl,ref.frame.referenceU)[2]);
     const a=piece.shape.capsule.a,b=piece.shape.capsule.b;
     near(mag(sub(sub(b,a),mul(fw,2))),0,1e-8);
     if(i>0)assert.deepEqual(piece.start,compiled.pieces[i-1].end);
 }
 const reverseCompiled=compileFrozenFramePieces(poseLut,.4,.1,localCapsule,{...compileOpts,direction:-1});
 assert.equal(reverseCompiled.status,'bounded');assert.deepEqual(reverseCompiled.pieces[0].start,compiled.pieces.at(-1).end);
 const stationaryCompiled=compileFrozenFramePieces(poseLut,.2,.2,
     {kind:'sphere',center:p(.2,0,0),radius:.1},compileOpts);
 assert.equal(stationaryCompiled.status,'bounded');assert.equal(stationaryCompiled.pieces.length,1);
 assert.deepEqual(stationaryCompiled.pieces[0].start,stationaryCompiled.pieces[0].end);
 const budgetCompiled=compileFrozenFramePieces(poseLut,.1,.4,localCapsule,{...compileOpts,maxPieces:1});
 assert.equal(budgetCompiled.reason,'budget');assert.equal(budgetCompiled.pieces.length,1);
 assert.notDeepEqual(budgetCompiled.covered,budgetCompiled.to);
 assert.equal(compileFrozenFramePieces(poseLut,.1,.9,localCapsule,compileOpts).reason,'knot-transition');
 const crossOpts={...compileOpts,tolerance:.05,maxPieces:256,maxNodes:2048};
 const across=compileCrossKnotFrozenFramePieces(poseLut,.1,.9,localCapsule,crossOpts);
 assert.equal(across.status,'bounded',across.reason);assert.equal(across.knotBridges,1);
 assert(across.pieces.length<=256);assert(across.visited<=2048);
 const bridgeIndex=across.pieces.findIndex(piece=>piece.shape.kind==='sphere');
 assert(bridgeIndex>0&&bridgeIndex<across.pieces.length-1);
 const bridge=across.pieces[bridgeIndex],knot=mapRigid(poseKnots[1].position);
 assert.deepEqual(bridge.start,p(knot.x+rigidOrigin.x,knot.y+rigidOrigin.y,knot.z+rigidOrigin.z));
 assert.deepEqual(bridge.start,bridge.end);assert(bridge.shape.radius>=1.1);
 assert(Object.isFrozen(bridge.shape.center));
 for(let i=1;i<across.pieces.length;i++)assert.deepEqual(across.pieces[i-1].end,across.pieces[i].start);
 const reverseAcross=compileCrossKnotFrozenFramePieces(poseLut,.9,.1,localCapsule,{...crossOpts,direction:-1});
 assert.equal(reverseAcross.status,'bounded',reverseAcross.reason);assert.equal(reverseAcross.knotBridges,1);
 assert.deepEqual(reverseAcross.pieces[0].start,across.pieces.at(-1).end);
 const exactEnd=compileCrossKnotFrozenFramePieces(poseLut,.25,.5,localCapsule,crossOpts);
 assert.equal(exactEnd.status,'bounded',exactEnd.reason);assert.equal(exactEnd.knotBridges,1);
 const exactStart=compileCrossKnotFrozenFramePieces(poseLut,.5,.25,localCapsule,{...crossOpts,direction:-1});
 assert.equal(exactStart.status,'bounded',exactStart.reason);assert.equal(exactStart.knotBridges,1);
 const noRoom=compileCrossKnotFrozenFramePieces(poseLut,.1,.9,localCapsule,{...crossOpts,maxPieces:2});
 assert.equal(noRoom.reason,'budget');assert.equal(noRoom.pieces.length,0);
 const shortBudget=compileCrossKnotFrozenFramePieces(poseLut,.1,.9,localCapsule,{...crossOpts,maxPieces:3});
 assert.equal(shortBudget.status,'unresolved');assert(shortBudget.pieces.length<=3);
 assert.equal(compileCrossKnotFrozenFramePieces(poseLut,.9,.1,localCapsule,crossOpts).reason,'knot-transition');
 const cornerLut=buildArcLUT([
    {position:p(0),tangentIn:p(0),tangentOut:p(1),mode:4},
    {position:p(3),tangentIn:p(-1),tangentOut:p(0,0,1),mode:4},
    {position:p(3,0,3),tangentIn:p(0,0,-1),tangentOut:p(0),mode:4}],false,32);
 const cornerOpts={...crossOpts,upHint:p(0,1,0),worldLinear:[1,0,0,0,1,0,0,0,1],worldOrigin:p(0)};
 // Z-up is parallel to the second segment; this must remain rejected.
 assert.equal(compileCrossKnotFrozenFramePieces(cornerLut,.1,.9,localCapsule,
    {...cornerOpts,upHint:planarUp}).reason,'parallel-up');
 const corner=compileCrossKnotFrozenFramePieces(cornerLut,.1,.9,localCapsule,cornerOpts);
 assert.equal(corner.status,'bounded',corner.reason);assert.equal(corner.knotBridges,1);
 const cornerRegistry=new SplineProximityRegistry(),obstacle={};
 assert.equal(cornerRegistry.limitFrozenFramePieces({},corner.pieces,0,.001).status,'clear');
 cornerRegistry.set(obstacle,p(3,.8,0),.1);
 const hit=cornerRegistry.limitFrozenFramePieces({},corner.pieces,0,.001);
 assert.equal(hit.status,'uncertain');assert.equal(hit.possibleObstacle,obstacle);
 assert.equal(hit.clearedPieces,corner.pieces.findIndex(piece=>piece.shape.kind==='sphere'));
 const adaptiveCorner=compileAdaptiveKnotFrozenFramePieces(cornerLut,.1,.9,localCapsule,cornerOpts);
 assert.equal(adaptiveCorner.status,'bounded',adaptiveCorner.reason);
 assert.equal(adaptiveCorner.adaptiveBridges,0);assert.equal(adaptiveCorner.knotBridges,1);
 assert.deepEqual(adaptiveCorner.pieces,corner.pieces);
 const straightLut=buildArcLUT([
    {position:p(0),tangentIn:p(0),tangentOut:p(1),mode:4},
    {position:p(3),tangentIn:p(-1),tangentOut:p(1),mode:4},
    {position:p(6),tangentIn:p(-1),tangentOut:p(0),mode:4}],false,32);
 const straightOrbit=compileCrossKnotFrozenFramePieces(straightLut,.1,.9,localCapsule,cornerOpts);
 const adaptive=compileAdaptiveKnotFrozenFramePieces(straightLut,.1,.9,localCapsule,cornerOpts);
 assert.equal(adaptive.status,'bounded',adaptive.reason);assert.equal(adaptive.adaptiveBridges,1);
 assert.equal(adaptive.bridgeModel,'shortest-fixed-pivot-orbit-fallback');
 assert.equal(adaptive.pieces.length,straightOrbit.pieces.length);
 const at=straightOrbit.pieces.findIndex(x=>x.shape.kind==='sphere');
 assert.equal(adaptive.pieces[at].shape.kind,'capsule');assert(adaptive.pieces[at].padding<=cornerOpts.tolerance);
 assert.deepEqual(adaptive.pieces[at].start,adaptive.pieces[at].end);
 const adaptiveRegistry=new SplineProximityRegistry(),lateral={};
 adaptiveRegistry.set(lateral,p(3,.8),.1);
 assert.equal(adaptiveRegistry.limitFrozenFramePieces({},straightOrbit.pieces,0,.001).status,'uncertain');
 assert.equal(adaptiveRegistry.limitFrozenFramePieces({},adaptive.pieces,0,.001).status,'clear');
 adaptiveRegistry.set(lateral,p(3,.05),.1);
 assert.equal(adaptiveRegistry.limitFrozenFramePieces({},adaptive.pieces,0,.001).status,'uncertain');
 const reverseAdaptive=compileAdaptiveKnotFrozenFramePieces(straightLut,.9,.1,localCapsule,{...cornerOpts,direction:-1});
 assert.equal(reverseAdaptive.status,'bounded',reverseAdaptive.reason);assert.equal(reverseAdaptive.adaptiveBridges,1);
 assert.equal(compileAdaptiveKnotFrozenFramePieces(straightLut,.1,.9,localCapsule,{...cornerOpts,maxPieces:2}).reason,'budget');
 // Offset sphere: bridge retains the incoming reference offset, rather
 // than replacing it with a sphere centered at the pivot.
 const offsetSphere={kind:'sphere',center:p(0,0,.5),radius:.1};
 const offsetPlan=compileAdaptiveKnotFrozenFramePieces(straightLut,.25,.5,offsetSphere,cornerOpts);
 assert.equal(offsetPlan.status,'bounded',offsetPlan.reason);assert.equal(offsetPlan.adaptiveBridges,1);
 const offsetBridge=offsetPlan.pieces.find(x=>x.start.x===x.end.x&&x.start.y===x.end.y&&x.start.z===x.end.z);
 near(mag(sub(offsetBridge.shape.center,offsetBridge.start)),.5);
 assert(offsetBridge.padding<=cornerOpts.tolerance);

 {
 // Closed rectangle, constant nonzero derivatives on both sides of
 // every corner, Y-up. Distinct seam frames must not be omitted.
 const loop=buildArcLUT([
    {position:p(0),tangentIn:p(0,0,1),tangentOut:p(1),mode:4},
    {position:p(3),tangentIn:p(-1),tangentOut:p(0,0,1),mode:4},
    {position:p(3,0,3),tangentIn:p(0,0,-1),tangentOut:p(-1),mode:4},
    {position:p(0,0,3),tangentIn:p(1),tangentOut:p(0,0,-1),mode:4}],true,32);
 const opts={...cornerOpts,wrap:true};
 const seam=compileClosedLoopFrozenFramePieces(loop,.9,.1,localCapsule,opts);
 assert.equal(seam.status,'bounded',seam.reason);
 assert.equal(seam.seamBridges,1);assert.equal(seam.knotBridges,0);assert.equal(seam.coveredSpan,1);
 const bridge=seam.pieces.find(x=>x.shape.kind==='sphere');
 assert.deepEqual(bridge.start,p(0));assert.deepEqual(bridge.end,p(0));
 assert(bridge.shape.radius>=1.1);assert(Object.isFrozen(bridge.shape));
 for(let i=1;i<seam.pieces.length;i++)assert.deepEqual(seam.pieces[i-1].end,seam.pieces[i].start);
 const reverse=compileClosedLoopFrozenFramePieces(loop,.1,.9,localCapsule,{...opts,direction:-1});
 assert.equal(reverse.status,'bounded',reverse.reason);assert.equal(reverse.seamBridges,1);
 assert.deepEqual(reverse.pieces[0].start,seam.pieces.at(-1).end);
 assert.deepEqual(reverse.pieces.at(-1).end,seam.pieces[0].start);
 const stationary=compileClosedLoopFrozenFramePieces(loop,.5,.5,localCapsule,{...opts,wrap:false});
 assert.equal(stationary.status,'bounded',stationary.reason);assert.equal(stationary.seamBridges,0);
 const full=compileClosedLoopFrozenFramePieces(loop,.5,.5,localCapsule,opts);
 assert.equal(full.status,'bounded',full.reason);assert.equal(full.seamBridges,1);assert.equal(full.knotBridges,3);
 assert.deepEqual(full.from,full.to);assert.equal(full.coveredSpan,1);
 const boundary=compileClosedLoopFrozenFramePieces(loop,1,0,localCapsule,opts);
 assert.equal(boundary.status,'bounded',boundary.reason);assert.equal(boundary.pieces.length,3);
 assert.equal(boundary.seamBridges,1);
 const backBoundary=compileClosedLoopFrozenFramePieces(loop,0,1,localCapsule,{...opts,direction:-1});
 assert.equal(backBoundary.status,'bounded',backBoundary.reason);assert.equal(backBoundary.pieces.length,3);
 const noWrap=compileClosedLoopFrozenFramePieces(loop,.1,.6,localCapsule,{...opts,wrap:false});
 assert.equal(noWrap.status,'bounded',noWrap.reason);assert.equal(noWrap.knotBridges,2);assert.equal(noWrap.seamBridges,0);
 assert.equal(compileClosedLoopFrozenFramePieces(loop,.1,.9,localCapsule,opts).reason,'knot-transition');
 assert.equal(compileClosedLoopFrozenFramePieces(loop,.9,.1,localCapsule,{...opts,wrap:false}).reason,'knot-transition');
 assert.equal(compileClosedLoopFrozenFramePieces(loop,.9,.1,localCapsule,{...opts,maxPieces:2}).reason,'budget');
 const limited=compileClosedLoopFrozenFramePieces(loop,.9,.1,localCapsule,{...opts,maxPieces:3,maxNodes:2});
 assert.equal(limited.status,'bounded',limited.reason);assert.equal(limited.pieces.length,3);assert.equal(limited.visited,2);
 const partial=compileClosedLoopFrozenFramePieces(loop,.9,.6,localCapsule,{...opts,maxPieces:3,maxNodes:2});
 assert.equal(partial.status,'unresolved');assert.equal(partial.reason,'budget');assert.equal(partial.coveredSpan,0);
 assert(partial.pieces.length<=3);assert(partial.visited<=2);
 assert.equal(compileCrossKnotFrozenFramePieces(loop,.1,.6,localCapsule,opts).reason,'knot-transition');
 const reg=new SplineProximityRegistry(),obstacle={};
 assert.equal(reg.limitFrozenFramePieces({},seam.pieces,0,.001).status,'clear');
 reg.set(obstacle,p(0,.8),.1);
 const hit=reg.limitFrozenFramePieces({},seam.pieces,0,.001);
 assert.equal(hit.status,'uncertain');assert.equal(hit.clearedPieces,seam.pieces.indexOf(bridge));
 assert.equal(hit.possibleObstacle,obstacle);
 const transformed=compileClosedLoopFrozenFramePieces(loop,.9,.1,localCapsule,{...opts,
    worldLinear:[0,-1,0,1,0,0,0,0,1],worldOrigin:p(10,-5,3)});
 assert.equal(transformed.status,'bounded',transformed.reason);
 assert.deepEqual(transformed.pieces.find(x=>x.shape.kind==='sphere').start,p(10,-5,3));
 assert.throws(()=>compileClosedLoopFrozenFramePieces(straightLut,.9,.1,localCapsule,opts),/settings/);

 // Sharp seam remains full-orbit under the explicit shortest model.
 const adaptiveCornerSeam=compileAdaptiveClosedLoopFrozenFramePieces(loop,.9,.1,localCapsule,opts);
 assert.equal(adaptiveCornerSeam.status,'bounded',adaptiveCornerSeam.reason);
 assert.equal(adaptiveCornerSeam.adaptiveSeamBridges,0);
 assert.deepEqual(adaptiveCornerSeam.pieces,seam.pieces);
 assert.equal(analyzeClosedLoopSeamContinuity(loop,{upHint:p(0,1)}).classification,'corner');
 // Smooth seam is placed mid-edge, not at a rectangle corner. All
 // other knots are sharp and must still use the orbit fallback.
 const smoothLoop=buildArcLUT([
    {position:p(0),tangentIn:p(-1),tangentOut:p(1),mode:4},
    {position:p(3),tangentIn:p(-1),tangentOut:p(0,0,1),mode:4},
    {position:p(3,0,3),tangentIn:p(0,0,-1),tangentOut:p(-2),mode:4},
    {position:p(-3,0,3),tangentIn:p(2),tangentOut:p(0,0,-1),mode:4},
    {position:p(-3),tangentIn:p(0,0,1),tangentOut:p(1),mode:4}],true,32);
 const smooth=analyzeClosedLoopSeamContinuity(smoothLoop,{upHint:p(0,1)});
 assert.equal(smooth.status,'bounded');assert.equal(smooth.classification,'aligned');
 assert(smooth.frameUpper<1e-6);
 const legacy=compileClosedLoopFrozenFramePieces(smoothLoop,.9,.1,localCapsule,opts);
 const optimized=compileAdaptiveClosedLoopFrozenFramePieces(smoothLoop,.9,.1,localCapsule,opts);
 assert.equal(optimized.status,'bounded',optimized.reason);assert.equal(optimized.adaptiveSeamBridges,1);
 assert.equal(optimized.adaptiveBridges,1);assert.equal(optimized.pieces.length,legacy.pieces.length);
 const seamIndex=legacy.pieces.findIndex(x=>x.shape.kind==='sphere');
 const optimizedBridge=optimized.pieces[seamIndex];
 assert.equal(optimizedBridge.shape.kind,'capsule');assert(optimizedBridge.padding<=opts.tolerance);
 assert.deepEqual(optimizedBridge.start,p(0));assert.deepEqual(optimizedBridge.end,p(0));
 assert(Object.isFrozen(optimizedBridge.shape.capsule.a));
 const r2=new SplineProximityRegistry(),side={};
 r2.set(side,p(0,.8),.1);
 assert.equal(r2.limitFrozenFramePieces({},legacy.pieces,0,.001).status,'uncertain');
 assert.equal(r2.limitFrozenFramePieces({},optimized.pieces,0,.001).status,'clear');
 r2.set(side,p(0,.05),.1);
 assert.equal(r2.limitFrozenFramePieces({},optimized.pieces,0,.001).status,'uncertain');
 const back=compileAdaptiveClosedLoopFrozenFramePieces(smoothLoop,.1,.9,localCapsule,{...opts,direction:-1});
 assert.equal(back.status,'bounded',back.reason);assert.equal(back.adaptiveSeamBridges,1);
 const lap=compileAdaptiveClosedLoopFrozenFramePieces(smoothLoop,.1,.1,localCapsule,opts);
 assert.equal(lap.status,'bounded',lap.reason);assert.equal(lap.knotBridges,4);
 assert.equal(lap.adaptiveSeamBridges,1);assert.equal(lap.adaptiveBridges,1);
 const exact=compileAdaptiveClosedLoopFrozenFramePieces(smoothLoop,1,0,localCapsule,opts);
 assert.equal(exact.status,'bounded',exact.reason);assert.equal(exact.pieces.length,3);
 assert.equal(exact.adaptiveSeamBridges,1);
 const scarce=compileAdaptiveClosedLoopFrozenFramePieces(smoothLoop,.9,.1,localCapsule,{...opts,maxPieces:2});
 assert.equal(scarce.reason,'budget');assert.equal(scarce.adaptiveSeamBridges,0);
 const noSeam=compileAdaptiveClosedLoopFrozenFramePieces(smoothLoop,.1,.1,localCapsule,{...opts,wrap:false});
 assert.equal(noSeam.status,'bounded');assert.equal(noSeam.adaptiveSeamBridges,0);
 // Nonzero seam angle: choose explicit side-change endpoints so the
 // independent yaw rotation is isolated from chord interpolation.
 const smallAngle=.01,tangent=p(Math.cos(smallAngle),0,Math.sin(smallAngle));
 const smallLoop=buildArcLUT([
    {position:p(0),tangentIn:p(-1),tangentOut:tangent,mode:4},
    {position:p(3),tangentIn:p(-1),tangentOut:p(-1),mode:4},
    {position:p(-3),tangentIn:p(1),tangentOut:p(1),mode:4}],true,32);
 const sphere={kind:'sphere',center:p(0,0,.5),radius:.1};
 for(const direction of [1,-1]){
    const from=direction===1?1:0,to=direction===1?0:1;
    const b=compileAdaptiveClosedLoopFrozenFramePieces(smallLoop,from,to,sphere,{...opts,direction});
    assert.equal(b.status,'bounded',b.reason);assert.equal(b.adaptiveSeamBridges,1);
    const bridge=b.pieces[1];
    assert(bridge.padding>0&&bridge.padding<=opts.tolerance);
    for(let j=0;j<=64;j++){
        const a=direction===1?smallAngle*j/64:smallAngle*(1-j/64);
        const actual=p(direction*.5*Math.cos(a),0,direction*.5*Math.sin(a));
        assert(mag(sub(actual,bridge.shape.center))<=bridge.padding+1e-9);
    }
 }
 assert.throws(()=>analyzeClosedLoopSeamContinuity(straightLut,{upHint:p(0,1)}),/LUT/);
 }

 // Independent fixed-axis geodesic replay. Do not use the production
 // continuity analyzer, frame evaluator or padding arithmetic as oracle.
 // Directly test actual points against the reconstructed bridge primitive.
 {
 const arr=v=>[v.x,v.y,v.z],vec=a=>p(...a),plus=(a,b)=>a.map((x,i)=>x+b[i]),
    minus=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,s)=>a.map(x=>x*s),
    length=a=>Math.hypot(...a),dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0),
    crossA=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
    unit=a=>scale(a,1/length(a));
 const basis=(tangent,dir)=>{
    const f=unit(scale(tangent,dir)),r=unit(crossA([0,1,0],f));
    return [r,crossA(f,r),f];
 };
 const map=(b,v)=>b.reduce((sum,a,i)=>plus(sum,scale(a,v[i])),[0,0,0]);
 const rotate=(v,axis,a)=>plus(plus(scale(v,Math.cos(a)),scale(crossA(axis,v),Math.sin(a))),
    scale(axis,dot(axis,v)*(1-Math.cos(a))));
 const distanceTo=(point,shape)=>{
    if(shape.kind==='sphere')return Math.max(0,length(minus(point,arr(shape.center)))-shape.radius);
    if(shape.kind==='capsule'){
        const a=arr(shape.capsule.a),b=arr(shape.capsule.b),delta=minus(b,a),offset=minus(point,a);
        const u=Math.max(0,Math.min(1,dot(offset,delta)/dot(delta,delta)));
        return Math.max(0,length(minus(offset,scale(delta,u)))-shape.capsule.radius);
    }
    const b=shape.box,offset=minus(point,arr(b.center)),half=arr(b.half);
    return Math.hypot(...b.axes.map((a,i)=>Math.max(0,Math.abs(dot(offset,arr(a)))-half[i])));
 };
 const directions=[];
 for(let i=0;i<=6;i++)for(let j=0;j<12;j++){
    const phi=Math.PI*i/6,theta=2*Math.PI*j/12;
    directions.push([Math.sin(phi)*Math.cos(theta),Math.cos(phi),Math.sin(phi)*Math.sin(theta)]);
 }
 const probes=shape=>{
    if(shape.kind==='sphere')return directions.map(d=>plus(arr(shape.center),scale(d,shape.radius)));
    if(shape.kind==='capsule')return [shape.capsule.a,shape.capsule.b].flatMap(a=>
        directions.map(d=>plus(arr(a),scale(d,shape.capsule.radius))));
    const b=shape.box,half=arr(b.half),basis=b.axes.map(arr),points=[];
    for(const x of [-1,0,1])for(const y of [-1,0,1])for(const z of [-1,0,1])
        points.push(plus(arr(b.center),map(basis,[x*half[0],y*half[1],z*half[2]])));
    return points;
 };
 const shapes=[
    {kind:'sphere',center:p(.31,-.12,.44),radius:.15},
    {kind:'capsule',capsule:{a:p(.1,-.1,-.8),b:p(.2,.1,.9),radius:.12}},
    {kind:'obb',box:{center:p(.2,.15,.3),half:p(.22,.11,.75),
        axes:[p(Math.SQRT1_2,Math.SQRT1_2),p(-Math.SQRT1_2,Math.SQRT1_2),p(0,0,1)]}}
 ];
 const worldCases=[
    {worldLinear:[1,0,0,0,1,0,0,0,1],worldOrigin:p(0),map:v=>v},
    {worldLinear:[0,-1,0,1,0,0,0,0,1],worldOrigin:p(10,-5,3),map:([x,y,z])=>[-y,x,z]}
 ];
 let checked=0,nonzero=0,neededPadding=0;
 for(const tangent of [[1,0,0],[1,.004,.007],[1,-.006,.012]]) {
    // Each side is a linear cubic with nonzero derivative; make a
    // genuine 3D corner without any tangent-parallel Up singularity.
    const knot=[3,0,0],last=plus(knot,scale(tangent,3));
    const lut=buildArcLUT([
        {position:p(0),tangentIn:p(0),tangentOut:p(1),mode:4},
        {position:vec(knot),tangentIn:p(-1),tangentOut:vec(tangent),mode:4},
        {position:vec(last),tangentIn:vec(scale(tangent,-1)),tangentOut:p(0),mode:4}],false,32);
    for(const dir of [1,-1])for(const world of worldCases)for(const shape of shapes){
        const opts={tolerance:.08,upHint:p(0,1),worldLinear:world.worldLinear,
            worldOrigin:world.worldOrigin,direction:dir,maxPieces:256};
        const from=dir===1?.2:.8,to=dir===1?.8:.2;
        const plan=compileAdaptiveKnotFrozenFramePieces(lut,from,to,shape,opts);
        assert.equal(plan.status,'bounded',plan.reason);
        assert.equal(plan.knotBridges,1);assert.equal(plan.adaptiveBridges,1);
        const pivot=plus(arr(world.worldOrigin),world.map(knot));
        const bridges=plan.pieces.filter(x=>length(minus(arr(x.start),arr(x.end)))===0);
        assert.equal(bridges.length,1);
        const bridge=bridges[0];
        assert.equal(bridge.shape.kind,shape.kind);
        assert(length(minus(arr(bridge.start),pivot))<1e-12);
        assert(bridge.padding>=0&&bridge.padding<=opts.tolerance);
        const f1=basis(dir===1?[1,0,0]:tangent,dir).map(world.map),
            f2=basis(dir===1?tangent:[1,0,0],dir).map(world.map);
        // R = F2 * F1^T; sum of basis crosses is 2*sin(theta)*axis.
        const skew=f1.reduce((sum,a,i)=>plus(sum,crossA(a,f2[i])),[0,0,0]);
        const sin=length(skew)/2,cos=Math.max(-1,Math.min(1,(f1.reduce((n,a,i)=>n+dot(a,f2[i]),0)-1)/2));
        const angle=Math.atan2(sin,cos),axis=sin>1e-12?unit(skew):[0,1,0];
        if(angle>1e-6)nonzero++;
        for(let j=0;j<=64;j++){
            const a=angle*j/64;
            for(const local of probes(shape)){
                const moved=rotate(map(f1,local),axis,a),point=plus(pivot,moved),
                    error=distanceTo(point,bridge.shape);
                assert(error<=bridge.padding+1e-9,'Shortest rotation escapes padded bridge: '+error+' > '+bridge.padding);
                if(error>1e-7)neededPadding++;
                if(j===64)assert(length(minus(moved,map(f2,local)))<1e-9,'Independent rotation endpoint mismatch');
                checked++;
            }
        }
        // A known surface point at an intermediate pose must not be
        // declared clear by the real padded bridge narrowphase.
        const contact=plus(pivot,rotate(map(f1,probes(shape)[0]),axis,angle/2));
        const reg=new SplineProximityRegistry();
        reg.set({},vec(contact),.01);
        assert.equal(reg.limitFrozenFramePieces({},[bridge],0,.0001).status,'uncertain');
    }
 }
 assert.equal(nonzero,24);assert(checked>100000);assert(neededPadding>0);
 // Exact reversal is outside the adaptive model's selection; the full
 // orbit remains even though both one-sided constant frames are valid.
 const reversalLut=buildArcLUT([
    {position:p(0),tangentIn:p(0),tangentOut:p(1),mode:4},
    {position:p(3),tangentIn:p(-1),tangentOut:p(-1),mode:4},
    {position:p(0),tangentIn:p(1),tangentOut:p(0),mode:4}],false,32);
 const reversal=compileAdaptiveKnotFrozenFramePieces(reversalLut,.2,.8,shapes[1],cornerOpts);
 assert.equal(reversal.status,'bounded',reversal.reason);assert.equal(reversal.adaptiveBridges,0);
 assert.equal(reversal.knotBridges,1);
 }

 for(const bad of [[2,0,0,0,1,0,0,0,1],[-1,0,0,0,1,0,0,0,1],[1,.1,0,0,1,0,0,0,1]]){
     const rejected=compileFrozenFramePieces(poseLut,.1,.4,localCapsule,{...compileOpts,worldLinear:bad});
     assert.equal(rejected.reason,'unsupported-transform');assert.equal(rejected.pieces.length,0);
 }
 assert.equal(compileFrozenFramePieces(poseLut,.1,.4,localCapsule,
     {...compileOpts,worldOrigin:p(1e6)}).reason,'sweep-domain');
 const compiledRegistry=new SplineProximityRegistry();
 assert.equal(compiledRegistry.limitFrozenFramePieces({},compiled.pieces,0,.0001).status,'clear');
 compiledRegistry.set({},compiled.pieces[0].start,.3);
 assert.equal(compiledRegistry.limitFrozenFramePieces({},compiled.pieces,0,.0001).status,'uncertain');

 }


 {
 // Native basis eligibility and ideal forward/reverse conventions.
 const nativeMatrix=[0,-1,0,1,0,0,0,0,1],basis=[p(0,1),p(-1),p(0,0,1)];
 const witness=inspectFixedUpWorldBasis(nativeMatrix,basis);
 assert.equal(witness.status,'eligible');near(mag(sub(witness.localUp,p(1))),0);
 assert(Object.isFrozen(witness.localUp));
 assert.equal(inspectFixedUpWorldBasis(nativeMatrix,[p(1),p(0,1),p(0,0,1)]).status,'unsupported-transform');
 assert.equal(inspectFixedUpWorldBasis([2,0,0,0,1,0,0,0,1],[p(1),p(0,1),p(0,0,1)]).status,'unsupported-transform');
 assert.equal(inspectFixedUpWorldBasis([-1,0,0,0,1,0,0,0,1],[p(-1),p(0,1),p(0,0,1)]).status,'unsupported-transform');
 // Shear, uniform scale and degenerate transforms must not be
 // mistaken for proper rigid transforms even with a unit quaternion.
 for(const bad of [[1,.5,0,0,1,0,0,0,1],[2,0,0,0,2,0,0,0,2],
     [0,0,0,0,1,0,0,0,1],[1,0,0,0,1,0,0,0,-1]]){
  assert.equal(inspectFixedUpWorldBasis(bad,[p(1),p(0,1),p(0,0,1)]).status,'unsupported-transform');
 }
 assert.equal(idealWorldUpAxes(p(0,1),1),null);
 assert.equal(idealWorldUpAxes(p(.01,1),1),null);
 const positive=idealWorldUpAxes(p(1,0,1),1),negative=idealWorldUpAxes(p(1,0,1),-1);
 near(mag(sub(positive[1],negative[1])),0);
 near(mag(p(positive[0].x+negative[0].x,positive[0].y+negative[0].y,positive[0].z+negative[0].z)),0);
 near(mag(p(positive[2].x+negative[2].x,positive[2].y+negative[2].y,positive[2].z+negative[2].z)),0);
 }

 {
 // Detached geometry is expressed relative to the pivot, not the
 // world origin, and the snapshot cannot alias native shape vectors.
 const q={x:0,y:0,z:Math.SQRT1_2,w:Math.SQRT1_2};
 const worldBox={kind:'obb',box:{center:p(10,22,3),half:p(2,.1,.2),
     axes:[p(0,1),p(-1),p(0,0,1)]}};
 const local=snapshotTargetLocalPrimitive(worldBox,{position:p(10,20,3),rotation:q});
 near(mag(sub(local.box.center,p(2))),0);
 near(mag(sub(local.box.axes[0],p(1))),0);
 assert(Object.isFrozen(local.box.axes[0]));assert(Object.isFrozen(local.box.half));
 worldBox.box.half.x=9;assert.equal(local.box.half.x,2);
 assert(sameFrozenGeometryValues([0,2],[-0,2]));
 assert(!sameFrozenGeometryValues([0,2],[0,2+1e-12]));
 assert(!sameFrozenGeometryValues([NaN],[NaN]));
 }

 {
 // The actual write sequence differs from simultaneous rigid motion.
 const start={position:p(0),rotation:{x:0,y:0,z:0,w:1}};
 const dest={position:p(5),rotation:{x:0,y:0,z:Math.SQRT1_2,w:Math.SQRT1_2}};
 const shape={kind:'sphere',center:p(2),radius:.1};
 const plan=compilePositionThenRotation(shape,start,dest);
 assert.equal(plan.segments.length,2);
 const [translation,rotation]=plan.segments;
 near(translation.motion.angle,0);
 assert.deepEqual(translation.motion.displacement,p(5));
 near(rotation.motion.angle,Math.PI/2);
 assert.deepEqual(rotation.motion.pivot,p(5));
 assert.deepEqual(rotation.motion.displacement,p(0));
 near(rotation.shape.center.x,7);
 const reg=new SplineProximityRegistry(),owner={},blocker={};
 // At the translated pivot, the offset sphere sweeps into a lateral
 // blocker only during the second leg.
 reg.set(blocker,p(5,2),.1);
 assert.equal(reg.limitRigidPrimitive(owner,translation.shape,translation.motion,0).limited,false);
 assert.equal(reg.limitRigidPrimitive(owner,rotation.shape,rotation.motion,0).limited,true);
 const stationary=compilePositionThenRotation(shape,start,start);
 assert.equal(stationary.segments.length,2);
 assert(stationary.segments.every(x=>x.motion.angle===0));
 assert.throws(()=>compilePositionThenRotation(shape,start,
     {position:p(5),rotation:{x:0,y:1,z:0,w:0}}),/angular step/);
 }

 {
 const identity=[1,0,0,0,1,0,0,0,1],basis=[p(1),p(0,1),p(0,0,1)];
 const err=measureFrozenFrameSampleError(p(0),basis,p(.01),basis,2);
 near(err.positionError,.01);near(err.pointErrorEstimate,.01);
 const turned=[p(0,1),p(-1),p(0,0,1)];
 const rotated=measureFrozenFrameSampleError(p(0),basis,p(0),turned,2);
 near(rotated.frameError,2);near(rotated.pointErrorEstimate,4);
 assert.throws(()=>measureFrozenFrameSampleError(p(0),basis,p(NaN),basis,2),/Invalid/);
 const ideal=sampleIdealFrozenFrame(poseLut,.2,identity,p(10),planarUp,1);
 assert(ideal);assert.equal(ideal.axes.length,3);
 const reverse=sampleIdealFrozenFrame(poseLut,.2,identity,p(10),planarUp,-1);
 near(mag(sub(ideal.axes[1],reverse.axes[1])),0);
 near(mag(p(ideal.axes[2].x+reverse.axes[2].x,ideal.axes[2].y+reverse.axes[2].y,ideal.axes[2].z+reverse.axes[2].z)),0);
 assert.equal(sampleIdealFrozenFrame(poseLut,.2,[2,0,0,0,1,0,0,0,1],p(0),planarUp,1),null);
 }
 {
 const ref={kind:'obb',box:{center:p(0),half:p(2,.5,.25),axes:[p(1),p(0,1),p(0,0,1)]}};
 const flipped={kind:'obb',box:{...ref.box,axes:[p(-1),p(0,-1),p(0,0,1)]}};
 near(measureLocalPrimitiveDiscrepancy(ref,flipped),0);
 near(measureLocalPrimitiveDiscrepancy(ref,{kind:'obb',box:{...ref.box,center:p(.02),half:p(2,.6,.25)}}),.12);
 const cap={kind:'capsule',capsule:{a:p(-2),b:p(2),radius:.2}};
 near(measureLocalPrimitiveDiscrepancy(cap,{kind:'capsule',capsule:{a:p(2),b:p(-2),radius:.3}}),.1);
 assert.equal(measureLocalPrimitiveDiscrepancy(ref,cap),null);
 }
 // Exact moving sphere against double-sided WORLD triangles.
 const tri=[p(4,-2,-2),p(4,2,-2),p(4,0,2)];
 near(sweptSphereTriangleEntry(p(0),p(10),...tri,.5),.35);
 near(sweptSphereTriangleEntry(p(10),p(0),...tri,.5),.55);
 near(sweptSphereTriangleEntry(p(0,2,-2),p(10,2,-2),...tri,.5),.35);
 assert.equal(sweptSphereTriangleEntry(p(0,5,5),p(10,5,5),...tri,.5),null);
 assert.equal(sweptSphereTriangleEntry(p(4.2),p(5),...tri,.5),0);
 near(sweptSphereTriangleEntry(p(0),p(10),p(4),p(4),p(4),.5),.35);
 // Axis-parallel approach toward an edge in the triangle plane.
 near(sweptSphereTriangleEntry(p(4,3,0),p(4,0,0),...tri,.5),
      (3-(1+Math.sqrt(5)/4))/3,2e-5);
 const vertices=tri.map(q=>({...q}));
 const compiled=buildProximityTriangleMesh(vertices,[0,1,2]);
 vertices[0].x=1000; // Snapshot is immutable.
 assert(Object.isFrozen(compiled.root));
 assert(Object.isFrozen(compiled.root.triangles[0].a));
 near(sweptSphereMeshEntry(p(0),p(10),compiled,.5),.35);
 assert.equal(sweptSphereMeshEntry(p(0,7),p(10,7),compiled,.5),null);
 const meshRegistry=new SplineProximityRegistry(),solid={},driver={};
 meshRegistry.setMesh(solid,tri,[0,1,2]);
 report=meshRegistry.limit(driver,t=>p(t*10),.5,0);
 assert(report.limited);near(report.fraction,.35,3e-4);
 assert.equal(meshRegistry.get(solid).mesh.triangleCount,1);
 assert.equal(meshRegistry.getTelemetry().lastTriangleTests>0,true);
 assert(!meshRegistry.limit(driver,t=>p(t*10,7),.5,0).limited);
 // BVH must narrow test set: one near triangle, hundreds of distant ones.
 const far=tri.map(q=>({...q})),ix=[0,1,2];
 for(let i=0;i<512;i++){
    const offset=far.length;
    far.push(p(40+i*.03,-1,-1),p(40+i*.03,1,-1),p(40+i*.03,0,1));
    ix.push(offset,offset+1,offset+2);
 }
 const big=buildProximityTriangleMesh(far,ix),perf={triangleTests:0,visitedNodes:0};
 near(sweptSphereMeshEntry(p(0),p(10),big,.5,perf),.35);
 assert(perf.triangleTests<32,'BVH should cull far mesh triangles');
 assert(perf.visitedNodes<100,'BVH visits only nearby nodes');
 meshRegistry.setMesh(solid,far,ix);
 assert(meshRegistry.limit(driver,t=>p(t*10),.5,0).limited);
 meshRegistry.set(solid,p(5),.5);
 assert.equal(meshRegistry.get(solid).mesh,undefined,'Replacing shape releases mesh BVH');
 assert.throws(()=>buildProximityTriangleMesh(tri,[0,1,9]),/indices/);
 assert.throws(()=>buildProximityTriangleMesh(tri,[0,1]),/size/);
 assert.throws(()=>buildProximityTriangleMesh([p(NaN),...tri],[0,1,2]),/vertices/);
 assert.throws(()=>meshRegistry.setMesh({},[p(-500),p(500),p(0)],[0,1,2]),/radius/);
 meshRegistry.remove(solid);assert.equal(meshRegistry.size,0);
 meshRegistry.clear();
 oldSphere.clear();registry.clear();
 console.log('PROXIMITY SHAPES PASS: mesh BVH and swept Sphere–World-AABB/OBB/capsule, rounded corners and caps, no long-box false positive, conservative broadphase and registry cleanup.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
