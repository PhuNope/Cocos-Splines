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
  set(x,y,z){if(typeof x==='object')return this.set(x.x,x.y,x.z);Object.assign(this,{x,y,z});return this;}
  lengthSqr(){return this.x*this.x+this.y*this.y+this.z*this.z;}
  length(){return Math.sqrt(this.lengthSqr());}
  static add(o,a,b){return o.set(a.x+b.x,a.y+b.y,a.z+b.z);}
  static subtract(o,a,b){return o.set(a.x-b.x,a.y-b.y,a.z-b.z);}
  static multiplyScalar(o,a,k){return o.set(a.x*k,a.y*k,a.z*k);}
  static dot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}
  static cross(o,a,b){return o.set(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
  static normalize(o,a){const l=a.length();return l>0?this.multiplyScalar(o,a,1/l):o.set(0,0,0);}
  static transformMat4(o,a,m){const x=a.x,y=a.y,z=a.z;return o.set(m.m00*x+m.m04*y+m.m08*z+m.m12,m.m01*x+m.m05*y+m.m09*z+m.m13,m.m02*x+m.m06*y+m.m10*z+m.m14);}
  static transformQuat(o,a,q){const x=a.x,y=a.y,z=a.z,tx=2*(q.y*z-q.z*y),ty=2*(q.z*x-q.x*z),tz=2*(q.x*y-q.y*x);return o.set(x+q.w*tx+q.y*tz-q.z*ty,y+q.w*ty+q.z*tx-q.x*tz,z+q.w*tz+q.x*ty-q.y*tx);}
 }
 Vec3.UP=new Vec3(0,1,0);
 class Quat{constructor(x=0,y=0,z=0,w=1){Object.assign(this,{x,y,z,w});}
  static slerp(o,a,b,t){const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,z=a.z+(b.z-a.z)*t,w=a.w+(b.w-a.w)*t,n=Math.hypot(x,y,z,w);Object.assign(o,{x:x/n,y:y/n,z:z/n,w:w/n});return o;}
  static fromAxes(o,r,u,d){Object.assign(o,{right:{...r},up:{...u},dir:{...d}});return o;}}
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
  gfx:{AttributeName:{ATTR_POSITION:'position',ATTR_TEX_COORD:'uv',ATTR_NORMAL:'normal'},Format:{RGB32F:1,RG32F:2}},
  Enum:x=>x,Component,Node,Vec3,Quat,Mat4,Color,Material,Mesh,MeshRenderer,utils:{createMesh:d=>{meshCalls.push(d);return new Mesh(d);}}};
 const env={EDITOR_NOT_IN_PREVIEW:false};
 const original=Module._load;
 Module._load=function(name,parent,isMain){if(name==='cc')return cc;if(name==='cc/env')return env;return original.call(this,name,parent,isMain);};
 try{
  const {SplineContainer}=require(path.join(out,'Core','SplineContainer.js'));
  const {SplineRoad}=require(path.join(out,'Components','SplineRoad.js'));
  // Real container with mutable engine-like transforms. Compare the legacy
  // revision and pure math LUT after every authored mutation.
  {
   const {SplineKnot,TangentMode}=require(path.join(out,'Core','SplineKnot.js'));
   const {SplineDimension}=require(path.join(out,'Core','SplineContainer.js'));
   const M=require(path.join(out,'Core','SplineMath.js'));
   const s=new SplineContainer();s.node=new Node();s.node.children=[];
   function knot(x,y,z){
    const k=new SplineKnot();k.enabled=true;k.node=new Node();k.node.position=new Vec3(x,y,z);
    k.node.rotation=new Quat();k.mode=TangentMode.Broken;k.node.components.push(k);s.node.children.push(k.node);return k;
   }
   const k0=knot(0,0,0),k1=knot(3,2,4),k2=knot(8,0,10);
   const compare=()=>{
    const data=s.collect(),rotations=s.knots.map(k=>k.node.rotation);
    const rev=JSON.stringify([data,rotations,s.closed,s.reversed,s.dimension,s.samplesPerCurve]);
    assert.equal(s.getRevision(),rev);
    const lut=M.buildArcLUT(data,s.closed,s.samplesPerCurve);
    assert.equal(s.length,lut.total);
    for(const p of [0,.125,.5,.95,1]){
     assert.deepEqual(s.evaluateByDistance(p),M.sampleNormalizedDistance(lut,p));
     assert.deepEqual(s.evaluate(p),M.sample(lut.knots,lut.closed,p));
    }
   };
   compare();
   const before=s.getSamplingTelemetry(),oldRevision=s.getRevision();
   vectorAllocations=0;
   for(let i=0;i<2048;i++){assert.equal(s.getRevision(),oldRevision);void s.length;}
   const after=s.getSamplingTelemetry();
   assert.equal(vectorAllocations,0);assert.equal(after.inputChanges,before.inputChanges);
   assert.equal(after.lutBuilds,before.lutBuilds);
   assert.equal(after.inputChecks-before.inputChecks,4097);
   const frameChecks=s.getSamplingTelemetry().inputChecks;
   const actual=s.evaluateRotation(.3);
   assert.equal(s.getSamplingTelemetry().inputChecks-frameChecks,1);
   const dir=s.evaluateTangent(.3),up=s.evaluateUp(.3),right=Vec3.normalize(new Vec3(),Vec3.cross(new Vec3(),up,dir));
   Vec3.normalize(up,Vec3.cross(up,dir,right));
   assert.deepEqual(actual,Quat.fromAxes(new Quat(),right,up,dir));
   // Shared frame field compares the optimized real container with the
   // original individual-evaluation path, including live at(t) queries.
   const {createWorldFrameField}=require(path.join(out,'Core','SplineWorldFrames.js'));
   const fallback={node:s.node,evaluateWorldPosition:s.evaluateWorldPosition.bind(s),
       evaluatePosition:s.evaluatePosition.bind(s),evaluateUp:s.evaluateUp.bind(s),
       evaluateTangent:s.evaluateTangent.bind(s),get closed(){return s.closed;}};
   const checkFrames=(begin,end,steps)=>{
       const checks=s.getSamplingTelemetry().inputChecks;
       const fast=createWorldFrameField(s,begin,end,steps);
       const fastChecks=s.getSamplingTelemetry().inputChecks-checks;
       const beforeSlow=s.getSamplingTelemetry().inputChecks;
       const slow=createWorldFrameField(fallback,begin,end,steps);
       const slowChecks=s.getSamplingTelemetry().inputChecks-beforeSlow;
       assert.deepEqual(fast.frames,slow.frames);
       assert.equal(fastChecks,3*(steps+1));
       assert(slowChecks>=(s.dimension===SplineDimension.Space3D?5:4)*(steps+1));
       for(const p of [begin,begin+(end-begin)*.371,end])assert.deepEqual(fast.at(p),slow.at(p));
       const saved=JSON.stringify(fast.frames);const first=fast.at(begin);
       fast.at(end);assert.equal(JSON.stringify(fast.frames),saved);
       assert.deepEqual(first,slow.at(begin));
   };
   checkFrames(0,1,128);
   Object.assign(s.node.worldMatrix,{m00:-2,m05:.4,m10:3,m04:.2,m12:17,m13:-4,m14:8});
   k1.node.rotation.z=.5;k1.node.rotation.w=Math.sqrt(.75);
   checkFrames(.1,.9,128);
   s.closed=true;checkFrames(0,1,128);
   s.reversed=true;checkFrames(0,1,128);
   s.dimension=SplineDimension.XY2D;checkFrames(0,1,128);
   s.dimension=SplineDimension.XZ2D;checkFrames(0,1,128);
   // Planar up bypasses the old sample, so its baseline has four checks
   // instead of five (covered separately below).
   s.dimension=SplineDimension.Space3D;s.closed=false;s.reversed=false;
   const savedPositions=s.node.children.map(n=>n.position.clone());
   for(const n of s.node.children)n.position.set(0,0,0);
   const collapsedFast=createWorldFrameField(s,0,1,16),collapsedSlow=createWorldFrameField(fallback,0,1,16);
   assert.deepEqual(collapsedFast.frames,collapsedSlow.frames);
   for(let i=0;i<savedPositions.length;i++)s.node.children[i].position.set(savedPositions[i]);
   s.node.worldMatrix=new Mat4();fallback.node=s.node;
   console.log('WORLD FRAME SAMPLING PASS: 387 checks vs 645+ for 129 spatial frame samples; transform/loop/degenerate parity.');
   // Direct edits, modes, handle validity and hierarchy membership.
   k1.node.position.x+=1;compare();
   k0.tangentOut.z+=2;compare();
   k1.node.rotation.z=.3;k1.node.rotation.w=Math.sqrt(1-.09);compare();
   k1.tangentsInKnotSpace=true;compare();
   k0.tangentOutHandle={isValid:true,position:new Vec3(2,1,0)};compare();
   k0.tangentOutHandle.position.y+=1;compare();k0.tangentOutHandle.isValid=false;compare();
   k0.tangentOutHandle=null;compare();
   k0.mode=TangentMode.Continuous;compare();k0.mode=TangentMode.Mirrored;compare();
   k0.mode=TangentMode.AutoSmooth;k0.tension=.7;compare();
   s.closed=true;compare();s.reversed=true;compare();
   s.dimension=SplineDimension.XY2D;compare();s.dimension=SplineDimension.XZ2D;compare();
   s.samplesPerCurve=64;compare();s.node.children.reverse();compare();
   k1.enabled=false;compare();k1.enabled=true;compare();
   s.node.children.splice(s.node.children.indexOf(k2.node),1);compare();
   s.node.children.push(k2.node);compare();s.refresh();compare();
   const result=s.evaluate(.5);result.position.x=999;compare();
   s.node.children=[k0.node];compare();
   const single=s.evaluate(0);single.position.x=999;compare();
   const planner=s.createArcDistributionEvaluator(),point=planner.evaluateAtDistance(0);
   point.position.x=999;assert.notEqual(planner.evaluateAtDistance(0).position.x,999);
   s.node.children=[];compare();
   console.log('CONTAINER CACHE PASS: 4096 stable revision/length reads, zero Vec3 allocations or rebuilds; direct mutation and rotation parity.');
  }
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
  // Noise is opt-in and uses full-source progress even on cropped geometry.
  {
   const {SplineNoise,SplineNoiseLayer}=require(path.join(out,'Components','SplineNoise.js'));
   const {sampleNoiseLayers,captureNoiseField}=require(path.join(out,'Core','SplineNoiseMath.js'));
   const {createWorldFrameField,displaceNoiseWorldFrames}=require(path.join(out,'Core','SplineWorldFrames.js'));
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   road.spline=source;road.samplesPerCurve=32;road.width=1;
   road.thickness=0;road.shoulderWidth=0;road.curbWidth=0;
   road.uvDirection=0;road.uvReverseLength=false;road.uvOffsetU=0;road.uvOffsetV=0;
   road.rebuild();const plain=renderer.mesh.data,prior=renderer.mesh,priorGizmo=road.getMeshGizmoGeometry();
   road.useNoiseLayers=true;assert.throws(()=>road.rebuild(),/Road Node/);
   assert.equal(renderer.mesh,prior);assert.equal(road.getMeshGizmoGeometry(),priorGizmo);
   const noise=new SplineNoise();noise.node=roadNode;noise.enabled=true;roadNode.components.push(noise);
   const layer=new SplineNoiseLayer();layer.amplitude=new Vec3(.25,.12,.05);layer.frequency=2;layer.octaves=2;
   layer.fadeEnds=.2;noise.layers=[layer];noise.seed=19;
   road.rebuild();const noisy=renderer.mesh.data;
   assert.notDeepEqual(noisy.positions,plain.positions);
   const frames=createWorldFrameField(source,0,1,32).frames;
   const before=JSON.stringify(frames),field=captureNoiseField(noise);
   const displaced=displaceNoiseWorldFrames(frames,field,false,false);
   assert.equal(JSON.stringify(frames),before);
   let distance=0;
   for(let i=0;i<=32;i++){
    const n=sampleNoiseLayers(noise.layers,i/32,noise.seed,false);
    const center=[n.x,n.y,10*i/32+n.z];
    for(let k=0;k<3;k++)close((noisy.positions[6*i+k]+noisy.positions[6*i+3+k])/2,center[k]);
    close(Math.hypot(...[0,1,2].map(k=>noisy.positions[6*i+3+k]-noisy.positions[6*i+k])),1);
    if(i){const a=displaced[i-1].position,b=displaced[i].position;distance+=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);}
    close(noisy.uvs[4*i+1],distance/road.uvMetersPerRepeat);
   }
   const rev=road.getJunctionUVRevision(),mesh=renderer.mesh;
   noise.showGizmos=true;noise.gizmoSamples=8;road.update();assert.equal(renderer.mesh,mesh);
   assert.equal(road.getJunctionUVRevision(),rev);
   layer.seed++;road.update();assert(mesh.destroyed);assert.notEqual(road.getJunctionUVRevision(),rev);layer.seed--;
   road.startProgress=.25;road.endProgress=.75;road.rebuild();
   const cropped=renderer.mesh.data;
   for(let i=0;i<=16;i++)for(let k=0;k<3;k++)
    close((cropped.positions[6*i+k]+cropped.positions[6*i+3+k])/2,(noisy.positions[6*(i+8)+k]+noisy.positions[6*(i+8)+3+k])/2);
   const stable=renderer.mesh,gizmo=road.getMeshGizmoGeometry();layer.frequency=0;
   assert.throws(()=>road.rebuild());assert.equal(renderer.mesh,stable);assert.equal(road.getMeshGizmoGeometry(),gizmo);assert(!stable.destroyed);
   layer.frequency=2;road.startProgress=0;road.endProgress=1;noise.enabled=false;road.rebuild();
   assert.deepEqual(renderer.mesh.data,plain);
   noise.enabled=true;layer.amplitude=new Vec3();road.rebuild();assert.deepEqual(renderer.mesh.data,plain);
   layer.amplitude=new Vec3(.2,.1,0);
   const circle={...source,closed:true,evaluatePosition:t=>new Vec3(5*Math.sin(2*Math.PI*t),0,5*Math.cos(2*Math.PI*t)),
    evaluateWorldPosition:t=>new Vec3(5*Math.sin(2*Math.PI*t),0,5*Math.cos(2*Math.PI*t)),
    evaluateTangent:t=>new Vec3(Math.cos(2*Math.PI*t),0,-Math.sin(2*Math.PI*t))};
   const loop=createWorldFrameField(circle,0,1,64).frames,closed=displaceNoiseWorldFrames(loop,captureNoiseField(noise),true,true);
   for(const key of ['position','tangent','right','up'])assert.deepEqual(closed[0][key],closed[64][key]);
   const part=createWorldFrameField(circle,.25,.75,32).frames;
   const partial=displaceNoiseWorldFrames(part,captureNoiseField(noise),true,false);
   assert.notDeepEqual(partial[0].position,partial.at(-1).position);
   road.useNoiseLayers=false;road.spline=steep;
  }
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
  // Extrude Noise Layers: exact legacy bypass, displaced UV distance,
  // cap centers/normals, crop phase, closed seam and failure-safe cache.
  {
   const {SplineNoise}=require(path.join(out,'Components','SplineNoise.js'));
   const {captureNoiseField}=require(path.join(out,'Core','SplineNoiseMath.js'));
   const {displaceNoiseWorldFrames}=require(path.join(out,'Core','SplineWorldFrames.js'));
   const noise=roadNode.getComponent(SplineNoise),layer=noise.layers[0];
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   const nearVec=(a,b)=>a.forEach((x,i)=>close(x,b[i]));
   const vector=(v)=>[v.x,v.y,v.z];
   const vertex=(data,i)=>data.positions.slice(3*i,3*i+3);
   const normal=(data,i)=>data.normals.slice(3*i,3*i+3);
   const ringCenter=(data,i)=>vertex(data,i*9).map((x,k)=>(x+vertex(data,i*9+4)[k])/2);
   extrude.spline=source;extrude.segmentsPerCurve=32;extrude.sides=8;extrude.radius=.4;
   extrude.startProgress=0;extrude.endProgress=1;extrude.capEnds=false;extrude.useNoiseLayers=false;
   extrude.rebuild();const plain=renderer.mesh.data;
   const before=renderer.mesh,beforeGizmo=extrude.getMeshGizmoGeometry();
   roadNode.components=roadNode.components.filter(c=>c!==noise);
   extrude.useNoiseLayers=true;assert.throws(()=>extrude.rebuild(),/Extrude Node/);
   assert.equal(renderer.mesh,before);assert.equal(extrude.getMeshGizmoGeometry(),beforeGizmo);
   roadNode.components.push(noise);
   noise.enabled=true;layer.frequency=2;layer.amplitude=new Vec3(.25,.15,.05);layer.fadeEnds=0;
   const frames=displaceNoiseWorldFrames(createWorldFrameField(source,0,1,32).frames,captureNoiseField(noise),false,false);
   extrude.capEnds=true;extrude.rebuild();const noisy=renderer.mesh.data;
   assert.equal(noisy.positions.length/3,33*9+20);
   let distance=0;
   for(let i=0;i<=32;i++){
    const f=frames[i];nearVec(ringCenter(noisy,i),vector(f.position));
    for(let j=0;j<8;j++)close(Math.hypot(...vertex(noisy,i*9+j).map((x,k)=>x-vector(f.position)[k])),.4);
    if(i){const a=frames[i-1].position,b=f.position;distance+=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);}
    close(noisy.uvs[(i*9)*2+1],distance*extrude.uvTiling);
   }
   for(const [i,f,sign] of [[297,frames[0],-1],[307,frames[32],1]]){
    nearVec(vertex(noisy,i),vector(f.position));
    for(let j=0;j<10;j++)nearVec(normal(noisy,i+j),vector(f.tangent).map(x=>x*sign));
   }
   const flippedIndices=noisy.indices.slice();
   extrude.flipNormals=true;extrude.rebuild();const flipped=renderer.mesh.data;
   assert.deepEqual(flipped.positions,noisy.positions);
   flipped.normals.forEach((n,i)=>close(n,-noisy.normals[i]));
   for(let i=0;i<flipped.indices.length;i+=3){
    assert.equal(flipped.indices[i],flippedIndices[i]);assert.equal(flipped.indices[i+1],flippedIndices[i+2]);assert.equal(flipped.indices[i+2],flippedIndices[i+1]);
   }
   extrude.flipNormals=false;extrude.capEnds=false;extrude.startProgress=.25;extrude.endProgress=.75;extrude.rebuild();
   for(let i=0;i<=16;i++)nearVec(ringCenter(renderer.mesh.data,i),ringCenter(noisy,i+8));
   close(renderer.mesh.data.uvs[1],0);
   const stable=renderer.mesh,gizmo=extrude.getMeshGizmoGeometry();
   noise.showGizmos=!noise.showGizmos;noise.gizmoSamples=64;extrude.update();assert.equal(renderer.mesh,stable);
   layer.frequency=0;assert.throws(()=>extrude.rebuild());assert.equal(renderer.mesh,stable);assert.equal(extrude.getMeshGizmoGeometry(),gizmo);assert(!stable.destroyed);
   layer.frequency=2;layer.seed++;extrude.update();assert(stable.destroyed);layer.seed--;
   extrude.startProgress=0;extrude.endProgress=1;noise.enabled=false;extrude.rebuild();assert.deepEqual(renderer.mesh.data,plain);
   noise.enabled=true;layer.amplitude=new Vec3();extrude.rebuild();assert.deepEqual(renderer.mesh.data,plain);
   // Closed constant-radius tube: exact first/last sampled section and
   // no caps, while longitudinal UV accumulates full displaced loop length.
   layer.amplitude=new Vec3(.2,.1,0);
   const circle={...source,closed:true,evaluatePosition:t=>new Vec3(5*Math.sin(2*Math.PI*t),0,5*Math.cos(2*Math.PI*t)),
    evaluateWorldPosition:t=>new Vec3(5*Math.sin(2*Math.PI*t),0,5*Math.cos(2*Math.PI*t)),
    evaluateTangent:t=>new Vec3(Math.cos(2*Math.PI*t),0,-Math.sin(2*Math.PI*t))};
   extrude.spline=circle;extrude.segmentsPerCurve=64;extrude.capEnds=true;extrude.rebuild();
   const loop=renderer.mesh.data;assert.equal(loop.positions.length/3,65*9);
   for(let j=0;j<9;j++){nearVec(vertex(loop,j),vertex(loop,64*9+j));nearVec(normal(loop,j),normal(loop,64*9+j));}
   assert(loop.uvs[64*9*2+1]>0);
   // Nonuniform output scale: positions remain world-space rings, and
   // cap/side normals use transpose(A) rather than inverse rotation.
   extrude.spline=source;extrude.segmentsPerCurve=32;
   const oldInvert=Mat4.invert,oldMatrix=roadNode.worldMatrix;
   try{
    roadNode.worldMatrix=new Mat4();Object.assign(roadNode.worldMatrix,{m00:2,m05:.5,m10:3,m12:4,m13:-2,m14:7});
    Mat4.invert=(o,a)=>Object.assign(o,{m00:1/a.m00,m05:1/a.m05,m10:1/a.m10,m12:-a.m12/a.m00,m13:-a.m13/a.m05,m14:-a.m14/a.m10});
    extrude.rebuild();const scaled=renderer.mesh.data,m=roadNode.worldMatrix;
    const world=(v)=>[v[0]*m.m00+m.m12,v[1]*m.m05+m.m13,v[2]*m.m10+m.m14];
    const worldNormal=(v)=>{const n=[v[0]/m.m00,v[1]/m.m05,v[2]/m.m10],l=Math.hypot(...n);return n.map(x=>x/l);};
    const f=displaceNoiseWorldFrames(createWorldFrameField(source,0,1,32).frames,captureNoiseField(noise),false,false);
    nearVec(world(vertex(scaled,297)),vector(f[0].position));
    nearVec(worldNormal(normal(scaled,297)),vector(f[0].tangent).map(x=>-x));
    nearVec(worldNormal(normal(scaled,0)),vector(f[0].right));
    nearVec(world(ringCenter(scaled,16)),vector(f[16].position));
   }finally{Mat4.invert=oldInvert;roadNode.worldMatrix=oldMatrix;}
   extrude.useNoiseLayers=false;extrude.capEnds=false;
  }
  extrude.onDestroy();
  // Mesh Deform: sampled displaced arc drives physical repeat fitting and
  // Distance UV; original atlas, winding, clipping and zero-noise parity.
  {
   const {SplineMeshDeform}=require(path.join(out,'Components','SplineMeshDeform.js'));
   const {SplineNoise}=require(path.join(out,'Components','SplineNoise.js'));
   const {captureNoiseField}=require(path.join(out,'Core','SplineNoiseMath.js'));
   const {createSampledWorldArc,displaceNoiseWorldFrames}=require(path.join(out,'Core','SplineWorldFrames.js'));
   const {deformMesh}=require(path.join(out,'Core','SplineMeshDeformMath.js'));
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   const sourceData={positions:[-.1,0,0,.1,0,0,-.1,0,2,.1,0,2],indices:[0,2,1,1,2,3],uvs:[.12,.32,.75,.32,.12,.56,.75,.56]};
   // Mock native Float32 attributes and FormatInfo objects.
   const src={...sourceData,positions:Array.from(new Float32Array(sourceData.positions)),uvs:Array.from(new Float32Array(sourceData.uvs))};
   const asset={uuid:'noise-source',allowDataAccess:true,struct:{primitives:[{}]},
    readAttribute(_i,k){return k==='position'?new Float32Array(src.positions):k==='uv'?new Float32Array(src.uvs):null;},
    readAttributeFormat(_i,k){return {name:k==='position'?'RGB32F':k==='uv'?'RG32F':'RGB32F'};},
    readIndices(){return new Uint16Array(src.indices);}};
   const inputSnapshot=JSON.stringify(src);
   const deform=new SplineMeshDeform();deform.node=roadNode;deform.spline=source;deform.sourceMesh=asset;
   deform.startProgress=.25;deform.endProgress=.75;deform.uvMode=0;
   deform.mode=1;deform.repeatLayout=1;deform.tileLength=2;
   deform.rebuild();assert(renderer.mesh,'legacy deformation builds');
   const legacy=renderer.mesh.data,noise=roadNode.getComponent(SplineNoise),layer=noise.layers[0];
   // Pure transverse noise guarantees a nondecreasing chord sum on this straight path.
   noise.enabled=true;layer.amplitude=new Vec3(.6,.2,0);layer.frequency=3;layer.fadeEnds=0;
   deform.useNoiseLayers=true;deform.rebuild();
   const field=displaceNoiseWorldFrames(createWorldFrameField(source,.25,.75,96).frames,captureNoiseField(noise),false,false);
   const arc=createSampledWorldArc(field),saved=JSON.stringify(field);
   assert(arc.length>5);
   for(let i=0;i<field.length;i++){
    let distance=0;for(let j=1;j<=i;j++){const a=field[j-1].position,b=field[j].position;distance+=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);}
    const hit=arc.atFraction(distance/arc.length);
    for(const k of ['x','y','z'])close(hit.position[k],field[i].position[k]);
   }
   assert.equal(JSON.stringify(field),saved);
   const expectedFrame=u=>{
    const f=arc.atFraction(u);
    return {position:f.position,right:f.right,up:f.up,forward:f.tangent};
   };
   const options={axis:2,repeats:8,repeatLayout:1,tileLength:2,start:0,end:1,
    crossScale:1,depthScale:1,uvMode:0,uvTilesPerUnit:1,length:arc.length,flipFaces:false};
   const compare=()=>{
    const actual=renderer.mesh.data,expected=deformMesh(src,expectedFrame,{...options,
     repeats:deform.mode===1?deform.repeatCount:1,repeatLayout:deform.mode===1?deform.repeatLayout:0,
     uvMode:deform.uvMode,flipFaces:deform.flipFaces});
    assert.deepEqual(actual.indices,expected.indices);
    for(const key of ['positions','normals','uvs','tangents']){
     assert.equal(actual[key].length,expected[key].length);
     actual[key].forEach((v,i)=>close(v,expected[key][i]));
    }
   };
   compare();assert.notDeepEqual(renderer.mesh.data.positions,legacy.positions);
   assert(renderer.mesh.data.uvs.every(v=>v>=.12-1e-7&&v<=.75+1e-7));
   for(const [mode,layout] of [[0,0],[1,0],[1,1]])for(const uv of [0,1,2]){
    deform.mode=mode;deform.repeatLayout=layout;deform.uvMode=uv;deform.rebuild();compare();
    if(uv===2)close(Math.max(...renderer.mesh.data.uvs.filter((_,i)=>i%2===1)),arc.length);
   }
   deform.flipFaces=true;deform.rebuild();compare();deform.flipFaces=false;
   deform.uvMode=0;deform.mode=1;deform.repeatLayout=1;deform.rebuild();
   const good=renderer.mesh,gizmo=deform.getMeshGizmoGeometry(),calls=meshCalls.length;
   noise.showGizmos=!noise.showGizmos;noise.gizmoSamples=8;deform.update();assert.equal(meshCalls.length,calls);
   layer.frequency=0;deform.update();deform.update();assert.equal(renderer.mesh,good);assert.equal(deform.getMeshGizmoGeometry(),gizmo);assert(!good.destroyed);
   layer.frequency=3;layer.seed++;deform.update();assert(good.destroyed);
   const good2=renderer.mesh;
   roadNode.components=roadNode.components.filter(c=>c!==noise);deform.update();assert.equal(renderer.mesh,good2);
   roadNode.components.push(noise);
   noise.enabled=false;deform.update();assert.deepEqual(renderer.mesh.data,legacy);
   noise.enabled=true;layer.amplitude=new Vec3();deform.rebuild();assert.deepEqual(renderer.mesh.data,legacy);
   assert.equal(JSON.stringify(src),inputSnapshot);
   assert.throws(()=>createSampledWorldArc([field[0],{...field[1],position:field[0].position}]),/Invalid sampled World arc/);
   deform.onDestroy();assert.equal(renderer.mesh,null);
  }
  // Object Bender uses the same selected-range displaced arc for every
  // child; captured root-local geometry, source assets, material and
  // child transforms remain untouched. Rebuild is all-or-nothing.
  {
   const {SplineObjectBender}=require(path.join(out,'Components','SplineObjectBender.js'));
   const {SplineNoise,SplineNoiseLayer}=require(path.join(out,'Components','SplineNoise.js'));
   const {captureNoiseField}=require(path.join(out,'Core','SplineNoiseMath.js'));
   const {createNoiseSampledWorldArc}=require(path.join(out,'Core','SplineWorldFrames.js'));
   const {bendHierarchyPositions,layoutSequentialMeshParts}=require(path.join(out,'Core','SplineHierarchyBendMath.js'));
   const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
   const rootNode=new Node();rootNode.isValid=true;rootNode.children=[];
   const positions=[-.25,0,0,.25,0,0,-.25,0,2,.25,0,2],uvs=[0,0,1,0,0,1,1,1],indices=[0,2,1,1,2,3];
   const input={allowDataAccess:true,struct:{primitives:[{}]},readAttribute(_i,k){return k==='position'?new Float32Array(positions):k==='uv'?new Float32Array(uvs):null;},
    readAttributeFormat(_i,k){return {name:k==='uv'?'RG32F':'RGB32F'};},readIndices(){return new Uint16Array(indices);}};
   const children=[0,3].map(z=>{const node=new Node();node.isValid=true;node.children=[];node.parent=rootNode;node.worldMatrix.m14=z;
    const renderer=new MeshRenderer();renderer.node=node;renderer.mesh=input;renderer.shared=new Material();
    node.components.push(renderer);rootNode.children.push(node);return renderer;});
   const material=children.map(x=>x.shared),matrices=children.map(x=>JSON.stringify(x.node.worldMatrix));
   const bender=new SplineObjectBender();bender.node=rootNode;rootNode.components.push(bender);
   const noise=new SplineNoise();noise.node=rootNode;noise.enabled=true;rootNode.components.push(noise);
   const l=new SplineNoiseLayer();l.amplitude=new Vec3(.6,.2,.1);l.frequency=3;l.fadeEnds=0;noise.layers=[l];
   bender.spline=source;bender.startProgress=.25;bender.endProgress=.75;bender.rebuildOnChange=true;
   const inv=Mat4.invert;
   Mat4.invert=(o,a)=>Object.assign(o,{m12:-a.m12,m13:-a.m13,m14:-a.m14});
   try{
    bender.rebuild();const legacy=children.map(x=>x.mesh.data);
    bender.useNoiseLayers=true;bender.rebuild();
    const arc=createNoiseSampledWorldArc(source,.25,.75,captureNoiseField(noise));assert(arc);
    const originalParts=children.map((x,i)=>positions.map((v,k)=>k%3===2?v+3*i:v));
    const compare=(parts)=>{
     const axis=bender.axis,axisValues=parts.flatMap(part=>part.filter((_,i)=>i%3===axis)),min=Math.min(...axisValues),max=Math.max(...axisValues);
     children.forEach((child,i)=>{
      const frame=u=>{const f=arc.atFraction(u);return {position:{...f.position,z:f.position.z-3*i},right:f.right,up:f.up};};
      const expected=bendHierarchyPositions(parts[i],frame,{axis,min,max,start:0,end:1,widthScale:1,heightScale:1});
      child.mesh.data.positions.forEach((v,k)=>close(v,expected[k]));
      assert.deepEqual(child.mesh.data.uvs,uvs);assert(child.mesh.data.normals.every(Number.isFinite));assert(child.mesh.data.tangents.every(Number.isFinite));
      assert.equal(child.shared,material[i]);assert.equal(JSON.stringify(child.node.worldMatrix),matrices[i]);
     });
    };
    compare(originalParts);assert.notDeepEqual(children[0].mesh.data.positions,legacy[0].positions);
    bender.layout=1;bender.partGap=1;bender.rebuild();compare(layoutSequentialMeshParts(originalParts,2,1));
    bender.layout=0;bender.rebuild();compare(originalParts);
    const before=children.map(x=>x.mesh),gizmos=bender.getMeshGizmoSamples();
    noise.showGizmos=true;noise.gizmoSamples=8;bender.update();assert.deepEqual(children.map(x=>x.mesh),before);
    l.frequency=0;assert.throws(()=>bender.rebuild());bender.update();bender.update();
    assert.deepEqual(children.map(x=>x.mesh),before);assert.equal(bender.getMeshGizmoSamples(),gizmos);
    l.frequency=3;l.seed++;
    const create=cc.utils.createMesh,staged=[];
    try{
     cc.utils.createMesh=data=>{if(staged.length)throw Error('second mesh allocation failure');const mesh=create(data);staged.push(mesh);return mesh;};
     assert.throws(()=>bender.rebuild(),/second mesh allocation failure/);
     assert(staged[0].destroyed);assert.deepEqual(children.map(x=>x.mesh),before);assert.equal(bender.getMeshGizmoSamples(),gizmos);
    }finally{cc.utils.createMesh=create;}
    const second=children[1];let bound=second.mesh,fail=true;
    Object.defineProperty(second,'mesh',{configurable:true,get(){return bound;},set(v){if(fail){fail=false;throw Error('second mesh bind failure');}bound=v;}});
    try{assert.throws(()=>bender.rebuild(),/second mesh bind failure/);assert.deepEqual(children.map(x=>x.mesh),before);assert(before.every(x=>!x.destroyed));assert.equal(bender.getMeshGizmoSamples(),gizmos);}
    finally{delete second.mesh;second.mesh=bound;}
    bender.update();assert(before.every(x=>x.destroyed));
    noise.enabled=false;bender.update();assert.deepEqual(children.map(x=>x.mesh.data),legacy);
    noise.enabled=true;l.amplitude=new Vec3();bender.rebuild();assert.deepEqual(children.map(x=>x.mesh.data),legacy);
    l.amplitude=new Vec3(.3,.2,0);bender.rebuild();const final=children.map(x=>x.mesh);
    bender.restore();assert(children.every(x=>x.mesh===input));assert(final.every(x=>x.destroyed));assert.equal(bender.getMeshGizmoSamples().length,0);
    bender.update();assert(children.every(x=>x.mesh===input),'Explicit Restore holds preview');
    rootNode.components=rootNode.components.filter(x=>x!==noise);
    assert.throws(()=>bender.rebuild(),/Bender Node/);assert(children.every(x=>x.mesh===input));
    rootNode.components.push(noise);bender.rebuild();bender.onDisable();assert(children.every(x=>x.mesh===input));
    assert.deepEqual(positions,[-.25,0,0,.25,0,0,-.25,0,2,.25,0,2]);
   }finally{Mat4.invert=inv;bender.restore();}
  }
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
