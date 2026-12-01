'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildLodQaFixture,writeLodQaFixture}=require('../dist/SplineLodQaFixture');
const {readLodPackage}=require('../dist/SplinePbrLodGroup');
const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
const first=buildLodQaFixture(),again=buildLodQaFixture(),other=buildLodQaFixture('alternate');
assert.equal(first.report.packageId,again.report.packageId);
assert.notEqual(first.report.packageId,other.report.packageId);
assert.deepEqual(first.report.levels.map(l=>l.triangles),[8,4,2]);
assert.deepEqual(other.report.levels.map(l=>l.triangles),[8,4,2]);
assert(first.files.every((f,i)=>f.content.equals(again.files[i].content)));
assert.throws(()=>buildLodQaFixture('invalid'),/Unknown/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lod-fixture-'));
try{
 const ref=path.join(dir,'Reference_LOD0.glb'),alt=path.join(dir,'Alternate_LOD0.glb');
 writeLodQaFixture(ref,dir,'reference');writeLodQaFixture(alt,dir,'alternate');
 const a=readLodPackage(ref,dir,{verifyTextures:true}),b=readLodPackage(alt,dir,{verifyTextures:true});
 assert.equal(a.provenance.status,'verified');assert.equal(a.provenance.source,undefined);
 assert.deepEqual(a.files.map(f=>f.triangles),[8,4,2]);
 assert(a.files.every((f,i)=>f.positionProof!==b.files[i].positionProof&&f.textureProof.length===4));
 const tex=path.join(dir,'TextureReference_LOD0.glb'),texAlt=path.join(dir,'TextureAlternate_LOD0.glb');
 writeLodQaFixture(tex,dir,'texture-reference');writeLodQaFixture(texAlt,dir,'texture-alternate');
 const tr=readLodPackage(tex,dir,{verifyTextures:true,diagnoseOrientation:true}),ta=readLodPackage(texAlt,dir,{verifyTextures:true});
 assert(tr.files.every(f=>f.textureProof.every(t=>Object.keys(t.orientationDigests).length===3)));
 assert.notEqual(tr.provenance.packageId,ta.provenance.packageId);
 const texture=buildLodQaFixture('texture-reference'),textureAgain=buildLodQaFixture('texture-reference');
 assert(texture.files.every((f,i)=>f.content.equals(textureAgain.files[i].content)));
 const colors={albedo:[[192,80,40,255],[50,160,80,255],[40,80,200,255],[220,185,75,255]],
  orm:[[64,32,224,255],[160,224,32,255],[224,96,160,255],[96,176,96,255]],
  emissive:[[180,20,10,255],[10,120,30,255],[20,40,160,255],[0,0,0,255]]};
 for(let i=0;i<3;i++){
  const x=tr.files[i],y=ta.files[i];
  assert.equal(x.positionProof,y.positionProof);
  assert.deepEqual(x.attributeProof,y.attributeProof);assert.deepEqual(x.tangentFrameProof,y.tangentFrameProof);
  assert.deepEqual(x.materialProof,y.materialProof);
  assert.equal(x.textureProof.length,4);
  assert.deepEqual(x.textureProof.filter((t,j)=>t.digest!==y.textureProof[j].digest).map(t=>t.name),['albedo']);
  const glb=texture.files[i].content,end=20+glb.readUInt32LE(12),model=JSON.parse(glb.subarray(20,end).toString()),bin=glb.subarray(end+8);
  const image=name=>{const v=model.bufferViews[model.images.find(t=>t.name===name).bufferView];return decodeSourcePng(bin.subarray(v.byteOffset,v.byteOffset+v.byteLength));};
  const pixels=name=>{const {width,height,pixels}=image(name);assert.equal(width,64);assert.equal(height,64);
   return [[16,16],[48,16],[16,48],[48,48]].map(([x,y])=>Array.from(pixels.subarray((y*width+x)*4,(y*width+x)*4+4)));};
  for(const [name,expected] of Object.entries(colors))assert.deepEqual(pixels(name),expected,name+' quadrant order in LOD'+i);
  const normal=pixels('normal');assert(normal[0][0]>180&&normal[0][1]<115&&normal[0][2]>200);
  assert(normal[1][1]<100&&normal[2][0]<90&&normal[3][1]>200,'GLB tangent-space Y reflection must preserve quadrant distinction.');
 }
 const bytes=fs.readFileSync(ref);assert.throws(()=>writeLodQaFixture(ref,dir,'alternate'));
 assert(fs.readFileSync(ref).equals(bytes));
 fs.copyFileSync(path.join(dir,'Alternate_LOD1.glb'),path.join(dir,'Reference_LOD1.glb'));
 assert.throws(()=>readLodPackage(ref,dir),/provenance|package/i);
 console.log('LOD QA fixture PASS: deterministic sealed packages, strict proof readers and no overwrite.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
