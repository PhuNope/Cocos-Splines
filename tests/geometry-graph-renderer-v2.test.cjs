'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),
 cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-geometry-graph-renderer-'));
async function run(){
 try{
  cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json',
   '--noEmit','false','--outDir',temp],{stdio:'pipe'});
  let index=0,failCreate=false,failBind=false,frameBuilds=0,vectorAllocations=0;
  class Vec3{
   constructor(x=0,y=0,z=0){vectorAllocations++;Object.assign(this,{x,y,z});}
   clone(){return new Vec3(this.x,this.y,this.z);}
   length(){return Math.hypot(this.x,this.y,this.z);}
   set(x,y,z){if(x&&typeof x==='object')return this.set(x.x,x.y,x.z);
    Object.assign(this,{x,y,z});return this;}
   static add(o,a,b){return o.set(a.x+b.x,a.y+b.y,a.z+b.z);}
   static subtract(o,a,b){return o.set(a.x-b.x,a.y-b.y,a.z-b.z);}
   static transformMat4(o,a,m){return o.set(a.x+(m.m12||0),a.y+(m.m13||0),a.z+(m.m14||0));}
  }
  class Mat4{
   constructor(){Object.assign(this,{m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,
    m08:0,m09:0,m10:1,m12:0,m13:0,m14:0});}
   static invert(out,source){Object.assign(out,source);out.m12=-source.m12;
    out.m13=-source.m13;out.m14=-source.m14;return out;}
  }
  class Node{
   constructor(name='node'){this.name=name;this.uuid=name;this.isValid=true;
    this.worldMatrix=new Mat4();this.components=[];this.children=[];this.parent=null;this.active=true;this.layer=1;}
   addComponent(cls){const c=new cls();c.node=this;this.components.push(c);return c;}
   setParent(p){this.removeFromParent();this.parent=p;if(p)p.children.push(this);}
   removeFromParent(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
   destroy(){this.removeFromParent();this.isValid=false;}
   getComponent(cls){return this.components.find(x=>x instanceof cls)||null;}
  }
  class Component{
   constructor(){this.node=new Node();}
   getComponent(cls){return this.node.getComponent(cls);}
  }
  class Material{
   constructor(){this.initialized=null;this.destroyed=false;}
   initialize(opts){this.initialized=opts;}
   destroy(){this.destroyed=true;}
  }
  class Texture2D{constructor(){this.width=64;this.height=64;this.image={uuid:'source-image-001',width:64,height:64};this.isCompressed=false;this.isAlphaAtlas=false;this.info={addressU:0,addressV:2,minFilter:2,magFilter:2,mipFilter:0,maxAnisotropy:1};}getSamplerInfo(){return this.info;}}
  class Mesh{
   constructor(data){this.data=data;this.destroyed=false;this.id=++index;this.struct=null;}
   reset(info){if(failCreate)throw Error('Injected mesh reset failure');
    this.struct=info.struct;this.data=info.data;}
   destroy(){this.destroyed=true;}
  }
  class MeshRenderer extends Component{
   constructor(){super();this.mesh=null;this.material=null;this.materials=[];}
   get mesh(){return this._mesh;}
   set mesh(value){if(failBind)throw Error('Injected renderer mesh bind failure');
    this._mesh=value;}
   getSharedMaterial(i=0){return this.materials[i]??null;}
   setSharedMaterial(m,i=0){this.materials[i]=m;this.material=this.materials[0]??null;}
  }
  let physicsQueries=0,groundY=-2,missSurface=false;
  class Collider extends Component{}
  let failCollisionBind=false;
  class MeshCollider extends Collider{
   constructor(){super();this._mesh=null;this.convex=false;this.center=new Vec3();}
   get mesh(){return this._mesh;}
   set mesh(v){if(failCollisionBind&&v!==null)throw Error('Injected collider bind failure');this._mesh=v;}
  }
  class RigidBody extends Component{}
  const physics={raycastResults:[],raycast(ray,mask,length,trigger){
   physicsQueries++;
   if(missSurface)return false;
   this.raycastResults=[{collider:this.target,distance:ray.y-groundY,
    hitPoint:new Vec3(ray.x,groundY,ray.z),hitNormal:new Vec3(0,1,0)}];
   return true;
  }};
  const cc={Collider,MeshCollider,RigidBody,PhysicsSystem:{instance:physics},
   geometry:{Ray:class Ray{constructor(x,y,z){Object.assign(this,{x,y,z});}}},
   _decorator:{
    ccclass:()=>x=>x,property:()=>{},menu:()=>x=>x,
    executeInEditMode:()=>x=>x,requireComponent:()=>x=>x,
   },CCBoolean:'CCBoolean',Node,Component,MeshRenderer,Mesh,Material,Vec3,Vec4:class Vec4{constructor(x=0,y=0,z=0,w=0){Object.assign(this,{x,y,z,w});}},Mat4,
   Texture2D,gfx:{Address:{WRAP:0,CLAMP:2},Filter:{NONE:0,POINT:1,LINEAR:2},Attribute:class Attribute{constructor(name,format){Object.assign(this,{name,format});}},
    AttributeName:{ATTR_POSITION:'a_position',ATTR_TEX_COORD:'a_texCoord',ATTR_NORMAL:'a_normal',ATTR_TANGENT:'a_tangent'},
    Format:{RGB32F:1,RG32F:2,RGBA32F:3},PrimitiveMode:{TRIANGLE_LIST:4}},
   Color:class Color{constructor(r,g,b,a){Object.assign(this,{r,g,b,a});}},
   utils:{createMesh:options=>{
    if(failCreate)throw Error('Injected mesh allocation failure');
    return new Mesh(options);
   }},
  };
  const original=Module._load;
  Module._load=function(name,parent,isMain){
   if(name==='cc')return cc;
   if(name==='cc/env')return {EDITOR_NOT_IN_PREVIEW:false};
   if(name==='db://cocos-gizmos/RegisterGizmos')
    return {registerGizmos:()=>klass=>klass};
   if(name==='../Core/SplineContainer')return {SplineContainer:class SplineContainer{}};
   if(name==='./SplineContainer')return {SplineContainer:class SplineContainer{}};
   if(name==='../Core/SplineWorldFrames'){
    return {createWorldFrameField:(source,begin,end,steps)=>{
     frameBuilds++;
     const frames=Array.from({length:steps+1},(_,i)=>({
      t:i/steps,
      position:{x:source.testOffset??0,y:0,z:10*i/steps},
      tangent:{x:0,y:0,z:1},
      right:{x:1,y:0,z:0},
      up:{x:0,y:1,z:0},
     }));
     return {frames,at:()=>frames[0]};
    }};
   }
   return original.call(this,name,parent,isMain);
  };
  const previousEditor=globalThis.Editor;
  try{
   const {SplineGeometryGraphRenderer}=require(temp+'/Components/SplineGeometryGraphRenderer.js');
   const node=new Node('geometry');
   const out=new MeshRenderer();
   out.node=node;node.components=[out];
   const renderer=new SplineGeometryGraphRenderer();
   renderer.node=node;node.components.push(renderer);
   let revision=1;
   renderer.spline={
    count:2,segmentCount:1,closed:false,node:new Node('spline'),
    getRevision:()=>String(revision),
   };
   renderer.rebuild();
   const first=out.mesh;
   assert(first&&first.data.positions.length>0);
   assert.deepEqual(renderer.getGraphMetrics(),{computed:3,reused:0,nodes:3});
   assert.equal(frameBuilds,1,'Initial stable World-frame sampling occurs once');
   const geomBefore=JSON.stringify(first.data);
   renderer.rebuild();
   assert.deepEqual(renderer.getGraphMetrics(),{computed:0,reused:3,nodes:3},
    'Stable graph and revision reuses all Core nodes');
   assert.equal(frameBuilds,1,'Unchanged Geometry Graph reuses sample cache too');
   assert(first.destroyed,'Replacing an owned mesh destroys only the old generated mesh');
   assert.equal(JSON.stringify(out.mesh.data),geomBefore);
   const previous=out.mesh;
   renderer.graphJson='{broken';
   assert.throws(()=>renderer.rebuild(),/JSON syntax/i);
   assert.equal(out.mesh,previous,'Parse error retains old mesh');
   assert.equal(previous.destroyed,false);
   renderer.graphJson=JSON.stringify({
    version:1,nodes:[
     {id:'source',type:'spline'},
     {id:'offset',type:'offset',input:'source',right:1,up:1},
     {id:'ribbon',type:'ribbon',input:'offset',width:3},
     {id:'output',type:'output',input:'ribbon'},
    ],output:'output'
   });
   failCreate=true;
   assert.throws(()=>renderer.rebuild(),/allocation failure/);
   assert.equal(out.mesh,previous,'GPU/mesh failure keeps prior bound mesh');
   assert.equal(previous.destroyed,false);
   failCreate=false;
   renderer.rebuild();
   assert(previous.destroyed,'Successful commit releases previous generated mesh');
   assert.equal(renderer.getGraphMetrics().reused,4,
    'Core DAG data remains valid when renderer allocation failed');
   assert.equal(frameBuilds,1,'Graph parameter edits never resample unchanged spline');
   assert(out.mesh.data.positions.some((v,i)=>i%3===1&&v===1));
   const updated=out.mesh;
   revision++;
   renderer.rebuild();
   assert.deepEqual(renderer.getGraphMetrics(),{computed:4,reused:0,nodes:4},
    'Spline source revision invalidates the whole DAG');
   assert.equal(frameBuilds,2,'Source revision forces stable World-frame resampling');
   const beforeLive=out.mesh;
   renderer.graphJson=JSON.stringify({
    version:1,nodes:[
     {id:'source',type:'spline'},
     {id:'ribbon',type:'ribbon',input:'source',width:2},
     {id:'output',type:'output',input:'ribbon'},
    ],output:'output'
   });
   renderer.update();
   assert.notEqual(out.mesh,beforeLive,'Live update rebuilds after graph change');
   assert(beforeLive.destroyed);
   renderer.showMeshGizmos=true;
   assert(renderer.getMeshGizmoGeometry()?.edgePairs.length>0);
   {
    const noTangents=out.mesh,snapshot=renderer.snapshotGeometryForBake().outputs[0];
    const {generateGraphTangents,captureGraphNormalFrames}=require(temp+'/Core/SplineGeometryTangents.js');
    const {createGraphMultiOutputMesh}=require(temp+'/Core/SplineGeometryGraphMultiMesh.js');
    const expectTangents=(mesh,chunks)=>{
     const data=new DataView(mesh.data.buffer,mesh.data.byteOffset,mesh.data.byteLength);
     assert.equal(mesh.struct.vertexBundles.length,chunks.length);
     chunks.forEach((chunk,j)=>{
      const {view,attributes}=mesh.struct.vertexBundles[j],g=chunk.geometry,t=generateGraphTangents(g);
      assert.equal(view.stride,48);assert.equal(view.length,view.count*48);
      assert.deepEqual(attributes.map(a=>a.name),['a_position','a_normal','a_texCoord','a_tangent']);
      assert.equal(attributes[3].format,3);
      for(let i=0;i<view.count;i++){
       const expected=[...g.positions.slice(i*3,i*3+3),...g.normals.slice(i*3,i*3+3),...g.uvs.slice(i*2,i*2+2),...t.slice(i*4,i*4+4)];
       expected.forEach((v,k)=>assert.equal(data.getFloat32(view.offset+i*48+k*4,true),Math.fround(v)));
      }
     });
    };
    renderer.generateTangents=true;renderer.update();
    assert(noTangents.destroyed);expectTangents(out.mesh,[snapshot]);
    assert.equal(renderer.snapshotGeometryForBake().outputs[0].geometry.tangents,undefined);
    const exportSnapshot=renderer.snapshotGeometryForBake(true).outputs[0].geometry;
    assert.deepEqual(exportSnapshot.tangents,generateGraphTangents(snapshot.geometry));
    assert.deepEqual(renderer.getRenderedMaterialGroups(),[{outputId:'output',slot:0}]);
    const packedTangents=out.mesh;
    renderer.runtimeChunking=true;
    failCreate=true;assert.throws(()=>renderer.rebuild(),/reset failure/);failCreate=false;
    assert.equal(out.mesh,packedTangents);assert.equal(packedTangents.destroyed,false);
    renderer.runtimeChunking=false;
    failCreate=true;assert.throws(()=>renderer.rebuild(),/reset failure/);failCreate=false;
    assert.equal(out.mesh,packedTangents);assert.equal(packedTangents.destroyed,false);
    const quad={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),
     uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2],bands:0,ringCount:0,triangleMaterialSlots:[2,0]};
    const chunks=[{outputId:'first',geometry:quad},{outputId:'second',geometry:{...quad,triangleMaterialSlots:undefined,uvs:[1,0,0,0,1,1,0,1]}}];
    const combined=createGraphMultiOutputMesh(chunks,Mesh,true);
    expectTangents(combined.mesh,chunks);
    // Read actual renderer bytes and GLB accessors for the same indexed geometry,
    // including a mirrored UV branch. Check every vertex, not a synthetic stream.
    const {buildBakedModel}=require(root+'/dist/SplineGeometryMeshBake.js');
    const {partitionGraphGeometry}=require(temp+'/Core/SplineGraphChunkMath.js');
    const prepared=chunks.map(c=>({...c,geometry:{...c.geometry,tangents:captureGraphNormalFrames(c.geometry).tangents}}));
    const glb=buildBakedModel({outputs:prepared},{format:'glb'}).content;
    const binAt=20+glb.readUInt32LE(12),model=JSON.parse(glb.subarray(20,binAt).toString('utf8')),bin=glb.subarray(binAt+8);
    const accessor=(id,k)=>{const a=model.accessors[id],v=model.bufferViews[a.bufferView];return bin.readFloatLE(v.byteOffset+k*4);};
    const bytes=new DataView(combined.mesh.data.buffer,combined.mesh.data.byteOffset,combined.mesh.data.byteLength);
    for(let j=0;j<prepared.length;j++){
     const c=prepared[j],bundle=combined.mesh.struct.vertexBundles[j].view;
     const p=model.meshes[0].primitives.find(p=>model.materials[p.material].name.startsWith(c.outputId+'_group_'));
     const a=p.attributes;
     for(let i=0;i<bundle.count;i++){
      const at=bundle.offset+i*48;
      for(let k=0;k<4;k++){
       const value=bytes.getFloat32(at+32+4*k,true);
       assert.equal(value,c.geometry.tangents[i*4+k]);
       assert.equal(accessor(a.TANGENT,i*4+k),k===3?-value:value);
      }
      assert.equal(accessor(a.TEXCOORD_0,2*i),bytes.getFloat32(at+24,true));
      assert.equal(accessor(a.TEXCOORD_0,2*i+1),Math.fround(1-c.geometry.uvs[2*i+1]));
     }
    }
    // Real full-output generated tangents survive runtime partition and GLB
    // partition/optimization. Use a skewed strip with shared border vertices.
    const strip={positions:[],normals:[],uvs:[],indices:[],bands:0,ringCount:0};
    for(let i=0;i<=150;i++){
     strip.positions.push(i,0,0,i,1,0);strip.normals.push(0,0,1,0,0,1);
     strip.uvs.push(i,(i%2)*.2,i+(i%2)*.35,1+(i%2)*.2);
     if(i){const a=2*(i-1),b=2*i;strip.indices.push(a,b,a+1,b,b+1,a+1);}
    }
    const full={...strip,tangents:captureGraphNormalFrames(strip).tangents};
    const leaves=partitionGraphGeometry(full,256);
    assert(leaves.length>1);
    for(const leaf of leaves){
     const built=createGraphMultiOutputMesh([{outputId:'strip',geometry:leaf}],Mesh,true).mesh;
     const v=built.struct.vertexBundles[0].view,d=new DataView(built.data.buffer,built.data.byteOffset,built.data.byteLength);
     for(let i=0;i<v.count;i++){
      const source=leaf.positions[i*3]*2+leaf.positions[i*3+1];
      for(let k=0;k<4;k++)assert.equal(d.getFloat32(v.offset+i*48+32+k*4,true),full.tangents[source*4+k]);
     }
     built.destroy();
    }
    const chunkGlb=buildBakedModel({outputs:[{outputId:'strip',geometry:full}]},{format:'glb',chunkTriangles:256,optimize:true}).content;
    const at=20+chunkGlb.readUInt32LE(12),cm=JSON.parse(chunkGlb.subarray(20,at).toString('utf8')),cb=chunkGlb.subarray(at+8);
    const read=(id,k)=>cb.readFloatLE(cm.bufferViews[cm.accessors[id].bufferView].byteOffset+k*4);
    for(const m of cm.meshes)for(const p of m.primitives){
     const a=p.attributes;
     for(let i=0;i<cm.accessors[a.POSITION].count;i++){
      const source=read(a.POSITION,i*3)*2+read(a.POSITION,i*3+1);
      for(let k=0;k<4;k++){const t=full.tangents[source*4+k];assert.equal(read(a.TANGENT,i*4+k),k===3?-t:t);}
     }
    }
    assert.deepEqual(combined.materialGroups,[{outputId:'first',slot:0},{outputId:'first',slot:2},{outputId:'second',slot:0}]);
    const view=new DataView(combined.mesh.data.buffer);
    assert.deepEqual(combined.mesh.struct.primitives.map(p=>Array.from({length:p.indexView.count},(_,i)=>view.getUint16(p.indexView.offset+i*2,true))),[[1,3,2],[0,1,2],[0,1,2,1,3,2]]);
    const beforeInvalid=index;
    assert.throws(()=>createGraphMultiOutputMesh([{outputId:'bad',geometry:{...quad,uvs:Array(8).fill(0)}}],Mesh,true),/UV triangle/);
    assert.equal(index,beforeInvalid,'Invalid tangent geometry must fail before mesh allocation');
    combined.mesh.destroy();
    renderer.generateTangents=false;renderer.update();
    assert(packedTangents.destroyed);assert(out.mesh.data.positions);
   }
   // Shared native Cocos JsonAsset may be referenced by many renderers;
   // content changes must invalidate graph revision without resampling spline.
   const shared={name:'RibbonPreset',json:{
     version:1,nodes:[{id:'source',type:'spline'},
      {id:'ribbon',type:'ribbon',input:'source',width:6},
      {id:'output',type:'output',input:'ribbon'}],output:'output',
   }};
   const localSaved=renderer.graphJson;
   renderer.graphAsset=shared;renderer.useGraphAsset=true;
   assert.equal(JSON.parse(renderer.activeGraphJson()).nodes[1].width,6);
   const beforeShared=out.mesh;
   const framesBefore=frameBuilds;
   renderer.rebuild();
   assert.notEqual(out.mesh,beforeShared);
   assert(beforeShared.destroyed,'Shared mode reuses output mesh ownership protocol');
   assert.equal(frameBuilds,framesBefore,'JsonAsset edit cannot resample unchanged spline');
   const sharedMesh=out.mesh;
   shared.json.nodes[1].width=9;
   renderer.update();
   assert.notEqual(out.mesh,sharedMesh,'Editing shared JsonAsset content must invalidate graph revision');
   assert.equal(frameBuilds,framesBefore);
   const validShared=out.mesh;
   shared.json.nodes[1].width=-10;
   assert.throws(()=>renderer.rebuild(),/width/);
   assert.equal(out.mesh,validShared,'Invalid shared graph preserves previous Mesh');
   assert.equal(renderer.graphJson,localSaved,'Shared edit cannot overwrite local graph JSON');
   shared.json.nodes[1].width=6;
   renderer.graphAsset=null;
   assert.throws(()=>renderer.rebuild(),/assigned JsonAsset/);
   assert.equal(out.mesh,validShared,'Missing asset must not destroy generated mesh');
   renderer.useGraphAsset=false;
   assert.equal(renderer.graphJson,localSaved);
   renderer.rebuild();
   assert.notEqual(out.mesh,validShared,'Return to local override restores local graph');
   // Opt-in Graph V2: independent MeshRenderers may consume distinct branches
   // of the same JsonAsset, with no extra children or source mutations.
   const multiShared={name:'RoadAndPipe',json:{
    version:2,nodes:[
     {id:'source',type:'spline'},
     {id:'road',type:'ribbon',input:'source',width:3},
     {id:'pipe',type:'tube',input:'source',radius:1,radialSegments:8},
     {id:'outputRoad',type:'output',input:'road'},
     {id:'outputPipe',type:'output',input:'pipe'},
    ],output:'outputRoad',
   }};
   renderer.useGraphAsset=true;renderer.graphAsset=multiShared;renderer.outputId='';
   renderer.rebuild();
   const primary=out.mesh;
   assert.equal(renderer.getGraphMetrics().nodes,5);
   const peerNode=new Node('geometryPeer'),peerMesh=new MeshRenderer();
   peerMesh.node=peerNode;peerNode.components=[peerMesh];
   const peer=new SplineGeometryGraphRenderer();
   peer.node=peerNode;peerNode.components.push(peer);
   peer.spline=renderer.spline;
   peer.graphAsset=multiShared;peer.useGraphAsset=true;peer.outputId='outputPipe';
   peer.rebuild();
   assert(peerMesh.mesh);
   assert(peerMesh.mesh.data.positions.length>primary.data.positions.length,
    'Different output IDs select different typed meshes from the shared graph');
   assert.equal(peer.getGraphMetrics().nodes,5);
   const priorPipe=peerMesh.mesh;
   const sharedBefore=JSON.stringify(multiShared.json);
   renderer.outputId='outputPipe';
   renderer.rebuild();
   assert.equal(out.mesh.data.positions.length,priorPipe.data.positions.length,
    'Switching output ID reuses sampled path and chooses pipe output');
   assert.equal(renderer.getGraphMetrics().reused,5,
    'Changing selection does not dirty the cached graph');
   renderer.outputId='doesNotExist';
   const beforeInvalid=out.mesh;
   assert.throws(()=>renderer.rebuild(),/selected Output Node/);
   assert.equal(out.mesh,beforeInvalid,'Unknown output retains previous mesh');
   assert.equal(beforeInvalid.destroyed,false);
   renderer.outputId='outputRoad';
   renderer.rebuild();
   multiShared.json.nodes.find(n=>n.id==='pipe').radius=2;
   peer.update();
   assert.notEqual(peerMesh.mesh,priorPipe,'Shared graph branch parameter hot update');
   assert.equal(JSON.stringify(multiShared.json)===sharedBefore,false);
   renderer.rebuild();
   assert.equal(renderer.getGraphMetrics().computed,2,
    'Only changed pipe branch recomputes, while road output remains cached');
   assert.equal(JSON.stringify(renderer.graphJson),JSON.stringify(localSaved),
    'Shared V2 must not mutate local graphJson');
   peer.onDestroy();
   assert(peerMesh.mesh===null,'Peer releases only its own transient generated Mesh');
   // Phase 4.3g2 opt-in: one MeshRenderer hosts distinct material primitives
   // from both V2 outputs. Lexical Output ID order maps to material slots.
   const oldOnly=out.mesh,sourceChildren=node.components.length;
   const matPipe=new Material(),matRoad=new Material();
   renderer.material=matPipe;renderer.materialB=matRoad;
   renderer.renderAllOutputs=true;renderer.outputId='nonsense-is-ignored';
   renderer.rebuild();
   const multiMesh=out.mesh;
   assert.notEqual(multiMesh,oldOnly);
   assert(oldOnly.destroyed);
   assert.equal(multiMesh.struct.primitives.length,2);
   assert.equal(multiMesh.struct.vertexBundles.length,2);
   assert.deepEqual(renderer.getRenderedOutputIds(),['outputPipe','outputRoad']);
   assert.equal(out.getSharedMaterial(0),matPipe);
   assert.equal(out.getSharedMaterial(1),matRoad);
   assert.equal(renderer.getGraphMetrics().reused,5,
    'All outputs are reused from the same typechecked graph cache');
   assert.equal(node.components.length,sourceChildren,
    'Multi-output cannot create extra renderers, children or nodes');
   assert(renderer.getMeshGizmoGeometry()?.edgePairs.length>0);
   const multiProfile=renderer.profileGraph();
   assert.deepEqual([multiProfile.cold.computed,multiProfile.warm.reused],[5,5]);
   assert.equal(multiProfile.outputId,'outputRoad',
    'Multi-output profiling uses graph default, ignoring stale Output ID');
   assert.equal(out.mesh,multiMesh,
    'Profiling cannot replace the multi-material MeshRenderer mesh');
   renderer.outputId='also-ignored';
   renderer.update();
   assert.equal(out.mesh,multiMesh,
    'Output ID changes are irrelevant in Render All Outputs mode');
   // Phase 4.3g2b1: manual material slot order, complete-permutation
   // validation, two-phase rollback and cached geometry / frames.
   const alphabeticalMesh=out.mesh,frameBeforeOrder=frameBuilds;
   renderer.outputOrder='outputRoad, outputPipe';
   renderer.update();
   const reversedMesh=out.mesh;
   assert.notEqual(reversedMesh,alphabeticalMesh);
   assert.deepEqual(renderer.getRenderedOutputIds(),['outputRoad','outputPipe']);
   assert.equal(reversedMesh.struct.primitives.length,2);
   assert.equal(renderer.getGraphMetrics().reused,5);
   assert.equal(frameBuilds,frameBeforeOrder,'Slot reorder does not resample frames');
   assert.equal(out.getSharedMaterial(0),matPipe);
   assert.equal(out.getSharedMaterial(1),matRoad);
   for(const invalid of ['outputRoad','outputPipe,outputPipe',
     'outputRoad,unknown','outputRoad,outputPipe,unknown']){
     renderer.outputOrder=invalid;
     assert.throws(()=>renderer.rebuild(),/Output Order/);
     assert.equal(out.mesh,reversedMesh,
       'Bad Output Order cannot overwrite last committed Mesh');
     assert.deepEqual(renderer.getRenderedOutputIds(),['outputRoad','outputPipe']);
     assert.equal(reversedMesh.destroyed,false);
   }
   renderer.outputOrder='';
   renderer.update();
   assert.deepEqual(renderer.getRenderedOutputIds(),['outputPipe','outputRoad'],
     'Empty order preserves legacy alphabetic mapping');
   assert.equal(renderer.getGraphMetrics().reused,5);
   const prevCombined=multiMesh;
   multiShared.json.nodes.find(n=>n.id==='road').width=7;
   renderer.update();
   assert.notEqual(out.mesh,prevCombined,'Modifying one output rebuilds combined Mesh');
   assert.equal(renderer.getGraphMetrics().computed,2,
    'Only modified ribbon and its Output are recalculated');
   assert.equal(out.mesh.struct.primitives.length,2);
   const lastGood=out.mesh,lastOutputIds=renderer.getRenderedOutputIds();
   failCreate=true;
   assert.throws(()=>renderer.rebuild(),/mesh reset failure/);
   failCreate=false;
   assert.equal(out.mesh,lastGood,'Mesh.reset failure keeps last good multi-primitive Mesh');
   assert.equal(lastGood.destroyed,false);
   assert.deepEqual(renderer.getRenderedOutputIds(),lastOutputIds);
   failBind=true;
   assert.throws(()=>renderer.rebuild(),/mesh bind failure/);
   failBind=false;
   assert.equal(out.mesh,lastGood,'Binding failure does not overwrite previous Mesh');
   assert.equal(lastGood.destroyed,false);
   renderer.graphAsset=null;
   assert.throws(()=>renderer.rebuild(),/assigned JsonAsset/);
   assert.equal(out.mesh,lastGood);
   renderer.graphAsset=multiShared;
   // The same MeshRenderer supports 3–4 material primitives with the
   // stable lexicographically sorted V2 Output ID mapping.
   const outputsThree={...multiShared.json,nodes:[
    ...multiShared.json.nodes,
    {id:'extrude3',type:'extrude',input:'source',width:1,height:1},
    {id:'outputExtrude',type:'output',input:'extrude3'},
   ]};
   renderer.graphAsset={json:outputsThree};
   renderer.renderAllOutputs=true;renderer.outputId='ignored';
   const matThird=new Material(),matFourth=new Material();
   renderer.materialC=matThird;
   renderer.rebuild();
   assert.equal(out.mesh.struct.primitives.length,3);
   assert.deepEqual(renderer.getRenderedOutputIds(),
    ['outputExtrude','outputPipe','outputRoad']);
   assert.equal(out.getSharedMaterial(0),matPipe);
   assert.equal(out.getSharedMaterial(1),matRoad);
   assert.equal(out.getSharedMaterial(2),matThird);
   renderer.graphAsset={json:{...outputsThree,nodes:[
    ...outputsThree.nodes,
    {id:'outputTubeX',type:'output',input:'pipe'},
   ]}};
   renderer.materialD=matFourth;
   renderer.rebuild();
   assert.equal(out.mesh.struct.primitives.length,4);
   assert.deepEqual(renderer.getRenderedOutputIds(),
    ['outputExtrude','outputPipe','outputRoad','outputTubeX']);
   assert.equal(out.getSharedMaterial(3),matFourth);
   assert.equal(node.components.length,sourceChildren);
   renderer.graphAsset=multiShared;
   renderer.renderAllOutputs=false;renderer.outputId='';
   renderer.material=null;renderer.materialB=null;renderer.materialC=null;
   renderer.materialD=null;
   renderer.rebuild();
   assert.equal(out.mesh.struct,null,
    'Disabled multi-output uses the original single-primitive utils.createMesh path');
   assert.deepEqual(renderer.getRenderedOutputIds(),['outputRoad']);
   assert(lastGood.destroyed,'Switching modes releases only the former generated Mesh');
   assert.equal(node.components.length,sourceChildren);
   const beforeProfileMesh=out.mesh,profileFrameBuilds=frameBuilds;
   const oldGraphMetrics=renderer.getGraphMetrics();
   const profile=renderer.profileGraph();
   assert.equal(profile.graphVersion,2);
   assert.equal(profile.outputId,'outputRoad');
   assert.equal(profile.sampledFrames,13);
   assert.deepEqual([profile.cold.computed,profile.cold.reused],[5,0]);
   assert.deepEqual([profile.warm.computed,profile.warm.reused],[0,5]);
   assert.equal(profile.cold.nodes.length,5);
   assert(profile.warm.nodes.every(n=>n.cached));
   assert.equal(frameBuilds,profileFrameBuilds,
    'Warm/cold CPU profile must reuse sampled source frames');
   assert.equal(out.mesh,beforeProfileMesh,
    'CPU profiling cannot allocate or replace renderer-owned mesh');
   assert.deepEqual(renderer.getGraphMetrics(),oldGraphMetrics,
    'Diagnostic uses an isolated runner and does not alter live cache');
   renderer.useGraphAsset=false;renderer.graphAsset=null;renderer.outputId='';
   renderer.rebuild();
   const localMesh=out.mesh;
   const localProfile=renderer.profileGraph();
   assert.equal(localProfile.graphVersion,1);
   assert.equal(localProfile.cold.nodes.length,3);
   assert.equal(out.mesh,localMesh);
   renderer.graphJson='{invalid';
   assert.throws(()=>renderer.profileGraph(),/syntax/i);
   assert.equal(out.mesh,localMesh,'Invalid profiling graph retains last Mesh');
   renderer.graphJson=localSaved;
   // Native Mesh Asset reference belongs to the renderer, not the Graph JSON.
   const importedPos=new Float32Array([-1,0,0,1,0,0,-1,0,1,1,0,1]);
   const importedUV=new Float32Array([0,0,1,0,0,1,1,1]);
   const importedIndices=new Uint16Array([0,2,1,1,2,3]);
   const bytes=new ArrayBuffer(16),byteView=new Uint8Array(bytes);
   const imported={uuid:'readable-asset',data:bytes,allowDataAccess:true,
    struct:{primitives:[{vertexBundelIndices:[0]}],vertexBundles:[{attributes:[
      {name:'a_position',format:1},{name:'a_texCoord',format:2}]}]},
    readAttribute(_i,name){return name==='a_position'?importedPos:
      name==='a_texCoord'?importedUV:null;},
    readAttributeFormat(_i,name){return name==='a_position'?{name:'RGB32F'}:
      name==='a_texCoord'?{name:'RG32F'}:null;},
    readIndices(){return importedIndices;},
   };
   renderer.graphJson=JSON.stringify({version:1,nodes:[
    {id:'source',type:'spline'},{id:'sourceAsset',type:'meshAsset'},
    {id:'deform',type:'meshDeform',input:'source',meshInput:'sourceAsset',
     width:1,height:1,repeats:2},
    {id:'output',type:'output',input:'deform'},
   ],output:'output'});
   renderer.sourceMesh=imported;
   const beforeAsset=Array.from(importedPos),frameCountBeforeImport=frameBuilds;
   renderer.rebuild();
   assert.equal(renderer.getGraphMetrics().nodes,4);
   assert.equal(out.mesh.data.positions.length/3,8);
   assert.equal(frameBuilds,frameCountBeforeImport,'Mesh Asset change must reuse sampled spline frames');
   assert.deepEqual(Array.from(importedPos),beforeAsset,'Imported source buffer must remain unchanged');
   const graphMesh=out.mesh,previousAssetOutput=JSON.stringify(graphMesh.data);
   renderer.rebuild();
   assert.equal(renderer.getGraphMetrics().reused,4);
   importedPos[0]=-2;byteView[0]=24;
   renderer.update();
   assert.notEqual(out.mesh,graphMesh,'Reimport with same byte length invalidates graph output');
   assert.notEqual(JSON.stringify(out.mesh.data),previousAssetOutput);
   assert.equal(renderer.getGraphMetrics().computed,3);
   const goodAssetOutput=out.mesh;
   renderer.sourceMesh={...imported,allowDataAccess:false};
   assert.throws(()=>renderer.rebuild(),/Allow Data Access/);
   assert.equal(out.mesh,goodAssetOutput,'Invalid imported asset must not overwrite last Mesh');
   renderer.sourceMesh=imported;
   const cpuImport=renderer.profileGraph();
   assert(cpuImport.cold.nodes.some(n=>n.type==='meshAsset'));
   assert(cpuImport.warm.nodes.every(n=>n.cached));
   assert.equal(out.mesh,goodAssetOutput,'Profiler must not replace generated imported mesh');
   // Dual Mesh Asset slots: two imported sources are independent on one Graph.
   const slotBPos=new Float32Array([-1,0,0,1,0,0,-1,0,1,1,0,1]);
   const slotBData=new ArrayBuffer(16),slotBBytes=new Uint8Array(slotBData);
   const slotB={...imported,uuid:'readable-asset-b',data:slotBData,
    readAttribute(_i,name){return name==='a_position'?slotBPos:
      name==='a_texCoord'?importedUV:null;}};
   renderer.graphJson=JSON.stringify({version:2,nodes:[
    {id:'source',type:'spline'},
    {id:'assetA',type:'meshAsset'},
    {id:'assetB',type:'meshAsset',slot:1},
    {id:'deformA',type:'meshDeform',input:'source',meshInput:'assetA',axis:0},
    {id:'deformB',type:'meshDeform',input:'source',meshInput:'assetB',axis:2},
    {id:'outputA',type:'output',input:'deformA'},
    {id:'outputB',type:'output',input:'deformB'},
   ],output:'outputA'});
   renderer.sourceMeshB=slotB;renderer.outputId='outputA';
   const slotFrames=frameBuilds;
   renderer.rebuild();
   assert.equal(frameBuilds,slotFrames,'Changing mesh sources never resamples spline');
   assert.deepEqual(renderer.getGraphMetrics(),{computed:6,reused:1,nodes:7},
    'Shared spline source cache remains valid when upgrading to dual Mesh slots');
   const slotAMesh=JSON.stringify(out.mesh.data);
   slotBPos[0]=-1.75;slotBBytes[0]=31;
   renderer.update();
   assert.deepEqual(renderer.getGraphMetrics(),{computed:3,reused:4,nodes:7},
    'Reimport of slot B invalidates only its own branch');
   assert.equal(JSON.stringify(out.mesh.data),slotAMesh,
    'Slot A output is bit-for-bit stable when only Slot B changes');
   renderer.outputId='outputB';
   renderer.rebuild();
   assert.notEqual(JSON.stringify(out.mesh.data),slotAMesh,
    'Output B routes to the independent Mesh Asset slot');
   const outputBMesh=out.mesh;
   renderer.sourceMeshB=null;
   assert.throws(()=>renderer.rebuild(),/Source Mesh/);
   assert.equal(out.mesh,outputBMesh,'Missing slot B keeps previous bound Mesh');
   renderer.sourceMeshB=slotB;renderer.outputId='';
   // Phase 4.3g1: the *same* imported FBX Mesh with two submeshes can
   // feed slots A and B with independent native submesh selection.
   const subMeshPos=new Float32Array([-2,0,0,2,0,0,-2,0,1,2,0,1]);
   const multiImported={...imported,uuid:'readable-two-submeshes',
    struct:{...imported.struct,
     primitives:[{vertexBundelIndices:[0],primitiveMode:4},
      {vertexBundelIndices:[1],primitiveMode:4}],
     vertexBundles:[imported.struct.vertexBundles[0],imported.struct.vertexBundles[0]]},
    readAttribute(i,name){return name==='a_position'?
      (i===0?importedPos:subMeshPos):name==='a_texCoord'?importedUV:null;},
    readIndices(i){return importedIndices;},
   };
   renderer.sourceMesh=multiImported;
   renderer.sourceMeshB=multiImported;
   renderer.sourceSubMesh=0;renderer.sourceSubMeshB=1;
   renderer.outputId='outputB';
   const beforeSubMeshFrames=frameBuilds;
   renderer.rebuild();
   assert.equal(frameBuilds,beforeSubMeshFrames,
    'Submesh selector does not resample the source spline');
   const selectedSecond=JSON.stringify(out.mesh.data);
   assert.notEqual(selectedSecond,slotAMesh,
    'Selected imported submesh must affect output geometry');
   renderer.sourceSubMeshB=0;
   renderer.rebuild();
   assert.notEqual(JSON.stringify(out.mesh.data),selectedSecond,
    'Selecting a different submesh changes the dependent mesh output');
   assert.deepEqual(renderer.getGraphMetrics(),{computed:3,reused:4,nodes:7},
    'Changing submesh B dirties only asset B, deformB and outputB');
   const firstFromB=out.mesh,firstFromBData=JSON.stringify(out.mesh.data);
   renderer.sourceSubMeshB=9;
   assert.throws(()=>renderer.rebuild(),/Submesh Index/);
   assert.equal(out.mesh,firstFromB,
    'Invalid submesh selection preserves previously generated mesh');
   renderer.sourceSubMeshB=1;
   renderer.rebuild();
   assert.equal(JSON.stringify(out.mesh.data),selectedSecond);
   renderer.outputId='outputA';
   renderer.rebuild();
   const originalA=JSON.stringify(out.mesh.data);
   renderer.sourceSubMesh=1;renderer.rebuild();
   assert.notEqual(JSON.stringify(out.mesh.data),originalA,
    'Submesh A selector must be independent of submesh B');
   assert.deepEqual(renderer.getGraphMetrics(),{computed:3,reused:4,nodes:7});
   // Phase 4.3g2b2a: read shared Materials from an imported model
   // MeshRenderer, selecting the source submesh for each graph branch.
   renderer.sourceSubMesh=0;renderer.sourceSubMeshB=1;
   const importedRenderer=new MeshRenderer();
   importedRenderer.mesh=multiImported;
   const importedMatA=new Material(),importedMatB=new Material();
   importedRenderer.setSharedMaterial(importedMatA,0);
   importedRenderer.setSharedMaterial(importedMatB,1);
   renderer.materialSourceRenderer=importedRenderer;
   renderer.materialSourceRendererB=importedRenderer;
   renderer.autoBindImportedMaterials=true;
   renderer.renderAllOutputs=true;
   renderer.outputOrder='outputB,outputA';renderer.outputId='ignored';
   const beforeMaterialFrames=frameBuilds;
   renderer.rebuild();
   const importedCombined=out.mesh;
   assert.deepEqual(renderer.getRenderedOutputIds(),['outputB','outputA']);
   assert.equal(out.mesh.struct.primitives.length,2);
   assert.equal(out.getSharedMaterial(0),importedMatB);
   assert.equal(out.getSharedMaterial(1),importedMatA);
   assert.equal(frameBuilds,beforeMaterialFrames);
   assert.equal(importedRenderer.getSharedMaterial(0),importedMatA,
    'Source FBX model Materials must remain untouched');
   const importedMatHot=new Material(),metricsBeforeHot=renderer.getGraphMetrics();
   importedRenderer.setSharedMaterial(importedMatHot,1);
   renderer.update();
   assert.equal(out.mesh,importedCombined,'Hot material update never rebuilds geometry');
   assert.deepEqual(renderer.getGraphMetrics(),metricsBeforeHot);
   assert.equal(out.getSharedMaterial(0),importedMatHot);
   assert.equal(out.getSharedMaterial(1),importedMatA);
   const manualOverride=new Material();
   renderer.material=manualOverride;
   renderer.rebuild();
   assert.equal(out.getSharedMaterial(0),manualOverride,
    'Explicit Material A wins over inferred imported Material');
   renderer.material=null;renderer.rebuild();
   assert.equal(out.getSharedMaterial(0),importedMatHot);
   const beforeInvalidImport=out.mesh;
   importedRenderer.mesh=new Mesh({incorrect:true});
   assert.throws(()=>renderer.rebuild(),/does not match Source Mesh/);
   assert.equal(out.mesh,beforeInvalidImport,'Mismatched source model cannot replace last good Mesh');
   assert.equal(beforeInvalidImport.destroyed,false);
   assert.equal(out.getSharedMaterial(0),importedMatHot);
   importedRenderer.mesh=multiImported;
   importedRenderer.setSharedMaterial(null,1);
   assert.throws(()=>renderer.rebuild(),/missing Material/);
   assert.equal(out.mesh,beforeInvalidImport,'Missing source material rejects before mesh allocation');
   assert.equal(out.getSharedMaterial(1),importedMatA);
   importedRenderer.setSharedMaterial(importedMatHot,1);
   renderer.materialSourceRendererB=null;
   assert.throws(()=>renderer.rebuild(),/Material Source Renderer/);
   assert.equal(out.mesh,beforeInvalidImport);
   renderer.materialSourceRendererB=importedRenderer;
   renderer.rebuild();
   assert.equal(out.getSharedMaterial(0),importedMatHot);
   // Failure inside destination material assignment rolls back to the
   // previous Mesh + Materials before destroying only the transient Mesh.
   const committedImportedMesh=out.mesh;
   const previousSlot0=out.getSharedMaterial(0),previousSlot1=out.getSharedMaterial(1);
   const oldSet=out.setSharedMaterial.bind(out);
   let injected=false;
   out.setSharedMaterial=(material,slot)=>{
    if(slot===1&&!injected){injected=true;throw Error('Injected Material slot failure');}
    return oldSet(material,slot);
   };
   renderer.materialB=new Material();
   assert.throws(()=>renderer.rebuild(),/Injected Material slot failure/);
   out.setSharedMaterial=oldSet;
   renderer.materialB=null;
   assert.equal(out.mesh,committedImportedMesh,'Material setter failure restores previous Mesh');
   assert.equal(out.getSharedMaterial(0),previousSlot0);
   assert.equal(out.getSharedMaterial(1),previousSlot1);
   assert.equal(committedImportedMesh.destroyed,false);
   renderer.autoBindImportedMaterials=false;
   renderer.rebuild();
   assert.equal(renderer.getRenderedOutputIds().length,2);
   assert.equal(importedRenderer.getSharedMaterial(1),importedMatHot,
    'Turning off opt-in never changes source model Material');
   renderer.renderAllOutputs=false;renderer.outputOrder='';
   renderer.sourceSubMesh=0;renderer.sourceSubMeshB=0;
   renderer.sourceMesh=null;renderer.sourceMeshB=null;
   // Phase 4.3g2b2b1: renderer-owned authored polygon JsonAssets. The
   // optional per-Extrude profileSlot maps independent A/B data into one
   // multi-output mesh; pure preset nodes remain unchanged by default.
   const lProfile={format:'cocos-splines/profile',version:1,points:[
    {x:-.5,y:-.5},{x:.5,y:-.5},{x:.5,y:-.1},
    {x:.1,y:-.1},{x:.1,y:.5},{x:-.5,y:.5},
   ]};
   const squareProfile={format:'cocos-splines/profile',version:1,points:[
    {x:-.5,y:-.5},{x:.5,y:-.5},{x:.5,y:.5},{x:-.5,y:.5},
   ]};
   const authoredGraph=JSON.stringify({version:2,nodes:[
    {id:'source',type:'spline'},
    {id:'extrudeA',type:'extrude',input:'source',width:2,height:2,
     profileSlot:0,capEnds:true},
    {id:'extrudeB',type:'extrude',input:'source',width:2,height:1,
     profileSlot:1,capEnds:true},
    {id:'outputA',type:'output',input:'extrudeA'},
    {id:'outputB',type:'output',input:'extrudeB'},
   ],output:'outputA'});
   renderer.graphJson=authoredGraph;
   renderer.useGraphAsset=false;renderer.graphAsset=null;
   renderer.renderAllOutputs=true;renderer.outputOrder='';
   renderer.profileAssetA={json:lProfile};
   renderer.profileAssetB={json:squareProfile};
   const authoredFrameBuilds=frameBuilds;
   renderer.rebuild();
   assert.deepEqual(renderer.getRenderedOutputIds(),['outputA','outputB']);
   assert.equal(out.mesh.struct.primitives.length,2);
   assert.equal(frameBuilds,authoredFrameBuilds);
   const mappedGraph=JSON.parse(authoredGraph);
   mappedGraph.nodes.find(n=>n.id==='extrudeA').profileMaterials={outer:0,startCap:1,endCap:2};
   renderer.graphJson=JSON.stringify(mappedGraph);renderer.rebuild();
   assert.equal(out.mesh.struct.primitives.length,4);
   assert.equal(out.mesh.struct.vertexBundles.length,2);
   assert.deepEqual(renderer.getRenderedMaterialGroups(),[{outputId:'outputA',slot:0},{outputId:'outputA',slot:1},{outputId:'outputA',slot:2},{outputId:'outputB',slot:0}]);
   const lastMapped=out.mesh;
   const beforeBakeMetrics=renderer.getGraphMetrics();
   const snapshot=renderer.snapshotGeometryForBake();
   assert.deepEqual(snapshot.outputs.map(o=>o.outputId),['outputA','outputB']);
   assert(snapshot.outputs[0].geometry.triangleMaterialSlots.includes(2));
   assert.equal(out.mesh,lastMapped);
   assert.deepEqual(renderer.getGraphMetrics(),beforeBakeMetrics);
   assert.equal(frameBuilds,authoredFrameBuilds);
   const constant=(rgb,scale=[1,1,1],effectName='builtin-standard')=>{
    const m=new Material();m.effectName=effectName;m.technique=0;
    m.passes=[{passIndex:0,defines:{},blendState:{targets:[{blend:false}],isA2C:false},
     getHandle:n=>['albedo','mainColor'].includes(n)?1:['albedoScaleAndCutoff','colorScaleAndCutoff'].includes(n)?2:0,
     getUniform:(h,v)=>{const a=h===1?[...rgb,1]:[...scale,.5];return Object.assign(v,{x:a[0],y:a[1],z:a[2],w:a[3]});}}];
    return m;
   };
   const oldOverrides=[renderer.material,renderer.materialB,renderer.materialC,renderer.materialD];
   renderer.material=constant([1,0,0]);renderer.materialB=constant([0,1,0],[1,.5,1]);
   renderer.materialC=constant([0,0,1],[1,1,1],'builtin-unlit');renderer.materialD=constant([.25,.25,.25]);
   const albedoA=renderer.snapshotGeometryAlbedoForBake('outputA');
   assert.deepEqual(albedoA.outputs[0].albedoSlots,[{slot:0,rgba:[255,0,0,255]},{slot:1,rgba:[0,188,0,255]},{slot:2,rgba:[0,0,255,255]}]);
   assert.deepEqual(renderer.snapshotGeometryAlbedoForBake('outputB').outputs[0].albedoSlots,[{slot:0,rgba:[137,137,137,255]}]);
   renderer.materialD.passes[0].defines.USE_ALBEDO_MAP=true;
   assert.throws(()=>renderer.snapshotGeometryAlbedoForBake('outputB'),/does not support texture/);
   assert.deepEqual(renderer.snapshotGeometryAlbedoForBake('outputA'),albedoA,'Unselected material does not block bake');
   const textured=constant([1,.5,1]);textured.passes[0].defines.USE_ALBEDO_MAP=true;
   const texture=new Texture2D();textured.getProperty=()=>texture;
   textured.passes[0].getHandle=n=>n==='tilingOffset'?3:['albedo','mainColor'].includes(n)?1:2;
   const oldGet=textured.passes[0].getUniform;
   textured.passes[0].getUniform=(h,v)=>h===3?Object.assign(v,{x:2,y:3,z:.25,w:.5}):oldGet(h,v);
   renderer.materialD=textured;
   const textureSnapshot=renderer.snapshotGeometryTexturedAlbedoForBake('outputB');
   assert.deepEqual(textureSnapshot.outputs[0].sourceDescriptors,[{slot:0,imageUuid:'source-image-001',width:64,height:64,wrapU:'repeat',wrapV:'clamp',filter:'bilinear',colorSpace:'srgb',uvTransform:[2,-3,.25,.5],linearTint:[1,.5,1],filterEncoded:true}]);
   renderer.material=textured;
   const mixedSnapshot=renderer.snapshotGeometryTexturedAlbedoForBake('outputA').outputs[0];
   assert.deepEqual(mixedSnapshot.sourceDescriptors,textureSnapshot.outputs[0].sourceDescriptors);
   assert.deepEqual(mixedSnapshot.albedoSlots,[{slot:1,rgba:[0,188,0,255]},{slot:2,rgba:[0,0,255,255]}]);
   renderer.material=constant([1,0,0]);
   const constantSnapshot=renderer.snapshotGeometryTexturedAlbedoForBake('outputA').outputs[0];
   assert.deepEqual(constantSnapshot.sourceDescriptors,[]);
   assert.deepEqual(constantSnapshot.albedoSlots,albedoA.outputs[0].albedoSlots);
   texture.info.mipFilter=2;assert.throws(()=>renderer.snapshotGeometryTexturedAlbedoForBake('outputB'),/mip filter/);texture.info.mipFilter=0;
   textured.passes[0].defines.ALBEDO_UV='v_uv1';assert.throws(()=>renderer.snapshotGeometryTexturedAlbedoForBake('outputB'),/UV0/);delete textured.passes[0].defines.ALBEDO_UV;
   texture.isCompressed=true;assert.throws(()=>renderer.snapshotGeometryTexturedAlbedoForBake('outputB'),/uncompressed/);texture.isCompressed=false;
   const pbr=(values)=>{
    const m=constant([1,1,1]);m.passes[0].getHandle=n=>n==='pbrParams'?3:0;
    m.passes[0].getUniform=(h,v)=>Object.assign(v,{x:values[0],y:values[1],z:values[2],w:values[3]});
    return m;
   };
   const savedMaterials=[renderer.material,renderer.materialB,renderer.materialC,renderer.materialD];
   renderer.material=pbr([.2,.5,.75,.4]);renderer.materialB=pbr([1,.1,0,.5]);renderer.materialC=pbr([0,1,1,.6]);renderer.materialD=pbr([.8,.25,.9,.5]);
   const ormA=renderer.snapshotGeometryConstantOrmForBake('outputA');
   assert.deepEqual(ormA.outputs[0].ormSlots,[{slot:0,occlusion:1,roughness:.5,metallic:.75},{slot:1,occlusion:1,roughness:.1,metallic:0},{slot:2,occlusion:1,roughness:1,metallic:1}]);
   assert.deepEqual(renderer.snapshotGeometryConstantOrmForBake('outputB').outputs[0].ormSlots,[{slot:0,occlusion:1,roughness:.25,metallic:.9}]);
   renderer.materialD.passes[0].defines.USE_PBR_MAP=true;
   const ormMaterial=renderer.materialD;
   ormMaterial.passes[0].getHandle=n=>n==='pbrParams'?3:n==='tilingOffset'?4:0;
   const readPbr=ormMaterial.passes[0].getUniform;
   ormMaterial.passes[0].getUniform=(h,v)=>h===4?Object.assign(v,{x:2,y:3,z:.25,w:.5}):readPbr(h,v);
   ormMaterial.getProperty=n=>{assert(['pbrMap','occlusionMap'].includes(n));return texture;};
   ormMaterial.passes[0].defines.USE_OCCLUSION_MAP=true;
   const sampled=renderer.snapshotGeometrySampledOrmForBake('outputB').outputs[0].ormSlots[0];
   assert.equal(sampled.occlusionStrength,.8);assert.equal(sampled.roughness,.25);assert.equal(sampled.metallic,.9);
   assert.equal(sampled.pbrMap.colorSpace,'linear');assert.deepEqual(sampled.pbrMap.uvTransform,[2,-3,.25,.5]);
   assert.deepEqual(sampled.pbrMap,sampled.occlusionMap);
   ormMaterial.passes[0].defines.DEFAULT_UV='v_uv1';
   assert.throws(()=>renderer.snapshotGeometrySampledOrmForBake('outputB'),/UV0/);
   delete ormMaterial.passes[0].defines.DEFAULT_UV;
   ormMaterial.passes[0].defines.ROUGHNESS_CHANNEL='r';
   assert.throws(()=>renderer.snapshotGeometrySampledOrmForBake('outputB'),/channel mapping/);
   delete ormMaterial.passes[0].defines.ROUGHNESS_CHANNEL;
   assert.equal(renderer.snapshotGeometrySampledOrmForBake('outputA').outputs[0].ormSlots.length,3);
   assert.throws(()=>renderer.snapshotGeometryConstantOrmForBake('outputB'),/PBR\/AO maps/);
   assert.deepEqual(renderer.snapshotGeometryConstantOrmForBake('outputA'),ormA);
   const emission=(rgb,scale,map=false)=>{
    const m=constant([1,1,1]);m.passes[0].defines.USE_EMISSIVE_MAP=map;
    m.passes[0].getHandle=n=>({emissive:1,emissiveScaleParam:2,tilingOffset:3}[n]||0);
    m.passes[0].getUniform=(h,v)=>{const a=h===1?[...rgb,1]:h===2?[...scale,1]:[2,3,.25,.5];return Object.assign(v,{x:a[0],y:a[1],z:a[2],w:a[3]});};
    m.getProperty=n=>{assert.equal(n,'emissiveMap');return texture;};
    return m;
   };
   const savedOrm=[renderer.material,renderer.materialB,renderer.materialC,renderer.materialD];
   renderer.material=emission([.25,0,0],[2,1,1]);
   renderer.materialB=emission([0,0,0],[1,.5,1],true);
   renderer.materialC=emission([0,0,0],[1,1,1]);
   renderer.materialD=emission([0,0,1],[1,1,.5]);
   const emissionA=renderer.snapshotGeometryEmissiveForBake('outputA').outputs[0];
   assert.deepEqual(emissionA.albedoSlots,[{slot:0,rgba:[188,0,0,255]},{slot:2,rgba:[0,0,0,255]}]);
   assert.deepEqual(emissionA.sourceDescriptors,[{slot:1,imageUuid:'source-image-001',width:64,height:64,wrapU:'repeat',wrapV:'clamp',filter:'bilinear',colorSpace:'srgb',uvTransform:[2,-3,.25,.5],linearTint:[1,.5,1],filterEncoded:true}]);
   assert.deepEqual(renderer.snapshotGeometryEmissiveForBake('outputB').outputs[0].albedoSlots,[{slot:0,rgba:[0,0,188,255]}]);
   renderer.materialD=emission([0,0,1],[1,1,2]);
   assert.throws(()=>renderer.snapshotGeometryEmissiveForBake('outputB'),/HDR/);
   renderer.materialD=emission([0,0,0],[2,1,1],true);
   assert.throws(()=>renderer.snapshotGeometryEmissiveForBake('outputB'),/HDR/);
   renderer.materialD=emission([0,0,0],[1,1,1],true);
   renderer.materialD.passes[0].defines.EMISSIVE_UV='v_uv1';
   assert.throws(()=>renderer.snapshotGeometryEmissiveForBake('outputB'),/UV0/);
   assert.deepEqual(renderer.snapshotGeometryEmissiveForBake('outputA').outputs[0],emissionA);
   [renderer.material,renderer.materialB,renderer.materialC,renderer.materialD]=savedOrm;
   renderer.materialD=pbr([0,1.1,0,.5]);assert.throws(()=>renderer.snapshotGeometryConstantOrmForBake('outputB'),/finite PBR/);
   renderer.materialD=constant([1,1,1],[1,1,1],'builtin-unlit');assert.throws(()=>renderer.snapshotGeometryConstantOrmForBake('outputB'),/builtin-standard/);
   [renderer.material,renderer.materialB,renderer.materialC,renderer.materialD]=savedMaterials;
   renderer.materialD=constant([1,1,1],[2,1,1]);
   assert.throws(()=>renderer.snapshotGeometryAlbedoForBake('outputB'),/RGBA8 range/);
   assert.throws(()=>renderer.snapshotGeometryAlbedoForBake('missing'),/not rendered/);
   assert.equal(out.mesh,lastMapped);assert.deepEqual(renderer.getGraphMetrics(),beforeBakeMetrics);
   [renderer.material,renderer.materialB,renderer.materialC,renderer.materialD]=oldOverrides;
   mappedGraph.nodes.find(n=>n.id==='extrudeB').profileMaterials={outer:0,endCap:1};
   renderer.graphJson=JSON.stringify(mappedGraph);
   assert.throws(()=>renderer.rebuild(),/four material primitives/i);
   assert.equal(out.mesh,lastMapped);
   renderer.renderAllOutputs=false;renderer.outputId='outputA';renderer.rebuild();
   assert.equal(out.mesh.struct.primitives.length,3);
   assert.deepEqual(renderer.getRenderedOutputIds(),['outputA']);
   renderer.renderAllOutputs=true;renderer.outputId='';renderer.graphJson=authoredGraph;renderer.rebuild();
   assert.equal(frameBuilds,authoredFrameBuilds);
   // UV-only Profile edits dirty only dependent Extrude + Output, never
   // source spline frames or the other authored branch.
   const uvBaseline=out.mesh;
   squareProfile.uv={seamEdge:2,edgeWeights:[1,2,1,1]};
   renderer.update();
   assert.notEqual(out.mesh,uvBaseline,'Hot Profile UV change rebuilds output');
   assert.deepEqual(renderer.getGraphMetrics(),{computed:2,reused:3,nodes:5});
   assert.equal(frameBuilds,authoredFrameBuilds);
   const uvLastGood=out.mesh;
   squareProfile.uv.edgeWeights[0]=5;
   assert.throws(()=>renderer.rebuild(),/Graph Profile Asset UV/);
   assert.equal(out.mesh,uvLastGood,'Invalid authored UV retains last-good Mesh');
   assert.equal(uvLastGood.destroyed,false);
   squareProfile.uv.edgeWeights[0]=1;
   renderer.rebuild();
   // Opt-in metric U tiling on Profile B changes UV only, not Path or A.
   const normalizedUvMesh=out.mesh;
   squareProfile.uv.uMetersPerRepeat=1.5;
   renderer.update();
   assert.notEqual(out.mesh,normalizedUvMesh,'Metric U changes output mesh');
   assert.deepEqual(renderer.getGraphMetrics(),{computed:2,reused:3,nodes:5});
   assert.equal(frameBuilds,authoredFrameBuilds,
    'Metric UV uses previous Spline frame samples');
   const lastMetricMesh=out.mesh;
   squareProfile.uv.uMetersPerRepeat=0;
   assert.throws(()=>renderer.rebuild(),/Graph Profile Asset UV/);
   assert.equal(out.mesh,lastMetricMesh,'Invalid metric UV keeps last-good Mesh');
   assert.equal(lastMetricMesh.destroyed,false);
   squareProfile.uv.uMetersPerRepeat=1.5;
   renderer.rebuild();
   // World-space Profile U consumes the renderer matrix and preserves
   // prior mesh when the JsonAsset schema is invalid.
   // Multi-output uses an interleaved vertex bundle, not Mesh.data.uvs.
   // Read UV0 from the second typed submesh vertex bundle (slot B).
   const outputBUv=mesh=>{
    const bundle=mesh.struct.vertexBundles[1];
    const bytes=mesh.data;
    const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const result=[];
    for(let i=0;i<bundle.view.count;i++){
     const offset=bundle.view.offset+i*bundle.view.stride;
     result.push(dv.getFloat32(offset+24,true),
      dv.getFloat32(offset+28,true));
    }
    return result;
   };
   const localUv=outputBUv(out.mesh);
   squareProfile.uv.uWorldSpace=true;
   renderer.rebuild();
   assert.deepEqual(outputBUv(out.mesh),localUv,
    'Identity renderer matrix reproduces nominal side metric U');
   assert.deepEqual(renderer.getGraphMetrics(),{computed:2,reused:3,nodes:5});
   const unchangedWorldFrames=frameBuilds;
   node.worldMatrix.m00=2;
   renderer.rebuild();
   assert.notDeepEqual(outputBUv(out.mesh),localUv,
    'Renderer Node scale adjusts opted-in World-space U');
   assert.equal(frameBuilds,unchangedWorldFrames+1,
    'Transform change invalidates cached local spline frames');
   node.worldMatrix.m00=1;
   renderer.rebuild();
   assert.deepEqual(outputBUv(out.mesh),localUv,
    'Reverting scale restores original UV metric');
   const framesAfterWorldTransforms=frameBuilds;
   const lastWorldGood=out.mesh;
   squareProfile.uv.uWorldSpace='true';
   assert.throws(()=>renderer.rebuild(),/Graph Profile Asset UV uWorldSpace/);
   assert.equal(out.mesh,lastWorldGood,'Bad world UV flag retains prior mesh');
   squareProfile.uv.uWorldSpace=true;
   renderer.rebuild();
   const authoredFirst=out.mesh;
   renderer.profileAssetC={json:{format:'bad'}};
   renderer.update();
   assert.equal(out.mesh,authoredFirst,
    'Unused author Profile Asset C cannot invalidate the renderer');
   squareProfile.points[1].x=.8;
   renderer.update();
   assert.notEqual(out.mesh,authoredFirst,'Changing active Profile B rebuilds mesh');
   assert.deepEqual(renderer.getGraphMetrics(),{computed:2,reused:3,nodes:5},
    'Only Extrude B and Output B recalculate when Profile B changes');
   assert.equal(frameBuilds,framesAfterWorldTransforms,
    'Updating authored profile reuses sampled Spline frames');
   const authoredLastGood=out.mesh;
   squareProfile.points[1].x=3;
   assert.throws(()=>renderer.rebuild(),/Graph Profile Asset/);
   assert.equal(out.mesh,authoredLastGood,
    'Invalid authored profile retains last-good generated Mesh');
   assert.equal(authoredLastGood.destroyed,false);
   squareProfile.points[1].x=.8;
   renderer.profileAssetB=null;
   assert.throws(()=>renderer.rebuild(),/Graph Profile Asset slot 1/);
   assert.equal(out.mesh,authoredLastGood);
   renderer.profileAssetB={json:squareProfile};
   renderer.rebuild();
   const authoredProfile=renderer.profileGraph();
   assert.equal(authoredProfile.graphVersion,2);
   assert.equal(authoredProfile.cold.nodes.length,5);
   assert(authoredProfile.warm.nodes.every(n=>n.cached));
   // Opt-out: remove both profileSlot bindings and restore built-in presets.
   const presetGraph=JSON.parse(authoredGraph);
   presetGraph.nodes.filter(n=>n.type==='extrude').forEach(n=>delete n.profileSlot);
   renderer.graphJson=JSON.stringify(presetGraph);
   renderer.profileAssetA=null;renderer.profileAssetB=null;
   renderer.rebuild();
   assert.equal(out.mesh.struct.primitives.length,2);
   const external=new Mesh({other:true});
   out.mesh=external;
   renderer.onDestroy();
   assert.equal(out.mesh,external,'Destroy does not clear externally assigned Mesh');
   assert.equal(external.destroyed,false,'Never destroys mesh assets not owned by graph');
   assert(renderer.getMeshGizmoGeometry()===null);
   const source=fs.readFileSync(root+'/assets/splines/Components/SplineGeometryGraphRenderer.ts','utf8');
   assert(source.includes('@registerGizmos(SplineGeometryGraphGizmos)'));
   assert(!source.includes('onDrawGizmosSelected():'));
   const pkg=require(root+'/package.json');
   assert.equal(pkg.contributions.inspector.section.node[
     'Splines.SplineGeometryGraphRenderer'],
     './dist/contributions/inspector/GeometryGraph.js');
   assert.deepEqual(pkg.contributions.messages['rebuild-geometry-graph'].methods,
    ['rebuildGeometryGraph']);
   const panel=require(root+'/dist/contributions/inspector/GeometryGraph.js');
   assert(panel.template.includes('spl-field-graphJson'));
   assert(panel.template.includes('spl-rebuild-graph'));
   assert(pkg.scripts.test.includes('geometry-graph-renderer-v2.test.cjs'));
   // Independent multi-source renderer: same source in A/B/C shares a
   // single field, distinct source identity and affine revisions invalidate.
   {
    const n=new Node('deduplicated-spline-slots'),mr=n.addComponent(MeshRenderer);
    const g=n.addComponent(SplineGeometryGraphRenderer);
    const makeSource=(name,offset)=>({count:2,segmentCount:1,closed:false,node:new Node(name),
     testOffset:offset,revision:1,getRevision(){return String(this.revision);}});
    const common=makeSource('shared-path',0),distinct=makeSource('shared-path',5);
    g.spline=common;g.splineB=common;g.splineC=common;g.samplesPerCurve=64;
    const graph={version:2,nodes:[
     {id:'a',type:'spline',slot:0},{id:'b',type:'spline',slot:1},{id:'c',type:'spline',slot:2},
     {id:'ra',type:'ribbon',input:'a',width:2},{id:'rb',type:'ribbon',input:'b',width:2},
     {id:'rc',type:'ribbon',input:'c',width:2},
     {id:'oa',type:'output',input:'ra'},{id:'ob',type:'output',input:'rb'},{id:'oc',type:'output',input:'rc'}
    ],output:'oa'};
    g.graphJson=JSON.stringify(graph);
    const builds=frameBuilds;vectorAllocations=0;g.rebuild();
    assert.equal(frameBuilds-builds,1);assert(vectorAllocations<20,'Local frame conversion uses constant scratch vectors');
    assert.equal(g.getPreparationTelemetry().cachedFields,1);
    assert.equal(g.getPreparationTelemetry().cachedSlots,3);
    assert.equal(g.getPreparationTelemetry().planParses,1);
    const snapshot=mr.mesh;
    for(let i=0;i<1024;i++)g.update();
    assert.equal(mr.mesh,snapshot);assert.equal(g.getPreparationTelemetry().planParses,1);
    assert.equal(frameBuilds-builds,1);
    g.outputId='ob';g.update();assert.deepEqual(mr.mesh.data,snapshot.data);
    g.splineB=distinct;g.update();
    assert.equal(frameBuilds-builds,2);assert.equal(g.getPreparationTelemetry().cachedFields,2);
    assert.notDeepEqual(mr.mesh.data,snapshot.data,'Same UUID/revision is not the same spline identity');
    g.splineB=common;g.update();assert.equal(frameBuilds-builds,2);
    assert.equal(g.getPreparationTelemetry().cachedFields,1);
    common.revision++;g.update();assert.equal(frameBuilds-builds,3);
    common.node.worldMatrix.m12=3;g.update();assert.equal(frameBuilds-builds,4);
    n.worldMatrix.m12=2;g.update();assert.equal(frameBuilds-builds,5);
    const committed=mr.mesh,committedFields=g._splineFrameCache;
    distinct.revision++;g.splineB=distinct;failCreate=true;
    assert.throws(()=>g.rebuild(),/allocation failure/);failCreate=false;
    assert.equal(mr.mesh,committed);assert.equal(g._splineFrameCache,committedFields);
    g.splineB=common;g.rebuild();
    const beforeInvalid=g.getPreparationTelemetry().planParses;
    g.graphJson='{broken';assert.throws(()=>g.rebuild(),/JSON syntax/);
    g.graphJson=JSON.stringify(graph);g.rebuild();
    assert.equal(g.getPreparationTelemetry().planParses,beforeInvalid);
    g.graphAsset={json:graph};g.useGraphAsset=true;g.update();
    assert.equal(g.getPreparationTelemetry().planParses,beforeInvalid);
    graph.nodes.find(x=>x.id==='rb').width=4;g.update();
    assert.equal(g.getPreparationTelemetry().planParses,beforeInvalid+1);
    g.onDestroy();assert.equal(g.getPreparationTelemetry().cachedSlots,0);
    console.log('GRAPH PREPARATION PASS: 3 alias slots/1 field, 1024 unchanged updates/1 parse, identity and transaction guards.');
   }
   // Separate renderer avoids interfering with the earlier frame/cache assertions.
   const rootNode=new Node('conform-scene'),conformNode=new Node('conform-output');
   conformNode.parent=rootNode;
   const conformOut=new MeshRenderer();conformOut.node=conformNode;
   const conformRenderer=new SplineGeometryGraphRenderer();conformRenderer.node=conformNode;
   conformNode.components=[conformOut,conformRenderer];
   conformRenderer.spline={count:2,segmentCount:1,closed:false,node:new Node('conform-source'),getRevision:()=> '1'};
   const target=new Collider();target.node=new Node('terrain');target.node.parent=rootNode;
   target.enabled=true;physics.target=target;
   conformRenderer.graphJson=JSON.stringify({version:1,output:'output',nodes:[
    {id:'source',type:'spline'},{id:'conform',type:'conform',input:'source'},
    {id:'ribbon',type:'ribbon',input:'conform',width:2},{id:'output',type:'output',input:'ribbon'}]});
   assert.throws(()=>conformRenderer.rebuild(),/explicit/i);
   conformRenderer.conformColliders=[target];
   conformRenderer.rebuild();
   assert(physicsQueries>0);
   assert(conformOut.mesh.data.positions.some((v,i)=>i%3===1&&v===-2));
   const priorQueries=physicsQueries;
   groundY=-3;conformRenderer.rebuild();
   assert(physicsQueries>priorQueries,'Manual rebuild must re-query Physics even when bounds unchanged');
   assert(conformOut.mesh.data.positions.some((v,i)=>i%3===1&&v===-3));
   const conformedMesh=conformOut.mesh;missSurface=true;
   assert.throws(()=>conformRenderer.rebuild(),/missed/i);
   assert.equal(conformOut.mesh,conformedMesh);
   assert.equal(conformedMesh.destroyed,false);
   missSurface=false;conformRenderer.conformColliders=[target,target];
   assert.throws(()=>conformRenderer.rebuild(),/unique/i);
   assert.equal(conformOut.mesh,conformedMesh);
   const multiNode=new Node('multi-spline'),multiOut=new MeshRenderer();
   multiOut.node=multiNode;
   const multiRenderer=new SplineGeometryGraphRenderer();multiRenderer.node=multiNode;
   multiNode.components=[multiOut,multiRenderer];
   let revB=1;
   multiRenderer.spline={count:2,segmentCount:1,closed:false,node:new Node('slotA'),getRevision:()=> 'A1'};
   multiRenderer.splineB={count:2,segmentCount:1,closed:false,node:new Node('slotB'),getRevision:()=>String(revB),testOffset:10};
   multiRenderer.graphJson=JSON.stringify({version:2,output:'oa',nodes:[
    {id:'sa',type:'spline'},{id:'ra',type:'ribbon',input:'sa',width:2},{id:'oa',type:'output',input:'ra'},
    {id:'sb',type:'spline',slot:1},{id:'rb',type:'ribbon',input:'sb',width:2},{id:'ob',type:'output',input:'rb'}]});
   multiRenderer.outputId='ob';
   const beforeMulti=frameBuilds;
   multiRenderer.rebuild();
   assert.equal(frameBuilds,beforeMulti+2);
   assert.equal(multiOut.mesh.data.positions[0],9);
   multiRenderer.splineB.testOffset=20;revB++;
   multiRenderer.rebuild();
   assert.equal(frameBuilds,beforeMulti+3,'Only changed Spline B resamples');
   assert.equal(multiOut.mesh.data.positions[0],19);
   assert.deepEqual(multiRenderer.getGraphMetrics(),{computed:3,reused:3,nodes:6});
   const oldMulti=multiOut.mesh,oldB=multiRenderer.splineB;
   multiRenderer.splineB=null;
   assert.throws(()=>multiRenderer.rebuild(),/slot 1/i);
   assert.equal(multiOut.mesh,oldMulti);
   multiRenderer.splineB=oldB;
   multiRenderer.rebuild();
   assert.equal(frameBuilds,beforeMulti+3);
   multiRenderer.outputId='oa';multiRenderer.rebuild();
   assert.equal(multiOut.mesh.data.positions[0],-1);
   multiRenderer.renderAllOutputs=true;multiRenderer.rebuild();
   assert.deepEqual(multiRenderer.getRenderedOutputIds(),['oa','ob']);
   assert.equal(frameBuilds,beforeMulti+3);
   const collision=new MeshCollider();collision.node=multiNode;multiNode.components.push(collision);
   multiRenderer.generateCollider=true;multiRenderer.colliderTarget=collision;
   multiRenderer.rebuild();
   const collisionMesh=collision.mesh,visualMesh=multiOut.mesh;
   assert(collisionMesh&&collisionMesh!==visualMesh);
   assert.deepEqual(Object.keys(collisionMesh.data).sort(),['indices','positions']);
   assert.equal(multiRenderer.getGeneratedColliderMesh(),collisionMesh);
   revB++;failCollisionBind=true;
   assert.throws(()=>multiRenderer.rebuild(),/collider bind failure/i);
   failCollisionBind=false;
   assert.equal(collision.mesh,collisionMesh);assert.equal(multiOut.mesh,visualMesh);
   assert.equal(collisionMesh.destroyed,false);assert.equal(visualMesh.destroyed,false);
   multiRenderer.rebuild();assert(collisionMesh.destroyed);
   const owned=collision.mesh;
   const foreign=new Mesh({external:true});collision.mesh=foreign;
   assert.throws(()=>multiRenderer.rebuild(),/existing Mesh/i);
   assert.equal(collision.mesh,foreign);
   multiRenderer.generateCollider=false;multiRenderer.update();
   assert(owned.destroyed);assert.equal(foreign.destroyed,false);assert.equal(collision.mesh,foreign);
   collision.mesh=null;multiRenderer.generateCollider=true;
   collision.convex=true;assert.throws(()=>multiRenderer.rebuild(),/non-convex/i);collision.convex=false;
   const rb=new RigidBody();multiNode.components.push(rb);
   assert.throws(()=>multiRenderer.rebuild(),/RigidBody/i);multiNode.components.pop();
   multiRenderer.rebuild();const disabledMesh=collision.mesh;
   multiRenderer.onDisable();assert.equal(collision.mesh,null);assert(disabledMesh.destroyed);
   multiRenderer.onEnable();assert(collision.mesh);
   // Runtime chunk mode: independent nodes and meshes, output B-only invalidation,
   // material updates, collider/visual rollback and lifecycle.
   multiRenderer.runtimeChunking=true;multiRenderer.chunkTriangles=256;
   multiRenderer.material=new Material();multiRenderer.materialB=new Material();
   multiRenderer.rebuild();
   let chunks=multiRenderer.getRenderedChunkMeshes();
   assert.equal(chunks.length,2);assert.equal(multiOut.mesh,null);
   assert.equal(multiNode.children.length,2);
   assert.equal(multiNode.children[1].getComponent(MeshRenderer).getSharedMaterial(0),multiRenderer.materialB);
   multiRenderer.rebuild();assert.deepEqual(multiRenderer.getRenderedChunkMeshes(),chunks);
   {
    multiRenderer.generateTangents=true;multiRenderer.rebuild();
    const tangentChunks=multiRenderer.getRenderedChunkMeshes();
    assert.equal(tangentChunks.length,2);assert(chunks.every(m=>m.destroyed));
    assert(tangentChunks.every(m=>m.struct.vertexBundles.every(b=>b.view.stride===48&&b.attributes.some(a=>a.name==='a_tangent'))));
    multiRenderer.rebuild();assert.deepEqual(multiRenderer.getRenderedChunkMeshes(),tangentChunks);
    multiRenderer.generateTangents=false;failCreate=true;
    assert.throws(()=>multiRenderer.rebuild(),/reset failure/);failCreate=false;
    assert.deepEqual(multiRenderer.getRenderedChunkMeshes(),tangentChunks);assert(tangentChunks.every(m=>!m.destroyed));
    multiRenderer.rebuild();assert(tangentChunks.every(m=>m.destroyed));
    assert(multiRenderer.getRenderedChunkMeshes().every(m=>m.struct.vertexBundles[0].view.stride===32));
   }
   chunks=multiRenderer.getRenderedChunkMeshes();
   revB++;multiRenderer.splineB.testOffset+=5;
   const stableCollider=collision.mesh;failCollisionBind=true;
   assert.throws(()=>multiRenderer.rebuild(),/collider bind failure/i);failCollisionBind=false;
   assert.deepEqual(multiRenderer.getRenderedChunkMeshes(),chunks);assert.equal(multiNode.children.length,2);
   assert.equal(collision.mesh,stableCollider);assert.equal(chunks[1].destroyed,false);
   multiRenderer.rebuild();const changed=multiRenderer.getRenderedChunkMeshes();
   assert.equal(changed[0],chunks[0]);assert.notEqual(changed[1],chunks[1]);assert(chunks[1].destroyed);
   multiRenderer.materialB=new Material();multiRenderer.update();
   assert.deepEqual(multiRenderer.getRenderedChunkMeshes(),changed);
   assert.equal(multiNode.children[1].getComponent(MeshRenderer).getSharedMaterial(0),multiRenderer.materialB);
   multiRenderer.runtimeChunking=false;multiRenderer.rebuild();assert(multiOut.mesh);assert.equal(multiNode.children.length,0);assert(changed.every(m=>m.destroyed));
   multiRenderer.runtimeChunking=true;multiRenderer.rebuild();const finalChunks=multiRenderer.getRenderedChunkMeshes();
   multiRenderer.onDisable();assert.equal(multiNode.children.length,0);assert(finalChunks.every(m=>m.destroyed));
   multiRenderer.onEnable();assert.equal(multiRenderer.getRenderedChunkMeshes().length,2);
   // LOD with full-detail collider and independent bake snapshot, including chunks.
   const observer=new Node('observer');observer.worldPosition=new Vec3(0,0,5);
   multiRenderer.runtimeLod=true;multiRenderer.lodTarget=observer;
   multiRenderer.lodNearDistance=20;multiRenderer.lodFarDistance=60;
   multiRenderer.runtimeChunking=false;multiRenderer.rebuild();
   assert.equal(multiRenderer.getRenderedLodLevel(),0);
   const fullMesh=multiOut.mesh,fullCollider=collision.mesh;
   const fullTriangles=fullMesh.struct.primitives.reduce((s,p)=>s+p.indexView.count/3,0);
   const bakeBefore=multiRenderer.snapshotGeometryForBake();
   observer.worldPosition=new Vec3(0,30,5);multiRenderer.update();
   assert.equal(multiRenderer.getRenderedLodLevel(),1);assert.equal(collision.mesh,fullCollider);
   const medium=multiOut.mesh;assert(medium.struct.primitives.reduce((s,p)=>s+p.indexView.count/3,0)<fullTriangles);
   assert.deepEqual(multiRenderer.snapshotGeometryForBake(),bakeBefore);
   observer.worldPosition=new Vec3(0,19,5);multiRenderer.update();assert.equal(multiOut.mesh,medium);
   observer.worldPosition=new Vec3(0,0,100);failCreate=true;multiRenderer.update();failCreate=false;
   assert.equal(multiOut.mesh,medium);assert.equal(multiRenderer.getRenderedLodLevel(),1);assert.equal(collision.mesh,fullCollider);
   multiRenderer.rebuild();assert.equal(multiRenderer.getRenderedLodLevel(),2);assert.equal(collision.mesh,fullCollider);
   assert(multiOut.mesh.struct.primitives.reduce((s,p)=>s+p.indexView.count/3,0)<medium.struct.primitives.reduce((s,p)=>s+p.indexView.count/3,0));
   multiRenderer.runtimeChunking=true;multiRenderer.rebuild();assert.equal(multiRenderer.getRenderedLodLevel(),2);assert.equal(multiRenderer.getRenderedChunkMeshes().length,2);
   observer.worldPosition=new Vec3(0,0,5);multiRenderer.update();assert.equal(multiRenderer.getRenderedLodLevel(),0);
   const destroyedMesh=collision.mesh;
   multiRenderer.onDestroy();assert.equal(collision.mesh,null);assert(destroyedMesh.destroyed);assert.equal(multiNode.children.length,0);
   {
    const {SplineNoise,SplineNoiseLayer}=require(temp+'/Components/SplineNoise.js');
    const owner=new Node('noise graph'),out=owner.addComponent(MeshRenderer),renderer=owner.addComponent(SplineGeometryGraphRenderer);
    renderer.spline={count:2,segmentCount:1,closed:false,node:new Node('noise source'),getRevision:()=>1};
    const graph={version:1,output:'out',nodes:[{id:'src',type:'spline'},
     {id:'noise',type:'noise',input:'src',noiseMode:1},{id:'ribbon',type:'ribbon',input:'noise',width:2},
     {id:'out',type:'output',input:'ribbon'}]};
    renderer.graphJson=JSON.stringify(graph);
    assert.throws(()=>renderer.rebuild(),/requires Spline Noise Layers/);
    assert.throws(()=>renderer.validatePortableGraphInputs(),/requires Spline Noise Layers/);
    const noise=owner.addComponent(SplineNoise);noise.enabled=true;
    const l=new SplineNoiseLayer();l.amplitude=new Vec3(.3,.15,0);noise.layers=[l];
    renderer.rebuild();const first=out.mesh,firstBake=renderer.snapshotGeometryForBake(),builds=frameBuilds;
    renderer.update();assert.equal(out.mesh,first);
    noise.showGizmos=true;noise.gizmoSamples=8;renderer.update();assert.equal(out.mesh,first);
    l.seed++;renderer.update();assert.notEqual(out.mesh,first);assert(first.destroyed);
    assert.equal(frameBuilds,builds);assert.deepEqual(renderer.getGraphMetrics(),{computed:3,reused:1,nodes:4});
    assert.notDeepEqual(renderer.snapshotGeometryForBake(),firstBake);
    const stable=out.mesh;l.frequency=0;assert.throws(()=>renderer.rebuild());assert.equal(out.mesh,stable);assert(!stable.destroyed);
    l.frequency=4;noise.enabled=false;renderer.update();
    const disabled=renderer.snapshotGeometryForBake();
    graph.nodes[1].noiseMode=0;renderer.graphJson=JSON.stringify(graph);
    renderer.rebuild();assert.deepEqual(renderer.snapshotGeometryForBake(),disabled);
    renderer.onDestroy();
   }
   // Roll-aware visual LOD uses full sampled source, preserves collision
   // and ordinary bake, and shares explicit export's level evaluation.
   {
    const owner=new Node('roll lod'),out=owner.addComponent(MeshRenderer),g=owner.addComponent(SplineGeometryGraphRenderer);
    g.spline={count:2,segmentCount:1,closed:false,node:new Node('roll source'),getRevision:()=>1};
    g.samplesPerCurve=64;
    const graph={version:1,output:'out',nodes:[{id:'src',type:'spline'},
     {id:'roll',type:'transform',input:'src',frameTwist:360,frameRollSampling:1},
     {id:'road',type:'ribbon',input:'roll',width:1},{id:'out',type:'output',input:'road'}]};
    g.graphJson=JSON.stringify(graph);
    const c=owner.addComponent(MeshCollider);g.generateCollider=true;g.colliderTarget=c;
    const observer=new Node('roll observer');observer.worldPosition=new Vec3(0,0,5);
    g.runtimeLod=true;g.lodTarget=observer;g.lodNearDistance=20;g.lodFarDistance=60;
    g.rebuild();assert.equal(g.getRenderedLodLevel(),0);
    const full=g.snapshotGeometryForBake(),collider=c.mesh,base=out.mesh,builds=frameBuilds;
    observer.worldPosition=new Vec3(0,30,5);g.update();
    assert.equal(g.getRenderedLodLevel(),1);assert.equal(c.mesh,collider);
    const medium=out.mesh;assert(medium.data.indices.length<base.data.indices.length);
    assert.equal(frameBuilds,builds);
    observer.worldPosition=new Vec3(0,100,5);g.update();
    assert.equal(g.getRenderedLodLevel(),2);assert.equal(c.mesh,collider);
    assert(out.mesh.data.indices.length<=medium.data.indices.length);
    assert.equal(frameBuilds,builds);
    const explicit=g.snapshotGeometryAtLod(2);
    assert.deepEqual(out.mesh.data.indices,explicit.outputs[0].geometry.indices);
    const live=out.mesh,profile=g.profileRollLod();
    assert.deepEqual(profile.levels.map(l=>l.level),[1,2]);
    assert.deepEqual(profile.levels.map(l=>l.generators[0].id),['road','road']);
    assert.equal(profile.levels[0].generators[0].outputRings,g.snapshotGeometryAtLod(1).outputs[0].geometry.ringCount);
    assert.equal(profile.levels[1].generators[0].outputRings,explicit.outputs[0].geometry.ringCount);
    const count=(id,geometry)=>({id,vertices:geometry.positions.length/3,indices:geometry.indices.length,triangles:geometry.indices.length/3});
    assert.deepEqual(profile.geometry.map(l=>l.level),[0,1,2]);
    for(const l of profile.geometry){
     const mesh=g.snapshotGeometryAtLod(l.level).outputs[0].geometry;
     assert.deepEqual(l.generators,[count('road',mesh)]);
     assert.deepEqual(l.outputs,[count('out',mesh)]);
    }
    assert.match(require(root+'/src/SplineGeometryGraphProfileReport').formatRollLodProfile(profile),/Output total/);
    assert.equal(out.mesh,live);assert.equal(c.mesh,collider);assert.equal(g.getRenderedLodLevel(),2);
    assert.deepEqual(g.snapshotGeometryForBake(),full);
    observer.worldPosition=new Vec3(0,0,5);g.update();assert.equal(g.getRenderedLodLevel(),0);
    // Hysteresis bands: no replacement while holding; same full collider
    // during each true visual transition, including direct near/far jumps.
    for(const [distance,level] of [[21,0],[23,1],[19,1],[17,0],[35,1],[63,1],[67,2],[57,2],[53,1],[17,0],[100,2],[0,0]]){
     const previousLevel=g.getRenderedLodLevel(),previousMesh=out.mesh;
     observer.worldPosition=new Vec3(0,distance,5);g.update();
     assert.equal(g.getRenderedLodLevel(),level);
     assert.equal(out.mesh===previousMesh,level===previousLevel);
     assert.equal(c.mesh,collider);assert.equal(frameBuilds,builds);
     assert.deepEqual(g.snapshotGeometryForBake(),full);
    }
    // Newly supported path operations use full source for runtime/export.
    const extended=JSON.parse(JSON.stringify(graph));
    extended.nodes.splice(2,0,{id:'crop',type:'clip',input:'roll',clipStart:.1,clipEnd:.9},
      {id:'refine',type:'resample',input:'crop',resampleMode:1,resampleSegments:29},
      {id:'constant',type:'transform',input:'refine',frameRoll:20});
    extended.nodes.find(n=>n.id==='road').input='constant';
    g.graphJson=JSON.stringify(extended);g.rebuild();
    const expandedFull=g.snapshotGeometryForBake(),expandedCollider=c.mesh;
    observer.worldPosition=new Vec3(0,100,5);g.update();assert.equal(g.getRenderedLodLevel(),2);
    assert.equal(c.mesh,expandedCollider);
    const expandedFar=g.snapshotGeometryAtLod(2).outputs[0].geometry;
    assert.deepEqual(out.mesh.data.indices,expandedFar.indices);
    assert.deepEqual(g.snapshotGeometryForBake(),expandedFull);
    assert.match(require(root+'/src/SplineGeometryGraphProfileReport').formatRollLodProfile(g.profileRollLod()),/Output total/);
    observer.worldPosition=new Vec3(0,0,5);g.update();assert.equal(g.getRenderedLodLevel(),0);
    g.graphJson=JSON.stringify(graph);g.rebuild();
    const keyed=JSON.parse(JSON.stringify(graph));
    const road=keyed.nodes.find(n=>n.id==='road');
    road.type='extrude';delete road.thickness;delete road.endWidth;delete road.cornerMode;
    road.profileKeys=[{progress:0,slot:0},{progress:.4,slot:0},{progress:.5,slot:1},{progress:1,slot:1}];road.profileInterpolation=1;
    const points=[{x:-.5,y:-.5},{x:.5,y:-.5},{x:.5,y:.5},{x:-.5,y:.5}];
    g.profileAssetA={json:{format:'cocos-splines/profile',version:1,points}};
    g.profileAssetB={json:{format:'cocos-splines/profile',version:1,points:points.map(p=>({x:p.x*1.2,y:p.y*.8}))}};
    g.graphJson=JSON.stringify(keyed);g.rebuild();
    const keyedFull=g.snapshotGeometryForBake(),keyedCollider=c.mesh;
    observer.worldPosition=new Vec3(0,100,5);g.update();assert.equal(g.getRenderedLodLevel(),2);
    assert.equal(c.mesh,keyedCollider);
    assert.deepEqual(out.mesh.data.indices,g.snapshotGeometryAtLod(2).outputs[0].geometry.indices);
    assert.deepEqual(g.snapshotGeometryForBake(),keyedFull);
    assert.match(require(root+'/src/SplineGeometryGraphProfileReport').formatRollLodProfile(g.profileRollLod()),/Profile protected rings/);
    observer.worldPosition=new Vec3(0,0,5);g.update();assert.equal(g.getRenderedLodLevel(),0);
    // A profile revision switches the policy without changing the graph.
    // Quad islands must retain every ring, even while runtime LOD is far.
    g.profileAssetA={json:{...g.profileAssetA.json,uv:{sideIslandMode:2}}};
    g.profileAssetB={json:{...g.profileAssetB.json,uv:{sideIslandMode:2}}};
    g.rebuild();
    const quadFull=g.snapshotGeometryForBake(),quadCollider=c.mesh;
    observer.worldPosition=new Vec3(0,100,5);g.update();assert.equal(g.getRenderedLodLevel(),2);
    assert.equal(c.mesh,quadCollider);
    const quadFar=g.snapshotGeometryAtLod(2);
    assert.deepEqual(quadFar.outputs[0].geometry,quadFull.outputs[0].geometry);
    assert(g.profileRollLod().levels.every(l=>l.generators[0].profile.policy==='uv-layout'));
    const detachedQuad=quadFar.outputs[0].geometry;detachedQuad.positions[0]=999999;
    assert.deepEqual(g.snapshotGeometryForBake(),quadFull);
    observer.worldPosition=new Vec3(0,0,5);g.update();assert.equal(g.getRenderedLodLevel(),0);
    g.profileAssetA=null;g.profileAssetB=null;g.graphJson=JSON.stringify(graph);g.rebuild();
    const authored=JSON.parse(JSON.stringify(graph));
    authored.nodes.splice(2,0,{id:'reduce',type:'resample',input:'roll',resampleMode:2,resampleSegments:32,
      resamplePositionTolerance:.005});
    authored.nodes.find(n=>n.id==='road').input='reduce';
    g.graphJson=JSON.stringify(authored);g.rebuild();
    const authoredFull=g.snapshotGeometryForBake(),authoredCollider=c.mesh;
    observer.worldPosition=new Vec3(0,100,5);g.update();assert.equal(g.getRenderedLodLevel(),2);
    assert.equal(c.mesh,authoredCollider);
    assert.deepEqual(out.mesh.data.indices,g.snapshotGeometryAtLod(2).outputs[0].geometry.indices);
    assert.deepEqual(g.snapshotGeometryForBake(),authoredFull);
    assert.match(require(root+'/src/SplineGeometryGraphProfileReport').formatRollLodProfile(g.profileRollLod()),/Output total/);
    observer.worldPosition=new Vec3(0,0,5);g.update();assert.equal(g.getRenderedLodLevel(),0);
    g.graphJson=JSON.stringify(graph);g.rebuild();
    const multi={...graph,version:2,nodes:[...graph.nodes,
     {id:'pipe',type:'tube',input:'roll',radius:.5},{id:'outB',type:'output',input:'pipe'},
     {id:'outC',type:'output',input:'road'}]};
    g.graphJson=JSON.stringify(multi);g.renderAllOutputs=true;g.outputOrder='outC,outB,out';
    const all=g.profileRollLod();
    for(const l of all.geometry){
     assert.deepEqual(l.outputs.map(x=>x.id),['outC','outB','out']);
     assert.deepEqual(l.generators.map(x=>x.id).sort(),['pipe','road']);
     const snapshot=g.snapshotGeometryAtLod(l.level).outputs;
     assert.deepEqual(l.outputs,snapshot.map(x=>count(x.outputId,x.geometry)));
     assert.deepEqual({...l.outputs[0],id:'out'},l.outputs[2]);
    }
    assert.match(require(root+'/src/SplineGeometryGraphProfileReport').formatRollLodProfile(all),/Output total/);
    g.renderAllOutputs=false;g.outputId='outB';
    const selected=g.profileRollLod();
    assert(selected.geometry.every(l=>l.outputs.length===1&&l.outputs[0].id==='outB'&&l.generators.length===2));
    g.outputId='';g.outputOrder='';
    multi.nodes.find(n=>n.id==='pipe').input='src';
    g.graphJson=JSON.stringify(multi);g.renderAllOutputs=true;g.rebuild();
    const mixedFull=g.snapshotGeometryForBake(),mixedCollider=c.mesh;
    observer.worldPosition=new Vec3(0,100,5);g.update();assert.equal(g.getRenderedLodLevel(),2);
    assert.equal(c.mesh,mixedCollider);
    const mixedProfile=g.profileRollLod();
    assert(mixedProfile.levels.every(l=>l.generators.length===1&&l.generators[0].id==='road'&&
      l.ordinaryGenerators.length===1&&l.ordinaryGenerators[0].id==='pipe'));
    assert.match(require(root+'/src/SplineGeometryGraphProfileReport').formatRollLodProfile(mixedProfile),/ordinary nested subset/);
    assert.deepEqual(g.snapshotGeometryForBake(),mixedFull);
    observer.worldPosition=new Vec3(0,0,5);g.update();assert.equal(g.getRenderedLodLevel(),0);
    g.renderAllOutputs=false;
    graph.nodes[1].frameRollSampling=0;g.graphJson=JSON.stringify(graph);
    observer.worldPosition=new Vec3(0,100,5);g.rebuild();assert.equal(g.getRenderedLodLevel(),0);
    assert.throws(()=>g.snapshotGeometryAtLod(2),/unsupported by LOD export/);
    assert.throws(()=>g.profileRollLod(),/not eligible/);
    g.onDestroy();assert.equal(c.mesh,null);
   }
   console.log('GEOMETRY GRAPH RENDERER V2 PASS: atomic generated Mesh replacement, frame cache, source immutability, live updates, Inspector and ownership.');
  }finally{
   Module._load=original;globalThis.Editor=previousEditor;
  }
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
run().catch(err=>{console.error(err);process.exitCode=1;});
