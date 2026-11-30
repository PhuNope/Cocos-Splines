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
