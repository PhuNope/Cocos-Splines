'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-admission-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),q=(angle=0)=>({x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)});
const pose=(x,y=0,angle=0)=>({position:p(x,y),rotation:q(angle)});
const sphere=(x,y=0)=>({kind:'sphere',center:p(x,y),radius:.2});
const box=(x,y=0)=>({kind:'obb',box:{center:p(x,y),half:p(2,.1,.1),axes:[p(1),p(0,1),p(0,0,1)]}});
const caps={maxDispatches:32,maxPairTests:32,maxRigidIntervals:4096,maxBroadphaseCells:50000,maxBroadphaseCandidates:5000};
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
 const {compileMovingRuntimeProposal:compile}=require(path.join(out,'Core/SplineMovingRuntimeProposal.js'));
 const {inspectMovingRuntimeGroup:inspect}=require(path.join(out,'Core/SplineMovingRuntimeAdmission.js'));
 const reg=new SplineProximityRegistry(),a={},b={},obstacle={};
 const set=(id,s)=>s.kind==='sphere'?reg.set(id,s.center,s.radius):reg.setObb(id,s.box);
 const req=(id,s,from,to,seconds=.1)=>({owner:id,proposal:compile(s,from,to,seconds,0,.001),
    staticRevision:reg.staticRevision,isCurrent:()=>true});
 set(a,sphere(0));set(b,sphere(4));
 let requests=[req(a,sphere(0),pose(0),pose(1)),req(b,sphere(4),pose(4),pose(5))];
 const initial=reg.staticRevision,mrev=reg.explicitMotionRevision,telemetry=reg.getTelemetry();
 let r=inspect(reg,requests,caps);
 assert.equal(r.status,'candidate-clear',r.reason);assert.equal(r.phases.length,2);
 assert(r.phases.every(s=>s.tested===2&&s.status==='clear'));
 assert.equal(r.nativeCertified,false);assert.equal(r.runtimeAuthority,'existing-admission');
 assert.equal(reg.staticRevision,initial);assert.equal(reg.explicitMotionRevision,mrev);
 assert.deepEqual(reg.getTelemetry(),telemetry);assert.equal(reg.get(a).position.x,0);
 assert.equal(reg.getExplicitMotion(a),null);
 // Opposite paths: no independent clipping, no second phase.
 requests=[req(a,sphere(0),pose(0),pose(4)),req(b,sphere(4),pose(4),pose(0))];
 r=inspect(reg,requests,caps);assert.equal(r.status,'candidate-limited');
 assert.equal(r.phases.length,1);assert.equal(r.phases[0].phase,'translation');
 assert.equal(r.phases[0].possibleObstacle,b);
 // Phase-two contact at the TRANSLATED seam, not the original location.
 reg.clear();set(a,box(0));set(b,sphere(5,1.5));
 requests=[req(a,box(0),pose(0),pose(5,0,Math.PI/2)),
    req(b,sphere(5,1.5),pose(5,1.5),pose(5,1.5))];
 r=inspect(reg,requests,caps);assert.equal(r.status,'candidate-limited',r.reason);
 assert.equal(r.phases.length,2);assert.equal(r.phases[0].status,'clear');
 assert.equal(r.phases[1].status,'uncertain');assert.equal(r.phases[1].possibleObstacle,b);
 // Static obstacle is preserved by the scratch copy.
 reg.remove(b);set(obstacle,sphere(5,1.5));
 requests=[req(a,box(0),pose(0),pose(5,0,Math.PI/2))];
 r=inspect(reg,requests,caps);assert.equal(r.status,'candidate-limited');
 assert.equal(r.phases[1].possibleObstacle,obstacle);
 // Same logical dispatch cap across phases, not reset per horizon.
 reg.clear();set(a,sphere(0));set(b,sphere(4));
 requests=[req(a,sphere(0),pose(0),pose(1)),req(b,sphere(4),pose(4),pose(5))];
 r=inspect(reg,requests,{...caps,maxDispatches:2});
 assert.equal(r.status,'inconclusive');assert.equal(r.phases.length,2);
 assert.equal(r.phases[1].status,'budget');assert.equal(r.phases[1].budget.dispatches,0);
 r=inspect(reg,requests,{...caps,maxBroadphaseCells:0});
 assert.equal(r.status,'inconclusive');assert.equal(r.phases[0].status,'budget');
 assert.equal(inspect(reg,requests,caps,1).reason,'snapshot-unavailable');
 // Invalid roster, horizon mismatch, forged discontinuity.
 assert.equal(inspect(reg,[requests[0],requests[0]],caps).status,'unavailable');
 assert.equal(inspect(reg,[requests[0],req(b,sphere(4),pose(4),pose(5),.2)],caps).status,'unavailable');
 const prop=requests[0].proposal,bad={...prop,phases:[prop.phases[0],{...prop.phases[1],shape:sphere(99)}]};
 assert.equal(inspect(reg,[{...requests[0],proposal:bad}],caps).status,'unavailable');
 reg.setExplicitMotion(b,requests[1].proposal.phases[0].motion);
 assert.equal(inspect(reg,requests,caps).reason,'snapshot-unavailable');reg.clearExplicitMotion(b);
 assert.equal(inspect(reg,[{...requests[0],isCurrent:()=>false}],caps).status,'stale');
 const changed={...requests[0],isCurrent:()=>{reg.set(b,p(4),.2);return true;}};
 assert.equal(inspect(reg,[changed],caps).status,'stale');
 assert.equal(inspect(reg,requests,caps).status,'stale');
 // Detached mesh/AABB/OBB geometry and original registry isolation.
 reg.clear();set(a,sphere(0));reg.set(obstacle,p(2),.2,{min:p(1.9,-1,-1),max:p(2.1,1,1)});
 r=inspect(reg,[req(a,sphere(0),pose(0),pose(4))],caps);
 assert.equal(r.status,'candidate-limited');assert.equal(r.phases[0].possibleObstacle,obstacle);
 console.log('MOVING COMMON ADMISSION Q2G4B PASS: both phases, seam contact, shared caps, stale/invalid, static geometry and isolation.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
