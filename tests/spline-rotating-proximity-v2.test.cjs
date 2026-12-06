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
 console.log('ROTATING PROXIMITY PASS: OBB/capsule, remote pivot, acceleration, grazing, budget and seeded overlap oracle.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
