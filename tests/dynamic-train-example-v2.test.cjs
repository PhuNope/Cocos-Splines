'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../examples/installable/Train/DynamicTrainExample.ts'),'utf8');
class Vec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}}
class Color{constructor(...args){this.args=args;}}
class Component{constructor(){this.enabled=true;}}
class Node{
 constructor(name){this.name=name;this.children=[];this.components=[];this.active=true;}
 setParent(p){this.parent=p;p.children.push(this);}
 setPosition(p){this.position=p;}setScale(v){this.scale=v;}setRotationFromEuler(...v){this.euler=v;}
 addComponent(C){const c=new C();c.node=this;this.components.push(c);return c;}
 getComponent(C){return this.components.find(c=>c instanceof C)||null;}
 removeFromParent(){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
 destroy(){this.destroyed=true;}
}
class MeshRenderer extends Component{setSharedMaterial(m){this.material=m;}}
class Material{initialize(){}setProperty(){}destroy(){this.destroyed=true;}}
class SplineContainer extends Component{refresh(){this.refreshed=true;}}
class SplineJunction extends Component{
 setTrafficSignal(i,state){this.connections[i].trafficSignal=state;return true;}
}
class SplineTrainController extends Component{
 constructor(){super();this.requests=[];this.lastError='';this.awaitingRouteChoice=false;this.trafficWaiting=false;}
 play(){assert(this.node.parent.active);this.isPlaying=true;return true;}
 pause(){this.isPlaying=false;}
 requestJunctionExit(j,entry,exit){this.requests.push([j,entry,exit]);this.awaitingRouteChoice=false;this.trafficWaiting=false;return true;}
 finishDynamicRoute(){this.finished=true;return true;}
}
const cc={_decorator:{ccclass:()=>c=>c,property:()=>()=>{}},CCBoolean:'boolean',Camera:class extends Component{},Color,Component,Material,MeshRenderer,Node,Vec3,
 primitives:{box:()=>({})},utils:{createMesh:()=>({destroy(){this.destroyed=true;}})}};
const mocks={SplineContainer:{SplineContainer},SplineKnot:{SplineKnot:class extends Component{},TangentMode:{Linear:1}},
 SplineJunction:{SplineJunction,SplineJunctionLink:class{},JunctionExitDirection:{Forward:1},JunctionTrafficSignal:{Green:0,Red:1}},
 SplineTrainController:{SplineTrainController,SplineTrainLeg:class{},SplineTrainBogieBinding:class{},SplineTrainTrafficFootprint:class{}}};
let editor=false;
const out={exports:{}},compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,experimentalDecorators:true},reportDiagnostics:true});
assert.equal(compiled.diagnostics.length,0);
new Function('require','module','exports',compiled.outputText)(name=>name==='cc'?cc:name==='cc/env'?{get EDITOR_NOT_IN_PREVIEW(){return editor;}}:mocks[name.split('/').pop()],out,out.exports);
const {CocosSplinesDynamicTrainExampleV2:Demo}=out.exports;
const empty=()=>{const d=new Demo();d.node=new Node('Host');return d;};
editor=true;const edit=empty();edit.start();assert.equal(edit.node.children.length,0);editor=false;
for(const alternate of [true,false]){
 const demo=empty();demo.switchExitAfterWait=alternate;demo.start();demo.start();
 const train=demo.controller;assert(train);assert.equal(demo.demoStage,'approach');assert.equal(demo.node.children.length,1);
 const root=demo.node.children[0],junction=root.children.find(n=>n.name==='Branch Junction').getComponent(SplineJunction);
 assert.equal(train.legs.length,1);assert.equal(train.cars.length,3);assert.equal(train.bogieBindings.length,3);
 assert.equal(train.trafficFootprints.length,3);assert.equal(train.startDistance,80);
 for(const flag of ['enableTraffic','dynamicRouting','useAuthoredTrafficFootprint','useCarLengths','rigidWheelbase','centerOnBogieChord','constrainCouplers','dynamicCouplerSlack','propagateCouplerSlack','autoBrakeForTraffic'])assert.equal(train[flag],true,flag);
 for(const binding of train.bogieBindings){assert.equal(binding.front.parent,binding.car);assert.equal(binding.rear.parent,binding.car);}
 assert.equal(junction.connections[1].trafficSignal,1);assert.equal(junction.connections[2].trafficSignal,0);
 train.awaitingRouteChoice=true;demo.update(.1);assert.equal(demo.demoStage,'choose');
 demo.update(.5);assert.equal(train.requests.length,0);demo.update(1);assert.equal(demo.demoStage,'denied');
 assert.deepEqual(train.requests[0],[junction,0,1]);
 train.trafficWaiting=true;demo.update(.1);assert.equal(demo.demoStage,'wait');demo.update(1.5);
 assert.equal(demo.demoStage,'branch');
 if(alternate)assert.deepEqual(train.requests[1],[junction,0,2]);else assert.equal(junction.connections[1].trafficSignal,0);
 train.awaitingRouteChoice=true;demo.update(.1);assert.equal(demo.demoStage,'finish');assert(train.finished);
 train.isPlaying=false;demo.update(.1);assert.equal(demo.demoStage,'complete');
 const material=root.children.find(n=>n.name==='Exit 1 signal').getComponent(MeshRenderer).material;
 const mesh=root.children.find(n=>n.name==='Exit 1 signal').getComponent(MeshRenderer).mesh;
 demo.onDisable();demo.onDestroy();assert.equal(train.enabled,false);assert(root.destroyed);assert(material.destroyed);assert(mesh.destroyed);assert.equal(demo.node.children.length,0);assert.equal(demo.controller,null);
}
const invalid=empty();invalid.waitSeconds=NaN;invalid.start();assert.equal(invalid.demoStage,'error');assert.equal(invalid.node.children.length,0);
console.log('DYNAMIC TRAIN EXAMPLE PASS: runtime-only fixture configuration, both branch scenarios and owned cleanup (mock).');
