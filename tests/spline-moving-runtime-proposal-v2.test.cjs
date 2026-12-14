'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-runtime-proposal-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),q=(x=0,y=0,z=0,w=1)=>({x,y,z,w});
try{
 cp.execFileSync('tsc',['--target','ES2020','--module','commonjs','--strict','--skipLibCheck','--outDir',out,
    path.join(root,'assets/splines/Core/SplineMovingRuntimeProposal.ts')],{stdio:'pipe'});
 const {compileMovingRuntimeProposal:compile,sameMovingPrimitiveSnapshot:same}=require(path.join(out,'SplineMovingRuntimeProposal.js'));
 const {sampleMovingPrimitivePose:pose}=require(path.join(out,'SplineMovingPrimitivePair.js'));
 const from={position:p(),rotation:q()},to={position:p(3,4),rotation:q(0,0,Math.sin(Math.PI/4),Math.cos(Math.PI/4))};
 const shapes=[{kind:'obb',box:{center:p(1),half:p(.5,.2,.3),axes:[p(1),p(0,1),p(0,0,1)]}},
    {kind:'capsule',capsule:{a:p(1),b:p(2),radius:.2}},{kind:'sphere',center:p(1),radius:.2}];
 for(const shape of shapes){
    const before=JSON.stringify(shape),r=compile(shape,from,to,.2,.1,.002);
    assert(Object.isFrozen(r)&&Object.isFrozen(r.phases));
    assert.equal(r.phases.length,2);
    const [a,b]=r.phases;
    assert.equal(a.kind,'translation');assert.equal(b.kind,'rotation');
    assert.equal(a.seconds,.1);assert.equal(b.seconds,.1);
    assert.equal(a.motion.angle,0);assert.deepEqual(a.motion.displacement,p(3,4));
    assert.deepEqual(b.motion.displacement,p());assert(Math.abs(b.motion.angle-Math.PI/2)<1e-9);
    assert(same(pose(a.shape,a.motion,1),b.shape));
    const end=pose(b.shape,b.motion,1);
    const center=end.kind==='obb'?end.box.center:end.kind==='capsule'?end.capsule.a:end.center;
    assert(Math.abs(center.x-3)<1e-9&&Math.abs(center.y-5)<1e-9);
    assert.equal(JSON.stringify(shape),before);
    assert(Object.isFrozen(a.motion.displacement));
    assert(!same(shape,end));
 }
 assert.throws(()=>compile(shapes[0],from,to,0,.1,.002),/settings/);
 assert.throws(()=>compile(shapes[0],from,to,.2,100,.002),/gap/);
 assert.throws(()=>compile(shapes[0],from,{position:p(),rotation:q(0,0,1,0)},.2,0,.002),/subdivision/);
 assert.throws(()=>compile(shapes[0],from,{position:p(2e5),rotation:q()},.2,0,.002),/pose/);
 const stationary=compile(shapes[0],from,from,.1,0,.001);
 assert(stationary.phases.every(s=>s.motion.angle===0&&s.motion.displacement.x===0));
 console.log('MOVING RUNTIME PROPOSAL Q2G4A PASS: two phases, continuity, immutability, domain and stationary.');
}finally{fs.rmSync(out,{recursive:true,force:true});}
