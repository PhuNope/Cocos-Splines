'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildLodQaFixture,writeLodQaFixture}=require('../dist/SplineLodQaFixture');
const {readLodPackage}=require('../dist/SplinePbrLodGroup');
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
 const bytes=fs.readFileSync(ref);assert.throws(()=>writeLodQaFixture(ref,dir,'alternate'));
 assert(fs.readFileSync(ref).equals(bytes));
 fs.copyFileSync(path.join(dir,'Alternate_LOD1.glb'),path.join(dir,'Reference_LOD1.glb'));
 assert.throws(()=>readLodPackage(ref,dir),/provenance|package/i);
 console.log('LOD QA fixture PASS: deterministic sealed packages, strict proof readers and no overwrite.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
