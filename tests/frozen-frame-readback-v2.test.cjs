'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'frozen-readback-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,
  path.resolve(__dirname,'../examples/installable/Performance/NativeFrozenFrameReadbackMath.ts')]);
 const {frozenFrameReadbackSchedule}=require(path.join(dir,'NativeFrozenFrameReadbackMath.js'));
 for(const count of [2,17,65])for(const reverse of [false,true]){
  const s=frozenFrameReadbackSchedule(count,reverse);
  assert.equal(s.length,count);assert(Object.isFrozen(s));
  assert.equal(s[0],reverse?.8:.2);assert.equal(s.at(-1),reverse?.2:.8);
  assert(s.slice(1).every((p,i)=>reverse?p<s[i]:p>s[i]));
 }
 assert.throws(()=>frozenFrameReadbackSchedule(66,false));
 assert.throws(()=>frozenFrameReadbackSchedule(1,false));
 console.log('FROZEN FRAME READBACK SCHEDULE PASS: native execution NOT RUN.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
