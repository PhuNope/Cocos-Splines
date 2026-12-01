'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'native-lod-probe-'));
try{
 const file=path.resolve(__dirname,'../examples/installable/GeometryGraph/NativeLodProbeMath.ts');
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',tmp,file]);
 const {planLodProbe,inspectLodProbeSample}=require(path.join(tmp,'NativeLodProbeMath.js'));
 const steps=planLodProbe(4,2,.1,100);
 assert.deepEqual(steps.map(s=>s.expectedLevel),[0,1,2,1,0]);
 assert.deepEqual(steps.map(s=>s.distance),[5,10,40,10,5]);
 const s=steps[1];
 assert.equal(inspectLodProbeSample(s,.4,1,[[true,true],[false],[true]]).matched,true);
 assert.equal(inspectLodProbeSample(s,.4,1,[[false,true],[false],[true]]).matched,false);
 assert.equal(inspectLodProbeSample(s,.4,0,[[false,false],[true],[true]]).matched,false);
 assert.equal(inspectLodProbeSample(s,.48,1,[[true,true],[false],[true]]).matched,false);
 assert.throws(()=>inspectLodProbeSample(s,NaN,1,[[true],[false],[true]]));
 assert.throws(()=>planLodProbe(4,2,.1,30),/clip/);
 assert.throws(()=>planLodProbe(0,2,.1,100));
 console.log('NATIVE LOD CAMERA PROBE MATH PASS: camera sweep, clip guard and selection/cull comparison.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
