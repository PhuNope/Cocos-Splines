'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto');
const {writeLodQaFixture}=require('../dist/SplineLodQaFixture');
const {readLodPackage}=require('../dist/SplinePbrLodGroup');
const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
const {compareInspection}=require('../docs/native-qa/compare-lod-textures.cjs');
const {createManifest,review}=require('../docs/native-qa/lod-qa-acceptance.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'texture-evidence-'));
try{
 const original=path.join(dir,'Original_LOD0.glb');writeLodQaFixture(original,dir,'texture-reference');
 const pack=readLodPackage(original,dir,{verifyTextures:true,diagnoseOrientation:true});
 const properties={albedo:'mainTexture',normal:'normalMap',orm:'pbrMap',emissive:'emissiveMap',occlusion:'occlusionMap'};
 const report={version:1,mode:'native-lod-texture-inspection',scope:'current-native-refs-and-cpu-bytes-only',status:'inspected',
  sceneUuid:'scene',root:{uuid:'root',name:'Fixture'},structuralStatus:'structurally-valid',
  baseline:{packageStatus:'verified',packageId:pack.provenance.packageId},levels:[],textures:[],issues:[],pixelsHashed:0};
 for(const f of pack.files){
  const m=f.materialProof[0],channels=[];
  for(const [channel,property] of Object.entries(properties)){
   if(channel==='occlusion'){channels.push({channel,property,status:'bound',texture:channels.find(b=>b.channel==='orm').texture});continue;}
   const t=f.textureProof.find(t=>t.name===m.channels[channel]),texture=report.textures.length;
   report.textures.push({name:t.name,uuid:'tex-'+f.lodLevel+'-'+channel,width:t.width,height:t.height,issues:[],
    image:{width:t.width,height:t.height,compressed:false,nativeImageAsset:true},
    bytes:{status:'rgba8-readable',digest:t.digest,byteLength:t.width*t.height*4},
    sampler:{minFilter:2,magFilter:2,mipFilter:0,addressU:2,addressV:2,maxAnisotropy:0},mipmaps:{level:1,count:1,baseMatchesImage:true}});
   report.pixelsHashed+=t.width*t.height;channels.push({channel,property,status:'bound',texture});
  }
  report.levels.push({lodLevel:f.lodLevel,slots:[{renderer:'renderer-'+f.lodLevel,submesh:0,material:{name:m.name,uuid:'mat-'+f.lodLevel},issues:[],channels}]});
 }
 const save=()=>fs.writeFileSync(path.join(dir,'inspection.json'),JSON.stringify(report));save();
 const m=createManifest({buildSha:'a'.repeat(40),pluginVersion:'0.9.12',creator:'3.8.8',gizmos:'3.0.3',target:'editor',device:'fixture'});
 const c=m.cases.find(c=>c.id==='pixels-sampler/LX01');
 Object.assign(c,{status:'PASS',observations:'Synthetic comparison test',evidence:['inspection.json','Original_LOD0.glb','Original_LOD1.glb','Original_LOD2.glb'],textureEvidence:[{inspection:'inspection.json',lod0:'Original_LOD0.glb'}]});
 let result=review(m,dir);assert.equal(result.evidenceBlockers.length,0);
 const summary=result.cases.find(r=>r.id===c.id).textureComparisons[0];
 assert.equal(summary.status,'matched-reported-fields');assert.equal(summary.checks,12);
 assert.equal(summary.glbs[0].sha256,pack.files[0].digest);
 // Independently flip actual PNG rows, not merely copy a stored candidate.
 const glb=fs.readFileSync(original),end=20+glb.readUInt32LE(12),model=JSON.parse(glb.subarray(20,end).toString()),bin=glb.subarray(end+8);
 const v=model.bufferViews[model.images.find(i=>i.name==='albedo').bufferView],decoded=decodeSourcePng(bin.subarray(v.byteOffset,v.byteOffset+v.byteLength));
 const {width:w,height:h,pixels}=decoded,flipped=Buffer.alloc(pixels.length);
 for(let y=0;y<h;y++)Buffer.from(pixels.subarray(y*w*4,(y+1)*w*4)).copy(flipped,(h-1-y)*w*4);
 const digest=crypto.createHash('sha256').update('CocosSplines/LOD-rgba8/v1\0'+w+'x'+h+'\0').update(flipped).digest('hex');
 assert.notEqual(digest,report.textures[0].bytes.digest);
 report.textures[0].bytes.digest=digest;save();
 const direct=compareInspection(report,pack);assert(direct.issues.some(i=>i.kind==='pixel-orientation-difference'&&i.candidates.includes('flipV')));
 result=review(m,dir);assert.equal(result.evidenceBlockers.length,1);assert.equal(result.totals.PASS,1);
 assert.equal(result.cases.find(r=>r.id===c.id).textureComparisons[0].issueCounts['pixel-orientation-difference'],1);
 const removed=c.evidence.pop();assert.throws(()=>review(m,dir),/all three listed GLBs/);c.evidence.push(removed);
 writeLodQaFixture(path.join(dir,'Alternate_LOD0.glb'),dir,'texture-alternate');
 fs.copyFileSync(path.join(dir,'Alternate_LOD1.glb'),path.join(dir,'Original_LOD1.glb'));
 assert.throws(()=>review(m,dir),/provenance|package/i);
 console.log('LOD TEXTURE EVIDENCE PASS: captured GLB bytes, exact orientation diagnostic and manifest blockers.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
