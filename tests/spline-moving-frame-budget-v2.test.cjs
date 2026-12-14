'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-frame-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),sphere=(x=0)=>({kind:'sphere',center:p(x),radius:.2});
const motion=(x=0,dx=0)=>({pivot:p(x),displacement:p(dx),axis:p(0,0,1),angle:0});
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
 const {SplineProximityProfileSession}=require(path.join(out,'Core/SplineProximityProfile.js'));
 const reg=new SplineProximityRegistry(),blocker={},own={};
 reg.set(blocker,p(2),.2);reg.setExplicitMotion(blocker,motion(2,-2));
 const direct=reg.limitMovingPrimitive(own,sphere(),motion(),0);
 assert.equal(direct.movingShapeSweep.status,'uncertain');
 const first=reg.getTelemetry();
 assert.equal(first.lastMoving.queries,1);assert.equal(first.lastMoving.uncertain,1);
 assert.equal(first.lastMoving.movingCandidates,1);assert.equal(first.lastMoving.intervals,1);
 first.lastMoving.intervals=999;assert.equal(reg.getTelemetry().lastMoving.intervals,1);
 const session=reg.createFrameQueryBudget({maxDispatches:10,maxPairTests:10,maxRigidIntervals:3});
 const a=session.limitMovingPrimitive(own,sphere(),motion(),0);
 assert.deepEqual(a,direct);assert.equal(session.snapshot().rigidIntervals,1);
 assert.equal(session.snapshot().movingIntervals,1);
 // Static rigid work and moving work share one pool.
 const b=session.limitRigidPrimitive({},sphere(),motion(),0,{maxIntervals:1});
 assert.equal(b.rigidShapeSweep.status,'clear');
 assert.equal(session.snapshot().remainingRigidIntervals,1);
 const cc=session.limitMovingPrimitive({},sphere(),motion(),0);
 assert.equal(cc.movingShapeSweep.status,'uncertain');
 const denied=session.limitMovingPrimitive({},sphere(),motion(),0);
 assert.equal(denied.movingShapeSweep.status,'budget');assert.equal(denied.obstacle,null);
 const ss=session.snapshot();assert.equal(ss.rigidIntervals,3);assert.equal(ss.movingIntervals,2);
 assert.equal(ss.dispatches,3);assert.equal(ss.denied,1);
 assert.equal(reg.getTelemetry().totalMoving.queries,3);
 session.close();assert.equal(session.limitMovingPrimitive(own,sphere(),motion(),0).fraction,0);
 // No dispatch on invalid model even if closed.
 assert.throws(()=>session.limitMovingPrimitive(own,sphere(),{...motion(),axis:p()},0),/axis/);
 // Broadphase budgets are shared with moving queries.
 const limited=reg.createFrameQueryBudget({maxDispatches:3,maxPairTests:3,maxRigidIntervals:10,maxBroadphaseCells:0});
 const br=limited.limitMovingPrimitive(own,sphere(),motion(),0);
 assert.equal(br.broadphaseBudgetExhausted,true);assert.equal(br.movingShapeSweep.status,'budget');
 assert.equal(limited.snapshot().broadphase.exhaustedQueries,1);
 assert.equal(limited.snapshot().rigidIntervals,0);
 // Exception and invalid report retain reservations; reentrant dispatch denied.
 const original=reg.limitMovingPrimitive;
 const fault=reg.createFrameQueryBudget({maxDispatches:3,maxPairTests:3,maxRigidIntervals:5});
 reg.limitMovingPrimitive=()=>{throw Error('injected');};
 assert.throws(()=>fault.limitMovingPrimitive(own,sphere(),motion(),0,{maxIntervals:2}),/injected/);
 assert.equal(fault.snapshot().rigidIntervals,2);assert.equal(fault.snapshot().movingIntervals,2);
 reg.limitMovingPrimitive=()=>({...direct,movingShapeSweep:{...direct.movingShapeSweep,intervals:999}});
 assert.throws(()=>fault.limitMovingPrimitive(own,sphere(),motion(),0,{maxIntervals:2}),/work report/);
 assert.equal(fault.snapshot().rigidIntervals,4);assert.equal(fault.snapshot().failed,2);
 reg.limitMovingPrimitive=function(...args){
    const nested=fault.limitMovingPrimitive(own,sphere(),motion(),0);
    assert.equal(nested.movingShapeSweep.status,'budget');
    return original.apply(this,args);
 };
 fault.limitMovingPrimitive(own,sphere(),motion(),0,{maxIntervals:1});
 assert.equal(fault.snapshot().rigidIntervals,5);assert.equal(fault.snapshot().denied,1);
 reg.limitMovingPrimitive=original;
 // Rolling profiler excludes expired samples, tolerates old telemetry.
 const prof=new SplineProximityProfileSession(2);
 reg.limitMovingPrimitive(own,sphere(),motion(),0);prof.record(.1,reg.getTelemetry());
 assert.equal(prof.summary().moving.queries,1);
 reg.limit(own,()=>p(),.2,0);prof.record(.2,reg.getTelemetry());prof.record(.3,reg.getTelemetry());
 assert.equal(prof.summary().moving.queries,0);
 const legacy={...reg.getTelemetry()};delete legacy.lastMoving;prof.record(.4,legacy);
 assert.equal(prof.summary().moving.intervals,0);
 assert.throws(()=>prof.record(.1,{...reg.getTelemetry(),lastMoving:{...reg.getTelemetry().lastMoving,intervals:-1}}),/moving/);
 reg.clear();assert.equal(reg.getTelemetry().totalMoving.queries,0);
 // 32 requesters compete for only eight intervals, one static candidate.
 reg.set(blocker,p(2),.2);reg.setExplicitMotion(blocker,motion(2,-2));
 const dense=reg.createFrameQueryBudget({maxDispatches:32,maxPairTests:32,maxRigidIntervals:8});
 let admitted=0,held=0;
 for(let i=0;i<32;i++){
    const r=dense.limitMovingPrimitive({i},sphere(),motion(),0);
    if(r.movingShapeSweep.status==='budget'){held++;assert.equal(r.obstacle,null);}
    else admitted++;
 }
 assert.equal(admitted,8);assert.equal(held,24);
 assert.equal(dense.snapshot().movingIntervals,8);assert.equal(dense.snapshot().remainingRigidIntervals,0);
 console.log('MOVING FRAME Q2G2 PASS: shared pool, refunds, denial, broadphase, faults/reentry, rolling telemetry, 32 owners.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
