'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {readLodPackage,resolveLodPrefabs,createLodHierarchy,createLodGroupWorkflow,RATIOS}=require('../dist/SplinePbrLodGroup');
const {buildPbrLodPackage}=require('../dist/SplineGeometryMeshBake');
const geometry={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2],triangleMaterialSlots:[0,0]};
const t=Array(4).fill([1,0,0,1]).flat(),base={outputId:'road',geometry,sourceTangents:t,destinationTangents:t};
const o={...base,albedo:{albedoSlots:[{slot:0,rgba:[255,255,255,255]}],sourceTextureSlots:[]},
 emissive:{albedoSlots:[{slot:0,rgba:[0,0,0,255]}],sourceTextureSlots:[]},
 ormSlots:[{slot:0,occlusionStrength:1,roughness:.5,metallic:0}],normalSlots:[{slot:0}]};
const pack=buildPbrLodPackage({levels:[{lodLevel:0,outputs:[o]},{lodLevel:1,outputs:[base]},{lodLevel:2,outputs:[base]}]},
 {mode:'pbrGlb',outputId:'road',resolution:64,gutterPixels:0,lodPack:true});
const roots=[0,1,2].map(i=>'12345678-1234-1234-1234-123456789ab'+i);
const uuids=roots.map((u,i)=>u+'@abcd'+i);
let id=0;
class Node{
 constructor(name){this.name=name;this.uuid='node-'+(++id);this.children=[];this.components=[];this.active=true;this.isValid=true;}
 get parent(){return this._parent;}
 set parent(p){if(this._parent)this._parent.children=this._parent.children.filter(c=>c!==this);this._parent=p;if(p)p.children.push(this);}
 removeFromParent(){this.parent=null;}
 destroy(){this.isValid=false;this.removeFromParent();}
 addComponent(C){const c=new C();this.components.push(c);return c;}
}
class MeshRenderer{constructor(){this.enabled=true;this.mesh={struct:{primitives:[{indexView:{count:6}}]}};}}
class Prefab{}
class LOD{get rendererCount(){return this.renderers.length;}}
class LODGroup{get lodCount(){return this.LODs.length;}recalculateBounds(){this.objectSize=2;}}
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lod-group-'));
 try{
  for(const f of pack.files)fs.writeFileSync(path.join(dir,'road_LOD'+f.lodLevel+'.glb'),f.content);
  const file=path.join(dir,'road_LOD0.glb'),read=readLodPackage(file,dir);
  assert.deepEqual(read.files.map(f=>f.triangles),[2,2,2]);
  assert.throws(()=>readLodPackage(path.join(dir,'road_LOD1.glb'),dir),/_LOD0/);
  fs.writeFileSync(path.join(dir,'road_LOD2.glb'),pack.files[0].content);
  assert.throws(()=>readLodPackage(file,dir),/LOD2/);
  fs.writeFileSync(path.join(dir,'road_LOD2.glb'),pack.files[2].content);
  let bad=false;
  const request=async(_,cmd,key)=>{
   if(cmd==='query-uuid')return roots[Number(key.match(/LOD(\d)/)[1])];
   if(cmd==='query-asset-meta'){const i=roots.indexOf(key);return {uuid:key,importer:'gltf',imported:true,subMetas:{s:{importer:'gltf-scene',uuid:uuids[i],imported:!bad,userData:{gltfIndex:0}}}};}
   if(cmd==='query-asset-info')return {uuid:key,type:'cc.Prefab'};
   throw Error(cmd);
  };
  const prefabs=await resolveLodPrefabs(read,{request,assertCurrent:async()=>{}});
  assert.deepEqual(prefabs.map(p=>p.uuid),uuids);
  bad=true;await assert.rejects(resolveLodPrefabs(read,{request,assertCurrent:async()=>{}}),/prefab/);bad=false;
  const scene=new Node('Scene'),spec={sceneUuid:scene.uuid,name:read.name,prefabs};
  let fail=false;
  const cc={Node,MeshRenderer,Prefab,LOD,LODGroup,director:{getScene:()=>scene},
   assetManager:{loadAny(uuid,cb){assert(uuids.includes(uuid));cb(null,new Prefab());}},
   instantiate(){const n=new Node('model');n.addComponent(MeshRenderer);if(fail)n.addComponent(class Bad{});return n;}};
  const result=await createLodHierarchy(spec,cc);
  assert.deepEqual(result.rendererCounts,[1,1,1]);assert.deepEqual(result.ratios,RATIOS);
  const root=scene.children[0],group=root.components[0];
  assert.deepEqual(root.children.map(n=>n.name),['LOD0','LOD1','LOD2']);
  assert.equal(group.LODs[2].renderers[0],root.children[2].children[0].components[0]);
  fail=true;await assert.rejects(createLodHierarchy(spec,cc),/static MeshRenderers/);assert.equal(scene.children.length,1);fail=false;
  let removed=0,snapshots=0;
  const adapter={assertCurrent:async()=>{},create:async()=>({ok:true,uuid:'created',sceneUuid:scene.uuid}),snapshot:async()=>{snapshots++;return false;},remove:async()=>{removed++;},select:()=>{}};
  await assert.rejects(createLodGroupWorkflow(spec,adapter),/snapshot/);assert.equal(removed,1);assert.equal(snapshots,1);
  const ok=await createLodGroupWorkflow(spec,{...adapter,snapshot:async()=>true});assert.equal(ok.created,true);
  console.log('PBR LOD GROUP PASS: real package inspection, imported prefab IDs, native API mock, hierarchy and cleanup.');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
