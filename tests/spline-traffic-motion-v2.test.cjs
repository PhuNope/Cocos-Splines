'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-traffic-motion-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 const {planTrafficMotion:plan,reconcileTrafficMotion:reconcile,sampleTrafficMotionPrefix:sample}=require(path.join(out,'Core/SplineTrafficMotion.js'));
 const base={speed:0,targetSpeed:10,acceleration:2,deceleration:4,seconds:1,stopDistance:null};
 const run=o=>plan({...base,...o});
 const near=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<=tol,JSON.stringify({a,b,tol}));
 let r=run({seconds:2});near(r.distance,4);near(r.endSpeed,4);
 r=run({speed:8,targetSpeed:4,seconds:2});near(r.distance,10);near(r.endSpeed,4);
 r=run({targetSpeed:2,seconds:3});near(r.distance,5);near(r.endSpeed,2);
 r=run({stopDistance:3,seconds:10});near(r.distance,3);near(r.endSpeed,0);assert(!r.emergencyStop);
 r=run({speed:4,stopDistance:2,seconds:1});near(r.distance,2);near(r.endSpeed,0);assert(!r.emergencyStop);
 r=run({speed:8,stopDistance:1,seconds:1});near(r.distance,1);assert(r.emergencyStop&&r.stoppedAtBoundary);near(r.endSpeed,0);
 r=run({speed:8,stopDistance:0});assert(r.emergencyStop&&r.stoppedAtBoundary);near(r.distance,0);
 r=run({targetSpeed:0});near(r.distance,0);near(r.endSpeed,0);
 r=run({speed:4,targetSpeed:0,seconds:2});near(r.distance,2);near(r.endSpeed,0);
 r=run({seconds:2});const prefix=reconcile(r,1);near(prefix.movingSeconds,1);near(prefix.endSpeed,0);assert(prefix.truncated&&prefix.emergencyStop);
 const rolling=sample(r,1);near(rolling.speed,2);near(rolling.seconds,1);
 near(sample(r,0).speed,0);near(sample(r,r.distance).speed,r.endSpeed);
 assert.throws(()=>sample(r,r.distance+1),/Invalid/);
 assert.equal(reconcile(r,r.distance).truncated,false);assert.throws(()=>reconcile(r,r.distance+1),/Invalid/);
 // Constant stationary boundary: partitioned planning agrees with one
 // analytic proposal (including target saturation and the braking switch).
 let seed=751;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<300;i++){
   const speed=rand()*8,targetSpeed=rand()*12,acceleration=.2+rand()*8,deceleration=.2+rand()*8,seconds=.1+rand()*5;
   const stopDistance=i%3===0?null:speed*speed/(2*deceleration)+rand()*40;
   const input={speed,targetSpeed,acceleration,deceleration,seconds,stopDistance};
   const full=plan(input);let v=speed,dist=0,gap=stopDistance;
   for(let j=0;j<20;j++){
     const step=plan({...input,speed:v,seconds:seconds/20,stopDistance:gap});
     assert(step.distance>=0&&step.movingSeconds<=seconds/20+1e-9);
     assert(step.segments.length<=3);
     if(gap!==null){assert(step.distance<=gap);gap=Math.max(0,gap-step.distance);}
     dist+=step.distance;v=step.endSpeed;
   }
   near(dist,full.distance,2e-6);near(v,full.endSpeed,2e-6);
   assert(full.segments.length<=3);assert(full.distance>=0);
   assert(Object.isFrozen(full)&&Object.isFrozen(full.segments));
 }
 for(const invalid of [{seconds:0},{seconds:11},{speed:-1},{acceleration:0},{deceleration:NaN},{stopDistance:-1},{targetSpeed:Infinity}])assert.throws(()=>run(invalid),/Invalid/);
 console.log('TRAFFIC MOTION PASS: analytic ramp, static boundary braking, emergency clamp, prefix reconciliation and partition oracle.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
