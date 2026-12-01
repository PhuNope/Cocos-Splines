'use strict';
/** Bounded imported PBR LOD setup. No native serializer or guessed subasset IDs.
 * This module is shared by the main and scene processes. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {inspectLodProvenance,verifyLodProvenance}=require('./SplinePbrLodProvenance');
const {decodeSourcePng}=require('./SplineGeometryTexturePngDecode');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFAB=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@[0-9a-f]{5,32}$/i;
const RATIOS=Object.freeze([.6,.25,0]);
const MAX_BYTES=24*1024*1024,MAX_TOTAL=48*1024*1024;
function inspectGlb(bytes,level){
 if(bytes.length<28||bytes.length>MAX_BYTES||bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||
    bytes.readUInt32LE(8)!==bytes.length||bytes.readUInt32LE(16)!==0x4e4f534a)throw Error('Invalid LOD GLB header.');
 const size=bytes.readUInt32LE(12),end=20+size;
 if(!size||size%4||end+8>bytes.length||bytes.readUInt32LE(end+4)!==0x004e4942||
    end+8+bytes.readUInt32LE(end)!==bytes.length)throw Error('Invalid LOD GLB chunks.');
 const model=JSON.parse(bytes.subarray(20,end).toString('utf8')),r=model.extras?.cocosSplinesBake;
 if(model.asset?.generator!=='Cocos Splines V2 Mesh Bake'||r?.embeddedPbr!==true||(r.lodLevel??0)!==level||
    !Number.isInteger(r.triangles)||r.triangles<1||!Array.isArray(r.outputs)||!r.outputs.length||
    !Array.isArray(model.materials)||!model.materials.length||model.materials.length>4||
    !Array.isArray(model.images)||model.images.length!==r.textureCount||model.images.some(i=>i.mimeType!=='image/png'||i.uri!==undefined))
  throw Error('Choose a Cocos Splines embedded PBR GLB for LOD'+level+'.');
 const outputIds=[...new Set(r.outputs.map(o=>o.outputId))];
 if(outputIds.length<1||outputIds.length>4||outputIds.some(id=>typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(id))||
    model.images.length!==outputIds.length*4||model.materials.some(m=>typeof m.name!=='string'))
  throw Error('Invalid PBR LOD output layout.');
 return {triangles:r.triangles,outputIds,materialNames:model.materials.map(m=>m.name),meshCount:r.meshCount};
}
// Compare a multiset of mesh-local, unoriented triangle positions. Exact
// Float32 values (normalize signed zero); ignores vertex/triangle ordering,
// chunk boundaries and unused vertices. Deliberately not a shading proof.
const MAX_PROOF_TRIANGLES=524288,MAX_PROOF_VERTICES=1048576,HEX=/^[0-9a-f]{64}$/;
function positionProofBuilder({attributes=false,flipV=false,tangentFrame=false}={}){
 if(tangentFrame&&!attributes)throw Error('Tangent frame proof requires UV/normal attributes.');
 const records=[],scratch=Buffer.alloc(tangentFrame?48:attributes?32:12),maxTriangles=tangentFrame?65536:attributes?131072:MAX_PROOF_TRIANGLES;
 const write=(v,k)=>{
  if(!Number.isFinite(v)||!Number.isFinite(Math.fround(v)))throw Error('Invalid LOD proof attribute value.');
  const rounded=Math.fround(v);scratch.writeFloatLE(rounded===0?0:rounded,k*4);
 };
 let vertices=0;
 return {
  add(positions,indices,normals,uvs,tangents){
   const n=positions?.length/3;
   if(!Number.isInteger(n)||n<3||n>65536||!Number.isInteger(indices?.length)||indices.length<3||indices.length%3||
      vertices+n>MAX_PROOF_VERTICES||records.length+indices.length/3>maxTriangles)
    throw Error('LOD position proof exceeds geometry budget or has invalid streams.');
   if(attributes&&(normals?.length!==n*3||uvs?.length!==n*2))throw Error('Invalid LOD UV/normal stream length.');
   if(tangentFrame&&tangents?.length!==n*4)throw Error('Invalid LOD tangent stream length.');
   vertices+=n;
   const keys=new Array(n);
   for(let i=0;i<n;i++){
    for(let k=0;k<3;k++)write(positions[3*i+k],k);
    if(attributes){
     for(let k=0;k<3;k++)write(normals[3*i+k],3+k);
     write(uvs[2*i],6);write(flipV?1-uvs[2*i+1]:uvs[2*i+1],7);
    }
    if(tangentFrame){
     for(let k=0;k<3;k++)write(tangents[4*i+k],8+k);
     const w=tangents[4*i+3];
     if(w!==1&&w!==-1)throw Error('Invalid LOD tangent handedness; expected +1 or -1.');
     write(flipV?-w:w,11);
    }
    keys[i]=scratch.toString('hex');
   }
   for(let i=0;i<indices.length;i+=3){
    const corners=[];
    for(let k=0;k<3;k++){
     const index=indices[i+k];
     if(!Number.isInteger(index)||index<0||index>=n)throw Error('Invalid LOD position proof index.');
     corners.push(keys[index]);
    }
    if(tangentFrame){
     // Canonicalize cyclic rotations only: reversed winding stays distinct.
     const [a,b,c]=corners,r0=a+b+c,r1=b+c+a,r2=c+a+b;
     records.push(r0<=r1&&r0<=r2?r0:r1<=r2?r1:r2);
    }else records.push(corners.sort().join(''));
   }
  },
  finish(){
   if(!records.length)throw Error('Empty LOD position proof.');
   const h=crypto.createHash('sha256').update(tangentFrame?'CocosSplines/LOD-oriented-tangent-frame/v1\0':attributes?'CocosSplines/LOD-local-triangle-position-normal-uv/v1\0':'CocosSplines/LOD-local-triangle-positions/v1\0');
   for(const record of records.sort())h.update(record,'hex');
   return h.digest('hex');
  }
 };
}
const CHANNELS=['albedo','normal','orm','emissive'];
const MATERIAL_NAME=/^[A-Za-z][A-Za-z0-9_-]{0,39}_group_[0-3]$/;
const TEXTURE_NAME=/^[A-Za-z][A-Za-z0-9_-]{0,49}$/;
function materialLayout(model){
 if(!Array.isArray(model.materials)||model.materials.length<1||model.materials.length>4)throw Error('Invalid LOD material proof layout.');
 const names=new Set(),imageNames=new Map();
 return model.materials.map(m=>{
  if(!MATERIAL_NAME.test(m?.name||'')||names.has(m.name))throw Error('Invalid or duplicate LOD material name.');
  names.add(m.name);
  const p=m.pbrMetallicRoughness;
  const refs=[p?.baseColorTexture,m.normalTexture,p?.metallicRoughnessTexture,m.emissiveTexture];
  if(m.occlusionTexture?.index!==refs[2]?.index||m.occlusionTexture?.texCoord!==0)throw Error('Expected shared LOD ORM/occlusion image.');
  const channels=Object.fromEntries(refs.map((r,i)=>{
   const t=Number.isInteger(r?.index)?model.textures?.[r.index]:null;
   const image=Number.isInteger(t?.source)?model.images?.[t.source]:null;
   if(r?.texCoord!==0||!image||image.mimeType!=='image/png'||!TEXTURE_NAME.test(t.name||'')||t.name!==image.name||
      (imageNames.has(image.name)&&imageNames.get(image.name)!==t.source))throw Error('Invalid LOD material texture layout.');
   imageNames.set(image.name,t.source);return [CHANNELS[i],image.name];
  }));
  if(new Set(Object.values(channels)).size!==4)throw Error('LOD material needs four distinct texture channels.');
  return {name:m.name,channels};
 });
}
// Exact decoded RGBA8, not PNG encoding identity. The exporter emits a
// single linear/clamp/no-mip sampler. Refuse anything outside that contract.
const MAX_LOD_TEXTURE_PIXELS=16*1024*1024;
function rgbaDigest(width,height,pixels){
 return crypto.createHash('sha256').update('CocosSplines/LOD-rgba8/v1\0'+width+'x'+height+'\0').update(pixels).digest('hex');
}
// Diagnostic-only alternative row/column order digests. Never accepted
// by strict verification. One reusable image-sized scratch buffer.
function textureOrientationDigests(w,h,pixels){
 const scratch=Buffer.alloc(w*h*4),out={};
 for(const [name,flipX,flipY] of [['flipU',true,false],['flipV',false,true],['rotate180',true,true]]){
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const src=((flipY?h-1-y:y)*w+(flipX?w-1-x:x))*4,dst=(y*w+x)*4;
   scratch[dst]=pixels[src];scratch[dst+1]=pixels[src+1];scratch[dst+2]=pixels[src+2];scratch[dst+3]=pixels[src+3];
  }
  out[name]=rgbaDigest(w,h,scratch);
 }
 return out;
}
function glbTextureProof(model,bin,materials,diagnoseOrientation=false){
 const names=new Set(materials.flatMap(m=>Object.values(m.channels)));
 if(names.size<4||names.size>16||model.images?.length!==names.size||model.textures?.length!==names.size)
  throw Error('Invalid LOD texture proof layout.');
 const result=[];let pixels=0;
 for(const name of names){
  const textures=model.textures.filter(t=>t?.name===name);
  const t=textures[0],image=Number.isInteger(t?.source)?model.images[t.source]:null;
  const sampler=Number.isInteger(t?.sampler)?model.samplers?.[t.sampler]:null;
  if(textures.length!==1||image?.name!==name||image.mimeType!=='image/png'||image.uri!==undefined||
     sampler?.magFilter!==9729||sampler?.minFilter!==9729||sampler?.wrapS!==33071||sampler?.wrapT!==33071)
   throw Error('Unsupported GLB LOD texture/sampler contract: '+name+'.');
  const v=Number.isInteger(image.bufferView)?model.bufferViews?.[image.bufferView]:null;
  if(!v||v.buffer!==0||v.byteStride!==undefined||!Number.isInteger(v.byteOffset??0)||(v.byteOffset??0)<0||
     !Number.isInteger(v.byteLength)||v.byteLength<1||(v.byteOffset??0)+v.byteLength>bin.length)
   throw Error('Invalid embedded LOD PNG buffer view.');
  const start=v.byteOffset??0,decoded=decodeSourcePng(bin.subarray(start,start+v.byteLength),{maxPixels:Math.min(1024*1024,MAX_LOD_TEXTURE_PIXELS-pixels)});
  if(decoded.width>1024||decoded.height>1024)throw Error('LOD texture dimensions exceed 1024.');
  pixels+=decoded.width*decoded.height;
  result.push({name,width:decoded.width,height:decoded.height,digest:rgbaDigest(decoded.width,decoded.height,decoded.pixels),...(diagnoseOrientation?{orientationDigests:textureOrientationDigests(decoded.width,decoded.height,decoded.pixels)}:{})});
 }
 return result;
}
function verifyImportedTexture(texture,expected,cc,stage=()=>{}){
 stage('texture-format');
 const image=texture.image,format=cc.gfx?.Format?.RGBA8,filter=cc.gfx?.Filter,address=cc.gfx?.Address;
 if(!expected||format===undefined||!cc.ImageAsset||!(image instanceof cc.ImageAsset)||image.isValid===false||
    image.isCompressed===true||image.format!==format||typeof texture.getPixelFormat!=='function'||texture.getPixelFormat()!==format)
  throw Error('LOD texture pixel verification requires uncompressed RGBA8 ImageAsset: '+texture.name+'.');
 stage('texture-dimensions');
 if(texture.width!==expected.width||texture.height!==expected.height||image.width!==expected.width||image.height!==expected.height)
  throw Error('LOD texture dimensions differ: '+texture.name+'.');
 stage('texture-pixels');
 const data=image.data;
 if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.byteLength!==expected.width*expected.height*4)
  throw Error('LOD texture CPU RGBA8 bytes unavailable: '+texture.name+'.');
 if(rgbaDigest(expected.width,expected.height,Buffer.from(data.buffer,data.byteOffset,data.byteLength))!==expected.digest)
  throw Error('LOD texture pixel content differs: '+texture.name+'.');
 stage('texture-sampler');
 const s=typeof texture.getSamplerInfo==='function'?texture.getSamplerInfo():null;
 if(!s||filter?.LINEAR===undefined||filter?.NONE===undefined||address?.CLAMP===undefined||
    s.minFilter!==filter.LINEAR||s.magFilter!==filter.LINEAR||s.mipFilter!==filter.NONE||
    s.addressU!==address.CLAMP||s.addressV!==address.CLAMP||s.maxAnisotropy!==0||
    texture.mipmapLevel!==1||!Array.isArray(texture.mipmaps)||texture.mipmaps.length!==1||texture.mipmaps[0]!==image)
  throw Error('LOD texture sampler or mipmap state differs: '+texture.name+'.');
}
function glbPositionProof(bytes,expectedTriangles,verifyAttributes=false,verifyTangentFrame=false,verifyMaterials=false,verifyTextures=false,diagnoseOrientation=false){
 // Called only after inspectGlb and provenance checks; restrict to the
 // tightly packed, uncompressed accessor layout emitted by our exporter.
 const end=20+bytes.readUInt32LE(12),model=JSON.parse(bytes.subarray(20,end).toString('utf8')),bin=bytes.subarray(end+8);
 // Current exporter writes identity node transforms and one reference to
 // each mesh. Reject other layouts rather than compare local geometry as world geometry.
 if(!Array.isArray(model.nodes)||!model.nodes.length||model.nodes.length>129||
    model.nodes.some(n=>!n||['matrix','translation','rotation','scale'].some(k=>Object.hasOwn(n,k))))
  throw Error('Strict LOD proof requires exporter identity node transforms.');
 const proof=positionProofBuilder(),raw=verifyAttributes?positionProofBuilder({attributes:true}):null,flipped=verifyAttributes?positionProofBuilder({attributes:true,flipV:true}):null;
 const frameRaw=verifyTangentFrame?positionProofBuilder({attributes:true,tangentFrame:true}):null,frameFlipped=verifyTangentFrame?positionProofBuilder({attributes:true,tangentFrame:true,flipV:true}):null;
 const materials=verifyMaterials?materialLayout(model).map(m=>({...m,raw:positionProofBuilder({attributes:true,tangentFrame:true}),flippedV:positionProofBuilder({attributes:true,tangentFrame:true,flipV:true})})):null;
 if(verifyTangentFrame&&expectedTriangles>65536)throw Error('LOD tangent frame proof exceeds 65536 triangles per level.');
 function read(id,type,componentType,width,limit){
  const a=Number.isInteger(id)?model.accessors?.[id]:null,v=a&&model.bufferViews?.[a.bufferView];
  const size=componentType===5126?4:2,offset=(v?.byteOffset??0)+(a?.byteOffset??0);
  if(!a||!v||a.type!==type||a.componentType!==componentType||a.sparse!==undefined||a.normalized===true||
     v.buffer!==0||v.byteStride!==undefined||!Number.isInteger(a.count)||a.count<1||a.count>limit||
     !Number.isInteger(v.byteOffset??0)||(v.byteOffset??0)<0||!Number.isInteger(v.byteLength)||v.byteLength<0||
     !Number.isInteger(a.byteOffset??0)||(a.byteOffset??0)<0||offset%size||
     (a.byteOffset??0)+a.count*width*size>v.byteLength||(v.byteOffset??0)+v.byteLength>bin.length)
   throw Error('Unsupported LOD position proof accessor.');
  const result=componentType===5126?new Float32Array(a.count*width):new Uint16Array(a.count*width);
  for(let i=0;i<result.length;i++)result[i]=componentType===5126?bin.readFloatLE(offset+i*size):bin.readUInt16LE(offset+i*size);
  return result;
 }
 let triangles=0;
 if(!Array.isArray(model.meshes)||!model.meshes.length||model.meshes.length>128)throw Error('Invalid LOD proof mesh layout.');
 for(const m of model.meshes){
  if(!Array.isArray(m.primitives)||!m.primitives.length||m.primitives.length>4)throw Error('Invalid LOD proof primitive layout.');
  for(const p of m.primitives){
   if(p.mode!==4)throw Error('LOD position proof requires indexed triangles.');
   const positions=read(p.attributes?.POSITION,'VEC3',5126,3,65536);
   const indices=read(p.indices,'SCALAR',5123,1,MAX_PROOF_TRIANGLES*3);
   proof.add(positions,indices);triangles+=indices.length/3;
   if(raw){
    const normals=read(p.attributes?.NORMAL,'VEC3',5126,3,65536);
    const uv=read(p.attributes?.TEXCOORD_0,'VEC2',5126,2,65536);
    raw.add(positions,indices,normals,uv);flipped.add(positions,indices,normals,uv);
    if(frameRaw){
     const tangent=read(p.attributes?.TANGENT,'VEC4',5126,4,65536);
     frameRaw.add(positions,indices,normals,uv,tangent);frameFlipped.add(positions,indices,normals,uv,tangent);
     if(materials){const m=Number.isInteger(p.material)?materials[p.material]:null;if(!m)throw Error('Invalid GLB material index.');m.raw.add(positions,indices,normals,uv,tangent);m.flippedV.add(positions,indices,normals,uv,tangent);}
    }
   }
  }
 }
 if(triangles!==expectedTriangles)throw Error('GLB position proof triangle count disagrees with export.');
 return {positionProof:proof.finish(),...(raw?{attributeProof:{raw:raw.finish(),flippedV:flipped.finish()}}:{}),
  ...(frameRaw?{tangentFrameProof:{raw:frameRaw.finish(),flippedV:frameFlipped.finish()}}:{}),
  ...(materials?{materialProof:materials.map(m=>({name:m.name,channels:m.channels,raw:m.raw.finish(),flippedV:m.flippedV.finish()}))}:{}),
  ...(verifyTextures?{textureProof:glbTextureProof(model,bin,materials,diagnoseOrientation)}:{})};
}
function addImportedPositions(proof,mesh,index,cc,attributes,frame,materialFrame){
 const name=cc.gfx?.AttributeName?.ATTR_POSITION,format=cc.gfx?.Format?.RGB32F;
 if(mesh.allowDataAccess!==true||name===undefined||format===undefined||typeof mesh.readAttribute!=='function'||
    typeof mesh.readAttributeFormat!=='function'||typeof mesh.readIndices!=='function'||
    mesh.readAttributeFormat(index,name)!==format)
  throw Error('LOD position verification requires CPU-readable RGB32F positions (Allow Data Access).');
 const positions=mesh.readAttribute(index,name),indices=mesh.readIndices(index);
 if(!(positions instanceof Float32Array)||!(indices instanceof Uint8Array||indices instanceof Uint16Array||indices instanceof Uint32Array))
  throw Error('Cannot read imported LOD position/index streams.');
 if(indices.length!==mesh.struct.primitives[index].indexView.count)throw Error('Imported LOD index stream count changed.');
 proof.add(positions,indices);
 if(attributes){
  function read(name,format,label='UV/normal'){
   if(name===undefined||format===undefined||mesh.readAttributeFormat(index,name)!==format)
    throw Error('LOD '+label+' verification requires uncompressed Float32 attributes.');
   const data=mesh.readAttribute(index,name);
   if(!(data instanceof Float32Array))throw Error('Cannot read imported LOD '+label+' stream.');
   return data;
  }
  const normals=read(cc.gfx?.AttributeName?.ATTR_NORMAL,cc.gfx?.Format?.RGB32F);
  const uv=read(cc.gfx?.AttributeName?.ATTR_TEX_COORD,cc.gfx?.Format?.RG32F);
  attributes.add(positions,indices,normals,uv);
  if(frame){const tangent=read(cc.gfx?.AttributeName?.ATTR_TANGENT,cc.gfx?.Format?.RGBA32F,'tangent');frame.add(positions,indices,normals,uv,tangent);if(materialFrame)materialFrame.add(positions,indices,normals,uv,tangent);}
 }
}
function readLodPackage(lod0Path,assetsRoot,{filesystem=fs,verifyPositions=false,verifyAttributes=false,verifyTangentFrame=false,verifyMaterials=false,verifyTextures=false,diagnoseOrientation=false}={}){
 if(typeof lod0Path!=='string'||!path.isAbsolute(lod0Path)||!lod0Path.endsWith('_LOD0.glb')||
    typeof assetsRoot!=='string'||!path.isAbsolute(assetsRoot))throw Error('Choose a project Assets file ending _LOD0.glb.');
 const root=path.resolve(assetsRoot),stem=path.resolve(lod0Path).slice(0,-'_LOD0.glb'.length),rel=path.relative(root,stem);
 if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('LOD package must be inside Project/assets.');
 let cursor=root;
 for(const part of ['',...rel.split(path.sep).slice(0,-1)]){
  cursor=path.join(cursor,part);const stat=filesystem.lstatSync(cursor);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('LOD package requires real asset directories.');
 }
 let total=0;
 const files=[0,1,2].map(lodLevel=>{
  const file=stem+'_LOD'+lodLevel+'.glb',stat=filesystem.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>MAX_BYTES)throw Error('Invalid LOD GLB file.');
  total+=stat.size;if(total>MAX_TOTAL)throw Error('LOD package exceeds 48 MiB.');
  const bytes=filesystem.readFileSync(file);
  if(bytes.length!==stat.size)throw Error('LOD file changed during read.');
  const info=inspectGlb(bytes,lodLevel),provenance=inspectLodProvenance(bytes,lodLevel);
  return {lodLevel,assetUrl:'db://assets/'+path.relative(root,file).split(path.sep).join('/'),
   digest:crypto.createHash('sha256').update(bytes).digest('hex'),...info,provenance,
   ...((verifyPositions||verifyAttributes||verifyTangentFrame||verifyMaterials||verifyTextures)?glbPositionProof(bytes,info.triangles,verifyAttributes||verifyTangentFrame||verifyMaterials||verifyTextures,verifyTangentFrame||verifyMaterials||verifyTextures,verifyMaterials||verifyTextures,verifyTextures,diagnoseOrientation):{})};
 });
 const a=files[0],layout=f=>JSON.stringify([f.outputIds,f.materialNames]);
 if(files.some((f,i)=>layout(f)!==layout(a)||(i&&f.triangles>files[i-1].triangles)))throw Error('LOD package layout or triangle counts disagree.');
 const provenance=verifyLodProvenance(files.map(f=>f.provenance),{allowLegacy:true});
 const name=path.basename(stem)+' LOD Group';
 if(name.length>180)throw Error('LOD package name too long.');
 return {name,files,provenance};
}
async function resolveLodPrefabs(pack,{request,assertCurrent}){
 const prefabs=[],roots=new Set();
 for(const f of pack.files){
  await assertCurrent();
  const root=await request('asset-db','query-uuid',f.assetUrl);await assertCurrent();
  if(typeof root!=='string'||!UUID.test(root)||roots.has(root))throw Error('Import each LOD GLB into AssetDB first.');
  roots.add(root);
  const raw=await request('asset-db','query-asset-meta',root);await assertCurrent();
  const m=typeof raw==='string'?JSON.parse(raw):raw;
  if(m?.uuid!==root||m.importer!=='gltf'||m.imported!==true||!m.subMetas||typeof m.subMetas!=='object')throw Error('LOD GLB import not ready.');
  const scenes=Object.values(m.subMetas).filter(s=>s?.importer==='gltf-scene');
  if(scenes.length!==1||scenes[0].imported!==true||scenes[0].userData?.gltfIndex!==0||
     !PREFAB.test(scenes[0].uuid||'')||!scenes[0].uuid.startsWith(root+'@'))
   throw Error('Expected one imported glTF scene prefab per LOD.');
  const uuid=scenes[0].uuid,info=await request('asset-db','query-asset-info',uuid);await assertCurrent();
  if(info?.uuid!==uuid||info.type!=='cc.Prefab')throw Error('Imported LOD prefab is not ready.');
  prefabs.push({lodLevel:f.lodLevel,uuid,triangles:f.triangles});
 }
 return prefabs;
}
/** Re-resolve AssetDB identities at transaction boundaries. File hashes
 * alone cannot detect a changed imported prefab mapping. Never substitute
 * newly resolved references into an already confirmed setup. */
async function assertLodPrefabsCurrent(pack,expected,adapter){
 if(!Array.isArray(expected)||expected.length!==3||Array.from(expected).some((p,i)=>
    p?.lodLevel!==i||!PREFAB.test(p.uuid||'')||!Number.isInteger(p.triangles)||p.triangles<1))
  throw Error('Invalid confirmed LOD prefab mapping.');
 const current=await resolveLodPrefabs(pack,adapter);
 if(current.some((p,i)=>p.uuid!==expected[i].uuid||p.lodLevel!==expected[i].lodLevel||p.triangles!==expected[i].triangles))
  throw Error('Imported LOD prefab mapping changed during setup. Retry after AssetDB import completes.');
 return current;
}
const MATRIX_KEYS=Array.from({length:16},(_,i)=>'m'+String(i).padStart(2,'0'));
const finiteArray=(v,n)=>Array.isArray(v)&&v.length===n&&Array.from(v).every(Number.isFinite);
const matrixArray=m=>MATRIX_KEYS.map(k=>m[k]);
const nearMatrix=(a,b)=>finiteArray(a,16)&&finiteArray(b,16)&&a.every((v,i)=>Math.abs(v-b[i])<=1e-6*Math.max(1,Math.abs(v),Math.abs(b[i])));
function validAlignment(a){
 return a&&typeof a.sourceUuid==='string'&&a.sourceUuid.length>0&&a.sourceUuid.length<=128&&
  typeof a.componentUuid==='string'&&a.componentUuid.length>0&&a.componentUuid.length<=128&&
  finiteArray(a.position,3)&&finiteArray(a.rotation,4)&&finiteArray(a.scale,3)&&finiteArray(a.matrix,16)&&
  Math.abs(Math.hypot(...a.rotation)-1)<1e-5&&a.scale.every(v=>v>=1e-5&&v<=1e5);
}
/** Pure read, no transform setters on the source. Reject affine shear,
 * reflection and singular transforms rather than silently approximate them. */
function captureLodAlignment(node,cc){
 if(!node||node.isValid===false||node.activeInHierarchy===false)throw Error('Select an active Geometry Graph Renderer.');
 const matches=node.components.filter(c=>cc.js.getClassName(c)==='Splines.SplineGeometryGraphRenderer');
 if(matches.length!==1||matches[0].enabled===false||matches[0].isValid===false)throw Error('Select exactly one active Geometry Graph Renderer.');
 const p=node.worldPosition,q=node.worldRotation,s=node.worldScale;
 const value={sourceUuid:node.uuid,componentUuid:matches[0].uuid,position:[p.x,p.y,p.z],
  rotation:[q.x,q.y,q.z,q.w],scale:[s.x,s.y,s.z],matrix:matrixArray(node.worldMatrix)};
 if(!validAlignment(value))throw Error('LOD alignment requires finite non-singular positive world scale and unit rotation.');
 const rebuilt=matrixArray(cc.Mat4.fromRTS(new cc.Mat4(),q,p,s));
 if(!nearMatrix(rebuilt,value.matrix))throw Error('Source world transform contains shear or reflection; use Scene origin or remove shear.');
 return value;
}
function assertLodAlignment(scene,a,cc){
 if(!validAlignment(a))throw Error('Invalid LOD alignment.');
 const stack=[scene];let node=null;
 while(stack.length){const n=stack.pop();if(n.uuid===a.sourceUuid){node=n;break;}for(const child of n.children)stack.push(child);}
 const current=captureLodAlignment(node,cc);
 if(current.componentUuid!==a.componentUuid||!nearMatrix(current.matrix,a.matrix)||
    !current.position.every((v,i)=>v===a.position[i])||
    !current.rotation.every((v,i)=>v===a.rotation[i])||!current.scale.every((v,i)=>v===a.scale[i]))
  throw Error('Source renderer transform changed during LOD setup.');
 return current;
}
const validAttributeProof=p=>p&&typeof p.raw==='string'&&HEX.test(p.raw)&&typeof p.flippedV==='string'&&HEX.test(p.flippedV);
function validMaterialProof(list){
 return Array.isArray(list)&&list.length>=1&&list.length<=4&&Array.from(list).every(m=>m&&MATERIAL_NAME.test(m.name||'')&&validAttributeProof(m)&&m.channels&&CHANNELS.every(k=>typeof m.channels[k]==='string'&&TEXTURE_NAME.test(m.channels[k]))&&new Set(CHANNELS.map(k=>m.channels[k])).size===4)&&new Set(list.map(m=>m.name)).size===list.length;
}
/** Strict native reference check. No guessed subasset suffix or fallback
 * material. Names must survive import; this is not a pixel/sampler proof. */
function importedMaterialFrame(renderer,index,cc,expected,root,seenMaterials,seenTextures,expectedTextures,verifiedTextures,stage=()=>{}){
 stage('material-reference');
 if(typeof renderer.getSharedMaterial!=='function'||!cc.Material||!cc.Texture2D)throw Error('Native LOD material reference API unavailable.');
 const m=renderer.getSharedMaterial(index),record=expected.get(m?.name);
 stage('material-reference',{material:m?.name});
 const owned=a=>a?.isValid!==false&&typeof a?.uuid==='string'&&a.uuid.startsWith(root+'@')&&a.uuid.length<=160;
 if(!(m instanceof cc.Material)||!owned(m)||!record||typeof m.getProperty!=='function')throw Error('Unexpected imported LOD material at submesh '+index+'.');
 if(seenMaterials.has(m.name)&&seenMaterials.get(m.name)!==m.uuid)throw Error('LOD material name resolves to multiple asset references.');
 seenMaterials.set(m.name,m.uuid);
 const properties={albedo:'mainTexture',normal:'normalMap',orm:'pbrMap',emissive:'emissiveMap'};
 const used=new Set();
 for(const channel of CHANNELS){
  stage('texture-reference',{material:m.name,channel,texture:record.channels[channel]});
  const texture=m.getProperty(properties[channel]);
  if(!(texture instanceof cc.Texture2D)||!owned(texture)||texture.name!==record.channels[channel]||used.has(texture.uuid))
   throw Error('Unexpected imported LOD '+channel+' texture reference for '+m.name+'.');
  used.add(texture.uuid);
  const key=record.channels[channel];
  if(seenTextures.has(key)&&seenTextures.get(key)!==texture.uuid)throw Error('LOD shared texture reference differs for '+key+'.');
  for(const [other,uuid] of seenTextures)if(other!==key&&uuid===texture.uuid)throw Error('Distinct LOD texture channels share an asset reference.');
  seenTextures.set(key,texture.uuid);
  if(expectedTextures&&!verifiedTextures.has(texture)){
   verifyImportedTexture(texture,expectedTextures.get(key),cc,s=>stage(s,{material:m.name,channel,texture:key}));verifiedTextures.add(texture);
  }
  if(channel==='orm'){
   stage('occlusion-reference',{material:m.name,channel:'orm',texture:key});
   const ao=m.getProperty('occlusionMap');
   if(ao!=null&&(!(ao instanceof cc.Texture2D)||ao.uuid!==texture.uuid))throw Error('LOD occlusion reference differs from shared ORM.');
  }
 }
 return record.builder;
}
function validTextureProof(list,materials){
 if(!Array.isArray(list)||!validMaterialProof(materials))return false;
 const names=new Set(materials.flatMap(m=>Object.values(m.channels)));
 if(list.length!==names.size||list.length>16)return false;
 let pixels=0;
 const seen=new Set();
 return Array.from(list).every(t=>{
  if(!t||!names.has(t.name)||seen.has(t.name)||!Number.isInteger(t.width)||!Number.isInteger(t.height)||
     t.width<1||t.height<1||t.width>1024||t.height>1024||typeof t.digest!=='string'||!HEX.test(t.digest))return false;
  seen.add(t.name);pixels+=t.width*t.height;return pixels<=MAX_LOD_TEXTURE_PIXELS;
 });
}
const BASELINE_CLASS='Splines.SplinePbrLodBaseline';
function validPackageRecord(p){
 return !!p&&['verified','legacy'].includes(p.status)&&
  (p.status==='verified'?typeof p.packageId==='string'&&HEX.test(p.packageId):p.packageId===null)&&
  Array.isArray(p.fileDigests)&&p.fileDigests.length===3&&Array.from(p.fileDigests).every(d=>typeof d==='string'&&HEX.test(d));
}
function validSpec(spec){
 return typeof spec?.sceneUuid==='string'&&spec.sceneUuid.length>0&&typeof spec.name==='string'&&spec.name.length>0&&spec.name.length<=180&&
  Array.isArray(spec.prefabs)&&spec.prefabs.length===3&&Array.from(spec.prefabs).every((p,i)=>p?.lodLevel===i&&PREFAB.test(p.uuid||'')&&
   Number.isInteger(p.triangles)&&p.triangles>0&&(p.positionProof===undefined||typeof p.positionProof==='string'&&HEX.test(p.positionProof)))&&new Set(spec.prefabs.map(p=>p.uuid)).size===3&&
  (spec.prefabs.every(p=>p.positionProof===undefined)||spec.prefabs.every(p=>typeof p.positionProof==='string'))&&
  (spec.prefabs.every(p=>p.attributeProof===undefined)||spec.prefabs.every(p=>typeof p.positionProof==='string'&&validAttributeProof(p.attributeProof)))&&
  (spec.prefabs.every(p=>p.tangentFrameProof===undefined)||spec.prefabs.every(p=>validAttributeProof(p.attributeProof)&&validAttributeProof(p.tangentFrameProof)))&&
  (spec.prefabs.every(p=>p.materialProof===undefined)||spec.prefabs.every(p=>validAttributeProof(p.tangentFrameProof)&&validMaterialProof(p.materialProof)))&&
  (spec.prefabs.every(p=>p.textureProof===undefined)||spec.prefabs.every(p=>validTextureProof(p.textureProof,p.materialProof)))&&
  (spec.packageRecord===undefined||validPackageRecord(spec.packageRecord))&&
  (spec.alignment===undefined||validAlignment(spec.alignment));
}
/** Native LOD APIs verified against Creator 3.8.8 lodgroup-component.ts.
 * Load all prefab assets before attaching a new root. Only MeshRenderers are
 * allowed (no scripts, nested LODGroups, lights, cameras or colliders). */
// Serializable, bounded diagnostics. Never include asset bytes or hashes;
 // only completed levels and the first failure's actual check context.
const IDENTITY_MATRIX=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function nodeLocalTrs(node){
 const p=node.position,q=node.rotation,s=node.scale;
 const values=[p?.x,p?.y,p?.z,q?.x,q?.y,q?.z,q?.w,s?.x,s?.y,s?.z];
 if(!values.every(Number.isFinite)||Math.abs(Math.hypot(...values.slice(3,7))-1)>1e-5)
  throw Error('Invalid imported LOD node local transform.');
 return values;
}
function assertIdentityNode(node){
 const v=nodeLocalTrs(node);
 if(v.slice(0,6).some(x=>Math.abs(x)>1e-6)||Math.abs(Math.abs(v[6])-1)>1e-6||
    v.slice(7).some(x=>Math.abs(x-1)>1e-6))
  throw Error('Imported LOD node transform is not identity; strict mesh-local proof cannot verify its placement.');
}
function assetIdentity(a){
 if(typeof a?.uuid!=='string'||!a.uuid||a.uuid.length>160)throw Error('Missing LOD hierarchy asset identity.');
 return a.uuid;
}
/** Read back the exact native membership and bounded hierarchy state. The
 * digest is a transient transaction guard, not a persisted asset proof. */
function baselineClass(cc){return cc.js?.getClassByName?.(BASELINE_CLASS);}
function rootParts(root,cc){
 const group=root?.components?.filter(c=>c instanceof cc.LODGroup),C=baselineClass(cc),baseline=C?root?.components?.filter(c=>c instanceof C):[];
 if(group?.length!==1||baseline.length>1||root.components.length!==1+baseline.length)throw Error('Invalid created LOD root layout.');
 return {group:group[0],baseline:baseline[0]};
}
function captureHierarchyIntegrity(root,cc,expectedRenderers,{stage=()=>{},onLevel=()=>{}}={}){
 stage('root-layout',{node:root?.name});
 if(!root||root.isValid===false||root.active===false||root.children.length!==3)throw Error('Invalid created LOD root layout.');
 const {group,baseline}=rootParts(root,cc);
 if(baseline&&(typeof baseline.record!=='string'||baseline.record.length>4096))throw Error('Invalid LOD baseline storage.');
 stage('native-bounds',{node:root.name});
 const levels=group.LODs,center=group.localBoundaryCenter;
 if(group.enabled===false||group.lodCount!==3||!Array.isArray(levels)||levels.length!==3||
    !Number.isFinite(group.objectSize)||group.objectSize<=0||![center?.x,center?.y,center?.z].every(Number.isFinite))
  throw Error('Invalid native LODGroup bounds or levels.');
 const records=[],all=new Set(),ids=new Set();
 for(let i=0;i<3;i++){
  const holder=root.children[i],lod=levels[i];
  const levelContext={lodLevel:i,node:holder?.name};stage('holder-layout',levelContext);
  if(holder.parent!==root||holder.name!=='LOD'+i||holder.components.length!==0||holder.children.length!==1||
     lod?.screenUsagePercentage!==RATIOS[i]||!Array.isArray(lod.renderers)||lod.rendererCount!==lod.renderers.length)
   throw Error('Invalid LOD'+i+' holder or membership.');
  assertIdentityNode(holder);
  const stack=[{node:holder,parent:root}],nodes=[],renderers=[];
  while(stack.length){
   const {node,parent}=stack.pop();stage('node-layout',{lodLevel:i,node:node.name});
   if(nodes.length>=513||node.parent!==parent||node.isValid===false||node.active===false||ids.has(node.uuid))
    throw Error('Invalid LOD hierarchy node or duplicate identity.');
   ids.add(assetIdentity(node));
   const components=[];
   for(const c of node.components){
    stage('renderer-layout',{lodLevel:i,node:node.name});
    if(!(c instanceof cc.MeshRenderer)||c.enabled===false||c.isValid===false||!c.mesh||all.has(c))
     throw Error('Invalid or duplicate LOD renderer.');
    all.add(c);renderers.push(c);
    const primitives=c.mesh.struct?.primitives;
    if(!Array.isArray(primitives)||!primitives.length||primitives.length>128||
       primitives.some(p=>!Number.isInteger(p.indexView?.count)||p.indexView.count<3||p.indexView.count%3))
     throw Error('Invalid LOD renderer primitive layout.');
    components.push({uuid:assetIdentity(c),mesh:assetIdentity(c.mesh),indices:primitives.map(p=>p.indexView.count),
     materials:Array.isArray(c.sharedMaterials)?c.sharedMaterials.map(m=>m?assetIdentity(m):null):null});
   }
   stage('node-transform',{lodLevel:i,node:node.name});
   nodes.push({uuid:node.uuid,parent:parent.uuid,name:node.name,trs:nodeLocalTrs(node),components});
   for(let j=node.children.length-1;j>=0;j--)stack.push({node:node.children[j],parent:node});
  }
  stage('renderer-membership',levelContext);
  const members=lod.renderers,memberSet=new Set(members);
  if(!renderers.length||renderers.length>128||members.length!==renderers.length||memberSet.size!==members.length||
     renderers.some(r=>!memberSet.has(r))||(expectedRenderers&&
      (expectedRenderers[i].length!==members.length||expectedRenderers[i].some(r=>!memberSet.has(r)))))
   throw Error('LOD'+i+' renderer membership does not match its hierarchy.');
  records.push({nodes,members:members.map(assetIdentity),ratio:lod.screenUsagePercentage});
  onLevel(i,nodes,renderers.length,lod.screenUsagePercentage);
 }
 stage('root-transform',{node:root.name});
 const matrix=matrixArray(root.worldMatrix);
 if(!finiteArray(matrix,16))throw Error('Invalid LOD root world matrix.');
 return crypto.createHash('sha256').update(JSON.stringify({root:assetIdentity(root),name:root.name,trs:nodeLocalTrs(root),matrix,
  group:assetIdentity(group),...(baseline?{baseline:{uuid:assetIdentity(baseline),record:baseline.record}}:{}),bounds:[center.x,center.y,center.z,group.objectSize],records})).digest('hex');
}
// Persistent hashes intentionally omit transient node/component UUIDs and
// renderer ordering (membership is checked separately). Include asset IDs,
// topology, names and local TRS. Quantize to 1e-6 for serialized Float32 noise.
const persistentHash=value=>crypto.createHash('sha256').update('CocosSplines/LOD-baseline/v1\0').update(JSON.stringify(value)).digest('hex');
function rounded(v){return Math.abs(v)<1e9?Math.round(v*1e6)/1e6:v;}
function stableTrs(v){
 const q=v.slice(3,7),first=q.find(x=>Math.abs(x)>1e-8);
 return [...v.slice(0,3),...q.map(x=>first<0?-x:x),...v.slice(7)].map(rounded);
}
function baselineLevel(nodes,ratio){
 const ids=new Map(nodes.map((n,i)=>[n.uuid,i]));
 return persistentHash({ratio,nodes:nodes.map(n=>({parent:ids.get(n.parent)??-1,name:n.name,trs:stableTrs(n.trs),
  components:n.components.map(c=>({mesh:c.mesh,indices:c.indices,materials:c.materials}))}))});
}
function baselineState(root,cc,levels){
 const {group}=rootParts(root,cc),center=group.localBoundaryCenter;
 return {placement:persistentHash({name:root.name,trs:stableTrs(nodeLocalTrs(root)),world:matrixArray(root.worldMatrix).map(rounded)}),
  bounds:persistentHash([center.x,center.y,center.z,group.objectSize].map(rounded)),levels};
}
const VERIFICATION_TIERS=['counts','positions','uv-normal','tangent-winding','material-references','pixels-sampler'];
function verificationTier(spec){
 const p=spec.prefabs[0];return p.textureProof?'pixels-sampler':p.materialProof?'material-references':p.tangentFrameProof?'tangent-winding':p.attributeProof?'uv-normal':p.positionProof?'positions':'counts';
}
function makeBaseline(root,cc,spec){
 const levels=[];
 captureHierarchyIntegrity(root,cc,undefined,{onLevel:(i,nodes,_count,ratio)=>{levels[i]=baselineLevel(nodes,ratio);}});
 const verification=verificationTier(spec);
 return JSON.stringify({version:1,package:spec.packageRecord,verification,state:baselineState(root,cc,levels)});
}
function compareBaseline(record,state){
 if(record===undefined)return {status:'unrecorded'};
 try{
  if(typeof record!=='string'||record.length>4096)throw Error('Invalid storage');
  const b=JSON.parse(record),s=b?.state;
  if(b?.version!==1||!validPackageRecord(b.package)||!['counts','positions','uv-normal','tangent-winding','material-references','pixels-sampler'].includes(b.verification)||
     !s||typeof s.placement!=='string'||!HEX.test(s.placement)||typeof s.bounds!=='string'||!HEX.test(s.bounds)||
     !Array.isArray(s.levels)||s.levels.length!==3||!Array.from(s.levels).every(h=>typeof h==='string'&&HEX.test(h)))throw Error('Invalid baseline schema');
  const changed=[];
  if(s.placement!==state.placement)changed.push('placement');
  if(s.bounds!==state.bounds)changed.push('bounds');
  for(let i=0;i<3;i++)if(s.levels[i]!==state.levels[i])changed.push('LOD'+i);
  return {status:changed.length?'changed':'matched',changed,packageStatus:b.package.status,packageId:b.package.packageId,verificationAtCreation:b.verification};
 }catch(error){return {status:'invalid'};}
}
/** Audit only a selected existing root with the generated three-level
 * layout. No native bounds recalculation,
 * material instantiation, asset loading or scene mutation is performed. */
function auditExistingLodGroup(root,scene,cc){
 const report={version:1,mode:'existing-audit',status:'pending',levels:[],warnings:[],scope:'current-structure-only'};
 let current=lodDiagnosticContext('selection');
 const stage=(name,context)=>{current=lodDiagnosticContext(name,context);};
 try{
  if(!cc?.LODGroup||!cc.MeshRenderer||!root||root===scene||!scene||scene.isValid===false||
     root.isValid===false||root.activeInHierarchy===false)throw Error('Select one active Cocos Splines PBR LOD Group root in the current Scene.');
  let ancestor=root,depth=0;
  while(ancestor!==scene&&ancestor&&depth++<512)ancestor=ancestor.parent;
  if(ancestor!==scene)throw Error('Selected LOD root is not in the current Scene.');
  report.root={uuid:assetIdentity(root),name:diagnosticLabel(root.name)};
  const baselineLevels=[];
  captureHierarchyIntegrity(root,cc,undefined,{stage,onLevel:(i,nodes,renderers,ratio)=>{
   baselineLevels[i]=baselineLevel(nodes,ratio);
   const components=nodes.flatMap(n=>n.components),triangles=components.reduce((s,c)=>s+c.indices.reduce((a,n)=>a+n/3,0),0);
   const submeshes=components.reduce((s,c)=>s+c.indices.length,0);
   const known=components.every(c=>Array.isArray(c.materials));
   const materials=new Set(),meshes=new Set();
   let missing=0,slots=0,nonIdentity=0;
   for(const n of nodes.slice(1)){
    const v=n.trs;
    if(v.slice(0,6).some(x=>Math.abs(x)>1e-6)||Math.abs(Math.abs(v[6])-1)>1e-6||v.slice(7).some(x=>Math.abs(x-1)>1e-6))nonIdentity++;
   }
   for(const c of components){
    meshes.add(c.mesh);
    if(known){slots+=c.materials.length;for(const m of c.materials)if(m)materials.add(m);else missing++;
     if(c.materials.length<c.indices.length)missing+=c.indices.length-c.materials.length;
    }
   }
   report.levels.push({lodLevel:i,ratio,nodes:nodes.length-1,renderers,submeshes,triangles,meshAssets:meshes.size,
    materialSlots:known?slots:null,materialAssets:known?materials.size:null,missingMaterialSlots:known?missing:null,nonIdentityNodes:nonIdentity});
   if(nonIdentity)report.warnings.push('LOD'+i+' has '+nonIdentity+' non-identity imported node transform(s); local mesh proof alone would not establish placement.');
   if(!known)report.warnings.push('LOD'+i+' shared material slot references are unavailable.');
   else if(missing)report.warnings.push('LOD'+i+' has '+missing+' missing or unassigned material slot(s).');
   if(i&&triangles>report.levels[i-1].triangles)report.warnings.push('LOD'+i+' triangle count exceeds the previous level.');
  }});
  const {group,baseline}=rootParts(root,cc),center=group.localBoundaryCenter;
  report.baseline=compareBaseline(baseline?.record,baselineState(root,cc,baselineLevels));
  if(report.baseline.status==='changed')report.warnings.push('Recorded baseline differs: '+report.baseline.changed.join(', ')+'.');
  if(report.baseline.status==='invalid')report.warnings.push('Recorded baseline is invalid or unsupported.');
  report.bounds={center:[center.x,center.y,center.z],objectSize:group.objectSize};
  report.root.localTRS=nodeLocalTrs(root);
  report.status='structurally-valid';
  return report;
 }catch(error){return {...report,status:'failed',failure:{...current,message:String(error?.message||error).slice(0,512)}};}
}
/** Read-only, bounded serialization evidence for one existing generated root.
 * Separate normalized content from UUID identity; no claim of scene-byte parity. */
function captureLodSerialization(root,scene,cc){
 const audit=auditExistingLodGroup(root,scene,cc);
 const report={version:1,mode:'lod-serialization-snapshot',scope:'current-structure-and-baseline-fingerprints',
  sceneUuid:scene?.uuid??null,rootUuid:audit.root?.uuid??null,status:'failed',limitations:[],nativeAcceptance:'NOT_CERTIFIED'};
 if(audit.status!=='structurally-valid')return {...report,failure:audit.failure};
 const hash=(domain,value)=>crypto.createHash('sha256').update('CocosSplines/LOD-serialization/v1/'+domain+'\0').update(JSON.stringify(value)).digest('hex');
 try{
  const {group,baseline}=rootParts(root,cc),levels=[];
  captureHierarchyIntegrity(root,cc,undefined,{onLevel:(i,nodes,renderers,ratio)=>{
   const ids=new Map(nodes.map((n,j)=>[n.uuid,j]));
   const layout=nodes.map(n=>({parent:ids.get(n.parent)??-1,name:n.name,trs:stableTrs(n.trs),components:n.components.length}));
   const assets=nodes.map(n=>n.components.map(c=>({mesh:c.mesh,indices:c.indices,materials:c.materials})));
   const identities=nodes.map(n=>({uuid:n.uuid,components:n.components.map(c=>c.uuid)}));
   const memberIds=group.LODs[i].renderers.map(assetIdentity).sort();
   if(assets.some(cs=>cs.some(c=>c.materials===null||c.materials.length<c.indices.length||c.materials.some(m=>m===null))))report.limitations.push('LOD'+i+' material references missing or unavailable.');
   levels.push({lodLevel:i,ratio,nodes:nodes.length,renderers,layout:hash('layout',layout),assets:hash('assets',assets),identities:hash('identities',identities),membership:hash('membership',memberIds)});
  }});
  const center=group.localBoundaryCenter,placement=hash('placement',{name:root.name,parent:assetIdentity(root.parent),trs:stableTrs(nodeLocalTrs(root)),world:matrixArray(root.worldMatrix).map(rounded)});
  const bounds=hash('bounds',[center.x,center.y,center.z,group.objectSize].map(rounded));
  const baselineRecord=baseline?hash('baseline-record',baseline.record):null;
  if(audit.baseline?.status==='invalid')report.limitations.push('Stored baseline is invalid.');
  if(!baselineClass(cc))report.limitations.push('Baseline component class unavailable.');
  return {...report,status:report.limitations.length?'limited':'captured',placement,bounds,groupUuid:assetIdentity(group),
   baselineUuid:baseline?assetIdentity(baseline):null,baselineRecord,baselineStatus:audit.baseline?.status??'unrecorded',levels};
 }catch(error){return {...report,status:'failed',failure:{stage:'serialization-capture',message:String(error?.message||error).slice(0,512)}};}
}
/** Creation history evidence: scan the live Scene, not the editor history.
 * Only explicit inventory fields are read for unrelated components. */
function captureLodCreationLifecycle(scene,cc){
 const report={version:1,mode:'lod-creation-lifecycle-snapshot',scope:'scene-inventory-and-top-level-generated-lod',sceneUuid:scene?.uuid??null,
  status:'incomplete',sceneFingerprint:null,roots:[],visitedNodes:0,visitedComponents:0,limitations:[],nativeAcceptance:'NOT_CERTIFIED'};
 const limits={nodes:10000,components:20000,roots:256,depth:512};
 const ids=new Set(),componentIds=new Set(),C=baselineClass(cc);
 const hash=()=>crypto.createHash('sha256').update('CocosSplines/LOD-creation-inventory/v1\0');
 const add=(h,value)=>h.update(JSON.stringify(value)).update('\n');
 const note=message=>{if(!report.limitations.includes(message)&&report.limitations.length<8)report.limitations.push(message);};
 function record(node,parent,h){
  if(++report.visitedNodes>limits.nodes||node?.isValid===false||node.parent!==parent&&node!==scene)throw Error('Scene inventory node limit or invalid parent.');
  const uuid=assetIdentity(node);
  if(ids.has(uuid))throw Error('Duplicate Scene node UUID.');ids.add(uuid);
  if(typeof node.name!=='string'||node.name.length>512||!Array.isArray(node.components)||!Array.isArray(node.children)||node.children.length>limits.nodes)throw Error('Unsupported Scene node inventory.');
  const components=[];
  for(const c of node.components){
   if(++report.visitedComponents>limits.components||c?.isValid===false)throw Error('Scene component limit or invalid component.');
   const id=assetIdentity(c);if(componentIds.has(id))throw Error('Duplicate Scene component UUID.');componentIds.add(id);
   const entry={uuid:id,enabled:typeof c.enabled==='boolean'?c.enabled:null};
   if(c instanceof cc.MeshRenderer){
    entry.mesh=c.mesh?assetIdentity(c.mesh):null;
    const materials=c.sharedMaterials;
    if(Array.isArray(materials)&&materials.length<=128)entry.materials=materials.map(m=>m?assetIdentity(m):null);
    else{entry.materials=null;note('Some unrelated mesh material references are unavailable.');}
   }
   components.push(entry);
  }
  add(h,{uuid,parent:parent?assetIdentity(parent):null,name:node.name,active:node.active!==false,trs:stableTrs(nodeLocalTrs(node)),components});
 }
 try{
  if(!scene||scene.isValid===false||!cc?.LODGroup||!cc.MeshRenderer||!Array.isArray(scene.children)||scene.children.length>limits.roots)throw Error('Invalid Scene or top-level inventory limit.');
  if(!C)note('Baseline class unavailable; generated root discovery is limited.');
  const sceneHash=hash();record(scene,null,sceneHash);report.sceneFingerprint=sceneHash.digest('hex');
  for(const root of scene.children){
   const h=hash(),start=report.visitedNodes,stack=[{node:root,parent:scene,next:0,entered:false}];
   while(stack.length){
    if(stack.length>limits.depth)throw Error('Scene inventory depth limit reached.');
    const frame=stack[stack.length-1];
    if(!frame.entered){record(frame.node,frame.parent,h);frame.entered=true;}
    if(frame.next>=frame.node.children.length)stack.pop();
    else stack.push({node:frame.node.children[frame.next++],parent:frame.node,next:0,entered:false});
   }
   const marked=!!C&&root.components.some(c=>c instanceof C);
   const candidate=marked||root.components.some(c=>c instanceof cc.LODGroup)&&[0,1,2].every(i=>root.children.some(n=>n.name==='LOD'+i));
   const lod=candidate?captureLodSerialization(root,scene,cc):null;
   if(lod&&lod.status!=='captured')note('Some top-level generated LOD snapshots are limited or failed.');
   report.roots.push({uuid:assetIdentity(root),nodes:report.visitedNodes-start,fingerprint:h.digest('hex'),lod});
  }
  report.status=report.limitations.length?'limited':'captured';
 }catch(error){note(String(error?.message||error).slice(0,512));}
 return report;
}
function formatLodAudit(report){
 if(report?.version!==1||report.mode!=='existing-audit')return 'Invalid LOD audit report.';
 const lines=['Existing LOD audit: '+report.status+(report.root?' — '+report.root.name:'')];
 for(const l of report.levels)lines.push('LOD'+l.lodLevel+' ('+Math.round(l.ratio*100)+'%): '+l.nodes+' nodes, '+l.renderers+' renderers, '+l.submeshes+' submeshes, '+l.triangles+' triangles; '+l.meshAssets+' mesh assets; material slots: '+(l.materialSlots??'unknown')+', missing: '+(l.missingMaterialSlots??'unknown'));
 if(report.bounds)lines.push('Stored local bounds center: '+report.bounds.center.join(', ')+'; objectSize: '+report.bounds.objectSize);
 if(report.failure){const f=report.failure;lines.push('Failed: '+f.stage+(Number.isInteger(f.lodLevel)?' / LOD'+f.lodLevel:'')+(f.node?' / '+f.node:'')+' — '+f.message);}
 for(const warning of report.warnings)lines.push('Warning: '+warning);
 if(report.baseline){const b=report.baseline;lines.push('Recorded baseline: '+b.status+(b.changed?.length?' — '+b.changed.join(', '):''));if(b.verificationAtCreation)lines.push('At creation: '+b.verificationAtCreation+'; package: '+(b.packageId??b.packageStatus));}
 lines.push('Current structure and recorded baseline only. No original GLB, mesh/pixel content, shader, or independently recalculated bounds proof.');
 return lines.join('\n');
}
// Bounded, read-only scene-wide audit. Only marked roots or native groups
// with the generated three-holder signature are candidates. Other native
// LODGroups are counted separately, never reported as spline failures.
const HEALTH_LIMITS=Object.freeze({nodes:20000,groups:128});
function auditSceneLodHealth(scene,cc,{maxNodes=HEALTH_LIMITS.nodes,maxGroups=HEALTH_LIMITS.groups}={}){
 if(!scene||scene.isValid===false||!cc?.LODGroup||!cc.MeshRenderer||
    !Number.isInteger(maxNodes)||maxNodes<1||maxNodes>HEALTH_LIMITS.nodes||
    !Number.isInteger(maxGroups)||maxGroups<1||maxGroups>HEALTH_LIMITS.groups)throw Error('Invalid LOD health check request.');
 const C=baselineClass(cc),report={version:1,mode:'scene-lod-health',sceneUuid:assetIdentity(scene),
  scope:'current-structure-and-baseline',complete:true,visitedNodes:0,otherNativeGroups:0,groups:[],
  totals:{healthy:0,warning:0,failed:0},baselines:{matched:0,changed:0,unrecorded:0,invalid:0,unknown:0},
  levels:[0,1,2].map(lodLevel=>({lodLevel,groups:0,triangles:0,renderers:0,submeshes:0})),limits:{maxNodes,maxGroups},limitations:[]};
 if(!C)report.limitations.push('Baseline class unavailable; marked-only damaged groups may not be discovered.');
 const visited=new Set(),stack=[{node:scene,next:0,entered:false}];
 while(stack.length){
  const frame=stack[stack.length-1],node=frame.node;
  if(!frame.entered){
   if(visited.has(node)||report.visitedNodes>=maxNodes){report.complete=false;report.limitations.push(visited.has(node)?'Repeated Scene node encountered.':'Scene node scan limit reached.');break;}
   visited.add(node);frame.entered=true;report.visitedNodes++;
   if(node!==scene){
    const components=node.components||[],native=components.filter(c=>c instanceof cc.LODGroup);
    const marked=!!C&&components.some(c=>c instanceof C);
    const signature=native.length>0&&[0,1,2].every(i=>node.children.some(n=>n.name==='LOD'+i));
    if(marked||signature){
     if(report.groups.length>=maxGroups){report.complete=false;report.limitations.push('LOD group audit limit reached.');break;}
     const audit=auditExistingLodGroup(node,scene,cc);
     const baseline=audit.baseline?.status||'unknown';
     const status=audit.status!=='structurally-valid'?'failed':(audit.warnings.length||baseline!=='matched')?'warning':'healthy';
     const entry={uuid:diagnosticLabel(node.uuid),name:diagnosticLabel(node.name),discovery:marked?'baseline-marker':'generated-layout-candidate',
      status,baseline,changed:audit.baseline?.changed||[],warnings:audit.warnings.slice(),levels:audit.levels,
      ...(audit.failure?{failure:audit.failure}:{})};
     report.groups.push(entry);report.totals[status]++;report.baselines[baseline]++;
     // Only fully validated structural groups contribute to totals.
     if(status!=='failed')for(const l of audit.levels){
      const target=report.levels[l.lodLevel];target.groups++;target.triangles+=l.triangles;target.renderers+=l.renderers;target.submeshes+=l.submeshes;
     }
    }else report.otherNativeGroups+=native.length;
   }
  }
  if(frame.next>=node.children.length)stack.pop();
  else stack.push({node:node.children[frame.next++],next:0,entered:false});
 }
 report.status=!report.complete?'incomplete':report.totals.failed?'failed':report.totals.warning||report.limitations.length?'warning':report.groups.length?'healthy':'empty';
 return report;
}
function formatSceneLodHealth(report,{maxDetails=128}={}){
 if(report?.version!==1||report.mode!=='scene-lod-health')return 'Invalid Scene LOD health report.';
 const t=report.totals,b=report.baselines;
 const lines=['Scene LOD health: '+report.status+(report.complete?'':' (partial scan)'),
  'Audited '+report.groups.length+' candidate groups; '+t.healthy+' healthy, '+t.warning+' warning, '+t.failed+' failed.',
  'Baseline: '+b.matched+' matched, '+b.changed+' changed, '+b.unrecorded+' unrecorded, '+b.invalid+' invalid, '+b.unknown+' unknown.',
  'Visited '+report.visitedNodes+' nodes; '+report.otherNativeGroups+' other native LOD components skipped.',
  'Stored geometry counts (structurally valid groups only; not simultaneous GPU workload):'];
 for(const l of report.levels)lines.push('LOD'+l.lodLevel+': '+l.groups+' groups / '+l.triangles+' triangles / '+l.renderers+' renderers / '+l.submeshes+' submeshes');
 const ordered=report.groups.slice().sort((a,b)=>['failed','warning','healthy'].indexOf(a.status)-['failed','warning','healthy'].indexOf(b.status));
 for(const g of ordered.slice(0,maxDetails)){
  lines.push(g.status.toUpperCase()+' '+g.name+' ['+g.uuid+'] — baseline '+g.baseline+(g.changed.length?' ('+g.changed.join(', ')+')':''));
  if(g.failure)lines.push('  '+g.failure.stage+(Number.isInteger(g.failure.lodLevel)?' / LOD'+g.failure.lodLevel:'')+': '+g.failure.message);
  for(const w of g.warnings)lines.push('  '+w);
 }
 if(ordered.length>maxDetails)lines.push((ordered.length-maxDetails)+' more group(s); full report in Console.');
 for(const l of report.limitations)lines.push('Limit: '+l);
 lines.push('Read-only structural check. Not original GLB, live pixel/mesh content, GPU cost or independent bounds proof.');
 return lines.join('\n');
}
function assertCreatedLodIntegrity(scene,uuid,expected,cc){
 if(typeof uuid!=='string'||!HEX.test(expected||'')||!scene||scene.isValid===false)throw Error('Invalid LOD hierarchy integrity request.');
 const root=scene.children.find(n=>n.uuid===uuid);
 if(!root||root.parent!==scene||captureHierarchyIntegrity(root,cc)!==expected)
  throw Error('Created LOD hierarchy changed before snapshot.');
 return true;
}
function diagnosticLabel(v){return typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,160):undefined;}
function lodDiagnosticContext(stage,context={}){
 const result={stage};
 if(Number.isInteger(context.lodLevel)&&context.lodLevel>=0&&context.lodLevel<=2)result.lodLevel=context.lodLevel;
 if(Number.isInteger(context.submesh)&&context.submesh>=0)result.submesh=context.submesh;
 for(const k of ['node','material','channel','texture']){
  const value=diagnosticLabel(context[k]);if(value!==undefined)result[k]=value;
 }
 return result;
}
function diagnosticError(error,report,current,cleanup){
 const e=new Error(String(error?.message||error));
 e.lodDiagnostics={...report,status:'failed',failure:{...current,message:e.message.slice(0,512)},...(cleanup?{cleanup}:{})};
 return e;
}
function formatLodDiagnostics(report){
 if(!report||report.version!==1)return '';
 const lines=['LOD verification: '+report.status];
 for(const l of report.levels||[])lines.push('LOD'+l.lodLevel+': '+l.triangles+' triangles / '+l.renderers+' renderers; '+l.materials.length+' material groups / '+l.textures.length+' textures; checks: '+l.checks.join(', '));
 if(report.failure){
  const f=report.failure,location=[Number.isInteger(f.lodLevel)?'LOD'+f.lodLevel:'',f.node,Number.isInteger(f.submesh)?'submesh '+f.submesh:'',f.material,f.channel,f.texture].filter(Boolean).join(' / ');
  lines.push('Failed: '+f.stage+(location?' — '+location:'')+' — '+f.message);
 }
 if(report.cleanup)lines.push('Cleanup: '+report.cleanup);
 return lines.join('\n');
}
function inspectLodLevel(instance,prefab,i,cc,stage,uvConventions){
 const levelContext={lodLevel:i};
   const renderers=[],stack=[instance],proof=prefab.positionProof?positionProofBuilder():null;
   const expected=prefab.attributeProof,attributes=expected?positionProofBuilder({attributes:true}):null;
   const expectedFrame=prefab.tangentFrameProof,frame=expectedFrame?positionProofBuilder({attributes:true,tangentFrame:true}):null;
   const materialProof=prefab.materialProof,materialFrames=materialProof?new Map(materialProof.map(m=>[m.name,{...m,builder:positionProofBuilder({attributes:true,tangentFrame:true})}])):null;
   const seenMaterials=new Map(),seenTextures=new Map(),verifiedTextures=new Set();
   const expectedTextures=prefab.textureProof?new Map(prefab.textureProof.map(t=>[t.name,t])):null;let count=0,triangles=0;
   while(stack.length){
    const node=stack.pop(),nodeContext={...levelContext,node:node.name};stage('node-layout',nodeContext);if(++count>512||node.active===false)throw Error('LOD prefab contains inactive or excessive nodes.');
    if(proof){stage('node-transform',nodeContext);assertIdentityNode(node);stage('node-layout',nodeContext);}
    for(const c of node.components){
     if(!(c instanceof cc.MeshRenderer)||c.enabled===false||!c.mesh)throw Error('LOD prefab must contain only active static MeshRenderers.');
     const primitives=c.mesh.struct?.primitives;
     if(!Array.isArray(primitives)||!primitives.length)throw Error('Imported mesh has no primitives.');
     for(const [index,primitive] of primitives.entries()){
      const submeshContext={...nodeContext,submesh:index};stage('primitive-layout',submeshContext);
      const n=primitive.indexView?.count;
      if(!Number.isInteger(n)||n<3||n%3)throw Error('Expected indexed imported triangles.');
      triangles+=n/3;
      if(proof){
       if(cc.gfx?.PrimitiveMode?.TRIANGLE_LIST===undefined||primitive.primitiveMode!==cc.gfx.PrimitiveMode.TRIANGLE_LIST)throw Error('LOD position proof requires TRIANGLE_LIST.');
       const materialFrame=materialFrames?importedMaterialFrame(c,index,cc,materialFrames,prefab.uuid.split('@')[0],seenMaterials,seenTextures,expectedTextures,verifiedTextures,(s,c)=>stage(s,{...submeshContext,...c})):null;
       stage('mesh-streams',submeshContext);
       addImportedPositions(proof,c.mesh,index,cc,attributes,frame,materialFrame);
      }
     }
     renderers.push(c);
    }
    for(const child of node.children)stack.push(child);
   }
   stage('triangle-count',levelContext);
   if(!renderers.length||renderers.length>128||triangles!==prefab.triangles)throw Error('Imported LOD renderer/triangle counts do not match export.');
   stage('position-proof',levelContext);
   if(proof&&proof.finish()!==prefab.positionProof)throw Error('LOD'+i+' imported mesh position content differs from GLB. Reimport and retry.');
   if(attributes){
    stage('uv-normal-proof',levelContext);
    const digest=attributes.finish(),matches=['raw','flippedV'].filter(k=>expected[k]===digest);
    if(!matches.length)throw Error('LOD'+i+' imported UV/normal content differs from GLB.');
    uvConventions=uvConventions.filter(k=>matches.includes(k));
    if(!uvConventions.length)throw Error('Imported LOD levels use inconsistent UV V conventions.');
   }
   if(frame){
    stage('tangent-winding-proof',levelContext);
    const digest=frame.finish();
    uvConventions=uvConventions.filter(k=>expectedFrame[k]===digest);
    if(!uvConventions.length)throw Error('LOD'+i+' imported tangent/winding content differs from GLB or UV handedness convention.');
   }
   if(materialFrames){
    for(const [name,m] of materialFrames){
     stage('material-triangle-proof',{...levelContext,material:name});
     if(!seenMaterials.has(name))throw Error('Missing imported LOD material group '+name+'.');
     const digest=m.builder.finish();uvConventions=uvConventions.filter(k=>m[k]===digest);
     if(!uvConventions.length)throw Error('LOD'+i+' triangle material binding differs for '+name+'.');
    }
   }
   const levelReport={lodLevel:i,triangles,renderers:renderers.length,materials:[...seenMaterials.keys()].sort(),textures:[...seenTextures.keys()].sort(),
    checks:['counts',...(proof?['positions','identity-node-transforms']:[]),...(attributes?['uv-normal']:[]),...(frame?['tangent-winding']:[]),...(materialFrames?['material-references','material-triangles']:[]),...(expectedTextures?['pixels-sampler']:[])],
    ...(attributes?{uvConventions:uvConventions.slice()}:{})};
 return {renderers,levelReport,uvConventions};
}
/** Compare the selected live hierarchy, not a fresh prefab instance.
 * Original file identity must match the recorded baseline before content checks. */
function revalidateExistingLodGroup(root,scene,spec,cc,{refresh=false}={}){
 const report={version:1,status:'pending',mode:'original-package-revalidation',levels:[]};
 let current=lodDiagnosticContext('request');
 const stage=(name,context)=>{current=lodDiagnosticContext(name,context);};
 try{
  if(!validSpec(spec)||!spec.packageRecord||!spec.prefabs.every(p=>p.positionProof)||scene?.uuid!==spec.sceneUuid)
   throw Error('Original package revalidation requires strict position proofs and a current Scene.');
  stage('existing-structure');
  const audit=auditExistingLodGroup(root,scene,cc);
  report.structuralAudit=audit;
  if(audit.status!=='structurally-valid'){
   if(audit.failure)current=lodDiagnosticContext(audit.failure.stage,audit.failure);
   throw Error(audit.failure?.message||'Existing LOD hierarchy is invalid.');
  }
  stage('recorded-package');
  const {baseline}=rootParts(root,cc),requested=spec.packageRecord;
  if(refresh&&audit.baseline?.status==='unrecorded'){
   if(baseline||requested.status!=='verified')throw Error('Initial baseline requires a sealed verified GLB package.');
   report.packageMatch='initial-candidate';
  }else{
   if(!['matched','changed'].includes(audit.baseline?.status))throw Error('Original package baseline is missing or invalid.');
   const recorded=JSON.parse(baseline.record),record=recorded.package;
   if(record.status!==requested.status||record.packageId!==requested.packageId||
      record.fileDigests.some((h,i)=>h!==requested.fileDigests[i]))throw Error('Selected GLB package does not match original recorded file digests.');
   if(refresh&&VERIFICATION_TIERS.indexOf(verificationTier(spec))<VERIFICATION_TIERS.indexOf(recorded.verification))
    throw Error('Baseline refresh cannot downgrade the recorded verification tier.');
   report.packageMatch='matched';
  }
  let uvConventions=['raw','flippedV'];
  for(let i=0;i<3;i++){
   const checked=inspectLodLevel(root.children[i].children[0],spec.prefabs[i],i,cc,stage,uvConventions);
   uvConventions=checked.uvConventions;report.levels.push(checked.levelReport);
  }
  report.status='matched';
  if(spec.prefabs[0].attributeProof)report.uvConvention=uvConventions.length===2?'ambiguous':uvConventions[0];
  return {ok:true,diagnostics:report};
 }catch(error){return {ok:false,error:String(error?.message||error),diagnostics:{...report,status:'failed',failure:{...current,message:String(error?.message||error).slice(0,512)}}};}
}
/** Read-only plan, followed by an explicit compare-and-swap commit.
 * No node changes except the passive baseline component/record. */
function planLodBaselineRefresh(root,scene,spec,cc){
 const result=revalidateExistingLodGroup(root,scene,spec,cc,{refresh:true});
 if(!result.ok)return result;
 try{
  const C=baselineClass(cc);if(typeof C!=='function')throw Error('LOD baseline component is not registered.');
  const {baseline}=rootParts(root,cc);
  const previous=baseline?baseline.record:null,next=makeBaseline(root,cc,spec);
  return {...result,plan:{rootUuid:root.uuid,sceneUuid:scene.uuid,expected:captureHierarchyIntegrity(root,cc),previous,next,verification:verificationTier(spec),changed:previous!==next}};
 }catch(error){return {ok:false,error:String(error?.message||error)};}
}
function commitLodBaselineRefresh(root,scene,spec,expected,cc){
 const prepared=planLodBaselineRefresh(root,scene,spec,cc);
 if(!prepared.ok)return prepared;
 const plan=prepared.plan;
 if(!expected||plan.rootUuid!==expected.rootUuid||plan.sceneUuid!==expected.sceneUuid||plan.expected!==expected.expected||
    plan.previous!==expected.previous||plan.next!==expected.next)throw Error('LOD baseline refresh plan changed; repeat verification.');
 if(!plan.changed)return {ok:true,changed:false};
 const {baseline}=rootParts(root,cc);let marker=baseline;
 try{
  if(!marker)marker=root.addComponent(baselineClass(cc));
  marker.record=plan.next;
  if(marker.record!==plan.next)throw Error('LOD baseline write failed.');
  return {ok:true,changed:true,receipt:{rootUuid:root.uuid,sceneUuid:scene.uuid,markerUuid:assetIdentity(marker),previous:plan.previous,next:plan.next}};
 }catch(error){
  if(marker){if(baseline)marker.record=plan.previous;else marker.destroy();}
  throw error;
 }
}
function rollbackLodBaselineRefresh(root,scene,receipt,cc){
 if(!root||root.uuid!==receipt?.rootUuid||scene?.uuid!==receipt?.sceneUuid)throw Error('LOD baseline rollback target changed.');
 const {baseline}=rootParts(root,cc);
 if(!baseline||baseline.uuid!==receipt.markerUuid||baseline.record!==receipt.next)throw Error('LOD baseline changed externally; rollback refused.');
 if(receipt.previous===null)baseline.destroy();
 else baseline.record=receipt.previous;
 return true;
}
async function refreshLodBaselineWorkflow({check,prepare,confirm,commit,snapshot,rollback}){
 await check();const prepared=await prepare();
 if(!prepared?.ok||!prepared.plan)throw Error(prepared?.error||'LOD baseline verification failed.');
 if(!prepared.plan.changed)return {...prepared,changed:false};
 if(!await confirm(prepared))return {ok:false,canceled:true};
 await check();
 const applied=await commit(prepared.plan);
 if(!applied?.ok)throw Error(applied?.error||'LOD baseline write failed.');
 if(!applied.changed)return {...prepared,changed:false};
 if(!applied.receipt)throw Error('LOD baseline write receipt unavailable; inspect Scene before saving.');
 try{
  await check();
  const result=await snapshot();if(result===false||result?.ok===false)throw Error('Scene snapshot rejected.');
  return {...prepared,changed:true};
 }catch(error){
  let cleanup='';
  try{if(await rollback(applied.receipt)!==true)throw Error('Rollback not confirmed.');}
  catch(e){cleanup='; baseline rollback not confirmed: '+String(e?.message||e);}
  throw Error(String(error?.message||error)+cleanup);
 }
}
async function createLodHierarchy(spec,cc,{validateOnly=false}={}){
 const report={version:1,status:'pending',levels:[],mode:validateOnly?'validate-only':'create'};
 let current=lodDiagnosticContext('request');
 const stage=(name,context)=>{current=lodDiagnosticContext(name,context);};
 let root=null,attached=false,scene=null;
 try{
 if(!validSpec(spec)||(validateOnly&&spec.alignment!==undefined)||!cc?.Prefab||!cc.MeshRenderer||!cc.Node||(!validateOnly&&(!cc.LOD||!cc.LODGroup)))throw Error('Invalid LOD hierarchy request or missing native API.');
 stage('scene');
 scene=cc.director.getScene();const assertScene=()=>{
  if(!scene||scene.uuid!==spec.sceneUuid||scene.isValid===false||cc.director.getScene()!==scene)throw Error('Scene changed during LOD setup.');
 };
 const assertSource=()=>{assertScene();if(spec.alignment)assertLodAlignment(scene,spec.alignment,cc);};
 assertSource();
 const assets=[];
 for(const p of spec.prefabs){
  stage('prefab-load',{lodLevel:p.lodLevel});
  const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(p.uuid,(error,value)=>error?reject(error):resolve(value)));
  assertSource();if(!(asset instanceof cc.Prefab))throw Error('Imported asset is not a Prefab.');
  assets.push(asset);
 }
  stage('hierarchy-create');
  root=new cc.Node(spec.name);
  if(spec.alignment){
   root.setPosition(...spec.alignment.position);root.setRotation(...spec.alignment.rotation);root.setScale(...spec.alignment.scale);
  }
  const levels=[],rendererCounts=[],expectedRenderers=[];
  let uvConventions=['raw','flippedV'];
  for(let i=0;i<3;i++){
   const levelContext={lodLevel:i};stage('prefab-instantiate',levelContext);
   const holder=new cc.Node('LOD'+i);holder.parent=root;
   const instance=cc.instantiate(assets[i]);if(!(instance instanceof cc.Node))throw Error('Cannot instantiate LOD prefab.');
   instance.parent=holder;
   const checked=inspectLodLevel(instance,spec.prefabs[i],i,cc,stage,uvConventions);
   const renderers=checked.renderers;uvConventions=checked.uvConventions;
   stage('native-lod',levelContext);
   if(!validateOnly){const lod=new cc.LOD();lod.screenUsagePercentage=RATIOS[i];lod.renderers=renderers;levels.push(lod);}
   rendererCounts.push(renderers.length);expectedRenderers.push(renderers.slice());
   report.levels.push(checked.levelReport);
  }
  if(validateOnly){
   stage('validation-cleanup');assertSource();
   root.destroy();root=null;
   report.status='matched';report.cleanup='destroy-requested';
   return {ok:true,validatedOnly:true,sceneUuid:scene.uuid,diagnostics:report,rendererCounts,
    ...(spec.prefabs[0].attributeProof?{uvConvention:uvConventions.length===2?'ambiguous':uvConventions[0]}:{})};
  }
  stage('scene-attach');assertSource();
  // Activate only after the entire new subtree is ready. Source prefab
  // assets are never modified; the engine owns their instantiated references.
  root.parent=scene;attached=true;
  if(!nearMatrix(matrixArray(root.worldMatrix),spec.alignment?spec.alignment.matrix:IDENTITY_MATRIX))
   throw Error('LODGroup root world transform does not match the source; Scene root transform may not be identity.');
  stage('native-lod-group');
  const group=root.addComponent(cc.LODGroup);group.LODs=levels;group.recalculateBounds();
  if(group.lodCount!==3||!Number.isFinite(group.objectSize)||group.objectSize<=0||
     group.LODs.some((l,i)=>l.screenUsagePercentage!==RATIOS[i]||l.rendererCount!==rendererCounts[i]))
   throw Error('Native LODGroup verification failed.');
  stage('hierarchy-integrity');
  if(spec.packageRecord){
   const C=baselineClass(cc);if(typeof C!=='function')throw Error('LOD baseline component is not registered. Refresh the extension assets and retry.');
   const record=makeBaseline(root,cc,spec),baseline=root.addComponent(C);baseline.record=record;
   if(baseline.record!==record)throw Error('Cannot store LOD baseline.');
  }
  const hierarchyIntegrity=captureHierarchyIntegrity(root,cc,expectedRenderers);
  assertSource();
  report.status='matched';
  return {ok:true,diagnostics:report,hierarchyIntegrity,baselineRecorded:!!spec.packageRecord,uuid:root.uuid,sceneUuid:scene.uuid,rendererCounts,ratios:[...RATIOS],objectSize:group.objectSize,
   placement:spec.alignment?'source-transform':'scene-origin',positionVerification:spec.prefabs[0].positionProof?'matched':'not-requested',
   attributeVerification:spec.prefabs[0].attributeProof?'matched':'not-requested',
   tangentFrameVerification:spec.prefabs[0].tangentFrameProof?'matched':'not-requested',
   materialReferenceVerification:spec.prefabs[0].materialProof?'matched':'not-requested',
   texturePixelSamplerVerification:spec.prefabs[0].textureProof?'matched':'not-requested',
   ...(spec.prefabs[0].attributeProof?{uvConvention:uvConventions.length===2?'ambiguous':uvConventions[0]}:{})};
 }catch(error){
  let cleanup='not-needed';
  if(root)try{if(attached&&root.parent===scene)root.removeFromParent();root.destroy();cleanup='removed';}catch(e){cleanup='not-confirmed';}
  throw diagnosticError(error,report,current,cleanup);
 }
}
async function validateLodHierarchy(spec,cc){return createLodHierarchy(spec,cc,{validateOnly:true});}
async function createLodGroupWorkflow(spec,{assertCurrent,create,verifyHierarchy,snapshot,remove,select}){
 if(!validSpec(spec))throw Error('Invalid LOD setup request.');
 let created=null,recorded=false,report={version:1,status:'pending',levels:[]},current=lodDiagnosticContext('scene-preflight');
 try{
  await assertCurrent();
  current=lodDiagnosticContext('hierarchy-create');
  const r=await create(spec);
  if(!r?.ok||typeof r.uuid!=='string'||!r.uuid){const e=Error(r?.error||'Native LOD hierarchy creation failed.');if(r?.diagnostics?.version===1)e.lodDiagnostics=r.diagnostics;throw e;}
  if(r.diagnostics?.version===1)report=r.diagnostics;
  created=r.uuid;
  if(r.sceneUuid!==spec.sceneUuid)throw Error('Scene changed during LOD creation.');
  await assertCurrent();
  if(verifyHierarchy){
   current=lodDiagnosticContext('hierarchy-integrity');
   if(!HEX.test(r.hierarchyIntegrity||'')||await verifyHierarchy(r)!==true)throw Error('Created LOD hierarchy integrity verification failed.');
  }
  current=lodDiagnosticContext('history-snapshot');
  const result=await snapshot();
  if(result===false||result?.ok===false)throw Error('Scene snapshot rejected.');
  recorded=true;
  let warning='';
  try{await select(created);}catch(e){warning=' Select the new root manually.';}
  return {...r,created:true,message:'PBR LOD Group created. Save Scene; verify native Undo/Redo and camera switching.'+warning};
 }catch(error){
  let cleanup='';
  if(created&&!recorded)try{await assertCurrent();const r=await remove(created);if(r===false||r?.ok===false)throw Error('Scene rejected removal.');}
  catch(e){cleanup='; cleanup not confirmed: '+String(e?.message||e);}
  if(error?.lodDiagnostics&&!created)throw error;
  throw diagnosticError(Error(String(error?.message||error)+cleanup),report,current,created&&!recorded?(cleanup?'not-confirmed':'removed'):undefined);
 }
}
module.exports={readLodPackage,resolveLodPrefabs,assertLodPrefabsCurrent,createLodHierarchy,validateLodHierarchy,createLodGroupWorkflow,captureLodAlignment,assertLodAlignment,positionProofBuilder,formatLodDiagnostics,assertCreatedLodIntegrity,auditExistingLodGroup,formatLodAudit,revalidateExistingLodGroup,planLodBaselineRefresh,commitLodBaselineRefresh,rollbackLodBaselineRefresh,refreshLodBaselineWorkflow,auditSceneLodHealth,formatSceneLodHealth,captureLodSerialization,captureLodCreationLifecycle,RATIOS};
