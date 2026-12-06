'use strict';
const assert=require('node:assert/strict');
const {parsePortableBenderHierarchy:parse,capturePortableBenderHierarchy:capture}=require('../src/SplineJsonInterop');
const meshUuid='33333333-3333-4333-8333-333333333333@a1b2c',matUuid='44444444-4444-4444-8444-444444444444';
const classOf=c=>c.kind,clone=v=>JSON.parse(JSON.stringify(v));
const node=(name,parent=null)=>{const n={name,parent,active:true,isValid:true,children:[],components:[],position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0,w:1},scale:{x:1,y:1,z:1}};if(parent)parent.children.push(n);return n;};
const root=node('Model'),arm=node('Branch',root),a=node('Part',arm),b=node('Part',root);
a.position.x=3;b.scale.x=-2;b.active=false;
const mesh={kind:'cc.Mesh',uuid:meshUuid,allowDataAccess:true,struct:{primitives:[{}]},readAttribute(){return new Float32Array(9);},readIndices(){return new Uint16Array([0,1,2]);}};
const mat={kind:'cc.Material',uuid:matUuid};
const makeRenderer=n=>{const r={kind:'cc.MeshRenderer',node:n,enabled:true,mesh:{generated:true},sharedMaterials:[mat]};n.components.push(r);return r;};
const ra=makeRenderer(a),rb=makeRenderer(b);rb.enabled=false;
let bindings=[{renderer:ra,sourceMesh:mesh},{renderer:rb,sourceMesh:mesh}];
const owner={kind:'Splines.SplineObjectBender',node:root,getRestMeshBindings:()=>bindings};
root.components.push(owner,{kind:'Splines.SplineNoise'});
const preview=ra.mesh,model=capture(owner,classOf);
assert.deepEqual(model.nodes.map(n=>n.parentIndex),[null,0,1,0]);
assert.deepEqual(model.nodes.map(n=>n.name),['Model','Branch','Part','Part']);
assert.deepEqual(model.nodes[2].localTransform.position,[3,0,0]);
assert.deepEqual(model.nodes[3].localTransform.scale,[-2,1,1]);
assert.equal(model.nodes[3].active,false);assert.equal(model.nodes[3].renderer.enabled,false);
assert.deepEqual(model.nodes[2].renderer,{enabled:true,meshUuid,materialUuid:matUuid});
assert.equal(model.nodes[3].renderer.meshUuid,meshUuid);
assert.equal(ra.mesh,preview);assert.deepEqual(parse(clone(model)),model);
const detached=parse(model);detached.nodes[2].localTransform.position[0]=99;assert.equal(model.nodes[2].localTransform.position[0],3);
a.position.x=4;assert.equal(model.nodes[2].localTransform.position[0],3);a.position.x=3;
for(const edit of [
 m=>m.version=2,m=>m.nodes[0].parentIndex=0,m=>m.nodes[3].parentIndex=3,
 m=>m.nodes.push({...m.nodes[2],parentIndex:1}),m=>m.nodes[2].localTransform.scale[0]=0,
 m=>delete m.nodes[2].localTransform.position[0],m=>m.nodes[2].localTransform.rotation=[0,0,0,0],
 m=>m.nodes[2].renderer.meshUuid='bad',m=>m.nodes[2].renderer.materialUuid=null,
 m=>m.nodes[2].renderer.enabled=1,m=>m.nodes[0].active='true',
 m=>m.nodes.forEach(n=>n.renderer=null),m=>m.nodes[2].renderer.extra=true,
 m=>m.nodes=Array(129).fill(m.nodes[0]),m=>delete m.nodes[1]
]){const bad=clone(model);edit(bad);assert.throws(()=>parse(bad));}
const chain=clone(model);chain.nodes=Array.from({length:17},(_,i)=>({...clone(model.nodes[2]),parentIndex:i?i-1:null}));assert.throws(()=>parse(chain),/depth/);
bindings.reverse();assert.throws(()=>capture(owner,classOf),/order or ownership/);bindings.reverse();
bindings.push(bindings[0]);assert.throws(()=>capture(owner,classOf),/external renderers/);bindings.pop();
a.components.push({kind:'cc.Camera'});assert.throws(()=>capture(owner,classOf),/dedicated hierarchy/);a.components.pop();
ra.sharedMaterials=[];assert.throws(()=>capture(owner,classOf),/explicit shared Material/);ra.sharedMaterials=[mat];
ra._materialInstances=[{}];assert.throws(()=>capture(owner,classOf),/explicit shared Material/);delete ra._materialInstances;
mesh.allowDataAccess=false;assert.throws(()=>capture(owner,classOf),/readable single-submesh/);mesh.allowDataAccess=true;
mesh.struct.morph={};assert.throws(()=>capture(owner,classOf),/morph Mesh/);delete mesh.struct.morph;
owner.spline={node:a};assert.throws(()=>capture(owner,classOf),/outside/);delete owner.spline;
b.parent=arm;assert.throws(()=>capture(owner,classOf),/parent changed/);b.parent=root;
assert.deepEqual(capture(owner,classOf),model);assert.equal(ra.mesh,preview);
console.log('PORTABLE BENDER HIERARCHY PASS: rest asset identity, canonical preorder, detached TRS, material slots and fail-closed validation.');
