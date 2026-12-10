'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roll-lod-probe-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,path.resolve(__dirname,'../examples/installable/GeometryGraph/RollLOD/NativeRollLodProbeMath.ts')]);
 const {ROLL_LOD_STEPS,probeCounts,sameProbeMesh,retainedUvPositions,closedProbeSeam,matchesRollLodStep}=require(path.join(dir,'NativeRollLodProbeMath.js'));
 const mesh={positions:[0,0,0,1,0,0,0,0,1,1,0,1],normals:Array(4).fill([0,1,0]).flat(),uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2]};
 const counts=probeCounts(mesh);assert.deepEqual(counts,{vertices:4,indices:6,triangles:2});
 assert(sameProbeMesh(mesh,JSON.parse(JSON.stringify(mesh))));assert(retainedUvPositions(mesh,mesh));
 assert(!retainedUvPositions(mesh,{...mesh,uvs:[.1,...mesh.uvs.slice(1)]}));
 assert(!sameProbeMesh(mesh,{...mesh,indices:[0,2,1,1,3,2]}));
 assert.throws(()=>probeCounts({...mesh,indices:[0,1,9]}),/Invalid/);
 assert.throws(()=>probeCounts({...mesh,positions:[NaN,...mesh.positions.slice(1)]}),/Invalid/);
 const closed={...mesh,positions:[...mesh.positions,...mesh.positions.slice(0,6),...mesh.positions.slice(0,6)],
   normals:Array(8).fill([0,1,0]).flat()};
 assert.equal(closedProbeSeam(closed,4,1),0);
 const drift={...closed,positions:closed.positions.slice()};drift.positions[18]+=.1;
 assert.equal(closedProbeSeam(drift,4,1),.1);
 assert.throws(()=>closedProbeSeam(closed,5,1),/layout/);
 assert.deepEqual(ROLL_LOD_STEPS.map(s=>s.to),[0,1,1,0,1,1,2,2,1,0,2,0]);
 for(const [i,s] of ROLL_LOD_STEPS.entries()){
  if(i)assert.equal(s.from,ROLL_LOD_STEPS[i-1].to);
  const row={from:s.from,to:s.to,counts,meshReused:s.from===s.to,colliderReused:true,
   fullBakeUnchanged:true,retainedUv:true,fullRestored:s.to===0,seamError:0,frameBuilds:0};
  assert(matchesRollLodStep(i,row,counts));
  for(const patch of [{to:99},{meshReused:!row.meshReused},{colliderReused:false},{fullBakeUnchanged:false},
   {retainedUv:false},{seamError:NaN},{seamError:.001},{frameBuilds:1},{counts:{...counts,triangles:3}}])
   assert(!matchesRollLodStep(i,{...row,...patch},counts));
  if(s.to===0)assert(!matchesRollLodStep(i,{...row,fullRestored:false},counts));
 }
 console.log('NATIVE ROLL LOD PROBE MATH PASS: schedule, CPU streams, retained UV tuples, seam and observation guards; no native run.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
