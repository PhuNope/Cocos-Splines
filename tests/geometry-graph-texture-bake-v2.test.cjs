'use strict';
const assert=require('node:assert/strict');
const {bakeGeometryTexture,RESOLUTIONS}=require('../dist/SplineGeometryTextureBake');
const g={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),
 uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2],triangleMaterialSlots:[0,1]};
const original=JSON.stringify(g),palette=[[255,0,0,255],[0,255,0,255],[0,0,255,255],[255,255,0,255]];
const result=bakeGeometryTexture(g,{resolution:64,palette});
assert.equal(result.report.coveredPixels,4096);
assert.equal(result.report.uncoveredPixels,0);
assert.equal(result.report.emptyTriangles,0);
assert.equal(result.report.materialPixels[0]+result.report.materialPixels[1],4096);
assert.deepEqual([...result.pixels.slice((64*63)*4,(64*63+1)*4)],[255,0,0,255]);
assert.deepEqual([...result.pixels.slice(63*4,64*4)],[0,255,0,255]);
assert.deepEqual(bakeGeometryTexture(g,{resolution:64,palette}),result);
assert.equal(JSON.stringify(g),original);
const reversed={...g,indices:[2,1,0,2,3,1]};
assert.deepEqual(bakeGeometryTexture(reversed,{resolution:64,palette}),result);
const normal=bakeGeometryTexture(g,{resolution:64,mode:'localNormal'});
for(let i=0;i<normal.pixels.length;i+=4)assert.deepEqual([...normal.pixels.slice(i,i+4)],[128,128,255,255]);
const small={...g,uvs:g.uvs.map(v=>.25+v*.5)};
const island=bakeGeometryTexture(small,{resolution:64});
assert.equal(island.report.coveredPixels,1024);
assert.deepEqual([...island.pixels.slice(0,4)],[0,0,0,0]);
assert.equal(island.coverage[0],0);
const interp={...g,normals:[1,0,0,0,1,0,0,0,1,0,0,1]};
const smooth=bakeGeometryTexture(interp,{resolution:64,mode:'localNormal'});
assert(smooth.pixels.some((v,i)=>i%4===0&&v>128));
assert.throws(()=>bakeGeometryTexture({...g,indices:[0,1,2,0,1,2]}),/Overlapping UV texel/);
assert.throws(()=>bakeGeometryTexture({...g,uvs:[0,0,1,0,.5,0,1,1]}),/Degenerate UV triangle/);
assert.throws(()=>bakeGeometryTexture({...g,uvs:[0,0,2,0,0,1,1,1]}),/unit atlas/);
assert.throws(()=>bakeGeometryTexture({...g,triangleMaterialSlots:[0,4]}),/material slots/);
assert.throws(()=>bakeGeometryTexture({...g,normals:Array(12).fill(0)},{mode:'localNormal'}),/normal/);
assert.throws(()=>bakeGeometryTexture(g,{resolution:63}),/resolution/);
assert.throws(()=>bakeGeometryTexture(g,{palette:[[0,0,0,255]]}),/palette/);
assert.throws(()=>bakeGeometryTexture({...g,indices:Array(20).fill([0,1,2]).flat(),triangleMaterialSlots:Array(20).fill(0)},{resolution:2048}),/work budget/);
assert.throws(()=>bakeGeometryTexture({...g,uvs:g.uvs.map(v=>v*.0001)},{resolution:64}),/no covered texels/);
assert(Object.isFrozen(RESOLUTIONS));
console.log('GEOMETRY TEXTURE BAKE V2 PASS: atlas raster, material IDs, local normals, overlap and work bounds.');

const {dilateTextureGutter,MAX_GUTTER}=require('../dist/SplineGeometryTextureBake');
const {encodeBakedTexturePng}=require('../dist/SplineGeometryTexturePng');
const {inflateSync}=require('node:zlib');
const sourceBefore=JSON.stringify(island),expanded=dilateTextureGutter(island,4);
assert.equal(expanded.report.coveredPixels,1024);
assert.equal(expanded.report.paddedPixels,4*32*4+2*4*3);
assert.equal(expanded.report.transparentPixels,4096-1024-expanded.report.paddedPixels);
assert.equal(JSON.stringify(island),sourceBefore);
assert.deepEqual(expanded.coverage,island.coverage);
for(let i=0;i<4096;i++){
 const x=i%64,y=Math.floor(i/64);
 const distance=Math.max(16-x,0,x-47)+Math.max(16-y,0,y-47);
 assert.equal(expanded.padding[i],distance>0&&distance<=4?distance:0);
 if(island.coverage[i])assert.deepEqual(expanded.pixels.slice(i*4,i*4+4),island.pixels.slice(i*4,i*4+4));
 assert.equal(expanded.pixels[i*4+3],distance<=4?255:0);
}
assert.deepEqual(dilateTextureGutter(island,4),expanded);
const zero=dilateTextureGutter(island,0);
assert.deepEqual(zero.pixels,island.pixels);assert.notEqual(zero.pixels,island.pixels);
assert.equal(zero.report.paddedPixels,0);
assert.equal(dilateTextureGutter(result,MAX_GUTTER).report.paddedPixels,0);
assert.throws(()=>dilateTextureGutter(island,33),/gutter/);
assert.throws(()=>dilateTextureGutter(island,-1),/gutter/);
assert.throws(()=>dilateTextureGutter(island,1.5),/gutter/);
assert.throws(()=>dilateTextureGutter(expanded,1),/undilated/);
const seed={width:64,height:64,pixels:new Uint8Array(64*64*4),coverage:new Uint8Array(64*64)};
const put=(x,y,color)=>{const i=y*64+x;seed.coverage[i]=1;seed.pixels.set(color,i*4);};
put(1,1,[255,0,0,255]);put(3,1,[0,255,0,255]);
const tie=dilateTextureGutter(seed,2);
assert.deepEqual([...tie.pixels.slice((64+2)*4,(64+3)*4)],[255,0,0,255]);
assert.equal(tie.padding[64+2],1);
assert.equal(tie.padding[63],0,'No row wrapping');
assert.equal(tie.padding[0],2);
assert.equal(tie.coverage[64+2],0);
assert.throws(()=>dilateTextureGutter({...seed,coverage:new Uint8Array(4096)},2));
const invalid=seed.coverage.slice();invalid[0]=2;
assert.throws(()=>dilateTextureGutter({...seed,coverage:invalid},2),/coverage value/);
// Independently verify PNG chunk CRCs, row order and exact lossless RGBA bytes.
function crc32(data){
 let crc=0xffffffff;
 for(const byte of data){crc^=byte;for(let k=0;k<8;k++)crc=(crc&1)?0xedb88320^(crc>>>1):crc>>>1;}
 return (crc^0xffffffff)>>>0;
}
function checkPng(raster){
 const bytes=encodeBakedTexturePng(raster);
 assert(Buffer.isBuffer(bytes));assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
 assert.deepEqual(encodeBakedTexturePng(raster),bytes);
 let p=8;const chunks=[];
 while(p<bytes.length){
  const len=bytes.readUInt32BE(p),type=bytes.toString('ascii',p+4,p+8),data=bytes.subarray(p+8,p+8+len);
  assert.equal(bytes.readUInt32BE(p+8+len),crc32(bytes.subarray(p+4,p+8+len)));
  chunks.push({type,data});p+=12+len;
 }
 assert.equal(p,bytes.length);assert.deepEqual(chunks.map(c=>c.type),['IHDR','IDAT','IEND']);
 assert.deepEqual([...chunks[0].data],[0,0,0,64,0,0,0,64,8,6,0,0,0]);
 const raw=inflateSync(chunks[1].data);
 assert.equal(raw.length,64*(64*4+1));
 for(let y=0;y<64;y++){
  assert.equal(raw[y*257],0);
  assert.deepEqual(raw.subarray(y*257+1,(y+1)*257),Buffer.from(raster.pixels.subarray(y*256,(y+1)*256)));
 }
 assert.equal(chunks[2].data.length,0);
}
checkPng(expanded);checkPng(normal);checkPng(tie);
assert.throws(()=>encodeBakedTexturePng({...result,pixels:new Uint8Array(4)}),/raster/);
assert.throws(()=>encodeBakedTexturePng({...result,height:128}),/raster/);
console.log('GEOMETRY TEXTURE GUTTER/PNG V2 PASS: deterministic dilation, preserved coverage, CRC, lossless pixels.');

const {buildBakedTexture,writeNewBakedTexture,validateTextureOptions}=require('../dist/SplineGeometryTexturePng');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const options={outputId:'road',mode:'materialId',resolution:64,gutterPixels:4};
const snapshot={outputs:[{outputId:'road',geometry:small},{outputId:'other',geometry:g}]};
const built=buildBakedTexture(snapshot,options);
assert.equal(built.report.coveredPixels,1024);
assert.equal(built.report.paddedPixels,536);
assert.equal(built.report.outputId,'road');
assert.throws(()=>buildBakedTexture(snapshot,{...options,outputId:'missing'}),/not rendered/);
assert.throws(()=>buildBakedTexture({outputs:[snapshot.outputs[0],snapshot.outputs[0]]},options),/snapshot/);
assert.throws(()=>validateTextureOptions({...options,gutterPixels:33}),/options/);
assert.throws(()=>validateTextureOptions({...options,extra:true}),/options/);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-texture-bake-'));
try{
 const assets=path.join(temp,'assets');fs.mkdirSync(assets);
 const target=path.join(assets,'texture.png');
 assert.equal(writeNewBakedTexture(target,assets,built.content).assetUrl,'db://assets/texture.png');
 assert.deepEqual(fs.readFileSync(target),built.content);
 assert.throws(()=>writeNewBakedTexture(target,assets,built.content),/EEXIST/);
 assert.throws(()=>writeNewBakedTexture(path.join(temp,'outside.png'),assets,built.content),/inside/);
 assert.throws(()=>writeNewBakedTexture(path.join(assets,'bad.jpg'),assets,built.content),/png/);
 assert.throws(()=>writeNewBakedTexture(path.join(assets,'invalid.png'),assets,Buffer.alloc(33)),/Invalid baked PNG/);
 fs.writeFileSync(path.join(assets,'orphan.png.meta'),'{}');
 assert.throws(()=>writeNewBakedTexture(path.join(assets,'orphan.png'),assets,built.content),/meta/);
 const failed=path.join(assets,'failed.png');
 const adapter={...fs,writeFileSync(fd,content){fs.writeFileSync(fd,content.subarray(0,8));throw Error('injected disk failure');}};
 assert.throws(()=>writeNewBakedTexture(failed,assets,built.content,{filesystem:adapter}),/injected/);
 assert.equal(fs.existsSync(failed),false);
 if(process.platform!=='win32'){
  fs.symlinkSync(temp,path.join(assets,'linked'),'dir');
  assert.throws(()=>writeNewBakedTexture(path.join(assets,'linked','bad.png'),assets,built.content),/real asset directories/);
 }
}finally{fs.rmSync(temp,{recursive:true,force:true});}
assert.deepEqual(require('../package.json').contributions.messages['bake-geometry-graph-texture'].methods,['bakeGeometryGraphTexture']);

const albedoSlots=[{slot:0,rgba:[13,45,67,255]},{slot:1,rgba:[123,90,1,255]}];
const albedo=bakeGeometryTexture(g,{resolution:64,mode:'constantAlbedo',albedoSlots});
assert.deepEqual([...albedo.pixels.slice((64*63)*4,(64*63+1)*4)],albedoSlots[0].rgba);
assert.deepEqual([...albedo.pixels.slice(63*4,64*4)],albedoSlots[1].rgba);
assert.throws(()=>bakeGeometryTexture(g,{resolution:64,mode:'constantAlbedo'}),/exact material/);
assert.throws(()=>bakeGeometryTexture(g,{resolution:64,mode:'constantAlbedo',albedoSlots:[albedoSlots[0],albedoSlots[0]]}),/slot color/);
assert.throws(()=>buildBakedTexture(snapshot,{...options,mode:'constantAlbedo'}),/exact material/);
const constantBuilt=buildBakedTexture({outputs:[{...snapshot.outputs[0],albedoSlots}]},{...options,mode:'constantAlbedo'});
assert.equal(constantBuilt.report.mode,'constantAlbedo');assert.equal(constantBuilt.report.coveredPixels,1024);

const {sourceTextureSamplers}=require('../dist/SplineGeometryTextureSampler');
const colors=new Uint8Array([255,0,0,255,0,255,0,255,0,0,255,255,255,255,255,255]);
const image={slot:0,width:2,height:2,pixels:colors,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace:'linear'};
const sample=(settings,u,v)=>{
 const {samplers}=sourceTextureSamplers([settings],new Set([0])),dst=new Uint8Array(4);
 samplers.get(0)(u,v,dst,0);return [...dst];
};
assert.deepEqual(sample(image,.25,.75),[255,0,0,255]);
assert.deepEqual(sample(image,.75,.75),[0,255,0,255]);
assert.deepEqual(sample(image,.25,.25),[0,0,255,255]);
assert.deepEqual(sample(image,.75,.25),[255,255,255,255]);
assert.deepEqual(sample(image,-5,5),[255,0,0,255]);
assert.deepEqual(sample(image,1,0),[255,255,255,255]);
assert.deepEqual(sample({...image,wrapU:'repeat',wrapV:'repeat'},-1.25,2.75),[0,255,0,255]);
// At the exact repeat seam the top-origin row index wraps h to 0.
assert.deepEqual(sample({...image,wrapU:'repeat',wrapV:'repeat'},1,1),[255,0,0,255]);
assert.deepEqual(sample({...image,wrapU:'repeat',wrapV:'repeat'},0,0),[255,0,0,255]);
assert.deepEqual(sample({...image,filter:'bilinear'},.5,.5),[128,128,128,255]);
assert.deepEqual(sample({...image,filter:'bilinear',colorSpace:'srgb'},.5,.5),[188,188,188,255]);
assert.deepEqual(sample({...image,filter:'bilinear',wrapU:'repeat'},0,.75),[128,128,0,255]);
assert.deepEqual(sample({...image,filter:'bilinear'},0,.75),[255,0,0,255]);
assert.deepEqual(sample({...image,uvTransform:[-1,1,1,0]},.25,.75),[0,255,0,255]);
const one={...image,width:1,height:1,pixels:new Uint8Array([17,34,51,255]),filter:'bilinear',wrapU:'repeat',wrapV:'repeat'};
assert.deepEqual(sample(one,-.1,2.8),[17,34,51,255]);
for(const bad of [{...image,wrapU:'mirror'},{...image,filter:'trilinear'},{...image,colorSpace:'guess'},
 {...image,width:4097},{...image,pixels:new Uint8Array(16)},{...image,uvTransform:[1,1,0,NaN]}])
 assert.throws(()=>sample(bad,.5,.5),/Source Texture/);
// Atlas and source UV streams intentionally differ (rotated source).
const textured={...g,triangleMaterialSlots:[0,0],sourceUvs:[0,1,0,0,1,1,1,0]};
const texOptions={mode:'sourceTexture',resolution:64,sourceTextureSlots:[image]};
const rotated=bakeGeometryTexture(textured,texOptions);
const pixel=(r,x,y)=>[...r.pixels.slice((y*r.width+x)*4,(y*r.width+x)*4+4)];
assert.deepEqual(pixel(rotated,0,0),[0,255,0,255]);
assert.deepEqual(pixel(rotated,63,0),[255,255,255,255]);
assert.deepEqual(pixel(rotated,0,63),[255,0,0,255]);
assert.deepEqual(pixel(rotated,63,63),[0,0,255,255]);
assert.equal(rotated.report.sourceUvStream,'sourceUvs');
assert.equal(rotated.report.sourcePixels,4);
assert.equal(rotated.report.colorSpace,'linear');
const fallback=bakeGeometryTexture({...textured,sourceUvs:undefined},texOptions);
assert.equal(fallback.report.sourceUvStream,'uv0');
assert.deepEqual(pixel(fallback,0,0),[255,0,0,255]);
assert.deepEqual(pixel(fallback,63,63),[255,255,255,255]);
assert.deepEqual(bakeGeometryTexture({...textured,indices:[2,1,0,2,3,1]},texOptions),rotated);
const multiTexture=bakeGeometryTexture(g,{...texOptions,sourceTextureSlots:[image,{...one,slot:1}]});
assert.deepEqual(pixel(multiTexture,0,63),[0,0,255,255]);
assert.deepEqual(pixel(multiTexture,63,0),[17,34,51,255]);
assert.throws(()=>bakeGeometryTexture(g,texOptions),/exact material slot/);
assert.throws(()=>bakeGeometryTexture(g,{...texOptions,sourceTextureSlots:[image,{...image,slot:1,colorSpace:'srgb'}]}),/one color space/);
assert.throws(()=>bakeGeometryTexture({...textured,sourceUvs:Array(8)},texOptions),/Source UV stream/);
assert.throws(()=>bakeGeometryTexture({...textured,sourceUvs:[1,2]},texOptions),/Source UV stream/);
assert.throws(()=>bakeGeometryTexture({...textured,sourceUvs:Array(8).fill(Infinity)},texOptions),/Source UV stream/);
const large=new Uint8Array(2048*2048*4);for(let i=3;i<large.length;i+=4)large[i]=255;
assert.throws(()=>sourceTextureSamplers([{...image,width:2048,height:2048,pixels:large},{...one,slot:1}],new Set([0,1])),/aggregate pixel budget/);
const beforeTexture=JSON.stringify(textured),beforeColors=colors.slice();
const texturedIsland=bakeGeometryTexture({...textured,uvs:small.uvs},texOptions);
const texturePadded=dilateTextureGutter(texturedIsland,4);
assert.equal(texturePadded.report.paddedPixels,536);
checkPng(texturePadded);
assert.deepEqual(bakeGeometryTexture(textured,texOptions),rotated);
assert.equal(JSON.stringify(textured),beforeTexture);assert.deepEqual(colors,beforeColors);
console.log('SOURCE TEXTURE V2 PASS: rotated source UV, wrap/filter, sRGB, material slots, budgets, PNG roundtrip.');

 // Combined PBR set: exact single-channel parity, shared coverage, and safe publication.
{
 const {buildPbrTextureSet,writeNewPbrTextureSet}=require('../dist/SplineGeometryTexturePng');
 const o={outputId:'road',geometry:small,albedo:{albedoSlots,sourceTextureSlots:[]},
  emissive:{albedoSlots:[{slot:0,rgba:[0,0,0,255]},{slot:1,rgba:[100,50,20,255]}],sourceTextureSlots:[]},
  ormSlots:[{slot:0,occlusionStrength:1,roughness:.2,metallic:.3},{slot:1,occlusionStrength:.5,roughness:.7,metallic:.8}],
  normalSlots:[{slot:0},{slot:1}],sourceTangents:Array(4).fill([1,0,0,1]).flat(),destinationTangents:Array(4).fill([1,0,0,1]).flat()};
 const settings={...options,mode:'pbrAtlas'},snap={outputs:[o]},before=JSON.stringify(snap);
 const set=buildPbrTextureSet(snap,settings);
 assert.deepEqual(set.files.map(f=>f.channel),['albedo','normal','orm','emissive']);
 for(const f of set.files){
  const mode={albedo:'texturedAlbedo',normal:'vertexNormal',orm:'sampledOrm',emissive:'emissive'}[f.channel];
  const expected=buildBakedTexture({outputs:[{...o,...(f.channel==='albedo'?o.albedo:f.channel==='emissive'?o.emissive:{})}]},{...settings,mode});
  assert.deepEqual(f.content,expected.content);
 }
 assert.equal(JSON.stringify(snap),before);
 assert.throws(()=>buildPbrTextureSet(snap,{...settings,resolution:2048}),/options/);
 assert.throws(()=>buildPbrTextureSet({outputs:[{...o,normalSlots:[]}]},settings),/exact material/);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pbr-set-'));
 try{
  const target=path.join(dir,'test_albedo.png'),normal=path.join(dir,'test_normal.png');
  fs.writeFileSync(normal,'keep');
  assert.throws(()=>writeNewPbrTextureSet(target,dir,set.files),/already exists/);
  assert.deepEqual(fs.readdirSync(dir),['test_normal.png']);assert.equal(fs.readFileSync(normal,'utf8'),'keep');
  fs.unlinkSync(normal);fs.writeFileSync(normal+'.meta','keep');
  assert.throws(()=>writeNewPbrTextureSet(target,dir,set.files),/meta/);
  assert.deepEqual(fs.readdirSync(dir),['test_normal.png.meta']);fs.unlinkSync(normal+'.meta');
  let n=0;const failure={...fs,writeFileSync(fd,content){fs.writeFileSync(fd,content);if(++n===3)throw Error('injected set write failure');}};
  assert.throws(()=>writeNewPbrTextureSet(target,dir,set.files,{filesystem:failure}),/injected/);
  assert.deepEqual(fs.readdirSync(dir),[]);
  assert.throws(()=>writeNewPbrTextureSet(target,dir,Array(4)),/ordered channels/);
  const saved=writeNewPbrTextureSet(target,dir,set.files.map(f=>({...f,target:path.join(dir,'unexpected.png')})));assert.equal(saved.length,4);
  assert.equal(fs.existsSync(path.join(dir,'unexpected.png')),false);
  for(const f of set.files)assert.deepEqual(fs.readFileSync(path.join(dir,'test_'+f.channel+'.png')),f.content);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 console.log('PBR ATLAS SET: individual PNG parity, exact coverage, exclusive publication and injected rollback.');
}

 // glTF target: all channels must follow exported UV V, while only normal
 // changes the tangent-space Y component. Use asymmetric sampled data, not
 // constant colors, to catch source/destination UV confusion.
{
 const {buildPbrTextureSet}=require('../dist/SplineGeometryTexturePng');
 const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
 const {buildBakedModel}=require('../dist/SplineGeometryMeshBake');
 const normalImage={...image,pixels:new Uint8Array([204,153,230,255,128,179,244,255,64,128,238,255,128,38,218,255])};
 const geometry={...g,triangleMaterialSlots:[0,0],sourceUvs:[1,0,0,0,1,1,0,1]};
 const tangents=Array(4).fill([1,0,0,1]).flat(),sourceTangents=Array(4).fill([-1,0,0,-1]).flat();
 const color={...image,colorSpace:'srgb',linearTint:[.7,.8,.9]};
 const emission={...color,pixels:new Uint8Array([20,50,90,255,100,70,30,255,150,30,60,255,10,200,40,255])};
 const o={outputId:'road',geometry,albedo:{albedoSlots:[],sourceTextureSlots:[color]},
  emissive:{albedoSlots:[],sourceTextureSlots:[emission]},
  ormSlots:[{slot:0,occlusionStrength:.6,roughness:.7,metallic:.8,pbrMap:image,occlusionMap:normalImage}],
  normalSlots:[{slot:0,normalStrength:2,normalMap:normalImage}],sourceTangents,destinationTangents:tangents};
 const snap={outputs:[o]},before=JSON.stringify(snap);
 const settings={...options,mode:'pbrAtlas',gutterPixels:0};
 const c=buildPbrTextureSet(snap,settings),e=buildPbrTextureSet(snap,{...settings,mode:'pbrGltfAtlas'});
 assert.equal(c.report.textureTarget,'creator');assert.equal(e.report.textureTarget,'gltf');
 assert.equal(e.report.mode,'pbrGltfAtlas');assert.equal(e.report.coveredPixels,4096);
 for(let k=0;k<4;k++){
  const cf=c.files[k],ef=e.files[k];
  assert.equal(cf.channel,ef.channel);assert.equal(ef.report.textureTarget,'gltf');
  const a=decodeSourcePng(cf.content).pixels,b=decodeSourcePng(ef.content).pixels;
  assert.notDeepEqual(a,b,'Asymmetric '+ef.channel+' must change for export target.');
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
   const i=4*(y*64+x),j=4*((63-y)*64+x);
   for(let z=0;z<4;z++){
    if(ef.channel==='normal'&&z===1)assert(Math.abs(a[i+z]+b[j+z]-255)<=1);
    else assert.equal(a[i+z],b[j+z],ef.channel+' pixel '+x+','+y+' component '+z);
   }
  }
 }
 const onlyNormal=buildBakedTexture({outputs:[o]},{...settings,mode:'gltfNormal'});
 assert.deepEqual(e.files[1].content,onlyNormal.content);
 // Actual GLB binary accessors confirm V'=1-V and W'=-W.
 const glb=buildBakedModel({outputs:[{outputId:'road',geometry:{...geometry,tangents}}]},{format:'glb'}).content;
 const at=20+glb.readUInt32LE(12),model=JSON.parse(glb.subarray(20,at).toString('utf8')),bin=glb.subarray(at+8);
 const attrs=model.meshes[0].primitives[0].attributes;
 const read=(id,k)=>bin.readFloatLE(model.bufferViews[model.accessors[id].bufferView].byteOffset+k*4);
 for(let i=0;i<4;i++){
  assert.equal(read(attrs.TEXCOORD_0,i*2),geometry.uvs[i*2]);
  assert.equal(read(attrs.TEXCOORD_0,i*2+1),1-geometry.uvs[i*2+1]);
  assert.equal(read(attrs.TANGENT,i*4+3),-1);
 }
 // Off-center island and gutter: all four masks must remain aligned.
 const smallOutput={...o,geometry:{...geometry,uvs:geometry.uvs.map((v,i)=>v*.5+(i%2?.125:.25))}};
 const padded=buildPbrTextureSet({outputs:[smallOutput]},{...settings,mode:'pbrGltfAtlas',gutterPixels:4});
 const rasters=padded.files.map(f=>decodeSourcePng(f.content).pixels);
 assert(padded.report.paddedPixels>0);
 for(let i=3;i<rasters[0].length;i+=4)for(const raster of rasters)assert.equal(raster[i],rasters[0][i]);
 assert.equal(JSON.stringify(snap),before);
 assert.throws(()=>buildPbrTextureSet(snap,{...settings,mode:'pbrGltfAtlas',resolution:2048}),/options/);
 assert.throws(()=>buildBakedTexture(snap,{...settings,mode:'pbrGltfAtlas'}),/buildPbrTextureSet/);
 // Embedded GLB uses byte-identical glTF-target atlases and mesh accessors.
 const {buildPbrGlb,writeNewBakedMesh}=require('../dist/SplineGeometryMeshBake');
 const embeddedSettings={...settings,mode:'pbrGlb'};
 const packed=buildPbrGlb(snap,embeddedSettings),packedBytes=packed.content;
 assert.equal(packedBytes.readUInt32LE(0),0x46546c67);assert.equal(packedBytes.readUInt32LE(4),2);
 assert.equal(packedBytes.readUInt32LE(8),packedBytes.length);
 const endJson=20+packedBytes.readUInt32LE(12),pm=JSON.parse(packedBytes.subarray(20,endJson).toString('utf8'));
 const pb=packedBytes.subarray(endJson+8);
 assert.equal(packedBytes.readUInt32LE(endJson+4),0x004e4942);
 assert.equal(pm.buffers.length,1);assert.equal(pm.buffers[0].uri,undefined);
 assert.equal(packed.report.embeddedPbr,true);assert.equal(packed.report.textureCount,4);
 assert.equal(packed.report.embeddedTextureBytes,e.report.fileBytes);
 assert.equal(pm.images.length,4);assert.equal(pm.textures.length,4);
 assert.deepEqual(pm.samplers,[{magFilter:9729,minFilter:9729,wrapS:33071,wrapT:33071}]);
 assert.deepEqual(pm.accessors,model.accessors);
 assert.deepEqual(pb.subarray(0,packed.report.geometryBytes),bin.subarray(0,packed.report.geometryBytes));
 for(let i=0;i<4;i++){
  const image=pm.images[i],view=pm.bufferViews[image.bufferView];
  assert.equal(image.mimeType,'image/png');assert.equal(image.uri,undefined);
  assert.equal(view.target,undefined);assert.equal(view.byteOffset%4,0);
  assert(view.byteOffset>=packed.report.geometryBytes);
  assert(view.byteOffset+view.byteLength<=pm.buffers[0].byteLength);
  assert.deepEqual(pb.subarray(view.byteOffset,view.byteOffset+view.byteLength),e.files[i].content);
  assert.equal(pm.textures[i].source,i);assert.equal(pm.textures[i].sampler,0);
 }
 for(const material of pm.materials){
  assert.deepEqual(material.pbrMetallicRoughness,{baseColorFactor:[1,1,1,1],baseColorTexture:{index:0,texCoord:0},metallicFactor:1,roughnessFactor:1,metallicRoughnessTexture:{index:2,texCoord:0}});
  assert.deepEqual(material.normalTexture,{index:1,texCoord:0,scale:1});
  assert.deepEqual(material.occlusionTexture,{index:2,texCoord:0,strength:1});
  assert.deepEqual(material.emissiveTexture,{index:3,texCoord:0});assert.deepEqual(material.emissiveFactor,[1,1,1]);
  assert.equal(material.alphaMode,'OPAQUE');
 }
 // Multiple material primitives share the four images, not duplicate them.
 const multi={...o,geometry:{...geometry,triangleMaterialSlots:[0,2]},
  albedo:{...o.albedo,sourceTextureSlots:[color,{...color,slot:2}]},
  emissive:{...o.emissive,sourceTextureSlots:[emission,{...emission,slot:2}]},
  ormSlots:[...o.ormSlots,{slot:2,occlusionStrength:1,roughness:.2,metallic:.3}],
  normalSlots:[...o.normalSlots,{slot:2}]};
 const mb=buildPbrGlb({outputs:[multi]},embeddedSettings).content;
 const mm=JSON.parse(mb.subarray(20,20+mb.readUInt32LE(12)).toString('utf8'));
 assert.equal(mm.images.length,4);assert.equal(mm.materials.length,2);
 assert.deepEqual(mm.meshes[0].primitives.map(p=>p.material),[0,1]);
 assert.equal(mm.materials[1].normalTexture.index,1);
 assert.deepEqual(buildPbrGlb(snap,embeddedSettings).content,packedBytes);
 assert.equal(JSON.stringify(snap),before);
 assert.throws(()=>buildPbrGlb(snap,{...embeddedSettings,resolution:2048}),/options/);
 assert.throws(()=>buildPbrGlb(snap,settings),/options/);
 assert.throws(()=>buildPbrGlb({outputs:[{...o,destinationTangents:undefined}]},embeddedSettings),/tangent/i);
 assert.throws(()=>buildPbrGlb({outputs:[o,o]},embeddedSettings),/snapshot/);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'embedded-pbr-'));
 try{
  const file=path.join(dir,'road.glb');
  const saved=writeNewBakedMesh(file,dir,packedBytes);
  assert.equal(saved.bytes,packedBytes.length);assert.deepEqual(fs.readdirSync(dir),['road.glb']);
  assert.throws(()=>writeNewBakedMesh(file,dir,packedBytes),/EEXIST/);
  assert.deepEqual(fs.readFileSync(file),packedBytes);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 const {buildAllPbrGlb}=require('../dist/SplineGeometryMeshBake');
 // Prefix-colliding output IDs and independent overlapping UV domains.
 const second={...o,outputId:'road_extra',albedo:{albedoSlots:[{slot:0,rgba:[10,20,30,255]}],sourceTextureSlots:[]}};
 const all={outputs:[second,multi]},allBefore=JSON.stringify(all),allSettings={...embeddedSettings,mode:'pbrGlbAll'};
 const combined=buildAllPbrGlb(all,allSettings),end=20+combined.content.readUInt32LE(12);
 const cm=JSON.parse(combined.content.subarray(20,end).toString('utf8')),cb=combined.content.subarray(end+8);
 assert.equal(combined.report.textureCount,8);assert.equal(cm.materials.length,3);assert.equal(cm.images.length,8);
 assert.deepEqual(cm.materials.map(m=>m.name),['road_extra_group_0','road_group_0','road_group_2']);
 assert.deepEqual(cm.materials.map(m=>m.normalTexture.index),[1,5,5]);
 assert.deepEqual(cm.materials.map(m=>m.occlusionTexture.index),[2,6,6]);
 assert.deepEqual(cm.meshes[0].primitives.map(p=>p.material),[0,1,2]);
 for(let k=0;k<2;k++){
  const output=all.outputs[k],standalone=buildPbrTextureSet({outputs:[output]},{...settings,outputId:output.outputId,mode:'pbrGltfAtlas'});
  assert.equal(combined.report.textureReports[k].outputId,output.outputId);
  for(let i=0;i<4;i++){
   const image=cm.images[4*k+i],v=cm.bufferViews[image.bufferView];
   assert.equal(v.byteOffset%4,0);assert.deepEqual(cb.subarray(v.byteOffset,v.byteOffset+v.byteLength),standalone.files[i].content);
  }
 }
 assert.equal(JSON.stringify(all),allBefore);
 assert.deepEqual(buildAllPbrGlb(all,allSettings).content,combined.content);
 assert.deepEqual(buildAllPbrGlb(snap,allSettings).content,packedBytes);
 assert.throws(()=>buildAllPbrGlb({outputs:[o,o]},allSettings),/duplicate/);
 assert.throws(()=>buildAllPbrGlb({outputs:[multi,{...multi,outputId:'b'},{...o,outputId:'c'}]},allSettings),/budget/);
 assert.throws(()=>buildAllPbrGlb({outputs:[o,{...second,normalSlots:[]}]},allSettings),/material/);
 assert.throws(()=>buildAllPbrGlb(all,{...allSettings,resolution:2048}),/options/);
 // Full-output atlas is independent of partitioning/compaction. Each strip
 // has 300 triangles with duplicated authored vertices, and a shared edge
 // between spatial chunks. Mirror the second output's destination UVs.
 const strip=(outputId,mirrored=false)=>{
  const geometry={positions:[],normals:[],uvs:[],indices:[],triangleMaterialSlots:[]},tangents=[];
  for(let x=0;x<150;x++){
   for(const tri of [[[x,0],[x+1,0],[x,1]],[[x+1,0],[x+1,1],[x,1]]]){
    for(const [u,v] of tri){
     geometry.indices.push(geometry.positions.length/3);
     geometry.positions.push(u,v,mirrored?2:0);geometry.normals.push(0,0,1);
     geometry.uvs.push(mirrored?1-u/150:u/150,v);
     tangents.push(mirrored?-1:1,0,0,mirrored?-1:1);
    }
    geometry.triangleMaterialSlots.push(x%2?2:0);
   }
  }
  return {...multi,outputId,geometry,sourceTangents:tangents.slice(),destinationTangents:tangents};
 };
 const stripA=strip('strip'),stripB=strip('strip_alt',true);
 const strips={outputs:[stripA,stripB]},stripsBefore=JSON.stringify(strips);
 const stripOpts={...allSettings,resolution:256};
 const full=buildAllPbrGlb(strips,stripOpts);
 const parseGlb=b=>{const at=20+b.readUInt32LE(12);return {model:JSON.parse(b.subarray(20,at).toString('utf8')),bin:b.subarray(at+8)};};
 const fullData=parseGlb(full.content);
 const readVec=(data,id,i)=>{
  const a=data.model.accessors[id],v=data.model.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],bytes=a.componentType===5123?2:4;
  return Array.from({length:n},(_,k)=>a.componentType===5123?data.bin.readUInt16LE(v.byteOffset+(i*n+k)*bytes):data.bin.readFloatLE(v.byteOffset+(i*n+k)*bytes));
 };
 // Compare complete oriented triangles in exported attribute space,
 // independent of spatial partition order and remapped vertex indices.
 const triangles=data=>{
  const list=[];
  for(const m of data.model.meshes)for(const p of m.primitives){
   const count=data.model.accessors[p.indices].count;
   for(let i=0;i<count;i+=3){
    const vertices=[];
    for(let j=0;j<3;j++){
     const id=readVec(data,p.indices,i+j)[0];
     vertices.push(['POSITION','NORMAL','TEXCOORD_0','TANGENT'].map(k=>readVec(data,p.attributes[k],id)));
    }
    list.push(JSON.stringify([p.material,vertices]));
   }
  }
  return list.sort();
 };
 const imageBytes=(data,i)=>{const v=data.model.bufferViews[data.model.images[i].bufferView];return data.bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);};
 const fullTriangles=triangles(fullData);
 const variants=[{optimize:true},{chunkTriangles:256},{chunkTriangles:256,optimize:true}];
 for(const extra of variants){
  const result=buildAllPbrGlb(strips,{...stripOpts,...extra}),data=parseGlb(result.content);
  assert.equal(result.report.triangles,600);assert.equal(result.report.textureCount,8);
  assert.equal(result.report.chunked,!!extra.chunkTriangles);assert.equal(result.report.optimize,!!extra.optimize);
  assert.equal(data.model.materials.length,4);assert.deepEqual(data.model.materials,fullData.model.materials);
  assert.deepEqual(triangles(data),fullTriangles);
  for(let i=0;i<8;i++)assert.deepEqual(imageBytes(data,i),imageBytes(fullData,i));
  if(extra.chunkTriangles){
   assert(data.model.meshes.length>=4);assert.equal(data.model.nodes[0].children.length,data.model.meshes.length);
   for(const m of data.model.meshes)assert(m.primitives.reduce((sum,p)=>sum+data.model.accessors[p.indices].count/3,0)<=256);
  }
  if(extra.optimize)assert(result.report.removedVertices>0);
 }
 const oneOpts={...embeddedSettings,outputId:'strip',resolution:256,chunkTriangles:256,optimize:true};
 const one=buildPbrGlb({outputs:[stripA]},oneOpts);
 assert.equal(one.report.textureCount,4);assert.equal(one.report.chunked,true);assert(one.report.removedVertices>0);
 assert.deepEqual(one.content,buildPbrGlb({outputs:[stripA]},oneOpts).content);
 assert.equal(JSON.stringify(strips),stripsBefore);
 for(const extra of [{chunkTriangles:0},{chunkTriangles:512},{chunkTriangles:'256'},{optimize:1},{optimize:null}]){
  assert.throws(()=>buildAllPbrGlb(strips,{...stripOpts,...extra}),/options/);
 }
 assert.throws(()=>buildPbrTextureSet(snap,{...settings,optimize:true}),/options/);
 assert.throws(()=>buildBakedTexture(snap,{...settings,mode:'gltfNormal',chunkTriangles:256}),/options/);
 // LOD level is an explicit snapshot contract, not a post-bake flag.
 assert.deepEqual(buildAllPbrGlb(strips,{...stripOpts,lodLevel:0}).content,full.content);
 for(const invalid of [-1,3,'1',null,1.5])assert.throws(()=>buildAllPbrGlb(strips,{...stripOpts,lodLevel:invalid}),/options/);
 assert.throws(()=>buildAllPbrGlb(strips,{...stripOpts,lodLevel:1}),/snapshot LOD/);
 assert.throws(()=>buildPbrGlb(snap,{...embeddedSettings,lodLevel:2}),/snapshot LOD/);
 assert.throws(()=>buildPbrGlb({...snap,lodLevel:1},embeddedSettings),/snapshot LOD/);
 assert.throws(()=>buildPbrTextureSet(snap,{...settings,lodLevel:1}),/options/);
 // Package writer: independently encoded GLBs, exclusive sibling reservation,
 // no overwrite, rollback on injected second write and no writes on bad data.
 const {buildPbrLodPackage,writeNewPbrLodPackage,preflightPbrLodPackage}=require('../dist/SplineGeometryMeshBake');
 const {unsealLodGlb,inspectLodProvenance}=require('../dist/SplinePbrLodProvenance');
 const geometryOnly=o=>({outputId:o.outputId,geometry:o.geometry,sourceTangents:o.sourceTangents,destinationTangents:o.destinationTangents});
 const levels=[{lodLevel:0,outputs:all.outputs},...[1,2].map(lodLevel=>({lodLevel,outputs:all.outputs.map(geometryOnly)}))];
 const pkgOpts={...allSettings,lodPack:true,chunkTriangles:256,optimize:true},pkg={levels};
 const beforePkg=JSON.stringify(pkg),pack=buildPbrLodPackage(pkg,pkgOpts);
 assert.equal(pack.files.length,3);assert.equal(pack.report.levels.length,3);
 for(const f of pack.files){
  const {lodPack,...opts}=pkgOpts;
  assert.deepEqual(unsealLodGlb(f.content,f.lodLevel),buildAllPbrGlb({outputs:all.outputs,lodLevel:f.lodLevel},{...opts,lodLevel:f.lodLevel}).content);
  assert.equal(inspectLodProvenance(f.content,f.lodLevel).packageId,pack.report.packageId);
  assert.equal(f.report.textureCount,8);
 }
 assert.equal(JSON.stringify(pkg),beforePkg);
 assert.throws(()=>buildPbrLodPackage({levels:[levels[0],levels[2],levels[1]]},pkgOpts),/snapshot/);
 assert.throws(()=>buildPbrLodPackage({levels:[levels[0],{...levels[1],outputs:[...levels[1].outputs].reverse()},levels[2]]},pkgOpts),/layout/);
 assert.throws(()=>buildPbrLodPackage({levels:[levels[0],{...levels[1],outputs:all.outputs},levels[2]]},pkgOpts),/override/);
 assert.throws(()=>buildPbrLodPackage(pkg,{...pkgOpts,lodLevel:0}),/options/);
 assert.throws(()=>buildAllPbrGlb(all,pkgOpts),/buildPbrLodPackage/);
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'pbr-lod-package-'));
 try{
  const target=path.join(folder,'road_LOD0.glb'),other=path.join(folder,'road_LOD2.glb');
  assert.throws(()=>preflightPbrLodPackage(path.join(folder,'road.glb'),folder),/_LOD0/);
  fs.writeFileSync(other,'keep');assert.throws(()=>writeNewPbrLodPackage(target,folder,pack.files),/exists/);
  assert.deepEqual(fs.readdirSync(folder),['road_LOD2.glb']);fs.unlinkSync(other);
  fs.writeFileSync(other+'.meta','keep');assert.throws(()=>writeNewPbrLodPackage(target,folder,pack.files),/meta/);
  assert.deepEqual(fs.readdirSync(folder),['road_LOD2.glb.meta']);fs.unlinkSync(other+'.meta');
  assert.throws(()=>writeNewPbrLodPackage(target,folder,[pack.files[0],{...pack.files[1],content:Buffer.alloc(20)},pack.files[2]]),/GLB header/);
  assert.deepEqual(fs.readdirSync(folder),[]);
  const corrupted=Buffer.from(pack.files[1].content);corrupted[corrupted.length-1]^=1;
  assert.throws(()=>writeNewPbrLodPackage(target,folder,[pack.files[0],{...pack.files[1],content:corrupted},pack.files[2]]),/integrity mismatch/);
  assert.deepEqual(fs.readdirSync(folder),[]);
  let count=0;const failure={...fs,writeFileSync(fd,content){fs.writeFileSync(fd,content);if(++count===2)throw Error('injected LOD write failure');}};
  assert.throws(()=>writeNewPbrLodPackage(target,folder,pack.files,{filesystem:failure}),/injected/);
  assert.deepEqual(fs.readdirSync(folder),[]);
  const saved=writeNewPbrLodPackage(target,folder,pack.files);
  assert.deepEqual(saved.map(f=>f.lodLevel),[0,1,2]);
  for(const f of pack.files)assert.deepEqual(fs.readFileSync(path.join(folder,'road_LOD'+f.lodLevel+'.glb')),f.content);
 }finally{fs.rmSync(folder,{recursive:true,force:true});}
 const {validateLoadedPbrExport,validatePbrOptions}=require('../dist/SplinePbrExportValidation');
 const validation=validateLoadedPbrExport(pkg,pkgOpts);
 assert.equal(validation.fileBytes,pack.report.fileBytes);assert.equal(validation.fileCount,3);
 assert.equal(validation.packageId,pack.report.packageId);assert.deepEqual(validation.payloadDigests,pack.report.payloadDigests);
 assert.equal(validation.writes,0);assert.equal(validation.validated,'cpu-encode');
 assert.deepEqual(validation.levels.map(l=>l.fileBytes),pack.files.map(f=>f.content.length));
 assert.deepEqual(validation.levels.map(l=>l.textureCount),[8,8,8]);
 assert.equal(validation.levels[0].atlases.length,2);
 assert.equal(validation.levels[0].atlases[0].channels.length,4);
 assert.equal(JSON.stringify(pkg),beforePkg);
 const glbReport=validateLoadedPbrExport(all,allSettings);
 assert.equal(glbReport.fileBytes,combined.content.length);assert.equal(glbReport.fileCount,1);
 const pngReport=validateLoadedPbrExport(snap,{...settings,mode:'pbrGltfAtlas'});
 assert.equal(pngReport.fileBytes,e.report.fileBytes);assert.equal(pngReport.fileCount,4);
 assert.equal(pngReport.levels[0].atlases[0].coveredPixels,e.report.coveredPixels);
 assert.throws(()=>validatePbrOptions({...settings,mode:'materialId'}),/PBR export mode/);
 assert.throws(()=>validateLoadedPbrExport({outputs:[{...o,destinationTangents:undefined}]},embeddedSettings),/tangent/i);
 assert.throws(()=>validateLoadedPbrExport({levels:[levels[0],levels[2],levels[1]]},pkgOpts),/snapshot/);
 console.log('PBR EXPORT VALIDATION: exact encoder byte counts, coverage and per-level diagnostics without publishing.');
 console.log('PBR LOD PACKAGE: independent GLBs, stable output/material layout and exclusive rollback.');
 console.log('CHUNKED PBR GLB: exact oriented triangle attributes, lossless compaction, unchanged PNGs and shared atlas bindings.');
 console.log('ALL OUTPUT PBR GLB: independent atlas domains, physical group order and exact image bindings.');
 console.log('EMBEDDED PBR GLB: exact atlas PNG bytes, mesh accessors, shared material images, aligned BIN and exclusive write.');
 console.log('GLTF PBR ATLAS SET: all-channel UV target, reflected normal Y, binary mesh parity and aligned gutters.');
}
