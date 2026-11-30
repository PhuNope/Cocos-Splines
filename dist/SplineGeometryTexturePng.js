'use strict';
/** Editor main-process PNG encoder. Only RGBA8, filter 0, no color-space
 * metadata: importers must explicitly choose color/data texture semantics.
 * No third-party dependency, disk write, or GPU readback.
 */
const {deflateSync}=require('node:zlib');
const fs=require('node:fs'),path=require('node:path');
const {RESOLUTIONS,MAX_GUTTER,bakeGeometryTexture,dilateTextureGutter}=require('./SplineGeometryTextureBake');
const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const MAX_PNG_BYTES=17*1024*1024;
const {pngCrc32}=require('./SplinePngCrc');
function chunk(type,data){
 const header=Buffer.alloc(8),footer=Buffer.alloc(4);
 header.writeUInt32BE(data.length,0);header.write(type,4,4,'ascii');
 footer.writeUInt32BE(pngCrc32(header.subarray(4),data),0);
 return [header,data,footer];
}
function encodeBakedTexturePng(raster){
 if(!raster||!RESOLUTIONS.includes(raster.width)||raster.height!==raster.width||
    !(raster.pixels instanceof Uint8Array)||raster.pixels.length!==raster.width*raster.height*4)
  throw Error('Invalid PNG texture raster.');
 const {width,height,pixels}=raster,stride=width*4;
 const raw=Buffer.alloc((stride+1)*height);
 for(let y=0;y<height;y++)raw.set(pixels.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
 const ihdr=Buffer.alloc(13);
 ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;
 const compressed=deflateSync(raw,{level:6});
 const output=Buffer.concat([SIGNATURE,...chunk('IHDR',ihdr),...chunk('IDAT',compressed),...chunk('IEND',Buffer.alloc(0))]);
 if(output.length>MAX_PNG_BYTES)throw Error('Encoded texture exceeds PNG byte budget.');
 return output;
}
function validateTextureOptions(options){
 if(!options||typeof options!=='object'||Array.isArray(options)||
    !Object.keys(options).every(k=>['outputId','resolution','mode','gutterPixels'].includes(k))||
    typeof options.outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(options.outputId)||
    !RESOLUTIONS.includes(options.resolution)||!['materialId','localNormal','constantAlbedo','texturedAlbedo','constantOrm','sampledOrm','emissive','vertexNormal','gltfNormal'].includes(options.mode)||
    !Number.isInteger(options.gutterPixels)||options.gutterPixels<0||options.gutterPixels>MAX_GUTTER)
  throw Error('Invalid texture export options.');
 return {outputId:options.outputId,resolution:options.resolution,mode:options.mode,gutterPixels:options.gutterPixels};
}
// Strict detached scalar contract. Keep data channels linear, not sRGB.
function constantOrmColors(slots){
 if(!Array.isArray(slots)||slots.length<1||slots.length>4)
  throw Error('Constant ORM requires 1–4 slot descriptors.');
 const seen=new Set();
 return Array.from(slots,s=>{
  if(!s||Object.keys(s).some(k=>!['slot','occlusion','roughness','metallic'].includes(k))||
     !Number.isInteger(s.slot)||s.slot<0||s.slot>3||seen.has(s.slot)||s.occlusion!==1||
     ![s.roughness,s.metallic].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1))
   throw Error('Invalid Constant ORM slot descriptor.');
  seen.add(s.slot);
  return {slot:s.slot,rgba:[255,Math.round(s.roughness*255),Math.round(s.metallic*255),255]};
 });
}
function buildBakedTexture(snapshot,options){
 const {outputId,resolution,mode,gutterPixels}=validateTextureOptions(options);
 const outputs=snapshot?.outputs;
 if(!Array.isArray(outputs)||outputs.length<1||outputs.length>4||
    Array.from(outputs).some(o=>!o||typeof o.outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(o.outputId))||
    new Set(outputs.map(o=>o.outputId)).size!==outputs.length)
  throw Error('Invalid texture bake snapshot.');
 const output=outputs.find(o=>o.outputId===outputId);
 if(!output)throw Error('Selected output is not rendered; refresh the Inspector.');
 // Native textured mode uses top-origin destination UV0; retain original
 // sampling coordinates even when there is no alternate source stream.
 const textured=mode==='texturedAlbedo'||mode==='emissive',orm=mode==='constantOrm',sampled=mode==='sampledOrm';
 const gltfNormal=mode==='gltfNormal',normal=mode==='vertexNormal'||gltfNormal;
 const geometry=(textured||orm||sampled||normal)?{...output.geometry,sourceUvs:output.geometry.sourceUvs??output.geometry.uvs,
  uvs:gltfNormal?output.geometry.uvs:output.geometry.uvs.map((v,i)=>i%2?1-v:v)}:output.geometry;
 // Mesh Bake exports V'=1-V and W'=-W. Raster rows are top-origin,
 // so use original V as the raster's bottom-origin coordinate and flip
 // only destination tangent handedness before reprojection/quantization.
 const destinationTangents=gltfNormal&&Array.isArray(output.destinationTangents)?
  output.destinationTangents.map((v,i)=>i%4===3?-v:v):output.destinationTangents;
 const raster=dilateTextureGutter(bakeGeometryTexture(geometry,{resolution,mode:textured?'mixedAlbedo':orm?'constantAlbedo':normal?'vertexNormal':mode,
  albedoSlots:orm?constantOrmColors(output.ormSlots):textured?(output.albedoSlots??[]):output.albedoSlots,sourceTextureSlots:output.sourceTextureSlots,ormSlots:output.ormSlots,
  normalSlots:output.normalSlots,sourceTangents:output.sourceTangents,destinationTangents}),gutterPixels);
 const content=encodeBakedTexturePng(raster);
 return {content,report:{outputId,...raster.report,mode,...(normal?{normalTarget:gltfNormal?'gltf':'creator'}:{}),...(mode==='emissive'?{channels:'emissive',colorSpace:'srgb'}:{}),...(orm?{colorSpace:'linear',channels:'ORM',constantSlots:output.ormSlots.length,sourcePixels:0}:{}),fileBytes:content.length}};
}
function writeNewBakedTexture(file,assetsRoot,content,{filesystem=fs}={}){
 if(typeof file!=='string'||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.png'||
    typeof assetsRoot!=='string'||!path.isAbsolute(assetsRoot))
  throw Error('Texture bake requires a new .png inside Project/assets.');
 const root=path.resolve(assetsRoot),target=path.resolve(file),rel=path.relative(root,target);
 if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))
  throw Error('Texture destination must be inside Project/assets.');
 if(!Buffer.isBuffer(content)||content.length<33||content.length>MAX_PNG_BYTES||
    !content.subarray(0,8).equals(SIGNATURE)||content.readUInt32BE(8)!==13||
    content.toString('ascii',12,16)!=='IHDR'||!RESOLUTIONS.includes(content.readUInt32BE(16))||
    content.readUInt32BE(16)!==content.readUInt32BE(20)||content[24]!==8||content[25]!==6)
  throw Error('Invalid baked PNG content.');
 let cursor=root;
 for(const segment of ['',...rel.split(path.sep).slice(0,-1)]){
  cursor=path.join(cursor,segment);
  const info=filesystem.lstatSync(cursor);
  if(!info.isDirectory()||info.isSymbolicLink())throw Error('Texture bake requires existing real asset directories.');
 }
 try{filesystem.lstatSync(target+'.meta');throw Error('Texture destination already has a .meta file.');}catch(e){if(e?.code!=='ENOENT')throw e;}
 let fd;
 try{
  fd=filesystem.openSync(target,'wx',0o644);
  filesystem.writeFileSync(fd,content);
  return {assetUrl:'db://assets/'+rel.split(path.sep).join('/'),bytes:content.length};
 }catch(error){if(fd!==undefined)try{filesystem.unlinkSync(target);}catch{}throw error;}
 finally{if(fd!==undefined)filesystem.closeSync(fd);}
}
module.exports={encodeBakedTexturePng,MAX_PNG_BYTES,validateTextureOptions,buildBakedTexture,writeNewBakedTexture};
