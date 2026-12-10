'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'examples/installable/ExampleGallery.ts'),'utf8');
class Vec3 {constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;}}
class Color {constructor(r=0,g=0,b=0){this.r=r;this.g=g;this.b=b;}}
class Node {
 constructor(name=''){this.name=name;this.children=[];this.components=[];}
 setParent(parent){this.parent=parent;parent.children.push(this);}
 setPosition(v){this.position=v;}
 setRotationFromEuler(){}
 setScale(v){assert(v instanceof Vec3);this.scale=[v.x,v.y,v.z];}
 addComponent(C){
  const value=new C();value.node=this;this.components.push(value);return value;
 }
 getComponent(C){return this.components.find(c=>c instanceof C)||null;}
}
class Component {}
class MeshRenderer extends Component {constructor(){super();this.mesh=null;}}
class JsonAsset {constructor(){this.json=null;}}
class Material {
 initialize(opt){this.effect=opt.effectName;}
 setProperty(name,value){this[name]=value;}
}
class SplineContainer extends Component {refresh(){this.refreshed=true;}}
class SplineKnot extends Component {}
class SplineGeometryGraphRenderer extends Component {
 // Deliberate CPU stubs: test wiring and report routing, not geometry.
 getRenderedLodLevel(){const d=this.lodTarget.position.y-this.spline.node.children[0].position.y;return d>=44?2:d>=11?1:0;}
 profileRollLod(){
  const data=JSON.parse(this.graphJson),node=data.nodes.find(n=>n.profileKeys),uv=this.profileAssetA?.json?.uv;
  const policy=uv?.sideIslandMode===2?'uv-layout':node?.profileInterpolation===0?'step':
   this.profileAssetA?.json?.points?.length===5?'nonconvex':'vertex-error';
  const mixed=data.nodes.some(n=>n.type==='mergeMesh'),authored=data.nodes.some(n=>n.resampleMode===2);
  return {geometry:[0,1,2].map(level=>({level,outputs:[{vertices:100-level*20,indices:300-level*60,triangles:100-level*20}]})),
   levels:[1,2].map(level=>({level,generators:[{id:'mock',stages:[{limits:{position:authored ? .005 : .01,directionDegrees:authored?1:2}}],...(node?{profile:{policy}}:{})}],
   ordinaryGenerators:mixed?[{id:'tube'}]:[]}))};
 }
 profileGraph(){
  const node=JSON.parse(this.graphJson).nodes.find(n=>n.type==='transform');
  return {rollSampling:[{id:'transform',sampledSegments:node.frameRollSampling?16:2,overBudgetSegments:node.frameRollSampling?0:2}]};
 }
 snapshotGeometryForBake(){
  return {outputs:[{geometry:{positions:[0,0,0,0,0,0,0,0,0,0,0,0],
   normals:[0,1,0,0,1,0,0,1,0,0,1,0],ringCount:2,bands:1}}]};
 }
 rebuild(){
  const data=this.profileAssetA?.json;
  if(!data||this.node.name.startsWith('Roll LOD')){
   const graph=JSON.parse(this.graphJson);
   assert(graph.nodes.some(n=>n.type==='transform'));
   assert(this.node.name.startsWith('RR')?[2,8].includes(this.samplesPerCurve):this.node.name.startsWith('Roll LOD')?this.samplesPerCurve===64:this.samplesPerCurve===32);assert.equal(this.spline?.refreshed,true);
   assert.equal(this.useGraphAsset,false);assert.equal(this.rebuildOnChange,false);
   assert(this.material);
   this.node.getComponent(MeshRenderer).mesh={positions:[1,2,3]};
   observed.push(this);return;
  }
  assert(data&&data.format==='cocos-splines/profile');
  assert(data.uv.sideIslandMode===2);
  const graph=JSON.parse(this.graphJson);
  const extrude=graph.nodes.find(n=>n.type==='extrude');
  assert.equal(extrude.profileSlot,0);
  assert.equal(this.spline?.refreshed,true);
  assert.equal(this.useGraphAsset,false);
  assert.equal(this.rebuildOnChange,false);
  assert(this.material);
  this.node.getComponent(MeshRenderer).mesh={positions:[1,2,3],uv:data.uv};
  observed.push(this);
 }
}
const observed=[];
const decorators={
 ccclass:()=>C=>C,property:()=>()=>{},menu:()=>C=>C,
 executeInEditMode:()=>C=>C,requireComponent:()=>C=>C,
};
const cc={_decorator:decorators,Component,Node,Vec3,Color,MeshRenderer,
 Camera:class extends Component {},DirectionalLight:class extends Component {},
 Material,Prefab:class{},JsonAsset,primitives:{},utils:{},Enum:x=>x,
};
const mocks={SplineContainer:{SplineContainer},SplineKnot:{SplineKnot,TangentMode:{AutoSmooth:1}},
 SplineGeometryGraphRenderer:{SplineGeometryGraphRenderer}};
const requireMock=name=>{
 if(name==='cc')return cc;
 const last=name.slice(name.lastIndexOf('/')+1);
 return mocks[last]||new Proxy({},{get:()=>class extends Component {}});
};
const result=ts.transpileModule(source,{compilerOptions:{
 target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,
 experimentalDecorators:true,
},reportDiagnostics:true});
assert.equal(result.diagnostics.length,0);
const out={exports:{}};
new Function('require','module','exports',result.outputText)(requireMock,out,out.exports);
const {CocosSplinesExampleGalleryV2, SplineExampleKind}=out.exports;
assert.equal(SplineExampleKind.GeometryGraphUVAtlas,13);
const gallery=new CocosSplinesExampleGalleryV2();
gallery.node=new Node('Gallery');
gallery.example=SplineExampleKind.GeometryGraphUVAtlas;
gallery.start();
assert.equal(observed.length,2,'Gallery Play creates a pair of independent graph renderers');
assert.equal(gallery.node.children.length,4,'Camera + Light + two spline hierarchies');
assert(observed[0].node.name.includes('UV regular'));
assert(observed[1].node.name.includes('UV Atlas'));
const normal=observed[0].profileAssetA.json,packed=observed[1].profileAssetA.json;
assert.equal(normal.uv.atlasPacking,undefined);
assert.equal(normal.uv.atlasPadding,undefined);
assert.equal(packed.uv.atlasPacking,true);
assert.equal(packed.uv.atlasPadding,.06);
assert.deepEqual(normal.points,packed.points);
assert.notEqual(normal,packed,'Runtime profiles must have separate instances');
const presetGraph=JSON.parse(fs.readFileSync(path.join(root,
 'examples/installable/GeometryGraph/UVIslandExtrudeGraph.json'),'utf8'));
const presetProfile=JSON.parse(fs.readFileSync(path.join(root,
 'examples/installable/GeometryGraph/Profiles/UVAtlasProfile.json'),'utf8'));
assert.deepEqual(JSON.parse(observed[0].graphJson),presetGraph,
 'Built-in Gallery graph must stay aligned with Install Examples preset');
assert.deepEqual(packed,presetProfile,
 'Built-in Gallery profile must match Install Examples preset');
const once=observed.length;gallery.start();
assert.equal(observed.length,once,'start() is idempotent for the same Gallery');
const overridden=new CocosSplinesExampleGalleryV2();
overridden.node=new Node('Edited Gallery');
overridden.example=SplineExampleKind.GeometryGraphUVAtlas;
const authorProfile={...presetProfile,uv:{...presetProfile.uv,atlasPadding:.12}};
const authorGraph={...presetGraph};
const original=JSON.stringify(authorProfile);
overridden.uvAtlasProfile={json:authorProfile};
overridden.uvAtlasGraph={json:authorGraph};
const checker=new Material();overridden.uvAtlasPreviewMaterial=checker;
overridden.start();
assert.equal(observed.length,4);
assert.equal(JSON.stringify(authorProfile),original,'Gallery must not mutate assigned author asset');
assert.equal(observed[3].profileAssetA.json.uv.atlasPadding,.12);
assert.equal(observed[2].profileAssetA.json.uv.atlasPadding,undefined);
assert.equal(observed[3].material,checker);
assert.equal(observed[2].material,checker);
assert.notEqual(observed[3].profileAssetA,overridden.uvAtlasProfile,
 'Even provided Profile JsonAsset must be cloned for a temporary runtime mesh');
const triangleMode=new CocosSplinesExampleGalleryV2();
triangleMode.node=new Node('Triangle Gallery');
triangleMode.example=SplineExampleKind.GeometryGraphTriangleUV;
triangleMode.start();
assert.equal(SplineExampleKind.GeometryGraphTriangleUV,14);
assert.equal(observed.length,6,'New mode generates two Graph renderers');
const left=observed[4].profileAssetA.json,right=observed[5].profileAssetA.json;
assert.equal(left.uv.triangleUnwrap,undefined);
assert.equal(left.uv.atlasPacking,undefined);
assert.equal(right.uv.triangleUnwrap,true);
assert.equal(right.uv.atlasPacking,true);
assert.equal(right.uv.atlasPadding,.06);
const triangleFile=JSON.parse(fs.readFileSync(path.join(root,
 'examples/installable/GeometryGraph/Profiles/UVTriangleUnwrapProfile.json'),'utf8'));
assert.deepEqual(right,triangleFile,
 'Gallery triangle mode must match the installable authored Profile example');
assert.notEqual(left,right,'Runtime modes use independent transient JsonAssets');
const advancedMode=new CocosSplinesExampleGalleryV2();
advancedMode.node=new Node('Advanced Atlas Gallery');
advancedMode.example=SplineExampleKind.GeometryGraphAdvancedAtlas;
advancedMode.start();
assert.equal(SplineExampleKind.GeometryGraphAdvancedAtlas,15);
assert.equal(observed.length,8);
const advancedLeft=observed[6].profileAssetA.json,advancedRight=observed[7].profileAssetA.json;
assert.equal(advancedLeft.uv.atlasPacking,true);
assert.equal(advancedLeft.uv.triangleUnwrap,true);
assert.equal(advancedLeft.uv.atlasRotate,undefined);
assert.equal(advancedLeft.uv.atlasPixelPadding,undefined);
assert.equal(advancedRight.uv.atlasPacking,true);
assert.equal(advancedRight.uv.triangleUnwrap,true);
assert.equal(advancedRight.uv.atlasRotate,true);
assert.deepEqual(advancedRight.uv.atlasPixelPadding,{resolution:1024,pixels:4});
const hollowMode=new CocosSplinesExampleGalleryV2();
hollowMode.node=new Node('Hollow Gallery');
hollowMode.example=SplineExampleKind.GeometryGraphProfileHoles;
hollowMode.start();
assert.equal(SplineExampleKind.GeometryGraphProfileHoles,16);
assert.equal(observed.length,10);
assert.equal(observed[8].profileAssetA.json.holes,undefined);
assert.equal(observed[9].profileAssetA.json.holes.length,2);
assert.equal(observed[9].profileAssetA.json.uv.atlasPacking,undefined);
const multiMode=new CocosSplinesExampleGalleryV2();
multiMode.node=new Node('Multi Contour Gallery');
multiMode.example=SplineExampleKind.GeometryGraphMultiContour;
multiMode.start();
assert.equal(SplineExampleKind.GeometryGraphMultiContour,17);
assert.equal(observed.length,12);
assert.equal(observed[10].profileAssetA.json.outerContours,undefined);
assert.equal(observed[11].profileAssetA.json.outerContours.length,2);
const allHollowMode=new CocosSplinesExampleGalleryV2();
allHollowMode.node=new Node('Multi Hollow Gallery');
allHollowMode.example=SplineExampleKind.GeometryGraphMultiHollow;
allHollowMode.start();
assert.equal(SplineExampleKind.GeometryGraphMultiHollow,18);
assert.equal(observed.length,14);
assert.equal(observed[12].profileAssetA.json.outerContours.length,2);
assert.equal(observed[12].profileAssetA.json.outerHoles,undefined);
assert.equal(observed[13].profileAssetA.json.holes.length,1);
assert.deepEqual(observed[13].profileAssetA.json.outerHoles.map(list=>list.length),[1,1]);
const priorityMode=new CocosSplinesExampleGalleryV2();
priorityMode.node=new Node('Atlas Priority Gallery');
priorityMode.example=SplineExampleKind.GeometryGraphAtlasPriority;
priorityMode.start();
assert.equal(SplineExampleKind.GeometryGraphAtlasPriority,19);
assert.equal(observed.length,16);
const equalProfile=observed[14].profileAssetA.json,weightedProfile=observed[15].profileAssetA.json;
assert.deepEqual(equalProfile.points,weightedProfile.points);
assert.deepEqual(equalProfile.holes,weightedProfile.holes);
assert.equal(equalProfile.uv.atlasPriority,undefined);
assert.deepEqual(weightedProfile.uv.atlasPriority,{outer:2,inner:.5,cap:1});
assert.deepEqual(equalProfile.uv.atlasPixelPadding,weightedProfile.uv.atlasPixelPadding);
for(const [kind,file,closed,index] of [["GeometryGraphBankingRoad","BankingRoadGraph.json",false,20],["GeometryGraphTwistedExtrude","TwistedExtrudeGraph.json",false,21],["GeometryGraphClosedLoopTwist","ClosedLoopTwistGraph.json",true,22]]){
 const demo=new CocosSplinesExampleGalleryV2();
 demo.node=new Node(kind);demo.example=SplineExampleKind[kind];
 assert.equal(demo.example,index);
 const before=observed.length;demo.start();
 assert.equal(observed.length,before+2);
 const [reference,rolled]=observed.slice(before);
 const expected=JSON.parse(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph',file),'utf8'));
 assert.deepEqual(JSON.parse(rolled.graphJson),expected);
 const plain=JSON.parse(JSON.stringify(expected));delete plain.nodes[1].frameRollKeys;
 assert.deepEqual(JSON.parse(reference.graphJson),plain);
 assert.equal(reference.spline.closed,closed);assert.equal(rolled.spline.closed,closed);
 assert.notEqual(reference.spline,rolled.spline);assert.notEqual(reference.material,rolled.material);
 demo.start();assert.equal(observed.length,before+2);
}
const qaMode=new CocosSplinesExampleGalleryV2();qaMode.node=new Node('Roll QA');
qaMode.example=SplineExampleKind.GeometryGraphRollQa;assert.equal(qaMode.example,23);
const qaStart=observed.length,log=console.log;let evidence;
try{console.log=msg=>{if(msg.startsWith('[Cocos Splines Roll QA] '))evidence=JSON.parse(msg.slice('[Cocos Splines Roll QA] '.length));};
 qaMode.start();qaMode.start();
}finally{console.log=log;}
assert.equal(observed.length,qaStart+6);assert.equal(evidence.scope,'native-cpu-probe');
assert.equal(evidence.visualAcceptance,'MANUAL');assert.equal(evidence.passed,true);
assert.equal(evidence.cases.length,6);
for(const [i,c] of [{"id":"RR01","file":"RollQaCoarseRibbon.json","closed":false,"mirror":false,"samples":2},{"id":"RR02","file":"RollQaAdaptiveRibbon.json","closed":false,"mirror":false,"samples":2},{"id":"RR03","file":"RollQaFrameExtrude.json","closed":false,"mirror":false,"samples":2},{"id":"RR04","file":"RollQaDifferentialExtrude.json","closed":false,"mirror":false,"samples":2},{"id":"RR05","file":"RollQaClosedExtrude.json","closed":true,"mirror":false,"samples":8},{"id":"RR06","file":"RollQaMirroredRibbon.json","closed":false,"mirror":true,"samples":2}].entries()){
 const graph=observed[qaStart+i];assert.equal(evidence.cases[i].id,c.id);
 assert.deepEqual(JSON.parse(graph.graphJson),JSON.parse(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/RollQA',c.file),'utf8')));
 assert.equal(graph.spline.closed,c.closed);assert.equal(graph.samplesPerCurve,c.samples);
 assert.deepEqual(graph.node.scale,c.mirror?[-1,1,1]:undefined);
}

for(const [kind,file,closed,id] of [["GeometryGraphLodBankingRoad","RollLodBankingRoad.json",false,24],["GeometryGraphLodTwistedExtrude","RollLodTwistedExtrude.json",false,25],["GeometryGraphLodClosedLoop","RollLodClosedLoop.json",true,26]]){
 const demo=new CocosSplinesExampleGalleryV2();demo.node=new Node(kind);demo.example=SplineExampleKind[kind];assert.equal(demo.example,id);
 const start=observed.length;let report;
 try{console.log=msg=>{if(msg.startsWith('[Cocos Splines Roll LOD Gallery] '))report=JSON.parse(msg.slice('[Cocos Splines Roll LOD Gallery] '.length));};
  demo.start();demo.start();
 }finally{console.log=log;}
 assert.equal(observed.length,start+3);assert.equal(report.passed,true);
 assert.equal(report.visualAcceptance,'MANUAL');
 assert.deepEqual(report.cases.map(c=>c.actualLevel),[0,1,2]);
 const preset=JSON.parse(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/RollLOD',file),'utf8'));
 for(const [i,g] of observed.slice(start).entries()){
  assert.deepEqual(JSON.parse(g.graphJson),preset);assert.equal(g.spline.closed,closed);
  assert.equal(g.runtimeLod,true);assert.equal(g.lodNearDistance,10);assert.equal(g.lodFarDistance,40);
  assert.equal(g.lodTarget.parent,g.spline.node);
  assert.equal(g.lodTarget.position.y-g.spline.node.children[0].position.y,[0,25,70][i]);
 }
}

for(const c of [{"kind":"GeometryGraphLodMixed","file":"MixedBranch","id":27,"profile":null,"expected":"mixed"},{"kind":"GeometryGraphLodAuthored","file":"AuthoredReduction","id":28,"profile":null,"expected":"authored"},{"kind":"GeometryGraphLodLinear","file":"LinearProfile","id":29,"profile":"Convex","expected":"vertex-error"},{"kind":"GeometryGraphLodSmoothstep","file":"SmoothstepProfile","id":30,"profile":"Convex","expected":"vertex-error"},{"kind":"GeometryGraphLodStep","file":"StepProfile","id":31,"profile":"Convex","expected":"step"},{"kind":"GeometryGraphLodConcave","file":"ConcaveProfile","id":32,"profile":"Concave","expected":"nonconvex"},{"kind":"GeometryGraphLodQuadUv","file":"QuadUvProfile","id":33,"profile":"Quad","expected":"uv-layout"}]){
 const demo=new CocosSplinesExampleGalleryV2();demo.node=new Node(c.kind);demo.example=SplineExampleKind[c.kind];assert.equal(demo.example,c.id);
 const start=observed.length;let report;
 try{console.log=msg=>{if(msg.startsWith('[Cocos Splines Roll LOD Gallery] '))report=JSON.parse(msg.slice('[Cocos Splines Roll LOD Gallery] '.length));};
  demo.start();demo.start();
 }finally{console.log=log;}
 assert.equal(observed.length,start+3);assert.equal(report.passed,true);assert.equal(report.compatibility,c.expected);
 assert.equal(report.visualAcceptance,'MANUAL');
 assert.deepEqual(report.cases.map(c=>c.actualLevel),[0,1,2]);
 const read=f=>JSON.parse(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/RollLOD/Compatibility/',f+'.json'),'utf8'));
 const batch=observed.slice(start);
 for(const [i,g] of batch.entries()){
  assert.deepEqual(JSON.parse(g.graphJson),read(c.file));assert.equal(g.spline.closed,false);
  assert.equal(g.runtimeLod,true);assert.equal(g.samplesPerCurve,64);
  assert.equal(g.lodTarget.position.y-g.spline.node.children[0].position.y,[0,25,70][i]);
  assert.equal(report.cases[i].diagnostics.length,2);
  if(c.profile){assert.deepEqual(g.profileAssetA.json,read(c.profile+'A'));assert.deepEqual(g.profileAssetB.json,read(c.profile+'B'));}
  else assert(!g.profileAssetA&&!g.profileAssetB);
 }
 if(c.profile){assert.equal(new Set(batch.map(g=>g.profileAssetA)).size,3);assert.equal(new Set(batch.map(g=>g.profileAssetB.json)).size,3);}
}
assert(require(root+'/package.json').scripts.test.includes('example-gallery-uv-atlas-v2.test.cjs'));
console.log('EXAMPLE UV ATLAS GALLERY V2 PASS: Play creates two Geometry Graph renderers without asset drag/drop, preserves author assets, clones Profile JSON, and keeps original enum IDs.');
