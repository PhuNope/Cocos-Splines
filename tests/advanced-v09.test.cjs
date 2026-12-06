'use strict';
/** Geometry/behavior regressions for the Dreamteck-inspired v0.9 modules. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-v09-'));
const near=(a,b,eps=1e-5)=>assert(Math.abs(a-b)<=eps,`${a} != ${b}`);
try {
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp],{stdio:'pipe'});
 const {evaluateModifier,ModifierKeyOrderCache,evaluateOrderedModifier,createModifierValues}=require(path.join(tmp,'Core','SplineModifierMath.js'));
 const key=(progress,offset,width,speed,roll,scale)=>({progress,offset:{x:offset,y:0,z:0},width,speed,roll,scale:{x:scale,y:scale,z:scale}});
 const keys=[key(1,10,2,3,90,2),key(0,0,1,1,0,1)];
 near(evaluateModifier([],0.3).speed,1);
 near(evaluateModifier(keys,0.5).offset.x,5);
 near(evaluateModifier(keys,0.5).width,1.5);
 near(evaluateModifier(keys,0.5).roll,45);
 near(evaluateModifier(keys,-3).scale.y,1);
 near(evaluateModifier(keys,3).speed,3);
 near(evaluateModifier(keys,0.25,'smooth').offset.x,1.5625);
 // Preserve legacy interpolation including duplicate positions, endpoint
 // behavior and nonfinite progress. Independent reference selection.
 function legacy(keys,p,mode){
   if(!keys.length)return createModifierValues();
   const sorted=keys.slice().sort((a,b)=>a.progress-b.progress),clamp=x=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
   const t=clamp(p);let a=sorted[0],b=sorted.at(-1);
   if(t<=a.progress)b=a;else if(t>=b.progress)a=b;
   else for(let i=1;i<sorted.length;i++){if(t<=sorted[i].progress){a=sorted[i-1];b=sorted[i];break;}}
   const r=b.progress>a.progress?clamp((t-a.progress)/(b.progress-a.progress)):0;
   const u=mode==='smooth'?r*r*(3-2*r):r;
   const l=(a,b,d)=>{a=Number.isFinite(a)?a:d;b=Number.isFinite(b)?b:d;return a+(b-a)*u;};
   const v=(k,d)=>Object.fromEntries(['x','y','z'].map(axis=>[axis,l(a[k]?.[axis],b[k]?.[axis],d)]));
   return {offset:v('offset',0),scale:v('scale',1),width:Math.max(.01,l(a.width,b.width,1)),
     speed:Math.max(.01,l(a.speed,b.speed,1)),roll:l(a.roll,b.roll,0)};
 }
 {
   const many=Array.from({length:128},(_,i)=>key(((i*37)%127)/126,i*.2,i%4+1,i%3+1,i,1+i*.02));
   many.push(key(.5,90,2,3,45,2),key(.5,-90,2,3,-45,3));
   const cache=new ModifierKeyOrderCache(),scratch=createModifierValues();
   for(let i=0;i<4096;i++){
     const p=(i%1025)/1024,mode=i%2?'smooth':'linear';
     assert.equal(evaluateOrderedModifier(cache.resolve(many),p,mode,scratch),scratch);
     assert.deepEqual(scratch,legacy(many,p,mode));
   }
   assert.equal(cache.rebuildCount,1);
   many[0].offset.x=200;
   assert.deepEqual(evaluateOrderedModifier(cache.resolve(many),0,'linear'),legacy(many,0,'linear'));
   assert.equal(cache.rebuildCount,1);
   many[0].progress=.63;cache.resolve(many);assert.equal(cache.rebuildCount,2);
   many.reverse();cache.resolve(many);assert.equal(cache.rebuildCount,3);
   many[1]={...many[1]};cache.resolve(many);assert.equal(cache.rebuildCount,4);
   many.push(key(NaN,1,2,3,4,5));
   for(const p of [-1,0,.5,.501,1,NaN,2])for(const mode of ['linear','smooth'])
     assert.deepEqual(evaluateOrderedModifier(cache.resolve(many),p,mode),legacy(many,p,mode));
   many.length=0;assert.deepEqual(evaluateOrderedModifier(cache.resolve(many),.5,'smooth',scratch),createModifierValues());
   console.log('MODIFIER COMPLEXITY PASS: 4096 stable samples, 1 ordering rebuild, legacy parity and scratch reuse.');
 }
 const {bendHierarchyPositions,layoutSequentialMeshParts}=require(path.join(tmp,'Core','SplineHierarchyBendMath.js'));
 assert.deepEqual(layoutSequentialMeshParts([[0,0,0,0,0,5],[0,0,0,0,0,5]],2,2),[[0,0,0,0,0,5],[0,0,7,0,0,12]]);
 assert.deepEqual(layoutSequentialMeshParts([[0,0,0],[0,0,0]],2,0),[[0,0,0],[0,0,0]],'Zero-length part cannot be laid out using just its origin');
 const frame=t=>({position:{x:10*t,y:0,z:0},right:{x:0,y:0,z:1},up:{x:0,y:1,z:0}});
 const bend=bendHierarchyPositions([2,0,0,2,0,5],frame,{axis:2,min:0,max:5,start:0,end:1,widthScale:2,heightScale:3});
 assert.deepEqual(bend,[0,0,4,10,0,4]);
 assert.throws(()=>bendHierarchyPositions([0,0,0],frame,{axis:2,min:2,max:2,start:0,end:1,widthScale:1,heightScale:1}));
 const {buildJunctionPatch}=require(path.join(tmp,'Core','SplineJunctionPatchMath.js'));
 const branches=[{center:{x:0,y:0,z:0},outward:{x:0,y:0,z:-1},width:4},
                 {center:{x:0,y:0,z:0},outward:{x:-1,y:0,z:1},width:4},
                 {center:{x:0,y:0,z:0},outward:{x:1,y:0,z:1},width:4}];
 const patch=buildJunctionPatch(branches,4,0.02,2);
 assert.equal(patch.indices.length,18);
 assert.equal(patch.positions.length,21);
 assert(patch.normals.every((n,i)=>n===(i%3===1?1:0)));
 // Winding of XZ polar-angle polygon must point up.
 for(let i=0;i<patch.indices.length;i+=3){
   const index=patch.indices;const p=(k)=>patch.positions.slice(index[i+k]*3,index[i+k]*3+3);
   const [a,b,c]=[p(0),p(1),p(2)];
   const crossY=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
   assert(crossY>=-1e-7,`Patch triangle ${i/3} faces down: ${crossY}`);
 }
 assert.equal(buildJunctionPatch([],4,.01,1).indices.length,0);
 const {morphPoint}=require(path.join(tmp,'Core','SplineMorphMath.js'));
 assert.deepEqual(morphPoint({x:2,y:4,z:0},{x:4,y:10,z:8},.5),{x:3,y:7,z:4});

 class Vec3{
   constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}
   clone(){return new Vec3(this.x,this.y,this.z);}
   set(x=0,y=0,z=0){if(x&&typeof x==='object'){this.x=x.x;this.y=x.y;this.z=x.z;}else{this.x=x;this.y=y;this.z=z;}return this;}
   length(){return Math.hypot(this.x,this.y,this.z);}
   lengthSqr(){return this.x*this.x+this.y*this.y+this.z*this.z;}
   static add(o,a,b){return o.set(a.x+b.x,a.y+b.y,a.z+b.z);}
   static subtract(o,a,b){return o.set(a.x-b.x,a.y-b.y,a.z-b.z);}
   static multiplyScalar(o,a,n){return o.set(a.x*n,a.y*n,a.z*n);}
   static normalize(o,a){const d=Math.hypot(a.x,a.y,a.z)||1;return o.set(a.x/d,a.y/d,a.z/d);}
   static cross(o,a,b){return o.set(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
   static dot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}
   static transformQuat(o,a){return o.set(a);}
   static transformMat4(o,a,m){return o.set(a.x*(m?.m00??1)+(m?.m12??0),a.y*(m?.m05??1)+(m?.m13??0),a.z*(m?.m10??1)+(m?.m14??0));}
 }
 class Quat{constructor(x=0,y=0,z=0,w=1){Object.assign(this,{x,y,z,w});}clone(){return new Quat();}
   static multiply(o){return o;}static fromEuler(o){return o;}static invert(o){return o;}static fromAxes(o){return o;}}
 class Mat4{constructor(){Object.assign(this,{m00:1,m05:1,m10:1,m12:0,m13:0,m14:0});}static invert(o,a){return Object.assign(o,a);}}
 class Node{
   constructor(name){this.name=name;this.uuid=name;this.isValid=true;this.parent=null;this.children=[];this.components=[];this.position=new Vec3();this.scale=new Vec3(1,1,1);this.rotation=new Quat();this.worldRotation=new Quat();this.worldPosition=new Vec3();this.worldMatrix=new Mat4();this.active=true;}
   getComponent(type){return this.components.find(x=>x instanceof type)||null;}
   getComponents(){return this.components;}
   setRotation(v){this.rotation=v.clone();}
   setParent(parent){this.removeFromParent();this.parent=parent;if(parent)parent.children.push(this);}
   removeFromParent(){if(this.parent){const i=this.parent.children.indexOf(this);if(i>=0)this.parent.children.splice(i,1);this.parent=null;}}
   setScale(v){this.scale=v.clone();}setWorldPosition(v){this.worldPosition=v.clone();}
   setPosition(v){this.position=v.clone();}setWorldRotation(v){this.worldRotation=v.clone();}
   destroy(){this.isValid=false;}emit(){}
 }
 class Component{constructor(){this.node=new Node('component-node');this.enabled=true;}getComponent(t){return this.node.getComponent(t);}}
 class Mesh{constructor(data){this.data=new Uint8Array(12);this.struct={primitives:[{vertexBundelIndices:[0]}],vertexBundles:[]};this.allowDataAccess=true;this.dataset=data;this.destroyed=false;}
   readAttribute(i,name){return this.dataset[name]||null;}
   readAttributeFormat(i,name){return {name:name==='POSITION'?'RGB32F':name==='TEXCOORD'?'RG32F':'RGB32F'};}
   readIndices(){return new Uint16Array([0,1,2,0,2,3]);}destroy(){this.destroyed=true;}}
 class MeshRenderer extends Component{constructor(){super();this.mesh=null;this.material=null;}getSharedMaterial(){return this.material;}setSharedMaterial(m){this.material=m;}}
 const made=[];let failPrefab=null;
 const cc={_decorator:{ccclass:()=>cl=>cl,property:()=>{},menu:()=>cl=>cl,executeInEditMode:()=>cl=>cl,requireComponent:()=>cl=>cl},
  Component,Node,Vec3,Quat,Mat4,Mesh,MeshRenderer,Color:class{},Material:class{},Enum:x=>x,
  Prefab:class{},instantiate:prefab=>{if(prefab===failPrefab)throw Error('fixture instantiate failure');const n=new Node('clone-'+prefab.name);n.variant=prefab;made.push(n);return n;},
  gfx:{AttributeName:{ATTR_POSITION:'POSITION',ATTR_TEX_COORD:'TEXCOORD',ATTR_NORMAL:'NORMAL'},Format:{RGB32F:1,RG32F:2}},
  utils:{createMesh:d=>({generated:true,geometry:d,destroyed:false,destroy(){this.destroyed=true;}})}};
 const orig=Module._load;
 Module._load=function(name,parent,isMain){if(name==='cc')return cc;if(name==='cc/env')return {EDITOR_NOT_IN_PREVIEW:false};return orig.call(this,name,parent,isMain);};
 try {
  const {SplineModifiers,SplineModifierKey}=require(path.join(tmp,'Components','SplineModifiers.js'));
  const mods=new SplineModifiers();const m1=new SplineModifierKey();m1.progress=0;m1.speed=0.5;m1.offset=new Vec3(2,0,0);
  const m2=new SplineModifierKey();m2.progress=1;m2.speed=1.5;m2.offset=new Vec3(4,0,0);
  mods.keys=[m1,m2];near(mods.sample(.5).speed,1);near(mods.sample(.5).offset.x,3);
  const retained=mods.sample(.5),scratchModifier=createModifierValues();
  assert.equal(mods.sampleInto(.5,scratchModifier),scratchModifier);assert.deepEqual(scratchModifier,retained);
  m2.offset.x=6;near(mods.sample(.5).offset.x,4);near(retained.offset.x,3);
  m2.offset.x=4;
  {
    let escaped;const batchResult=mods.withSamplingBatch(sample=>{escaped=sample;return sample(.5,scratchModifier);});
    assert.equal(batchResult,scratchModifier);assert.deepEqual(batchResult,mods.sample(.5));
    assert.throws(()=>escaped(.5,scratchModifier),/batch has ended/);
    assert.throws(()=>mods.withSamplingBatch(sample=>{escaped=sample;throw Error('batch failure');}),/batch failure/);
    assert.throws(()=>escaped(.5,scratchModifier),/batch has ended/);
    const outer=createModifierValues(),inner=createModifierValues();
    mods.withSamplingBatch(sample=>{sample(.2,outer);mods.withSamplingBatch(nested=>nested(.8,inner));
      assert.deepEqual(outer,mods.sample(.2));assert.deepEqual(inner,mods.sample(.8));});
  }

  const {SplineObjectController}=require(path.join(tmp,'Components','SplineObjectController.js'));
  const ctrl=new SplineObjectController();const parent=new Node('parent');ctrl.node.setParent(parent);
  ctrl.spline={count:3,length:12,closed:false,revision:'1',node:new Node('spline'),
       getRevision(){return '1'},evaluateWorldPosition:t=>new Vec3(12*t,0,0),evaluateRotation:()=>new Quat()};
  ctrl.prefabs=[{uuid:'a',name:'A'},{uuid:'b',name:'B'}];ctrl.count=5;ctrl.modifiers=mods;
  ctrl.respawn();assert.equal(made.length,5);assert.equal(ctrl.spawnedRoot.children.length,5);near(made[4].worldPosition.x,16); // +4 offset at progress 1
  const identities=made.map(n=>n.name);ctrl.respawn();assert.deepEqual(made.slice(5).map(n=>n.name),identities);
  assert(made.slice(0,5).every(n=>!n.isValid));
  assert.equal(ctrl.spawn(),0,'Existing manually saved children should prevent duplicate spawn');
  ctrl.spawnOnStart=false;ctrl.onEnable();assert.equal(ctrl.spawnedRoot.children.length,5);
  ctrl.onDisable();assert(made.slice(5).every(n=>!n.isValid));

  // Two-generation ordinary placement and identity isolation.
  ctrl.useObjectPool=true;ctrl.poolCapacity=10;ctrl.count=5;ctrl.respawn();
  const generationA=ctrl.spawnedRoot.children.slice(),variantOrder=generationA.map(n=>n.variant),positionsA=generationA.map(n=>n.worldPosition.x);
  ctrl.respawn();const generationB=ctrl.spawnedRoot.children.slice();
  assert(generationB.every(n=>!generationA.includes(n)));assert.equal(ctrl.poolStats.created,10);assert.equal(ctrl.poolStats.idle,5);
  ctrl.respawn();assert(ctrl.spawnedRoot.children.every(n=>generationA.includes(n)));
  assert.deepEqual(ctrl.spawnedRoot.children.map(n=>n.variant),variantOrder);
  assert.deepEqual(ctrl.spawnedRoot.children.map(n=>n.worldPosition.x),positionsA);assert.equal(ctrl.poolStats.created,10);
  const beforeFail=ctrl.spawnedRoot.children.slice();
  ctrl.prefabs=[{uuid:'broken',name:'broken'}];failPrefab=ctrl.prefabs[0];
  assert.throws(()=>ctrl.respawn(),/fixture instantiate failure/);
  assert.deepEqual(ctrl.spawnedRoot.children,beforeFail);assert(beforeFail.every(n=>n.isValid&&n.active));
  failPrefab=null;ctrl.prefabs=variantOrder.filter((p,i,a)=>a.indexOf(p)===i);
  ctrl.usePrefabWeights=true;ctrl.prefabWeights=ctrl.prefabs.map((_,i)=>i===0?1:0);
  ctrl.respawn();assert(ctrl.spawnedRoot.children.every(n=>n.variant===ctrl.prefabs[0]));
  ctrl.clear();assert.equal(ctrl.poolStats.active,0);assert(ctrl.poolStats.idle<=10);
  ctrl.spawn();ctrl.onDisable();assert.equal(ctrl.poolStats.idle,0);
  // Graph staging and partial failure rollback.
  const {SplinePrefabPool}=require(path.join(tmp,'Core','SplinePrefabPool.js'));
  const {stagePopulationGraphInstances}=require(path.join(tmp,'Core','SplinePopulationGraphHost.js'));
  const gp=new SplinePrefabPool();gp.setCapacity(8);
  const graphParent=new Node('graph-parent'),pa={name:'graph-A'},pb={name:'graph-B'};
  const placement=(index,prefabSlot,scale=2)=>({index,prefabSlot,position:{x:index,y:0,z:0},
      forward:{x:0,y:0,z:1},up:{x:0,y:1,z:0},scale});
  const graphPlan=[placement(0,0),placement(1,1)];
  let graph=stagePopulationGraphInstances(null,graphParent,[pa,pb],graphPlan,gp);
  const first=graph.nodes.slice();assert(first.every(n=>n.active&&n.scale.x===2));
  graph=stagePopulationGraphInstances(graph.root,graphParent,[pa,pb],graphPlan,gp);
  assert.equal(gp.stats.idle,2);
  graph=stagePopulationGraphInstances(graph.root,graphParent,[pa,pb],graphPlan,gp);
  assert.deepEqual(graph.nodes,first);assert(first.every(n=>n.scale.x===2));
  const snapshot=graph.root.children.slice();
  assert.throws(()=>stagePopulationGraphInstances(graph.root,graphParent,[pa,pb],[placement(0,0),placement(1,1,Infinity)],gp),/invalid prefab scale/);
  assert.deepEqual(graph.root.children,snapshot);assert(snapshot.every(n=>n.isValid&&n.active));assert.equal(gp.stats.active,2);
  graph=stagePopulationGraphInstances(graph.root,graphParent,[pa,pb],graphPlan,undefined,gp);
  assert.equal(gp.stats.active,0);assert(graph.nodes.every(n=>!first.includes(n)));
  gp.dispose();

  const {SplineMorph}=require(path.join(tmp,'Components','SplineMorph.js'));
  const {SplineKnot,TangentMode}=require(path.join(tmp,'Core','SplineKnot.js'));
  const shape=(shift)=>({count:2,reversed:false,node:new Node('source'),getRevision:()=>String(shift),
     getNaturalResolvedKnots:()=>[{position:{x:shift,y:0,z:0},tangentIn:{x:-1,y:0,z:0},tangentOut:{x:1,y:0,z:0}},
             {position:{x:shift+10,y:0,z:0},tangentIn:{x:-1,y:0,z:0},tangentOut:{x:1,y:0,z:0}}]});
  const outputKnots=[new SplineKnot(),new SplineKnot()];for(let i=0;i<2;i++)outputKnots[i].node=new Node('k'+i);
  const out={count:2,reversed:false,knots:outputKnots,node:new Node('out'),refreshCalls:0,refresh(){this.refreshCalls++;}};
  const morph=new SplineMorph();morph.sourceA=shape(0);morph.sourceB=shape(10);morph.outputSpline=out;morph.blend=.5;
  assert(morph.apply());near(outputKnots[0].node.position.x,5);near(outputKnots[1].node.position.x,15);
  assert.equal(outputKnots[0].mode,TangentMode.Broken);
  morph.restore();near(outputKnots[0].node.position.x,0);

  const {SplineObjectBender}=require(path.join(tmp,'Components','SplineObjectBender.js'));
  const bender=new SplineObjectBender();bender.node=new Node('bender');const child=new Node('mesh-child');child.setParent(bender.node);
  const renderer=new MeshRenderer();renderer.node=child;child.components.push(renderer);
  const sourceMesh=new Mesh({POSITION:new Float32Array([1,0,0,-1,0,0,-1,0,5,1,0,5]),TEXCOORD:new Float32Array([0,0,1,0,1,1,0,1])});
  renderer.mesh=sourceMesh;bender.spline={count:2,getRevision:()=>1,node:new Node('bender-spline'),evaluateWorldPosition:t=>new Vec3(10*t,0,0),evaluateRotation:()=>new Quat(),length:10};
  const beforeBend=bender.getRestMeshBindings();
  assert(Object.isFrozen(beforeBend)&&Object.isFrozen(beforeBend[0]));
  assert.equal(beforeBend.length,1);assert.equal(beforeBend[0].sourceMesh,sourceMesh);assert.equal(renderer.mesh,sourceMesh);
  assert.equal(bender.validateRestPreviewState(false),1);assert.throws(()=>bender.validateRestPreviewState(true),/complete preview/);
  assert.doesNotThrow(()=>bender.rebuild());assert.notStrictEqual(renderer.mesh,sourceMesh);
  assert.equal(bender.validateRestPreviewState(true),1);assert.throws(()=>bender.validateRestPreviewState(false),/untouched rest/);
  const generatedRest=renderer.mesh,activeRest=bender.getRestMeshBindings();
  assert.equal(activeRest[0].renderer,renderer);assert.equal(activeRest[0].sourceMesh,sourceMesh);
  assert.notEqual(activeRest,beforeBend);assert.equal(renderer.mesh,generatedRest);assert(!generatedRest.destroyed);
  renderer.mesh=sourceMesh;assert.throws(()=>bender.getRestMeshBindings(),/hierarchy changed/);renderer.mesh=generatedRest;
  assert(renderer.mesh.geometry.indices.length===6);
  // Three children referencing the SAME source mesh remain separate renderer meshes.
  const child2=new Node('capsule-2'),child3=new Node('capsule-3');child2.setParent(bender.node);child3.setParent(bender.node);
  const r2=new MeshRenderer(),r3=new MeshRenderer();r2.node=child2;r3.node=child3;r2.mesh=sourceMesh;r3.mesh=sourceMesh;
  child2.components.push(r2);child3.components.push(r3);
  assert.throws(()=>bender.getRestMeshBindings(),/hierarchy changed/);
  bender.restore();bender.rebuild();
  assert.notStrictEqual(renderer.mesh,r2.mesh);
  const restRows=bender.getRestMeshBindings();
  assert.deepEqual(restRows.map(r=>r.renderer),[renderer,r2,r3]);
  assert(restRows.every(r=>r.sourceMesh===sourceMesh));assert.notStrictEqual(r2.mesh,r3.mesh);
  assert.equal(bender.validateRestPreviewState(true),3);
  const positionsKeep=[renderer.mesh,r2.mesh,r3.mesh].map(x=>x.geometry.positions);
  assert.deepEqual(positionsKeep[0],positionsKeep[1],'Coincident source meshes overlap in KeepHierarchy mode');
  const {BenderLayout}=require(path.join(tmp,'Components','SplineObjectBender.js'));
  bender.layout=BenderLayout.SequentialMeshes;bender.partGap=1;bender.rebuild();
  const positionsSequential=[renderer.mesh,r2.mesh,r3.mesh].map(x=>x.geometry.positions);
  assert.notDeepEqual(positionsSequential[0],positionsSequential[1],'Sequential mode must lay out overlapping parts');
  assert.notDeepEqual(positionsSequential[1],positionsSequential[2]);
  bender.restore();assert.strictEqual(renderer.mesh,sourceMesh);assert.strictEqual(r2.mesh,sourceMesh);assert.strictEqual(r3.mesh,sourceMesh);
  assert.deepEqual(bender.getRestMeshBindings().map(r=>r.sourceMesh),[sourceMesh,sourceMesh,sourceMesh]);
  assert.equal(bender.validateRestPreviewState(false),3);
  bender.maxMeshes=2;assert.throws(()=>bender.getRestMeshBindings(),/mesh limit/);bender.maxMeshes=64;
  r3.mesh=null;assert.throws(()=>bender.getRestMeshBindings(),/missing mesh/);r3.mesh=sourceMesh;
  child3.components.push(new SplineObjectBender());assert.throws(()=>bender.getRestMeshBindings(),/another Bender/);child3.components.pop();
  assert.equal(renderer.mesh,sourceMesh);assert.equal(r2.mesh,sourceMesh);assert.equal(r3.mesh,sourceMesh);

  const {SplineJunctionMesh}=require(path.join(tmp,'Components','SplineJunctionMesh.js'));
  const patchNode=new Node('patch');const patchRenderer=new MeshRenderer();patchRenderer.node=patchNode;patchNode.components.push(patchRenderer);
  const jmesh=new SplineJunctionMesh();jmesh.node=patchNode;
  jmesh.material={uuid:'shared-mat'};
  jmesh.junction={entries:()=>branches.map((b,i)=>({link:{spline:{count:2,node:new Node('s'+i),getRevision:()=>1,
      evaluateWorldPosition:(t)=>new Vec3(b.center.x+b.outward.x*t,b.center.y,b.center.z+b.outward.z*t)},getProgress:()=>0}})),connections:[]};
  assert.doesNotThrow(()=>jmesh.rebuild());assert(patchRenderer.mesh.geometry.indices.length>=12);
  assert.strictEqual(patchRenderer.material,jmesh.material);
  const {JunctionUVMode}=require(path.join(tmp,'Components','SplineJunctionMesh.js'));
  const {SplineRoad}=require(path.join(tmp,'Components','SplineRoad.js'));
  const matching=branches.map((b,i)=>{
    const splineNode=new Node('road-spline-'+i),roadNode=new Node('asphalt-'+i);
    roadNode.setParent(splineNode);
    const branchRoad=new SplineRoad();branchRoad.node=roadNode;roadNode.components.push(branchRoad);
    const lengthTiles=i===0?22.4:0.4;
    const edge=(distance,tiles)=>{
      const x=b.center.x+b.outward.x*distance,z=b.center.z+b.outward.z*distance;
      const right={x:b.outward.z,z:-b.outward.x};
      return {
        left:{position:new Vec3(x-right.x*2,b.center.y,z-right.z*2),uv:[0,tiles]},
        right:{position:new Vec3(x+right.x*2,b.center.y,z+right.z*2),uv:[1,tiles]}
      };
    };
    branchRoad.sampleJunctionUV=()=>({outer:edge(4,lengthTiles),inner:edge(2,lengthTiles-.4)});
    branchRoad.getJunctionUVRevision=()=>'road-revision-'+i;
    const spline={count:2,node:splineNode,getRevision:()=>1,
      evaluateWorldPosition:t=>new Vec3(b.center.x+b.outward.x*t,b.center.y,b.center.z+b.outward.z*t)};
    return {road:branchRoad,spline};
  });
  jmesh.junction={entries:()=>matching.map(x=>({link:{spline:x.spline,getProgress:()=>0}})),
    connections:matching.map(x=>({spline:x.spline,positionMode:0,progress:0,distance:0}))};
  jmesh.uvMode=JunctionUVMode.RoadMatched;jmesh.uvBlendStart=.55;
  jmesh.rebuild();
  assert.equal(patchRenderer.mesh.geometry.positions.length/3,13,'RoadMatched patch creates two surface UV rings');
  assert.equal(patchRenderer.mesh.geometry.indices.length,54,'RoadMatched mesh uses continuous central UV fan');
  // Missing Road must safely return to the legacy projected patch geometry.
  matching[2].road.node.components=[];
  jmesh.rebuild();
  assert.equal(patchRenderer.mesh.geometry.positions.length/3,7,'Fallback when one Road cannot supply matched UVs');
  jmesh.onDestroy();

  const cfg=require(path.join(root,'package.json'));
  for(const [name,ui] of [['SplineModifiers','Modifiers'],['SplineObjectController','ObjectController'],['SplineObjectBender','Bender'],['SplineMorph','Morph'],['SplineJunctionMesh','JunctionMesh']]){
    assert(cfg.contributions.inspector.section.node['Splines.'+name]);
    const inspector=require(path.join(root,'dist/contributions/inspector/'+ui+'.js'));
    assert(inspector.template.includes('type="dump"'));
  }
  assert(cfg.contributions.messages['create-modifiers']);
  assert(cfg.contributions.messages['create-object-controller']);
  assert(cfg.contributions.messages['create-junction-mesh']);
  console.log('ADVANCED v0.9 PASS: modifier interpolation, deterministic multi-prefab distribution, morph/restore, hierarchy bend/restore, patch winding and shared material, Inspector manifest.');
 } finally {Module._load=orig;}
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
