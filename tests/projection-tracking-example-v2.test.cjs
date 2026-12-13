'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const dir=path.join(__dirname,'../examples/installable/Projection');
const interop=require('../src/SplineJsonInterop');
const model=interop.parseSplineAuthoringGroupJSON(fs.readFileSync(path.join(dir,'PortableProjectionV31.json'),'utf8'));
assert.equal(model.version,31);assert(interop.assertAuthoringGroupParity(model,interop.parseSplineAuthoringGroupJSON(interop.serializeSplineAuthoringGroupJSON(model))));
assert.deepEqual(interop.collectPortableAssetReferences(model),[]);
const root=model.roots[0],[p,f]=root.components;
assert.deepEqual(p.nodeBindings,{sourceNode:1,projectedNode:2});assert.deepEqual(f.nodeBindings,{target:3,followTarget:1});
assert.equal(f.settings.followDistance,1);assert.deepEqual(root.authoring.knots.map(k=>k.localTransform.position),[[-4,-4,0],[4,4,0],[-4,4,0],[4,-4,0]]);
const source=fs.readFileSync(path.join(dir,'ProjectionTrackingExample.ts'),'utf8');
class Vec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}}
class Component{}
class Node{
 constructor(name){this.name=name;this.children=[];this.active=true;this.isValid=true;}
 setParent(p){this.parent=p;p.children.push(this);}setPosition(v){this.position=v;}setWorldPosition(v){this.worldPosition=v;}
 addComponent(C){const c=new C();c.node=this;this.component=c;return c;}
 removeFromParent(){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
 destroy(){this.isValid=false;for(const c of this.children)c.destroy();}
}
class SplineContainer extends Component{refresh(){this.refreshed=true;}evaluateWorldPositionAtT(t){return new Vec3(t,0,0);}}
class SplineKnot extends Component{}
const observations=[];
class MockTracking extends Component{
 resetProjectionTracking(){this.anchor=this.trackingSeedT;this.lastTrackingOutcome='idle';}
 evaluate(source){const t=source.worldPosition.x;const near=Math.abs(t-this.anchor)<=this.trackingHalfWidthT+1e-8;
 this.lastTrackingOutcome=near?'tracked':this.trackingAutoReacquire?'reacquired':'lost';
 if(this.lastTrackingOutcome!=='lost')this.anchor=t;
 observations.push([this.constructor.name,t,this.lastTrackingOutcome]);return this.lastTrackingOutcome==='lost'?null:{t};}
}
class SplineProjector extends MockTracking{projectNow(){return this.evaluate(this.sourceNode);}}
class SplinePositioner extends MockTracking{applyPosition(){return this.evaluate(this.followTarget)!==null;}}
const cc={_decorator:{ccclass:()=>c=>c,property:()=>()=>{}},Component,Node,Vec3};
const modules={SplineContainer:{SplineContainer},SplineKnot:{SplineKnot,TangentMode:{Broken:4}},SplineProjector:{SplineProjector},SplinePositioner:{SplinePositioner}};
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,experimentalDecorators:true},reportDiagnostics:true});
assert.equal(compiled.diagnostics.length,0);
let editor=true;const out={exports:{}};
new Function('require','module','exports',compiled.outputText)(n=>n==='cc'?cc:n==='cc/env'?{get EDITOR_NOT_IN_PREVIEW(){return editor;}}:modules[n.split('/').pop()],out,out.exports);
const demo=new out.exports.CocosSplinesProjectionTrackingExampleV2();demo.node=new Node('Host');demo.start();assert.equal(demo.node.children.length,0);
editor=false;const unrelated=new Node('User');unrelated.setParent(demo.node);
const log=console.log;console.log=()=>{};
try{
 demo.start();demo.start();assert.equal(demo.lastError,'');assert.equal(demo.node.children.length,2);
 const owned=demo.node.children[1],s=owned.children[0].component;
 assert(s.refreshed);assert.equal(s.node.children.length,4);
 for(const [i,n] of s.node.children.entries()){
  const k=root.authoring.knots[i];assert.equal(n.component.mode,k.mode);
  for(const field of ['tangentIn','tangentOut'])assert.deepEqual([n.component[field].x,n.component[field].y,n.component[field].z],k[field]);
 }
 const projector=owned.children.find(n=>n.name==='Projector').component,positioner=owned.children.find(n=>n.name==='Positioner').component;
 assert.equal(projector.spline,s);assert.equal(positioner.spline,s);assert.equal(projector.sourceNode,positioner.followTarget);
 assert.notEqual(projector.projectedNode,positioner.target);assert.equal(projector.autoProject,false);assert.equal(positioner.followOnUpdate,false);
 demo.update(NaN);demo.update(-1);demo.update(.1);assert.equal(observations.length,2);
 for(let i=0;i<6;i++)demo.update(99);
 assert.equal(demo.lastError,'');assert(demo.completed);assert.equal(observations.length,14);
 for(const type of ['SplineProjector','SplinePositioner'])assert.deepEqual(observations.filter(r=>r[0]===type).map(r=>r[2]),['tracked','tracked','tracked','lost','reacquired','tracked','tracked']);
 demo.update(99);assert.equal(observations.length,14);
 demo.onDestroy();demo.onDestroy();assert.deepEqual(demo.node.children,[unrelated]);assert(!owned.isValid);
}finally{console.log=log;}
console.log('PROJECTION EXAMPLE PASS: V31 fixture and owned seven-step orchestration (mock only).');
