'use strict';
/** Bounded imported PBR LOD setup. No native serializer or guessed subasset IDs.
 * This module is shared by the main and scene processes. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {inspectLodProvenance,verifyLodProvenance}=require('./SplinePbrLodProvenance');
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
function readLodPackage(lod0Path,assetsRoot,{filesystem=fs}={}){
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
  return {lodLevel,assetUrl:'db://assets/'+path.relative(root,file).split(path.sep).join('/'),
   digest:crypto.createHash('sha256').update(bytes).digest('hex'),...inspectGlb(bytes,lodLevel),provenance:inspectLodProvenance(bytes,lodLevel)};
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
function validSpec(spec){
 return typeof spec?.sceneUuid==='string'&&spec.sceneUuid.length>0&&typeof spec.name==='string'&&spec.name.length>0&&spec.name.length<=180&&
  Array.isArray(spec.prefabs)&&spec.prefabs.length===3&&Array.from(spec.prefabs).every((p,i)=>p?.lodLevel===i&&PREFAB.test(p.uuid||'')&&
   Number.isInteger(p.triangles)&&p.triangles>0)&&new Set(spec.prefabs.map(p=>p.uuid)).size===3&&
  (spec.alignment===undefined||validAlignment(spec.alignment));
}
/** Native LOD APIs verified against Creator 3.8.8 lodgroup-component.ts.
 * Load all prefab assets before attaching a new root. Only MeshRenderers are
 * allowed (no scripts, nested LODGroups, lights, cameras or colliders). */
async function createLodHierarchy(spec,cc){
 if(!validSpec(spec)||!cc?.LOD||!cc.LODGroup||!cc.Prefab||!cc.MeshRenderer||!cc.Node)throw Error('Invalid LOD hierarchy request or missing native API.');
 const scene=cc.director.getScene(),assertScene=()=>{
  if(!scene||scene.uuid!==spec.sceneUuid||scene.isValid===false||cc.director.getScene()!==scene)throw Error('Scene changed during LOD setup.');
 };
 const assertSource=()=>{assertScene();if(spec.alignment)assertLodAlignment(scene,spec.alignment,cc);};
 assertSource();
 const assets=[];
 for(const p of spec.prefabs){
  const asset=await new Promise((resolve,reject)=>cc.assetManager.loadAny(p.uuid,(error,value)=>error?reject(error):resolve(value)));
  assertSource();if(!(asset instanceof cc.Prefab))throw Error('Imported asset is not a Prefab.');
  assets.push(asset);
 }
 let root=null,attached=false;
 try{
  root=new cc.Node(spec.name);
  if(spec.alignment){
   root.setPosition(...spec.alignment.position);root.setRotation(...spec.alignment.rotation);root.setScale(...spec.alignment.scale);
  }
  const levels=[],rendererCounts=[];
  for(let i=0;i<3;i++){
   const holder=new cc.Node('LOD'+i);holder.parent=root;
   const instance=cc.instantiate(assets[i]);if(!(instance instanceof cc.Node))throw Error('Cannot instantiate LOD prefab.');
   instance.parent=holder;
   const renderers=[],stack=[instance];let count=0,triangles=0;
   while(stack.length){
    const node=stack.pop();if(++count>512||node.active===false)throw Error('LOD prefab contains inactive or excessive nodes.');
    for(const c of node.components){
     if(!(c instanceof cc.MeshRenderer)||c.enabled===false||!c.mesh)throw Error('LOD prefab must contain only active static MeshRenderers.');
     const primitives=c.mesh.struct?.primitives;
     if(!Array.isArray(primitives)||!primitives.length)throw Error('Imported mesh has no primitives.');
     for(const primitive of primitives){
      const n=primitive.indexView?.count;
      if(!Number.isInteger(n)||n<3||n%3)throw Error('Expected indexed imported triangles.');
      triangles+=n/3;
     }
     renderers.push(c);
    }
    for(const child of node.children)stack.push(child);
   }
   if(!renderers.length||renderers.length>128||triangles!==spec.prefabs[i].triangles)throw Error('Imported LOD renderer/triangle counts do not match export.');
   const lod=new cc.LOD();lod.screenUsagePercentage=RATIOS[i];lod.renderers=renderers;
   levels.push(lod);rendererCounts.push(renderers.length);
  }
  assertSource();
  // Activate only after the entire new subtree is ready. Source prefab
  // assets are never modified; the engine owns their instantiated references.
  root.parent=scene;attached=true;
  if(spec.alignment&&!nearMatrix(matrixArray(root.worldMatrix),spec.alignment.matrix))
   throw Error('LODGroup root world transform does not match the source; Scene root transform may not be identity.');
  const group=root.addComponent(cc.LODGroup);group.LODs=levels;group.recalculateBounds();
  if(group.lodCount!==3||!Number.isFinite(group.objectSize)||group.objectSize<=0||
     group.LODs.some((l,i)=>l.screenUsagePercentage!==RATIOS[i]||l.rendererCount!==rendererCounts[i]))
   throw Error('Native LODGroup verification failed.');
  assertSource();
  return {ok:true,uuid:root.uuid,sceneUuid:scene.uuid,rendererCounts,ratios:[...RATIOS],objectSize:group.objectSize,
   placement:spec.alignment?'source-transform':'scene-origin'};
 }catch(error){
  if(root){if(attached&&root.parent===scene)root.removeFromParent();root.destroy();}
  throw error;
 }
}
async function createLodGroupWorkflow(spec,{assertCurrent,create,snapshot,remove,select}){
 if(!validSpec(spec))throw Error('Invalid LOD setup request.');
 let created=null,recorded=false;
 try{
  await assertCurrent();
  const r=await create(spec);
  if(!r?.ok||typeof r.uuid!=='string'||!r.uuid)throw Error(r?.error||'Native LOD hierarchy creation failed.');
  created=r.uuid;
  if(r.sceneUuid!==spec.sceneUuid)throw Error('Scene changed during LOD creation.');
  await assertCurrent();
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
  throw Error(String(error?.message||error)+cleanup);
 }
}
module.exports={readLodPackage,resolveLodPrefabs,assertLodPrefabsCurrent,createLodHierarchy,createLodGroupWorkflow,captureLodAlignment,assertLodAlignment,RATIOS};
