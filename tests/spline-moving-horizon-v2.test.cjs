'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-horizon-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),sphere=(x=0)=>({kind:'sphere',center:p(x),radius:.2});
const motion=(x=0,dx=0)=>({pivot:p(x),displacement:p(dx),axis:p(0,0,1),angle:0});
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
 const reg=new SplineProximityRegistry(),a={},b={},c={};
 reg.set(a,p(),.2);reg.set(b,p(2),.2);reg.set(c,p(100),.2);
 const initial=reg.explicitMotionRevision;
 assert.throws(()=>reg.openMovingHorizon(0,[a,b]),/duration/);
 assert.throws(()=>reg.openMovingHorizon(.1,[a,a]),/participant/);
 assert.throws(()=>reg.openMovingHorizon(.1,[a,{}]),/participant/);
 reg.setExplicitMotion(a,motion());
 assert.throws(()=>reg.openMovingHorizon(.1,[a,b]),/Existing/);
 reg.clearExplicitMotion(a);assert(reg.explicitMotionRevision>initial);
 const roster=[a,b],h=reg.openMovingHorizon(.1,roster,{maxDispatches:4,maxPairTests:4,maxRigidIntervals:8});
 roster.pop();
 assert.equal(h.snapshot().participants,2);assert.equal(h.snapshot().status,'collecting');
 assert.equal(h.limit(a,0).status,'collecting');assert.equal(h.seal(),false);
 assert.throws(()=>reg.openMovingHorizon(.1,[a]),/Existing/);
 assert.throws(()=>reg.setExplicitMotion(a,motion()),/owns/);
 assert.throws(()=>reg.limitMovingPrimitive(a,sphere(),motion(),0),/horizon/);
 assert.equal(h.publish(c,motion(100)),false);
 assert.equal(h.publish(a,motion()),true);
 const m=motion(2,-2);
 assert.equal(h.publish(b,m),true);m.displacement.x=0;
 assert.equal(h.seal(),true);assert.equal(h.seal(),true);
 assert.equal(h.publish(b,motion(2)),false);
 assert.equal(h.limit(c,0).status,'not-participant');
 const qa=h.limit(a,0),qb=h.limit(b,0);
 assert.equal(qa.status,'queried');assert.equal(qb.status,'queried');
 assert.equal(qa.plan.obstacle,b);assert.equal(qb.plan.obstacle,a);
 assert(Math.abs(qa.fraction-qb.fraction)<1e-9);
 assert.equal(h.snapshot().budget.dispatches,2);
 // Inferred prediction updates do not change explicit contract.
 reg.setVelocity(b,p(10));assert.equal(h.snapshot().status,'sealed');
 // External clear invalidates instead of silently treating b as stationary.
 reg.clearExplicitMotion(b);
 assert.equal(h.snapshot().status,'stale');
 assert.deepEqual(h.limit(a,0),{status:'stale',fraction:0,plan:null});
 assert.equal(h.close().status,'closed');assert.equal(h.close().status,'closed');
 assert.equal(reg.getExplicitMotion(a),null);assert.equal(reg.getExplicitMotion(b),null);
 assert.equal(h.limit(a,0).status,'closed');
 // Geometry republish and removal invalidate even if unrelated to roster.
 const h2=reg.openMovingHorizon(.2,[a,b]);
 h2.publish(a,motion());h2.publish(b,motion(2,-2));h2.seal();
 reg.set(c,p(100),.2);
 assert.equal(h2.limit(a,0).status,'stale');h2.close();
 const h3=reg.openMovingHorizon(.2,[a,b]);
 h3.publish(a,motion());reg.remove(b);
 assert.equal(h3.seal(),false);assert.equal(h3.snapshot().status,'stale');h3.close();
 reg.set(b,p(2),.2);
 // Faulty publish transactional; incomplete model cannot be sealed.
 const h4=reg.openMovingHorizon(.1,[a,b]);
 h4.publish(a,motion());
 assert.throws(()=>h4.publish(b,{...motion(2),axis:p()}),/axis/);
 assert.equal(h4.snapshot().published,1);assert.equal(h4.seal(),false);
 h4.publish(b,motion(2,-2));h4.seal();
 // Profiling clock reentry is held; mutation during a query invalidates
 // its result even if the underlying registry finishes successfully.
 let calls=0;
 reg.startProfiling(()=>{
    calls++;
    assert.equal(h4.limit(a,0).status,'busy');
    assert.throws(()=>h4.close(),/busy/);
    if(calls===2)reg.set(c,p(101),.2);
    return calls;
 });
 const stale=h4.limit(a,0);
 assert.equal(stale.status,'stale');assert.equal(stale.fraction,0);assert.equal(stale.plan,null);
 reg.stopProfiling();h4.close();
 // Clear invalidates the whole horizon and closing releases exclusivity.
 const h5=reg.openMovingHorizon(.1,[a]);
 h5.publish(a,motion());h5.seal();reg.clear();
 assert.equal(h5.limit(a,0).status,'stale');h5.close();
 reg.set(a,p(),.2);
 const h6=reg.openMovingHorizon(.1,[a],{maxDispatches:0,maxPairTests:0,maxRigidIntervals:0});
 h6.publish(a,motion());h6.seal();
 const held=h6.limit(a,0);
 assert.equal(held.status,'queried');assert.equal(held.plan.movingShapeSweep.status,'budget');
 assert.equal(held.fraction,0);assert.equal(h6.close().budget.closed,true);
 assert.equal(reg.getExplicitMotion(a),null);
 assert.equal(reg.limitMovingPrimitive(a,sphere(),motion(),0).movingShapeSweep.status,'clear');
 console.log('MOVING HORIZON Q2G3 PASS: exclusive roster, seal, revision invalidation, scoped budgets, reentry and cleanup.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
