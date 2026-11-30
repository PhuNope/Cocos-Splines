'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-tangents-'));
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit','false','--outDir',temp],{stdio:'pipe'});
 const {generateGraphTangents,validateGraphTangents,captureGraphNormalFrames}=require(temp+'/Core/SplineGeometryTangents.js');
 const {partitionGraphGeometry}=require(temp+'/Core/SplineGraphChunkMath.js');
 const {unwrapProfileUvTriangles}=require(temp+'/Core/SplineUvAtlas.js');
 const g={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),
  uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2],bands:0,ringCount:0};
 const near=(a,b)=>{assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert(Math.abs(a[i]-b[i])<1e-9,JSON.stringify([a,b]));};
 const repeated=(v,n=4)=>Array(n).fill(v).flat();
 near(generateGraphTangents(g),repeated([1,0,0,1]));
 near(generateGraphTangents({...g,uvs:[0,1,0,0,1,1,1,0]}),repeated([0,1,0,1]));
 near(generateGraphTangents({...g,uvs:[1,0,0,0,1,1,0,1]}),repeated([-1,0,0,-1]));
 near(generateGraphTangents({...g,indices:[2,1,0,2,3,1]}),generateGraphTangents(g));
 const skew={...g,uvs:[0,0,1,0,0,1,2,2]};
 const original=generateGraphTangents(skew),copy=JSON.parse(JSON.stringify(skew));
 unwrapProfileUvTriangles(copy);
 const source=generateGraphTangents(copy,'source'),dest=generateGraphTangents(copy);
 near(source,skew.indices.flatMap(i=>original.slice(i*4,i*4+4)));
 assert.notDeepEqual(source,dest,'Per-face destination tangents must not replace shared source tangents.');
 assert.deepEqual(copy.sourceVertexIds,[0,1,2,1,3,2]);
 const frames=captureGraphNormalFrames(copy);
 assert.deepEqual(frames.sourceTangents,source.map(Math.fround));
 assert.deepEqual(frames.tangents,dest.map(Math.fround));
 const identityFrames=captureGraphNormalFrames(g);
 assert.deepEqual(identityFrames.sourceTangents,identityFrames.tangents);
 assert.notEqual(identityFrames.sourceTangents,identityFrames.tangents);
 const repeatedUnwrap=JSON.parse(JSON.stringify(copy));
 unwrapProfileUvTriangles(repeatedUnwrap);near(generateGraphTangents(repeatedUnwrap,'source'),source);
 const before=JSON.stringify(copy);generateGraphTangents(copy,'source');assert.equal(JSON.stringify(copy),before);
 assert.throws(()=>generateGraphTangents({...copy,sourceVertexIds:[0,0,2,1,3,2]},'source'),/mismatched/);
 assert.throws(()=>generateGraphTangents({...copy,sourceVertexIds:Array(6)},'source'),/adjacency/);
 assert.throws(()=>generateGraphTangents({...g,uvs:[0,0,1,0,0,1,0,0]}),/Mixed tangent handedness/);
 assert.throws(()=>generateGraphTangents({...g,positions:Array(12).fill(0)}),/position triangle/);
 assert.throws(()=>generateGraphTangents({...g,uvs:Array(8).fill(0)}),/UV triangle/);
 assert.throws(()=>generateGraphTangents({...g,normals:Array(12).fill(0)}),/vertex normal/);
 assert.throws(()=>generateGraphTangents({...g,indices:[0,1,2]}),/Unreferenced/);
 // A skewed indexed strip straddles a spatial partition; shared border
 // tangent is the full-output average, not the per-leaf average.
 const strip={positions:[],normals:[],uvs:[],indices:[],bands:0,ringCount:0};
 for(let i=0;i<=300;i++){
  strip.positions.push(i,0,0,i,1,0);strip.normals.push(0,0,1,0,0,1);
  // V oscillation changes the U derivative on adjacent spans.
  strip.uvs.push(i,(i%2)*.2,i+(i%2)*.35,1+(i%2)*.2);
  if(i){const a=2*(i-1),b=2*i;strip.indices.push(a,b,a+1,b,b+1,a+1);}
 }
 const complete=generateGraphTangents(strip);
 const prepared={...strip,tangents:complete},serialized=JSON.stringify(prepared);
 const leaves=partitionGraphGeometry(prepared,256);
 assert.equal(leaves.length,3);
 let shared=0,different=0;const seen=new Map();
 for(const leaf of leaves){
  assert.equal(validateGraphTangents(leaf),leaf.tangents);
  const recomputed=generateGraphTangents(leaf);
  for(let i=0;i<leaf.positions.length/3;i++){
   const original=leaf.positions[i*3]*2+leaf.positions[i*3+1];
   near(leaf.tangents.slice(i*4,i*4+4),complete.slice(original*4,original*4+4));
   const key=original,tuple=leaf.tangents.slice(i*4,i*4+4);
   if(seen.has(key)){shared++;near(seen.get(key),tuple);}else seen.set(key,tuple);
   if(tuple.some((v,k)=>Math.abs(v-recomputed[i*4+k])>1e-6))different++;
  }
 }
 assert(shared>0);assert(different>0);
 assert.equal(JSON.stringify(prepared),serialized);
 assert.throws(()=>partitionGraphGeometry({...prepared,tangents:complete.slice(4)},256),/tangent stream/);
 assert.throws(()=>validateGraphTangents({...prepared,tangents:complete.map((v,i)=>i===3?0:v)}),/signed XYZW/);
 assert(partitionGraphGeometry(strip,256).every(g=>g.tangents===undefined));
 console.log('VERTEX TANGENTS V2 PASS: indexed averaging, mirrored seam, source adjacency and degenerate guards.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
