'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {loadSourceTextureSlots,validateSourceDescriptors}=require('../dist/SplineGeometryTextureAssetSource');
const {encodeBakedTexturePng}=require('../dist/SplineGeometryTexturePng');
const {bakeGeometryTexture}=require('../dist/SplineGeometryTextureBake');
const {pngCrc32}=require('../dist/SplinePngCrc');
const raster={width:64,height:64,pixels:new Uint8Array(64*64*4)};
for(let i=0;i<4096;i++)raster.pixels.set(i<2048?[255,0,0,255]:[0,0,255,255],i*4);
const png=encodeBakedTexturePng(raster);
const descriptor={slot:0,imageUuid:'source-image-001',width:64,height:64,wrapU:'repeat',wrapV:'clamp',filter:'nearest',colorSpace:'srgb',uvTransform:[1,1,0,0]};
function colorChunk(name,data){
 const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(name,4);b.set(data,8);
 b.writeUInt32BE(pngCrc32(b.subarray(4,8),data),8+data.length);
 return Buffer.concat([png.subarray(0,33),b,png.subarray(33)]);
}
async function run(){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-source-assets-'));
 try{
  const root=path.join(temp,'assets');fs.mkdirSync(root);
  const file=path.join(root,'source.png');fs.writeFileSync(file,png);
  let url='db://assets/source.png',target=file,calls=[],checks=0,invalid=false;
  const adapter={assetsRoot:root,request:async(channel,method,id)=>{
   assert.equal(channel,'asset-db');assert.equal(id,descriptor.imageUuid);
   calls.push(method);return method==='query-url'?url:target;
  },assertCurrent:()=>{checks++;if(invalid)throw Error('selection changed');}};
  const settings=[descriptor,{...descriptor,slot:2,wrapU:'clamp',uvTransform:[-1,1,1,0]}];
  const slots=await loadSourceTextureSlots(settings,adapter);
  assert.deepEqual(calls,['query-url','query-path']);
  assert(checks>=4);assert.deepEqual(slots[0].pixels,raster.pixels);
  assert.equal(slots[0].pixels,slots[1].pixels,'Repeated ImageAsset reads once');
  assert.deepEqual(slots[1].uvTransform,[-1,1,1,0]);
  assert.notEqual(slots[0].uvTransform,descriptor.uvTransform);
  const geometry={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),
   uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2],triangleMaterialSlots:[0,2]};
  const result=bakeGeometryTexture(geometry,{mode:'sourceTexture',resolution:64,sourceTextureSlots:slots});
  assert.equal(result.report.coveredPixels,4096);
  assert.deepEqual([...result.pixels.slice(0,4)],[255,0,0,255]);
  assert.deepEqual([...result.pixels.slice(-4)],[0,0,255,255]);
  assert.deepEqual(fs.readFileSync(file),png);
  const nativeSlots=await loadSourceTextureSlots([{...descriptor,uvTransform:[1,-1,0,1],linearTint:[.5,1,1],filterEncoded:true}],adapter);
  const {buildBakedTexture}=require('../dist/SplineGeometryTexturePng');
  const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
  const nativeGeometry={...geometry,triangleMaterialSlots:[0,0]};
  const native=buildBakedTexture({outputs:[{outputId:'out',geometry:nativeGeometry,sourceTextureSlots:nativeSlots}]},{outputId:'out',mode:'texturedAlbedo',resolution:64,gutterPixels:0});
  assert.equal(native.report.mode,'texturedAlbedo');
  const decodedNative=decodeSourcePng(native.content);
  assert.deepEqual([...decodedNative.pixels.slice(0,4)],[188,0,0,255]);
  assert.deepEqual([...decodedNative.pixels.slice(-4)],[0,0,255,255]);
  const mixedOptions={outputId:'out',mode:'texturedAlbedo',resolution:64,gutterPixels:0};
  const mixedOutput={outputId:'out',geometry,sourceTextureSlots:nativeSlots,albedoSlots:[{slot:2,rgba:[10,240,70,255]}]};
  const mixed=buildBakedTexture({outputs:[mixedOutput]},mixedOptions);
  const mixedPixels=decodeSourcePng(mixed.content).pixels;
  assert.equal(mixed.report.constantSlots,1);assert.equal(mixed.report.texturedSlots,1);
  assert.deepEqual([...mixedPixels.slice(0,4)],[188,0,0,255]);
  assert.deepEqual([...mixedPixels.slice(-4)],[10,240,70,255]);
  const allConstant=buildBakedTexture({outputs:[{...mixedOutput,sourceTextureSlots:[],albedoSlots:[{slot:0,rgba:[20,30,40,255]},...mixedOutput.albedoSlots]}]},mixedOptions);
  assert.equal(allConstant.report.sourcePixels,0);assert.equal(allConstant.report.constantSlots,2);
  assert.deepEqual([...decodeSourcePng(allConstant.content).pixels.slice(0,4)],[20,30,40,255]);
  for(const invalid of [
   {...mixedOutput,albedoSlots:[]},
   {...mixedOutput,albedoSlots:[{slot:0,rgba:[10,240,70,255]}]},
   {...mixedOutput,albedoSlots:[{slot:2,rgba:[10,240,70,0]}]},
   {...mixedOutput,sourceTextureSlots:[{...nativeSlots[0],colorSpace:'linear'}]},
   {...mixedOutput,sourceTextureSlots:[...nativeSlots,...nativeSlots]},
  ])assert.throws(()=>buildBakedTexture({outputs:[invalid]},mixedOptions),/Albedo|albedo/);
  const ormOptions={outputId:'out',mode:'constantOrm',resolution:64,gutterPixels:0};
  const ormOutput={outputId:'out',geometry,ormSlots:[{slot:0,occlusion:1,roughness:.5,metallic:.25},{slot:2,occlusion:1,roughness:.1,metallic:1}]};
  const orm=buildBakedTexture({outputs:[ormOutput]},ormOptions);
  const ormPixels=decodeSourcePng(orm.content).pixels;
  assert.deepEqual([...ormPixels.slice(0,4)],[255,128,64,255]);
  assert.deepEqual([...ormPixels.slice(-4)],[255,26,255,255]);
  assert.equal(orm.report.colorSpace,'linear');assert.equal(orm.report.channels,'ORM');assert.equal(orm.report.constantSlots,2);
  for(const ormSlots of [[],[{...ormOutput.ormSlots[0],roughness:NaN},ormOutput.ormSlots[1]],
   [{...ormOutput.ormSlots[0],occlusion:.5},ormOutput.ormSlots[1]],[ormOutput.ormSlots[0],ormOutput.ormSlots[0]],
   [ormOutput.ormSlots[0]],[ormOutput.ormSlots[0],{...ormOutput.ormSlots[1],slot:1}]]){
   assert.throws(()=>buildBakedTexture({outputs:[{...ormOutput,ormSlots}]},ormOptions),/ORM|Albedo|albedo/);
  }
  const {loadOrmTextureSlots}=require('../dist/SplineGeometryTextureAssetSource');
  const dataMap={...descriptor,colorSpace:'linear',uvTransform:[1,-1,0,1]};
  const ormDescriptors=[{slot:0,occlusionStrength:.5,roughness:.5,metallic:.25,pbrMap:dataMap,occlusionMap:dataMap},
   {slot:2,occlusionStrength:0,roughness:1,metallic:0}];
  calls=[];
  const ormResolved=await loadOrmTextureSlots(ormDescriptors,adapter);
  assert.deepEqual(calls,['query-url','query-path']);
  assert.equal(ormResolved[0].pbrMap.pixels,ormResolved[0].occlusionMap.pixels);
  const sampledOrm=buildBakedTexture({outputs:[{outputId:'out',geometry,ormSlots:ormResolved}]},{...ormOptions,mode:'sampledOrm'});
  const sampledPixels=decodeSourcePng(sampledOrm.content).pixels;
  assert.deepEqual([...sampledPixels.slice(0,4)],[255,0,0,255]);
  assert.deepEqual([...sampledPixels.slice(-4)],[255,255,0,255]);
  assert.equal(sampledOrm.report.sourcePixels,8192);
  calls=[];
  await assert.rejects(loadOrmTextureSlots([{...ormDescriptors[0],pbrMap:{...dataMap,width:2048,height:2048}}],adapter),/aggregate/);
  assert.equal(calls.length,0);
  await assert.rejects(loadOrmTextureSlots([{...ormDescriptors[0],occlusionMap:{...dataMap,width:63}}],adapter),/dimensions/);
  assert.equal(calls.length,0);
  assert.deepEqual(await loadOrmTextureSlots([ormDescriptors[1]],adapter),[ormDescriptors[1]]);
  assert.equal(calls.length,0);
  const emissive=buildBakedTexture({outputs:[mixedOutput]},{...mixedOptions,mode:'emissive'});
  assert.deepEqual(decodeSourcePng(emissive.content).pixels,mixedPixels);
  assert.equal(emissive.report.channels,'emissive');assert.equal(emissive.report.colorSpace,'srgb');
  const black=buildBakedTexture({outputs:[{...mixedOutput,sourceTextureSlots:[],albedoSlots:[{slot:0,rgba:[0,0,0,255]},{slot:2,rgba:[0,0,0,255]}]}]},{...mixedOptions,mode:'emissive'});
  assert.equal(black.report.coveredPixels,4096);assert.equal(black.report.sourcePixels,0);
  assert.deepEqual([...decodeSourcePng(black.content).pixels.slice(0,4)],[0,0,0,255]);
  assert.throws(()=>buildBakedTexture({outputs:[{...mixedOutput,albedoSlots:[]}]},{...mixedOptions,mode:'emissive'}),/Mixed Albedo/);
  assert.throws(()=>validateSourceDescriptors([descriptor,descriptor]),/descriptor/);
  assert.throws(()=>validateSourceDescriptors([descriptor,{...descriptor,slot:1,width:32}]),/dimensions/);
  assert.throws(()=>validateSourceDescriptors([{...descriptor,width:4096,height:4096}]),/pixel budget/);
  assert.throws(()=>validateSourceDescriptors([{...descriptor,imageUuid:'../source.png'}]),/descriptor/);
  assert.throws(()=>validateSourceDescriptors([{...descriptor,uvTransform:Array(4)}]),/UV transform/);
  calls=[];await assert.rejects(loadSourceTextureSlots([{...descriptor,filter:'mipmap'}],adapter),/descriptor/);assert.equal(calls.length,0);
  invalid=true;await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/selection changed/);invalid=false;
  url='db://internal/source.png';await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/project PNG/);
  url='db://assets/other.png';await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/URL\/path mismatch/);
  target=path.join(temp,'outside.png');fs.writeFileSync(target,png);url='db://assets/source.png';
  await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/outside/);target=file;
  if(process.platform!=='win32'){
   const link=path.join(root,'linked.png');fs.symlinkSync(target,link);target=link;url='db://assets/linked.png';
   await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/non-linked/);
   target=file;url='db://assets/source.png';
  }
  await assert.rejects(loadSourceTextureSlots([{...descriptor,width:65}],adapter),/dimensions/);
  fs.writeFileSync(file,colorChunk('sRGB',Buffer.from([0])));
  await assert.rejects(loadSourceTextureSlots([{...descriptor,colorSpace:'linear'}],adapter),/color metadata/);
  assert.equal((await loadSourceTextureSlots([descriptor],adapter)).length,1);
  const gamma=Buffer.alloc(4);gamma.writeUInt32BE(100000);
  fs.writeFileSync(file,colorChunk('gAMA',gamma));
  await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/color metadata/);
  assert.equal((await loadSourceTextureSlots([{...descriptor,colorSpace:'linear'}],adapter)).length,1);
  const alpha={...raster,pixels:raster.pixels.slice()};alpha.pixels[3]=0;
  fs.writeFileSync(file,encodeBakedTexturePng(alpha));
  await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/opaque/);
  fs.writeFileSync(file,Buffer.alloc(18*1024*1024));
  await assert.rejects(loadSourceTextureSlots([descriptor],adapter),/byte budget/);
  console.log('SOURCE IMAGE ASSET V2 PASS: UUID, bounded project PNG, reuse, metadata, selection and sampler.');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
