'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../examples/installable/Noise/NoiseRendererExample.ts'),'utf8');
class Vec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}}
class Color{constructor(...args){this.args=args;}}
class Component{constructor(){this.enabled=true;}}
class Node{
 constructor(name){this.name=name;this.children=[];this.components=[];this.active=true;}
 setParent(p){this.parent=p;p.children.push(this);}setPosition(p){this.position=p;}
 setRotationFromEuler(...v){this.euler=v;}
 addComponent(C){const c=new C();c.node=this;this.components.push(c);return c;}
 getComponent(C){return this.components.find(c=>c instanceof C)||null;}
 removeFromParent(){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
 destroy(){this.destroyed=true;for(const n of this.children)n.destroy();for(const c of this.components)c.onDestroy?.();}
}
class MeshRenderer extends Component{setSharedMaterial(m){this.material=m;}}
class Material{initialize(){}setProperty(){}destroy(){this.destroyed=true;}}
const assets=[];let fail=false;
const mesh=data=>{const m={data,destroy(){this.destroyed=true;}};assets.push(m);return m;};
class SplineContainer extends Component{refresh(){this.refreshed=true;}}
class SplineKnot extends Component{}
class SplineNoise extends Component{}
class SplineNoiseLayer{constructor(){this.seed=0;}}
class Consumer extends Component{
 rebuild(){if(fail&&this instanceof SplineExtrude)throw Error('injected setup failure');
  const out=this.node.getComponent(MeshRenderer);assert(out);out.mesh=mesh({generated:true});}
 onDestroy(){this.node.getComponent(MeshRenderer)?.mesh?.destroy();}
}
class SplineRoad extends Consumer{}
class SplineExtrude extends Consumer{}
class SplineMeshDeform extends Consumer{}
class SplineGeometryGraphRenderer extends Consumer{}
class SplineObjectBender extends Component{
 rebuild(){this.originals=this.node.children.map(n=>{const r=n.getComponent(MeshRenderer),original=r.mesh;r.mesh=mesh({generated:true});return {r,original};});}
 restore(){for(const {r,original} of this.originals||[]){r.mesh.destroy();r.mesh=original;}this.originals=[];}
 onDestroy(){this.restore();}
}
const cc={_decorator:{ccclass:()=>c=>c,property:()=>()=>{}},CCBoolean:'boolean',Camera:class extends Component{},Color,Component,Material,MeshRenderer,Node,Vec3,utils:{createMesh:mesh}};
const modules={SplineContainer:{SplineContainer},SplineKnot:{SplineKnot,TangentMode:{AutoSmooth:1}},SplineNoise:{SplineNoise,SplineNoiseLayer},
 SplineRoad:{SplineRoad},SplineExtrude:{SplineExtrude},SplineMeshDeform:{SplineMeshDeform,DeformAxis:{Z:2},DeformMode:{Repeat:1},DeformRepeatLayout:{SourceLength:1,Count:0},DeformUV:{KeepOriginal:0}},
 SplineObjectBender:{SplineObjectBender,BenderLayout:{KeepHierarchy:0}},SplineGeometryGraphRenderer:{SplineGeometryGraphRenderer}};
let editor=false;
const out={exports:{}},compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,experimentalDecorators:true},reportDiagnostics:true});
assert.equal(compiled.diagnostics.length,0);
new Function('require','module','exports',compiled.outputText)(name=>name==='cc'?cc:name==='cc/env'?{get EDITOR_NOT_IN_PREVIEW(){return editor;}}:modules[name.split('/').pop()],out,out.exports);
const {CocosSplinesNoiseRendererExampleV2:Demo}=out.exports;
const empty=()=>{const demo=new Demo();demo.node=new Node('Host');return demo;};
editor=true;const edit=empty();edit.start();assert.equal(edit.node.children.length,0);editor=false;
for(const closed of [false,true])for(const crop of [false,true]){
 const demo=empty();demo.closedLoop=closed;demo.cropRange=crop;demo.physicalRepeat=!crop;demo.createCamera=!crop;
 const unrelated=new Node('User-owned');unrelated.setParent(demo.node);
 const before=assets.length;demo.start();demo.start();assert.equal(demo.lastError,'');assert.equal(demo.rendererCount,10);
 assert.equal(demo.node.children.length,2);
 const root=demo.node.children[1],rows=root.children.filter(n=>n.name!=='Noise Comparison Camera');
 assert.equal(rows.length,10);assert.equal(root.children.length,crop?10:11);
 const fixture=assets[before];assert(fixture.allowDataAccess);assert.equal(fixture.data.positions.length,25*2*3);
 const materials=new Set();
 for(let i=0;i<rows.length;i++){
  const row=rows[i],path=row.children[0].getComponent(SplineContainer),host=row.children[1],noisy=i%2===1;
  assert.equal(path.closed,closed);assert(path.refreshed);assert.equal(path.node.children.length,4);
  const n=host.getComponent(SplineNoise);assert.equal(!!n,noisy);
  if(n){assert.equal(n.spline,path);assert.equal(n.seed,42);assert.equal(n.layers.length,2);assert.equal(n.layers[1].frequency,7);}
  const c=host.components.find(c=>c instanceof Consumer||c instanceof SplineObjectBender);
  assert.equal(c.spline,path);
  const renderers=c instanceof SplineObjectBender?host.children.map(n=>n.getComponent(MeshRenderer)):[host.getComponent(MeshRenderer)];
  for(const r of renderers){assert(r.mesh.data.generated);materials.add(r.material);}
  if(c instanceof SplineGeometryGraphRenderer){
   const graph=JSON.parse(c.graphJson);assert.equal(graph.nodes[1].noiseMode,noisy?1:0);
   assert.equal(graph.nodes.some(n=>n.type==='clip'),crop);
   assert.equal(graph.nodes.find(n=>n.type==='tube').input,crop?'crop':'noise');
  }else{
   assert.equal(c.useNoiseLayers,noisy);assert.equal(c.startProgress,crop?.25:0);assert.equal(c.endProgress,crop?.75:1);
  }
  if(c instanceof SplineMeshDeform){assert.equal(c.sourceMesh,fixture);assert.equal(c.repeatLayout,crop?0:1);assert.equal(c.uvMode,0);}
  if(c instanceof SplineObjectBender){assert.equal(renderers.length,2);assert(c.originals.every(x=>x.original===fixture));}
 }
 assert.equal(materials.size,2);
 demo.onDisable();demo.onDestroy();assert.equal(demo.rendererCount,0);
 assert.deepEqual(demo.node.children,[unrelated]);assert(!unrelated.destroyed);assert(root.destroyed);
 assert(assets.slice(before).every(m=>m.destroyed));assert([...materials].every(m=>m.destroyed));
}
fail=true;const bad=empty(),before=assets.length;bad.start();assert.match(bad.lastError,/injected setup failure/);
assert.equal(bad.rendererCount,0);assert.equal(bad.node.children.length,0);assert(assets.slice(before).every(m=>m.destroyed));bad.onDestroy();
console.log('NOISE RENDERER EXAMPLE PASS: five baseline/noise pairs, crop/loop/repeat configuration, cleanup and setup rollback (mock).');
