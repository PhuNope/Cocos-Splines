'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'frozen-frame-fixture-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,
  path.resolve(__dirname,'../examples/installable/Performance/NativeFrozenFrameFixtureMath.ts')]);
 const {frozenFrameFixture}=require(path.join(dir,'NativeFrozenFrameFixtureMath.js'));
 for(const reverse of [false,true])for(const capsule of [false,true])for(let i=1;i<=6;i++){
  const f=frozenFrameFixture('FF0'+i,reverse,capsule);
  assert(Object.isFrozen(f));assert.equal(f.direction,reverse?-1:1);
  assert.equal(f.capsule,capsule);assert.equal(f.from,reverse?.8:.2);
  assert(Math.abs(f.to-f.from-(i===4?0:f.direction*.2))<1e-12);
  assert.equal(f.unsupportedUp,i===5);
  assert.equal(f.maxPairTests,i===6?0:4096);assert.equal(f.maxIntervals,i===6?0:256);
  if(i===1||i===5){assert.equal(f.obstacle,null);continue;}
  assert(Object.isFrozen(f.obstacle));
  assert(Math.abs(f.obstacle.z-(f.from+f.to)*5)<1e-12);
  if(i===2||i===6){
   assert(f.obstacle.x>f.boxHalf.x+f.obstacle.radius+f.gap+f.tolerance+f.modelAllowance);
   assert(f.obstacle.x< f.boxHalf.z+f.obstacle.radius+f.gap);
  }else assert.equal(f.obstacle.x,0);
 }
 assert.throws(()=>frozenFrameFixture('FF07',false,false),/Invalid/);
 console.log('FROZEN FRAME FIXTURE MATH PASS: 24 deterministic combinations; native NOT RUN.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
