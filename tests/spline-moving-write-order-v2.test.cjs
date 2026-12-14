'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-write-order-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),q=(angle=0)=>({x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)});
const pose=(x,y=0,angle=0)=>({position:p(x,y),rotation:q(angle)});
const sphere=(x,y=0)=>({kind:'sphere',center:p(x,y),radius:.2});
const box=(x,y=0)=>({kind:'obb',box:{center:p(x,y),half:p(2,.1,.1),axes:[p(1),p(0,1),p(0,0,1)]}});
const caps={maxDispatches:32,maxPairTests:32,maxRigidIntervals:4096,maxBroadphaseCells:50000,maxBroadphaseCandidates:5000};
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
 const {compileMovingRuntimeProposal:compile}=require(path.join(out,'Core/SplineMovingRuntimeProposal.js'));
 const {inspectMovingRuntimeGroup:common,inspectMovingRuntimeWriteOrder:ordered}=require(path.join(out,'Core/SplineMovingRuntimeAdmission.js'));
 const reg=new SplineProximityRegistry(),a={},b={},wall={};
 const set=(id,s)=>s.kind==='sphere'?reg.set(id,s.center,s.radius):reg.setObb(id,s.box);
 const req=(id,s,from,to,gap=0)=>({owner:id,proposal:compile(s,from,to,.1,gap,.001),
    staticRevision:reg.staticRevision,isCurrent:()=>true});
 set(a,sphere(0));set(b,sphere(2));
 const A=req(a,sphere(0),pose(0),pose(2)),B=req(b,sphere(2),pose(2),pose(4));
 const revision=reg.staticRevision,mrev=reg.explicitMotionRevision,telemetry=reg.getTelemetry();
 // A synchronized convoy is clear but the rear-first native write
 // moves into the leader's original occupied location.
 assert.equal(common(reg,[A,B],caps).status,'candidate-clear');
 let r=ordered(reg,[A,B],caps);
 assert.equal(r.status,'candidate-limited');assert.equal(r.reason,'sequential-possible-contact');
 assert(r.phases.every(s=>s.status==='clear'));
 assert.equal(r.sequential.steps.length,1);assert.equal(r.sequential.steps[0].owner,a);
 assert.equal(r.sequential.steps[0].possibleObstacle,b);
 // Front-first clears exactly the requested order. No implicit sorting.
 r=ordered(reg,[B,A],caps);
 assert.equal(r.status,'candidate-clear',r.reason);
 assert.deepEqual(r.sequential.steps.map(s=>[s.owner,s.phase]),[[b,'translation'],[b,'rotation'],[a,'translation'],[a,'rotation']]);
 assert(r.sequential.steps.every(s=>s.status==='clear'));
 assert.equal(r.nativeCertified,false);assert.equal(r.runtimeAuthority,'existing-admission');
 assert.equal(reg.staticRevision,revision);assert.equal(reg.explicitMotionRevision,mrev);
 assert.deepEqual(reg.getTelemetry(),telemetry);assert.equal(reg.get(a).position.x,0);assert.equal(reg.get(b).position.x,2);
 assert.equal(reg.getExplicitMotion(a),null);
 // Common-phase failure must never reach the serial preflight.
 const crossing=req(b,sphere(2),pose(2),pose(0));
 r=ordered(reg,[A,crossing],caps);assert.equal(r.status,'candidate-limited');assert.equal(r.sequential,undefined);
 // Caps carry across all three stages (two common phases plus serial).
 r=ordered(reg,[B,A],{...caps,maxDispatches:4});
 assert.equal(r.status,'inconclusive');assert.equal(r.sequential.status,'budget');
 assert.equal(r.sequential.budget.dispatches,0);
 r=ordered(reg,[B,A],{...caps,maxDispatches:7});
 assert.equal(r.status,'inconclusive');assert.equal(r.sequential.budget.dispatches,3);
 assert.equal(r.sequential.steps.length,4);
 const cells=r.phases.reduce((n,x)=>n+x.budget.broadphase.cells,0);
 r=ordered(reg,[B,A],{...caps,maxBroadphaseCells:cells});
 assert.equal(r.status,'inconclusive');assert.equal(r.sequential.status,'budget');
 // Serial rotation can enter a peer's not-yet-translated pose even when
 // both synchronized phases clear. Translate both away from the origin;
 // A's rotation reaches B's original point before B moves.
 reg.clear();set(a,box(0));set(b,sphere(5,1.5));
 const R=req(a,box(0),pose(0),pose(5,0,Math.PI/2));
 const S=req(b,sphere(5,1.5),pose(5,1.5),pose(9,1.5));
 assert.equal(common(reg,[R,S],caps).status,'candidate-clear');
 r=ordered(reg,[R,S],caps);assert.equal(r.status,'candidate-limited',r.reason);
 assert.equal(r.sequential.steps.length,2);assert.equal(r.sequential.steps[1].phase,'rotation');
 assert.equal(r.sequential.steps[1].possibleObstacle,b);
 // The completed rotation must become the obstacle geometry for later
 // writes. A's new orientation intersects B's later translation; common
 // translation also sees original A, so check a safe reverse order here.
 r=ordered(reg,[S,R],caps);assert.equal(r.status,'candidate-clear',r.reason);
 // Larger stationary peer safety gap is preserved on serial writes.
 reg.clear();set(a,sphere(0));set(b,sphere(2));
 const low=req(a,sphere(0),pose(0),pose(.8)),high=req(b,sphere(2),pose(2),pose(2.8),1);
 assert.equal(common(reg,[low,high],caps).status,'candidate-clear');
 assert.equal(ordered(reg,[low,high],caps).status,'candidate-limited');
 // Revalidation can invalidate the order while checking it. No retained
 // serial clearance escapes a changed original registry revision.
 let checks=0;
 const stale={...high,isCurrent:()=>{if(++checks===5)reg.set(wall,p(30),.2);return true;}};
 r=ordered(reg,[stale,low],caps);assert.equal(r.status,'stale');
 assert.equal(reg.get(a).position.x,0);
 console.log('MOVING WRITE ORDER Q2G4C1 PASS: convoy ordering, serial rotation, shared caps, peer gap and stale isolation.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
