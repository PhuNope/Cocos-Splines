'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const dir=path.join(__dirname,'../examples/installable/LengthMonitor');
const interop=require('../src/SplineJsonInterop');
const json=fs.readFileSync(path.join(dir,'PortableLengthMonitorV30.json'),'utf8'),model=interop.parseSplineAuthoringGroupJSON(json);
assert.equal(model.version,30);
assert(interop.assertAuthoringGroupParity(model,interop.parseSplineAuthoringGroupJSON(interop.serializeSplineAuthoringGroupJSON(model))));
assert.deepEqual(interop.collectPortableAssetReferences(model),[]);
const record=model.roots[0].components[0];assert.equal(record.settings.lengthSpace,1);assert.equal(record.settings.hysteresis,1);
assert.deepEqual(record.arrays.thresholds.map(r=>r.id),['low','high']);
assert.deepEqual(model.roots[0].authoring.knots[1].localTransform.position,[6,8,0]);
const source=fs.readFileSync(path.join(dir,'LengthMonitorExample.ts'),'utf8');
class Vec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}}
class Component{}
class Node{
 constructor(name){this.name=name;this.children=[];this.active=true;this.isValid=true;this.scale=new Vec3(1,1,1);}
 setParent(p){this.parent=p;p.children.push(this);}setPosition(p){this.position=p;}
 setScale(v){this.scale=v;}addComponent(C){const c=new C();c.node=this;this.component=c;return c;}
 removeFromParent(){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
 destroy(){this.isValid=false;for(const c of this.children)c.destroy();}
}
class SplineContainer extends Component{refresh(){this.refreshed=true;}}
class SplineKnot extends Component{}
class SplineLengthThreshold{}
const observations=[];
class SplineLengthMonitor extends Component{
 measureLength(){const s=this.spline.node.parent.scale;return this.lengthSpace===0?10:Math.hypot(6*s.x,8*s.y);}
 reset(){this.calls=0;}
 checkNow(){this.calls++;observations.push([this.lengthSpace,this.measureLength()]);}
 AddOnCrossAboveEvent(){}AddOnCrossBelowEvent(){}AddOnThresholdCrossEvent(){}
}
const cc={_decorator:{ccclass:()=>c=>c,property:()=>()=>{}},Component,Node,Vec3};
const modules={SplineContainer:{SplineContainer},SplineKnot:{SplineKnot,TangentMode:{Linear:1}},SplineLengthMonitor:{SplineLengthMonitor,SplineLengthThreshold,SplineLengthSpace:{Local:0,World:1}}};
const out={exports:{}},compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,experimentalDecorators:true},reportDiagnostics:true});
assert.equal(compiled.diagnostics.length,0);let editor=true;
new Function('require','module','exports',compiled.outputText)(n=>n==='cc'?cc:n==='cc/env'?{get EDITOR_NOT_IN_PREVIEW(){return editor;}}:modules[n.split('/').pop()],out,out.exports);
const demo=new out.exports.CocosSplinesLengthMonitorExampleV2();demo.node=new Node('Host');demo.start();assert.equal(demo.node.children.length,0);
editor=false;const unrelated=new Node('User');unrelated.setParent(demo.node);
const log=console.log;console.log=()=>{};
try{
 demo.start();demo.start();assert.equal(demo.lastError,'');assert.equal(demo.node.children.length,2);
 const root=demo.node.children[1],parent=root.children[0],s=parent.children[0].component;
 assert(s.refreshed);assert.deepEqual(s.node.children.map(n=>n.component.mode),[1,1]);
 for(const n of root.children.slice(1)){assert.equal(n.component.spline,s);assert.equal(n.component.autoCheck,false);assert.equal(n.component.hysteresis,1);assert.deepEqual(n.component.thresholds.map(t=>t.id),['low','high']);}
 demo.update(NaN);demo.update(-1);demo.update(.1);assert.equal(observations.length,0);
 for(let i=0;i<8;i++)demo.update(99);
 assert(demo.completed);assert.equal(observations.length,16);
 assert.deepEqual(observations.filter(([m])=>m===0).map(([,v])=>v),Array(8).fill(10));
 const expected=[[2,.5],[2.2,.5],[2,.5],[1.8,.5],[1.6,.5],[3,.5],[.5,.5],[1,1]].map(([x,y])=>Math.hypot(6*x,8*y));
 assert.deepEqual(observations.filter(([m])=>m===1).map(([,v])=>v),expected);
 demo.update(99);assert.equal(observations.length,16);
 demo.onDestroy();demo.onDestroy();assert.deepEqual(demo.node.children,[unrelated]);assert.equal(root.isValid,false);assert(unrelated.isValid);
}finally{console.log=log;}
console.log('LENGTH MONITOR EXAMPLE PASS: V30 fixture, owned runtime setup, scale sequence and cleanup (mock only).');
