'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lod-chunk-probe-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,path.resolve(__dirname,'../examples/installable/Performance/NativeLodChunkProbeMath.ts')]);
 const {lodChunkProbeStep,checkLodChunkObservation}=require(path.join(dir,'NativeLodChunkProbeMath.js'));
 const steps=Array.from({length:20},(_,i)=>lodChunkProbeStep(i,1,3));
 assert.deepEqual(steps.slice(0,5).map(s=>s.to),[1,2,1,0,0]);assert.equal(steps.filter(s=>s.record).length,15);assert(steps[19].done);
 assert.throws(()=>lodChunkProbeStep(20,1,3));assert.throws(()=>lodChunkProbeStep(0,1,2));
 const row={from:0,to:1,expectedFrom:0,expectedTo:1,meshCount:1,triangles:256,vertices:258,reusedMeshes:0,priorMeshCount:2,maxMeshTriangles:256,colliderTriangles:512,colliderReused:true,frameBuilds:0,frameReuses:1,planParses:0};
 const ok=(r,c=true,p=true)=>checkLodChunkObservation(r,c,p,512,256);
 assert(ok(row));assert(!ok({...row,colliderReused:false}));assert(!ok({...row,triangles:255}));assert(!ok({...row,frameBuilds:1}));
 const warm={...row,from:0,to:0,expectedTo:0,meshCount:2,triangles:512,vertices:516,reusedMeshes:2,colliderReused:false};
 assert(ok(warm));assert(!ok({...warm,reusedMeshes:1}));assert(!ok({...warm,maxMeshTriangles:257}));
 assert(ok({...row,priorMeshCount:1,colliderTriangles:0,colliderReused:false},false,false));
 assert(!ok({...row,priorMeshCount:1,reusedMeshes:1,colliderTriangles:0,colliderReused:false},false,false));
 console.log('NATIVE LOD CHUNK PROBE PASS: schedule, geometry, ownership and collider predicates; no native measurement.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
