'use strict';
/** Main-process bridge: explicit ImageAsset UUIDs -> decoded CPU sampler slots.
 * No scene scans, GPU readback, material mutation, writes or fallback paths.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {decodeSourcePng,MAX_SOURCE_PNG_BYTES}=require('./SplineGeometryTexturePngDecode');
const {MAX_SOURCE_PIXELS,MAX_SOURCE_EDGE,sourceTextureSamplers}=require('./SplineGeometryTextureSampler');
const MAX_TOTAL_BYTES=MAX_SOURCE_PNG_BYTES;
const descriptorKeys=['slot','imageUuid','width','height','wrapU','wrapV','filter','colorSpace','uvTransform','linearTint','filterEncoded'];
function validateSourceDescriptors(descriptors){
 if(!Array.isArray(descriptors)||descriptors.length<1||descriptors.length>4)
  throw Error('Source assets require 1–4 explicit image descriptors.');
 const seen=new Set(),byUuid=new Map();let total=0,colorSpace;
 const result=Array.from(descriptors,d=>{
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!descriptorKeys.includes(k))||
     !Number.isInteger(d.slot)||d.slot<0||d.slot>3||seen.has(d.slot)||
     typeof d.imageUuid!=='string'||! /^[A-Za-z0-9_+/-]{8,64}$/.test(d.imageUuid)||d.imageUuid.includes('/')||
     !Number.isInteger(d.width)||!Number.isInteger(d.height)||d.width<1||d.height<1||
     d.width>MAX_SOURCE_EDGE||d.height>MAX_SOURCE_EDGE||
     !['repeat','clamp'].includes(d.wrapU)||!['repeat','clamp'].includes(d.wrapV)||
     !['nearest','bilinear'].includes(d.filter)||!['srgb','linear'].includes(d.colorSpace))
   throw Error('Invalid Source ImageAsset descriptor.');
  const transform=d.uvTransform===undefined?[1,1,0,0]:d.uvTransform;
  if(!Array.isArray(transform)||transform.length!==4||Array.from(transform).some(v=>typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>10000))
   throw Error('Invalid Source ImageAsset UV transform.');
  if(d.linearTint!==undefined&&(!Array.isArray(d.linearTint)||d.linearTint.length!==3||Array.from(d.linearTint).some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>1))||
     d.filterEncoded!==undefined&&typeof d.filterEncoded!=='boolean'||d.colorSpace!=='srgb'&&(d.linearTint!==undefined||d.filterEncoded===true))
   throw Error('Invalid Source ImageAsset tint or encoded filtering.');
  seen.add(d.slot);
  if(colorSpace!==undefined&&colorSpace!==d.colorSpace)throw Error('Source ImageAssets must share one color space.');
  colorSpace=d.colorSpace;
  total+=d.width*d.height;
  if(total>MAX_SOURCE_PIXELS)throw Error('Source ImageAsset aggregate pixel budget exceeded.');
  const prior=byUuid.get(d.imageUuid);
  if(prior&&(prior.width!==d.width||prior.height!==d.height))throw Error('Inconsistent Source ImageAsset dimensions.');
  byUuid.set(d.imageUuid,d);
  return {...d,uvTransform:transform.slice(),...(d.linearTint===undefined?{}:{linearTint:d.linearTint.slice()})};
 });
 return result;
}
function sourcePath(root,url,file){
 if(typeof root!=='string'||!path.isAbsolute(root)||typeof url!=='string'||!url.startsWith('db://assets/')||
    /[\\?#\u0000-\u001f]/.test(url)||typeof file!=='string'||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.png')
  throw Error('Source ImageAsset must resolve to a project PNG.');
 const target=path.resolve(file),base=path.resolve(root),relative=path.relative(base,target);
 if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))
  throw Error('Source PNG is outside Project/assets.');
 const rel=relative.split(path.sep).join('/');
 if(url!=='db://assets/'+rel)throw Error('Source PNG AssetDB URL/path mismatch.');
 let cursor=base;
 for(const part of ['',...relative.split(path.sep).slice(0,-1)]){
  cursor=path.join(cursor,part);
  const stat=fs.lstatSync(cursor);
  if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('Source PNG requires real asset directories.');
 }
 const stat=fs.lstatSync(target);
 if(stat.isSymbolicLink()||!stat.isFile())throw Error('Source PNG requires a regular non-linked file.');
 return {target,stat};
}
function readBoundedSource(root,url,file,remaining){
 const {target,stat}=sourcePath(root,url,file);
 if(!Number.isInteger(remaining)||remaining<1||stat.size<45||stat.size>remaining||stat.size>MAX_SOURCE_PNG_BYTES)
  throw Error('Source PNG byte budget exceeded.');
 const fd=fs.openSync(target,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  const a=fs.fstatSync(fd);
  const same=(x,y)=>x.dev===y.dev&&x.ino===y.ino&&x.size===y.size&&x.mtimeMs===y.mtimeMs&&x.ctimeMs===y.ctimeMs;
  if(!a.isFile()||!same(a,stat))throw Error('Source PNG changed before read.');
  const bytes=Buffer.alloc(a.size);let offset=0;
  while(offset<bytes.length){
   const got=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);
   if(!got)throw Error('Source PNG changed during read.');
   offset+=got;
  }
  if(!same(a,fs.fstatSync(fd))||!same(a,fs.lstatSync(target)))throw Error('Source PNG changed during read.');
  return bytes;
 }finally{fs.closeSync(fd);}
}
function validateSourceColor(metadata,colorSpace){
 // No ICC transforms or implicit color conversions. Untagged inputs follow
 // the explicit descriptor; reject inconsistent authored metadata.
 if(metadata.hasICC||metadata.hasChromaticities&&metadata.srgbIntent===null||
    (colorSpace==='linear'&&(metadata.srgbIntent!==null||metadata.gamma!==null&&Math.abs(metadata.gamma-1)>1e-5))||
    (colorSpace==='srgb'&&metadata.gamma!==null&&Math.abs(metadata.gamma-.45455)>1e-5))
  throw Error('Source PNG color metadata conflicts with requested color space.');
}
async function loadValidatedGroups(groups,{assetsRoot,request,assertCurrent=()=>{}}={}){
 if(typeof assetsRoot!=='string'||!path.isAbsolute(assetsRoot)||typeof request!=='function'||typeof assertCurrent!=='function')
  throw Error('Source ImageAsset resolver unavailable.');
 const decoded=new Map(),results=[];let bytesUsed=0;
 for(const settings of groups){
 const slots=[];
 for(const d of settings){
  assertCurrent();
  let image=decoded.get(d.imageUuid);
  if(!image){
   const url=await request('asset-db','query-url',d.imageUuid);assertCurrent();
   const file=await request('asset-db','query-path',d.imageUuid);assertCurrent();
   const bytes=readBoundedSource(assetsRoot,url,file,MAX_TOTAL_BYTES-bytesUsed);
   bytesUsed+=bytes.length;
   image=decodeSourcePng(bytes,{maxPixels:d.width*d.height});
   if(image.width!==d.width||image.height!==d.height)
    throw Error('Source PNG dimensions differ from ImageAsset.');
   validateSourceColor(image.metadata,d.colorSpace);
   decoded.set(d.imageUuid,image);
  }
  if(image.width!==d.width||image.height!==d.height)throw Error('Inconsistent Source ImageAsset dimensions.');
  validateSourceColor(image.metadata,d.colorSpace);
  slots.push({slot:d.slot,width:d.width,height:d.height,pixels:image.pixels,
   wrapU:d.wrapU,wrapV:d.wrapV,filter:d.filter,colorSpace:d.colorSpace,uvTransform:d.uvTransform.slice(),
   ...(d.linearTint===undefined?{}:{linearTint:d.linearTint.slice()}),...(d.filterEncoded===undefined?{}:{filterEncoded:d.filterEncoded})});
 }
 // Validate exactly the same contract as the rasterizer (opaque alpha, etc).
 if(slots.length)sourceTextureSamplers(slots,new Set(settings.map(d=>d.slot)));
 results.push(slots);
 }
 assertCurrent();
 return results;
}
async function loadSourceTextureSlots(descriptors,adapter){
 return (await loadValidatedGroups([validateSourceDescriptors(descriptors)],adapter))[0];
}
function prepareOrmTextureSlots(descriptors){
 if(!Array.isArray(descriptors)||descriptors.length<1||descriptors.length>4)
  throw Error('Sampled ORM requires 1–4 material descriptors.');
 const seen=new Set(),pbr=[],ao=[],byUuid=new Map();let total=0;
 const slots=Array.from(descriptors,d=>{
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['slot','occlusionStrength','roughness','metallic','pbrMap','occlusionMap'].includes(k))||
     !Number.isInteger(d.slot)||d.slot<0||d.slot>3||seen.has(d.slot)||
     ![d.occlusionStrength,d.roughness,d.metallic].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1))
   throw Error('Invalid Sampled ORM material descriptor.');
  seen.add(d.slot);
  for(const [key,group] of [['pbrMap',pbr],['occlusionMap',ao]]){
   if(d[key]===undefined)continue;
   const map=d[key];
   if(!map||map.slot!==d.slot||map.colorSpace!=='linear')throw Error('Invalid Sampled ORM source map.');
   group.push(map);
  }
  return {slot:d.slot,occlusionStrength:d.occlusionStrength,roughness:d.roughness,metallic:d.metallic};
 });
 const groups=[pbr,ao].map(g=>g.length?validateSourceDescriptors(g):[]);
 for(const d of groups.flat()){
  total+=d.width*d.height;
  if(total>MAX_SOURCE_PIXELS)throw Error('ORM aggregate source pixel budget exceeded.');
  const previous=byUuid.get(d.imageUuid);
  if(previous&&(previous.width!==d.width||previous.height!==d.height))throw Error('Inconsistent Source ImageAsset dimensions.');
  byUuid.set(d.imageUuid,d);
 }
 return {groups,slots};
}
function bindOrmSlots(slots,[pbrSlots,aoSlots]){
 return slots.map(s=>({...s,...(pbrSlots.some(m=>m.slot===s.slot)?{pbrMap:pbrSlots.find(m=>m.slot===s.slot)}:{}),
  ...(aoSlots.some(m=>m.slot===s.slot)?{occlusionMap:aoSlots.find(m=>m.slot===s.slot)}:{})}));
}
async function loadOrmTextureSlots(descriptors,adapter){
 const {groups,slots}=prepareOrmTextureSlots(descriptors);
 return bindOrmSlots(slots,await loadValidatedGroups(groups,adapter));
}
/** Validate all normal descriptors before performing any asset IO. */
function prepareNormalTextureSlots(descriptors){
 if(!Array.isArray(descriptors)||descriptors.length<1||descriptors.length>4)
  throw Error('Normal Map Bake requires 1–4 material descriptors.');
 const seen=new Set(),maps=[];
 const slots=Array.from(descriptors,d=>{
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['slot','normalMap','normalStrength'].includes(k))||
     !Number.isInteger(d.slot)||d.slot<0||d.slot>3||seen.has(d.slot))
   throw Error('Invalid Normal Map Bake material descriptor.');
  seen.add(d.slot);
  if(d.normalStrength!==undefined&&(typeof d.normalStrength!=='number'||!Number.isFinite(d.normalStrength)||
     d.normalStrength<0||d.normalStrength>5||d.normalMap===undefined))
   throw Error('Invalid Normal Map Bake strength: expected a mapped slot and finite value in [0,5].');
  if(d.normalMap!==undefined){
   const m=d.normalMap;
   if(!m||m.slot!==d.slot||m.colorSpace!=='linear'||m.linearTint!==undefined||m.filterEncoded!==undefined)
    throw Error('Invalid linear Normal Map Bake source map.');
   maps.push(m);
  }
  return {slot:d.slot,...(d.normalStrength===undefined?{}:{normalStrength:d.normalStrength})};
 });
 return {slots,groups:[maps.length?validateSourceDescriptors(maps):[]]};
}
function bindNormalSlots(slots,[decoded]){
 return slots.map(s=>{
  const normalMap=decoded.find(m=>m.slot===s.slot);
  return normalMap?{...s,normalMap}:s;
 });
}
async function loadNormalTextureSlots(descriptors,adapter){
 const {groups,slots}=prepareNormalTextureSlots(descriptors);
 return bindNormalSlots(slots,await loadValidatedGroups(groups,adapter));
}
/** Five descriptor groups, one decoded cache and one total referenced-pixel
 * budget. Reject incompatible metadata before any AssetDB IO. */
function preparePbrTextureSlots(output){
 const colors=[output?.albedo,output?.emissive].map(c=>{
  if(!c||!Array.isArray(c.sourceDescriptors)||!Array.isArray(c.albedoSlots))
   throw Error('Invalid PBR color channel descriptors.');
  return c.sourceDescriptors.length?validateSourceDescriptors(c.sourceDescriptors):[];
 });
 const orm=prepareOrmTextureSlots(output.ormSlots),normal=prepareNormalTextureSlots(output.normalSlots);
 return {output,orm,normal,groups:[...colors,...orm.groups,...normal.groups]};
}
async function loadPbrOutputSlots(outputs,adapter){
 if(!Array.isArray(outputs)||outputs.length<1||outputs.length>4)throw Error('PBR requires 1–4 output snapshots.');
 const prepared=Array.from(outputs,preparePbrTextureSlots);
 const groups=prepared.flatMap(p=>p.groups),seen=new Map();let total=0;
 for(const m of groups.flat()){
  total+=m.width*m.height;
  if(total>MAX_SOURCE_PIXELS)throw Error('PBR aggregate referenced source pixel budget exceeded.');
  const previous=seen.get(m.imageUuid);
  if(previous&&(previous.width!==m.width||previous.height!==m.height||previous.colorSpace!==m.colorSpace))
   throw Error('PBR source image has inconsistent dimensions or color space.');
  seen.set(m.imageUuid,m);
 }
 const decoded=await loadValidatedGroups(groups,adapter);
 return prepared.map(({output,orm,normal},i)=>{
  const [albedo,emissive,pbr,ao,normals]=decoded.slice(i*5,i*5+5);
  return {...output,albedo:{albedoSlots:output.albedo.albedoSlots,sourceTextureSlots:albedo},
   emissive:{albedoSlots:output.emissive.albedoSlots,sourceTextureSlots:emissive},
   ormSlots:bindOrmSlots(orm.slots,[pbr,ao]),normalSlots:bindNormalSlots(normal.slots,[normals])};
 });
}
async function loadPbrTextureSlots(output,adapter){return (await loadPbrOutputSlots([output],adapter))[0];}
/** Fingerprint only bake-relevant descriptors and the actual decoded pixels.
 * No JSON expansion of pixel buffers, no geometry hash duplication. */
function fingerprintPbrSource(descriptor,loaded){
 const project=o=>({albedo:o.albedo,emissive:o.emissive,ormSlots:o.ormSlots,normalSlots:o.normalSlots});
 const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
 const canonical=v=>{
  if(Array.isArray(v))return v.map(canonical);
  if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,canonical(v[k])]));
  return v;
 };
 const pixels=[],cache=new WeakMap();
 const visit=(v,role)=>{
  if(v instanceof Uint8Array){
   let h=cache.get(v);if(!h){h=sha(v);cache.set(v,h);}
   pixels.push([role,v.byteLength,h]);return;
  }
  if(Array.isArray(v)){v.forEach((x,i)=>visit(x,role+'/'+i));return;}
  if(v&&typeof v==='object')for(const k of Object.keys(v).sort())visit(v[k],role+'/'+k);
 };
 visit(project(loaded),'pbr');
 return {version:1,settingsDigest:sha(JSON.stringify(canonical(project(descriptor)))),pixelsDigest:sha(JSON.stringify(pixels))};
}
module.exports={validateSourceDescriptors,loadSourceTextureSlots,loadOrmTextureSlots,loadNormalTextureSlots,loadPbrTextureSlots,loadPbrOutputSlots,fingerprintPbrSource,MAX_TOTAL_BYTES};
