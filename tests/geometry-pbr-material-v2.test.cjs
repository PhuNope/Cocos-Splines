'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {makePbrMaterial,preflightPbrMaterial,createPbrMaterial,EFFECT_UUID}=require('../dist/SplinePbrMaterialAsset');
const {encodeBakedTexturePng}=require('../dist/SplineGeometryTexturePng');
const channels=['albedo','normal','orm','emissive'],roots=channels.map((_,i)=>'12345678-1234-1234-1234-123456789ab'+i);
const refs=Object.fromEntries(channels.map((c,i)=>[c,roots[i]+'@abcd'+i]));
const m=makePbrMaterial('road',refs),props=m._props[0],defines=m._defines[0];
assert.equal(m.__type__,'cc.Material');assert.equal(m._effectAsset.__uuid__,EFFECT_UUID);assert.equal(m._techIdx,0);
assert.equal(m._props.length,6);assert.equal(m._defines.length,6);
for(const k of ['USE_ALBEDO_MAP','USE_NORMAL_MAP','USE_PBR_MAP','USE_EMISSIVE_MAP'])assert.equal(defines[k],true);
assert.equal(defines.USE_OCCLUSION_MAP,undefined);
for(const k of ['occlusion','roughness','metallic','normalStrength'])assert.equal(props[k],1);
assert.equal(props.specularIntensity,.5);
for(const [k,c] of [['mainTexture','albedo'],['normalMap','normal'],['pbrMap','orm'],['emissiveMap','emissive']])assert.deepEqual(props[k],{__uuid__:refs[c],__expectedType__:'cc.Texture2D'});
assert.throws(()=>makePbrMaterial('road',{...refs,normal:roots[1]}),/references/);
assert.throws(()=>makePbrMaterial('road',{...refs,normal:refs.albedo}),/references/);
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pbr-material-'));
 const target=path.join(dir,'road_albedo.png'),mtl=path.join(dir,'road.mtl');
 const png=encodeBakedTexturePng({width:64,height:64,pixels:new Uint8Array(64*64*4)});
 const files=channels.map(channel=>({channel,content:png}));
 const metadata=new Map(roots.map((uuid,i)=>[uuid,{uuid,importer:'image',imported:true,userData:{type:'texture',fixAlphaTransparencyArtifacts:true},
  subMetas:{['abcd'+i]:{uuid:refs[channels[i]],importer:'texture',imported:true,userData:{imageUuidOrDatabaseUri:uuid,wrapModeS:'repeat'}}}}]));
 let saves=0,refresh=0,failRefresh=false;
 const request=async(service,cmd,id,content)=>{
  assert.equal(service,'asset-db');
  if(cmd==='query-uuid')return roots[channels.findIndex(c=>id.endsWith('_'+c+'.png'))];
  if(cmd==='query-asset-meta')return JSON.parse(JSON.stringify(metadata.get(id)));
  if(cmd==='save-asset-meta'){saves++;metadata.set(id,JSON.parse(content));return true;}
  if(cmd==='refresh-asset'){refresh++;return !failRefresh;}
  throw Error(cmd);
 };
 try{
  for(const f of files)fs.writeFileSync(path.join(dir,'road_'+f.channel+'.png'),f.content);
  fs.writeFileSync(mtl+'.meta','keep');assert.throws(()=>preflightPbrMaterial(target,dir),/already exists/);fs.unlinkSync(mtl+'.meta');
  const broken={...metadata.get(roots[3]),subMetas:{}},old=metadata.get(roots[3]);metadata.set(roots[3],broken);
  await assert.rejects(createPbrMaterial(target,dir,files,{request}),/Texture2D/);assert.equal(saves,0);assert(!fs.existsSync(mtl));metadata.set(roots[3],old);
  failRefresh=true;
  const result=await createPbrMaterial(target,dir,files,{request});
  assert.equal(result.refreshPending,true);assert.equal(result.assetUrl,'db://assets/road.mtl');assert.deepEqual(result.textureUuids,refs);
  assert.equal(saves,4);assert.equal(refresh,1);assert.deepEqual(JSON.parse(fs.readFileSync(mtl,'utf8')),m);
  for(const meta of metadata.values()){assert.equal(meta.userData.fixAlphaTransparencyArtifacts,false);const t=Object.values(meta.subMetas)[0];assert.equal(t.userData.wrapModeS,'clamp-to-edge');assert.equal(t.userData.mipfilter,'none');}
  await assert.rejects(createPbrMaterial(target,dir,files,{request}),/already exists/);
  fs.unlinkSync(mtl);fs.writeFileSync(target,'changed');
  await assert.rejects(createPbrMaterial(target,dir,files,{request}),/changed/);assert(!fs.existsSync(mtl));
  fs.writeFileSync(target,png);
  await assert.rejects(createPbrMaterial(target,dir,files,{request,assertCurrent(){throw Error('selection changed');}}),/selection changed/);
  assert(!fs.existsSync(mtl));
  const filesystem={...fs,writeFileSync(fd,content){fs.writeFileSync(fd,String(content).slice(0,10));throw Error('write failed');}};
  await assert.rejects(createPbrMaterial(target,dir,files,{request,filesystem}),/write failed/);assert(!fs.existsSync(mtl));
  assert.equal(fs.readdirSync(dir).length,4);
  console.log('PBR MATERIAL V2 PASS: actual UUIDs, unit factors, metadata verification, exclusive write and partial-success guards.');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
