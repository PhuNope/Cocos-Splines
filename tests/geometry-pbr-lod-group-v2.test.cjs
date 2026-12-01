'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {readLodPackage,resolveLodPrefabs,assertLodPrefabsCurrent,createLodHierarchy,validateLodHierarchy,createLodGroupWorkflow,captureLodAlignment,formatLodDiagnostics,assertCreatedLodIntegrity,auditExistingLodGroup,formatLodAudit,revalidateExistingLodGroup,planLodBaselineRefresh,commitLodBaselineRefresh,rollbackLodBaselineRefresh,refreshLodBaselineWorkflow,auditSceneLodHealth,formatSceneLodHealth,captureLodSerialization,captureLodCreationLifecycle,RATIOS}=require('../dist/SplinePbrLodGroup');
const {buildPbrLodPackage}=require('../dist/SplineGeometryMeshBake');
const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
const {inspectLodTextures,formatTextureInspection}=require('../dist/SplineLodTextureInspection');
const {parseInspection,compareInspection}=require('../docs/native-qa/compare-lod-textures.cjs');
const {parseSnapshot,compareSnapshots}=require('../docs/native-qa/compare-lod-serialization.cjs');
const {parseLifecycle,validateCreationLifecycle}=require('../docs/native-qa/validate-lod-creation-lifecycle.cjs');
const {createManifest,review}=require('../docs/native-qa/lod-qa-acceptance.cjs');
const lifecycleEvidenceCrypto=require('node:crypto');
const {makeReport,validateReport,writeNewHealthReport,readHealthReport,compareHealthReports}=require('../dist/SplineLodHealthReport');
const {unsealLodGlb,inspectLodProvenance,createLodSourceProof,compareLodSourceProof}=require('../dist/SplinePbrLodProvenance');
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
 addComponent(C){const c=new C();c.uuid='component-'+(++id);this.components.push(c);return c;}
 get position(){return this.worldPosition??{x:0,y:0,z:0};}
 get rotation(){return this.worldRotation??{x:0,y:0,z:0,w:1};}
 get scale(){return this.worldScale??{x:1,y:1,z:1};}
 setPosition(x,y,z){this.worldPosition={x,y,z};}
 setRotation(x,y,z,w){this.worldRotation={x,y,z,w};}
 setScale(x,y,z){this.worldScale={x,y,z};}
 get worldMatrix(){return this.matrixOverride??Mat4.fromRTS(new Mat4(),this.worldRotation??{x:0,y:0,z:0,w:1},this.worldPosition??{x:0,y:0,z:0},this.worldScale??{x:1,y:1,z:1});}
}
// Minimal independent matrix composer for the native API mock.
class Mat4{static fromRTS(out,q,p,s){const {x,y,z,w}=q;const a=[(1-2*y*y-2*z*z)*s.x,2*(x*y+z*w)*s.x,2*(x*z-y*w)*s.x,0,2*(x*y-z*w)*s.y,(1-2*x*x-2*z*z)*s.y,2*(y*z+x*w)*s.y,0,2*(x*z+y*w)*s.z,2*(y*z-x*w)*s.z,(1-2*x*x-2*y*y)*s.z,0,p.x,p.y,p.z,1];a.forEach((v,i)=>out['m'+String(i).padStart(2,'0')]=v);return out;}}
class GraphRenderer{constructor(){this.uuid='graph-component';this.enabled=true;}}
class MeshRenderer{constructor(){this.enabled=true;this.mesh={uuid:'mesh-'+(++id),struct:{primitives:[{indexView:{count:6}}]}};}}
class Prefab{}
class LOD{get rendererCount(){return this.renderers.length;}}
class LODGroup{get lodCount(){return this.LODs.length;}recalculateBounds(){this.objectSize=2;this.localBoundaryCenter={x:0,y:0,z:0};}}
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lod-group-'));
 try{
  for(const f of pack.files)fs.writeFileSync(path.join(dir,'road_LOD'+f.lodLevel+'.glb'),f.content);
  const file=path.join(dir,'road_LOD0.glb'),read=readLodPackage(file,dir);
  assert.deepEqual(read.files.map(f=>f.triangles),[2,2,2]);
  const strictRead=readLodPackage(file,dir,{verifyPositions:true});
  assert(strictRead.files.every(f=>/^[0-9a-f]{64}$/.test(f.positionProof)));
  assert(read.files.every(f=>f.positionProof===undefined));
  const attrRead=readLodPackage(file,dir,{verifyAttributes:true});
  const frameRead=readLodPackage(file,dir,{verifyTangentFrame:true});
  const materialRead=readLodPackage(file,dir,{verifyMaterials:true});
  const pixelRead=readLodPackage(file,dir,{verifyTextures:true});
  assert(pixelRead.files.every(f=>f.textureProof.length===4&&f.textureProof.every(t=>t.width===64&&t.height===64&&/^[0-9a-f]{64}$/.test(t.digest))));
  assert(materialRead.files.every(f=>f.materialProof.length===1&&f.materialProof[0].name==='road_group_0'&&f.materialProof[0].raw===f.tangentFrameProof.raw));
  assert(frameRead.files.every((f,i)=>f.positionProof===attrRead.files[i].positionProof&&f.attributeProof.raw===attrRead.files[i].attributeProof.raw&&/^[0-9a-f]{64}$/.test(f.tangentFrameProof.raw)));
  assert(attrRead.files.every((f,i)=>f.positionProof===strictRead.files[i].positionProof&&/^[0-9a-f]{64}$/.test(f.attributeProof.raw)&&/^[0-9a-f]{64}$/.test(f.attributeProof.flippedV)));
  assert.equal(read.provenance.status,'verified');assert.equal(read.provenance.packageId,pack.report.packageId);
  assert.equal(read.provenance.source,undefined);
  const captured={sourceIdentity:{sceneUuid:'scene',nodeUuid:'source',componentUuid:'renderer'},
   levels:[{lodLevel:0,outputs:[o]},{lodLevel:1,outputs:[base]},{lodLevel:2,outputs:[base]}]};
  const options={mode:'pbrGlb',outputId:'road',resolution:64,gutterPixels:0,lodPack:true};
  const proof=createLodSourceProof(captured,[o],options);
  assert.equal(compareLodSourceProof(proof,proof).status,'matched');
  assert.equal(compareLodSourceProof(proof,{...proof,nodeUuid:'another'}).status,'identity-mismatch');
  assert.equal(compareLodSourceProof(proof,{...proof,geometryDigest:'a'.repeat(64)}).status,'geometry-stale');
  const changed={...o,ormSlots:[{...o.ormSlots[0],roughness:.2}]};
  const changedCapture={...captured,levels:[{lodLevel:0,outputs:[changed]},...captured.levels.slice(1)]};
  assert.equal(compareLodSourceProof(proof,createLodSourceProof(changedCapture,[changed],options)).status,'material-stale');
  const linked=buildPbrLodPackage({levels:captured.levels,sourceProof:proof},options);
  assert.notEqual(linked.report.packageId,pack.report.packageId);
  for(const f of linked.files){
   assert.deepEqual(inspectLodProvenance(f.content,f.lodLevel).source,proof);
   assert.deepEqual(unsealLodGlb(f.content,f.lodLevel),unsealLodGlb(pack.files[f.lodLevel].content,f.lodLevel));
   fs.writeFileSync(path.join(dir,'road_LOD'+f.lodLevel+'.glb'),f.content);
  }
  assert.deepEqual(readLodPackage(file,dir).provenance.source,proof);
  for(const f of pack.files)fs.writeFileSync(path.join(dir,'road_LOD'+f.lodLevel+'.glb'),f.content);
  const sibling=path.join(dir,'road_LOD2.glb'),original=pack.files[2].content;
  // Same topology/material groups and triangle count, different source color.
  const other={...o,albedo:{...o.albedo,albedoSlots:[{slot:0,rgba:[10,20,30,255]}]}};
  const otherPack=buildPbrLodPackage({levels:[{lodLevel:0,outputs:[other]},{lodLevel:1,outputs:[base]},{lodLevel:2,outputs:[base]}]},
   {mode:'pbrGlb',outputId:'road',resolution:64,gutterPixels:0,lodPack:true});
  assert.notEqual(otherPack.report.packageId,pack.report.packageId);
  fs.writeFileSync(sibling,otherPack.files[2].content);
  assert.throws(()=>readLodPackage(file,dir),/provenance mismatch/);
  const corrupt=Buffer.from(original);corrupt[corrupt.length-1]^=1;
  fs.writeFileSync(sibling,corrupt);assert.throws(()=>readLodPackage(file,dir),/integrity mismatch/);
  fs.writeFileSync(sibling,unsealLodGlb(original,2));assert.throws(()=>readLodPackage(file,dir),/Mixed legacy/);
  for(const f of pack.files)fs.writeFileSync(path.join(dir,'road_LOD'+f.lodLevel+'.glb'),unsealLodGlb(f.content,f.lodLevel));
  assert.equal(readLodPackage(file,dir).provenance.status,'legacy');
  for(const f of pack.files)fs.writeFileSync(path.join(dir,'road_LOD'+f.lodLevel+'.glb'),f.content);
  assert.equal(inspectLodProvenance(original,2).packageId,pack.report.packageId);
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
  const mappingAdapter={request,assertCurrent:async()=>{}};
  assert.deepEqual(await assertLodPrefabsCurrent(read,prefabs,mappingAdapter),prefabs);
  const newUuid=roots[1]+'@fffff';
  const changedMapping={...mappingAdapter,request:async(service,cmd,key)=>{
   if(cmd==='query-asset-meta'&&key===roots[1]){
    const m=await request(service,cmd,key);m.subMetas.s.uuid=newUuid;return m;
   }
   return request(service,cmd,key);
  }};
  await assert.rejects(assertLodPrefabsCurrent(read,prefabs,changedMapping),/mapping changed/);
  bad=true;await assert.rejects(assertLodPrefabsCurrent(read,prefabs,mappingAdapter),/prefab/);bad=false;
  await assert.rejects(assertLodPrefabsCurrent(read,[prefabs[0],,prefabs[2]],mappingAdapter),/Invalid confirmed/);
  assert.deepEqual(prefabs.map(p=>p.uuid),uuids);
  const scene=new Node('Scene'),spec={sceneUuid:scene.uuid,name:read.name,prefabs};
  let fail=false;
  const cc={Node,MeshRenderer,Prefab,LOD,LODGroup,director:{getScene:()=>scene},
   assetManager:{loadAny(uuid,cb){assert(uuids.includes(uuid));cb(null,new Prefab());}},
   instantiate(){const n=new Node('model');n.addComponent(MeshRenderer);if(fail)n.addComponent(class Bad{});return n;}};
  const result=await createLodHierarchy(spec,cc);
  assert.deepEqual(result.rendererCounts,[1,1,1]);assert.deepEqual(result.ratios,RATIOS);
  const root=scene.children[0],group=root.components[0];
  assert.equal(assertCreatedLodIntegrity(scene,result.uuid,result.hierarchyIntegrity,cc),true);
  const model=root.children[0].children[0];
  model.setPosition(1,0,0);assert.throws(()=>assertCreatedLodIntegrity(scene,result.uuid,result.hierarchyIntegrity,cc),/changed before snapshot/);model.setPosition(0,0,0);
  const oldMembers=group.LODs[0].renderers;group.LODs[0].renderers=group.LODs[1].renderers;
  assert.throws(()=>assertCreatedLodIntegrity(scene,result.uuid,result.hierarchyIntegrity,cc),/membership/);group.LODs[0].renderers=oldMembers;
  group.objectSize=3;assert.throws(()=>assertCreatedLodIntegrity(scene,result.uuid,result.hierarchyIntegrity,cc),/changed before snapshot/);group.objectSize=2;
  group.localBoundaryCenter.x=NaN;assert.throws(()=>assertCreatedLodIntegrity(scene,result.uuid,result.hierarchyIntegrity,cc),/bounds/);group.localBoundaryCenter.x=0;
  assert.equal(assertCreatedLodIntegrity(scene,result.uuid,result.hierarchyIntegrity,cc),true);
  const auditBefore=result.hierarchyIntegrity;
  const audited=auditExistingLodGroup(root,scene,cc);
  assert.equal(audited.status,'structurally-valid');assert.equal(audited.scope,'current-structure-only');
  assert.deepEqual(audited.levels.map(l=>[l.nodes,l.renderers,l.submeshes,l.triangles]),[[1,1,1,2],[1,1,1,2],[1,1,1,2]]);
  assert.deepEqual(audited.bounds,{center:[0,0,0],objectSize:2});
  assert.match(formatLodAudit(audited),/Current structure and recorded baseline only/);
  assert.equal(audited.baseline.status,'unrecorded');
  assert.equal(assertCreatedLodIntegrity(scene,result.uuid,auditBefore,cc),true);
  assert.equal(auditExistingLodGroup(model,scene,cc).status,'failed');
  assert.equal(auditExistingLodGroup(root,new Node('Other scene'),cc).failure.stage,'selection');
  const renderer=model.components[0];renderer.sharedMaterials=[null];
  model.setPosition(1,0,0);
  const warned=auditExistingLodGroup(root,scene,cc);
  assert.equal(warned.status,'structurally-valid');assert.equal(warned.levels[0].nonIdentityNodes,1);
  assert.equal(warned.levels[0].missingMaterialSlots,1);assert(warned.warnings.some(w=>/missing/.test(w)));
  model.setPosition(0,0,0);delete renderer.sharedMaterials;
  group.LODs[1].renderers=group.LODs[0].renderers;
  const failedAudit=auditExistingLodGroup(root,scene,cc);
  assert.equal(failedAudit.status,'failed');assert.equal(failedAudit.failure.stage,'renderer-membership');
  assert.equal(failedAudit.failure.lodLevel,1);assert.equal(failedAudit.levels.length,1);
  group.LODs[1].renderers=[root.children[1].children[0].components[0]];
  group.localBoundaryCenter.z=Infinity;assert.equal(auditExistingLodGroup(root,scene,cc).failure.stage,'native-bounds');group.localBoundaryCenter.z=0;
  assert.equal(assertCreatedLodIntegrity(scene,result.uuid,auditBefore,cc),true);
  class Baseline{constructor(){this.record='';}}
  const baselineCc={...cc,js:{getClassByName:n=>n==='Splines.SplinePbrLodBaseline'?Baseline:undefined}};
  const packageRecord={status:'verified',packageId:read.provenance.packageId,fileDigests:read.files.map(f=>f.digest)};
  const recorded=await createLodHierarchy({...spec,packageRecord},baselineCc);
  const saved=scene.children.find(n=>n.uuid===recorded.uuid),marker=saved.components.find(c=>c instanceof Baseline);
  assert.equal(recorded.baselineRecorded,true);
  assert.equal(auditExistingLodGroup(saved,scene,baselineCc).baseline.status,'matched');
  const rawRecord=marker.record;
  {
   // Independent mock Scene; actual engine Undo/Redo remains native QA.
   const sandbox=new Node('Lifecycle Scene'),source=new Node('Unrelated source');source.parent=sandbox;source.addComponent(GraphRenderer);
   const lifecycleCc={...baselineCc,director:{getScene:()=>sandbox},instantiate(){const n=new Node('model'),r=n.addComponent(MeshRenderer);r.sharedMaterials=[{uuid:'fixture-material'}];return n;}};
   const capture=i=>({...captureLodCreationLifecycle(sandbox,lifecycleCc),pluginVersion:'0.9.12',capturedAt:new Date(Date.UTC(2026,0,1,0,0,i)).toISOString()});
   const before=capture(0);
   const createdResult=await createLodHierarchy({...spec,sceneUuid:sandbox.uuid,packageRecord},lifecycleCc);
   const createdRoot=sandbox.children.find(n=>n.uuid===createdResult.uuid);
   const created=capture(1);assert.equal(created.status,'captured');
   createdRoot.removeFromParent();const undo=capture(2);createdRoot.parent=sandbox;const redo=capture(3);
   assert.equal(validateCreationLifecycle([before,created,undo,redo]).status,'matched-reported-lifecycle');
   assert.equal(validateCreationLifecycle([before,parseLifecycle('[CocosSplinesLodCreationLifecycle] '+JSON.stringify(created)),undo,redo]).createdRootUuid,createdRoot.uuid);
   source.setPosition(1,0,0);
   assert(validateCreationLifecycle([before,created,undo,capture(3)]).issues.some(i=>i.kind==='redo-drift'&&i.rootUuid===source.uuid));
   source.setPosition(0,0,0);
   assert(validateCreationLifecycle([before,created,capture(2),redo]).issues.some(i=>i.kind==='root-still-present-after-undo'));
   createdRoot.removeFromParent();
   assert(validateCreationLifecycle([before,created,undo,capture(3)]).issues.some(i=>i.kind==='root-missing-after-redo'));
   createdRoot.parent=sandbox;
   const changed=JSON.parse(JSON.stringify(created));changed.roots[1].lod.baselineRecord='a'.repeat(64);
   assert(validateCreationLifecycle([before,changed,undo,redo]).issues.some(i=>i.kind==='redo-drift'&&i.field==='lod'));
   assert.throws(()=>validateCreationLifecycle([before,created,{...undo,visitedNodes:99},redo]),/node total/);
   assert.throws(()=>validateCreationLifecycle([before,created,{...undo,status:'incomplete'},redo]),/Incomplete/);
   // Feed real mock capture output through the manifest review, not handcrafted fingerprints.
   const evidenceDir=fs.mkdtempSync(path.join(dir,'lifecycle-evidence-'));
   try{
    const files=['before.json','created.json','undo.json','redo.json'];
    const write=(i,r)=>fs.writeFileSync(path.join(evidenceDir,files[i]),JSON.stringify(r));
    [before,created,undo,redo].forEach((r,i)=>write(i,r));
    const manifest=createManifest({buildSha:'a'.repeat(40),pluginVersion:'0.9.12',creator:'3.8.8',gizmos:'3.0.3',target:'editor',device:'fixture'});
    // Synthetic all-PASS manifest isolates the effect of automated blockers.
    for(const c of manifest.cases)Object.assign(c,{status:'PASS',observations:'Synthetic regression only',evidence:[files[0]]});
    const row=manifest.cases.find(c=>c.id==='automatic-group/LG03'),other=manifest.cases.find(c=>c.id==='baseline/LB04');
    for(const c of [row,other])Object.assign(c,{evidence:files.slice(),creationLifecycleEvidence:[{snapshots:files.slice()}]});
    let result=review(manifest,evidenceDir);
    assert.equal(result.status,'reported-pass-review-required');assert.equal(result.evidenceBlockers.length,0);
    const report=result.cases.find(c=>c.id===row.id).creationLifecycles[0];
    assert.equal(report.status,'matched-reported-lifecycle');assert.equal(report.createdRootUuid,createdRoot.uuid);
    assert.equal(report.buildAssociation,'operator-manifest-only');assert.equal(report.nativeAcceptance,'NOT_CERTIFIED');
    assert.deepEqual(report.inputs.map(i=>i.step),['before','created','undo','redo']);
    assert.equal(report.inputs[1].sha256,lifecycleEvidenceCrypto.createHash('sha256').update(fs.readFileSync(path.join(evidenceDir,files[1]))).digest('hex'));
    assert.equal(result.uniqueEvidenceFiles,4);
    // A single shared corrupted restoration must block both manual PASS cases.
    const drift=JSON.parse(JSON.stringify(redo));drift.roots[1].lod.baselineRecord='a'.repeat(64);
    write(3,drift);result=review(manifest,evidenceDir);
    assert.equal(result.status,'incomplete-or-failed');assert.equal(result.evidenceBlockers.length,2);
    assert(result.evidenceBlockers.every(b=>b.kind==='creation-lifecycle'&&b.issues.some(i=>i.kind==='redo-drift')));
    assert.equal(result.totals.PASS,manifest.cases.length);assert.equal(row.status,'PASS');
    write(3,redo);
    manifest.environment.pluginVersion='0.9.13';
    assert(review(manifest,evidenceDir).evidenceBlockers.every(b=>b.issues.some(i=>i.kind==='manifest-version-mismatch')));
    manifest.environment.pluginVersion='0.9.12';
    row.creationLifecycleEvidence[0].snapshots[2]=files[0];
    assert.throws(()=>review(manifest,evidenceDir),/four distinct listed/);
    row.creationLifecycleEvidence[0].snapshots=files.slice().reverse();
    assert.throws(()=>review(manifest,evidenceDir),/strictly increasing/);
    row.creationLifecycleEvidence[0].snapshots=files.slice();
    row.evidence.pop();assert.throws(()=>review(manifest,evidenceDir),/four distinct listed/);row.evidence=files.slice();
    write(2,{...undo,status:'incomplete'});
    assert.throws(()=>review(manifest,evidenceDir),/Incomplete Scene scan/);
    write(2,undo);
    row.creationLifecycleEvidence.push({snapshots:files.slice()});
    assert.throws(()=>review(manifest,evidenceDir),/Duplicate creation lifecycle/);
    row.creationLifecycleEvidence.pop();
    assert.equal(review(manifest,evidenceDir).evidenceBlockers.length,0);
   }finally{fs.rmSync(evidenceDir,{recursive:true,force:true});}
   assert.equal(sandbox.children.length,2);
   createdRoot.destroy();source.destroy();
  }
  {
   const renderers=saved.children.map(h=>h.children[0].components[0]);
   for(const r of renderers)r.sharedMaterials=[{uuid:'fixture-material'}];
   const initial=captureLodSerialization(saved,scene,baselineCc);
   assert.equal(initial.status,'captured');
   assert.equal(compareSnapshots(initial,parseSnapshot('[CocosSplinesLodSerialization] '+JSON.stringify(initial))).status,'unchanged-reported-fields');
   saved.setPosition(1,0,0);
   const moved=captureLodSerialization(saved,scene,baselineCc);
   assert(moved.placement!==initial.placement);assert.equal(moved.levels[0].assets,initial.levels[0].assets);
   assert(compareSnapshots(initial,moved).changed.includes('placement'));
   saved.setPosition(0,0,0);
   assert.equal(compareSnapshots(initial,captureLodSerialization(saved,scene,baselineCc)).status,'unchanged-reported-fields');
   const oldMesh=renderers[1].mesh.uuid;renderers[1].mesh.uuid='qa-mesh-change';
   assert(compareSnapshots(initial,captureLodSerialization(saved,scene,baselineCc)).changed.includes('LOD1.assets'));
   renderers[1].mesh.uuid=oldMesh;
   const oldUuid=renderers[0].uuid;renderers[0].uuid='qa-component-change';
   const identityChanged=compareSnapshots(initial,captureLodSerialization(saved,scene,baselineCc));
   assert(identityChanged.changed.includes('LOD0.identities')&&identityChanged.changed.includes('LOD0.membership'));
   renderers[0].uuid=oldUuid;
   marker.record=rawRecord+' ';
   assert(compareSnapshots(initial,captureLodSerialization(saved,scene,baselineCc)).changed.includes('baselineRecord'));
   marker.record=rawRecord;
   assert.equal(compareSnapshots(initial,captureLodSerialization(saved,scene,baselineCc)).status,'unchanged-reported-fields');
   assert.throws(()=>compareSnapshots(initial,{...initial,rootUuid:'another'}),/UUID differs/);
   for(const r of renderers)delete r.sharedMaterials;
   const limitedSnapshot=captureLodSerialization(saved,scene,baselineCc);
   assert.equal(limitedSnapshot.status,'limited');
   assert.equal(compareSnapshots(limitedSnapshot,limitedSnapshot).status,'review-required');
   assert.equal(marker.record,rawRecord);
  }
  // Scene health uses marked roots and generated-layout candidates only.
  const unrelated=new Node('Native custom LOD');unrelated.parent=scene;unrelated.addComponent(LODGroup);
  const orphan=new Node('Broken recorded root');orphan.parent=scene;orphan.addComponent(Baseline);
  const mixedHealth=auditSceneLodHealth(scene,baselineCc);
  assert.equal(mixedHealth.complete,true);assert.equal(mixedHealth.status,'failed');
  assert.equal(mixedHealth.groups.length,3);assert.equal(mixedHealth.otherNativeGroups,1);
  assert.equal(mixedHealth.totals.failed,1);assert.equal(mixedHealth.baselines.matched,1);assert.equal(mixedHealth.baselines.unrecorded,1);
  assert.deepEqual(mixedHealth.levels.map(l=>[l.groups,l.triangles]),[[2,4],[2,4],[2,4]]);
  assert.match(formatSceneLodHealth(mixedHealth,{maxDetails:1}),/2 more group/);
  assert.equal(auditSceneLodHealth(scene,baselineCc,{maxGroups:1}).complete,false);
  assert.equal(auditSceneLodHealth(scene,baselineCc,{maxNodes:1}).status,'incomplete');
  assert.equal(auditSceneLodHealth(new Node('Empty Scene'),baselineCc).status,'empty');
  assert.equal(auditSceneLodHealth(scene,cc).limitations.length,1);
  const exportedHealth=makeReport(mixedHealth,'0.9.12','2026-12-01T00:00:00.000Z');
  const healthFile=path.join(dir,'health.json');writeNewHealthReport(healthFile,exportedHealth);
  assert.deepEqual(readHealthReport(healthFile),exportedHealth);
  assert.throws(()=>writeNewHealthReport(healthFile,exportedHealth),/EEXIST/);
  assert.equal(compareHealthReports(exportedHealth,exportedHealth).status,'unchanged');
  const badHealth=JSON.parse(JSON.stringify(exportedHealth));badHealth.health.totals.failed++;
  assert.throws(()=>validateReport(badHealth),/totals/);
  const limited=makeReport(auditSceneLodHealth(scene,baselineCc,{maxGroups:1}),'0.9.12');
  assert.throws(()=>compareHealthReports(exportedHealth,limited),/Incomplete/);
  unrelated.destroy();orphan.destroy();
  const compared=compareHealthReports(exportedHealth,makeReport(auditSceneLodHealth(scene,baselineCc),'0.9.12'));
  assert.equal(compared.status,'changed');assert.equal(compared.removed.length,1);assert.equal(compared.otherNativeGroupsDelta,-1);
  assert.equal(marker.record,rawRecord);
  const recordedModel=saved.children[1].children[0];
  recordedModel.setPosition(2,0,0);
  assert.deepEqual(auditExistingLodGroup(saved,scene,baselineCc).baseline.changed,['LOD1']);
  recordedModel.setPosition(0,0,0);saved.setPosition(3,0,0);
  assert.deepEqual(auditExistingLodGroup(saved,scene,baselineCc).baseline.changed,['placement']);
  saved.setPosition(0,0,0);saved.components[0].objectSize=5;
  assert.deepEqual(auditExistingLodGroup(saved,scene,baselineCc).baseline.changed,['bounds']);
  saved.components[0].objectSize=2;
  recordedModel.components[0].mesh.uuid='changed-mesh';
  assert.deepEqual(auditExistingLodGroup(saved,scene,baselineCc).baseline.changed,['LOD1']);
  marker.record='{';assert.equal(auditExistingLodGroup(saved,scene,baselineCc).baseline.status,'invalid');
  marker.record=rawRecord;
  saved.destroy();
  await assert.rejects(createLodHierarchy({...spec,packageRecord},cc),/baseline component is not registered/);
  assert.equal(scene.children.length,1);
  const beforeValidation=scene.children.slice();
  const detached=await validateLodHierarchy(spec,{...cc,LOD:undefined,LODGroup:undefined});
  assert.equal(detached.validatedOnly,true);assert.equal(detached.uuid,undefined);assert.equal(detached.diagnostics.mode,'validate-only');
  assert.equal(detached.diagnostics.cleanup,'destroy-requested');assert.deepEqual(scene.children,beforeValidation);
  const strictSpec={...spec,prefabs:prefabs.map((p,i)=>({...p,positionProof:strictRead.files[i].positionProof}))};
  cc.gfx={AttributeName:{ATTR_POSITION:'a_position'},Format:{RGB32F:1},PrimitiveMode:{TRIANGLE_LIST:4}};
  const plainInstantiate=cc.instantiate;
  cc.instantiate=()=>{const node=plainInstantiate();node.setPosition(1,0,0);return node;};
  await assert.rejects(validateLodHierarchy(strictSpec,cc),e=>{assert.equal(e.lodDiagnostics.failure.stage,'node-transform');return true;});
  assert.equal(scene.children.length,1);cc.instantiate=plainInstantiate;
  let positionOffset=0,allowData=true;
  cc.instantiate=()=>{
   const n=plainInstantiate(),m=n.components[0].mesh;
   m.allowDataAccess=allowData;m.struct.primitives[0].primitiveMode=4;
   // Reordered vertices and reversed triangle order/winding are intentional.
   m.readAttributeFormat=()=>1;
   m.readAttribute=()=>new Float32Array([1+positionOffset,1,0,0,1,0,1,0,0,0,0,-0]);
   m.readIndices=()=>new Uint16Array([0,2,1,1,2,3]);return n;
  };
  const liveCc={...cc,js:baselineCc.js},liveSpec={...strictSpec,packageRecord};
  const liveResult=await createLodHierarchy(liveSpec,liveCc),liveRoot=scene.children.find(n=>n.uuid===liveResult.uuid);
  const liveBefore=revalidateExistingLodGroup(liveRoot,scene,liveSpec,liveCc);
  assert.equal(liveBefore.ok,true);assert.equal(liveBefore.diagnostics.levels.length,3);
  const wrong={...liveSpec,packageRecord:{...packageRecord,fileDigests:['a'.repeat(64),...packageRecord.fileDigests.slice(1)]}};
  assert.equal(revalidateExistingLodGroup(liveRoot,scene,wrong,liveCc).diagnostics.failure.stage,'recorded-package');
  positionOffset=.125;
  const changedLive=revalidateExistingLodGroup(liveRoot,scene,liveSpec,liveCc);
  assert.equal(changedLive.ok,false);assert.equal(changedLive.diagnostics.failure.stage,'position-proof');
  assert.equal(changedLive.diagnostics.structuralAudit.baseline.status,'matched');
  positionOffset=0;liveRoot.setPosition(2,0,0);
  const moved=revalidateExistingLodGroup(liveRoot,scene,liveSpec,liveCc);
  assert.equal(moved.ok,true);assert.deepEqual(moved.diagnostics.structuralAudit.baseline.changed,['placement']);
  const liveMarker=liveRoot.components.find(c=>c instanceof Baseline),originalRecord=liveMarker.record;
  const prepared=planLodBaselineRefresh(liveRoot,scene,liveSpec,liveCc);
  assert.equal(prepared.ok,true);assert.equal(prepared.plan.changed,true);assert.equal(liveMarker.record,originalRecord);
  liveRoot.setPosition(3,0,0);assert.throws(()=>commitLodBaselineRefresh(liveRoot,scene,liveSpec,prepared.plan,liveCc),/plan changed/);
  liveRoot.setPosition(2,0,0);
  const applied=commitLodBaselineRefresh(liveRoot,scene,liveSpec,prepared.plan,liveCc);
  assert.equal(applied.changed,true);assert.equal(auditExistingLodGroup(liveRoot,scene,liveCc).baseline.status,'matched');
  assert.equal(planLodBaselineRefresh(liveRoot,scene,liveSpec,liveCc).plan.changed,false);
  assert.equal(rollbackLodBaselineRefresh(liveRoot,scene,applied.receipt,liveCc),true);assert.equal(liveMarker.record,originalRecord);
  positionOffset=.125;assert.equal(planLodBaselineRefresh(liveRoot,scene,liveSpec,liveCc).ok,false);positionOffset=0;
  const stronger=JSON.parse(originalRecord);stronger.verification='pixels-sampler';liveMarker.record=JSON.stringify(stronger);
  assert.match(planLodBaselineRefresh(liveRoot,scene,liveSpec,liveCc).error,/downgrade/);liveMarker.record=originalRecord;
  let writes=0,history=0,rollbacks=0;
  const refreshAdapter={check:async()=>{},prepare:async()=>prepared,confirm:async()=>true,
   commit:async()=>{writes++;return {ok:true,changed:true,receipt:applied.receipt};},
   snapshot:async()=>{history++;return false;},rollback:async()=>{rollbacks++;return true;}};
  assert.equal((await refreshLodBaselineWorkflow({...refreshAdapter,confirm:async()=>false})).canceled,true);
  assert.deepEqual([writes,history,rollbacks],[0,0,0]);
  await assert.rejects(refreshLodBaselineWorkflow(refreshAdapter),/snapshot/);assert.deepEqual([writes,history,rollbacks],[1,1,1]);
  assert.equal(scene.children.length,2);liveRoot.destroy();
  assert.equal(revalidateExistingLodGroup(root,scene,liveSpec,liveCc).diagnostics.failure.stage,'recorded-package');
  const verified=await createLodHierarchy(strictSpec,cc);
  assert.equal(verified.positionVerification,'matched');
  scene.children.find(n=>n.uuid===verified.uuid).destroy();
  positionOffset=.125;
  await assert.rejects(createLodHierarchy(strictSpec,cc),/position content differs/);
  assert.equal(scene.children.length,1);positionOffset=0;allowData=false;
  await assert.rejects(createLodHierarchy(strictSpec,cc),/Allow Data Access/);
  assert.equal(scene.children.length,1);cc.instantiate=plainInstantiate;
  const attrSpec={...spec,prefabs:prefabs.map((p,i)=>({...p,positionProof:attrRead.files[i].positionProof,attributeProof:attrRead.files[i].attributeProof}))};
  const frameSpec={...attrSpec,prefabs:attrSpec.prefabs.map((p,i)=>({...p,tangentFrameProof:frameRead.files[i].tangentFrameProof}))};
  const materialSpec={...frameSpec,prefabs:frameSpec.prefabs.map((p,i)=>({...p,materialProof:materialRead.files[i].materialProof}))};
  const pixelSpec={...materialSpec,prefabs:materialSpec.prefabs.map((p,i)=>({...p,textureProof:pixelRead.files[i].textureProof}))};
  class Material{} class Texture2D{} class ImageAsset{} cc.Material=Material;cc.Texture2D=Texture2D;cc.ImageAsset=ImageAsset;
  function exportedImage(bytes,name){
   const end=20+bytes.readUInt32LE(12),model=JSON.parse(bytes.subarray(20,end).toString()),bin=bytes.subarray(end+8);
   const v=model.bufferViews[model.images.find(i=>i.name===name).bufferView];
   return decodeSourcePng(bin.subarray(v.byteOffset,v.byteOffset+v.byteLength));
  }
  cc.gfx.AttributeName.ATTR_NORMAL='a_normal';cc.gfx.AttributeName.ATTR_TEX_COORD='a_texCoord';cc.gfx.AttributeName.ATTR_TANGENT='a_tangent';cc.gfx.Format.RG32F=2;cc.gfx.Format.RGBA32F=3;cc.gfx.Format.RGBA8=4;cc.gfx.Filter={LINEAR:2,NONE:0};cc.gfx.Address={CLAMP:2};
  // Independent accessor reader for the exported atlas UVs (not the pre-atlas fixture).
  function exportedStreams(bytes){
   const end=20+bytes.readUInt32LE(12),m=JSON.parse(bytes.subarray(20,end).toString()),bin=bytes.subarray(end+8),p=m.meshes[0].primitives[0];
   const read=(id,width,float)=>{const a=m.accessors[id],v=m.bufferViews[a.bufferView],size=float?4:2;return Array.from({length:a.count*width},(_,i)=>float?bin.readFloatLE(v.byteOffset+i*size):bin.readUInt16LE(v.byteOffset+i*size));};
   return {pos:read(p.attributes.POSITION,3,true),normal:read(p.attributes.NORMAL,3,true),uv:read(p.attributes.TEXCOORD_0,2,true),tangent:read(p.attributes.TANGENT,4,true),indices:read(p.indices,1,false)};
  }
  let attrCase='raw',level=0;
  cc.instantiate=()=>{
   const i=level++%3,n=plainInstantiate(),m=n.components[0].mesh,s=exportedStreams(pack.files[i].content);
   const order=Array.from({length:s.pos.length/3},(_,k)=>s.pos.length/3-1-k);
   const reorder=(stream,width)=>Float32Array.from(order.flatMap(k=>stream.slice(k*width,k*width+width)));
   const pos=reorder(s.pos,3),normal=reorder(s.normal,3),uv=reorder(s.uv,2),tangent=reorder(s.tangent,4);
   if(attrCase==='flip'||attrCase==='mixed'&&i===1)for(let k=1;k<uv.length;k+=2)uv[k]=1-uv[k];
   if(attrCase==='frame-flip'||attrCase==='frame-uv-only')for(let k=1;k<uv.length;k+=2)uv[k]=1-uv[k];
   if(attrCase==='frame-flip'||attrCase==='frame-wrong-w')for(let k=3;k<tangent.length;k+=4)tangent[k]=-tangent[k];
   if(attrCase==='frame-xyz')tangent[0]+=.125;
   if(attrCase==='frame-invalid-w')tangent[3]=0;
   if(attrCase==='uv')uv[0]+=.125;
   if(attrCase==='normal')normal[0]=.25;
   if(attrCase==='swap'){const a=uv.slice(0,2);uv.set(uv.slice(2,4),0);uv.set(a,2);}
   m.allowDataAccess=true;m.struct.primitives[0].primitiveMode=4;
   m.readAttributeFormat=(_index,name)=>name==='a_texCoord'?2:name==='a_tangent'?3:1;
   m.readAttribute=(_index,name)=>name==='a_position'?pos:name==='a_normal'?normal:name==='a_tangent'?(attrCase==='frame-missing'?null:tangent):attrCase==='missing'?null:uv;
   if(attrCase.startsWith('frame-material')){
    const expected=materialRead.files[i].materialProof[0],mat=new Material(),textures={};
    mat.name=expected.name;mat.uuid=roots[i]+'@abcde';
    for(const [j,k] of ['albedo','normal','orm','emissive'].entries()){const t=new Texture2D();t.name=expected.channels[k];t.uuid=roots[i]+'@fff0'+j;textures[k]=t;}
    if(attrCase.startsWith('frame-material-pixel')){
     for(const [k,t] of Object.entries(textures)){
      const d=exportedImage(pack.files[i].content,t.name),image=new ImageAsset();
      Object.assign(image,{width:d.width,height:d.height,format:4,data:d.pixels,isCompressed:false});
      Object.assign(t,{width:d.width,height:d.height,image,mipmaps:[image],mipmapLevel:1,getPixelFormat:()=>4,
       getSamplerInfo:()=>({minFilter:2,magFilter:2,mipFilter:0,addressU:2,addressV:2,maxAnisotropy:0})});
     }
     const t=textures.normal;
     if(attrCase==='frame-material-pixel-change')t.image.data[0]^=1;
     if(attrCase==='frame-material-pixel-size')t.width++;
     if(attrCase==='frame-material-pixel-dom')t.image.data={width:64,height:64};
     if(attrCase==='frame-material-pixel-compressed')t.image.isCompressed=true;
     if(attrCase==='frame-material-pixel-filter')t.getSamplerInfo=()=>({minFilter:1,magFilter:2,mipFilter:0,addressU:2,addressV:2,maxAnisotropy:0});
     if(attrCase==='frame-material-pixel-wrap')t.getSamplerInfo=()=>({minFilter:2,magFilter:2,mipFilter:0,addressU:0,addressV:2,maxAnisotropy:0});
     if(attrCase==='frame-material-pixel-mip')t.mipmapLevel=2;
    }
    if(attrCase==='frame-material-name')mat.name='wrong';
    if(attrCase==='frame-material-root')textures.normal.uuid=roots[(i+1)%3]+'@fff01';
    if(attrCase==='frame-material-swap')[textures.albedo,textures.normal]=[textures.normal,textures.albedo];
    mat.getProperty=k=>({mainTexture:textures.albedo,normalMap:textures.normal,pbrMap:textures.orm,emissiveMap:textures.emissive,occlusionMap:attrCase==='frame-material-ao'?textures.normal:textures.orm})[k];
    n.components[0].getSharedMaterial=()=>mat;
   }
   m.readIndices=()=>{
    const list=s.indices.map(k=>order.length-1-k);
    if(!attrCase.startsWith('frame-'))return Uint16Array.from(list.reverse());
    const reordered=[];
    for(let j=list.length-3;j>=0;j-=3)reordered.push(list[j+1],list[j+2],list[j]);
    if(attrCase==='frame-winding')[reordered[0],reordered[1]]=[reordered[1],reordered[0]];
    return Uint16Array.from(reordered);
   };
   return n;
  };
  for(const [mode,convention] of [['raw','raw'],['flip','flippedV']]){
   attrCase=mode;level=0;const r=await createLodHierarchy(attrSpec,cc);
   assert.equal(r.attributeVerification,'matched');assert.equal(r.uvConvention,convention);
   scene.children.find(n=>n.uuid===r.uuid).destroy();
  }
  for(const [mode,error] of [['uv',/UV\/normal content differs/],['normal',/UV\/normal content differs/],['swap',/UV\/normal content differs/],['mixed',/inconsistent UV/],['missing',/Cannot read/]]){
   attrCase=mode;level=0;await assert.rejects(createLodHierarchy(attrSpec,cc),error);assert.equal(scene.children.length,1);
  }
  for(const [mode,convention] of [['frame-raw','raw'],['frame-flip','flippedV']]){
   attrCase=mode;level=0;const r=await createLodHierarchy(frameSpec,cc);
   assert.equal(r.tangentFrameVerification,'matched');assert.equal(r.uvConvention,convention);
   scene.children.find(n=>n.uuid===r.uuid).destroy();
  }
  for(const [mode,error] of [['frame-xyz',/tangent\/winding/],['frame-wrong-w',/tangent\/winding/],['frame-uv-only',/tangent\/winding/],['frame-winding',/tangent\/winding/],['frame-invalid-w',/handedness/],['frame-missing',/Cannot read imported LOD tangent/]]){
   attrCase=mode;level=0;await assert.rejects(createLodHierarchy(frameSpec,cc),error);assert.equal(scene.children.length,1);
  }
  attrCase='frame-material';level=0;const mr=await createLodHierarchy(materialSpec,cc);
  assert.equal(mr.materialReferenceVerification,'matched');scene.children.find(n=>n.uuid===mr.uuid).destroy();
  for(const [mode,error] of [['frame-material-name',/Unexpected imported LOD material/],['frame-material-root',/normal texture reference/],['frame-material-swap',/albedo texture reference/],['frame-material-ao',/occlusion reference/],['frame-raw',/material reference API/]]){
   attrCase=mode;level=0;await assert.rejects(createLodHierarchy(materialSpec,cc),error);assert.equal(scene.children.length,1);
  }
  attrCase='frame-material-pixel';level=0;const validated=await validateLodHierarchy(pixelSpec,cc);
  assert.equal(validated.diagnostics.status,'matched');assert.equal(validated.diagnostics.levels.length,3);assert.equal(scene.children.length,1);
  attrCase='frame-material-pixel-change';level=0;await assert.rejects(validateLodHierarchy(pixelSpec,cc),e=>{assert.equal(e.lodDiagnostics.mode,'validate-only');assert.equal(e.lodDiagnostics.failure.stage,'texture-pixels');return true;});assert.equal(scene.children.length,1);
  attrCase='frame-material-pixel';level=0;const pr=await createLodHierarchy(pixelSpec,cc);
  assert.equal(pr.texturePixelSamplerVerification,'matched');
  assert.equal(pr.diagnostics.status,'matched');assert.equal(pr.diagnostics.levels.length,3);
  assert(pr.diagnostics.levels.every(l=>l.checks.includes('pixels-sampler')&&l.materials.length===1&&l.textures.length===4));
  assert.match(formatLodDiagnostics(pr.diagnostics),/LOD2: 2 triangles/);
  const probeRoot=scene.children.find(n=>n.uuid===pr.uuid);
  const textureReport=inspectLodTextures(probeRoot,scene,cc);
  assert.equal(textureReport.status,'inspected');assert.equal(textureReport.textures.length,12);
  assert.equal(textureReport.pixelsHashed,12*64*64);
  assert(textureReport.textures.every(t=>t.strictReadiness==='cpu-sampler-compatible'&&t.bytes.samples.length===4));
  assert(textureReport.levels.every(l=>l.slots[0].occlusionBinding==='shared-orm'));
  for(const [i,l] of textureReport.levels.entries())for(const b of l.slots[0].channels.filter(b=>b.channel!=='occlusion')){
   const t=textureReport.textures[b.texture];assert.equal(t.bytes.digest,pixelRead.files[i].textureProof.find(p=>p.name===t.name).digest);
  }
  {
  const comparisonPack=readLodPackage(file,dir,{verifyTextures:true,diagnoseOrientation:true});
  const cloneReport=()=>JSON.parse(JSON.stringify(textureReport));
  const linked=cloneReport();linked.baseline={packageStatus:'verified',packageId:comparisonPack.provenance.packageId};
  assert.equal(compareInspection(parseInspection('[CocosSplinesNativeLodTextures] '+JSON.stringify(linked)),comparisonPack).status,'matched-reported-fields');
  assert.equal(compareInspection(textureReport,comparisonPack).association,'unrecorded-or-legacy');
  const mismatch=JSON.parse(JSON.stringify(linked)),normalIndex=mismatch.levels[0].slots[0].channels.find(b=>b.channel==='normal').texture;
  mismatch.textures[normalIndex].bytes.digest='a'.repeat(64);
  assert(compareInspection(mismatch,comparisonPack).issues.some(x=>x.kind==='pixel-content-difference'));
  mismatch.textures[normalIndex].sampler.minFilter=1;
  assert(compareInspection(mismatch,comparisonPack).issues.some(x=>x.kind==='sampler-or-mipmap'));
  mismatch.levels[0].slots[0].channels[0].texture=999;
  assert.throws(()=>compareInspection(mismatch,comparisonPack),/reference index/);
  }
  const mat=probeRoot.children[0].children[0].components[0].getSharedMaterial(0),normal=mat.getProperty('normalMap');
  normal.image.data={width:64,height:64};
  const unsupported=inspectLodTextures(probeRoot,scene,cc);
  assert.equal(unsupported.status,'warning');assert.equal(unsupported.textures.filter(t=>t.bytes.status==='unsupported-representation').length,1);
  assert.match(formatTextureInspection(unsupported),/unsupported-representation=1/);
  normal.image.data=exportedImage(pack.files[0].content,normal.name).pixels;
  normal.getSamplerInfo=()=>{throw Error('Unavailable backend sampler');};
  const samplerFailure=inspectLodTextures(probeRoot,scene,cc);
  assert.equal(samplerFailure.status,'warning');assert(samplerFailure.textures.some(t=>t.issues.some(s=>s.includes('Unavailable backend sampler'))));
  assert.equal(inspectLodTextures(scene,scene,cc).status,'failed');
  probeRoot.destroy();
  for(const [suffix,error] of [['change',/pixel content differs/],['size',/dimensions differ/],['dom',/CPU RGBA8 bytes unavailable/],['compressed',/uncompressed RGBA8/],['filter',/sampler or mipmap/],['wrap',/sampler or mipmap/],['mip',/sampler or mipmap/]]){
   attrCase='frame-material-pixel-'+suffix;level=0;await assert.rejects(createLodHierarchy(pixelSpec,cc),e=>{
    assert.match(e.message,error);const d=e.lodDiagnostics;assert.equal(d.status,'failed');assert.equal(d.failure.lodLevel,0);
    assert.equal(d.failure.channel,'normal');assert.equal(d.failure.material,'road_group_0');assert.equal(d.failure.submesh,0);
    assert.equal(d.failure.stage,({change:'texture-pixels',size:'texture-dimensions',dom:'texture-pixels',compressed:'texture-format',filter:'texture-sampler',wrap:'texture-sampler',mip:'texture-sampler'})[suffix]);
    assert.equal(d.cleanup,'removed');assert.match(formatLodDiagnostics(d),/LOD0.*normal/);return true;
   });assert.equal(scene.children.length,1);
  }
  cc.instantiate=plainInstantiate;
  assert.deepEqual(root.children.map(n=>n.name),['LOD0','LOD1','LOD2']);
  assert.equal(group.LODs[2].renderers[0],root.children[2].children[0].components[0]);
  fail=true;await assert.rejects(createLodHierarchy(spec,cc),/static MeshRenderers/);assert.equal(scene.children.length,1);fail=false;
  // Explicit root placement with source world TRS (including a rotated,
  // non-uniform positive scale). Source is never moved or reparented.
  cc.Mat4=Mat4;cc.js={getClassName:c=>c instanceof GraphRenderer?'Splines.SplineGeometryGraphRenderer':'other'};
  const source=new Node('source');source.parent=scene;source.addComponent(GraphRenderer);
  source.setPosition(3,-4,5);source.setRotation(0,Math.SQRT1_2,0,Math.SQRT1_2);source.setScale(2,3,4);
  const alignment=captureLodAlignment(source,cc),before=JSON.stringify(alignment);
  const aligned=await createLodHierarchy({...spec,alignment},cc);
  const alignedRoot=scene.children.find(n=>n.uuid===aligned.uuid);
  assert.equal(aligned.placement,'source-transform');
  assert.deepEqual(alignedRoot.worldMatrix,source.worldMatrix);
  assert.equal(JSON.stringify(captureLodAlignment(source,cc)),before);
  assert.equal(source.parent,scene);assert.equal(result.placement,'scene-origin');
  const n=scene.children.length;
  source.setPosition(4,-4,5);
  await assert.rejects(createLodHierarchy({...spec,alignment},cc),/transform changed/);assert.equal(scene.children.length,n);
  source.setPosition(3,-4,5);source.matrixOverride={...source.worldMatrix,m04:.25};
  assert.throws(()=>captureLodAlignment(source,cc),/shear/);source.matrixOverride=null;
  source.setScale(-1,1,1);assert.throws(()=>captureLodAlignment(source,cc),/positive/);
  source.setScale(2,3,4);
  const originalLoad=cc.assetManager.loadAny;
  cc.assetManager.loadAny=(uuid,cb)=>{source.setPosition(9,9,9);originalLoad(uuid,cb);};
  await assert.rejects(createLodHierarchy({...spec,alignment},cc),/transform changed/);assert.equal(scene.children.length,n);
  cc.assetManager.loadAny=originalLoad;
  let removed=0,snapshots=0;
  const adapter={assertCurrent:async()=>{},create:async()=>({ok:true,uuid:'created',sceneUuid:scene.uuid}),snapshot:async()=>{snapshots++;return false;},remove:async()=>{removed++;},select:()=>{}};
  await assert.rejects(createLodGroupWorkflow(spec,adapter),e=>{assert.match(e.message,/snapshot/);assert.equal(e.lodDiagnostics.failure.stage,'history-snapshot');assert.equal(e.lodDiagnostics.cleanup,'removed');return true;});assert.equal(removed,1);assert.equal(snapshots,1);
  // Simulate AssetDB reimport after hierarchy creation, before history commit.
  let mappingChanged=false,createdCount=0,removedCount=0,historyCount=0;
  const guarded={...adapter,
   create:async()=>{await assertLodPrefabsCurrent(read,prefabs,mappingAdapter);createdCount++;mappingChanged=true;return {ok:true,uuid:'created',sceneUuid:scene.uuid};},
   snapshot:async()=>{await assertLodPrefabsCurrent(read,prefabs,mappingChanged?changedMapping:mappingAdapter);historyCount++;return true;},
   remove:async()=>{removedCount++;return true;}
  };
  await assert.rejects(createLodGroupWorkflow(spec,guarded),/mapping changed/);
  assert.deepEqual([createdCount,removedCount,historyCount],[1,1,0]);
  let integritySnapshots=0,integrityRemovals=0;
  await assert.rejects(createLodGroupWorkflow(spec,{...adapter,create:async()=>({ok:true,uuid:'created',sceneUuid:scene.uuid,hierarchyIntegrity:'a'.repeat(64)}),verifyHierarchy:async()=>false,snapshot:async()=>{integritySnapshots++;},remove:async()=>{integrityRemovals++;}}),e=>{assert.equal(e.lodDiagnostics.failure.stage,'hierarchy-integrity');return true;});
  assert.deepEqual([integritySnapshots,integrityRemovals],[0,1]);
  const ok=await createLodGroupWorkflow(spec,{...adapter,snapshot:async()=>true});assert.equal(ok.created,true);
  console.log('PBR LOD GROUP PASS: real package inspection, imported prefab IDs, native API mock, hierarchy and cleanup.');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
