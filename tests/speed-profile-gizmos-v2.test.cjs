'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'speed-gizmos-'));
const prior=globalThis.Gizmos3D,original=Module._load;
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out],{stdio:'pipe'});
 class Vec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}}
 class Color{constructor(r,g,b,a){Object.assign(this,{r,g,b,a});}}
 class Component{constructor(){this.node={isValid:true,activeInHierarchy:true};this.enabled=true;}}
 const cc={Vec3,Color,Component,Enum:x=>x,_decorator:{ccclass:()=>x=>x,property:()=>()=>{},menu:()=>x=>x,executeInEditMode:()=>x=>x}};
 Module._load=function(request,parent,isMain){
  if(request==='cc')return cc;
  if(request==='../Core/SplineContainer'&&parent?.filename.endsWith('SplineSpeedProfile.js'))return {SplineContainer:class{}};
  return original.apply(this,arguments);
 };
 const {compileSpeedProfile}=require(path.join(out,'Core','SplineSpeedProfileMath.js'));
 const {buildSpeedGuide}=require(path.join(out,'Editor','SplineSpeedProfileGizmos.js'));
 const {SplineSpeedProfile}=require(path.join(out,'Components','SplineSpeedProfile.js'));
 const arc=[{progress:0,distance:0},{progress:1,distance:20}];
 const thin=compileSpeedProfile([{progress:0,multiplier:2}],[{start:.401,end:.402,maxMultiplier:.3}],0);
 const f=buildSpeedGuide(thin,false,1,8,4,arc),r=buildSpeedGuide(thin,false,-1,8,4,arc);
 assert(f.segments.some(s=>s.from===.401&&s.to===.402&&s.kind==='zone'));
 assert(f.segments.some(s=>Math.abs(s.from-.201)<1e-10&&s.kind==='approach'));
 assert(r.segments.some(s=>Math.abs(s.to-.602)<1e-10&&s.kind==='approach'));
 assert(!f.segments.some(s=>s.from>=.402&&s.kind==='approach'));
 assert(!r.segments.some(s=>s.to<=.401&&s.kind==='approach'));
 const wrapped=compileSpeedProfile([], [{start:.9,end:.1,maxMultiplier:.5}],0);
 const w=buildSpeedGuide(wrapped,true,1,8,4,arc);
 assert.equal(w.segments[0].kind,'zone');assert.equal(w.segments.at(-1).kind,'zone');
 assert.throws(()=>buildSpeedGuide(wrapped,false,1,8,4,arc),/closed/);
 const seam=buildSpeedGuide(compileSpeedProfile([], [{start:.05,end:.1,maxMultiplier:.5}],0),true,1,8,4,arc);
 assert(seam.segments.some(s=>Math.abs(s.from-.85)<1e-10&&s.kind==='approach'));
 const huge=compileSpeedProfile(Array.from({length:128},(_,i)=>({progress:i/127,multiplier:1})),Array.from({length:64},(_,i)=>({start:i/65,end:(i+.1)/65,maxMultiplier:.5})),0);
 const bounded=buildSpeedGuide(huge,false,1,9999,4,arc);
 assert(bounded.segments.length<=416);assert(bounded.markers.length<=256);
 const c=new SplineSpeedProfile();c.spline={node:{isValid:true},count:2,length:10,closed:false,evaluateWorldPosition:p=>new Vec3(20*p,3,4)};
 c.keys=[{progress:0,multiplier:2}];c.zones=[{start:.401,end:.402,maxMultiplier:.3}];c.zoneLookaheadDistance=4;
 c.gizmoSamples=8;const before=JSON.stringify(c.keys)+JSON.stringify(c.zones),calls=[];let rgb;
 globalThis.Gizmos3D={beginColor:(owner,color)=>{assert.equal(owner,c.node);rgb=[color.r,color.g,color.b];},
 drawLine:(owner,a,b)=>calls.push({rgb,a,b}),drawSphere:(owner,p)=>calls.push({rgb,p})};
 c.onDrawGizmosSelected();assert.equal(calls.length,0);
 c.showGizmos=true;c.onDrawGizmosSelected();
 assert(calls.some(x=>x.rgb[0]===242&&x.a&&Math.abs(x.a.x-8.02)<1e-8&&Math.abs(x.b.x-8.04)<1e-8));
 assert(calls.some(x=>x.rgb[0]===255&&x.a&&Math.abs(x.a.x-4.02)<1e-8));
 assert(calls.some(x=>x.p&&x.p.y===3&&x.p.z===4));
 assert.equal(JSON.stringify(c.keys)+JSON.stringify(c.zones),before);
 const len=calls.length;c.zones=[{start:.5,end:.5,maxMultiplier:1}];c.onDrawGizmosSelected();assert.equal(calls.length,len);
 c.zones=[{start:.2,end:.3,maxMultiplier:.5}];c.spline.evaluateWorldPosition=p=>new Vec3(p===1?NaN:p,0,0);
 c.onDrawGizmosSelected();assert.equal(calls.length,len);
 c.spline=null;assert.doesNotThrow(()=>c.onDrawGizmosSelected());
 globalThis.Gizmos3D=null;assert.doesNotThrow(()=>c.onDrawGizmosSelected());
 console.log('SPEED PROFILE GIZMOS PASS: boundaries, direction, world lookahead, seam, budget, read-only drawer and invalid inputs.');
}finally{globalThis.Gizmos3D=prior;Module._load=original;fs.rmSync(out,{recursive:true,force:true});}
