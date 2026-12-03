'use strict';
const assert=require('node:assert/strict'),cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-cubic-bound-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp]);
 const {boundPairedCubicDeviation:bound}=require(path.join(tmp,'Core/SplineCubicDeviation.js'));
 const M=require(path.join(tmp,'Core/SplineMath.js'));
 const v=(x=0,y=0,z=0)=>({x,y,z}),zero=[v(),v(),v(),v()];
 const c=[v(),v(0,1),v(0,-1),v()];
 assert.equal(bound(c,c,1e-12).upperSquared,0);
 assert.equal(bound(zero,c,.3,{maxDepth:0}).status,'unresolved');
 const tight=bound(zero,c,.3);
 assert.equal(tight.status,'within');assert(tight.upperSquared<=.09);
 const fail=bound(zero,c,.2);
 assert.equal(fail.status,'exceeds');assert(fail.lowerSquared>.04);
 assert.equal(bound(zero,c,.3,{maxNodes:1}).status,'unresolved');
 const shift=c.map(p=>v(p.x+2,p.y,p.z));
 assert.equal(bound(c,shift,1).status,'exceeds');
 assert.equal(bound(c,shift,2.01).status,'within');
 const affine=p=>v(2*p.x+3*p.y+20,4*p.y-7,p.z*.5);
 assert.equal(bound(zero.map(affine),c.map(affine),1).status,'exceeds');
 const snapshot=JSON.stringify(c);
 let seed=89;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*4-2;};
 for(let i=0;i<60;i++){
   const a=Array.from({length:4},()=>v(rand(),rand(),rand()));
   const b=Array.from({length:4},()=>v(rand(),rand(),rand()));
   const tolerance=.5+i%5*.8,r=bound(a,b,tolerance);
   let measured=0;
   for(let j=0;j<=1024;j++){const t=j/1024,d=M.distance(M.bezier(...a,t),M.bezier(...b,t));measured=Math.max(measured,d*d);}
   if(r.status==='within')assert(measured<=tolerance*tolerance+1e-12);
   if(r.upperSquared!==null)assert(measured<=r.upperSquared+1e-12);
   assert(r.lowerSquared<=measured+.001);
 }
 assert.equal(JSON.stringify(c),snapshot);
 assert.equal(bound(zero,zero,Number.MIN_VALUE).status,'unresolved');
 assert.equal(bound(zero,[v(1e308),v(),v(),v()],1).status,'unresolved');
 assert.throws(()=>bound(zero,c,0),/Invalid/);
 assert.throws(()=>bound(zero,c,1,{maxNodes:0}),/Invalid/);
 assert.throws(()=>bound(zero,[v(),v(NaN),v(),v()],1),/Invalid/);
 console.log('CUBIC DEVIATION PASS: interval hull, adaptive proof, witness, budget, affine controls and dense oracle.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
