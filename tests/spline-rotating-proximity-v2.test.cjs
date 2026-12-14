'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-rotating-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {sweepRotatingProximity:sweep}=require(path.join(out,'Core/SplineRotatingProximity.js'));
 const p=(x=0,y=0,z=0)=>({x,y,z}),axes=[p(1),p(0,1),p(0,0,1)];
 const box={kind:'obb',box:{center:p(),half:p(3,.1,.1),axes}};
 const motion={pivot:p(),velocity:p(),angularVelocity:p(0,0,Math.PI/2),seconds:1};
 const fixed={...motion,angularVelocity:p()};
 const run=(a,b,r,shape,m,opt)=>sweep(a,b,r,shape,m,opt);
 const block=(result,t,tol=.001)=>{assert.notEqual(result.status,'clear');assert(result.lower<=t+tol,JSON.stringify(result));assert(result.lower<=result.upper);};
 assert.equal(run(p(0,4),p(0,4),.2,box,motion).status,'clear');
 // A thin box rotates into a stationary sphere. The sphere would be
 // permanently blocked by a circumscribed sphere but not at t=0.
 const hit=run(p(0,2),p(0,2),.2,box,motion);
 const time=(Math.PI/2-Math.asin(.3/2))/(Math.PI/2);
 block(hit,time);assert(Math.abs(hit.lower-time)<.001);
 assert.equal(run(p(0,2),p(0,2),.2,box,fixed).status,'clear');
 assert.equal(run(p(),p(),.2,box,motion).status,'contact');
 // Rotation away from the point; envelope-only would still block.
 assert.equal(run(p(2,2),p(2,2),.1,box,{...motion,angularVelocity:p(0,0,-Math.PI/2)}).status,'clear');
 // Remote pivot orbit with capsule (degenerate segment = sphere).
 const sphere={kind:'capsule',capsule:{a:p(3),b:p(3),radius:.2}};
 const orbitTime=1-2*Math.asin(.4/6)/(Math.PI/2);
 const orbit=run(p(0,3),p(0,3),.2,sphere,motion);block(orbit,orbitTime);assert(Math.abs(orbit.lower-orbitTime)<.001);
 // Translating and accelerating pivot, with an independent analytic hit.
 const accelerated={...fixed,velocity:p(1),acceleration:p(2)};
 const a=run(p(1),p(1),.2,{kind:'capsule',capsule:{a:p(),b:p(),radius:.2}},accelerated);
 const expected=(-1+Math.sqrt(1+4*.6))/2;block(a,expected);assert(Math.abs(a.lower-expected)<.001);
 const capsule={kind:'capsule',capsule:{a:p(-3),b:p(3),radius:.1}};
 block(run(p(0,2),p(0,2),.2,capsule,motion),time);
 const budget=run(p(0,2),p(0,2),.2,box,motion,{maxIntervals:1});
 assert.equal(budget.status,'uncertain');assert.equal(budget.reason,'budget');assert.equal(budget.intervals,1);
 // Tangency is not falsely certified clear.
 block(run(p(0,3.4),p(0,3.4),.2,sphere,motion),1);
 // Seeded independent 2D inverse-rotation oracle: any dense sample
 // of actual overlap must not produce a clear or later first interval.
 let seed=12453;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<160;i++){
   const a=p(rand()*10-5,rand()*10-5),b=p(rand()*10-5,rand()*10-5),
    w=(rand()-.5)*12,v=p(rand()*4-2,rand()*4-2),acc=p(rand()*4-2,rand()*4-2);
   const m={...motion,angularVelocity:p(0,0,w),velocity:v,acceleration:acc};
   let first=null;
   for(let j=0;j<=4000;j++){
     const t=j/4000,x=a.x+(b.x-a.x)*t-v.x*t-.5*acc.x*t*t,y=a.y+(b.y-a.y)*t-v.y*t-.5*acc.y*t*t;
     const xx=x*Math.cos(w*t)+y*Math.sin(w*t),yy=-x*Math.sin(w*t)+y*Math.cos(w*t);
     if(Math.hypot(Math.max(0,Math.abs(xx)-3),Math.max(0,Math.abs(yy)-.1))<.2){first=t;break;}
   }
   const r=run(a,b,.2,box,m);if(first!==null)block(r,first,1e-8);
   assert(r.intervals<=4096);
 }
 for(const invalid of [{...motion,angularVelocity:p(31)},{...motion,seconds:2},{...motion,pivot:p(Infinity)},{...motion,acceleration:p(81)}])
   assert.throws(()=>run(p(),p(),.2,box,invalid),/Invalid/);
 assert.throws(()=>run(p(),p(),.2,box,motion,{maxIntervals:0}),/Invalid/);
 // Axis-aware displacement: a long axial offset is not an orbit.
 // With a one-interval budget, these are provably clear even at 30 rad/s.
 const axialMotion={...motion,angularVelocity:p(0,0,30)};
 const axialBox={kind:'obb',box:{center:p(0,0,50000),half:p(.1,.1,3),axes}};
 const axialCapsule={kind:'capsule',capsule:{a:p(0,0,49997),b:p(0,0,50003),radius:.1}};
 for(const shape of [axialBox,axialCapsule]){
   const r=run(p(2,0,50000),p(2,0,50000),.2,shape,axialMotion,{maxIntervals:1});
   assert.deepEqual(r,{status:'clear',intervals:1});
 }
 // Multi-turn rotation: endpoint and midpoint may coincide, but the
 // maximum chord displacement must still cover intermediate contact.
 const turns={...motion,angularVelocity:p(0,0,8*Math.PI)};
 const intermediate=run(p(0,2),p(0,2),.2,box,turns);
 const earliest=(Math.PI/2-Math.asin(.3/2))/(8*Math.PI);
 block(intermediate,earliest,1e-8);assert(intermediate.lower>earliest-.001);
 // Oblique axis: a degenerate capsule is a sphere orbiting around (1,1,1).
 // Rodrigues rotation by 120 degrees maps (3,0,0) to (0,3,0).
 const oblique={...motion,angularVelocity:p(2*Math.PI/(3*Math.sqrt(3)),2*Math.PI/(3*Math.sqrt(3)),2*Math.PI/(3*Math.sqrt(3)))};
 const obliqueHit=run(p(0,3),p(0,3),.2,sphere,oblique);
 const obliqueTime=1-2*Math.asin(.4/(2*Math.sqrt(6)))/(2*Math.PI/3);
 block(obliqueHit,obliqueTime,1e-8);assert(obliqueHit.lower>obliqueTime-.001);
 // Tiny nonzero angular components must not poison the inverse transform.
 assert.deepEqual(run(p(0,2),p(0,2),.2,box,{...motion,angularVelocity:p(Number.MIN_VALUE,Number.MIN_VALUE,0)}),
   {status:'clear',intervals:1});
 // Relative velocity reverses at the midpoint. Equal endpoints do not
 // imply stationary relative motion; an interior collision is retained.
 const reversing={...fixed,velocity:p(-4),acceleration:p(8)};
 const reversingHit=run(p(1),p(1),.2,{kind:'capsule',capsule:{a:p(2),b:p(2),radius:.2}},reversing);
 // Relative query x=1+4t-4t², first reaches x=1.6.
 const reversingTime=(1-Math.sqrt(.4))/2;
 block(reversingHit,reversingTime,1e-8);assert(reversingHit.lower>reversingTime-.001);
 // A later polyline segment starts from the absolute motion time,
 // including both angular phase and pivot acceleration.
 const later=run(p(0,2),p(0,2),.2,box,motion,{fromFraction:.5,toFraction:1});
 block(later,(time-.5)*2);assert(Math.abs(later.lower-(time-.5)*2)<.001);
 const laterAccel=run(p(1),p(1),.2,{kind:'capsule',capsule:{a:p(),b:p(),radius:.2}},accelerated,{fromFraction:.25,toFraction:.75});
 assert.notEqual(laterAccel.status,'clear');assert(Math.abs(laterAccel.lower-(expected-.25)*2)<.001);
 assert.throws(()=>run(p(),p(),.2,box,motion,{fromFraction:.8,toFraction:.2}),/Invalid/);
 const {SplineProximityRegistry,planSplineProximity}=require(path.join(out,'Core/SplineProximity.js'));
 const registry=new SplineProximityRegistry(),owner={},query={},opt={rotatingNarrowphase:true};
 registry.setObb(owner,box.box);registry.setVelocity(owner,p());
 registry.setAngularVelocity(owner,motion.angularVelocity,p());
 for(const samples of [2,16,64]){
   const plan=registry.limit(query,()=>p(0,2),.2,0,samples,1,opt);
   assert(plan.limited&&plan.fraction<=time&&plan.fraction>time-.002);
   assert(registry.limit(query,()=>p(0,2),.2,0,samples,1,{rotationEnvelope:true}).stopped);
   assert(!registry.limit(query,()=>p(0,2),.2,0,samples,1).limited);
 }
 registry.setAngularVelocity(owner,p(0,0,-Math.PI/2),p());
 assert(!registry.limit(query,()=>p(2,2),.1,0,16,1,opt).limited);
 // Offset collider begins outside the ordinary center-based broadphase.
 const remote={a:p(20),b:p(20),radius:.2},pivot=p();
 registry.setCapsule(owner,remote);registry.setVelocity(owner,p());
 registry.setAngularVelocity(owner,p(0,0,Math.PI),pivot);pivot.x=999;
 assert.equal(registry.get(owner).rotationPivot.x,0);
 registry.get(owner).rotationPivot.x=999;
 assert.equal(registry.get(owner).rotationPivot.x,0);
 assert.equal(registry.getMaximumTelemetry().pivotOffset,20);
 const point=()=>p(-20);
 assert(!registry.limit(query,point,.2,0,16,1).limited);
 const remotePlan=registry.limit(query,point,.2,0,16,1,opt);
 const oracle=planSplineProximity(query,point,new Map([[owner,registry.get(owner)]]),.2,0,16,undefined,1,opt);
 assert.deepEqual(remotePlan,oracle);assert(remotePlan.limited&&remotePlan.fraction>.98);
 assert(registry.getTelemetry().lastCandidates===1);
 // Explicit pivot mesh now uses the immutable original BVH rather than
 // the enclosing sphere. A surface at x=20 orbits to x=-20 at t=1.
 registry.setMesh(owner,[p(20,-1,-1),p(20,1,-1),p(20,0,1)],[0,1,2]);
 registry.setVelocity(owner,p());registry.setAngularVelocity(owner,p(0,0,Math.PI),p());
 const meshPlan=registry.limit(query,point,.2,0,16,1,opt);
 assert(meshPlan.limited&&meshPlan.fraction>.97,JSON.stringify(meshPlan));
 assert(registry.getTelemetry().lastBvhNodes>0);
 assert(registry.getTelemetry().lastTriangleTests>0);
 assert(!registry.limit(query,point,.2,0,16,1).limited);
 const {buildProximityTriangleMesh,sphereMeshContact,boundedSphereMeshContact}=require(path.join(out,'Core/SplineProximityMesh.js'));
 const vertices=[p(3,-1,-1),p(3,1,-1),p(3,0,1)];
 const frozenMesh=buildProximityTriangleMesh(vertices,[0,1,2]),shapeMesh={kind:'mesh',mesh:frozenMesh};
 const axialMesh={kind:'mesh',mesh:buildProximityTriangleMesh(
   [p(.1,-.1,49999),p(.1,.1,49999),p(.1,0,50001)],[0,1,2])};
 assert.deepEqual(run(p(2,0,50000),p(2,0,50000),.2,axialMesh,axialMotion,{maxIntervals:1}),
   {status:'clear',intervals:1});
 const oldRoot=frozenMesh.root,oldJSON=JSON.stringify(frozenMesh);
 const hitMesh=run(p(0,3),p(0,3),.2,shapeMesh,motion);
 // Independently rotate the triangle and evaluate static contact, rather
 // than assuming the face centre determines the first edge contact.
 let firstMeshSample=null;
 for(let j=0;j<=4000;j++){
   const f=j/4000,angle=Math.PI/2*f,c=Math.cos(angle),s=Math.sin(angle);
   const moved=vertices.map(v=>p(v.x*c-v.y*s,v.x*s+v.y*c,v.z));
   if(sphereMeshContact(p(0,3),buildProximityTriangleMesh(moved,[0,1,2]),.2)){firstMeshSample=f;break;}
 }
 assert(firstMeshSample!==null);
 block(hitMesh,firstMeshSample,1e-8);
 assert(hitMesh.lower>firstMeshSample-.003,JSON.stringify({hitMesh,firstMeshSample}));
 assert.equal(run(p(),p(),.2,shapeMesh,motion).status,'clear');
 assert.equal(run(p(0,3),p(0,3),.2,shapeMesh,{...motion,angularVelocity:p(0,0,-Math.PI/2)}).status,'clear');
 const meshMetrics={triangleTests:0,visitedNodes:0};
 const limitedMesh=run(p(0,3),p(0,3),.2,shapeMesh,motion,{maxMeshWork:1,meshMetrics});
 assert.equal(limitedMesh.status,'uncertain');assert.equal(limitedMesh.reason,'budget');assert(meshMetrics.visitedNodes<=1);
 const lateMesh=run(p(0,3),p(0,3),.2,shapeMesh,motion,{fromFraction:.5,toFraction:1});
 assert.notEqual(lateMesh.status,'clear');assert(Math.abs(.5+.5*lateMesh.lower-hitMesh.lower)<.002);
 // Dense reference uses explicitly rotated triangles, independently built
 // at sampled times, to check contact ordering (not an exact oracle).
 for(const omega of [Math.PI/2,-Math.PI/2,Math.PI,6]){
   const m={...motion,angularVelocity:p(0,0,omega),velocity:p(.4),acceleration:p(.6)};
   const q=p(0,3);let sampledHit=null;
   for(let j=0;j<=1000;j++){
     const f=j/1000,c=Math.cos(omega*f),s=Math.sin(omega*f);
     const moved=vertices.map(v=>p(v.x*c-v.y*s+.4*f+.3*f*f,v.x*s+v.y*c,v.z));
     if(sphereMeshContact(q,buildProximityTriangleMesh(moved,[0,1,2]),.2)){sampledHit=f;break;}
   }
   const result=run(q,q,.2,shapeMesh,m);
   if(sampledHit!==null)block(result,sampledHit,1e-8);
 }
 // Budget counts culled nodes and culled leaf triangles, not just hits.
 const staticBudget={remaining:0,triangleTests:0,visitedNodes:0};
 assert.equal(boundedSphereMeshContact(p(),frozenMesh,.2,staticBudget),'uncertain');
 const work={remaining:2,triangleTests:0,visitedNodes:0};
 assert.equal(boundedSphereMeshContact(p(3),frozenMesh,.2,work),'contact');assert.equal(work.remaining,0);
 assert.strictEqual(frozenMesh.root,oldRoot);assert.equal(JSON.stringify(frozenMesh),oldJSON);
 registry.setCapsule(owner,remote);assert.equal(registry.get(owner).rotationPivot,undefined);
 assert.equal(registry.getMaximumTelemetry().pivotOffset,0);
 registry.setAngularVelocity(owner,p(0,0,Math.PI),p());
 assert.throws(()=>registry.setAngularVelocity(owner,p(1),p(Infinity)),/Invalid/);
 assert.equal(registry.getMaximumTelemetry().pivotOffset,20);
 registry.setAngularSpeed(owner,1);assert.equal(registry.get(owner).rotationPivot,undefined);
 registry.setAngularVelocity(owner,p(1),p());registry.setVelocity(owner,p());
 assert.equal(registry.getMaximumTelemetry().pivotOffset,0);
 registry.setAngularVelocity(owner,p(1),p());registry.clearVelocity(owner);
 assert.equal(registry.get(owner).rotationPivot,undefined);
 registry.setVelocity(owner,p());registry.setAngularVelocity(owner,p(1),p());registry.remove(owner);
 assert.equal(registry.getMaximumTelemetry().pivotOffsetIndex.entries,0);
 registry.clear();
 registry.setObb(owner,box.box);registry.setVelocity(owner,p());
 registry.setAngularVelocity(owner,motion.angularVelocity,p());
 registry.limit(query,()=>p(),.2,0,16,1,opt);
 let counts=registry.getTelemetry().lastRotating;
 assert.equal(counts.candidates,1);assert.equal(counts.contact,1);assert.equal(counts.segments,1);
 counts.contact=99;assert.equal(registry.getTelemetry().lastRotating.contact,1);
 registry.limit(query,()=>p(0,4),.2,0,16,1,opt);
 counts=registry.getTelemetry().lastRotating;
 assert.equal(counts.candidates,1);assert.equal(counts.clear,16);assert.equal(counts.segments,16);
 registry.setAngularVelocity(owner,motion.angularVelocity); // no explicit pivot
 registry.limit(query,()=>p(0,2),.2,0,16,1,opt);
 counts=registry.getTelemetry().lastRotating;
 assert.equal(counts.candidates,0);assert.equal(counts.segments,0);assert.equal(counts.fallback,1);
 registry.limit(query,()=>p(0,2),.2,0,16,1,{rotationEnvelope:true});
 assert(Object.values(registry.getTelemetry().lastRotating).every(x=>x===0));
 assert.equal(registry.getTelemetry().totalRotating.contact,1);
 assert.equal(registry.getTelemetry().totalRotating.fallback,1);
 registry.clear();assert(Object.values(registry.getTelemetry().totalRotating).every(x=>x===0));
 // Shared limits apply across owners AND segments, including calls without
 // telemetry. Fallback is a conservative envelope, not an omitted obstacle.
 const {MAX_ROTATING_QUERY_DISPATCHES,MAX_ROTATING_QUERY_INTERVALS,MAX_ROTATING_QUERY_MESH_WORK}=require(path.join(out,'Core/SplineProximityPrediction.js'));
 const small={rotatingNarrowphase:true,rotatingBudget:{dispatches:2,intervals:8,meshWork:8}};
 registry.setObb(owner,box.box);registry.setVelocity(owner,p());registry.setAngularVelocity(owner,p(0,0,-Math.PI/2),p());
 const awayPath=()=>p(2,2);
 assert(!registry.limit(query,awayPath,.1,0,16,1,opt).limited);
 const constrained=registry.limit(query,awayPath,.1,0,16,1,small);
 counts=registry.getTelemetry().lastRotating;
 assert(constrained.limited&&counts.queryBudgetFallback>0&&counts.segments<=2&&counts.intervals<=8);
 const direct=planSplineProximity(query,awayPath,new Map([[owner,registry.get(owner)]]),.1,0,16,undefined,1,small);
 assert.deepEqual(constrained,direct);
 // Zero budget must still allow envelope-clear segments, and find a
 // later owner that intersects even after prior owners used the budget.
 registry.clear();const blockers=new Map();
 for(let i=0;i<80;i++){
   const id={i};registry.setObb(id,box.box);registry.setVelocity(id,p());
   registry.setAngularVelocity(id,p(0,0,-Math.PI/2),p());blockers.set(id,registry.get(id));
 }
 registry.limit(query,awayPath,.1,0,64,1,opt);
 counts=registry.getTelemetry().lastRotating;
 assert(counts.queryBudgetFallback>0&&counts.segments<=MAX_ROTATING_QUERY_DISPATCHES&&counts.intervals<=MAX_ROTATING_QUERY_INTERVALS);
 assert(counts.meshWork<=MAX_ROTATING_QUERY_MESH_WORK);
 const zero={rotatingNarrowphase:true,rotatingBudget:{dispatches:0}};
 assert(registry.limit(query,awayPath,.1,0,16,1,zero).stopped);
 assert.equal(registry.getTelemetry().lastRotating.segments,0);
 const clear=planSplineProximity(query,()=>p(100),blockers,.1,0,16,undefined,1,zero);
 assert(!clear.limited);
 for(const bad of [{dispatches:-1},{intervals:4097},{meshWork:1.5},null])
   assert.throws(()=>registry.limit(query,awayPath,.1,0,16,1,{...opt,rotatingBudget:bad}),/budget/);
 registry.clear();
 // Mesh shared work includes node visits AND culled leaf triangles.
 registry.setMesh(owner,[p(3,-1,-1),p(3,1,-1),p(3,0,1)],[0,1,2]);
 registry.setVelocity(owner,p());registry.setAngularVelocity(owner,motion.angularVelocity,p());
 const meshSmall={...opt,rotatingBudget:{meshWork:1}};
 const meshBound=registry.limit(query,()=>p(0,3),.2,0,16,1,meshSmall);
 counts=registry.getTelemetry().lastRotating;
 assert(meshBound.limited);assert(counts.meshWork<=1);assert(counts.budgetExhausted+counts.queryBudgetFallback>0);
 registry.clear();
 console.log('ROTATING PROXIMITY PASS: OBB/capsule, remote pivot, acceleration, grazing, budget and seeded overlap oracle.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
