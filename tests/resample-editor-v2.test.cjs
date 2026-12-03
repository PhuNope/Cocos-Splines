'use strict';
const assert=require('node:assert/strict'),Module=require('node:module');
const source={uuid:'original',parentUuid:'scene',name:'Source Spline',position:{x:1,y:2,z:3},
 rotation:{x:0,y:0,z:0,w:1},scale:{x:2,y:3,z:4}};
const v=(x,y=0,z=0)=>({x,y,z});
const appearance={showGizmos:false,showGizmosAlways:true,
 showTangentGizmos:false,gizmoSteps:24,
 gizmoColor:{r:8,g:120,b:230,a:255}};
const proof={status:'within',reason:'proved',upperSquared:.0001,lowerSquared:0,visited:8,pieces:4,examinedPieces:4,witnessPiece:null};
let proofOverride,readbackOverride,adaptiveOverride;
const adaptiveWork={attempts:2,fits:4,proofWork:20,proofNodes:16,knotBoundarySplits:1,refinementAttempts:1,removedKnots:0,refinementLimited:false,witnessPositionSplits:0,protectedCorners:1};
const makePlan=(o)=>({
 ...(o.mode==='adaptive'?{adaptiveBoundaries:adaptiveOverride===undefined?[0,1,4]:adaptiveOverride,adaptiveWork,cornerAngleDegrees:o.cornerAngleDegrees??45}:{}),
 ...(o.errorMode==='continuous'?{errorMode:'continuous',space:o.space,sourceCount:5,proofStage:'planned-controls',continuousBound:proofOverride===undefined?proof:proofOverride}:{}),
 ok:true,revision:'source-rev-1',rootUuid:'original',parentUuid:'scene',
 sourceName:'Source Spline',dimension:1,closed:false,samplesPerCurve:32,
 rootTransform:{position:{...source.position},rotation:{...source.rotation},scale:{...source.scale}},
 containerAppearance:{...appearance,gizmoColor:{...appearance.gizmoColor}},
 ...(o.mode==='simplify'?{omittedData:{extraRootComponents:1,extraKnotComponents:2,extraKnotChildren:1}}:{}),
 count:3,sourceLength:4,actualSpacing:2,estimatedMaxError:0.01,
  ...(o.mode==='simplify'?{sourceIndices:[0,2,4],retainedKnots:[0,2,4].map(i=>({
    name:'Retained '+i,rotation:{x:0,y:0,z:Math.sin(i/10),w:Math.cos(i/10)},
    tension:1/3+i/15,tangentsInKnotSpace:i===2,
    editTangentHandles:i===0,handleIn:i===0,handleOut:i!==4,
  }))}:{}),
 knots:[0,1,2].map(i=>({position:v(i*2,0,0),tangentIn:v(-.66,0,0),
  tangentOut:v(.66,0,0),mode:4})),
});
const nodes=new Map([['original',JSON.stringify(source)]]);
let serial=0,snapshotCount=0,removed=[],writes=[],created=[],checks=0,
 failure=null,invalidAt=Infinity,optionsSeen=null,planError=null;
let selection=['original'];
const ui={getSelected:()=>selection.slice(),clear:()=>selection=[],
 select:(type,uuid)=>selection.push(uuid)};
const request=async(channel,method,arg)=>{
 assert.equal(channel,'scene');
 if(method==='query-component-has-script')return true;
 if(method==='execute-scene-script'){
  if(arg.method==='querySpline')return {
   found:true,rootUuid:'original',parentUuid:'scene',rootName:'Source Spline',
   knots:[{uuid:'a'},{uuid:'b'}],
  };
  if(arg.method==='queryResamplePlan'){
   optionsSeen=arg.args[1];
   return planError?{ok:false,error:planError}:makePlan(optionsSeen);
  }
  if(arg.method==='queryTopologyCopyReadback'){
   const [sourceUuid,targetUuid,revision,opts]=arg.args;
   assert.equal(sourceUuid,'original');assert.equal(opts.knotUuids.length,3);
   assert(opts.knotUuids.every(id=>nodes.get(id)?.parent===targetUuid));
   if(opts.mode==='adaptive'){assert.deepEqual(opts.adaptiveBoundaries,[0,1,4]);assert.equal(opts.cornerAngleDegrees,optionsSeen.cornerAngleDegrees);}
   return readbackOverride===undefined?{ok:true,sourceUuid,targetUuid,revision,targetRevision:'actual-rev',proofStage:'scene-readback',continuousBound:proof}:readbackOverride;
  }
  if(arg.method==='queryResampleValid'){
   checks++;
   return checks>=invalidAt?{ok:false,error:'Source Scene root changed'}:{ok:true};
  }
  throw Error('Unknown scene script '+arg.method);
 }
 if(method==='create-node'){
  const uuid='new_'+(++serial);
  nodes.set(uuid,{uuid,parent:arg.parent,name:arg.name,components:[]});
  created.push({uuid,parent:arg.parent,name:arg.name});
  return uuid;
 }
 if(method==='create-component'){
  const node=nodes.get(arg.uuid);assert(node);
  node.components.push(arg.component);
  return true;
 }
 if(method==='query-node'){
  const node=nodes.get(arg);assert(node);
  return {__comps__:node.components.map(type=>({type,
   value:type==='Splines.SplineKnot'?{
    mode:{type:'Enum'},tangentIn:{type:'cc.Vec3'},
    tangentOut:{type:'cc.Vec3'},
   }:{}}))};
 }
 if(method==='set-property'){
  assert.equal(arg.record,false);
  const node=nodes.get(arg.uuid);assert(node,'Unknown node '+arg.uuid);
  if(node.uuid==='original')throw Error('Resample must never mutate source');
  writes.push({uuid:arg.uuid,path:arg.path,type:arg.dump.type,value:arg.dump.value});
  if(failure==='handle-link'&&arg.path.endsWith('tangentInHandle')){
    failure=null;return false;
  }
  if(failure==='write'&&arg.path.endsWith('tangentOut')){
   failure=null;
   return false;
  }
  node[arg.path]=arg.dump.value;
  return true;
 }
 if(method==='snapshot'){
  snapshotCount++;
  if(failure==='snapshot')return false;
  return undefined;
 }
 if(method==='remove-node'){
  removed.push(arg.uuid);
  assert.equal(arg.snapshot,false);
  nodes.delete(arg.uuid);
  return true;
 }
 throw Error('Unexpected Editor method '+method);
};
global.Editor={Selection:ui,Message:{request}};
const methods=require('../dist/main.js').methods;
const reset=()=>{
 checks=0;failure=null;invalidAt=Infinity;optionsSeen=null;
 planError=null;proofOverride=undefined;readbackOverride=undefined;adaptiveOverride=undefined;selection=['original'];
};
(async()=>{
 let result=await methods.resampleSelectedSpline('count',3,.25,'local');
 assert(result.ok,result.error);
 assert.equal(result.count,3);
 assert.equal(snapshotCount,1,'Exactly one snapshot after completing a new spline');
 assert.equal(created.length,4,'One new SplineContainer and three Knot children');
 const root=created[0].uuid;
 assert.equal(created[0].parent,'scene');
 assert(created.slice(1).every(n=>n.parent===root));
 assert.equal(nodes.get(root).position.x,1,'Preserve original Container local transform');
 assert.equal(nodes.get(root).scale.y,3);
 assert.equal(nodes.get(root).rotation.w,1);
 assert(writes.some(w=>w.uuid===root&&w.path==='__comps__.0.closed'&&w.value===false));
 assert(writes.some(w=>w.uuid===root&&w.path==='__comps__.0.reversed'&&w.value===false));
 assert(writes.some(w=>w.uuid===root&&w.path==='__comps__.0.dimension'&&w.value===1));
 for(const [key,value] of Object.entries(appearance)){
   const write=writes.find(w=>w.uuid===root&&w.path==='__comps__.0.'+key);
   assert(write,'Missing safe Container appearance field '+key);
   assert.deepEqual(write.value,value);
   assert.equal(write.type,key==='gizmoColor'?'cc.Color':
     key==='gizmoSteps'?'Integer':'Boolean');
 }
 const knots=created.slice(1).map(k=>k.uuid);
 assert.equal(writes.filter(w=>knots.includes(w.uuid)&&w.path.endsWith('tangentOut')).length,3);
 assert.equal(writes.filter(w=>knots.includes(w.uuid)&&w.path.endsWith('tangentIn')).length,3);
 assert.equal(writes.filter(w=>knots.includes(w.uuid)&&w.path.endsWith('mode')).length,3);
 assert.deepEqual(selection,[root]);
 assert.equal(nodes.get('original'),JSON.stringify(source),'Source and Prefab data unchanged');
 assert.deepEqual(optionsSeen,{mode:'count',target:3,tolerance:.25,space:'local'});

 reset();
 const countBefore=created.length,snapBefore=snapshotCount;
 result=await methods.resampleSelectedSpline('spacing',1,.02,'world');
 assert(result.ok,result.error);
 assert.equal(optionsSeen.space,'world');
 assert.equal(optionsSeen.mode,'spacing');
 assert.equal(snapshotCount,snapBefore+1);
 assert.equal(created.length,countBefore+4);

 reset();
 const beforeSimplify=created.length,beforeSimplifySnapshots=snapshotCount;
 result=await methods.resampleSelectedSpline('simplify',0,.05,'local');
 assert(result.ok,result.error);
 const added=created.slice(beforeSimplify),newRoot=added[0].uuid;
 const retained=added.filter(item=>item.parent===newRoot);
 const handles=added.filter(item=>retained.some(k=>k.uuid===item.parent));
 assert.equal(added.length,7,'root + three Knots + three independent handles');
 assert.equal(retained.length,3);
 assert.equal(handles.length,3);
 assert.equal(snapshotCount,beforeSimplifySnapshots+1,'one snapshot including handles');
 for(let i=0;i<3;i++){
   const entry=retained[i],id=entry.uuid,sourceIndex=i*2;
   assert.equal(entry.name,'Retained '+sourceIndex);
   assert(Math.abs(nodes.get(id).rotation.z-Math.sin(sourceIndex/10))<1e-7);
   assert.equal(writes.filter(w=>w.uuid===id&&w.path==='rotation').length,1);
   const t=writes.find(w=>w.uuid===id&&w.path.endsWith('.tension'));
   assert(t&&Math.abs(t.value-(1/3+sourceIndex/15))<1e-7);
 }
 assert.equal(handles.filter(h=>h.parent===retained[0].uuid).length,2);
 assert.equal(handles.filter(h=>h.parent===retained[1].uuid).length,1);
 assert.equal(handles.filter(h=>h.parent===retained[2].uuid).length,0);
 const handleLinks=writes.filter(w=>w.path.endsWith('tangentInHandle')||w.path.endsWith('tangentOutHandle')).slice(-3);
 assert.equal(handleLinks.length,3);
 assert(handleLinks.every(link=>handles.some(h=>h.uuid===link.value)&&!['a','b','original'].includes(link.value)));
 assert(writes.some(w=>w.uuid===retained[1].uuid&&w.path.endsWith('tangentsInKnotSpace')&&w.value===true));
 assert(writes.some(w=>w.uuid===retained[0].uuid&&w.path.endsWith('editTangentHandles')&&w.value===true));
 assert.equal(nodes.get('original'),JSON.stringify(source));
 assert.match(result.message,/Skipped 1 other Container components, 2 retained Knot components and 1 non-handle child nodes/);
 reset();failure='handle-link';
 const beforeRejected=removed.length,beforeRejectedSnapshots=snapshotCount;
 result=await methods.resampleSelectedSpline('simplify',0,.05,'local');
 assert(!result.ok);
 assert.equal(removed.length,beforeRejected+1,'failed Node ref must clean generated sibling');
 assert.equal(snapshotCount,beforeRejectedSnapshots,'failed handle ref must not snapshot');
 assert.equal(nodes.get('original'),JSON.stringify(source));
 reset();
 const previousCreated=created.length;
 planError='Resample deviation exceeds tolerance';
 result=await methods.resampleSelectedSpline('count',2,.0001,'local');
 assert(!result.ok);assert.match(result.error,/deviation/);
 assert.equal(created.length,previousCreated,'Planner must reject before any Scene creation');

 reset();failure='write';
 let removedCount=removed.length;
 const beforeFailedSnapshot=snapshotCount;
 result=await methods.resampleSelectedSpline('count',3,.25,'local');
 assert(!result.ok);assert(removed.length===removedCount+1);
 assert.equal(snapshotCount,beforeFailedSnapshot,'Partial Node construction never snapshots');
 assert.equal(nodes.get('original'),JSON.stringify(source));

 reset();failure='snapshot';
 removedCount=removed.length;
 result=await methods.resampleSelectedSpline('count',3,.25,'local');
 assert(!result.ok);assert(removed.length===removedCount+1);
 assert.equal(snapshotCount,beforeFailedSnapshot+1);

 reset();invalidAt=1;
 const beforeStale=created.length;
 result=await methods.resampleSelectedSpline('count',3,.25,'local');
 assert(!result.ok);assert.equal(created.length,beforeStale,'Stale source rejected before creation');

 reset();invalidAt=3;
 removedCount=removed.length;
 result=await methods.resampleSelectedSpline('count',3,.25,'local');
 assert(!result.ok);assert.match(result.error,/cleanup skipped/);
 assert.equal(removed.length,removedCount,'Never send remove-node to a replacement Scene');

 reset();
 result=await methods.resampleSelectedSpline('count',NaN,.1,'local');
 assert(!result.ok);
 assert.equal(nodes.get('original'),JSON.stringify(source));

 reset();
 const beforeContinuous=created.length,continuousSnapshots=snapshotCount;
 result=await methods.resampleSelectedSpline('count',3,.25,'world','continuous');
 assert(result.ok,result.error);
 assert.equal(optionsSeen.errorMode,'continuous');
 assert.equal(result.proofStage,'scene-readback');
 assert.equal(result.sourceCount,5);
 assert.deepEqual(result.continuousBound,proof);
 assert.match(result.message,/Verified before snapshot/);
 assert.equal(created.length,beforeContinuous+4);
 assert.equal(snapshotCount,continuousSnapshots+1);
 for(const invalid of [null,{...proof,status:'unresolved'},{...proof,upperSquared:1},{...proof,examinedPieces:3},{...proof,visited:1}]){
   reset();proofOverride=invalid;
   const before=created.length,snaps=snapshotCount;
   result=await methods.resampleSelectedSpline('count',3,.25,'world','continuous');
   assert(!result.ok);assert.match(result.error,/proof/);
   assert.equal(created.length,before);assert.equal(snapshotCount,snaps);
 }
 for(const rejected of [{ok:false,error:'Readback tolerance not proved'},{ok:true,proofStage:'planned-controls'}]){
   reset();readbackOverride=rejected;
   const before=removed.length,snaps=snapshotCount;
   result=await methods.resampleSelectedSpline('count',3,.25,'world','continuous');
   assert(!result.ok);assert.equal(removed.length,before+1);assert.equal(snapshotCount,snaps);
 }
 reset();result=await methods.resampleSelectedSpline('count',3,.25,'local','invalid');assert(!result.ok);
 reset();
 let adaptiveBefore=created.length,adaptiveSnaps=snapshotCount;
 result=await methods.resampleSelectedSpline('adaptive',8,.25,'world','continuous');
 assert(result.ok,result.error);assert.equal(result.proofStage,'scene-readback');
 assert.deepEqual(result.adaptiveBoundaries,[0,1,4]);assert.deepEqual(result.adaptiveWork,adaptiveWork);
 assert.match(result.message,/0 redundant Knots in 1 refinement trials/);
 assert.match(result.message,/witness splits 0/);
 assert.match(result.message,/protected corners 1/);
 assert.equal(result.cornerAngleDegrees,45);
 assert.equal(created.length,adaptiveBefore+4);assert.equal(snapshotCount,adaptiveSnaps+1);
 assert.match(created[adaptiveBefore].name,/Adaptive/);
 reset();result=await methods.resampleSelectedSpline('adaptive',8,.25,'local','continuous',75);
 assert(result.ok,result.error);assert.equal(result.cornerAngleDegrees,75);
 reset();const beforeBadAngle=created.length;
 result=await methods.resampleSelectedSpline('adaptive',8,.25,'local','continuous',181);
 assert(!result.ok);assert.equal(created.length,beforeBadAngle);
 for(const invalid of [null,[0,0,4],[0,1,5],[0,4]]){
   reset();adaptiveOverride=invalid;adaptiveBefore=created.length;adaptiveSnaps=snapshotCount;
   result=await methods.resampleSelectedSpline('adaptive',8,.25,'world','continuous');
   assert(!result.ok);assert.equal(created.length,adaptiveBefore);assert.equal(snapshotCount,adaptiveSnaps);
 }
 reset();adaptiveBefore=created.length;
 for(const [cap,mode] of [[8,'sampled'],[2,'continuous'],[129,'continuous']]){
   result=await methods.resampleSelectedSpline('adaptive',cap,.25,'local',mode);assert(!result.ok);
   assert.equal(created.length,adaptiveBefore);
 }
 reset();readbackOverride={ok:false,error:'Adaptive readback failed'};
 const rollbackBefore=removed.length;adaptiveSnaps=snapshotCount;
 result=await methods.resampleSelectedSpline('adaptive',8,.25,'local','continuous');
 assert(!result.ok);assert.equal(removed.length,rollbackBefore+1);assert.equal(snapshotCount,adaptiveSnaps);
 const inspector=require('../dist/contributions/inspector/Container');
 assert(inspector.template.includes('spl-resample-create'));
 assert(inspector.template.includes('spl-resample-tolerance'));
 assert(inspector.template.includes('spl-resample-error-mode'));
 assert(inspector.template.includes('Continuous (Scene readback)'));
 assert(inspector.template.includes('Adaptive (fit to tolerance)'));
 assert(inspector.template.includes('Adaptive corner angle'));
 const {validateAdaptiveCopyWork}=require('../src/SplineTopologyCopyPolicy');
 for(const bad of [{...adaptiveWork,removedKnots:2},{...adaptiveWork,refinementAttempts:33},{...adaptiveWork,refinementLimited:'false'},{...adaptiveWork,witnessPositionSplits:1},{...adaptiveWork,protectedCorners:129}])assert.throws(()=>validateAdaptiveCopyWork(bad),/work evidence/);
 assert(require('../package.json').contributions.messages['resample-selected-spline']);

 // Scene script fingerprint guards hierarchy reorder, World transform,
 // parent change and source geometry mutation.
 const scene={uuid:'scene',children:[],components:[],parent:null};
 const rootNode={uuid:'root-src',name:'Test Spline',parent:scene,children:[],
  components:[],isValid:true,position:v(1,2,3),rotation:{x:0,y:0,z:0,w:1},
  scale:v(2,1,1),worldMatrix:{
   m00:2,m01:0,m02:0,m03:0,m04:0,m05:1,m06:0,m07:0,
   m08:0,m09:0,m10:1,m11:0,m12:1,m13:2,m14:3,m15:1},
 };
 scene.children=[rootNode];
 let revision='v1';
 const knotNodes=[0,1,2].map(i=>({uuid:'k'+i,name:'Keep '+i,parent:rootNode,
  children:[],components:[],position:v(i),isValid:true,
  rotation:{x:0,y:0,z:0,w:1}}));
 for(const n of knotNodes)n.components=[{kind:'Splines.SplineKnot',node:n,enabled:true,
  tension:.42,tangentsInKnotSpace:false,editTangentHandles:false}];
 rootNode.children=knotNodes;
 let sceneOptions,sceneMetric;
 const comp={kind:'Splines.SplineContainer',node:rootNode,enabled:true,
  dimension:0,closed:false,reversed:false,samplesPerCurve:32,
  ...appearance,gizmoColor:{...appearance.gizmoColor},
  get knots(){return rootNode.children.map(k=>k.components[0]);},
  getRevision:()=>revision,
  verifyTopologyCopyReadback:(target,tolerance,matrix,indices,boundaries,angle)=>{assert.equal(target,copyComp);if(boundaries){assert.deepEqual(boundaries,[0,1,4]);assert.equal(angle,45);}return proof;},
  createAdaptiveResamplePlan:opts=>{sceneOptions=opts;return makePlan({...opts,mode:'adaptive',errorMode:'continuous'});},
  createResamplePlan:(opts,metric)=>{sceneOptions=opts;sceneMetric=metric;return makePlan(opts);},
  createSimplifyPlan:(opts,metric)=>{sceneOptions=opts;sceneMetric=metric;return {...makePlan({...opts,mode:'simplify'}),
    sourceIndices:[0,1,2]};},
 };
 rootNode.components=[comp];
 const copyNode={...rootNode,uuid:'copy-src',name:'Copy',worldMatrix:{...rootNode.worldMatrix},children:[],components:[]};
 const copyKnots=knotNodes.map((n,i)=>({...n,uuid:'copy-k'+i,parent:copyNode,children:[],components:[]}));
 for(const n of copyKnots)n.components=[{...knotNodes[0].components[0],node:n}];
 copyNode.children=copyKnots;
 const copyComp={...comp,node:copyNode,get knots(){return copyNode.children.map(n=>n.components[0]);},getRevision:()=> 'copy-rev'};
 copyNode.components=[copyComp];scene.children.push(copyNode);
 const originalLoad=Module._load;
 Module._load=function(name,...args){
  if(name==='cc')return {director:{getScene:()=>scene},js:{getClassName:c=>c.kind}};
  return originalLoad.call(this,name,...args);
 };
 try{
  const sceneMethods=require('../src/scene.js').methods;
  let plan=sceneMethods.queryResamplePlan('root-src',{mode:'count',target:3,tolerance:.1,space:'world'});
  assert(plan.ok,plan.error);
  assert(sceneMethods.queryResampleValid('root-src',plan.revision).ok);
  assert.deepEqual(plan.containerAppearance,appearance);
  rootNode.worldMatrix.m04=-3;rootNode.worldMatrix.m01=4;
  const continuousWorld=sceneMethods.queryResamplePlan('root-src',{mode:'count',target:3,tolerance:.1,space:'world',errorMode:'continuous',worldLinear:Array(9).fill(999)});
  assert(continuousWorld.ok,continuousWorld.error);
  assert.deepEqual(sceneOptions.worldLinear,[2,-3,0,4,1,0,0,0,1]);
  assert.equal(sceneMetric,undefined);assert.equal(continuousWorld.sourceCount,3);
  assert.equal(continuousWorld.proofStage,'planned-controls');
  assert(sceneMethods.queryResampleValid('root-src',continuousWorld.revision).ok);
  rootNode.worldMatrix.m04=0;rootNode.worldMatrix.m01=0;
  assert(!sceneMethods.queryResampleValid('root-src',continuousWorld.revision).ok);
  rootNode.worldMatrix.m03=.01;
  assert(!sceneMethods.queryResamplePlan('root-src',{mode:'count',target:3,tolerance:.1,space:'world',errorMode:'continuous'}).ok);
  rootNode.worldMatrix.m03=0;
  proofOverride=null;
  assert(!sceneMethods.queryResamplePlan('root-src',{mode:'count',target:3,tolerance:.1,space:'local',errorMode:'continuous'}).ok);
  proofOverride=undefined;
  const continuousLocal=sceneMethods.queryResamplePlan('root-src',{mode:'simplify',target:0,tolerance:.1,space:'local',errorMode:'continuous'});
  assert(continuousLocal.ok,continuousLocal.error);assert.equal(sceneOptions.worldLinear,undefined);assert.equal(sceneMetric,undefined);
  const readOpts={mode:'count',space:'world',tolerance:.1,knotUuids:copyKnots.map(n=>n.uuid)};
  const verified=sceneMethods.queryTopologyCopyReadback('root-src','copy-src',plan.revision,readOpts);
  assert(verified.ok,verified.error);assert.equal(verified.proofStage,'scene-readback');
  const adaptivePlan=sceneMethods.queryResamplePlan('root-src',{mode:'adaptive',target:8,tolerance:.1,space:'world',errorMode:'continuous',worldLinear:Array(9).fill(999),maxFits:999});
  assert(adaptivePlan.ok,adaptivePlan.error);assert.equal(sceneOptions.maxKnots,8);
  assert.deepEqual(sceneOptions.worldLinear,[2,0,0,0,1,0,0,0,1]);assert.equal(sceneOptions.maxFits,undefined);
  assert(!sceneMethods.queryResamplePlan('root-src',{mode:'adaptive',target:8,tolerance:.1}).ok);
  assert(!sceneMethods.queryResamplePlan('root-src',{mode:'adaptive',target:2,tolerance:.1,errorMode:'continuous'}).ok);
  assert(sceneMethods.queryTopologyCopyReadback('root-src','copy-src',adaptivePlan.revision,{...readOpts,mode:'adaptive',adaptiveBoundaries:[0,1,4]}).ok);
  assert(!sceneMethods.queryTopologyCopyReadback('root-src','copy-src',adaptivePlan.revision,{...readOpts,mode:'adaptive'}).ok);
  assert(!sceneMethods.queryTopologyCopyReadback('root-src','copy-src',adaptivePlan.revision,{...readOpts,adaptiveBoundaries:[0,1,4]}).ok);
  copyNode.worldMatrix.m12++;
  assert(!sceneMethods.queryTopologyCopyReadback('root-src','copy-src',plan.revision,readOpts).ok);
  copyNode.worldMatrix.m12--;
  assert(!sceneMethods.queryTopologyCopyReadback('root-src','copy-src',plan.revision,{...readOpts,knotUuids:readOpts.knotUuids.slice().reverse()}).ok);
  assert(!sceneMethods.queryTopologyCopyReadback('root-src','root-src',plan.revision,readOpts).ok);
  comp.showGizmos=true;
  assert(!sceneMethods.queryResampleValid('root-src',plan.revision).ok,
    'Changing appearance must invalidate pending copy');
  comp.showGizmos=false;
  const attached={uuid:'original-handle',isValid:true,parent:knotNodes[1],position:v(2,3)};
  knotNodes[1].components[0].tangentOutHandle=attached;
  let simplify=sceneMethods.queryResamplePlan('root-src',
    {mode:'simplify',target:0,tolerance:.1,space:'local'});
  assert(simplify.ok,simplify.error);
  assert.equal(simplify.retainedKnots[1].name,'Keep 1');
  assert.equal(simplify.retainedKnots[1].handleOut,true);
  assert.deepEqual(simplify.containerAppearance,appearance);
  comp.reversed=true;
  const reversed=sceneMethods.queryResamplePlan('root-src',{mode:'simplify',
    target:0,tolerance:.1,space:'local'});
  assert(reversed.ok,reversed.error);
  assert.equal(reversed.retainedKnots[1].handleIn,true,
    'Reversed spline must move original Out handle to new In');
  assert.equal(reversed.retainedKnots[1].handleOut,false);
  comp.reversed=false;
  assert(!sceneMethods.queryResampleValid('root-src',reversed.revision).ok,
    'Reversed flag invalidates copy after returning to normal');

  assert.equal(simplify.retainedKnots[1].tension,.42);
  assert(!JSON.stringify(simplify.retainedKnots).includes('original-handle'),
    'Never leak old Scene Node identifiers to new planner payload');
  assert(sceneMethods.queryResampleValid('root-src',simplify.revision).ok);
  attached.position.x++;
  assert(!sceneMethods.queryResampleValid('root-src',simplify.revision).ok,
    'Handle movement invalidates pending Simplify copy');
  attached.position.x--;
  attached.parent=rootNode;
  assert(!sceneMethods.queryResamplePlan('root-src',{mode:'simplify',tolerance:.1}).ok,
    'Foreign handle references must fail before generating nodes');
  attached.parent=knotNodes[1];
  const oldColor=comp.gizmoColor.r;
  comp.gizmoColor.r=NaN;
  assert(!sceneMethods.queryResamplePlan('root-src',{mode:'simplify',tolerance:.1}).ok,
    'Invalid Color fails before creating Editor nodes');
  comp.gizmoColor.r=oldColor;
  rootNode.name='renamed';
  assert(!sceneMethods.queryResampleValid('root-src',plan.revision).ok,
    'Root name is part of structural copy fingerprint');
  rootNode.name='Test Spline';
  rootNode.scale.x=3;
  assert(!sceneMethods.queryResampleValid('root-src',plan.revision).ok);
  rootNode.scale.x=2;
  rootNode.children.reverse();
  assert(!sceneMethods.queryResampleValid('root-src',plan.revision).ok);
  rootNode.children.reverse();
  revision='v2';
  assert(!sceneMethods.queryResampleValid('root-src',plan.revision).ok);
  revision='v1';
  rootNode.worldMatrix.m00=0;
  assert(!sceneMethods.queryResampleValid('root-src',plan.revision).ok);
  assert(!sceneMethods.queryResamplePlan('missing',{mode:'count'}).ok);
 }finally{Module._load=originalLoad;}

 console.log('RESAMPLE EDITOR PASS: independent tangent handles and Knot metadata, one snapshot, cleanup, stale metadata/Scene guards, source immutability.');
})().catch(e=>{console.error(e);process.exitCode=1;});
