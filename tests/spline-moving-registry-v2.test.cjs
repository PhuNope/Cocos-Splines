'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-registry-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),axes=[p(1),p(0,1),p(0,0,1)];
const sphere=(x,y=0,z=0,r=.2)=>({kind:'sphere',center:p(x,y,z),radius:r});
const motion=(pivot,displacement=p(),angle=0,axis=p(0,0,1))=>({pivot,displacement,angle,axis});
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {SplineProximityRegistry}=require(path.join(out,'Core/SplineProximity.js'));
 const {sweepMovingPrimitivePair:sweep}=require(path.join(out,'Core/SplineMovingPrimitivePair.js'));
 const reg=new SplineProximityRegistry(),own={},other={},shape=sphere(0),still=motion(p());
 const query=(options={})=>reg.limitMovingPrimitive(own,shape,still,0,options);
 assert.equal(query().movingShapeSweep.status,'clear');
 assert.throws(()=>reg.limitMovingPrimitive(own,shape,motion(p(),p(),0,p()),0),/axis/);
 assert.equal(reg.setExplicitMotion(other,motion(p(60),p(-60))),false);
 reg.set(other,p(60),.2);
 reg.setVelocity(other,p(-60)); // no implicit prediction
 assert.equal(query().movingShapeSweep.status,'clear');
 const model=motion(p(60),p(-60));
 assert(reg.setExplicitMotion(other,model));
 model.displacement.x=0;
 const copy=reg.getExplicitMotion(other);copy.displacement.x=0;
 assert.equal(reg.getExplicitMotion(other).displacement.x,-60);
 assert.throws(()=>reg.setExplicitMotion(other,motion(p(60),p(),9*Math.PI)),/motion/);
 const report=query(),expected=sweep(shape,still,sphere(60),motion(p(60),p(-60)));
 assert.equal(report.obstacle,other);
 assert.equal(report.movingShapeSweep.status,'uncertain');
 assert.equal(report.movingShapeSweep.movingCandidates,1);
 assert(Math.abs(report.fraction-(expected.lower-1e-5))<1e-9);
 assert.equal(reg.limit(own,()=>p(),.2,0).limited,false); // legacy unchanged
 assert.equal(query({maxIntervals:0}).movingShapeSweep.status,'budget');
 assert.equal(query({maxIntervals:0}).obstacle,null);
 // Re-publication invalidates motion, even identical geometry.
 reg.set(other,p(60),.2);assert.equal(reg.getExplicitMotion(other),null);
 assert.equal(query().movingShapeSweep.status,'clear');
 // Far pivot swing into own location: starts outside ordinary center range.
 reg.setCapsule(other,{a:p(40),b:p(40),radius:.2});
 reg.setExplicitMotion(other,motion(p(20),p(),Math.PI));
 const swing=query();assert(swing.limited&&swing.fraction>.98,JSON.stringify(swing));
 reg.clearExplicitMotion(other);assert.equal(query().limited,false);
 // Self exclusion, static obstacle, oversized AABB conservative fallback.
 reg.set(own,p(),.2);reg.setExplicitMotion(own,still);
 assert.equal(query().limited,false);
 const wall={};reg.set(wall,p(0),.2,{min:p(-150,-1,-1),max:p(150,1,1)});
 assert.throws(()=>reg.setExplicitMotion(wall,still),/primitive/);
 const blocked=query();assert.equal(blocked.obstacle,wall);
 assert.equal(blocked.fraction,0);assert(blocked.movingShapeSweep.fallbackCandidates>0);
 reg.remove(wall);
 // Spatial budget exhausted means zero prefix, not a fictitious obstacle.
 const meter={takeCell:()=>false,takeCandidate:()=>false};
 const exhausted=reg.limitMovingPrimitive(own,shape,still,0,{},meter);
 assert.equal(exhausted.movingShapeSweep.status,'budget');assert.equal(exhausted.obstacle,null);
 assert.equal(exhausted.broadphaseBudgetExhausted,true);
 reg.remove(own);assert.equal(reg.getExplicitMotion(own),null);
 reg.remove(other);assert.equal(reg.getExplicitMotion(other),null);
 // Independent full-scan core comparison under ordinary bounded models.
 const states=[];
 for(let i=0;i<24;i++){
    const id={},s=sphere(4+i*3,3*(i%2)),m=motion(s.center,p(-5-i*2,0));
    reg.set(id,s.center,s.radius);reg.setExplicitMotion(id,m);states.push({id,s,m});
 }
 let first=1;
 for(const {s,m} of states){const r=sweep(shape,still,s,m);if(r.status==='uncertain')first=Math.min(first,r.lower);}
 const all=query();
 assert.equal(all.movingShapeSweep.status,first<1?'uncertain':'clear');
 assert(Math.abs(all.fraction-(first<1?Math.max(0,first-1e-5):1))<1e-9);
 reg.clear();assert.equal(reg.size,0);assert.equal(reg.getExplicitMotion(states[0].id),null);
 assert.equal(query().movingShapeSweep.status,'clear');
 console.log('MOVING REGISTRY Q2G1 PASS: explicit motion lifecycle, remote sweep/orbit, static fallback, broadphase budget, full scan parity.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
