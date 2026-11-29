'use strict';
/** Component integration with Cocos API mocks. This is NOT a real engine render test. */
const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'spline-road-component-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),'--noEmit','false','--outDir',out]);
 let vectorAllocations=0;
 class Vec3{
  constructor(x=0,y=0,z=0){vectorAllocations++;Object.assign(this,{x,y,z});}
  clone(){return new Vec3(this.x,this.y,this.z);}
  set(x,y,z){Object.assign(this,{x,y,z});return this;}
  lengthSqr(){return this.x*this.x+this.y*this.y+this.z*this.z;}
  length(){return Math.sqrt(this.lengthSqr());}
  static add(o,a,b){return o.set(a.x+b.x,a.y+b.y,a.z+b.z);}
  static subtract(o,a,b){return o.set(a.x-b.x,a.y-b.y,a.z-b.z);}
  static multiplyScalar(o,a,k){return o.set(a.x*k,a.y*k,a.z*k);}
  static dot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}
  static cross(o,a,b){return o.set(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
  static normalize(o,a){const l=a.length();return l>0?this.multiplyScalar(o,a,1/l):o.set(0,0,0);}
  static transformMat4(o,a,m){return o.set(a.x,a.y,a.z);}
 }
 Vec3.UP=new Vec3(0,1,0);
 class Mat4{constructor(){Object.assign(this,{m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,m08:0,m09:0,m10:1,m12:0,m13:0,m14:0});}static invert(o,a){return o;}}
 class Color{constructor(r,g,b,a){Object.assign(this,{r,g,b,a});}}
 class Material{constructor(){this.props={};this.uuid='m';this.destroyed=false;} initialize(o){this.effect=o.effectName;} setProperty(n,v){this.props[n]=v;}destroy(){this.destroyed=true;}}
 class Mesh{constructor(data){this.data=data;this.destroyed=false;}destroy(){this.destroyed=true;}}
 class Node{constructor(){this.parent=null;this.components=[];this.worldMatrix=new Mat4();}getComponent(type){return this.components.find(c=>c instanceof type)||null;}}
 class Component{getComponent(type){return this.node.getComponent(type);}}
 class MeshRenderer extends Component{constructor(){super();this.mesh=null;this.shared=null;}getSharedMaterial(){return this.shared;}setSharedMaterial(m){this.shared=m;}}
 const meshCalls=[];
 const noOp=()=>{};const deco=(...args)=>args.length>1?undefined:noOp;
 const cc={_decorator:{ccclass:()=>cls=>cls,property:deco,menu:()=>cls=>cls,executeInEditMode:()=>cls=>cls,requireComponent:()=>cls=>cls},
  Enum:x=>x,Component,Node,Vec3,Mat4,Color,Material,Mesh,MeshRenderer,utils:{createMesh:d=>{meshCalls.push(d);return new Mesh(d);}}};
 const env={EDITOR_NOT_IN_PREVIEW:false};
 const original=Module._load;
 Module._load=function(name,parent,isMain){if(name==='cc')return cc;if(name==='cc/env')return env;return original.call(this,name,parent,isMain);};
 try{
  const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
  const {SplineRoad}=require(path.join(out,'Components','SplineRoad.js'));
  const source={getRevision:()=>'original',count:2,segmentCount:1,length:10,node:{worldMatrix:new Mat4()},
   distanceAtT:t=>10*t*t,evaluatePosition:t=>new Vec3(0,0,t*10),evaluateWorldPosition:t=>new Vec3(0,0,t*10),
   evaluateTangent:t=>new Vec3(0,0,1),evaluateUp:t=>new Vec3(0,1,0)};
  const parent=new Node();parent.getComponent=type=>type===SplineContainer?source:null;
  const roadNode=new Node();roadNode.parent=parent;
  const renderer=new MeshRenderer();renderer.node=roadNode;roadNode.components.push(renderer);
  const road=new SplineRoad();road.node=roadNode;roadNode.components.push(road);
  road.onEnable();assert(renderer.mesh,'mesh created in edit/runtime lifecycle');
  assert.equal(meshCalls.length,1);assert(meshCalls[0].indices.length>0);
  assert(renderer.shared instanceof Material,'fallback material created');
  assert.equal(renderer.shared.props.mainColor.r,48,'default asphalt color');
  const previous=renderer.mesh;road.width=9;road.update();
  assert(previous.destroyed,'previous mesh is reclaimed when width changed');
  assert.notEqual(renderer.mesh,previous);assert.equal(meshCalls.length,2);
  // Read-only nominal asphalt width, taper, modifiers and road range.
  const callsBeforeWidthProbe=meshCalls.length;
  assert.equal(road.sampleAsphaltHalfWidthAt(0),4.5);
  road.endWidth=3;
  assert.equal(road.sampleAsphaltHalfWidthAt(1),1.5);
  assert.equal(road.sampleAsphaltHalfWidthAt(.5),3);
  road.modifiers={sample:()=>({width:1.5}),getRevision:()=>1};
  assert(Math.abs(road.sampleAsphaltHalfWidthAt(.5)-4.5)<1e-9);
  road.startProgress=.2;road.endProgress=.8;
  assert.equal(road.sampleAsphaltHalfWidthAt(.1),null);
  assert(Math.abs(road.sampleAsphaltHalfWidthAt(.5)-4.5)<1e-9);
  assert.equal(road.sampleAsphaltHalfWidthAt(NaN),null);
  assert.equal(meshCalls.length,callsBeforeWidthProbe,'Width lookup cannot rebuild Mesh');
  road.startProgress=0;road.endProgress=1;road.endWidth=-1;road.modifiers=null;

  road.roadMaterial=new Material();road.update();assert.equal(renderer.shared,road.roadMaterial,'custom material assigned');
  const {SplinePositionMode}=require(path.join(out,'Core','SplinePosition.js'));
  // Inspector UV controls rebuild the mesh with a new orientation without changing geometry.
  const geometryBeforeUV=meshCalls.at(-1);
  road.uvDirection=1;road.update();
  const geometryAfterUV=meshCalls.at(-1);
  assert.notEqual(geometryAfterUV,geometryBeforeUV,'changing orientation rebuilds mesh');
  assert.deepEqual(geometryAfterUV.positions,geometryBeforeUV.positions,'UV orientation does not change world geometry');
  assert.equal(geometryAfterUV.uvs[16*4],2,'10 meters at 5 meters per repeat maps longitudinal coordinate to U=2');
  assert.equal(geometryBeforeUV.uvs[16*4+1],2,'legacy longitudinal coordinate uses V');
  road.uvWidthTiles=2;road.uvReverseAcross=true;road.uvOffsetV=.3;road.update();
  assert.notEqual(meshCalls.at(-1),geometryAfterUV,'texture tiling / flips trigger rebuild');
  // Junction must read actual top asphalt vertices + UVs from the generated
  // Road mesh, not recompute UV with a new XZ projection.
  const join=road.sampleJunctionUV(true,3,.55),endJoin=road.sampleJunctionUV(false,3,.55);
  assert(join&&endJoin,'Both Road endpoints expose asphalt UV rings');
  const topBandIndex=3, ringSize=17;
  const verifyVertex=(edge)=>{
   const data=renderer.mesh.data;
   let hit=false;
   for(let k=0;k<ringSize;k++)for(let side=0;side<2;side++){
    const idx=topBandIndex*ringSize*2+k*2+side;
    const p=data.positions.slice(idx*3,idx*3+3),uv=data.uvs.slice(idx*2,idx*2+2);
    if(Math.hypot(edge.position.x-p[0],edge.position.y-p[1],edge.position.z-p[2])<1e-6){
     assert.deepEqual(edge.uv,uv,'Road-Matched patch UV must equal generated Road UV');hit=true;
    }
   }
   assert(hit,'Matching Road edge vertex exists in generated asphalt surface');
  };
  for(const joinSample of [join,endJoin])for(const ring of [joinSample.outer,joinSample.inner]){
   verifyVertex(ring.left);verifyVertex(ring.right);
  }
  const rev=road.getJunctionUVRevision();road.uvOffsetU=.7;
  assert.notEqual(road.getJunctionUVRevision(),rev,'Junction detects Road UV property change');
  const shifted=road.sampleJunctionUV(true,3,.55);
  assert(shifted&&Math.abs(shifted.outer.left.uv[0]-join.outer.left.uv[0]-.7)<1e-6,
   'UV offsets reach Road-Matched junction without manual road rebuild');
  road.rangeMode=SplinePositionMode.Distance;road.startDistance=2;road.endDistance=6;
  road.rebuild();assert.equal(road.sampleJunctionUV(true,3,.55),null,'Road crop excluding endpoint cannot be matched');
  const distanceGeometry=meshCalls.at(-1);
  const distanceZ=distanceGeometry.positions.filter((_,i)=>i%3===2);
  assert(Math.min(...distanceZ)>1.99&&Math.max(...distanceZ)<6.01,'Road crop by distance controls generated geometry');
  road.rangeMode=SplinePositionMode.SplineT;road.startProgress=.5;road.endProgress=1;
  road.rebuild();const tZ=meshCalls.at(-1).positions.filter((_,i)=>i%3===2);
  assert(Math.min(...tZ)>2.49&&Math.max(...tZ)<10.01,'Road crop by cubic t converted through arc distance');
  // Regression: a steep road passes through an almost vertical tangent.
  // Previously per-ring `up x tangent` changed sign and flipped the surface.
  const steep={...source,getRevision:()=>'steep-grade',length:10,
   evaluatePosition:t=>new Vec3(2*Math.sin(Math.PI*t),2*(1-Math.cos(Math.PI*t)),0),
   evaluateWorldPosition:t=>new Vec3(2*Math.sin(Math.PI*t),2*(1-Math.cos(Math.PI*t)),0),
   evaluateTangent:t=>new Vec3(Math.cos(Math.PI*t),Math.sin(Math.PI*t),0),
   evaluateUp:t=>new Vec3(0,1,0)};
  road.spline=steep;road.rangeMode=SplinePositionMode.NormalizedDistance;
  road.startProgress=0;road.endProgress=1;road.width=.8;road.thickness=0;
  road.shoulderWidth=0;road.curbWidth=0;road.samplesPerCurve=100;
  road.rebuild();
  const steepMesh=renderer.mesh.data,steepCount=101;
  const sectionDirection=i=>new Vec3(
   steepMesh.positions[(i*2+1)*3]-steepMesh.positions[i*2*3],
   steepMesh.positions[(i*2+1)*3+1]-steepMesh.positions[i*2*3+1],
   steepMesh.positions[(i*2+1)*3+2]-steepMesh.positions[i*2*3+2]);
  for(let i=1;i<steepCount;i++){
   const a=sectionDirection(i-1),b=sectionDirection(i);
   assert(Vec3.dot(a,b)>0,'Road cross sections remain consistently oriented over vertical grade');
  }
  // Runtime Play: no diagnostic warning even if the road crosses a tight bend.
  // Scene Editor: diagnostic warning is visible for the exact same geometry.
  const originalWarn=console.warn, warnings=[];
  console.warn=(...args)=>warnings.push(args.map(String).join(' '));
  try{
   road.width=6;env.EDITOR_NOT_IN_PREVIEW=false;road.rebuild();
   assert.equal(warnings.length,0,'runtime Play does not print spline road warnings');
   env.EDITOR_NOT_IN_PREVIEW=true;road.rebuild();
   assert(warnings.some(w=>w.includes('[SplineRoad] Very tight bend')),'Scene Editor displays tight-road warning');
  }finally{console.warn=originalWarn;env.EDITOR_NOT_IN_PREVIEW=false;}
  road.onDestroy();assert.equal(renderer.mesh,null,'renderer cleared after destruction');
  // Extrude shares the same continuous frame field (no ring twist on the slope).
  const {SplineExtrude}=require(path.join(out,'Components','SplineExtrude.js'));
  const extrude=new SplineExtrude();extrude.node=roadNode;extrude.spline=steep;
  extrude.capEnds=false;extrude.segmentsPerCurve=100;extrude.sides=8;extrude.radius=.2;
  extrude.rebuild();
  const tube=renderer.mesh.data, stride=extrude.sides+1;
  for(let i=1;i<=100;i++){
   const ringCenter=steep.evaluateWorldPosition(i/100),priorCenter=steep.evaluateWorldPosition((i-1)/100);
   const p=i*stride*3,q=(i-1)*stride*3;
   const a=new Vec3(tube.positions[p]-ringCenter.x,tube.positions[p+1]-ringCenter.y,tube.positions[p+2]-ringCenter.z);
   const b=new Vec3(tube.positions[q]-priorCenter.x,tube.positions[q+1]-priorCenter.y,tube.positions[q+2]-priorCenter.z);
   assert(Vec3.dot(a,b)>0,'Extrude tube rings do not reverse near vertical tangent');
  }
  // Compare scratch-based tube to the previous per-vertex formula.
  const {createWorldFrameField}=require(path.join(out,'Core','SplineWorldFrames.js'));
  const field=createWorldFrameField(steep,0,1,100),expected={positions:[],normals:[],uvs:[],indices:[]};
  for(let i=0;i<=100;i++){
   const f=field.frames[i],world=new Vec3(f.position.x,f.position.y,f.position.z);
   const right=new Vec3(f.right.x,f.right.y,f.right.z),up=new Vec3(f.up.x,f.up.y,f.up.z);
   for(let j=0;j<=8;j++){
    const angle=j/8*Math.PI*2;
    const normal=Vec3.add(new Vec3(),Vec3.multiplyScalar(new Vec3(),right,Math.cos(angle)),Vec3.multiplyScalar(new Vec3(),up,Math.sin(angle)));
    const vertex=Vec3.add(new Vec3(),world,Vec3.multiplyScalar(new Vec3(),normal,.2));
    const localNormal=Vec3.normalize(new Vec3(),Vec3.subtract(new Vec3(),vertex,world));
    expected.positions.push(vertex.x,vertex.y,vertex.z);expected.normals.push(localNormal.x,localNormal.y,localNormal.z);
    expected.uvs.push(j/8,(i/100)*steep.length*Math.max(.001,extrude.uvTiling));
   }
  }
  for(let i=0;i<100;i++)for(let j=0;j<8;j++){const a=i*9+j,b=a+9;expected.indices.push(a,a+1,b,a+1,b+1,b);}
  assert.deepEqual(tube,expected);
  let lengthReads=0;
  const counted={...steep};Object.defineProperty(counted,'length',{get(){lengthReads++;return 10;}});
  extrude.spline=counted;extrude.sides=64;vectorAllocations=0;extrude.rebuild();
  const allocated=vectorAllocations;
  assert(lengthReads<=6,'Length is not queried per vertex');
  assert(allocated<3000,'Ring generation must not allocate vectors per vertex');
  assert.equal(renderer.mesh.data.positions.length,101*65*3);
  // Source has more segments than the frame field supports; generator must
  // use the same cap, rather than indexing past the sampled frame array.
  extrude.spline={...steep,segmentCount:100};extrude.sides=3;extrude.segmentsPerCurve=128;
  extrude.rebuild();assert.equal(renderer.mesh.data.positions.length,2049*4*3);
  extrude.onDestroy();
  // Runtime Road samples width only once per ring, with a single batch.
  road.spline=source;road.samplesPerCurve=16;road.width=2;
  let samples=0,batches=0;
  road.modifiers={getRevision:()=>1,sample:p=>({width:1+p}),
   withSamplingBatch(consume){batches++;return consume((p,out)=>{samples++;out.width=1+p;return out;});}};
  road.rebuild();assert.equal(samples,17);assert.equal(batches,1);
  const batchGeometry=renderer.mesh.data;
  road.modifiers={getRevision:()=>1,sample:p=>({width:1+p})};
  road.rebuild();assert.deepEqual(renderer.mesh.data,batchGeometry);
  road.modifiers=null;road.spline={...source,segmentCount:100};road.samplesPerCurve=128;
  road.rebuild();assert(renderer.mesh.data.positions.length>0);
  road.onDestroy();
  console.log('GEOMETRY ALLOCATION PASS: 6565 tube vertices, '+allocated+' Vec3 allocations, '+lengthReads+' length reads; exact mesh parity and frame cap.');

  console.log('ROAD COMPONENT MOCK PASS: create mesh in lifecycle, rebuild on width, cleanup old GPU mesh and material binding.');
 }finally{Module._load=original;}
}finally{fs.rmSync(out,{recursive:true,force:true});}
