'use strict';
/** Bounded data-only glTF encoder and exclusive project asset writer. */
const fs=require('node:fs'),path=require('node:path');
const {partitionBakeGeometry,CHUNK_TRIANGLE_COUNTS,MAX_CHUNKS}=require('./SplineGeometryMeshChunk');
const {optimizeBakeGeometry,inspectBakeGeometry}=require('./SplineGeometryMeshOptimize');
const MAX_VERTICES=65536,MAX_INDICES=393216,MAX_BYTES=8*1024*1024;
const MAX_CHUNK_BYTES=16*1024*1024;
const MAX_FILE_BYTES=24*1024*1024;
const {buildPbrTextureSet,validateTextureOptions}=require('./SplineGeometryTexturePng');
const {sealLodPackage,inspectLodProvenance,verifyLodProvenance}=require('./SplinePbrLodProvenance');
function buildBakedModel(snapshot,options={}){
 return encodeModel(snapshot,options);
}
function encodeModel(snapshot,{chunkTriangles,optimize=false,format='gltf',lodLevel=0}={},atlases){
 if(typeof optimize!=='boolean'||!['gltf','glb'].includes(format))throw Error('Invalid Bake export options.');
 const chunked=chunkTriangles!==undefined;
 if(chunked&&!CHUNK_TRIANGLE_COUNTS.includes(chunkTriangles))throw Error('Invalid chunk triangle budget.');
 const outputs=snapshot?.outputs;
 if(!Array.isArray(outputs)||outputs.length<1||outputs.length>4)throw Error('Bake requires 1–4 outputs.');
 let vertices=0,indices=0,primitiveCount=0;
 const seen=new Set(),prepared=[];
 const inputStats={vertices:0,triangles:0,degenerateTriangles:0,unreferencedVertices:0};
 for(const {outputId,geometry:g} of outputs){
  if(typeof outputId!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(outputId)||seen.has(outputId))throw Error('Invalid Bake output ID.');
  seen.add(outputId);
  if(!g||!['positions','normals','uvs','indices'].every(k=>Array.isArray(g[k])))throw Error('Missing Bake geometry.');
  const n=g.positions.length/3;
  if(!Number.isInteger(n)||n<3||g.normals.length!==3*n||g.uvs.length!==2*n||g.indices.length<3||g.indices.length%3!==0||
     !['positions','normals','uvs'].every(k=>g[k].every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e8))||
     g.indices.some(i=>!Number.isInteger(i)||i<0||i>=n))throw Error('Invalid Bake geometry.');
  vertices+=n;indices+=g.indices.length;
  if(n>MAX_VERTICES||g.indices.length>MAX_INDICES||vertices>MAX_VERTICES*(chunked?4:1)||indices>MAX_INDICES*(chunked?4:1))throw Error('Bake exceeds geometry budget.');
  const tangents=g.tangents;
  if(tangents!==undefined){
   if(!Array.isArray(tangents)||tangents.length!==4*n||Array.from(tangents).some(v=>typeof v!=='number'||!Number.isFinite(v)))throw Error('Invalid Bake tangent stream.');
   for(let i=0;i<n;i++){
    const [x,y,z,w]=tangents.slice(i*4,i*4+4),[nx,ny,nz]=g.normals.slice(i*3,i*3+3),l=Math.hypot(nx,ny,nz);
    if(l<1e-10||Math.abs(Math.hypot(x,y,z)-1)>1e-5||Math.abs((nx*x+ny*y+nz*z)/l)>1e-5||(w!==1&&w!==-1))
     throw Error('Bake tangents must be unit, orthogonal and signed XYZW.');
   }
  }
  const slots=g.triangleMaterialSlots;
  if(slots!==undefined&&(!Array.isArray(slots)||slots.length!==g.indices.length/3||Array.from(slots).some(s=>!Number.isInteger(s)||s<0||s>3)))throw Error('Invalid Bake material groups.');
  const groups=new Map();
  for(let t=0;t<g.indices.length/3;t++){
   const slot=slots?.[t]??0;
   if(!groups.has(slot))groups.set(slot,[]);
   groups.get(slot).push(g.indices[t*3],g.indices[t*3+1],g.indices[t*3+2]);
  }
  primitiveCount+=groups.size;
  if(primitiveCount>4)throw Error('Bake exceeds four material primitives.');
  const stats=inspectBakeGeometry(g);for(const key of Object.keys(inputStats))inputStats[key]+=stats[key];
  prepared.push({outputId,g,groups,n});
 }
 // Keep one material table in physical output/group order, reused across chunks.
 const model={asset:{version:'2.0',generator:'Cocos Splines V2 Mesh Bake'},scene:0,scenes:[{nodes:[0]}],nodes:chunked?[{name:'BakedSpline',children:[]}]:[{name:'BakedSpline',mesh:0}],
  meshes:chunked?[]:[{name:'BakedSpline',primitives:[]}],materials:[],accessors:[],bufferViews:[],buffers:[]};
 const materialIds=new Map();
 for(const {outputId,groups} of prepared)for(const slot of [...groups.keys()].sort((a,b)=>a-b)){
  materialIds.set(outputId+':'+slot,model.materials.length);
  model.materials.push({name:outputId+'_group_'+slot,pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:1}});
 }
 const work=[];
 if(chunked){
  let chunkCount=0,totalBytes=0;
  // Count the actual remapped streams (including duplicated border vertices)
  // before constructing binary buffers; keep the serialized asset bounded.
  for(const {outputId,g} of prepared){
   const leaves=partitionBakeGeometry(g,chunkTriangles,MAX_CHUNKS-chunkCount);
   for(let i=0;i<leaves.length;i++){
    const geometry=leaves[i],groups=new Map(),n=geometry.positions.length/3;
    for(let t=0;t<geometry.indices.length/3;t++){
     const slot=geometry.triangleMaterialSlots?.[t]??0;
     if(!groups.has(slot))groups.set(slot,[]);
     groups.get(slot).push(geometry.indices[t*3],geometry.indices[t*3+1],geometry.indices[t*3+2]);
    }
    totalBytes+=n*(geometry.tangents?48:32)+geometry.indices.length*2+groups.size*4;
    if(totalBytes>MAX_CHUNK_BYTES)throw Error('Chunk Bake binary exceeds 16 MiB.');
    const name=outputId+'_chunk_'+String(i).padStart(3,'0');
    const meshIndex=model.meshes.length,nodeIndex=model.nodes.length;
    model.meshes.push({name,primitives:[]});
    model.nodes.push({name,mesh:meshIndex});model.nodes[0].children.push(nodeIndex);
    work.push({outputId,g:geometry,groups,n,meshIndex});chunkCount++;
   }
   if(chunkCount>MAX_CHUNKS)throw Error('Chunk Bake exceeds chunk count budget.');
  }
 }else for(const p of prepared)work.push({...p,meshIndex:0});
 const buffers=[];let offset=0;
 let beforeVertices=0,afterVertices=0,outputTriangles=0,primitives=0,vertexBytesSaved=0,tangentVertices=0;
 const outputStats=[];
 function accessor(values,componentType,type,count,target,min,max){
  const bytes=componentType===5123?2:4;
  const pad=(4-offset%4)%4;
  if(pad){buffers.push(Buffer.alloc(pad));offset+=pad;}
  const buf=Buffer.alloc(values.length*bytes);
  values.forEach((v,i)=>componentType===5123?buf.writeUInt16LE(v,i*2):buf.writeFloatLE(v,i*4));
  const view=model.bufferViews.length;
  model.bufferViews.push({buffer:0,byteOffset:offset,byteLength:buf.length,target});
  offset+=buf.length;buffers.push(buf);
  const id=model.accessors.length;
  model.accessors.push({bufferView:view,componentType,count,type,...(min?{min,max}:{})});
  return id;
 }
 for(const item of work){
  const {outputId,meshIndex}=item;
  beforeVertices+=item.n;
  const g=optimize?optimizeBakeGeometry(item.g):item.g,n=g.positions.length/3;
  const groups=optimize?new Map():item.groups;
  if(optimize)for(let t=0;t<g.indices.length/3;t++){
   const slot=g.triangleMaterialSlots?.[t]??0;
   if(!groups.has(slot))groups.set(slot,[]);
   groups.get(slot).push(g.indices[t*3],g.indices[t*3+1],g.indices[t*3+2]);
  }
  vertexBytesSaved+=(item.n-n)*(g.tangents?48:32);
  if(g.tangents)tangentVertices+=n;
  afterVertices+=n;outputTriangles+=g.indices.length/3;primitives+=groups.size;
  outputStats.push({outputId,mesh:model.meshes[meshIndex].name,beforeVertices:item.n,vertices:n,triangles:g.indices.length/3,primitives:groups.size});
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  const pos=g.positions.map((v,i)=>{const f=Math.fround(v),k=i%3;min[k]=Math.min(min[k],f);max[k]=Math.max(max[k],f);return f;});
  const normals=[];
  for(let i=0;i<n;i++){
   const x=g.normals[i*3],y=g.normals[i*3+1],z=g.normals[i*3+2],l=Math.hypot(x,y,z);
   if(l<1e-10)throw Error('Bake contains degenerate normal.');
   normals.push(x/l,y/l,z/l);
  }
  // glTF and Creator both use right-handed, Y-up geometry; UV V is converted
  // for glTF's top-origin convention. Native round-trip acceptance is separate.
  const uv=g.uvs.map((v,i)=>i%2?1-v:v);
  const attributes={POSITION:accessor(pos,5126,'VEC3',n,34962,min,max),
   NORMAL:accessor(normals,5126,'VEC3',n,34962),TEXCOORD_0:accessor(uv,5126,'VEC2',n,34962)};
  // Existing export V reflection reverses the bitangent; preserve tangent XYZ
  // and negate handedness W to describe the exported UV basis.
  if(g.tangents)attributes.TANGENT=accessor(g.tangents.map((v,i)=>i%4===3?-v:v),5126,'VEC4',n,34962);
  for(const slot of [...groups.keys()].sort((a,b)=>a-b)){
   const list=groups.get(slot),material=materialIds.get(outputId+':'+slot);
   model.meshes[meshIndex].primitives.push({attributes,indices:accessor(list,5123,'SCALAR',list.length,34963),material,mode:4});
  }
 }
 if(offset>(chunked?MAX_CHUNK_BYTES:MAX_BYTES))throw Error('Bake binary exceeds byte budget.');
 // Geometry budget remains separate from the bounded embedded PNG budget.
 const geometryBytes=offset;
 if(atlases){
  model.images=[];model.textures=[];
  // No mip filtering: atlas gutter is bounded, and no mip chain is baked.
  model.samplers=[{magFilter:9729,minFilter:9729,wrapS:33071,wrapT:33071}];
  for(const atlas of atlases){
   const outputId=atlas.report.outputId,base=model.textures.length;
   for(const {channel,content} of atlas.files){
   const pad=(4-offset%4)%4;
   if(pad){buffers.push(Buffer.alloc(pad));offset+=pad;}
   const bufferView=model.bufferViews.length;
   model.bufferViews.push({buffer:0,byteOffset:offset,byteLength:content.length});
   const source=model.images.length;
   const name=atlases.length===1?channel:outputId+'_'+channel;
   model.images.push({name,mimeType:'image/png',bufferView});
   model.textures.push({name,sampler:0,source});
   offset+=content.length;buffers.push(content);
   if(offset>MAX_FILE_BYTES)throw Error('Embedded PBR GLB exceeds 24 MiB file budget.');
  }
  // Exact output ID and logical slot, never a name prefix.
  const entry=prepared.find(p=>p.outputId===outputId);
  for(const slot of entry.groups.keys()){
   const material=model.materials[materialIds.get(outputId+':'+slot)];
   material.pbrMetallicRoughness={baseColorFactor:[1,1,1,1],baseColorTexture:{index:base,texCoord:0},
    metallicFactor:1,roughnessFactor:1,metallicRoughnessTexture:{index:base+2,texCoord:0}};
   material.normalTexture={index:base+1,texCoord:0,scale:1};
   material.occlusionTexture={index:base+2,texCoord:0,strength:1};
   material.emissiveTexture={index:base+3,texCoord:0};material.emissiveFactor=[1,1,1];
   material.alphaMode='OPAQUE';material.doubleSided=false;
  }
  }
 }
 const binary=Buffer.concat(buffers);
 const report={format,optimize,chunked,input:inputStats,beforeVertices,vertices:afterVertices,
  removedVertices:beforeVertices-afterVertices,triangles:outputTriangles,meshCount:model.meshes.length,primitives,materialCount:model.materials.length,
  binaryBytes:offset,vertexBytesSaved,...(tangentVertices?{tangentVertices}:{}),outputs:outputStats,
  ...(atlases&&lodLevel?{lodLevel,atlasPolicy:'per-lod'}:{}),
  ...(atlases?{embeddedPbr:true,geometryBytes,embeddedTextureBytes:atlases.reduce((n,a)=>n+a.report.fileBytes,0),textureCount:atlases.length*4,
   ...(atlases.length===1?{textureReport:atlases[0].report}:{textureReports:atlases.map(a=>a.report)})}:{})};
 model.buffers.push({byteLength:offset,...(format==='gltf'?{uri:'data:application/octet-stream;base64,'+binary.toString('base64')}:{})});
 // glTF extras are informational, not used to render or import the model.
 if(optimize||format==='glb')model.extras={cocosSplinesBake:report};
 let content;
 if(format==='glb'){
  const json=Buffer.from(JSON.stringify(model),'utf8'),jsonPad=(4-json.length%4)%4,binPad=(4-binary.length%4)%4;
  const total=12+8+json.length+jsonPad+8+binary.length+binPad;
  if(atlases&&total>MAX_FILE_BYTES)throw Error('Embedded PBR GLB exceeds 24 MiB file budget.');
  const header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(total,8);
  header.writeUInt32LE(json.length+jsonPad,12);header.writeUInt32LE(0x4e4f534a,16);
  const binHeader=Buffer.alloc(8);binHeader.writeUInt32LE(binary.length+binPad,0);binHeader.writeUInt32LE(0x004e4942,4);
  content=Buffer.concat([header,json,Buffer.alloc(jsonPad,0x20),binHeader,binary,Buffer.alloc(binPad)]);
 }else content=JSON.stringify(model,null,2)+'\n';
 return {content,report:{...report,fileBytes:Buffer.byteLength(content)}};
}
/** A single detached PBR snapshot drives both atlas and full-resolution mesh. */
function buildPbrGlb(snapshot,options){
 const settings=validateTextureOptions(options);
 if(settings.mode!=='pbrGlb')throw Error('Invalid embedded PBR GLB options.');
 if(settings.lodPack)throw Error('Use buildPbrLodPackage for all levels.');
 const {chunkTriangles,optimize,lodLevel=0,...textureSettings}=settings;
 if((snapshot?.lodLevel??0)!==lodLevel)throw Error('PBR snapshot LOD level does not match requested export.');
 const atlas=buildPbrTextureSet(snapshot,{...textureSettings,mode:'pbrGltfAtlas'});
 const o=snapshot.outputs[0];
 // Destination frames are the same Float32 stream used by normal baking.
 // No second graph evaluation, no tangent regeneration after UV reflection.
 const geometry={...o.geometry,tangents:o.destinationTangents};
 return encodeModel({outputs:[{outputId:o.outputId,geometry}]},{format:'glb',chunkTriangles,optimize,lodLevel},[atlas]);
}
/** All-output export: independent UV domains, one binary and global budgets. */
function buildAllPbrGlb(snapshot,options){
 const settings=validateTextureOptions(options),outputs=snapshot?.outputs;
 if(settings.mode!=='pbrGlbAll'||!Array.isArray(outputs)||outputs.length<1||outputs.length>4)
  throw Error('Invalid all-output PBR snapshot/options.');
 if(settings.lodPack)throw Error('Use buildPbrLodPackage for all levels.');
 const {chunkTriangles,optimize,lodLevel=0,...textureSettings}=settings;
 if((snapshot?.lodLevel??0)!==lodLevel)throw Error('PBR snapshot LOD level does not match requested export.');
 const ids=new Set();let vertices=0,indices=0,groups=0;
 for(const o of Array.from(outputs)){
  if(!o||typeof o.outputId!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(o.outputId)||ids.has(o.outputId))
   throw Error('Invalid or duplicate PBR output ID.');
  ids.add(o.outputId);
  const g=o.geometry;
  if(!g||!Array.isArray(g.positions)||!Array.isArray(g.indices))throw Error('Missing PBR output geometry.');
  vertices+=g.positions.length/3;indices+=g.indices.length;
  groups+=new Set(g.triangleMaterialSlots??[0]).size;
  if(vertices>MAX_VERTICES||indices>MAX_INDICES||groups>4)throw Error('All-output PBR exceeds geometry/material budget.');
 }
 const atlases=[];let bytes=0;
 for(const o of outputs){
  const atlas=buildPbrTextureSet({outputs:[o]},{...textureSettings,outputId:o.outputId,mode:'pbrGltfAtlas'});
  bytes+=atlas.report.fileBytes;
  if(bytes>MAX_FILE_BYTES)throw Error('Embedded PBR GLB exceeds 24 MiB file budget.');
  atlases.push(atlas);
 }
 return encodeModel({outputs:outputs.map(o=>({outputId:o.outputId,geometry:{...o.geometry,tangents:o.destinationTangents}}))},{format:'glb',chunkTriangles,optimize,lodLevel},atlases);
}
const MAX_LOD_PACKAGE_BYTES=48*1024*1024;
/** Material samplers belong to LOD0. Reduced snapshots supply geometry
 * and their own tangents only. Encode each level independently. */
function buildPbrLodPackage(snapshot,options){
 const settings=validateTextureOptions(options),levels=snapshot?.levels;
 if(!settings.lodPack||!Array.isArray(levels)||levels.length!==3||
    Array.from(levels).some((s,i)=>s?.lodLevel!==i||!Array.isArray(s.outputs)||s.outputs.length<1||s.outputs.length>4))
  throw Error('Invalid PBR LOD package snapshot/options.');
 const base=levels[0].outputs,ids=base.map(o=>o?.outputId);
 if(settings.mode==='pbrGlb'&&(ids.length!==1||ids[0]!==settings.outputId))throw Error('LOD package output mismatch.');
 const groups=o=>JSON.stringify([...new Set(o.geometry.triangleMaterialSlots??[0])].sort((a,b)=>a-b));
 for(const s of levels){
  if(s.outputs.length!==base.length)throw Error('LOD package output layout mismatch.');
  for(let i=0;i<base.length;i++){
   const o=s.outputs[i];
   if(!o||o.outputId!==ids[i]||!o.geometry||!base[i]?.geometry||groups(o)!==groups(base[i]))
    throw Error('LOD package output/material layout mismatch.');
   if(s.lodLevel&&Object.keys(o).some(k=>!['outputId','geometry','sourceTangents','destinationTangents'].includes(k)))
    throw Error('Reduced LOD snapshot must not override material descriptors.');
  }
 }
 const {lodPack,...single}=settings,build=settings.mode==='pbrGlbAll'?buildAllPbrGlb:buildPbrGlb;
 const files=[];let fileBytes=0;
 for(const s of levels){
  const outputs=s.outputs.map((o,i)=>({...base[i],geometry:o.geometry,sourceTangents:o.sourceTangents,destinationTangents:o.destinationTangents}));
  const result=build({outputs,lodLevel:s.lodLevel},{...single,lodLevel:s.lodLevel});
  fileBytes+=result.content.length;
  if(fileBytes>MAX_LOD_PACKAGE_BYTES)throw Error('PBR LOD package exceeds 48 MiB combined file budget.');
  files.push({lodLevel:s.lodLevel,...result});
 }
 const sealed=sealLodPackage(files,snapshot.sourceProof);
 return {files:sealed.files,report:{atlasPolicy:'per-lod',outputIds:ids,fileBytes:sealed.fileBytes,packageId:sealed.packageId,payloadDigests:sealed.payloadDigests,...(sealed.source?{source:sealed.source}:{}),
  levels:sealed.files.map(f=>({...f.report,lodLevel:f.lodLevel}))}};
}
function encodeBakedGltf(snapshot,options={}){return buildBakedModel(snapshot,{...options,format:'gltf'}).content;}
function validateMeshDestination(file,assetsRoot,filesystem){
 if(typeof file!=='string'||!path.isAbsolute(file)||!['.gltf','.glb'].includes(path.extname(file).toLowerCase())||
    typeof assetsRoot!=='string'||!path.isAbsolute(assetsRoot))throw Error('Bake requires a new .gltf or .glb inside Project/assets.');
 const root=path.resolve(assetsRoot),target=path.resolve(file),rel=path.relative(root,target);
 if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Bake destination must be inside Project/assets.');

 let cursor=root;
 for(const segment of ['',...rel.split(path.sep).slice(0,-1)]){
  cursor=path.join(cursor,segment);
  const info=filesystem.lstatSync(cursor);
  if(!info.isDirectory()||info.isSymbolicLink())throw Error('Bake requires existing real asset directories.');
 }
 // lstat catches dangling .meta symlinks as well as ordinary files.
 try{filesystem.lstatSync(target+'.meta');throw Error('Bake destination already has a .meta file.');}catch(e){if(e?.code!=='ENOENT')throw e;}
 return {target,assetUrl:'db://assets/'+rel.split(path.sep).join('/')};
}
function validateMeshContent(file,content){
 const isGlb=path.extname(file).toLowerCase()==='.glb';
 if((isGlb?!Buffer.isBuffer(content):typeof content!=='string')||Buffer.byteLength(content)>MAX_FILE_BYTES)throw Error('Invalid Bake content type or size.');
 if(isGlb&&(content.length<20||content.readUInt32LE(0)!==0x46546c67||content.readUInt32LE(4)!==2||content.readUInt32LE(8)!==content.length))throw Error('Invalid GLB header.');
}
function writeNewBakedMesh(file,assetsRoot,content,{filesystem=fs}={}){
 const {target,assetUrl}=validateMeshDestination(file,assetsRoot,filesystem);
 validateMeshContent(target,content);
 let fd;
 try{
  fd=filesystem.openSync(target,'wx',0o644);
  filesystem.writeFileSync(fd,content);
  return {assetUrl,bytes:Buffer.byteLength(content)};
 }catch(e){if(fd!==undefined)try{filesystem.unlinkSync(target);}catch{}throw e;}
 finally{if(fd!==undefined)filesystem.closeSync(fd);}
}
/** Chosen path is LOD0. Check siblings and .meta before capture and write. */
function preflightPbrLodPackage(lod0Path,assetsRoot,{filesystem=fs}={}){
 if(typeof lod0Path!=='string'||!lod0Path.endsWith('_LOD0.glb'))
  throw Error('PBR LOD package destination must end in _LOD0.glb.');
 const stem=lod0Path.slice(0,-'_LOD0.glb'.length);
 return [0,1,2].map(lodLevel=>{
  const t=validateMeshDestination(stem+'_LOD'+lodLevel+'.glb',assetsRoot,filesystem);
  try{filesystem.lstatSync(t.target);throw Error('LOD package destination already exists: '+t.target);}
  catch(e){if(e?.code!=='ENOENT')throw e;}
  return {...t,lodLevel};
 });
}
/** Exclusive reservation of three paths, guarded rollback. Not crash-atomic. */
function writeNewPbrLodPackage(lod0Path,assetsRoot,files,{filesystem=fs}={}){
 if(!Array.isArray(files)||files.length!==3||Array.from(files).some((f,i)=>f?.lodLevel!==i||!Buffer.isBuffer(f.content)))
  throw Error('Expected three ordered LOD GLBs.');
 const targets=preflightPbrLodPackage(lod0Path,assetsRoot,{filesystem}).map((t,i)=>({...t,content:files[i].content}));
 let total=0;
 for(const t of targets){validateMeshContent(t.target,t.content);total+=t.content.length;}
 if(total>MAX_LOD_PACKAGE_BYTES)throw Error('PBR LOD package exceeds 48 MiB combined file budget.');
 verifyLodProvenance(targets.map(t=>inspectLodProvenance(t.content,t.lodLevel)));
 const opened=[];
 try{
  for(const t of targets){
   const fd=filesystem.openSync(t.target,'wx',0o644),record={...t,fd,identity:null};
   opened.push(record);record.identity=filesystem.fstatSync(fd);
  }
  for(const t of opened)filesystem.writeFileSync(t.fd,t.content);
  for(const t of opened){filesystem.closeSync(t.fd);t.fd=undefined;}
  return targets.map(t=>({lodLevel:t.lodLevel,assetUrl:t.assetUrl,bytes:t.content.length}));
 }catch(error){
  const failures=[];
  for(const t of opened){
   if(t.fd!==undefined)try{filesystem.closeSync(t.fd);}catch{failures.push(t.target);}
   try{
    const now=filesystem.lstatSync(t.target);
    if(!t.identity||now.dev!==t.identity.dev||now.ino!==t.identity.ino)throw Error('Destination ownership changed.');
    filesystem.unlinkSync(t.target);
   }catch(e){if(e?.code!=='ENOENT')failures.push(t.target);}
  }
  if(failures.length)throw Error(String(error?.message||error)+'; rollback incomplete: '+[...new Set(failures)].join(', '));
  throw error;
 }
}
module.exports={encodeBakedGltf,buildBakedModel,buildPbrGlb,buildAllPbrGlb,buildPbrLodPackage,preflightPbrLodPackage,writeNewPbrLodPackage,writeNewBakedMesh};
