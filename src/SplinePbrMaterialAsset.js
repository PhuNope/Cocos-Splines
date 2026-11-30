'use strict';
/** Creator 3.8.8 material generation; only newly baked PNG import settings
 * may change. Resolve actual Texture2D subasset UUIDs; never guess a suffix. */
const fs=require('node:fs'),path=require('node:path');
const EFFECT_UUID='c8f66d17-351a-48da-a12c-0212d28575c4';
const CHANNELS=Object.freeze(['albedo','normal','orm','emissive']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const textureUuid=(v,root)=>typeof v==='string'&&v.startsWith(root+'@')&&/^[0-9a-f]{5,32}$/i.test(v.slice(root.length+1));
const object=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const sampler=Object.freeze({wrapModeS:'clamp-to-edge',wrapModeT:'clamp-to-edge',minfilter:'linear',magfilter:'linear',mipfilter:'none',anisotropy:0});
function validatePath(file,assetsRoot,filesystem){
 if(typeof file!=='string'||!path.isAbsolute(file)||typeof assetsRoot!=='string'||!path.isAbsolute(assetsRoot))
  throw Error('Material requires absolute project Assets paths.');
 const root=path.resolve(assetsRoot),target=path.resolve(file),rel=path.relative(root,target);
 if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Material destination must be inside Project/assets.');
 let cursor=root;
 for(const segment of ['',...rel.split(path.sep).slice(0,-1)]){
  cursor=path.join(cursor,segment);const stat=filesystem.lstatSync(cursor);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Material requires real asset directories.');
 }
 return {target,assetUrl:'db://assets/'+rel.split(path.sep).join('/')};
}
function absent(file,filesystem){
 try{filesystem.lstatSync(file);throw Error('Material destination already exists: '+file);}
 catch(error){if(error?.code!=='ENOENT')throw error;}
}
function preflightPbrMaterial(albedoPath,assetsRoot,{filesystem=fs}={}){
 if(typeof albedoPath!=='string'||!albedoPath.endsWith('_albedo.png'))throw Error('Material requires _albedo.png destination.');
 const result=validatePath(albedoPath.slice(0,-'_albedo.png'.length)+'.mtl',assetsRoot,filesystem);
 absent(result.target,filesystem);absent(result.target+'.meta',filesystem);return result;
}
function parseTextureMeta(value,root){
 const meta=typeof value==='string'?JSON.parse(value):value;
 if(!object(meta)||meta.uuid!==root||meta.importer!=='image'||meta.imported!==true||!object(meta.userData)||!object(meta.subMetas))
  throw Error('AssetDB image import not ready or unsupported metadata.');
 const textures=Object.values(meta.subMetas).filter(s=>s?.importer==='texture');
 if(textures.length!==1)throw Error('Expected exactly one imported Texture2D subasset.');
 const t=textures[0];
 if(t.imported!==true||!textureUuid(t.uuid,root)||!object(t.userData)||t.userData.imageUuidOrDatabaseUri!==root)
  throw Error('Invalid Texture2D subasset reference.');
 return {meta,texture:t};
}
function makePbrMaterial(name,refs){
 if(typeof name!=='string'||!name||name.length>200||!object(refs)||Object.keys(refs).length!==4||
    CHANNELS.some(k=>typeof refs[k]!=='string'||!UUID.test(refs[k].split('@')[0])||!textureUuid(refs[k],refs[k].split('@')[0]))||
    new Set(CHANNELS.map(k=>refs[k])).size!==4)throw Error('Invalid PBR material texture references.');
 const ref=k=>({__uuid__:refs[k],__expectedType__:'cc.Texture2D'});
 const vec3={__type__:'cc.Vec3',x:1,y:1,z:1};
 // Creator 3.8.8 opaque technique has six passes sharing propertyIndex 0.
 const defines={USE_ALBEDO_MAP:true,USE_NORMAL_MAP:true,USE_PBR_MAP:true,USE_EMISSIVE_MAP:true,
  ALBEDO_UV:'v_uv',NORMAL_UV:'v_uv',DEFAULT_UV:'v_uv',EMISSIVE_UV:'v_uv'};
 const props={mainColor:{__type__:'cc.Color',r:255,g:255,b:255,a:255},albedoScale:vec3,
  tilingOffset:{__type__:'cc.Vec4',x:1,y:1,z:0,w:0},occlusion:1,roughness:1,metallic:1,normalStrength:1,
  specularIntensity:.5,emissiveScale:{...vec3},mainTexture:ref('albedo'),normalMap:ref('normal'),pbrMap:ref('orm'),emissiveMap:ref('emissive')};
 return {__type__:'cc.Material',_name:name,_objFlags:0,__editorExtras__:{},_native:'',
  _effectAsset:{__uuid__:EFFECT_UUID,__expectedType__:'cc.EffectAsset'},_techIdx:0,
  _defines:[defines,...Array.from({length:5},()=>({}))],_states:Array.from({length:6},()=>({})),
  _props:[props,...Array.from({length:5},()=>({}))]};
}
async function createPbrMaterial(albedoPath,assetsRoot,files,{filesystem=fs,request,assertCurrent=()=>{}}={}){
 if(typeof request!=='function'||typeof assertCurrent!=='function'||!Array.isArray(files)||files.length!==4||
    Array.from(files).some((f,i)=>f?.channel!==CHANNELS[i]||!Buffer.isBuffer(f.content)))
  throw Error('Invalid PBR material creation request.');
 const target=preflightPbrMaterial(albedoPath,assetsRoot,{filesystem}),stem=albedoPath.slice(0,-'_albedo.png'.length);
 const inputs=files.map(f=>({...validatePath(stem+'_'+f.channel+'.png',assetsRoot,filesystem),channel:f.channel,content:f.content}));
 function verifyInput(f){
  assertCurrent();validatePath(f.target,assetsRoot,filesystem);
  const stat=filesystem.lstatSync(f.target);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==f.content.length||!filesystem.readFileSync(f.target).equals(f.content))
   throw Error('Baked PNG changed before material creation: '+f.channel);
 }
 // Resolve all references before modifying any import metadata.
 const prepared=[];
 for(const f of inputs){
  verifyInput(f);const uuid=await request('asset-db','query-uuid',f.assetUrl);verifyInput(f);
  if(typeof uuid!=='string'||!UUID.test(uuid))throw Error('AssetDB image UUID unavailable: '+f.channel);
  const parsed=parseTextureMeta(await request('asset-db','query-asset-meta',uuid),uuid);verifyInput(f);
  prepared.push({f,uuid,meta:JSON.stringify(parsed.meta),textureUuid:parsed.texture.uuid});
 }
 if(new Set(prepared.map(p=>p.uuid)).size!==4)throw Error('PBR image UUIDs must be distinct.');
 const refs={};
 for(const p of prepared){
  verifyInput(p.f);const current=parseTextureMeta(await request('asset-db','query-asset-meta',p.uuid),p.uuid);verifyInput(p.f);
  if(JSON.stringify(current.meta)!==p.meta)throw Error('Texture import metadata changed: '+p.f.channel);
  const next=JSON.parse(p.meta),t=parseTextureMeta(next,p.uuid).texture;
  Object.assign(t.userData,sampler);next.userData.fixAlphaTransparencyArtifacts=false;
  // builtin-standard explicitly decodes albedo/emissive sRGB. Do not invent
  // undocumented color-space or platform compression metadata fields.
  if(JSON.stringify(next)!==p.meta){
   const result=await request('asset-db','save-asset-meta',p.uuid,JSON.stringify(next));verifyInput(p.f);
   if(result===false)throw Error('Texture import settings update failed: '+p.f.channel);
  }
  const verified=parseTextureMeta(await request('asset-db','query-asset-meta',p.uuid),p.uuid);verifyInput(p.f);
  if(verified.texture.uuid!==p.textureUuid||Object.entries(sampler).some(([k,v])=>verified.texture.userData[k]!==v)||
     verified.meta.userData.fixAlphaTransparencyArtifacts!==false)throw Error('Texture import settings not ready: '+p.f.channel);
  refs[p.f.channel]=verified.texture.uuid;
 }
 for(const f of inputs)verifyInput(f);
 preflightPbrMaterial(albedoPath,assetsRoot,{filesystem});
 const content=JSON.stringify(makePbrMaterial(path.basename(target.target,'.mtl'),refs),null,2)+'\n';
 let fd,identity;
 try{
  assertCurrent();fd=filesystem.openSync(target.target,'wx',0o644);identity=filesystem.fstatSync(fd);
  filesystem.writeFileSync(fd,content);filesystem.closeSync(fd);fd=undefined;
 }catch(error){
  if(fd!==undefined)try{filesystem.closeSync(fd);}catch{}
  if(identity)try{const stat=filesystem.lstatSync(target.target);if(stat.dev===identity.dev&&stat.ino===identity.ino)filesystem.unlinkSync(target.target);}catch{}
  throw error;
 }
 let refreshPending=false;
 try{if(await request('asset-db','refresh-asset',target.assetUrl)===false)throw Error('AssetDB refresh returned false.');}catch{refreshPending=true;}
 return {assetUrl:target.assetUrl,textureUuids:refs,refreshPending};
}
module.exports={EFFECT_UUID,makePbrMaterial,preflightPbrMaterial,createPbrMaterial};
