'use strict';
const assert=require('node:assert/strict');
const {triangleUvDerivatives,orthonormalFrame,reprojectNormal,interpolatedVertexFrame}=require('../dist/SplineGeometryNormalFrame');
const {bakeGeometryTexture,dilateTextureGutter}=require('../dist/SplineGeometryTextureBake');
const {encodeBakedTexturePng}=require('../dist/SplineGeometryTexturePng');
const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
const g={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),
 uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2]};
const ids=[0,1,2],n=[0,0,1],rot=[0,1,0,0,1,1,1,0],mirror=[1,0,0,0,1,1,0,1];
const frame=uv=>orthonormalFrame(triangleUvDerivatives(g.positions,uv,ids),n);
const near=(a,b)=>{assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert(Math.abs(a[i]-b[i])<1e-9,JSON.stringify([a,b]));};
const standard=frame(g.uvs),rotated=frame(rot),mirrored=frame(mirror);
near(standard.tangent,[1,0,0]);near(standard.bitangent,[0,1,0]);assert.equal(standard.handedness,1);
near(rotated.tangent,[0,1,0]);near(rotated.bitangent,[-1,0,0]);assert.equal(rotated.handedness,1);
near(mirrored.tangent,[-1,0,0]);near(mirrored.bitangent,[0,1,0]);assert.equal(mirrored.handedness,-1);
near(reprojectNormal(standard,rotated,[1,0,0]),[0,-1,0]);
near(reprojectNormal(rotated,standard,[1,0,0]),[0,1,0]);
near(reprojectNormal(standard,mirrored,[1,0,0]),[-1,0,0]);
near(reprojectNormal(standard,rotated,[0,0,1]),[0,0,1]);
const tilt=orthonormalFrame(triangleUvDerivatives(g.positions,g.uvs,ids),[0,1,1]);
near(tilt.normal,[0,Math.SQRT1_2,Math.SQRT1_2]);near(tilt.bitangent,[0,Math.SQRT1_2,-Math.SQRT1_2]);
near(reprojectNormal(tilt,tilt,[0,1,1]),[0,Math.SQRT1_2,Math.SQRT1_2]);
const map=rgba=>({slot:0,width:1,height:1,pixels:new Uint8Array(rgba),wrapU:'clamp',wrapV:'clamp',filter:'bilinear',colorSpace:'linear'});
const opts={mode:'triangleNormal',resolution:64,normalSlots:[{slot:0,normalMap:map([255,128,128,255])}]};
const bake=geometry=>bakeGeometryTexture(geometry,opts);
const identity=bake(g),rotation=bake({...g,sourceUvs:rot}),reflection=bake({...g,sourceUvs:mirror});
const first=r=>[...r.pixels.slice(0,4)];
assert.deepEqual(first(identity),[255,128,128,255]);
assert.deepEqual(first(rotation),[127,255,128,255]);
assert.deepEqual(first(reflection),[0,128,128,255]);
assert.equal(rotation.report.basis,'triangle-local');assert.equal(rotation.report.sourcePixels,1);
assert.equal(rotation.report.coveredPixels,4096);
const flat=bakeGeometryTexture({...g,sourceUvs:rot},{...opts,normalSlots:[{slot:0,normalMap:map([128,128,255,255])}]});
assert.deepEqual(first(flat),[128,128,255,255]);
const mixed=bakeGeometryTexture({...g,triangleMaterialSlots:[0,2]},{...opts,normalSlots:[...opts.normalSlots,{slot:2}]});
assert.equal(mixed.report.constantSlots,1);assert.equal(mixed.report.texturedSlots,1);
assert.deepEqual([...mixed.pixels.slice(63*4,64*4)],[128,128,255,255]);
assert.deepEqual([...mixed.pixels.slice(63*64*4,(63*64+1)*4)],[255,128,128,255]);
assert.deepEqual(bake({...g,indices:[2,1,0,2,3,1]}),identity);
assert.deepEqual(decodeSourcePng(encodeBakedTexturePng(dilateTextureGutter(rotation,4))).pixels,rotation.pixels);
assert.throws(()=>bake({...g,positions:Array(12).fill(0)}),/position triangle/);
assert.throws(()=>bake({...g,sourceUvs:Array(8).fill(0)}),/UV derivatives/);
assert.throws(()=>bake({...g,normals:Array(12).fill(0)}),/vertex normal/);
assert.throws(()=>bake({...g,normals:Array(4).fill([1,0,0]).flat()}),/projected tangent/);
assert.throws(()=>bake({...g,sourceUvs:Array(8)}),/Source UV stream/);
assert.throws(()=>bakeGeometryTexture(g,{...opts,normalSlots:[]}),/exact material/);
assert.throws(()=>bakeGeometryTexture(g,{...opts,normalSlots:[{slot:0,normalMap:{...map([128,128,255,255]),colorSpace:'srgb'}}]}),/linear/);
assert.throws(()=>bakeGeometryTexture(g,{...opts,normalSlots:[{slot:0,normalMap:map([128,128,255,0])}]}),/opaque/);
// Shared vertex frames, not reconstructed from raster UVs.
const repeat=(v)=>Array(4).fill(v).flat();
const dst=repeat([1,0,0,1]),src=repeat([0,1,0,1]);
const vopts={...opts,mode:'vertexNormal',sourceTangents:src,destinationTangents:dst};
const vb=bakeGeometryTexture({...g,sourceUvs:rot},vopts);
assert.deepEqual(first(vb),[127,255,128,255]);assert.equal(vb.report.basis,'indexed-vertex');
assert.deepEqual(first(bakeGeometryTexture({...g,sourceUvs:mirror},{...vopts,sourceTangents:repeat([-1,0,0,-1])})),[0,128,128,255]);
const varying=[1,0,0,1,0,1,0,1,1,0,0,1,0,1,0,1];
const f=interpolatedVertexFrame(Array(3).fill([0,0,1]),[[1,0,0,1],[0,1,0,1],[1,0,0,1]],[.25,.5,.25]);
near(f.tangent,[Math.SQRT1_2,Math.SQRT1_2,0]);near(f.bitangent,[-Math.SQRT1_2,Math.SQRT1_2,0]);
const smoothed=bakeGeometryTexture(g,{...vopts,sourceTangents:varying});
assert.notDeepEqual(smoothed.pixels,identity.pixels);
assert(smoothed.pixels[4*(32*64+32)+1]>200);
const same=bakeGeometryTexture(g,{...vopts,sourceTangents:varying,destinationTangents:varying});
assert.deepEqual(same.pixels,identity.pixels);
const neutral=bakeGeometryTexture(g,{...vopts,normalSlots:[{slot:0}]});
assert.deepEqual(first(neutral),[128,128,255,255]);
// Native raster V reflection must not negate supplied tangent W or change basis.
const reflected=bakeGeometryTexture({...g,uvs:g.uvs.map((v,i)=>i%2?1-v:v),sourceUvs:g.uvs},vopts);
assert.deepEqual(first(reflected),first(vb));
for(const bad of [undefined,[],Array(16),repeat([0,0,1,1]),repeat([2,0,0,1]),repeat([1,0,0,0])])
 assert.throws(()=>bakeGeometryTexture(g,{...vopts,sourceTangents:bad}),/tangent/i);
assert.throws(()=>bakeGeometryTexture(g,{...vopts,destinationTangents:[1,0,0,-1,...dst.slice(4)]}),/handedness/);
assert.deepEqual(decodeSourcePng(encodeBakedTexturePng(dilateTextureGutter(vb,4))).pixels,vb.pixels);
console.log('NORMAL FRAME V2 PASS: triangle derivatives, rotated/mirrored bases, smooth normals, slot maps and degenerate guards.');

// Strength follows Creator 3.8.8: scale signed XY, keep Z, normalize.
const strengthPixel=map([204,153,230,255]);
const strengthOpts=s=>({...vopts,sourceTangents:dst,normalSlots:[{slot:0,normalMap:strengthPixel,normalStrength:s}]});
const expectedStrength=s=>{
 const v=[(204/127.5-1)*s,(153/127.5-1)*s,230/127.5-1],l=Math.hypot(...v);
 return [...v.map(n=>Math.round((n/l*.5+.5)*255)),255];
};
for(const s of [0,.25,1,2,5])assert.deepEqual(first(bakeGeometryTexture(g,strengthOpts(s))),expectedStrength(s));
const atOne=bakeGeometryTexture(g,strengthOpts(1));
assert.deepEqual(atOne,bakeGeometryTexture(g,{...strengthOpts(1),normalSlots:[{slot:0,normalMap:strengthPixel}]}));
const strongRotated=bakeGeometryTexture({...g,sourceUvs:rot},{...strengthOpts(2),sourceTangents:src});
assert(strongRotated.pixels[0]<128&&strongRotated.pixels[1]>128);
for(const invalid of [-1,5.01,NaN,Infinity,null,'1'])
 assert.throws(()=>bakeGeometryTexture(g,strengthOpts(invalid)),/strength/);
assert.throws(()=>bakeGeometryTexture(g,{...vopts,normalSlots:[{slot:0,normalStrength:1}]}),/strength/);
// Do not make zero strength an unconditional flat shortcut: negative Z survives.
assert.deepEqual(first(bakeGeometryTexture(g,{...strengthOpts(0),normalSlots:[{slot:0,normalMap:map([204,153,20,255]),normalStrength:0}]})),[128,128,0,255]);
// Exercise the actual PNG export entry point: reflect raster V, not tangent W.
const {buildBakedTexture,validateTextureOptions}=require('../dist/SplineGeometryTexturePng');
const normalSettings={outputId:'out',resolution:64,mode:'vertexNormal',gutterPixels:0};
assert.deepEqual(validateTextureOptions(normalSettings),normalSettings);
const normalOutput={outputId:'out',geometry:{...g,sourceUvs:rot},normalSlots:vopts.normalSlots,
 sourceTangents:src,destinationTangents:dst};
const normalSnapshot={outputs:[normalOutput]};
const exported=buildBakedTexture(normalSnapshot,normalSettings);
const expected=bakeGeometryTexture({...normalOutput.geometry,uvs:g.uvs.map((v,i)=>i%2?1-v:v)},vopts);
assert.deepEqual(decodeSourcePng(exported.content).pixels,expected.pixels);
assert.equal(exported.report.basis,'indexed-vertex');assert.equal(exported.report.colorSpace,'linear');
assert.throws(()=>buildBakedTexture({outputs:[{...normalOutput,sourceTangents:undefined}]},normalSettings),/tangent/);
// A glTF normal atlas must follow exported V and W, not just reuse the
// Creator PNG. Compare spatially reflected texels and signed basis.
{
 const asym={...map([255,128,128,255]),width:2,height:2,filter:'nearest',
  pixels:new Uint8Array([204,153,230,255,128,179,244,255,64,128,238,255,128,38,218,255])};
 const fixture={...normalOutput,geometry:{...g,sourceUvs:g.uvs},sourceTangents:dst,destinationTangents:dst,
  normalSlots:[{slot:0,normalMap:asym,normalStrength:2}]};
 const snapshot={outputs:[fixture]},before=JSON.stringify(snapshot);
 const c=buildBakedTexture(snapshot,normalSettings);
 const e=buildBakedTexture(snapshot,{...normalSettings,mode:'gltfNormal'});
 const a=decodeSourcePng(c.content).pixels,b=decodeSourcePng(e.content).pixels;
 assert.equal(c.report.normalTarget,'creator');assert.equal(e.report.normalTarget,'gltf');
 assert.equal(c.report.coveredPixels,e.report.coveredPixels);
 assert.notDeepEqual(a,b);
 for(let y=0;y<64;y++)for(let x=0;x<64;x++){
  const i=4*(y*64+x),j=4*((63-y)*64+x);
  assert.equal(a[i],b[j]);assert(Math.abs(a[i+1]+b[j+1]-255)<=1);
  assert.equal(a[i+2],b[j+2]);assert.equal(a[i+3],b[j+3]);
 }
 assert.equal(JSON.stringify(snapshot),before);
 const flat=buildBakedTexture({outputs:[{...fixture,normalSlots:[{slot:0}]}]},{...normalSettings,mode:'gltfNormal'});
 assert.deepEqual([...decodeSourcePng(flat.content).pixels.slice(0,4)],[128,128,255,255]);
 assert.throws(()=>buildBakedTexture({outputs:[{...fixture,destinationTangents:undefined}]},{...normalSettings,mode:'gltfNormal'}),/tangent/);
}
const {loadNormalTextureSlots}=require('../dist/SplineGeometryTextureAssetSource');
(async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'normal-assets-'));
 try{
  const image=path.join(root,'normal.png');
  fs.writeFileSync(image,encodeBakedTexturePng({width:64,height:64,pixels:new Uint8Array(Array(4096).fill([255,128,128,255]).flat())}));
  let calls=0;
  const adapter={assetsRoot:root,request:async(service,command,uuid)=>{
   assert.equal(service,'asset-db');assert.equal(uuid,'normal123');calls++;
   return command==='query-url'?'db://assets/normal.png':image;
  }};
  const desc={slot:0,imageUuid:'normal123',width:64,height:64,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace:'linear'};
  assert.deepEqual(await loadNormalTextureSlots([{slot:1}],adapter),[{slot:1}]);assert.equal(calls,0);
  await assert.rejects(loadNormalTextureSlots([{slot:0,normalMap:desc},{slot:0}],adapter),/descriptor/);
  await assert.rejects(loadNormalTextureSlots([{slot:0,normalMap:{...desc,colorSpace:'srgb'}}],adapter),/linear/);
  for(const invalid of [-1,5.01,NaN,Infinity,null,'1'])
   await assert.rejects(loadNormalTextureSlots([{slot:0,normalMap:desc,normalStrength:invalid}],adapter),/strength/);
  await assert.rejects(loadNormalTextureSlots([{slot:0,normalStrength:0}],adapter),/strength/);
  assert.equal(calls,0);
  const loaded=await loadNormalTextureSlots([{slot:0,normalMap:desc,normalStrength:0},{slot:2},{slot:3,normalMap:{...desc,slot:3},normalStrength:5}],adapter);
  assert.equal(calls,2);assert.deepEqual(loaded[1],{slot:2});
  assert.deepEqual([...loaded[0].normalMap.pixels.slice(0,4)],[255,128,128,255]);
  assert.equal(loaded[2].normalMap.slot,3);assert.equal(loaded[0].normalStrength,0);assert.equal(loaded[2].normalStrength,5);
  const {loadPbrTextureSlots}=require('../dist/SplineGeometryTextureAssetSource');
  const emptyColors={sourceDescriptors:[],albedoSlots:[{slot:0,rgba:[255,255,255,255]}]};
  const pbr={albedo:emptyColors,emissive:emptyColors,normalSlots:[{slot:0,normalStrength:2,normalMap:desc}],
   ormSlots:[{slot:0,occlusionStrength:1,roughness:.5,metallic:.5,pbrMap:desc,occlusionMap:desc}]};
  calls=0;
  const pbrLoaded=await loadPbrTextureSlots(pbr,adapter);
  assert.equal(calls,2,'Normal/PBR/AO roles share the decoded source image');
  assert.equal(pbrLoaded.normalSlots[0].normalMap.pixels,pbrLoaded.ormSlots[0].pbrMap.pixels);
  assert.equal(pbrLoaded.ormSlots[0].pbrMap.pixels,pbrLoaded.ormSlots[0].occlusionMap.pixels);
  calls=0;
  await assert.rejects(loadPbrTextureSlots({...pbr,albedo:{...emptyColors,sourceDescriptors:[{...desc,colorSpace:'srgb'}]}},adapter),/inconsistent/);
  const large={...desc,width:2048,height:2048};
  await assert.rejects(loadPbrTextureSlots({...pbr,normalSlots:[{slot:0,normalMap:large}],
   ormSlots:[{...pbr.ormSlots[0],pbrMap:large,occlusionMap:undefined}]},adapter),/aggregate/);
  assert.equal(calls,0,'Invalid combined budget/metadata fails before AssetDB reads');
  const {loadPbrOutputSlots}=require('../dist/SplineGeometryTextureAssetSource');
  const pair=await loadPbrOutputSlots([pbr,{...pbr,outputId:'other'}],adapter);
  assert.equal(calls,2);assert.equal(pair[0].normalSlots[0].normalMap.pixels,pair[1].normalSlots[0].normalMap.pixels);
  calls=0;
  const largeOnly={...pbr,normalSlots:[{slot:0,normalMap:large}],ormSlots:[{slot:0,occlusionStrength:1,roughness:.5,metallic:.5}]};
  await assert.rejects(loadPbrOutputSlots([largeOnly,largeOnly],adapter),/aggregate/);
  assert.equal(calls,0);
  await assert.rejects(loadPbrOutputSlots([pbr,{...pbr,normalSlots:[]}],adapter),/descriptor/);
  assert.equal(calls,0);
  const {fingerprintPbrSource}=require('../dist/SplineGeometryTextureAssetSource');
  const original=fingerprintPbrSource(pbr,pbrLoaded);
  assert.equal(original.version,1);assert.match(original.settingsDigest,/^[0-9a-f]{64}$/);
  assert.deepEqual(fingerprintPbrSource({...pbr,geometry:{positions:[5]}},pbrLoaded),original);
  const changedSettings={...pbr,normalSlots:[{...pbr.normalSlots[0],normalStrength:.5}]};
  const strength=fingerprintPbrSource(changedSettings,await loadPbrTextureSlots(changedSettings,adapter));
  assert.notEqual(strength.settingsDigest,original.settingsDigest);assert.equal(strength.pixelsDigest,original.pixelsDigest);
  fs.writeFileSync(image,encodeBakedTexturePng({width:64,height:64,pixels:new Uint8Array(Array(4096).fill([128,255,128,255]).flat())}));
  const changedPixels=fingerprintPbrSource(pbr,await loadPbrTextureSlots(pbr,adapter));
  assert.equal(changedPixels.settingsDigest,original.settingsDigest);assert.notEqual(changedPixels.pixelsDigest,original.pixelsDigest);
  assert.deepEqual(fingerprintPbrSource(pbr,pbrLoaded),original,'Fingerprint uses captured pixels, not a mutable disk reference.');
  console.log('PBR SOURCE CONTENT: actual PNG changes and material descriptor changes are independently detected.');
  console.log('NORMAL MAP EXPORT V2: native raster convention, exact slot validation, decoded UUID reuse and flat fallback.');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
