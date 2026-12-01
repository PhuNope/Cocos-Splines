'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'geometry-probe-math-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,path.resolve(__dirname,'../examples/installable/Performance/NativeGeometryProbeMath.ts')]);
 const {geometryProbeStep,checkGeometryProbeSample}=require(path.join(dir,'NativeGeometryProbeMath.js'));
 const steps=Array.from({length:12},(_,i)=>geometryProbeStep(i,1,3));
 assert.deepEqual(steps.slice(0,3).map(s=>s.mode),['stable-update','warm-rebuild','dirty-rebuild']);
 assert.equal(steps.filter(s=>s.record).length,9);assert.equal(steps.filter(s=>s.done).length,1);
 assert.throws(()=>geometryProbeStep(12,1,3));assert.throws(()=>geometryProbeStep(0,0,3));
 assert(checkGeometryProbeSample('stable-update',false,5,0,0,0,0));
 assert(checkGeometryProbeSample('warm-rebuild',true,0,5,0,1,0));
 assert(checkGeometryProbeSample('dirty-rebuild',true,5,0,1,0,0));
 assert(!checkGeometryProbeSample('stable-update',true,0,5,0,0,0));
 assert(!checkGeometryProbeSample('warm-rebuild',true,1,4,0,1,0));
 assert(!checkGeometryProbeSample('dirty-rebuild',true,0,5,0,1,0));
 assert(!checkGeometryProbeSample('dirty-rebuild',true,5,0,1,0,1));
 console.log('NATIVE GEOMETRY PROBE PASS: bounded schedule and cache/mesh evidence predicates; no native timings.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
