'use strict';
const assert=require('node:assert/strict');
const {stagePortableBenderHierarchy:stage}=require('../src/SplineBenderAuthoringStaging');
const transform={position:[1,2,3],rotation:[0,0,0,1],scale:[-1,1,1]};
const renderer={enabled:false,meshUuid:'33333333-3333-4333-8333-333333333333@a1b2c',materialUuid:'44444444-4444-4444-8444-444444444444'};
const model={version:1,nodes:[
 {parentIndex:null,name:'Root',localTransform:transform,active:true,renderer},
 {parentIndex:0,name:'Branch',localTransform:transform,active:true,renderer:null},
 {parentIndex:1,name:'Part',localTransform:transform,active:false,renderer},
 {parentIndex:0,name:'Part',localTransform:transform,active:true,renderer:{...renderer,enabled:true}}
]};
function harness(fail=''){
 const calls=[];let count=0,invalid=false;
 const request=async(channel,method,payload)=>{
   assert.equal(channel,'scene');calls.push({method,payload});
   if(fail==='guard'&&method==='create-node')invalid=true;
   if(fail==='write'&&method==='set-property'&&payload.path==='scale')return false;
   if(method==='create-node')return fail==='duplicate'?'root':['part-'+(++count)];
   if(method==='create-component'&&fail==='component')return {ok:false};
   if(method==='query-node')return {__comps__:fail==='dump'?[]:[{type:'cc.MeshRenderer',value:{_enabled:{type:'Boolean'}}}]};
   return true;
 };
 const invokeScene=async(method,...args)=>{calls.push({method,args});return fail==='bind'?{ok:false,error:'asset rejected'}:{ok:true,renderers:fail==='count'?2:3};};
 return {calls,options:{request,invokeScene,guard(){if(invalid)throw Error('selection changed');}}};
}
(async()=>{
 const h=harness(),result=await stage('root','wrapper',model,h.options);
 assert.deepEqual(result,{root:'root',nodes:['root','part-1','part-2','part-3'],renderers:3,rootActive:true});
 assert.deepEqual(h.calls[0],{method:'set-property',payload:{uuid:'root',path:'active',dump:{type:'Boolean',value:false},record:false}});
 assert.deepEqual(h.calls.filter(c=>c.method==='create-node').map(c=>c.payload.parent),['root','part-1','root']);
 assert(h.calls.filter(c=>c.method==='create-node').every(c=>c.payload.snapshot===false));
 assert.deepEqual(h.calls.filter(c=>c.method==='set-property'&&c.payload.path==='__comps__.0._enabled').map(c=>c.payload.dump.value),[false,false,true]);
 assert(h.calls.filter(c=>c.method==='set-property').every(c=>c.payload.record===false));
 assert(h.calls.filter(c=>c.method==='create-component').every(c=>c.payload.component==='cc.MeshRenderer'));
 assert.equal(h.calls.filter(c=>c.method==='set-property'&&c.payload.uuid==='root'&&c.payload.path==='active').length,1);
 assert.deepEqual(h.calls.at(-1),{method:'restoreAuthoringBenderRestAssets',args:['wrapper','root',model]});
 for(const f of ['write','component','dump','duplicate','guard','bind','count']){
   const x=harness(f);await assert.rejects(()=>stage('root','wrapper',model,x.options));
   assert(!x.calls.some(c=>c.method==='snapshot'||c.method==='remove-node'));
   if(!['bind','count'].includes(f))assert(!x.calls.some(c=>c.method==='restoreAuthoringBenderRestAssets'));
 }
 const bad=harness();await assert.rejects(()=>stage('root','wrapper',{...model,version:99},bad.options));assert.equal(bad.calls.length,0);
 console.log('BENDER STAGING PASS: native serialized command order, inactive root, renderer flags, guard and failure isolation.');
})().catch(error=>{console.error(error);process.exitCode=1;});
