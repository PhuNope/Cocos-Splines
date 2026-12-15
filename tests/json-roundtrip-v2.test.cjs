'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {FORMAT,VERSION,MAX_KNOTS,parseSplineJSON,serializeSplineJSON}=
    require('../src/SplineJsonInterop');
const V=(x,y,z)=>({x,y,z});
const identity={position:V(1,2,3),rotation:{x:0,y:0,z:0,w:1},scale:V(2,1,-1)};
const scene={dimension:0,closed:true,reversed:true,samplesPerCurve:48,localTransform:identity,
    knots:[
        {position:V(0,0,0),tangentIn:V(-2,-1,0),tangentOut:V(2,1,0)},
        {position:V(6,3,-1),tangentIn:V(-2,0,1),tangentOut:V(1,0,2)},
        {position:V(6,5,4),tangentIn:V(0,-1,-1),tangentOut:V(0,2,0)},
    ]};
const text=serializeSplineJSON(scene);
const round=parseSplineJSON(text);
assert.equal(round.format,FORMAT);assert.equal(round.version,VERSION);
assert.equal(round.space,'container-local');
assert.equal(round.dimension,0);assert.equal(round.closed,true);assert.equal(round.reversed,true);
assert.equal(round.samplesPerCurve,48);
assert.deepEqual(round.localTransform.position,[1,2,3]);
assert.deepEqual(round.localTransform.rotation,[0,0,0,1]);
assert.deepEqual(round.localTransform.scale,[2,1,-1]);
assert.deepEqual(round.knots[2].position,[6,5,4]);
const cubic=(knots,i,u)=>{
  const a=knots[i],b=knots[(i+1)%knots.length],s=1-u;
  return ['x','y','z'].map((axis,j)=>{
    const v=x=>Array.isArray(x)?x[j]:x[axis];
    const a0=v(a.position),a1=a0+v(a.tangentOut),
      b0=v(b.position),b1=b0+v(b.tangentIn);
    return s*s*s*a0+3*s*s*u*a1+3*s*u*u*b1+u*u*u*b0;
  });
};
for(let i=0;i<3;i++)for(const u of [0,.1,.25,.5,.75,.9,1]){
  const before=cubic(scene.knots,i,u),after=cubic(round.knots,i,u);
  for(let j=0;j<3;j++)assert(Math.abs(before[j]-after[j])<1e-9,'Bezier control points must round-trip exactly');
}
for(const dimension of [1,2]){
  const axis=dimension===1?'z':'y';
  const input={...scene,dimension,knots:scene.knots.map(k=>({
    position:{...k.position,[axis]:0},tangentIn:{...k.tangentIn,[axis]:0},
    tangentOut:{...k.tangentOut,[axis]:0}
  }))};
  assert.equal(parseSplineJSON(serializeSplineJSON(input)).dimension,dimension);
}
const mutate=(fn)=>{const obj=JSON.parse(text);fn(obj);return JSON.stringify(obj);};
const bad=[
  mutate(x=>x.version=2),
  mutate(x=>x.format='curvy-spline'),
  mutate(x=>x.space='world'),
  mutate(x=>x.closed='true'),
  mutate(x=>x.reversed=null),
  mutate(x=>x.dimension=3),
  mutate(x=>x.samplesPerCurve=2),
  mutate(x=>x.localTransform.rotation=[0,0,0,0]),
  mutate(x=>x.localTransform.position=[1,2]),
  mutate(x=>x.knots[0].tangentOut[0]=1e99),
  mutate(x=>x.knots=[]),
  mutate(x=>x.knots=Array.from({length:MAX_KNOTS+1},()=>x.knots[0])),
  mutate(x=>{x.dimension=1;x.knots[0].position[2]=1;}),
  mutate(x=>{x.dimension=2;x.knots[1].tangentIn[1]=.01;}),
  '{not json}', '[]', '{}', ' '.repeat(200001)
];
for(const invalid of bad)assert.throws(()=>parseSplineJSON(invalid),'Reject malformed JSON model');
assert.throws(()=>serializeSplineJSON({...scene,knots:[scene.knots[0]]}));
assert.throws(()=>serializeSplineJSON({...scene,knots:[{...scene.knots[0],position:V(NaN,0,0)},...scene.knots.slice(1)]}));
// Separate authoring schema: raw fields, Knot transforms, optional direct
// handles and independent resolved cubic witness.
const {AUTHORING_FORMAT,parseSplineAuthoringJSON,serializeSplineAuthoringJSON,captureSplineAuthoring,assertAuthoringParity}=require('../src/SplineJsonInterop');
const nodeTransform={position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]};
const author={format:AUTHORING_FORMAT,version:1,space:'container-local',dimension:0,closed:true,reversed:true,samplesPerCurve:48,
 localTransform:round.localTransform,knots:round.knots.map((r,i)=>({
   localTransform:{...nodeTransform,position:r.position,rotation:i===1?[0,0,Math.SQRT1_2,Math.SQRT1_2]:[0,0,0,1]},
   mode:[0,3,4][i],tension:.25+i*.1,tangentsInKnotSpace:i===1,
   tangentIn:[-1,i,0],tangentOut:[2,0,i],editTangentHandles:i===1,
   handleIn:i===1?{...nodeTransform,position:[-2,0,0]}:null,
   handleOut:i===1?{...nodeTransform,position:[2,1,0],scale:[2,1,1]}:null,
   resolved:r
 }))};
const authorText=serializeSplineAuthoringJSON(author);
assert.deepEqual(parseSplineAuthoringJSON(authorText),author);
assert.throws(()=>parseSplineJSON(authorText));
assert.throws(()=>parseSplineAuthoringJSON(text));
const authorMutate=fn=>{const copy=JSON.parse(authorText);fn(copy);return JSON.stringify(copy);};
for(const bad of [authorMutate(x=>x.knots[0].mode=5),authorMutate(x=>x.knots[0].tension=-1),
 authorMutate(x=>x.knots[0].localTransform.rotation=[0,0,0,0]),authorMutate(x=>x.knots[0].handleIn='source-uuid'),
 authorMutate(x=>x.knots[1].handleIn.uuid='source-uuid'),authorMutate(x=>x.knots[0].components=[]),
 authorMutate(x=>x.knots[0].editTangentHandles='true'),authorMutate(x=>x.dimension=1)])
 assert.throws(()=>parseSplineAuthoringJSON(bad));
const nearAuthor=JSON.parse(authorText);nearAuthor.knots[1].localTransform.rotation=nearAuthor.knots[1].localTransform.rotation.map(x=>-x);
nearAuthor.knots[1].resolved.tangentIn[0]+=1e-7;
assert.equal(assertAuthoringParity(author,nearAuthor),true);
nearAuthor.knots[1].resolved.tangentIn[0]+=1;
assert.throws(()=>assertAuthoringParity(author,nearAuthor),/resolved.tangentIn/);
const asVec=v=>V(...v),asTransform=t=>({position:asVec(t.position),rotation:{...asVec(t.rotation),w:t.rotation[3]},scale:asVec(t.scale)});
const root={...asTransform(author.localTransform),children:[],components:[]};
const authoredSpline={kind:'Splines.SplineContainer',dimension:0,closed:true,reversed:true,samplesPerCurve:48,
 getRevision:()=> 'stable',getNaturalResolvedKnots:()=>scene.knots};
root.components=[authoredSpline];
for(const k of author.knots){
 const node={...asTransform(k.localTransform),parent:root,children:[],components:[]};
 const component={kind:'Splines.SplineKnot',mode:k.mode,tension:k.tension,tangentsInKnotSpace:k.tangentsInKnotSpace,
  tangentIn:asVec(k.tangentIn),tangentOut:asVec(k.tangentOut),editTangentHandles:k.editTangentHandles};
 for(const [key,field] of [['handleIn','tangentInHandle'],['handleOut','tangentOutHandle']]){
  component[field]=k[key]?{...asTransform(k[key]),parent:node}:null;
  if(component[field])node.children.push(component[field]);
 }
 node.components=[component];root.children.push(node);
}
assert.deepEqual(captureSplineAuthoring(root,c=>c.kind),author);
root.children[0].components[0].enabled=false;assert.throws(()=>captureSplineAuthoring(root,c=>c.kind),/Disabled/);
delete root.children[0].components[0].enabled;
const knotWithHandles=root.children[1].components[0],savedHandle=knotWithHandles.tangentOutHandle;
knotWithHandles.tangentOutHandle=knotWithHandles.tangentInHandle;assert.throws(()=>captureSplineAuthoring(root,c=>c.kind),/Shared/);
knotWithHandles.tangentOutHandle=savedHandle;
const {AUTHORING_GROUP_FORMAT,parseSplineAuthoringGroupJSON,serializeSplineAuthoringGroupJSON,
 captureSplineAuthoringGroup,assertAuthoringGroupParity,groupAuthoringStats}=require('../src/SplineJsonInterop');
const leaf=(name)=>({name,kind:'spline',authoring:author,children:[]});
const groupModel={format:AUTHORING_GROUP_FORMAT,version:1,space:'parent-local',roots:[
 {name:'Roads',kind:'group',localTransform:{...nodeTransform,position:[10,0,0]},children:[leaf('Main'),leaf('Side')]}]};
const groupText=serializeSplineAuthoringGroupJSON(groupModel);
assert.deepEqual(parseSplineAuthoringGroupJSON(groupText),groupModel);
assert.deepEqual(groupAuthoringStats(groupModel),{nodes:3,splines:2,knots:6});
assert.equal(assertAuthoringGroupParity(groupModel,JSON.parse(groupText)),true);
const wrongGroup=JSON.parse(groupText);wrongGroup.roots[0].children.reverse();
assert.throws(()=>assertAuthoringGroupParity(groupModel,wrongGroup),/group readback mismatch/);
const mutateGroup=fn=>{const g=JSON.parse(groupText);fn(g);return JSON.stringify(g);};
for(const bad of [mutateGroup(g=>g.roots[0].children=[]),mutateGroup(g=>g.roots[0].uuid='source'),
 mutateGroup(g=>g.roots[0].children=Array(33).fill(leaf('X'))),
 mutateGroup(g=>g.roots[0].name=''),mutateGroup(g=>g.roots[0].localTransform.rotation=[0,0,0,0]),
 mutateGroup(g=>{let n=leaf('X');for(let i=0;i<17;i++)n={name:'G',kind:'group',localTransform:nodeTransform,children:[n]};g.roots=[n];})])
 assert.throws(()=>parseSplineAuthoringGroupJSON(bad));
const parentNode={children:[]},groupNode={...asTransform(groupModel.roots[0].localTransform),name:'Roads',uuid:'G',parent:parentNode,components:[],children:[]};
parentNode.children=[groupNode];
root.name='Main';root.uuid='A';root.parent=groupNode;
const otherRoot={...root,name:'Side',uuid:'B',parent:groupNode,children:root.children}; // separate source copy for mock below
// Duplicate the authored fixture using structured clone-free object construction.
otherRoot.children=root.children.map(n=>{const c={...n,parent:otherRoot,children:[],components:[]};const k={...n.components[0]};
 for(const field of ['tangentInHandle','tangentOutHandle'])if(k[field]){k[field]={...k[field],parent:c};c.children.push(k[field]);}
 c.components=[k];return c;});
groupNode.children=[root,otherRoot,{name:'Unrelated',components:[],children:[],parent:groupNode}];
const resolveGroup=id=>({G:groupNode,A:root,B:otherRoot})[id];
assert.deepEqual(captureSplineAuthoringGroup(['G'],resolveGroup,c=>c.kind),groupModel);
assert.deepEqual(captureSplineAuthoringGroup(['B','A'],resolveGroup,c=>c.kind).roots.map(n=>n.name),['Main','Side']);
assert.throws(()=>captureSplineAuthoringGroup(['G','A'],resolveGroup,c=>c.kind),/same parent/);
// V2 is opt-in; v1 remains exactly unchanged. Scalar component records
// may retain a direct child of a spline even if it has no spline itself.
const {parsePortableComponents,portableComponentFields}=require('../src/SplineJsonInterop');
const monitor={type:'Splines.SplineLengthMonitor',enabled:false,settings:{threshold:20,tolerance:.002,autoCheck:false}};
const modifier={type:'Splines.SplineModifiers',enabled:true,settings:{interpolation:1,showGizmos:true,gizmoSamples:32,showOffsetGizmos:true,showWidthGizmos:true,gizmoBaseWidth:2,showKeyGizmos:true,showFrameGizmos:false}};
const noise={type:'Splines.SplineNoise',enabled:true,settings:{seed:-123}};
const speed={type:'Splines.SplineSpeedProfile',enabled:true,settings:{interpolation:2,acceleration:3,deceleration:4,zoneLookaheadDistance:12,showGizmos:false,gizmoReverse:false,gizmoSamples:48,gizmoMarkerSize:.12}};
assert.deepEqual(parsePortableComponents([monitor,modifier,noise,speed]),[monitor,modifier,noise,speed]);
for(const bad of [[{...monitor,type:'cc.Camera'}],[monitor,monitor],[{...monitor,settings:{...monitor.settings,spline:'uuid'}}],[{...noise,settings:{seed:1.5}}],[{...speed,settings:{...speed.settings,gizmoSamples:97}}]])assert.throws(()=>parsePortableComponents(bad));
const monitorComp={kind:monitor.type,enabled:false,spline:null,...monitor.settings,onChanged:[],onGrowing:[],onShrinking:[],onCrossAbove:[],onCrossBelow:[]};
const childConfig={...asTransform(nodeTransform),name:'Noise',parent:root,children:[],components:[{kind:noise.type,enabled:true,spline:null,seed:-123,layers:[]}]};
root.components=[...root.components,monitorComp];root.children.push(childConfig);
for(let v=2;v<=29;v++){
 monitorComp.hysteresis=0;
 const expected=capturePortableComponentsForHysteresis(monitorComp,v);
 delete monitorComp.hysteresis;
 assert.deepEqual(capturePortableComponentsForHysteresis(monitorComp,v),expected);
 for(const bad of [1,-1,NaN,Infinity,null]){
  monitorComp.hysteresis=bad;
  assert.throws(()=>capturePortableComponentsForHysteresis(monitorComp,v),/requires zero hysteresis/);
 }
 delete monitorComp.hysteresis;
}
for(let v=2;v<=29;v++){
 monitorComp.thresholds=[];const expected=capturePortableComponentsForHysteresis(monitorComp,v);
 delete monitorComp.thresholds;assert.deepEqual(capturePortableComponentsForHysteresis(monitorComp,v),expected);
 for(const bad of [[{id:'extra',threshold:2}],null,{}]){
  monitorComp.thresholds=bad;assert.throws(()=>capturePortableComponentsForHysteresis(monitorComp,v),/requires empty additional thresholds/);
 }
 delete monitorComp.thresholds;
}
function capturePortableComponentsForHysteresis(c,v){return require('../src/SplineJsonInterop').capturePortableComponents({components:[c]},x=>x.kind,v);}
const groupV2=captureSplineAuthoringGroup(['G'],resolveGroup,c=>c.kind,true);
const groupV2Text=serializeSplineAuthoringGroupJSON(groupV2);
assert.equal(groupV2.version,2);assert.deepEqual(groupAuthoringStats(groupV2),{nodes:4,splines:2,knots:6,components:2});
assert.deepEqual(groupV2.roots[0].children[0].components,[monitor]);
const {capturePortableComponents}=require('../src/SplineJsonInterop');
// Existing portable schemas retain their exact Local-only field layout.
// Reject World rather than exporting a misleading Local reconstruction.
for(let v=2;v<=28;v++){
 const expected={...monitor,...(v>=3?{arrays:{}}:{}),...(v>=4?{splineIndex:null}:{})};
 assert.deepEqual(capturePortableComponents({components:[monitorComp]},c=>c.kind,v),[expected]);
 monitorComp.lengthSpace=0;
 assert.deepEqual(capturePortableComponents({components:[monitorComp]},c=>c.kind,v),[expected]);
 assert(!portableComponentFields(monitor.type,v).some(f=>f.key==='lengthSpace'));
 monitorComp.lengthSpace=1;
 assert.throws(()=>capturePortableComponents({components:[monitorComp]},c=>c.kind,v),/requires Local lengthSpace/);
 assert.throws(()=>parsePortableComponents([{...expected,settings:{...monitor.settings,lengthSpace:1}}],v));
 monitorComp.lengthSpace=99;
 assert.throws(()=>capturePortableComponents({components:[monitorComp]},c=>c.kind,v),/requires Local lengthSpace/);
 delete monitorComp.lengthSpace;
}
monitorComp.lengthSpace=1;
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,c=>c.kind,true),/requires Local lengthSpace/);
delete monitorComp.lengthSpace;
assert.deepEqual(groupV2.roots[0].children[0].children[0].components,[noise]);
assert.deepEqual(captureSplineAuthoringGroup(['G'],resolveGroup,c=>c.kind),groupModel);
assert.equal(assertAuthoringGroupParity(groupV2,JSON.parse(groupV2Text)),true);
const altered=JSON.parse(groupV2Text);altered.roots[0].children[0].components[0].settings.threshold=21;
assert.throws(()=>assertAuthoringGroupParity(groupV2,altered),/Portable component readback mismatch/);
monitorComp.spline={};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,c=>c.kind,true),/explicit spline reference/);monitorComp.spline=null;
childConfig.components[0].layers=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,c=>c.kind,true),/must be empty/);childConfig.components[0].layers=[];
// V3 typed array records, preserving source order and actual value classes.
const {parsePortableArrays,restorePortableArrays}=require('../src/SplineJsonInterop');
class FakeVec3{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}}
class ModifierKey{constructor(){Object.assign(this,{kind:'Splines.SplineModifierKey',progress:0,offset:new FakeVec3(),scale:new FakeVec3(1,1,1),width:1,speed:1,roll:0});}}
class NoiseLayer{constructor(){Object.assign(this,{kind:'Splines.SplineNoiseLayer',enabled:true,frequency:4,octaves:3,persistence:.5,phase:0,seed:0,amplitude:new FakeVec3(),fadeEnds:.1});}}
class SpeedKey{constructor(){Object.assign(this,{kind:'Splines.SplineSpeedProfileKey',progress:0,multiplier:1});}}
class SpeedZone{constructor(){Object.assign(this,{kind:'Splines.SplineSpeedProfileZone',start:0,end:1,maxMultiplier:1});}}
const constructors={'Splines.SplineModifierKey':ModifierKey,'Splines.SplineNoiseLayer':NoiseLayer,'Splines.SplineSpeedProfileKey':SpeedKey,'Splines.SplineSpeedProfileZone':SpeedZone};
const fakeCC={Vec3:FakeVec3,js:{getClassByName:name=>constructors[name]}},classOfRecord=c=>c.kind;
const modArrays={keys:[{progress:.8,offset:[1,2,3],scale:[2,1,-1],width:1.5,speed:.8,roll:30},{progress:.2,offset:[0,1,0],scale:[1,1,1],width:1,speed:2,roll:0}]};
const noiseArrays={layers:[{enabled:true,frequency:7,octaves:4,persistence:.6,phase:-2,seed:2147483647,amplitude:[1,2,0],fadeEnds:.15}]};
const speedArrays={keys:[{progress:1,multiplier:2},{progress:0,multiplier:.5}],zones:[{start:.8,end:.2,maxMultiplier:.4}]};
const typedModifier={kind:modifier.type,enabled:true,spline:null,...modifier.settings,keys:[]};
const typedNoise=childConfig.components[0];
const typedSpeed={kind:speed.type,enabled:true,spline:null,...speed.settings,keys:[],zones:[]};
root.components.push(typedModifier,typedSpeed);
assert(restorePortableArrays(root,modifier.type,modArrays,fakeCC,classOfRecord));
assert(restorePortableArrays(childConfig,noise.type,noiseArrays,fakeCC,classOfRecord));
assert(restorePortableArrays(root,speed.type,speedArrays,fakeCC,classOfRecord));
assert(typedModifier.keys[0] instanceof ModifierKey);assert(typedModifier.keys[0].offset instanceof FakeVec3);
assert(typedNoise.layers[0] instanceof NoiseLayer);assert(typedSpeed.zones[0] instanceof SpeedZone);
assert.throws(()=>restorePortableArrays(root,modifier.type,modArrays,fakeCC,classOfRecord),/empty new/);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,true),/must be empty/);
const groupV3=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,3);
const groupV3Text=serializeSplineAuthoringGroupJSON(groupV3);
assert.equal(groupV3.version,3);assert.equal(groupAuthoringStats(groupV3).components,4);
assert.deepEqual(groupV3.roots[0].children[0].components[1].arrays,modArrays);
assert.deepEqual(groupV3.roots[0].children[0].components[2].arrays,speedArrays);
assert.deepEqual(groupV3.roots[0].children[0].children[0].components[0].arrays,noiseArrays);
assert.equal(assertAuthoringGroupParity(groupV3,JSON.parse(groupV3Text)),true);
const wrongTyped=JSON.parse(groupV3Text);wrongTyped.roots[0].children[0].children[0].components[0].arrays.layers[0].seed--;
assert.throws(()=>assertAuthoringGroupParity(groupV3,wrongTyped),/typed array readback mismatch/);
for(const [type,bad] of [[modifier.type,{keys:[{...modArrays.keys[0],offset:[1,2]}]}],[modifier.type,{keys:Array(129).fill(modArrays.keys[0])}],
 [noise.type,{layers:[{...noiseArrays.layers[0],frequency:65}]}],[noise.type,{layers:[{...noiseArrays.layers[0],seed:-2147483648}]}],
 [speed.type,{keys:[speedArrays.keys[0],speedArrays.keys[0]],zones:[]}],[speed.type,{keys:[],zones:[{start:.5,end:.5,maxMultiplier:1}]}],
 [speed.type,{keys:[],zones:[],arbitrary:[]}],[monitor.type,{onChanged:[{}]}]])
 assert.throws(()=>parsePortableArrays(type,bad));
const emptyTyped={components:[{...typedSpeed,keys:[],zones:[]}]};
assert.throws(()=>restorePortableArrays(emptyTyped,speed.type,speedArrays,{...fakeCC,js:{getClassByName:n=>n==='Splines.SplineSpeedProfileZone'?null:constructors[n]}},classOfRecord),/unavailable/);
assert.equal(emptyTyped.components[0].keys.length,0);assert.equal(emptyTyped.components[0].zones.length,0);
// V4 uses pre-order spline indices, never node names or UUIDs.
const {restorePortableSplineReference}=require('../src/SplineJsonInterop');
otherRoot.components=[{...otherRoot.components[0]}];
const mainSpline=root.components[0],sideSpline=otherRoot.components[0];
monitorComp.spline=sideSpline;typedNoise.spline=mainSpline;typedSpeed.spline=sideSpline;
const groupV4=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,4);
const groupV4Text=serializeSplineAuthoringGroupJSON(groupV4);
const mainV4=groupV4.roots[0].children[0];
assert.equal(mainV4.components[0].splineIndex,1);
assert.equal(mainV4.components[1].splineIndex,null);
assert.equal(mainV4.components[2].splineIndex,1);
assert.equal(mainV4.children[0].components[0].splineIndex,0);
assert.equal(assertAuthoringGroupParity(groupV4,JSON.parse(groupV4Text)),true);
for(const value of [-1,2,1.5,'1',undefined]){
 const bad=JSON.parse(groupV4Text);bad.roots[0].children[0].components[0].splineIndex=value;
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const wrongRef=JSON.parse(groupV4Text);wrongRef.roots[0].children[0].components[0].splineIndex=0;
assert.throws(()=>assertAuthoringGroupParity(groupV4,wrongRef),/Portable component readback mismatch/);
assert.throws(()=>captureSplineAuthoringGroup(['A'],resolveGroup,classOfRecord,4),/outside/);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,3),/explicit spline reference/);
const newMonitor={...monitorComp,spline:null},newTarget={...sideSpline};
assert(restorePortableSplineReference({components:[newMonitor]},{components:[newTarget]},monitor.type,classOfRecord));
assert.equal(newMonitor.spline,newTarget);assert.notEqual(newMonitor.spline,sideSpline);
assert.throws(()=>restorePortableSplineReference({components:[newMonitor]},{components:[mainSpline]},monitor.type,classOfRecord),/empty spline field/);
assert.throws(()=>restorePortableSplineReference({components:[{...newMonitor,spline:null}]},{components:[]},monitor.type,classOfRecord),/enabled target spline/);
monitorComp.spline=null;typedNoise.spline=null;typedSpeed.spline=null;
// V5 event authoring: no EventHandler objects, runtime histories or UUIDs.
class EventMarker{constructor(){Object.assign(this,{kind:'Splines.SplineEventMarker',id:'event',enabled:true,positionMode:0,progress:.5,distance:0,direction:0,repeat:0,fireOnStart:false,fireOnLoopEntry:false,fireOnJunctionEntry:false,onCross:[]});}}
constructors['Splines.SplineEventMarker']=EventMarker;
const triggerType='Splines.SplineTrigger',trackType='Splines.SplineEventTrack';
const triggerComp={kind:triggerType,enabled:false,spline:sideSpline,positionMode:2,progress:.8,distance:1,direction:2,workOnce:true,oncePerFollower:false,onCross:[]};
const marker1=Object.assign(new EventMarker(),{id:'arrive',fireOnJunctionEntry:true,repeat:2});
const marker2=Object.assign(new EventMarker(),{id:'leave',positionMode:1,distance:2,enabled:false,direction:1,fireOnStart:true,fireOnLoopEntry:true});
const trackComp={kind:trackType,enabled:true,spline:mainSpline,showGizmos:true,gizmoMarkerSize:.25,markers:[marker1,marker2],onCross:[]};
root.components.push(triggerComp);childConfig.components.push(trackComp);
const groupV5=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,5),groupV5Text=serializeSplineAuthoringGroupJSON(groupV5);
const mainV5=groupV5.roots[0].children[0],triggerV5=mainV5.components.at(-1),trackV5=mainV5.children[0].components.at(-1);
assert.equal(groupV5.version,5);assert.equal(groupAuthoringStats(groupV5).components,6);
assert.equal(triggerV5.splineIndex,1);assert.equal(triggerV5.enabled,false);assert.equal(triggerV5.settings.direction,2);
assert.equal(trackV5.splineIndex,0);assert.equal(trackV5.arrays.markers[1].id,'leave');
assert.equal(trackV5.arrays.markers[0].fireOnJunctionEntry,true);
assert(!Object.hasOwn(trackV5.arrays.markers[0],'onCross'));
assert.equal(assertAuthoringGroupParity(groupV5,JSON.parse(groupV5Text)),true);
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,3)),groupV3Text);
assert.equal(groupAuthoringStats(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,4)).components,4);
const badVersion=JSON.parse(groupV5Text);badVersion.version=4;assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(badVersion)));
for(const change of [a=>a[0].id='',a=>a[1].id=a[0].id,a=>a[0].repeat=3,a=>a[0].fireOnStart=1,a=>a[0].onCross=[],a=>a[0].distance=-1,a=>a.push(...Array(255).fill(a[0]))]){
 const bad=JSON.parse(groupV5Text);change(bad.roots[0].children[0].children[0].components.at(-1).arrays.markers);
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
marker1.onCross=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,5),/must be empty/);marker1.onCross=[];
trackComp.onCross=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,5),/must be empty/);trackComp.onCross=[];
triggerComp.onCross=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,5),/must be empty/);triggerComp.onCross=[];
const restoredTrack={...trackComp,spline:null,markers:[]};
assert(restorePortableArrays({components:[restoredTrack]},trackType,trackV5.arrays,fakeCC,classOfRecord));
assert(restoredTrack.markers[0] instanceof EventMarker);assert.deepEqual(restoredTrack.markers[0].onCross,[]);
assert.equal(restoredTrack.markers[1].fireOnLoopEntry,true);
const changedEvent=JSON.parse(groupV5Text);changedEvent.roots[0].children[0].children[0].components.at(-1).arrays.markers[0].id='different';
assert.throws(()=>assertAuthoringGroupParity(groupV5,changedEvent),/typed array readback mismatch/);
root.components.pop();childConfig.components.pop();
// V6 portable network: Junction-only sibling can precede both target splines.
class JunctionLink{constructor(){Object.assign(this,{kind:'Splines.SplineJunctionLink',spline:null,positionMode:0,progress:0,distance:0,maxFollowers:0,trafficSignal:0,exitDirection:0,laneCount:2,laneWidth:3.5});}}
constructors['Splines.SplineJunctionLink']=JunctionLink;
const junctionType='Splines.SplineJunction';
const linkA=Object.assign(new JunctionLink(),{spline:sideSpline,progress:.25,trafficSignal:1,maxFollowers:3,exitDirection:2});
const linkB=Object.assign(new JunctionLink(),{spline:mainSpline,positionMode:1,distance:2,trafficSignal:2,exitDirection:1});
const linkC=Object.assign(new JunctionLink(),{spline:sideSpline,positionMode:2,progress:1});
const junctionComp={kind:junctionType,enabled:false,connections:[linkA,linkB,linkC],enableLaneMapping:false,laneMappings:[],onReach:[],onSwitch:[]};
const junctionNode={...asTransform(nodeTransform),name:'Junction',uuid:'J',parent:groupNode,children:[],components:[junctionComp]};
groupNode.children.unshift(junctionNode);
root.components.push(triggerComp);childConfig.components.push(trackComp);
const groupV6=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,6),groupV6Text=serializeSplineAuthoringGroupJSON(groupV6);
const junctionV6=groupV6.roots[0].children[0].components[0];
assert.equal(groupV6.version,6);assert.equal(groupAuthoringStats(groupV6).components,7);
assert.equal(junctionV6.enabled,false);assert.equal(junctionV6.splineIndex,null);
assert.deepEqual(junctionV6.arrays.connections.map(l=>l.splineIndex),[1,0,1]);
assert.equal(junctionV6.arrays.connections[0].maxFollowers,3);
assert.equal(junctionV6.arrays.connections[0].trafficSignal,1);
assert.equal(junctionV6.arrays.connections[1].exitDirection,1);
assert.equal(assertAuthoringGroupParity(groupV6,JSON.parse(groupV6Text)),true);
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,5)),groupV5Text);
for(const change of [c=>c.splineIndex=0,c=>c.arrays.connections.pop()&&c.arrays.connections.pop(),c=>c.arrays.connections[0].splineIndex=2,c=>c.arrays.connections[0].splineIndex=null,c=>c.arrays.connections[0].trafficSignal=3,c=>c.arrays.connections[0].maxFollowers=1.5,c=>c.arrays.connections[0].exitDirection=-1,c=>c.arrays.connections[0].uuid='source',c=>c.arrays.connections.push(...Array(62).fill(c.arrays.connections[0]))]){
 const bad=JSON.parse(groupV6Text);change(bad.roots[0].children[0].components[0]);
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const changedJunction=JSON.parse(groupV6Text);changedJunction.roots[0].children[0].components[0].arrays.connections[0].splineIndex=0;
assert.throws(()=>assertAuthoringGroupParity(groupV6,changedJunction),/typed array readback mismatch/);
linkA.spline=null;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,6),/explicit spline reference/);
linkA.spline={...sideSpline};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,6),/outside/);linkA.spline=sideSpline;
junctionComp.onSwitch=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,6),/must be empty/);junctionComp.onSwitch=[];
const newJunction={...junctionComp,connections:[]},freshA={...mainSpline},freshB={...sideSpline};
const newA={components:[freshA]},newB={components:[freshB]},newJunctionNode={components:[newJunction]};
assert.throws(()=>restorePortableArrays(newJunctionNode,junctionType,junctionV6.arrays,fakeCC,classOfRecord,[newA]),/Invalid Junction target spline/);
assert.equal(newJunction.connections.length,0);
assert.throws(()=>restorePortableArrays(newJunctionNode,junctionType,junctionV6.arrays,fakeCC,classOfRecord,[newA,newA]),/target table/);
assert(restorePortableArrays(newJunctionNode,junctionType,junctionV6.arrays,fakeCC,classOfRecord,[newA,newB]));
assert(newJunction.connections[0] instanceof JunctionLink);
assert.deepEqual(newJunction.connections.map(l=>l.spline),[freshB,freshA,freshB]);
assert.notEqual(newJunction.connections[0].spline,sideSpline);
assert.throws(()=>restorePortableArrays(newJunctionNode,junctionType,junctionV6.arrays,fakeCC,classOfRecord,[newA,newB]),/empty new/);
groupNode.children.shift();root.components.pop();childConfig.components.pop();
// V7 traffic configuration: separate controller, forward reference, and implicit same-node binding.
class TrafficPhase{constructor(){Object.assign(this,{kind:'Splines.SplineTrafficPhase',greenExits:[],greenSeconds:8,yellowSeconds:2});}}
class TrafficConflict{constructor(){Object.assign(this,{kind:'Splines.SplineTrafficConflict',firstExit:0,secondExit:1});}}
constructors['Splines.SplineTrafficPhase']=TrafficPhase;constructors['Splines.SplineTrafficConflict']=TrafficConflict;
const trafficType='Splines.SplineTrafficController';
const phaseA=Object.assign(new TrafficPhase(),{greenExits:[2,0],greenSeconds:5});
const phaseB=Object.assign(new TrafficPhase(),{greenExits:[1],greenSeconds:7,yellowSeconds:0});
const trafficComp={kind:trafficType,enabled:true,junction:junctionComp,phases:[phaseA,phaseB],conflicts:[new TrafficConflict()],allRedSeconds:1,adaptiveTraffic:true,minGreenSeconds:2,maxGreenSeconds:12,maxDemandWaitSeconds:20,conflictProbeTolerance:.75,conflictProbeLookahead:20,conflictProbeIgnoreOrigin:1,conflictUseRoadWidths:true,conflictAutoRoadWidths:false,conflictRoadSources:[],conflictRoadHalfWidths:[1,2,3],conflictVerticalTolerance:.75};
const trafficNode={...asTransform(nodeTransform),name:'Traffic',parent:groupNode,children:[],components:[trafficComp]};
groupNode.children.unshift(trafficNode,junctionNode);root.components.push(triggerComp);childConfig.components.push(trackComp);
const groupV7=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,7),groupV7Text=serializeSplineAuthoringGroupJSON(groupV7);
const trafficV7=groupV7.roots[0].children[0].components[0];
assert.equal(groupV7.version,7);assert.equal(groupAuthoringStats(groupV7).components,8);
assert.equal(trafficV7.junctionIndex,0);assert.equal(trafficV7.splineIndex,null);
assert.deepEqual(trafficV7.arrays.phases[0].greenExits,[2,0]);assert.deepEqual(trafficV7.arrays.conflictRoadHalfWidths,[1,2,3]);
assert.equal(assertAuthoringGroupParity(groupV7,JSON.parse(groupV7Text)),true);
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,6)),groupV6Text);
for(const version of [6,31]){
 junctionComp.enableLaneMapping=true;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,version),/Lane Mapping requires a future schema/);
 junctionComp.enableLaneMapping=false;junctionComp.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:0,toLane:0}];
 assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,version),/Lane Mapping requires a future schema/);
 junctionComp.laneMappings=[];linkA.laneCount=3;
 assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,version),/Lane Mapping requires a future schema/);
 linkA.laneCount=2;linkA.laneWidth=4;
 assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,version),/Lane Mapping requires a future schema/);linkA.laneWidth=3.5;
}
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,6)),groupV6Text);
for(const change of [c=>c.junctionIndex=1,c=>c.junctionIndex=null,c=>c.arrays.phases[0].greenExits=[0,1],c=>c.arrays.phases[0].greenExits=[0,0],c=>c.arrays.phases[0].greenExits=[3],c=>c.arrays.phases=[],c=>c.arrays.conflicts[0].secondExit=0,c=>c.settings.allRedSeconds=0,c=>c.settings.maxGreenSeconds=1,c=>c.settings.conflictAutoRoadWidths=true,c=>c.arrays.conflictRoadHalfWidths=[1],c=>c.arrays.conflictRoadHalfWidths[0]=-1]){
 const bad=JSON.parse(groupV7Text);change(bad.roots[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const wrongTraffic=JSON.parse(groupV7Text);wrongTraffic.roots[0].children[0].components[0].arrays.phases[0].greenExits.reverse();
assert.throws(()=>assertAuthoringGroupParity(groupV7,wrongTraffic),/typed array readback mismatch/);
trafficComp.junction={...junctionComp};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,7),/outside/);trafficComp.junction=junctionComp;
trafficComp.conflictRoadSources=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,7),/must be empty/);trafficComp.conflictRoadSources=[];
const implicit={...trafficComp,junction:null,enabled:false};junctionNode.components.push(implicit);
const implicitGroup=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,7);assert.equal(implicitGroup.roots[0].children[1].components[1].junctionIndex,null);
implicit.enabled=true;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,7),/Multiple enabled/);junctionNode.components.pop();
const freshTraffic={...trafficComp,junction:null,phases:[],conflicts:[],conflictRoadHalfWidths:[]},freshTrafficNode={components:[freshTraffic]};
assert(restorePortableArrays(freshTrafficNode,trafficType,trafficV7.arrays,fakeCC,classOfRecord));
assert(freshTraffic.phases[0] instanceof TrafficPhase);assert(freshTraffic.conflicts[0] instanceof TrafficConflict);
assert.notEqual(freshTraffic.phases[0].greenExits,trafficV7.arrays.phases[0].greenExits);
assert(restorePortableSplineReference(freshTrafficNode,newJunctionNode,trafficType,classOfRecord));assert.equal(freshTraffic.junction,newJunction);
assert.throws(()=>restorePortableSplineReference(freshTrafficNode,newJunctionNode,trafficType,classOfRecord),/empty junction/);
groupNode.children.splice(0,2);root.components.pop();childConfig.components.pop();
// V8 procedural renderers: fallback-only materials, independent renderer nodes.
const roadType='Splines.SplineRoad',extrudeType='Splines.SplineExtrude';
const rangeSettings={startProgress:.1,endProgress:.9,rangeMode:0,startDistance:0,endDistance:10,capEnds:true,rebuildOnChange:false,showMeshGizmos:true,gizmoEdgeLimit:240};
const roadComp={kind:roadType,enabled:true,spline:sideSpline,modifiers:typedModifier,roadMaterial:null,...rangeSettings,width:6,endWidth:4,shoulderWidth:.6,shoulderDrop:.035,curbWidth:.2,curbHeight:.15,thickness:.25,samplesPerCurve:16,cornerMode:1,cornerTrimSafety:.93,uvMetersPerRepeat:5,uvDirection:1,uvWidthTiles:2,uvReverseAcross:true,uvReverseLength:false,uvOffsetU:.25,uvOffsetV:-.5,asphaltColor:{r:20,g:40,b:60,a:255},_mesh:{},_fallback:{}};
const tubeComp={kind:extrudeType,enabled:false,spline:mainSpline,material:null,...rangeSettings,radius:.2,endRadius:-1,sides:12,segmentsPerCurve:16,flipNormals:true,uvTiling:2};
const roadRenderer={kind:'cc.MeshRenderer',enabled:true,mesh:roadComp._mesh,sharedMaterials:[roadComp._fallback]};
const tubeRenderer={kind:'cc.MeshRenderer',enabled:true,mesh:null,sharedMaterials:[]};
const roadNode={...asTransform(nodeTransform),name:'Road',parent:root,children:[],components:[roadComp,roadRenderer]};
const tubeNode={...asTransform(nodeTransform),name:'Tube',parent:root,children:[],components:[tubeComp,tubeRenderer]};
groupNode.children.unshift(trafficNode,junctionNode);root.components.push(triggerComp);childConfig.components.push(trackComp);
root.children.unshift(roadNode,tubeNode);
const groupV8=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8),groupV8Text=serializeSplineAuthoringGroupJSON(groupV8);
const roadV8=groupV8.roots[0].children[2].children[0].components[0],tubeV8=groupV8.roots[0].children[2].children[1].components[0];
assert.equal(groupV8.version,8);assert.equal(groupAuthoringStats(groupV8).components,10);
assert.equal(roadV8.splineIndex,1);assert.equal(roadV8.modifierIndex,0);assert.equal(tubeV8.splineIndex,0);
assert.deepEqual(roadV8.settings.asphaltColor,{r:20,g:40,b:60,a:255});assert.equal(tubeV8.settings.flipNormals,true);
assert.equal(assertAuthoringGroupParity(groupV8,JSON.parse(groupV8Text)),true);
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,7)),groupV7Text);
for(const change of [c=>c.modifierIndex=1,c=>c.settings.width=0,c=>c.settings.cornerMode=2,c=>c.settings.asphaltColor.r=256,c=>c.settings.asphaltColor.a=.5,c=>c.settings.asphaltColor.extra=0,c=>c.settings.samplesPerCurve=129,c=>c.settings.uvDirection=2]){
 const bad=JSON.parse(groupV8Text);change(bad.roots[0].children[2].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const mismatchColor=JSON.parse(groupV8Text);mismatchColor.roots[0].children[2].children[0].components[0].settings.asphaltColor.r++;
assert.throws(()=>assertAuthoringGroupParity(groupV8,mismatchColor),/Portable component readback mismatch/);
roadComp.roadMaterial={};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8),/Custom renderer Material/);roadComp.roadMaterial=null;
roadRenderer.sharedMaterials=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8),/Custom MeshRenderer materials/);roadRenderer.sharedMaterials=[roadComp._fallback];
roadRenderer.mesh={};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8),/External Mesh/);roadRenderer.mesh=roadComp._mesh;
roadComp.modifiers={...typedModifier};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8),/outside/);roadComp.modifiers=typedModifier;
tubeComp.spline=null;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8),/internal spline source/);tubeComp.spline=mainSpline;
roadNode.components.push(tubeComp);assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8),/dedicated/);roadNode.components.pop();
const freshRoad={...roadComp,spline:null,modifiers:null},freshModifier={...typedModifier};
assert(restorePortableSplineReference({components:[freshRoad]},{components:[freshModifier]},roadType,classOfRecord,'modifiers'));
assert.equal(freshRoad.modifiers,freshModifier);assert.notEqual(freshRoad.modifiers,typedModifier);
assert.throws(()=>restorePortableSplineReference({components:[freshRoad]},{components:[freshModifier]},roadType,classOfRecord,'modifiers'),/empty modifiers/);
assert.throws(()=>restorePortableSplineReference({components:[freshRoad]},{components:[freshModifier]},roadType,classOfRecord,'material'),/Unsupported portable binding/);
root.children.splice(0,2);groupNode.children.splice(0,2);root.components.pop();childConfig.components.pop();
// V9 automatic Road sources: forward refs, repeated road, implicit source and exact per-exit order.
const {restorePortableRoadSources}=require('../src/SplineJsonInterop');
const road2={...roadComp,spline:null,modifiers:null,_mesh:null,_fallback:null};
const road2Node={...asTransform(nodeTransform),name:'Main Road',parent:root,children:[],components:[road2,{kind:'cc.MeshRenderer',enabled:true,mesh:null,sharedMaterials:[]}]};
groupNode.children.unshift(trafficNode,junctionNode);root.components.push(triggerComp);childConfig.components.push(trackComp);
root.children.unshift(roadNode,tubeNode,road2Node);
trafficComp.conflictAutoRoadWidths=true;trafficComp.conflictRoadSources=[roadComp,road2,roadComp];trafficComp.conflictRoadHalfWidths=[];
const groupV9=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,9),groupV9Text=serializeSplineAuthoringGroupJSON(groupV9);
const trafficV9=groupV9.roots[0].children[0].components[0];
assert.equal(groupV9.version,9);assert.equal(groupAuthoringStats(groupV9).components,11);
assert.deepEqual(trafficV9.roadIndices,[0,1,0]);assert.deepEqual(trafficV9.arrays.conflictRoadHalfWidths,[]);
assert.equal(assertAuthoringGroupParity(groupV9,JSON.parse(groupV9Text)),true);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,8));
for(const change of [c=>c.roadIndices=[],c=>c.roadIndices=[0,1],c=>c.roadIndices=[1,0,1],c=>c.roadIndices=[0,2,0],c=>c.roadIndices=[0,null,0],c=>delete c.roadIndices]){
 const bad=JSON.parse(groupV9Text);change(bad.roots[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const disabledRoad=JSON.parse(groupV9Text);disabledRoad.roots[0].children[2].children[0].components[0].enabled=false;
assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(disabledRoad)),/missing\/disabled/);
trafficComp.conflictRoadSources=[roadComp,{...road2},roadComp];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,9),/outside/);
trafficComp.conflictRoadSources=[roadComp,road2,roadComp];
const newRoadA={...roadComp,getSpline:()=>freshB},newRoadB={...road2,getSpline:()=>freshA};
const aNode={components:[newRoadA]},bNode={components:[newRoadB]};
const autoTraffic={...trafficComp,junction:newJunction,conflictRoadSources:[]},autoNode={components:[autoTraffic]};
assert.throws(()=>restorePortableRoadSources(autoNode,[aNode,aNode,aNode],classOfRecord),/does not match/);
assert.equal(autoTraffic.conflictRoadSources.length,0);
assert(restorePortableRoadSources(autoNode,[aNode,bNode,aNode],classOfRecord));
assert.deepEqual(autoTraffic.conflictRoadSources,[newRoadA,newRoadB,newRoadA]);assert.notEqual(autoTraffic.conflictRoadSources[0],roadComp);
assert.throws(()=>restorePortableRoadSources(autoNode,[aNode,bNode,aNode],classOfRecord),/empty array/);
trafficComp.conflictAutoRoadWidths=false;trafficComp.conflictRoadSources=[];trafficComp.conflictRoadHalfWidths=[1,2,3];
root.children.splice(0,3);groupNode.children.splice(0,2);root.components.pop();childConfig.components.pop();
// V10: local multi-output geometry DAG, layout, and forward spline slot references.
const graphType='Splines.SplineGeometryGraphRenderer';
const authoredGraph={version:2,nodes:[{id:'A',type:'spline'},{id:'B',type:'spline',slot:1},{id:'C',type:'spline',slot:2},{id:'Ribbon',type:'ribbon',input:'A',width:3},{id:'Tube',type:'tube',input:'B',radius:.2},{id:'TubeC',type:'tube',input:'C',radius:.3},{id:'OutA',type:'output',input:'Ribbon'},{id:'OutB',type:'output',input:'Tube'},{id:'OutC',type:'output',input:'TubeC'}],output:'OutA'};
const graphComp={kind:graphType,enabled:true,spline:mainSpline,splineB:sideSpline,splineC:mainSpline,graphJson:JSON.stringify(authoredGraph),graphLayoutJson:JSON.stringify({A:{x:50,y:100},OutB:{x:800,y:300}}),outputId:'OutB',outputOrder:'OutC,OutA,OutB',renderAllOutputs:true,samplesPerCurve:12,sourceSubMesh:0,sourceSubMeshB:0,sourceSubMeshC:0,rebuildOnChange:false,showMeshGizmos:true,gizmoEdgeLimit:300,generateTangents:true,runtimeChunking:true,chunkTriangles:1024,lodNearDistance:20,lodFarDistance:60,useGraphAsset:false,autoBindImportedMaterials:false,generateCollider:false,runtimeLod:false,pbrMaterialHistory:'',conformColliders:[],material:null};
const graphNode={...asTransform(nodeTransform),name:'Graph',parent:root,children:[],components:[graphComp,{kind:'cc.MeshRenderer',enabled:true,mesh:null,sharedMaterials:[]}]};
root.children.unshift(graphNode);
const groupV10=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,10),groupV10Text=serializeSplineAuthoringGroupJSON(groupV10);
const graphV10=groupV10.roots[0].children[0].children[0].components[0];
assert.equal(groupV10.version,10);assert.equal(graphV10.type,graphType);assert.equal(graphV10.splineIndex,0);assert.equal(graphV10.splineBIndex,1);assert.equal(graphV10.splineCIndex,0);
assert.equal(graphV10.settings.graphJson,graphComp.graphJson);assert.equal(graphV10.settings.graphLayoutJson,graphComp.graphLayoutJson);assert.equal(graphV10.settings.outputOrder,'OutC,OutA,OutB');
assert.equal(assertAuthoringGroupParity(groupV10,JSON.parse(groupV10Text)),true);
assert.equal(groupAuthoringStats(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,9)).components,4);
for(const change of [c=>c.splineBIndex=null,c=>c.splineCIndex=2,c=>c.splineIndex=null,c=>c.settings.outputId='missing',c=>c.settings.outputOrder='OutA,OutA,OutC',c=>c.settings.graphLayoutJson='{"A":{"x":-1,"y":0}}',c=>c.settings.graphJson='{}',c=>c.settings.chunkTriangles=257,c=>{const g=JSON.parse(c.settings.graphJson);g.nodes.find(n=>n.id==='Ribbon').input='missing';c.settings.graphJson=JSON.stringify(g);}]){
 const bad=JSON.parse(groupV10Text);change(bad.roots[0].children[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
graphComp.useGraphAsset=true;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,10),/unsupported Geometry Graph mode/i);graphComp.useGraphAsset=false;
graphComp.profileAssetA={};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,10),/dependency/);graphComp.profileAssetA=null;
graphComp.splineB={...sideSpline};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,10),/outside/);graphComp.splineB=sideSpline;
const freshGraph={...graphComp,splineB:null,splineC:null};
assert(restorePortableSplineReference({components:[freshGraph]},newB,graphType,classOfRecord,'splineB'));assert.equal(freshGraph.splineB,freshB);
assert(restorePortableSplineReference({components:[freshGraph]},newA,graphType,classOfRecord,'splineC'));assert.equal(freshGraph.splineC,freshA);
assert.throws(()=>restorePortableSplineReference({components:[freshGraph]},newA,graphType,classOfRecord,'splineB'),/empty splineB/);
root.children.shift();
// V11: local Population Graph template, no Prefab or Scene dependencies, no spawn.
const populationType='Splines.SplineObjectController';
class DensityKey{constructor(){Object.assign(this,{kind:'Splines.SplinePopulationDensityKey',progress:.5,density:.4});}}
class Exclusion{constructor(){Object.assign(this,{kind:'Splines.SplinePopulationExclusion',startProgress:.2,endProgress:.3});}}
constructors['Splines.SplinePopulationDensityKey']=DensityKey;constructors['Splines.SplinePopulationExclusion']=Exclusion;
const populationGraph={version:1,nodes:[
 {id:'Source',type:'spline',slot:1},{id:'Scatter',type:'jitter',input:'Source',count:32,seed:29,jitter:.8},
 {id:'Density',type:'density',input:'Scatter',density:.6,seed:17,densityKeys:[{progress:0,density:1},{progress:1,density:0}]},
 {id:'Mask',type:'textureDensity',input:'Density',texture:{width:2,height:1,values:[1,.4],minU:0,maxU:10,minV:0,maxV:10}},
 {id:'Prefab',type:'prefab',input:'Mask',weights:[1,3],seed:6},{id:'Output',type:'output',input:'Prefab'}],output:'Output'};
const populationComp={kind:populationType,enabled:true,spline:null,graphSplineB:sideSpline,graphSplineC:mainSpline,
 usePopulationGraph:true,populationGraphJson:JSON.stringify(populationGraph),graphSamplesPerCurve:16,graphTerrainRevision:0,graphMaterialRevision:0,
 usePrefabWeights:false,method:0,count:12,spacing:2,startProgress:0,endProgress:1,offset:{x:1,y:2,z:3},randomPosition:{x:0,y:0,z:0},randomRotation:{x:0,y:30,z:0},randomScale:.2,scaleMultiplier:1,seed:12345,
 enablePopulationRules:true,density:.8,minWorldSpacing:1,avoidPeerPopulation:false,occupancyPriority:0,sharedOccupancyRadius:0,publishPrefabFootprints:false,peerOccupancyClearance:0,avoidObstacleColliders:false,obstacleClearance:0,usePreciseObstacleShapes:false,placementFootprintRadius:0,autoPrefabFootprint:false,useMeshColliderBVH:false,conformToSurface:false,surfaceRayHeight:10,surfaceRayDepth:50,surfaceOffset:0,minSurfaceNormalY:.3,skipMissingSurface:true,alignToSurfaceNormal:false,alignToSpline:true,includeEndPoint:true,rebuildOnChange:false,spawnOnStart:false,showPlacementGizmos:false,placementGizmoLimit:96,placementGizmoSize:.12,showPlacementFootprints:false,useObjectPool:true,poolCapacity:64,
 prefabs:[],prefabWeights:[],graphTerrainNodes:[],graphMaterialNodes:[],densityKeys:[new DensityKey()],exclusions:[new Exclusion()],occupancyPeerNodes:[],occupancySnapshotNodes:[],occupancySnapshotRadii:[],obstacleColliders:[],surfaceColliders:[],parentNode:null,populationGraphAsset:null,modifiers:null,noise:null,spawnedRoot:null};
const populationNode={...asTransform(nodeTransform),name:'Population',parent:root,children:[],components:[populationComp]};
root.children.unshift(populationNode);
const groupV11=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,11),groupV11Text=serializeSplineAuthoringGroupJSON(groupV11);
const popV11=groupV11.roots[0].children[0].children[0].components[0];
assert.equal(groupV11.version,11);assert.equal(popV11.type,populationType);assert.equal(popV11.splineIndex,null);assert.equal(popV11.splineBIndex,1);assert.equal(popV11.splineCIndex,0);
assert.equal(popV11.settings.populationGraphJson,populationComp.populationGraphJson);assert.deepEqual(popV11.settings.offset,{x:1,y:2,z:3});
assert.equal(popV11.arrays.densityKeys[0].density,.4);assert.equal(popV11.settings.spawnOnStart,false);
assert.equal(assertAuthoringGroupParity(groupV11,JSON.parse(groupV11Text)),true);
assert.equal(groupAuthoringStats(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,10)).components,4);
for(const change of [c=>c.splineBIndex=null,c=>c.splineCIndex=2,c=>c.settings.spawnOnStart=true,c=>c.settings.usePopulationGraph=false,c=>c.settings.conformToSurface=true,c=>c.settings.offset.x=1e8,c=>c.settings.offset.extra=1,c=>c.settings.populationGraphJson='{}',c=>c.arrays.densityKeys.push(c.arrays.densityKeys[0]),c=>{const g=JSON.parse(c.settings.populationGraphJson);g.nodes.splice(4,0,{id:'Surface',type:'surface',input:'Mask'});g.nodes.find(n=>n.id==='Prefab').input='Surface';c.settings.populationGraphJson=JSON.stringify(g);}]) {
 const bad=JSON.parse(groupV11Text);change(bad.roots[0].children[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
populationComp.prefabs=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,11),/must be empty/);populationComp.prefabs=[];
populationComp.spawnedRoot={};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,11),/dependency/);populationComp.spawnedRoot=null;
populationComp.graphSplineB={...sideSpline};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,11),/outside/);populationComp.graphSplineB=sideSpline;
const freshPopulation={...populationComp,graphSplineB:null,graphSplineC:null,densityKeys:[],exclusions:[]};
assert(restorePortableSplineReference({components:[freshPopulation]},newB,populationType,classOfRecord,'graphSplineB'));assert.equal(freshPopulation.graphSplineB,freshB);
assert(restorePortableSplineReference({components:[freshPopulation]},newA,populationType,classOfRecord,'graphSplineC'));
assert(restorePortableArrays({components:[freshPopulation]},populationType,popV11.arrays,fakeCC,classOfRecord));assert(freshPopulation.densityKeys[0] instanceof DensityKey);assert(freshPopulation.exclusions[0] instanceof Exclusion);
const changedPop=JSON.parse(groupV11Text);changedPop.roots[0].children[0].children[0].components[0].settings.offset.y++;
assert.throws(()=>assertAuthoringGroupParity(groupV11,changedPop),/Portable component readback mismatch/);
root.children.shift();
// V12 preserves the ordered Prefab asset UUID slots, including duplicates.
const {restorePortablePrefabs,collectPortablePrefabUuids}=require('../src/SplineJsonInterop');
const prefabA={kind:'cc.Prefab',uuid:'12345678-1234-4123-8123-123456789abc',data:{}};
const prefabB={kind:'cc.Prefab',uuid:'abcdefab-abcd-4abc-8abc-abcdefabcdef',data:{}};
root.children.unshift(populationNode);
populationComp.prefabs=[prefabA,prefabB];populationComp.spawnOnStart=true;
const groupV12=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,12),groupV12Text=serializeSplineAuthoringGroupJSON(groupV12);
const popV12=groupV12.roots[0].children[0].children[0].components[0];
assert.equal(groupV12.version,12);assert.deepEqual(popV12.prefabUuids,[prefabA.uuid,prefabB.uuid]);assert.equal(popV12.settings.spawnOnStart,true);
assert.deepEqual(collectPortablePrefabUuids(groupV12),[prefabA.uuid,prefabB.uuid]);
assert.equal(assertAuthoringGroupParity(groupV12,JSON.parse(groupV12Text)),true);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,11));
for(const change of [c=>c.prefabUuids=[],c=>c.prefabUuids=[prefabA.uuid],c=>c.prefabUuids=[null,prefabB.uuid],c=>c.prefabUuids=['db://assets/a.prefab',prefabB.uuid],c=>delete c.prefabUuids,c=>c.prefabUuids=[prefabA.uuid.toUpperCase(),prefabB.uuid]]){
 const bad=JSON.parse(groupV12Text);change(bad.roots[0].children[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const swapped=JSON.parse(groupV12Text);swapped.roots[0].children[0].children[0].components[0].prefabUuids.reverse();
assert.throws(()=>assertAuthoringGroupParity(groupV12,swapped),/Prefab slot readback mismatch/);
populationComp.prefabs=[prefabA,prefabA];
const repeated=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,12);
assert.deepEqual(collectPortablePrefabUuids(repeated),[prefabA.uuid]);
assert.deepEqual(repeated.roots[0].children[0].children[0].components[0].prefabUuids,[prefabA.uuid,prefabA.uuid]);
populationComp.prefabs=[prefabA,{...prefabB,kind:'cc.Material'}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,12),/Invalid portable Prefab/);
populationComp.prefabs=[prefabA,prefabB];
const destPopulation={...populationComp,prefabs:[]},destPopNode={components:[destPopulation]};
assert.throws(()=>restorePortablePrefabs(destPopNode,popV12.prefabUuids,[prefabB,prefabA],classOfRecord),/unavailable/);
assert.equal(destPopulation.prefabs.length,0);
assert(restorePortablePrefabs(destPopNode,popV12.prefabUuids,[prefabA,prefabB],classOfRecord));assert.equal(destPopulation.prefabs[0],prefabA);assert.notEqual(destPopulation.prefabs,populationComp.prefabs);
assert.throws(()=>restorePortablePrefabs(destPopNode,popV12.prefabUuids,[prefabA,prefabB],classOfRecord),/empty array/);
populationComp.prefabs=[];populationComp.spawnOnStart=false;
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,11)),groupV11Text);
assert.deepEqual(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,12).roots[0].children[0].children[0].components[0].prefabUuids,[]);
root.children.shift();
// V13 preserves explicit renderer Material slots and null gaps, not transient fallback materials.
const {restorePortableMaterials,collectPortableMaterialUuids}=require('../src/SplineJsonInterop');
const materialA={kind:'cc.Material',uuid:'11111111-1111-4111-8111-111111111111'};
const materialB={kind:'cc.Material',uuid:'22222222-2222-4222-8222-222222222222'};
roadComp.roadMaterial=materialA;roadRenderer.sharedMaterials=[materialA];
tubeComp.material=materialB;
Object.assign(graphComp,{material:materialB,materialB:null,materialC:materialA,materialD:materialB});
graphNode.components[1].sharedMaterials=[materialB,null,materialA];
root.children.unshift(roadNode,tubeNode,graphNode);
const groupV13=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,13),groupV13Text=serializeSplineAuthoringGroupJSON(groupV13);
const r13=groupV13.roots[0].children[0].children;
const roadV13=r13[0].components[0],tubeV13=r13[1].components[0],graphV13=r13[2].components[0];
assert.deepEqual(roadV13.materialUuids,[materialA.uuid]);assert.deepEqual(tubeV13.materialUuids,[materialB.uuid]);
assert.deepEqual(graphV13.materialUuids,[materialB.uuid,null,materialA.uuid,materialB.uuid]);
assert.deepEqual(collectPortableMaterialUuids(groupV13),[materialA.uuid,materialB.uuid]);
assert.equal(assertAuthoringGroupParity(groupV13,JSON.parse(groupV13Text)),true);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,12));
for(const value of [undefined,[],[materialA.uuid],[materialB.uuid,null,materialA.uuid,'db://assets/m.mtl'],[materialB.uuid,null,materialA.uuid,1]]){
 const bad=JSON.parse(groupV13Text);bad.roots[0].children[0].children[2].components[0].materialUuids=value;
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const swappedMaterial=JSON.parse(groupV13Text);swappedMaterial.roots[0].children[0].children[2].components[0].materialUuids.reverse();
swappedMaterial.roots[0].children[0].children[2].components[0].materialUuids[1]=materialB.uuid;
assert.throws(()=>assertAuthoringGroupParity(groupV13,swappedMaterial),/Material slot readback mismatch/);
roadRenderer.sharedMaterials=[materialB];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,13),/Custom MeshRenderer materials/);roadRenderer.sharedMaterials=[materialA];
roadComp.roadMaterial={...materialA,kind:'cc.Prefab'};roadRenderer.sharedMaterials=[];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,13),/Invalid portable Material/);roadComp.roadMaterial=materialA;roadRenderer.sharedMaterials=[materialA];
const destGraph={...graphComp,material:null,materialB:null,materialC:null,materialD:null},destGraphNode={components:[destGraph]};
assert.throws(()=>restorePortableMaterials(destGraphNode,graphType,graphV13.materialUuids,[materialA,null,materialB,materialB],classOfRecord),/unavailable/);
assert.equal(destGraph.material,null);assert.equal(destGraph.materialC,null);
assert(restorePortableMaterials(destGraphNode,graphType,graphV13.materialUuids,[materialB,null,materialA,materialB],classOfRecord));
assert.equal(destGraph.materialB,null);assert.equal(destGraph.materialD,materialB);assert.equal(destGraph.materialC,materialA);
assert.throws(()=>restorePortableMaterials(destGraphNode,graphType,graphV13.materialUuids,[materialB,null,materialA,materialB],classOfRecord),/empty component slots/);
roadComp.roadMaterial=null;roadRenderer.sharedMaterials=[roadComp._fallback];tubeComp.material=null;
Object.assign(graphComp,{material:null,materialB:null,materialC:null,materialD:null});graphNode.components[1].sharedMaterials=[];
root.children.splice(0,3);
// V14 local graph Mesh/Profile asset slots, including imported mesh subasset UUID.
const {restorePortableGraphInputs,collectPortableGraphInputAssets}=require('../src/SplineJsonInterop');
const meshInput={kind:'cc.Mesh',uuid:'33333333-3333-4333-8333-333333333333@a1b2c'};
const profileInput={kind:'cc.JsonAsset',uuid:'44444444-4444-4444-8444-444444444444',json:{points:[[-1,0],[1,0],[0,1]]}};
const originalGraphText=graphComp.graphJson,originalLayout=graphComp.graphLayoutJson,originalOutputId=graphComp.outputId,originalOrder=graphComp.outputOrder;
const inputGraph={version:2,nodes:[{id:'A',type:'spline'},{id:'Mesh',type:'meshAsset',slot:1},{id:'Deform',type:'meshDeform',input:'A',meshInput:'Mesh'},{id:'Profile',type:'extrude',input:'A',profileSlot:2},{id:'OutA',type:'output',input:'Deform'},{id:'OutB',type:'output',input:'Profile'}],output:'OutA'};
Object.assign(graphComp,{graphJson:JSON.stringify(inputGraph),graphLayoutJson:'{}',outputId:'OutA',outputOrder:'OutB,OutA',sourceMesh:null,sourceMeshB:meshInput,sourceMeshC:null,profileAssetA:null,profileAssetB:null,profileAssetC:profileInput});
root.children.unshift(graphNode);
const groupV14=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,14),groupV14Text=serializeSplineAuthoringGroupJSON(groupV14);
const graphV14=groupV14.roots[0].children[0].children[0].components[0];
assert.deepEqual(graphV14.graphInputUuids,[null,meshInput.uuid,null,null,null,profileInput.uuid]);
assert.deepEqual(collectPortableGraphInputAssets(groupV14).map(r=>[r.uuid,r.type]),[[meshInput.uuid,'cc.Mesh'],[profileInput.uuid,'cc.JsonAsset']]);
assert.equal(assertAuthoringGroupParity(groupV14,JSON.parse(groupV14Text)),true);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,13));
for(const change of [c=>delete c.graphInputUuids,c=>c.graphInputUuids.pop(),c=>c.graphInputUuids[1]=null,c=>c.graphInputUuids[5]=null,c=>c.graphInputUuids[1]='bad',c=>c.graphInputUuids[5]=meshInput.uuid,c=>{c.graphInputUuids[1]=profileInput.uuid;} ]){
 const bad=JSON.parse(groupV14Text);change(bad.roots[0].children[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const changedInput=JSON.parse(groupV14Text);changedInput.roots[0].children[0].children[0].components[0].graphInputUuids[0]=meshInput.uuid;
assert.throws(()=>assertAuthoringGroupParity(groupV14,changedInput),/Graph input slot readback mismatch/);
const destInputGraph={...graphComp,sourceMeshB:null,profileAssetC:null,validatePortableGraphInputs(){throw Error('invalid mesh data');}};
const destInputNode={components:[destInputGraph]},inputAssets=[null,meshInput,null,null,null,profileInput];
assert.throws(()=>restorePortableGraphInputs(destInputNode,graphV14.graphInputUuids,inputAssets,classOfRecord),/invalid mesh data/);
assert.equal(destInputGraph.sourceMeshB,null);assert.equal(destInputGraph.profileAssetC,null);
destInputGraph.validatePortableGraphInputs=()=>{};
assert(restorePortableGraphInputs(destInputNode,graphV14.graphInputUuids,inputAssets,classOfRecord));
assert.equal(destInputGraph.sourceMeshB,meshInput);assert.equal(destInputGraph.profileAssetC,profileInput);
assert.throws(()=>restorePortableGraphInputs(destInputNode,graphV14.graphInputUuids,inputAssets,classOfRecord),/empty component slots/);
Object.assign(graphComp,{graphJson:originalGraphText,graphLayoutJson:originalLayout,outputId:originalOutputId,outputOrder:originalOrder,sourceMeshB:null,profileAssetC:null});
root.children.shift();
// V15: shared asset is the active graph, not the dormant local text.
const {restorePortableSharedGraph,collectPortableSharedGraphAssets}=require('../src/SplineJsonInterop');
const sharedGeometry={kind:'cc.JsonAsset',uuid:'55555555-5555-4555-8555-555555555555',json:inputGraph};
const sharedPopulation={kind:'cc.JsonAsset',uuid:'66666666-6666-4666-8666-666666666666',json:populationGraph};
const oldPopulationText=populationComp.populationGraphJson;
Object.assign(graphComp,{useGraphAsset:true,graphAsset:sharedGeometry,graphJson:'dormant local geometry',graphLayoutJson:'{}',outputId:'OutA',outputOrder:'OutB,OutA',sourceMeshB:meshInput,profileAssetC:profileInput});
Object.assign(populationComp,{populationGraphAsset:sharedPopulation,populationGraphJson:'dormant local population',prefabs:[prefabA,prefabB],spawnOnStart:true});
root.children.unshift(graphNode,populationNode);
const groupV15=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,15),groupV15Text=serializeSplineAuthoringGroupJSON(groupV15);
const g15=groupV15.roots[0].children[0].children[0].components[0],p15=groupV15.roots[0].children[0].children[1].components[0];
assert.equal(g15.settings.graphJson,'dormant local geometry');assert.equal(p15.settings.populationGraphJson,'dormant local population');
assert.equal(g15.sharedGraph.useAsset,true);assert.equal(p15.sharedGraph.uuid,sharedPopulation.uuid);
assert.equal(g15.sharedGraph.json,JSON.stringify(inputGraph));assert.equal(p15.sharedGraph.json,JSON.stringify(populationGraph));
assert.deepEqual(collectPortableSharedGraphAssets(groupV15).map(r=>r.uuid),[sharedGeometry.uuid,sharedPopulation.uuid]);
assert.equal(assertAuthoringGroupParity(groupV15,JSON.parse(groupV15Text)),true);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,14));
for(const change of [c=>delete c.sharedGraph,c=>c.sharedGraph=null,c=>c.sharedGraph.useAsset=false,c=>c.sharedGraph.json='{}',c=>c.sharedGraph.uuid=materialA.uuid+'@bad',c=>c.graphInputUuids[1]=null]){
 const bad=JSON.parse(groupV15Text);change(bad.roots[0].children[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const badPop15=JSON.parse(groupV15Text);badPop15.roots[0].children[0].children[1].components[0].prefabUuids.pop();
assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(badPop15)),/slots must match/);
const newSharedGeometry={...graphComp,graphAsset:null,useGraphAsset:false,sourceMeshB:null,profileAssetC:null,validatePortableGraphInputs(){}};
const newSharedGeometryNode={components:[newSharedGeometry]};
const differentShared={...sharedGeometry,json:{...inputGraph,nodes:inputGraph.nodes.map(n=>n.id==='Profile'?{...n,width:4}:n)}};
assert.throws(()=>restorePortableSharedGraph(newSharedGeometryNode,graphType,g15.sharedGraph,differentShared,classOfRecord),/content mismatch/);
assert.equal(newSharedGeometry.graphAsset,null);assert.equal(newSharedGeometry.useGraphAsset,false);
assert(restorePortableSharedGraph(newSharedGeometryNode,graphType,g15.sharedGraph,sharedGeometry,classOfRecord));
assert.equal(newSharedGeometry.graphAsset,sharedGeometry);assert.equal(newSharedGeometry.useGraphAsset,true);
assert(restorePortableGraphInputs(newSharedGeometryNode,g15.graphInputUuids,inputAssets,classOfRecord));
const newSharedPopulation={...populationComp,populationGraphAsset:null,prefabs:[]},newSharedPopNode={components:[newSharedPopulation]};
assert(restorePortableSharedGraph(newSharedPopNode,populationType,p15.sharedGraph,sharedPopulation,classOfRecord));
assert(restorePortablePrefabs(newSharedPopNode,p15.prefabUuids,[prefabA,prefabB],classOfRecord));
assert.throws(()=>restorePortableSharedGraph(newSharedPopNode,populationType,p15.sharedGraph,sharedPopulation,classOfRecord),/empty asset binding/);
// Preserve an assigned but inactive Geometry graph asset; active validation uses local graph.
Object.assign(graphComp,{useGraphAsset:false,graphJson:originalGraphText,graphLayoutJson:originalLayout,outputId:originalOutputId,outputOrder:originalOrder,sourceMeshB:null,profileAssetC:null});
const inactive=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,15);
assert.equal(inactive.roots[0].children[0].children[0].components[0].sharedGraph.useAsset,false);
Object.assign(graphComp,{graphAsset:null});
Object.assign(populationComp,{populationGraphAsset:null,populationGraphJson:oldPopulationText,prefabs:[],spawnOnStart:false});
root.children.splice(0,2);
// Explicit cross-project mapping: only typed asset fields are changed, never graph text.
const {createPortableAssetMapping,remapPortableAuthoringAssets,collectPortableAssetReferences}=require('../src/SplineJsonInterop');
const mappedPrefab='77777777-7777-4777-8777-777777777777',mappedMesh='88888888-8888-4888-8888-888888888888@f00d',mappedShared='99999999-9999-4999-8999-999999999999',mappedMaterial='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const mappingSource=JSON.parse(groupV15Text);
const mapTemplate=createPortableAssetMapping(mappingSource);
assert.equal(mapTemplate.format,'cocos-splines/asset-mapping');assert.equal(mapTemplate.entries.length,6);
const mappedTable={...mapTemplate,entries:mapTemplate.entries.map(row=>({...row,targetUuid:row.sourceUuid===prefabA.uuid?mappedPrefab:row.sourceUuid===meshInput.uuid?mappedMesh:row.sourceUuid===sharedGeometry.uuid?mappedShared:row.targetUuid}))};
const mapText=JSON.stringify(mappedTable),mappedResult=remapPortableAuthoringAssets(mappingSource,mapText),mappedGroup=mappedResult.model;
assert.equal(mappedResult.changed,3);assert.equal(mappedGroup.version,15);assert.deepEqual(mappingSource,JSON.parse(groupV15Text));
const mappedG=mappedGroup.roots[0].children[0].children[0].components[0],mappedP=mappedGroup.roots[0].children[0].children[1].components[0];
assert.equal(mappedG.sharedGraph.uuid,mappedShared);assert.equal(mappedG.sharedGraph.json,g15.sharedGraph.json);
assert.equal(mappedG.settings.graphJson,g15.settings.graphJson);assert.equal(mappedG.graphInputUuids[1],mappedMesh);
assert.deepEqual(mappedP.prefabUuids,[mappedPrefab,prefabB.uuid]);assert.equal(mappedP.sharedGraph.uuid,sharedPopulation.uuid);
assert.equal(serializeSplineAuthoringGroupJSON(remapPortableAuthoringAssets(mappingSource,'').model),groupV15Text);
const matMap={format:mapTemplate.format,version:1,entries:[{sourceUuid:materialA.uuid,targetUuid:mappedMaterial,type:'cc.Material'}]};
const mappedMat=remapPortableAuthoringAssets(JSON.parse(groupV13Text),JSON.stringify(matMap));
assert.equal(mappedMat.changed,1);assert.equal(mappedMat.model.roots[0].children[0].children[0].components[0].materialUuids[0],mappedMaterial);
assert.equal(mappedMat.model.roots[0].children[0].children[2].components[0].materialUuids[1],null);
for(const change of [v=>v.version=2,v=>v.extra=true,v=>v.entries.push(v.entries[0]),v=>v.entries[0].sourceUuid=mappedMaterial,v=>v.entries[0].type='cc.Mesh',v=>v.entries[0].targetUuid=null,v=>v.entries[0].targetUuid='db://assets/a.prefab',v=>v.entries[0].targetUuid=v.entries[1].targetUuid]){
 const bad=JSON.parse(mapText);change(bad);assert.throws(()=>remapPortableAuthoringAssets(mappingSource,JSON.stringify(bad)));
}
const partial={format:mapTemplate.format,version:1,entries:[{sourceUuid:prefabA.uuid,targetUuid:prefabB.uuid,type:'cc.Prefab'}]};
assert.throws(()=>remapPortableAuthoringAssets(mappingSource,JSON.stringify(partial)),/merge distinct/);
partial.entries.push({sourceUuid:prefabB.uuid,targetUuid:prefabA.uuid,type:'cc.Prefab'});
const swappedRefs=remapPortableAuthoringAssets(mappingSource,JSON.stringify(partial)).model;
assert.deepEqual(swappedRefs.roots[0].children[0].children[1].components[0].prefabUuids,[prefabB.uuid,prefabA.uuid]);
// V16: internal Population Modifier/Noise and retained hierarchy Node refs.
Object.assign(populationComp,{modifiers:typedModifier,noise:typedNoise,parentNode:groupNode});
root.children.unshift(populationNode);
const groupV16=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,16),groupV16Text=serializeSplineAuthoringGroupJSON(groupV16);
const p16=groupV16.roots[0].children[0].children[0].components[0];
assert.equal(groupV16.version,16);assert.equal(p16.modifierIndex,0);assert.equal(p16.noiseIndex,0);assert.equal(p16.parentNodeIndex,0);
assert.equal(assertAuthoringGroupParity(groupV16,JSON.parse(groupV16Text)),true);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,15),/dependency/);
for(const change of [c=>delete c.noiseIndex,c=>c.modifierIndex=-1,c=>c.noiseIndex=1,c=>c.parentNodeIndex=128,c=>c.parentNodeIndex=127]){
 const bad=JSON.parse(groupV16Text);change(bad.roots[0].children[0].children[0].components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
populationComp.noise={...typedNoise};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,16),/outside/);populationComp.noise=typedNoise;
populationComp.parentNode={...groupNode};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,16),/outside/);populationComp.parentNode=groupNode;
populationComp.modifiers={...typedModifier};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,16),/outside/);populationComp.modifiers=typedModifier;
const freshPop16={...populationComp,modifiers:null,noise:null,parentNode:null},freshPopNode16={components:[freshPop16]},newNoise16={...typedNoise},newParent16={components:[]};
assert(restorePortableSplineReference(freshPopNode16,{components:[freshModifier]},populationType,classOfRecord,'modifiers'));assert.equal(freshPop16.modifiers,freshModifier);
assert(restorePortableSplineReference(freshPopNode16,{components:[newNoise16]},populationType,classOfRecord,'noise'));assert.equal(freshPop16.noise,newNoise16);
assert(restorePortableSplineReference(freshPopNode16,newParent16,populationType,classOfRecord,'parentNode'));assert.equal(freshPop16.parentNode,newParent16);
assert.throws(()=>restorePortableSplineReference(freshPopNode16,newParent16,populationType,classOfRecord,'parentNode'),/empty parentNode/);
assert.throws(()=>restorePortableSplineReference({components:[freshRoad]},newParent16,roadType,classOfRecord,'parentNode'),/Unsupported portable binding/);
const changed16=JSON.parse(groupV16Text);changed16.roots[0].children[0].children[0].components[0].parentNodeIndex=1;
assert.throws(()=>assertAuthoringGroupParity(groupV16,changed16),/readback mismatch/);
// V17 retains referenced empty leaves and their ancestor path, not unrelated nodes.
const parentBranch17={...asTransform(nodeTransform),name:'Parent branch V17',parent:groupNode,children:[],components:[]};
const parentLeaf17={...asTransform(nodeTransform),name:'Empty target V17',parent:parentBranch17,children:[],components:[]};
const unusedLeaf17={name:'Unused V17',parent:parentBranch17,children:[],components:[]};
parentBranch17.children=[unusedLeaf17,parentLeaf17];groupNode.children.push(parentBranch17);
populationComp.parentNode=parentLeaf17;
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,16),/outside/);
const groupV17=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,17),groupV17Text=serializeSplineAuthoringGroupJSON(groupV17);
const parentRecord17=groupV17.roots[0].children.at(-1);
assert.equal(parentRecord17.name,'Parent branch V17');
assert.deepEqual(parentRecord17.children.map(n=>n.name),['Empty target V17']);
assert.deepEqual(parentRecord17.children[0].localTransform,nodeTransform);
const nodes17=[];const preorder17=n=>{nodes17.push(n);n.children.forEach(preorder17);};groupV17.roots.forEach(preorder17);
const p17=groupV17.roots[0].children[0].children[0].components[0];
assert.equal(p17.parentNodeIndex,nodes17.indexOf(parentRecord17.children[0]));
assert.equal(assertAuthoringGroupParity(groupV17,JSON.parse(groupV17Text)),true);
const orphan17=JSON.parse(groupV17Text);orphan17.roots[0].children[0].children[0].components[0].parentNodeIndex=0;
assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(orphan17)),/explicit Population parent/);
const old17=JSON.parse(groupV17Text);old17.version=16;
assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(old17)),/Empty non-spline/);
parentLeaf17.components=[{kind:'cc.Camera'}];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,17),/genuinely empty/);
parentLeaf17.components=[];
populationComp.parentNode={...parentLeaf17};
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,17),/outside/);
populationComp.parentNode=parentLeaf17;
assert.throws(()=>captureSplineAuthoringGroup(['A'],resolveGroup,classOfRecord,17),/outside/);
// V18: dedicated BoxCollider leaf and ordered (including repeated) obstacle slots.
const boxNode18={...asTransform(nodeTransform),name:'Obstacle V18',parent:parentBranch17,children:[],components:[]};
const box18={kind:'cc.BoxCollider',node:boxNode18,enabled:true,center:{x:1,y:0,z:0},size:{x:2,y:3,z:4},isTrigger:false,sharedMaterial:null};
boxNode18.components=[box18];parentBranch17.children.push(boxNode18);
const savedGraph18=populationComp.populationGraphJson,savedAsset18=populationComp.populationGraphAsset;
const obstacleGraph18=JSON.parse(savedGraph18);
const selector18=obstacleGraph18.nodes.find(n=>n.type==='prefab');
obstacleGraph18.nodes.splice(obstacleGraph18.nodes.indexOf(selector18),0,{id:'Obstacle18',type:'obstacle',input:selector18.input,clearance:.5,footprintRadius:1});
selector18.input='Obstacle18';
populationComp.populationGraphJson=JSON.stringify(obstacleGraph18);populationComp.populationGraphAsset=null;
populationComp.obstacleColliders=[box18,box18];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,17));
const groupV18=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,18),groupV18Text=serializeSplineAuthoringGroupJSON(groupV18);
const flat18=[];const flatten18=n=>{flat18.push(n);n.children.forEach(flatten18);};groupV18.roots.forEach(flatten18);
const boxIndex18=flat18.findIndex(n=>n.name==='Obstacle V18');
assert(boxIndex18>=0);assert.deepEqual(flat18[boxIndex18].components[0].settings,{center:box18.center,size:box18.size,isTrigger:false});
const pop18=groupV18.roots[0].children[0].children[0].components[0];
assert.deepEqual(pop18.obstacleIndices,[boxIndex18,boxIndex18]);
assert(assertAuthoringGroupParity(groupV18,JSON.parse(groupV18Text)));
for(const value of [[],[0],[128],[-1],Array(65).fill(boxIndex18)]){
 const bad=JSON.parse(groupV18Text);bad.roots[0].children[0].children[0].components[0].obstacleIndices=value;
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
box18.size.x=0;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,18));box18.size.x=2;
box18.sharedMaterial={};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,18),/default physics material/);box18.sharedMaterial=null;
boxNode18.components.push({kind:'cc.RigidBody'});assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,18),/dedicated/);boxNode18.components.pop();
populationComp.obstacleColliders=[{...box18,kind:'cc.MeshCollider'}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,18),/Only internal BoxCollider/);
populationComp.obstacleColliders=[box18,box18];
const restored18={...populationComp,obstacleColliders:[]},target18={components:[{...box18}]};
const {restorePortableObstacles}=require('../src/SplineJsonInterop');
assert.throws(()=>restorePortableObstacles({components:[restored18]},[target18,{components:[]}],classOfRecord));assert.equal(restored18.obstacleColliders.length,0);
assert(restorePortableObstacles({components:[restored18]},[target18,target18],classOfRecord));assert.deepEqual(restored18.obstacleColliders,[target18.components[0],target18.components[0]]);
assert.throws(()=>restorePortableObstacles({components:[restored18]},[target18],classOfRecord),/empty array/);
// V19: mixed primitive slots, strict shape-specific fields, and V18 compatibility.
const sphereNode19={...asTransform(nodeTransform),name:'Sphere V19',parent:parentBranch17,children:[],components:[]};
const capsuleNode19={...asTransform(nodeTransform),name:'Capsule V19',parent:parentBranch17,children:[],components:[]};
const sphere19={kind:'cc.SphereCollider',node:sphereNode19,enabled:false,center:{x:0,y:1,z:0},radius:2.5,isTrigger:true,sharedMaterial:null};
const capsule19={kind:'cc.CapsuleCollider',node:capsuleNode19,enabled:true,center:{x:1,y:2,z:3},radius:.75,cylinderHeight:3,direction:2,isTrigger:false,sharedMaterial:null};
sphereNode19.components=[sphere19];capsuleNode19.components=[capsule19];parentBranch17.children.push(sphereNode19,capsuleNode19);
populationComp.obstacleColliders=[capsule19,box18,sphere19,capsule19];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,18),/Only internal BoxCollider/);
const groupV19=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,19),groupV19Text=serializeSplineAuthoringGroupJSON(groupV19);
const flat19=[];const flatten19=n=>{flat19.push(n);n.children.forEach(flatten19);};groupV19.roots.forEach(flatten19);
const sphereIndex19=flat19.findIndex(n=>n.name==='Sphere V19'),capsuleIndex19=flat19.findIndex(n=>n.name==='Capsule V19'),boxIndex19=flat19.findIndex(n=>n.name==='Obstacle V18');
assert(sphereIndex19>=0&&capsuleIndex19>=0&&boxIndex19>=0);
assert.deepEqual(flat19[sphereIndex19].components[0].settings,{center:sphere19.center,radius:2.5,isTrigger:true});
assert.equal(flat19[sphereIndex19].components[0].enabled,false);
assert.deepEqual(flat19[capsuleIndex19].components[0].settings,{center:capsule19.center,radius:.75,cylinderHeight:3,direction:2,isTrigger:false});
assert.deepEqual(groupV19.roots[0].children[0].children[0].components[0].obstacleIndices,[capsuleIndex19,boxIndex19,sphereIndex19,capsuleIndex19]);
assert(assertAuthoringGroupParity(groupV19,JSON.parse(groupV19Text)));
for(const [component,field,bad] of [[sphere19,'radius',0],[sphere19,'radius',Infinity],[capsule19,'radius',-1],[capsule19,'cylinderHeight',-1],[capsule19,'direction',3],[capsule19,'direction',1.5]]){
 const old=component[field];component[field]=bad;
 assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,19));component[field]=old;
}
const wrong19=JSON.parse(groupV19Text);wrong19.version=18;assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(wrong19)));
const changed19=JSON.parse(groupV19Text);changed19.roots[0].children[0].children[0].components[0].obstacleIndices.reverse();
assert.throws(()=>assertAuthoringGroupParity(groupV19,changed19),/obstacle readback mismatch/);
const restored19={...populationComp,obstacleColliders:[]};
assert(restorePortableObstacles({components:[restored19]},[capsuleNode19,boxNode18,sphereNode19,capsuleNode19],classOfRecord));
assert.deepEqual(restored19.obstacleColliders,[capsule19,box18,sphere19,capsule19]);
// V20: shared primitive references, independent ordered surface slots and density masks.
const beforeSurface20=populationComp.populationGraphJson,surfaceGraph20=JSON.parse(beforeSurface20);
const prefab20=surfaceGraph20.nodes.find(n=>n.type==='prefab');
const surface20={id:'Surface20',type:'surface',input:prefab20.input,targetDensities:[.2,.7,1],densitySeed:23};
surfaceGraph20.nodes.splice(surfaceGraph20.nodes.indexOf(prefab20),0,surface20);prefab20.input=surface20.id;
populationComp.populationGraphJson=JSON.stringify(surfaceGraph20);
populationComp.obstacleColliders=[box18,capsule19];populationComp.surfaceColliders=[sphere19,capsule19,box18];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,19));
const groupV20=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,20),groupV20Text=serializeSplineAuthoringGroupJSON(groupV20);
const flat20=[];const flatten20=n=>{flat20.push(n);n.children.forEach(flatten20);};groupV20.roots.forEach(flatten20);
const sphereIndex20=flat20.findIndex(n=>n.name==='Sphere V19'),capsuleIndex20=flat20.findIndex(n=>n.name==='Capsule V19'),boxIndex20=flat20.findIndex(n=>n.name==='Obstacle V18');
const pop20=groupV20.roots[0].children[0].children[0].components[0];
assert.deepEqual(pop20.surfaceIndices,[sphereIndex20,capsuleIndex20,boxIndex20]);assert.deepEqual(pop20.obstacleIndices,[boxIndex20,capsuleIndex20]);
assert.equal(flat20.filter(n=>n.components.some(c=>c.type==='cc.BoxCollider')).length,1);
assert(assertAuthoringGroupParity(groupV20,JSON.parse(groupV20Text)));
for(const slots of [[],[sphereIndex20],[boxIndex20,boxIndex20,capsuleIndex20],[0,boxIndex20,capsuleIndex20],[128,boxIndex20,capsuleIndex20]]){
 const bad=JSON.parse(groupV20Text);bad.roots[0].children[0].children[0].components[0].surfaceIndices=slots;assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const changed20=JSON.parse(groupV20Text);changed20.roots[0].children[0].children[0].components[0].surfaceIndices.reverse();
assert.throws(()=>assertAuthoringGroupParity(groupV20,changed20),/surface readback mismatch/);
box18.enabled=false;capsule19.enabled=false;
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,20),/enabled Collider/);box18.enabled=true;capsule19.enabled=true;
const {restorePortableColliderSlots}=require('../src/SplineJsonInterop');
const restored20={...populationComp,surfaceColliders:[],obstacleColliders:[]},owner20={components:[restored20]};
assert.throws(()=>restorePortableColliderSlots(owner20,[sphereNode19],classOfRecord,'surfaceColliders'),/enabled Collider/);
assert.throws(()=>restorePortableColliderSlots(owner20,[boxNode18],classOfRecord,'prefabs'),/Unsupported/);
assert(restorePortableColliderSlots(owner20,[sphereNode19,capsuleNode19,boxNode18],classOfRecord,'surfaceColliders'));
assert.deepEqual(restored20.surfaceColliders,[sphere19,capsule19,box18]);assert.deepEqual(restored20.obstacleColliders,[]);
assert.throws(()=>restorePortableColliderSlots(owner20,[boxNode18],classOfRecord,'surfaceColliders'),/empty array/);
// V21: shared MeshCollider asset dependency, mapping and mixed surface/obstacle references.
const meshNode21={...asTransform(nodeTransform),name:'Mesh V21',parent:parentBranch17,children:[],components:[]};
const mesh21={kind:'cc.MeshCollider',node:meshNode21,enabled:true,center:{x:0,y:1,z:2},convex:false,isTrigger:false,mesh:meshInput,sharedMaterial:null};
meshNode21.components=[mesh21];parentBranch17.children.push(meshNode21);
populationComp.obstacleColliders=[mesh21,box18];populationComp.surfaceColliders=[sphere19,mesh21,box18];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,20));
const groupV21=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,21),groupV21Text=serializeSplineAuthoringGroupJSON(groupV21);
const flat21=[];const flatten21=n=>{flat21.push(n);n.children.forEach(flatten21);};groupV21.roots.forEach(flatten21);
const meshIndex21=flat21.findIndex(n=>n.name==='Mesh V21');
const meshRecord21=flat21[meshIndex21].components[0];
assert.equal(meshRecord21.meshUuid,meshInput.uuid);assert.deepEqual(meshRecord21.settings,{center:mesh21.center,convex:false,isTrigger:false});
assert.equal(groupV21.roots[0].children[0].children[0].components[0].surfaceIndices[1],meshIndex21);
assert(assertAuthoringGroupParity(groupV21,JSON.parse(groupV21Text)));
const meshMapping21=createPortableAssetMapping(groupV21);
assert.equal(meshMapping21.entries.filter(r=>r.sourceUuid===meshInput.uuid&&r.type==='cc.Mesh').length,1);
meshMapping21.entries.find(r=>r.sourceUuid===meshInput.uuid).targetUuid=mappedMesh;
const mapped21=remapPortableAuthoringAssets(groupV21,JSON.stringify(meshMapping21));
const mappedFlat21=[];const walkMapped21=n=>{mappedFlat21.push(n);n.children.forEach(walkMapped21);};mapped21.model.roots.forEach(walkMapped21);
assert.equal(mappedFlat21[meshIndex21].components[0].meshUuid,mappedMesh);
for(const invalid of [null,{kind:'cc.Material',uuid:meshInput.uuid},{kind:'cc.Mesh',uuid:'bad'}]){
 mesh21.mesh=invalid;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,21));
}
mesh21.mesh=meshInput;
const {restorePortableColliderMesh}=require('../src/SplineJsonInterop');
const newMesh21={...mesh21,mesh:null},newMeshNode21={components:[newMesh21]};
assert.throws(()=>restorePortableColliderSlots({components:[{...populationComp,surfaceColliders:[]}]},[newMeshNode21],classOfRecord,'surfaceColliders'),/restored Mesh/);
assert.throws(()=>restorePortableColliderMesh(newMeshNode21,meshInput.uuid,{...meshInput,uuid:mappedMesh},classOfRecord));
assert.equal(newMesh21.mesh,null);assert(restorePortableColliderMesh(newMeshNode21,meshInput.uuid,meshInput,classOfRecord));assert.equal(newMesh21.mesh,meshInput);
assert.throws(()=>restorePortableColliderMesh(newMeshNode21,meshInput.uuid,meshInput,classOfRecord),/empty Mesh slot/);
// V22: explicit saved Terrain density source, ordered slots and typed assets.
const terrainAsset22={kind:'cc.TerrainAsset',uuid:'c2222222-2222-4222-8222-222222222222',tileSize:1,blockCount:[1,1],weightMapSize:2,weights:[255,0,0,0],heights:[100],layerBuffer:[7,19,-1,-1]};
const terrainNode22={...asTransform(nodeTransform),name:'Terrain V22',parent:parentBranch17,children:[],components:[]};
const terrain22={kind:'cc.Terrain',enabled:true,valid:true,_asset:terrainAsset22,effectAsset:null,receiveShadow:true,useNormalMap:false,usePBR:true,lodEnable:false,LodBias:0,tileSize:1,blockCount:[1,1],weightMapSize:2,weights:[255,0,0,0],heights:[100],getBlockLayers:()=>[7,19,-1,-1]};
terrainNode22.components=[terrain22];parentBranch17.children.push(terrainNode22);
const beforeTerrain22=populationComp.populationGraphJson,terrainGraph22=JSON.parse(beforeTerrain22),prefab22=terrainGraph22.nodes.find(n=>n.type==='prefab');
terrainGraph22.nodes.splice(terrainGraph22.nodes.indexOf(prefab22),0,{id:'Terrain22',type:'terrainDensity',input:prefab22.input,slot:1,layers:[{layerId:7,density:1},{layerId:19,density:0}],seed:67});
prefab22.input='Terrain22';populationComp.populationGraphJson=JSON.stringify(terrainGraph22);populationComp.graphTerrainNodes=[terrainNode22,terrainNode22];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,21));
const groupV22=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,22),groupV22Text=serializeSplineAuthoringGroupJSON(groupV22);
const flat22=[];const flatten22=n=>{flat22.push(n);n.children.forEach(flatten22);};groupV22.roots.forEach(flatten22);
const terrainIndex22=flat22.findIndex(n=>n.name==='Terrain V22'),pop22=groupV22.roots[0].children[0].children[0].components[0];
assert(terrainIndex22>=0);assert.equal(flat22[terrainIndex22].components[0].terrainUuid,terrainAsset22.uuid);assert.deepEqual(pop22.terrainIndices,[terrainIndex22,terrainIndex22]);
assert(assertAuthoringGroupParity(groupV22,JSON.parse(groupV22Text)));
for(const slots of [[],[terrainIndex22],[0,terrainIndex22],[terrainIndex22,128],Array(9).fill(terrainIndex22)]){
 const bad=JSON.parse(groupV22Text);bad.roots[0].children[0].children[0].components[0].terrainIndices=slots;assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
terrain22.weights=[0,255,0,0];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,22),/saved asset/);terrain22.weights=[255,0,0,0];
terrain22.enabled=false;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,22));terrain22.enabled=true;
const mapping22=createPortableAssetMapping(groupV22),newTerrainUuid22='88888888-8888-4888-8888-888888888888';
mapping22.entries.find(r=>r.sourceUuid===terrainAsset22.uuid).targetUuid=newTerrainUuid22;
const mappedTerrain22=remapPortableAuthoringAssets(groupV22,JSON.stringify(mapping22));
assert(createPortableAssetMapping(mappedTerrain22.model).entries.some(r=>r.sourceUuid===newTerrainUuid22&&r.type==='cc.TerrainAsset'));
const {restorePortableTerrainAsset,restorePortableTerrainSlots}=require('../src/SplineJsonInterop');
const newTerrain22={...terrain22,_asset:null},newTerrainNode22={components:[newTerrain22]},newPopulation22={...populationComp,graphTerrainNodes:[]};
assert.throws(()=>restorePortableTerrainSlots({components:[newPopulation22]},[newTerrainNode22],classOfRecord));
assert(restorePortableTerrainAsset(newTerrainNode22,terrainAsset22.uuid,terrainAsset22,classOfRecord));
assert(restorePortableTerrainSlots({components:[newPopulation22]},[newTerrainNode22,newTerrainNode22],classOfRecord));assert.deepEqual(newPopulation22.graphTerrainNodes,[newTerrainNode22,newTerrainNode22]);
assert.throws(()=>restorePortableTerrainAsset(newTerrainNode22,terrainAsset22.uuid,terrainAsset22,classOfRecord),/empty asset/);
// V23: static Material density source, shared mesh/material assets and slot validation.
const densityMesh23={kind:'cc.Mesh',uuid:'c3333333-3333-4333-8333-333333333333@a1b2c',allowDataAccess:true,struct:{primitives:[{},{}]}};
const materialNode23={...asTransform(nodeTransform),name:'Material V23',parent:parentBranch17,children:[],components:[]};
const renderer23={kind:'cc.MeshRenderer',enabled:true,mesh:densityMesh23,sharedMaterials:[materialA,materialB]};
materialNode23.components=[renderer23];parentBranch17.children.push(materialNode23);
const beforeMaterial23=populationComp.populationGraphJson,materialGraph23=JSON.parse(beforeMaterial23),prefab23=materialGraph23.nodes.find(n=>n.type==='prefab');
materialGraph23.nodes.splice(materialGraph23.nodes.indexOf(prefab23),0,{id:'Material23',type:'materialDensity',input:prefab23.input,slot:1,materialDensities:[1,0],rayHeight:5,rayDepth:10,seed:67});
prefab23.input='Material23';populationComp.populationGraphJson=JSON.stringify(materialGraph23);populationComp.graphMaterialNodes=[materialNode23,materialNode23];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,22));
const groupV23=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,23),groupV23Text=serializeSplineAuthoringGroupJSON(groupV23);
const flat23=[];const flatten23=n=>{flat23.push(n);n.children.forEach(flatten23);};groupV23.roots.forEach(flatten23);
const materialIndex23=flat23.findIndex(n=>n.name==='Material V23'),pop23=groupV23.roots[0].children[0].children[0].components[0];
assert(materialIndex23>=0);assert.equal(flat23[materialIndex23].components[0].meshUuid,densityMesh23.uuid);assert.deepEqual(flat23[materialIndex23].components[0].materialUuids,[materialA.uuid,materialB.uuid]);
assert.deepEqual(pop23.materialIndices,[materialIndex23,materialIndex23]);assert(assertAuthoringGroupParity(groupV23,JSON.parse(groupV23Text)));
for(const slots of [[],[materialIndex23],[0,materialIndex23],[materialIndex23,128],Array(9).fill(materialIndex23)]){
 const bad=JSON.parse(groupV23Text);bad.roots[0].children[0].children[0].components[0].materialIndices=slots;assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const badDensity23=JSON.parse(groupV23Text),badPop23=badDensity23.roots[0].children[0].children[0].components[0],badGraph23=JSON.parse(badPop23.settings.populationGraphJson);
badGraph23.nodes.find(n=>n.type==='materialDensity').materialDensities=[1];badPop23.settings.populationGraphJson=JSON.stringify(badGraph23);
assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(badDensity23)),/match source primitive/);
densityMesh23.allowDataAccess=false;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,23),/CPU-readable/);densityMesh23.allowDataAccess=true;
const mapping23=createPortableAssetMapping(groupV23);mapping23.entries.find(r=>r.sourceUuid===densityMesh23.uuid).targetUuid='c4444444-4444-4444-8444-444444444444@b2c3';
assert.equal(remapPortableAuthoringAssets(groupV23,JSON.stringify(mapping23)).changed,1);
const {restorePortableMaterialSource,restorePortableMaterialSourceSlots}=require('../src/SplineJsonInterop');
const newRenderer23={...renderer23,mesh:null,sharedMaterials:[]},newMaterialNode23={components:[newRenderer23]},newPopulation23={...populationComp,graphMaterialNodes:[]};
assert.throws(()=>restorePortableMaterialSource(newMaterialNode23,densityMesh23.uuid,[materialA.uuid,materialB.uuid],densityMesh23,[materialB,materialA],classOfRecord));
assert.equal(newRenderer23.mesh,null);assert(restorePortableMaterialSource(newMaterialNode23,densityMesh23.uuid,[materialA.uuid,materialB.uuid],densityMesh23,[materialA,materialB],classOfRecord));
assert(restorePortableMaterialSourceSlots({components:[newPopulation23]},[newMaterialNode23,newMaterialNode23],classOfRecord));
assert.deepEqual(newPopulation23.graphMaterialNodes,[newMaterialNode23,newMaterialNode23]);
// V24: explicit lower-priority peer DAG, forward references and ordered binding.
const beforePeers24=populationComp.populationGraphJson;
const addOccupancy24=text=>{
 const graph=JSON.parse(text),prefab=graph.nodes.find(n=>n.type==='prefab');
 graph.nodes.splice(graph.nodes.indexOf(prefab),0,{id:'Occupancy24',type:'sharedOccupancy',input:prefab.input,clearance:.5,footprintRadius:.3,autoFootprint:false});prefab.input='Occupancy24';return JSON.stringify(graph);
};
const peerA24={...populationComp,populationGraphJson:savedGraph18,occupancyPriority:1,sharedOccupancyRadius:1.25,occupancyPeerNodes:[],obstacleColliders:[],surfaceColliders:[],graphTerrainNodes:[],graphMaterialNodes:[],parentNode:null,modifiers:null,noise:null,prefabs:[],spawnOnStart:false,rebuildOnChange:false};
const peerNodeA24={...asTransform(nodeTransform),name:'Peer A V24',parent:root,children:[],components:[peerA24]};
const peerB24={...peerA24,populationGraphJson:addOccupancy24(savedGraph18),occupancyPriority:2,occupancyPeerNodes:[peerNodeA24]};
const peerNodeB24={...asTransform(nodeTransform),name:'Peer B V24',parent:root,children:[],components:[peerB24]};
root.children.push(peerNodeA24,peerNodeB24);
populationComp.populationGraphJson=addOccupancy24(beforePeers24);populationComp.occupancyPriority=3;populationComp.occupancyPeerNodes=[peerNodeB24,peerNodeA24];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,23));
const groupV24=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,24),groupV24Text=serializeSplineAuthoringGroupJSON(groupV24);
const flat24=[];const flatten24=n=>{flat24.push(n);n.children.forEach(flatten24);};groupV24.roots.forEach(flatten24);
const a24=flat24.findIndex(n=>n.name==='Peer A V24'),b24=flat24.findIndex(n=>n.name==='Peer B V24'),pop24=groupV24.roots[0].children[0].children[0].components[0];
assert(a24>=0&&b24>=0);assert.deepEqual(pop24.occupancyPeerIndices,[b24,a24]);assert.deepEqual(flat24[b24].components[0].occupancyPeerIndices,[a24]);assert(assertAuthoringGroupParity(groupV24,JSON.parse(groupV24Text)));
for(const slots of [[],[a24,a24],[0],[128],Array(17).fill(a24)]){
 const bad=JSON.parse(groupV24Text);bad.roots[0].children[0].children[0].components[0].occupancyPeerIndices=slots;assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
peerA24.occupancyPriority=3;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,24),/strictly lower priority/);peerA24.occupancyPriority=1;
peerA24.enabled=false;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,24));peerA24.enabled=true;
peerA24.rebuildOnChange=true;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,24),/explicit batch mode/);peerA24.rebuildOnChange=false;
populationComp.occupancyPeerNodes=[{...peerNodeA24}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,24),/outside/);
populationComp.occupancyPeerNodes=[peerNodeB24,peerNodeA24];
const {restorePortableOccupancyPeers}=require('../src/SplineJsonInterop');
const freshPeerOwner24={...populationComp,occupancyPeerNodes:[]},freshOwnerNode24={components:[freshPeerOwner24]};
assert.throws(()=>restorePortableOccupancyPeers(freshOwnerNode24,[freshOwnerNode24],classOfRecord));
assert.throws(()=>restorePortableOccupancyPeers(freshOwnerNode24,[peerNodeA24,peerNodeA24],classOfRecord));assert.equal(freshPeerOwner24.occupancyPeerNodes.length,0);
assert(restorePortableOccupancyPeers(freshOwnerNode24,[peerNodeB24,peerNodeA24],classOfRecord));assert.deepEqual(freshPeerOwner24.occupancyPeerNodes,[peerNodeB24,peerNodeA24]);
assert.throws(()=>restorePortableOccupancyPeers(freshOwnerNode24,[peerNodeA24],classOfRecord),/empty peer slots/);
// V25: standalone TerrainCollider and co-located Terrain/Collider pair share typed asset.
const priorSurface25=populationComp.surfaceColliders,priorObstacles25=populationComp.obstacleColliders;
const terrainCollider25={kind:'cc.TerrainCollider',node:terrainNode22,enabled:true,center:{x:0,y:0,z:0},isTrigger:false,terrain:terrainAsset22,sharedMaterial:null};
terrainNode22.components.push(terrainCollider25);
const standaloneNode25={...asTransform(nodeTransform),name:'Standalone TerrainCollider V25',parent:parentBranch17,children:[],components:[]};
const standalone25={...terrainCollider25,node:standaloneNode25};standaloneNode25.components=[standalone25];parentBranch17.children.push(standaloneNode25);
populationComp.surfaceColliders=[sphere19,terrainCollider25,standalone25];populationComp.obstacleColliders=[standalone25,terrainCollider25];
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,24));
const groupV25=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,25),groupV25Text=serializeSplineAuthoringGroupJSON(groupV25);
const flat25=[];const flatten25=n=>{flat25.push(n);n.children.forEach(flatten25);};groupV25.roots.forEach(flatten25);
const pair25=flat25.findIndex(n=>n.name==='Terrain V22'),single25=flat25.findIndex(n=>n.name==='Standalone TerrainCollider V25');
assert(pair25>=0&&single25>=0);assert.deepEqual(flat25[pair25].components.map(c=>c.type),['cc.Terrain','cc.TerrainCollider']);
assert.equal(flat25[pair25].components[1].terrainUuid,terrainAsset22.uuid);assert.equal(flat25[single25].components[0].terrainUuid,terrainAsset22.uuid);
const pop25=groupV25.roots[0].children[0].children[0].components[0];
assert.deepEqual(pop25.surfaceIndices.slice(1),[pair25,single25]);assert.deepEqual(pop25.obstacleIndices,[single25,pair25]);assert(assertAuthoringGroupParity(groupV25,JSON.parse(groupV25Text)));
const mapping25=createPortableAssetMapping(groupV25);assert.equal(mapping25.entries.filter(e=>e.type==='cc.TerrainAsset').length,1);
const replacement25='c5555555-5555-4555-8555-555555555555';
mapping25.entries.find(e=>e.type==='cc.TerrainAsset').targetUuid=replacement25;
const mapped25=remapPortableAuthoringAssets(groupV25,JSON.stringify(mapping25));assert.equal(mapped25.changed,1);
const mappedFlat25=[];const walk25=n=>{mappedFlat25.push(n);n.children.forEach(walk25);};mapped25.model.roots.forEach(walk25);
assert(mappedFlat25[pair25].components.every(c=>c.terrainUuid===replacement25));assert.equal(mappedFlat25[single25].components[0].terrainUuid,replacement25);
const bad25=JSON.parse(groupV25Text),badFlat25=[];const walkBad25=n=>{badFlat25.push(n);n.children.forEach(walkBad25);};bad25.roots.forEach(walkBad25);
badFlat25[pair25].components[1].terrainUuid=replacement25;assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad25)),/one Terrain asset/);
terrainCollider25.terrain={...terrainAsset22,uuid:replacement25};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,25));terrainCollider25.terrain=terrainAsset22;
standalone25.terrain=null;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,25),/valid Terrain asset/);standalone25.terrain=terrainAsset22;
const {restorePortableTerrainColliderAsset}=require('../src/SplineJsonInterop');
const freshCollider25={...standalone25,terrain:null},freshSingle25={components:[freshCollider25]};
assert.throws(()=>restorePortableTerrainColliderAsset(freshSingle25,terrainAsset22.uuid,{...terrainAsset22,uuid:replacement25},classOfRecord));assert.equal(freshCollider25.terrain,null);
assert(restorePortableTerrainColliderAsset(freshSingle25,terrainAsset22.uuid,terrainAsset22,classOfRecord));
const freshTerrain25={...terrain22,_asset:null},freshPairCollider25={...terrainCollider25,terrain:null},freshPair25={components:[freshTerrain25,freshPairCollider25]};
assert.throws(()=>restorePortableTerrainColliderAsset(freshPair25,terrainAsset22.uuid,terrainAsset22,classOfRecord),/share restored/);
assert(restorePortableTerrainAsset(freshPair25,terrainAsset22.uuid,terrainAsset22,classOfRecord));assert(restorePortableTerrainColliderAsset(freshPair25,terrainAsset22.uuid,terrainAsset22,classOfRecord));
const freshPopulation25={...populationComp,surfaceColliders:[],graphTerrainNodes:[]};
assert(restorePortableColliderSlots({components:[freshPopulation25]},[freshPair25,freshSingle25],classOfRecord,'surfaceColliders'));
assert.deepEqual(freshPopulation25.surfaceColliders,[freshPairCollider25,freshCollider25]);
assert(restorePortableTerrainSlots({components:[freshPopulation25]},[freshPair25],classOfRecord));
// V26: same-node Noise fields with Road/Extrude and both local/shared Graph.
const oldGraph26=graphComp.graphJson;
const noiseGraph26=JSON.parse(oldGraph26);
noiseGraph26.nodes.push({id:'NoiseA',type:'noise',input:'A',noiseMode:1});
noiseGraph26.nodes.find(n=>n.id==='Ribbon').input='NoiseA';
graphComp.graphJson=JSON.stringify(noiseGraph26);
roadComp.useNoiseLayers=true;tubeComp.useNoiseLayers=true;
root.children.unshift(roadNode,tubeNode,graphNode);
const field26=()=>({...typedNoise,enabled:true,spline:mainSpline,layers:typedNoise.layers.slice()});
const roadNoise26=field26(),tubeNoise26=field26(),graphNoise26=field26();
roadNode.components.push(roadNoise26);tubeNode.components.push(tubeNoise26);graphNode.components.push(graphNoise26);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,25),/requires authoring group V26/);
const groupV26=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,26),groupV26Text=serializeSplineAuthoringGroupJSON(groupV26);
const find26=(model,name)=>{const all=[];const walk=n=>{all.push(n);n.children.forEach(walk);};model.roots.forEach(walk);return all.find(n=>n.name===name);};
for(const name of ['Road','Tube','Graph']){
 const n=find26(groupV26,name);
 assert(n,`V26 fixture must include ${name}`);
 const field=n.components.find(c=>c.type==='Splines.SplineNoise');
 assert(field.enabled);assert.equal(field.settings.seed,typedNoise.seed);assert.equal(field.splineIndex,0);
 assert.equal(field.arrays.layers.length,typedNoise.layers.length);
 assert.deepEqual(field.arrays.layers[0].amplitude,[typedNoise.layers[0].amplitude.x,typedNoise.layers[0].amplitude.y,typedNoise.layers[0].amplitude.z]);
 if(name!=='Graph')assert.equal(n.components[0].settings.useNoiseLayers,true);
 else assert.equal(JSON.parse(n.components[0].settings.graphJson).nodes.find(n=>n.id==='NoiseA').noiseMode,1);
 const missing=JSON.parse(groupV26Text);const cell=find26(missing,name);
 cell.components=cell.components.filter(c=>c.type!=='Splines.SplineNoise');
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(missing)),/same-Node/);
}
assert(assertAuthoringGroupParity(groupV26,JSON.parse(groupV26Text)));
for(const value of [undefined,1,'true']){
 const bad=JSON.parse(groupV26Text);find26(bad,'Road').components[0].settings.useNoiseLayers=value;
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const noNoise26=JSON.parse(groupV26Text);find26(noNoise26,'Road').components[0].settings.useNoiseLayers=false;
assert.throws(()=>assertAuthoringGroupParity(groupV26,noNoise26),/readback mismatch.*useNoiseLayers/);
const down26=JSON.parse(groupV26Text);down26.version=25;
for(const name of ['Road','Tube'])delete find26(down26,name).components[0].settings.useNoiseLayers;
assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(down26)),/requires authoring group V26/);
const disabled26=JSON.parse(groupV26Text);find26(disabled26,'Graph').components.find(c=>c.type==='Splines.SplineNoise').enabled=false;
assert(parseSplineAuthoringGroupJSON(JSON.stringify(disabled26)));
const {portableComponentFields:fields26}=require('../src/SplineJsonInterop');
assert(!fields26(roadType,25).some(f=>f.key==='useNoiseLayers'));
assert(fields26(roadType,26).some(f=>f.key==='useNoiseLayers'&&f.dumpType==='Boolean'));
graphNode.components.pop();assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,26),/same-Node/);graphNode.components.push(graphNoise26);
// Shared graph snapshot uses the active asset rather than dormant local JSON.
const oldShared26=graphComp.graphAsset;
graphComp.graphAsset={kind:'cc.JsonAsset',uuid:'a6666666-6666-4666-8666-666666666666',json:noiseGraph26};graphComp.useGraphAsset=true;graphComp.graphJson=oldGraph26;
const shared26=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,26);
assert(find26(shared26,'Graph').components[0].sharedGraph.useAsset);
graphNode.components.pop();assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,26),/same-Node/);graphNode.components.push(graphNoise26);
graphComp.graphAsset=oldShared26;graphComp.useGraphAsset=false;graphComp.graphJson=JSON.stringify(noiseGraph26);
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,26)),groupV26Text);
// V27: a saved single-submesh Mesh source, explicit material, opt-in field.
const deformType='Splines.SplineMeshDeform';
const deformAsset27={...meshInput,allowDataAccess:true,struct:{primitives:[{}]},readAttribute(){return new Float32Array(9);},readIndices(){return new Uint16Array([0,1,2]);}};
const deform27={kind:deformType,enabled:true,spline:mainSpline,sourceMesh:deformAsset27,material:materialA,
 startProgress:.1,endProgress:.9,rangeMode:0,startDistance:0,endDistance:10,rebuildOnChange:false,showMeshGizmos:true,gizmoEdgeLimit:240,
 useNoiseLayers:true,axis:2,mode:1,repeatLayout:1,repeatCount:6,tileLength:2,flipFaces:false,widthScale:1.2,heightScale:.8,uvMode:2,uvTilesPerUnit:1.5,_generated:{}};
const deformRenderer27={kind:'cc.MeshRenderer',enabled:true,mesh:deform27._generated,sharedMaterials:[materialA]};
const deformNoise27=field26(),deformNode27={...asTransform(nodeTransform),name:'Deform V27',parent:root,children:[],components:[deform27,deformRenderer27,deformNoise27]};
root.children.push(deformNode27);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,26),/V27/);
const groupV27=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,27),groupV27Text=serializeSplineAuthoringGroupJSON(groupV27);
const deformRecord27=find26(groupV27,'Deform V27').components[0];
assert.equal(deformRecord27.meshUuid,meshInput.uuid);assert.deepEqual(deformRecord27.materialUuids,[materialA.uuid]);
assert.equal(deformRecord27.splineIndex,0);assert.equal(deformRecord27.settings.useNoiseLayers,true);assert.equal(deformRecord27.settings.repeatLayout,1);
assert(assertAuthoringGroupParity(groupV27,JSON.parse(groupV27Text)));
const {restorePortableDeformMesh}=require('../src/SplineJsonInterop');
assert(collectPortableAssetReferences(groupV27).some(r=>r.type==='cc.Mesh'&&r.uuid===meshInput.uuid));
const map27=createPortableAssetMapping(groupV27),mappedUuid27='f6666666-6666-4666-8666-666666666666@a1b2c';
map27.entries.find(e=>e.sourceUuid===meshInput.uuid).targetUuid=mappedUuid27;
assert.equal(find26(remapPortableAuthoringAssets(groupV27,JSON.stringify(map27)).model,'Deform V27').components[0].meshUuid,mappedUuid27);
for(const edit of [c=>c.meshUuid=null,c=>c.meshUuid='bad',c=>c.settings.repeatCount=0,c=>c.settings.repeatLayout=2,c=>c.settings.uvMode=3,c=>c.settings.endProgress=0,c=>c.settings.useNoiseLayers=1,c=>c.materialUuids=[]]){
 const bad=JSON.parse(groupV27Text);edit(find26(bad,'Deform V27').components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const missingField27=JSON.parse(groupV27Text);find26(missingField27,'Deform V27').components.pop();assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(missingField27)),/same-Node/);
for(const bad of [null,{...deformAsset27,allowDataAccess:false},{...deformAsset27,struct:{primitives:[{},{}]}},{...deformAsset27,kind:'cc.Material'}]){
 deform27.sourceMesh=bad;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,27),/readable single-submesh/);
}
deform27.sourceMesh=deformAsset27;
deformRenderer27.mesh={};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,27),/External Mesh/);deformRenderer27.mesh=deform27._generated;
const fresh27={...deform27,sourceMesh:null},freshNode27={components:[fresh27]};
assert.throws(()=>restorePortableDeformMesh(freshNode27,meshInput.uuid,{...deformAsset27,uuid:mappedUuid27},classOfRecord),/UUID mismatch/);
assert.equal(fresh27.sourceMesh,null);assert(restorePortableDeformMesh(freshNode27,meshInput.uuid,deformAsset27,classOfRecord));assert.equal(fresh27.sourceMesh,deformAsset27);
assert.throws(()=>restorePortableDeformMesh(freshNode27,meshInput.uuid,deformAsset27,classOfRecord),/empty Source Mesh/);
// V28: embedded dedicated Bender subtree and forward/external spline binding.
const benderType28='Splines.SplineObjectBender', benderRoot28={...asTransform(nodeTransform),name:'Bender V28',parent:groupNode,active:true,children:[],components:[]};
const benderPart28={...asTransform(nodeTransform),name:'Rest Part',parent:benderRoot28,active:false,children:[],components:[]};
benderPart28.position.x=2;benderRoot28.children.push(benderPart28);
const benderRenderer28={kind:'cc.MeshRenderer',node:benderPart28,enabled:false,mesh:{generated:true},sharedMaterials:[materialA]};
benderPart28.components.push(benderRenderer28);
const bender28={kind:benderType28,node:benderRoot28,enabled:true,spline:mainSpline,useNoiseLayers:true,layout:1,partGap:.25,axis:2,rangeMode:0,startProgress:0,endProgress:1,startDistance:0,endDistance:10,widthScale:1,heightScale:1,maxMeshes:64,previewInEditor:false,rebuildOnChange:false,showMeshGizmos:true,gizmoEdgeLimit:360,getRestMeshBindings:()=>[{renderer:benderRenderer28,sourceMesh:deformAsset27}]};
// Two Bender-only renderers share an additional imported Mesh and Material.
const onlyMesh28={...deformAsset27,uuid:'e8888888-8888-4888-8888-888888888888@a1b2c'};
const onlyMaterial28={kind:'cc.Material',uuid:'e9999999-9999-4999-8999-999999999999'};
const originalBindings28=bender28.getRestMeshBindings();
for(let i=0;i<2;i++){
 const node={...asTransform(nodeTransform),name:'Bender-only Part '+i,parent:benderRoot28,active:true,children:[],components:[]};
 const renderer={kind:'cc.MeshRenderer',node,enabled:true,mesh:{generated:true},sharedMaterials:[onlyMaterial28]};
 node.components.push(renderer);benderRoot28.children.push(node);originalBindings28.push({renderer,sourceMesh:onlyMesh28});
}
bender28.getRestMeshBindings=()=>originalBindings28;
benderRoot28.components.push(bender28,field26());groupNode.children.push(benderRoot28);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,27),/future schema/);
const groupV28=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,28),groupV28Text=serializeSplineAuthoringGroupJSON(groupV28);
// V29 adds precisely one required enum field to the Length Monitor.
monitorComp.lengthSpace=1;
const groupV29=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,29),groupV29Text=serializeSplineAuthoringGroupJSON(groupV29);
const record29=model=>{const records=[];const walk=n=>{records.push(...(n.components||[]).filter(c=>c.type===monitor.type));n.children.forEach(walk);};model.roots.forEach(walk);assert.equal(records.length,1);return records[0];};
assert.equal(record29(groupV29).settings.lengthSpace,1);
assert.equal(portableComponentFields(monitor.type,29).find(f=>f.key==='lengthSpace').dumpType,'Enum');
assert(assertAuthoringGroupParity(groupV29,parseSplineAuthoringGroupJSON(groupV29Text)));
assert.deepEqual(collectPortableAssetReferences(groupV29),collectPortableAssetReferences(groupV28));
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,28),/requires Local lengthSpace/);
for(const bad of [undefined,null,2,-1,.5,'1']){
 const model=JSON.parse(groupV29Text);record29(model).settings.lengthSpace=bad;
 assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(model)));
}
// V30 extends only Length Monitor fields and typed arrays.
class LengthThreshold30{constructor(){Object.assign(this,{kind:'Splines.SplineLengthThreshold',id:'threshold',enabled:true,threshold:10,hysteresis:0,onCrossAbove:[],onCrossBelow:[]});}}
const authoredRows30=[Object.assign(new LengthThreshold30(),{id:'low',threshold:5,hysteresis:.5}),Object.assign(new LengthThreshold30(),{id:'high',enabled:false,threshold:20,hysteresis:2})];
monitorComp.hysteresis=1.25;monitorComp.thresholds=authoredRows30;
const groupV30=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,30),groupV30Text=serializeSplineAuthoringGroupJSON(groupV30);
const thresholdRecord30=record29(groupV30);
assert.equal(thresholdRecord30.settings.hysteresis,1.25);
assert.equal(thresholdRecord30.settings.lengthSpace,1);
assert.deepEqual(thresholdRecord30.arrays.thresholds,[{id:'low',enabled:true,threshold:5,hysteresis:.5},{id:'high',enabled:false,threshold:20,hysteresis:2}]);
assert(assertAuthoringGroupParity(groupV30,parseSplineAuthoringGroupJSON(groupV30Text)));
assert.deepEqual(collectPortableAssetReferences(groupV30),collectPortableAssetReferences(groupV29));
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,29),/requires zero hysteresis/);
monitorComp.hysteresis=0;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,29),/requires empty additional thresholds/);
monitorComp.hysteresis=1.25;
for(const field of ['onCrossAbove','onCrossBelow']){
 authoredRows30[0][field]=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,30),/must be empty/);authoredRows30[0][field]=[];
}
for(const edit of [
 c=>delete c.settings.hysteresis,c=>c.settings.hysteresis=-1,c=>c.settings.hysteresis='1',
 c=>delete c.arrays.thresholds,c=>c.arrays.thresholds[1].id='low',c=>c.arrays.thresholds[0].id='bad\nid',
 c=>c.arrays.thresholds[0].id=' ',c=>c.arrays.thresholds[0].enabled=1,c=>c.arrays.thresholds[0].threshold=-1,
 c=>c.arrays.thresholds[0].hysteresis=-1,c=>c.arrays.thresholds[0].onCrossAbove=[],
 c=>c.arrays.thresholds=Array.from({length:65},(_,i)=>({id:String(i),enabled:true,threshold:1,hysteresis:0}))
]){
 const bad=JSON.parse(groupV30Text);edit(record29(bad));assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const fresh30={kind:monitor.type,thresholds:[]},cc30={...fakeCC,js:{getClassByName:n=>n==='Splines.SplineLengthThreshold'?LengthThreshold30:null}};
assert(restorePortableArrays({components:[fresh30]},monitor.type,thresholdRecord30.arrays,cc30,classOfRecord,undefined,30));
assert(fresh30.thresholds.every(r=>r instanceof LengthThreshold30&&r.onCrossAbove.length===0&&r.onCrossBelow.length===0));
assert.deepEqual(fresh30.thresholds.map(r=>[r.id,r.enabled,r.threshold,r.hysteresis]),[['low',true,5,.5],['high',false,20,2]]);
assert.throws(()=>restorePortableArrays({components:[fresh30]},monitor.type,thresholdRecord30.arrays,cc30,classOfRecord,undefined,30),/empty new/);
const unchanged30={kind:monitor.type,thresholds:[]};assert.throws(()=>restorePortableArrays({components:[unchanged30]},monitor.type,thresholdRecord30.arrays,{...cc30,js:{getClassByName:()=>null}},classOfRecord,undefined,30),/unavailable/);assert.deepEqual(unchanged30.thresholds,[]);
const mismatch30=JSON.parse(groupV30Text);record29(mismatch30).arrays.thresholds.reverse();assert.throws(()=>assertAuthoringGroupParity(groupV30,mismatch30),/typed array readback mismatch/);
// V31 projection settings and internal Node bindings, no runtime state.
const projector31='Splines.SplineProjector',positioner31='Splines.SplinePositioner';
const settings31={useProjectionRange:true,rangeStartT:.2,rangeEndT:.4,continuousTracking:true,trackingSeedT:.3,
 trackingHalfWidthT:.075,trackingMaxSeparation:2,trackingAutoReacquire:true,showProjectionRangeGizmos:true,
 alignToSpline:false,splineOffset:{x:0,y:1,z:0},previewInEditor:false};
const source31={...asTransform(nodeTransform),name:'Projection Source V31',parent:root,children:[],components:[]};
const marker31={...asTransform(nodeTransform),name:'Projection Marker V31',parent:root,children:[],components:[]};
const projectorComp31={kind:projector31,enabled:true,spline:null,...settings31,samples:128,autoProject:true,snapToSpline:true,
 enterExitRadius:1,notifyOnProject:false,onProject:[],onEnter:[],onExit:[],sourceNode:source31,projectedNode:marker31,_tracking:{anchor:.9}};
const positionerComp31={kind:positioner31,enabled:false,spline:otherRoot.components.find(c=>c.kind==='Splines.SplineContainer'),...settings31,
 projectionSamples:64,positionMode:0,progress:.5,distance:0,followDistance:-2,wrapClosed:true,rotationOffset:{x:0,y:0,z:0},
 followOnUpdate:true,target:marker31,followTarget:source31};
root.components.push(projectorComp31,positionerComp31);root.children.push(source31,marker31);
const groupV31=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,31),groupV31Text=serializeSplineAuthoringGroupJSON(groupV31);
// V32 captures the complete directed lane table, including disabled drafts.
class LaneMapping{constructor(){Object.assign(this,{kind:'Splines.SplineJunctionLaneMapping',entryIndex:0,exitIndex:1,fromLane:0,toLane:0});}}
constructors['Splines.SplineJunctionLaneMapping']=LaneMapping;
groupNode.children.unshift(junctionNode);
junctionComp.enableLaneMapping=true;linkA.laneCount=3;linkA.laneWidth=4;
junctionComp.laneMappings=[new LaneMapping(),Object.assign(new LaneMapping(),{fromLane:2,toLane:1}),
 Object.assign(new LaneMapping(),{entryIndex:1,exitIndex:0,fromLane:1,toLane:2})];
const groupV32=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,32),groupV32Text=serializeSplineAuthoringGroupJSON(groupV32);
const laneRecord32=model=>{let hit;const walk=n=>{hit=hit||n.components.find(c=>c.type===junctionType);n.children.forEach(walk);};model.roots.forEach(walk);return hit;};
const mapped32=laneRecord32(groupV32);
assert.equal(mapped32.settings.enableLaneMapping,true);
assert.equal(mapped32.arrays.connections[0].laneCount,3);assert.equal(mapped32.arrays.connections[0].laneWidth,4);
assert.equal(mapped32.arrays.laneMappings.length,3);
assert(assertAuthoringGroupParity(groupV32,parseSplineAuthoringGroupJSON(groupV32Text)));
junctionComp.enableLaneMapping=false;
const disabled32=laneRecord32(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,32));
assert.equal(disabled32.settings.enableLaneMapping,false);assert.deepEqual(disabled32.arrays,mapped32.arrays);
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,31),/Lane Mapping/);
for(const edit of [c=>c.settings.enableLaneMapping=1,c=>delete c.arrays.laneMappings,c=>c.arrays.connections[0].laneWidth=0,
 c=>c.arrays.connections[0].laneCount=33,c=>c.arrays.laneMappings[0].entryIndex=3,
 c=>c.arrays.laneMappings[0].exitIndex=0,c=>c.arrays.laneMappings[0].fromLane=3,c=>c.arrays.laneMappings[0].toLane=2,
 c=>c.arrays.laneMappings.push({...c.arrays.laneMappings[0]})]){
 const bad=JSON.parse(groupV32Text);edit(laneRecord32(bad));assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const altered32=JSON.parse(groupV32Text);laneRecord32(altered32).arrays.laneMappings[0].toLane=1;
assert.throws(()=>assertAuthoringGroupParity(groupV32,altered32),/typed array readback mismatch/);
const fresh32={kind:junctionType,enableLaneMapping:true,connections:[],laneMappings:[]};
assert(restorePortableArrays({components:[fresh32]},junctionType,mapped32.arrays,fakeCC,classOfRecord,[newA,newB],32));
assert(fresh32.laneMappings.every(r=>r instanceof LaneMapping));
assert.deepEqual(fresh32.connections.map(l=>l.spline),[freshB,freshA,freshB]);
assert.equal(fresh32.connections[0].laneWidth,4);
assert.equal(fresh32.laneMappings[1].fromLane,2);
junctionComp.laneMappings=[];linkA.laneCount=2;linkA.laneWidth=3.5;
groupNode.children.shift();
const records31=model=>{const rows=[];const walk=n=>{rows.push(...n.components.filter(c=>[projector31,positioner31].includes(c.type)));n.children.forEach(walk);};model.roots.forEach(walk);return rows;};
const [pr31,ps31]=records31(groupV31);assert.equal(pr31.type,projector31);assert.equal(ps31.type,positioner31);
assert.equal(pr31.nodeBindings.sourceNode,ps31.nodeBindings.followTarget);assert.equal(pr31.nodeBindings.projectedNode,ps31.nodeBindings.target);
assert.notEqual(pr31.nodeBindings.sourceNode,pr31.nodeBindings.projectedNode);
assert.equal(ps31.splineIndex,1);assert.equal(ps31.settings.followDistance,-2);assert.equal(pr31.settings.trackingSeedT,.3);
assert(!groupV31Text.includes('_tracking'));assert(assertAuthoringGroupParity(groupV31,parseSplineAuthoringGroupJSON(groupV31Text)));
assert.deepEqual(collectPortableAssetReferences(groupV31),collectPortableAssetReferences(groupV30));
assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,30),/V31/);
projectorComp31.onProject=[{}];assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,31),/must be empty/);projectorComp31.onProject=[];
projectorComp31.sourceNode={isValid:true};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,31),/outside/);projectorComp31.sourceNode=source31;
projectorComp31.previewInEditor=true;assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,31),/preview disabled/);projectorComp31.previewInEditor=false;
for(const edit of [c=>c.settings.trackingHalfWidthT=0,c=>c.settings.trackingMaxSeparation=-1,c=>c.settings.previewInEditor=true,
 c=>c.settings.trackingSeedT=2,c=>c.nodeBindings.sourceNode=127,c=>delete c.nodeBindings.projectedNode,c=>c.settings._tracking={anchor:.8}]){
 const bad=JSON.parse(groupV31Text);edit(records31(bad)[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));
}
const changed31=JSON.parse(groupV31Text);const changedPr=records31(changed31)[0];
[changedPr.nodeBindings.sourceNode,changedPr.nodeBindings.projectedNode]=[changedPr.nodeBindings.projectedNode,changedPr.nodeBindings.sourceNode];
assert.throws(()=>assertAuthoringGroupParity(groupV31,changed31),/Node binding readback mismatch/);
const newOwner31={kind:projector31,sourceNode:null,projectedNode:null};
assert(restorePortableSplineReference({components:[newOwner31]},source31,projector31,classOfRecord,'sourceNode'));
assert.equal(newOwner31.sourceNode,source31);
assert.throws(()=>restorePortableSplineReference({components:[newOwner31]},marker31,projector31,classOfRecord,'sourceNode'),/empty/);
assert.throws(()=>restorePortableSplineReference({components:[newOwner31]},marker31,projector31,classOfRecord,'target'),/Unsupported/);
root.components=root.components.filter(c=>c!==projectorComp31&&c!==positionerComp31);
root.children=root.children.filter(n=>n!==source31&&n!==marker31);
delete monitorComp.hysteresis;delete monitorComp.thresholds;
const default30=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,30);
assert.equal(record29(default30).settings.hysteresis,0);assert.deepEqual(record29(default30).arrays.thresholds,[]);
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,29)),groupV29Text);
const local29=JSON.parse(groupV29Text);record29(local29).settings.lengthSpace=0;
assert.throws(()=>assertAuthoringGroupParity(groupV29,local29),/Portable component readback mismatch/);
monitorComp.lengthSpace=0;
const explicitLocal=captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,29);
assert.equal(record29(explicitLocal).settings.lengthSpace,0);
delete monitorComp.lengthSpace;
assert.deepEqual(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,29),explicitLocal);
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,28)),groupV28Text);
const node28=find26(groupV28,'Bender V28'),record28=node28.components[0];
assert.equal(record28.type,benderType28);assert.equal(record28.splineIndex,0);assert.equal(record28.settings.layout,1);assert.equal(record28.settings.useNoiseLayers,true);
assert.deepEqual(node28.children,[]);assert.equal(record28.benderHierarchy.nodes.length,4);assert.equal(record28.benderHierarchy.nodes[1].renderer.meshUuid,meshInput.uuid);
assert.equal(record28.benderHierarchy.nodes[1].renderer.materialUuid,materialA.uuid);assert.equal(record28.benderHierarchy.nodes[1].active,false);
assert(assertAuthoringGroupParity(groupV28,JSON.parse(groupV28Text)));
assert.equal(groupAuthoringStats(groupV28).nodes,groupAuthoringStats(groupV27).nodes+4);
for(const edit of [
 (n,c)=>c.splineIndex=null,(n,c)=>c.splineIndex=31,(n,c)=>c.settings.maxMeshes=0,(n,c)=>c.settings.endProgress=0,
 (n,c)=>n.components.pop(),(n,c)=>c.benderHierarchy.nodes[0].name='Mismatch',
 (n,c)=>c.benderHierarchy.nodes[0].localTransform.position[0]=3,(n,c)=>n.children.push({}),
 (n,c)=>c.benderHierarchy.nodes[1].renderer.materialUuid=meshInput.uuid
]){const bad=JSON.parse(groupV28Text),n=find26(bad,'Bender V28');edit(n,n.components[0]);assert.throws(()=>parseSplineAuthoringGroupJSON(JSON.stringify(bad)));}
const changed28=JSON.parse(groupV28Text);find26(changed28,'Bender V28').components[0].benderHierarchy.nodes[1].active=true;
assert.throws(()=>assertAuthoringGroupParity(groupV28,changed28),/Bender hierarchy readback mismatch/);
const refs28=collectPortableAssetReferences(groupV28);
assert.equal(refs28.length,collectPortableAssetReferences(groupV27).length+2);
assert.deepEqual(refs28.filter(r=>r.uuid===onlyMesh28.uuid),[{uuid:onlyMesh28.uuid,type:'cc.Mesh',label:'Object Bender Source Mesh'}]);
assert.deepEqual(refs28.filter(r=>r.uuid===onlyMaterial28.uuid),[{uuid:onlyMaterial28.uuid,type:'cc.Material',label:'Object Bender Material'}]);
const mappedOnlyMesh28='eaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa@b1c2',mappedOnlyMaterial28='ebbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const mapping28=createPortableAssetMapping(groupV28);mapping28.entries.find(e=>e.sourceUuid===meshInput.uuid).targetUuid=mappedUuid27;
mapping28.entries.find(e=>e.sourceUuid===onlyMesh28.uuid).targetUuid=mappedOnlyMesh28;
mapping28.entries.find(e=>e.sourceUuid===onlyMaterial28.uuid).targetUuid=mappedOnlyMaterial28;
const mapped28=remapPortableAuthoringAssets(groupV28,JSON.stringify(mapping28)).model;
assert.equal(find26(mapped28,'Bender V28').components[0].benderHierarchy.nodes[1].renderer.meshUuid,mappedUuid27);
assert.equal(record28.benderHierarchy.nodes[1].renderer.meshUuid,meshInput.uuid);
assert(find26(mapped28,'Bender V28').components[0].benderHierarchy.nodes.slice(2).every(n=>n.renderer.meshUuid===mappedOnlyMesh28&&n.renderer.materialUuid===mappedOnlyMaterial28));
assert(record28.benderHierarchy.nodes.slice(2).every(n=>n.renderer.meshUuid===onlyMesh28.uuid&&n.renderer.materialUuid===onlyMaterial28.uuid));
const merged28=createPortableAssetMapping(groupV28);merged28.entries.find(e=>e.sourceUuid===onlyMesh28.uuid).targetUuid=meshInput.uuid;
assert.throws(()=>remapPortableAuthoringAssets(groupV28,JSON.stringify(merged28)),/merge distinct/);
bender28.spline={...mainSpline};assert.throws(()=>captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,28),/outside/);bender28.spline=mainSpline;
groupNode.children.pop();
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,27)),groupV27Text);
root.children.pop();
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,26)),groupV26Text);
roadNode.components.pop();tubeNode.components.pop();graphNode.components.pop();root.children.splice(0,3);
roadComp.useNoiseLayers=false;tubeComp.useNoiseLayers=false;graphComp.graphJson=oldGraph26;
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,25)),groupV25Text);
terrainNode22.components.pop();parentBranch17.children.pop();populationComp.surfaceColliders=priorSurface25;populationComp.obstacleColliders=priorObstacles25;
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,24)),groupV24Text);
root.children.splice(-2);populationComp.occupancyPeerNodes=[];populationComp.occupancyPriority=0;populationComp.populationGraphJson=beforePeers24;
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,23)),groupV23Text);
populationComp.graphMaterialNodes=[];populationComp.populationGraphJson=beforeMaterial23;parentBranch17.children.pop();
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,22)),groupV22Text);
populationComp.graphTerrainNodes=[];populationComp.populationGraphJson=beforeTerrain22;parentBranch17.children.pop();
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,21)),groupV21Text);
parentBranch17.children.pop();populationComp.obstacleColliders=[box18,capsule19];populationComp.surfaceColliders=[sphere19,capsule19,box18];
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,20)),groupV20Text);
populationComp.surfaceColliders=[];populationComp.populationGraphJson=beforeSurface20;populationComp.obstacleColliders=[capsule19,box18,sphere19,capsule19];
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,19)),groupV19Text);
parentBranch17.children.splice(-2);
populationComp.obstacleColliders=[box18,box18];
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,18)),groupV18Text);
populationComp.obstacleColliders=[];populationComp.populationGraphJson=savedGraph18;populationComp.populationGraphAsset=savedAsset18;
parentBranch17.children.pop();
groupNode.children.pop();
Object.assign(populationComp,{modifiers:null,noise:null,parentNode:null});
assert.equal(serializeSplineAuthoringGroupJSON(captureSplineAuthoringGroup(['G'],resolveGroup,classOfRecord,11)),groupV11Text);
root.children.shift();
const commands=[];let selected=['source'],next=0,removed=0,snapshots=0;
let failWrite=false,failSnapshot=false,failRefresh=false,failAuthorReadback=false,failGroupReadback=false,failPortableReadback=false,failTypedRestore=false,failReferenceRestore=false,failJunctionRestore=false,failTrafficRestore=false,failRoadSources=false,failGraphRebuild=false,failPrefabAsset=false,failPrefabRestore=false,failMaterialAsset=false,failMaterialRestore=false,failGraphInputAsset=false,failGraphInputRestore=false,failSharedAsset=false,failSharedRestore=false,failMappedAsset=false,mappedReadback=false;
let benderAssetFailure28='',benderSceneFailure28='',lengthReadback29=false,lengthMissing29=false,lengthReadback30=false,projectionReadback31=false;
const portableByNode=new Map();
global.Editor={
 Selection:{getSelected:()=>selected,clear(){selected=[];},select(_kind,id){selected=[id];}},
 Message:{request:async (channel,method,payload)=>{
   if(channel==='asset-db'&&method==='query-asset-info'){
     commands.push({method,payload});
     if([mappedPrefab,mappedMesh,mappedShared].includes(payload))return failMappedAsset?null:{uuid:payload,type:payload===mappedPrefab?'cc.Prefab':payload===mappedMesh?'cc.Mesh':'cc.JsonAsset'};
     if(payload===sharedGeometry.uuid||payload===sharedPopulation.uuid)return failSharedAsset?null:{uuid:payload,type:'cc.JsonAsset'};
     if(payload===densityMesh23.uuid)return failGraphInputAsset?null:{uuid:payload,type:'cc.Mesh'};
     if(payload===terrainAsset22.uuid)return failGraphInputAsset?null:{uuid:payload,type:'cc.TerrainAsset'};
     if(payload===onlyMesh28.uuid||payload===mappedOnlyMesh28)return benderAssetFailure28==='missing'?null:{uuid:payload,type:'cc.Mesh'};
     if(payload===onlyMaterial28.uuid||payload===mappedOnlyMaterial28)return {uuid:payload,type:benderAssetFailure28==='wrong-type'?'cc.Prefab':'cc.Material'};
     if(payload===mappedUuid27)return {uuid:payload,type:'cc.Mesh'};
     if(payload===meshInput.uuid||payload===profileInput.uuid)return failGraphInputAsset?null:{uuid:payload,type:payload===meshInput.uuid?'cc.Mesh':'cc.JsonAsset'};
     if([materialA.uuid,materialB.uuid].includes(payload))return {uuid:payload,type:failMaterialAsset?'cc.Prefab':'cc.Material'};
     return failPrefabAsset?null:{uuid:payload,type:'cc.Prefab'};
   }
   assert.equal(channel,'scene');commands.push({method,payload});
   if(method==='query-component-has-script')return true;
   if(method==='execute-scene-script'){
     if(payload.method==='querySpline')return {found:true,rootUuid:'source',parentUuid:'parent',knots:[]};
     if(payload.method==='queryJsonGeometry')return {ok:true,...scene};
     if(payload.method==='querySplineAuthoringGroup'){
       const model=JSON.parse(payload.args[1]===32?groupV32Text:payload.args[1]===31?groupV31Text:payload.args[1]===30?groupV30Text:payload.args[1]===29?groupV29Text:payload.args[1]===28?groupV28Text:payload.args[1]===27?groupV27Text:payload.args[1]===26?groupV26Text:payload.args[1]===25?groupV25Text:payload.args[1]===24?groupV24Text:payload.args[1]===23?groupV23Text:payload.args[1]===22?groupV22Text:payload.args[1]===21?groupV21Text:payload.args[1]===20?groupV20Text:payload.args[1]===19?groupV19Text:payload.args[1]===18?groupV18Text:payload.args[1]===17?groupV17Text:payload.args[1]===16?groupV16Text:payload.args[1]===15?(mappedReadback?JSON.stringify(mappedGroup):groupV15Text):payload.args[1]===14?groupV14Text:payload.args[1]===13?groupV13Text:payload.args[1]===12?groupV12Text:payload.args[1]===11?groupV11Text:payload.args[1]===10?groupV10Text:payload.args[1]===9?groupV9Text:payload.args[1]===8?groupV8Text:payload.args[1]===7?groupV7Text:payload.args[1]===6?groupV6Text:payload.args[1]===5?groupV5Text:payload.args[1]===4?groupV4Text:payload.args[1]===3?groupV3Text:payload.args[1]===true?groupV2Text:groupText);
       if(projectionReadback31&&model.version===31){const c=records31(model)[0];[c.nodeBindings.sourceNode,c.nodeBindings.projectedNode]=[c.nodeBindings.projectedNode,c.nodeBindings.sourceNode];}
       if(lengthReadback30&&model.version===30)record29(model).arrays.thresholds.reverse();
       if(lengthReadback29&&model.version===29)record29(model).settings.lengthSpace=0;
       if(benderSceneFailure28==='parity'&&model.version===28)find26(model,'Bender V28').components[0].benderHierarchy.nodes[1].active=true;
       if(failPortableReadback&&model.version===2)model.roots[0].children[0].components[0].settings.threshold=999;
       if(failGroupReadback)model.roots[0].children[1].authoring.knots[0].mode=4;
       return {ok:true,model};
     }
     if(payload.method==='queryAuthoringGroupWrapper')return {ok:true};
     if(payload.method==='restoreAuthoringSplineReference'){
       if(payload.args[4]==='conflictRoadSources'&&failRoadSources)return {ok:false,error:'Road source restore failed'};
       if(payload.args[2]===trafficType&&failTrafficRestore)return {ok:false,error:'Traffic reference restore failed'};
       return failReferenceRestore?{ok:false,error:'Reference restore failed'}:{ok:true};
     }
     if(payload.method==='restoreAuthoringComponentArrays'){
       if(payload.args[2]===junctionType&&failJunctionRestore)return {ok:false,error:'Junction restore failed'};
       return failTypedRestore?{ok:false,error:'Typed restore failed'}:{ok:true};
     }
     if(payload.method==='querySplineAuthoring'){
       const model=JSON.parse(authorText);
       if(failAuthorReadback&&payload.args[0]!=='source')model.knots[1].mode=4;
       return {ok:true,model};
     }
     if(payload.method==='restoreAuthoringSharedGraphAsset')return failSharedRestore?{ok:false,error:'Shared Graph content mismatch'}:{ok:true};
     if(payload.method==='restoreAuthoringMaterialSourceAssets')return failGraphInputRestore?{ok:false,error:'Material source restore failed'}:{ok:true};
     if(payload.method==='restoreAuthoringTerrainColliderAsset')return failGraphInputRestore?{ok:false,error:'TerrainCollider asset restore failed'}:{ok:true};
     if(payload.method==='restoreAuthoringTerrainAsset')return failGraphInputRestore?{ok:false,error:'Terrain asset restore failed'}:{ok:true};
     if(payload.method==='restoreAuthoringBenderRestAssets')return benderSceneFailure28==='bind'?{ok:false,error:'Bender rest bind failed'}:{ok:true,renderers:payload.args[2].nodes.filter(n=>n.renderer).length};
     if(payload.method==='verifyPortableAuthoringBender')return benderSceneFailure28==='verify'?{ok:false,error:'Bender verify failed'}:{ok:true,renderers:3,preview:false};
     if(payload.method==='restoreAuthoringDeformMeshAsset')return failGraphInputRestore?{ok:false,error:'Source Mesh restore failed'}:{ok:true};
     if(payload.method==='rebuildPortableAuthoringDeform')return failGraphRebuild?{ok:false,error:'Mesh Deform rebuild failed'}:{ok:true};
     if(payload.method==='restoreAuthoringColliderMeshAsset')return failGraphInputRestore?{ok:false,error:'Collider Mesh restore failed'}:{ok:true};
     if(payload.method==='restoreAuthoringGraphInputAssets')return failGraphInputRestore?{ok:false,error:'Graph input restore failed'}:{ok:true};
     if(payload.method==='restoreAuthoringMaterialAssets')return failMaterialRestore?{ok:false,error:'Material restore failed'}:{ok:true};
     if(payload.method==='restoreAuthoringPrefabAssets')return failPrefabRestore?{ok:false,error:'Prefab restore failed'}:{ok:true};
     if(payload.method==='rebuildPortableAuthoringGraph')return failGraphRebuild?{ok:false,error:'Graph rebuild failed'}:{ok:true};
     if(payload.method==='refreshPreview'){
       if(failRefresh)throw Error('Preview unavailable');
       return {ok:true};
     }
     throw Error('Unexpected Scene request '+payload.method);
   }
   if(method==='create-node')return 'new-'+(++next);
   if(method==='create-component'){
     if([monitor.type,modifier.type,noise.type,speed.type,triggerType,trackType,junctionType,trafficType,roadType,extrudeType,graphType,populationType,deformType,benderType28,projector31,positioner31,'cc.BoxCollider','cc.SphereCollider','cc.CapsuleCollider','cc.MeshCollider','cc.Terrain','cc.MeshRenderer','cc.TerrainCollider'].includes(payload.component)){
       const list=portableByNode.get(payload.uuid)||[];list.push(payload.component);portableByNode.set(payload.uuid,list);
     }
     return true;
   }
   if(method==='query-node'&&portableByNode.has(payload)){
     return {__comps__:[{type:'Splines.SplineContainer',value:{}},...portableByNode.get(payload).map(type=>{
       const value=Object.fromEntries(portableComponentFields(type,32).filter(f=>!lengthMissing29||f.key!=='lengthSpace').map(f=>[f.key,{type:f.dumpType}]));
       value.enabled={type:'Boolean'};return {type,value};
     })]};
   }
   if(method==='query-node')return {__comps__:[{type:'Splines.SplineKnot',value:{
       mode:{type:'Enum'},tangentIn:{type:'cc.Vec3'},tangentOut:{type:'cc.Vec3'},
       tangentsInKnotSpace:{type:'Boolean'}
   }}]};
   if(method==='set-property'){
     if(failWrite&&payload.path==='__comps__.0.tangentIn'){
       failWrite=false;return false;
     }
     return true;
   }
   if(method==='snapshot'){
     snapshots++;
     return !failSnapshot;
   }
   if(method==='remove-node'){removed++;return true;}
   throw Error('Unexpected Editor request '+method);
 }}
};
const methods=require(path.resolve(__dirname,'../dist/main.js')).methods;
(async()=>{
  let result=await methods.exportSplineJSON();
  assert(result.ok,result.error);assert.equal(result.knots,scene.knots.length);
  assert.equal(result.json,text);
  assert.equal(next,0,'Read-only export must not mutate Scene');
  assert.equal(snapshots,0,'Read-only export does not snapshot');
  result=await methods.importSplineJSON(text);
  assert(result.ok,result.error);assert.equal(result.knots,scene.knots.length);
  assert.equal(result.closed,true);assert.equal(result.reversed,true);assert.equal(result.dimension,0);
  assert.equal(snapshots,1);
  assert(commands.some(c=>c.method==='create-node'&&c.payload.parent==='parent'),'Create sibling');
  assert(commands.some(c=>c.method==='set-property'&&c.payload.path==='rotation'&&c.payload.dump.type==='cc.Quat'));
  assert(commands.some(c=>c.method==='set-property'&&c.payload.path==='scale'&&c.payload.dump.value.z===-1));
  assert(commands.some(c=>c.method==='set-property'&&c.payload.path==='__comps__.0.samplesPerCurve'&&c.payload.dump.value===48));
  assert(commands.some(c=>c.method==='set-property'&&c.payload.path==='__comps__.0.dimension'&&c.payload.dump.value===0));
  assert(commands.some(c=>c.method==='set-property'&&c.payload.path==='__comps__.0.reversed'&&c.payload.dump.value===true));
  assert(commands.some(c=>c.method==='set-property'&&c.payload.path==='__comps__.0.tangentsInKnotSpace'&&c.payload.dump.value===false));
  const oldNodes=next,oldSnapshots=snapshots;
  const badResult=await methods.importSplineJSON('{"format":"unknown"}');
  assert.equal(badResult.ok,false);assert.equal(next,oldNodes);assert.equal(snapshots,oldSnapshots);
  selected=['source'];failWrite=true;
  result=await methods.importSplineJSON(text);
  assert.equal(result.ok,false);assert.equal(removed,1);
  assert.equal(snapshots,oldSnapshots,'Failed writes must not snapshot');
  selected=['source'];failSnapshot=true;
  result=await methods.importSplineJSON(text);
  assert.equal(result.ok,false);assert.equal(removed,2,'Failed snapshot attempts cleanup');
  failSnapshot=false;
  selected=['source'];failRefresh=true;
  result=await methods.importSplineJSON(text);
  assert(result.ok,'Refresh failure after commit must not delete imported spline');
  assert.equal(removed,2);failRefresh=false;
  selected=['source'];
  const authorStart=commands.length,authorNodes=next,authorSnapshots=snapshots,authorRemoved=removed;
  result=await methods.exportSplineAuthoringJSON();
  assert(result.ok,result.error);assert.equal(result.json,authorText);
  assert.equal(next,authorNodes);assert.equal(snapshots,authorSnapshots);
  result=await methods.importSplineAuthoringJSON(authorText);
  assert(result.ok,result.error);assert.equal(result.verified,true);
  assert.equal(next,authorNodes+6); // root + 3 Knots + 2 direct handle Nodes
  assert.equal(snapshots,authorSnapshots+1);
  const writes=commands.slice(authorStart).filter(c=>c.method==='set-property');
  assert(writes.some(c=>c.payload.path==='__comps__.0.mode'&&c.payload.dump.value===3));
  assert(writes.some(c=>c.payload.path==='__comps__.0.tangentInHandle'&&/^new-/.test(c.payload.dump.value)));
  assert(writes.some(c=>c.payload.path==='__comps__.0.tangentOutHandle'&&/^new-/.test(c.payload.dump.value)));
  assert(writes.some(c=>c.payload.path==='__comps__.0.editTangentHandles'&&c.payload.dump.value===true));
  selected=['source'];failAuthorReadback=true;
  result=await methods.importSplineAuthoringJSON(authorText);
  assert.equal(result.ok,false);assert.match(result.error,/readback mismatch/);
  assert.equal(removed,authorRemoved+1);assert.equal(snapshots,authorSnapshots+1);
  failAuthorReadback=false;
  const invalidAuthorNodes=next;
  result=await methods.importSplineAuthoringJSON(authorMutate(x=>x.knots[0].handleIn='source-uuid'));
  assert.equal(result.ok,false);assert.equal(next,invalidAuthorNodes);assert.equal(snapshots,authorSnapshots+1);
  selected=['source'];
  const groupNodes=next,groupShots=snapshots,groupRemoved=removed;
  result=await methods.exportSplineAuthoringGroupJSON();
  assert(result.ok,result.error);assert.equal(result.json,groupText);assert.equal(next,groupNodes);assert.equal(snapshots,groupShots);
  result=await methods.importSplineAuthoringGroupJSON(groupText);
  assert(result.ok,result.error);assert.equal(result.verified,true);assert.equal(result.splines,2);assert.equal(result.knots,6);
  assert.equal(next,groupNodes+14); // wrapper + group + two authored spline trees
  assert.equal(snapshots,groupShots+1);
  const wrapperId=result.root;
  const newGroup=commands.find(c=>c.method==='create-node'&&c.payload.parent===wrapperId);
  assert.equal(newGroup.payload.name,'Roads');
  selected=['source'];failGroupReadback=true;
  const beforeFailure=next;
  result=await methods.importSplineAuthoringGroupJSON(groupText);
  assert.equal(result.ok,false);assert.match(result.error,/readback mismatch/);
  assert.equal(removed,groupRemoved+1);assert.equal(snapshots,groupShots+1);
  assert.equal(commands.filter(c=>c.method==='remove-node').at(-1).payload.uuid,'new-'+(beforeFailure+1));
  failGroupReadback=false;
  selected=['source'];
  const portableShots=snapshots,portableRemoved=removed,portableStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(true);
  assert(result.ok,result.error);assert.equal(result.json,groupV2Text);assert.equal(result.components,2);
  result=await methods.importSplineAuthoringGroupJSON(groupV2Text);
  assert(result.ok,result.error);assert.equal(result.components,2);assert.equal(snapshots,portableShots+1);
  const portableWrites=commands.slice(portableStart).filter(c=>c.method==='set-property');
  assert(portableWrites.some(c=>c.payload.path==='__comps__.1.threshold'&&c.payload.dump.value===20));
  assert(portableWrites.some(c=>c.payload.path==='__comps__.1.enabled'&&c.payload.dump.value===false));
  assert(portableWrites.some(c=>c.payload.path==='__comps__.1.seed'&&c.payload.dump.value===-123));
  selected=['source'];failPortableReadback=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV2Text);
  assert.equal(result.ok,false);assert.match(result.error,/Portable component readback mismatch/);
  assert.equal(removed,portableRemoved+1);assert.equal(snapshots,portableShots+1);failPortableReadback=false;
  selected=['source'];
  const typedShots=snapshots,typedRemoved=removed,typedStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(3);
  assert(result.ok,result.error);assert.equal(result.json,groupV3Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV3Text);
  assert(result.ok,result.error);assert.equal(result.components,4);assert.equal(snapshots,typedShots+1);
  const typedCalls=commands.slice(typedStart).filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringComponentArrays');
  assert.equal(typedCalls.length,3);
  assert(typedCalls.every(c=>c.payload.args[0]===result.root&&c.payload.args[1]!==result.root));
  assert.deepEqual(typedCalls.find(c=>c.payload.args[2]===noise.type).payload.args[3],noiseArrays);
  selected=['source'];failTypedRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV3Text);
  assert.equal(result.ok,false);assert.match(result.error,/Typed restore failed/);
  assert.equal(removed,typedRemoved+1);assert.equal(snapshots,typedShots+1);failTypedRestore=false;
  selected=['source'];
  const refShots=snapshots,refRemoved=removed,refStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(4);
  assert(result.ok,result.error);assert.equal(result.json,groupV4Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV4Text);
  assert(result.ok,result.error);assert.equal(snapshots,refShots+1);
  const refCalls=commands.slice(refStart).filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference');
  assert.equal(refCalls.length,3);
  assert(refCalls.every(c=>c.payload.args[0]===result.root&&c.payload.args[3]!==result.root));
  assert.equal(refCalls[0].payload.args[3],refCalls[1].payload.args[3]);
  assert.equal(refCalls[2].payload.args[3],refCalls[0].payload.args[1]);
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV4Text);
  assert.equal(result.ok,false);assert.match(result.error,/Reference restore failed/);
  assert.equal(removed,refRemoved+1);assert.equal(snapshots,refShots+1);failReferenceRestore=false;
  selected=['source'];
  const eventShots=snapshots,eventRemoved=removed,eventStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(5);
  assert(result.ok,result.error);assert.equal(result.json,groupV5Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV5Text);
  assert(result.ok,result.error);assert.equal(result.components,6);assert.equal(snapshots,eventShots+1);
  const eventCalls=commands.slice(eventStart).filter(c=>c.method==='execute-scene-script');
  assert(eventCalls.some(c=>c.payload.method==='restoreAuthoringComponentArrays'&&c.payload.args[2]===trackType));
  assert(eventCalls.some(c=>c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[2]===triggerType));
  assert(eventCalls.some(c=>c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[2]===trackType));
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV5Text);
  assert.equal(result.ok,false);assert.equal(removed,eventRemoved+1);assert.equal(snapshots,eventShots+1);failReferenceRestore=false;
  selected=['source'];
  const junctionShots=snapshots,junctionRemoved=removed,junctionStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(6);
  assert(result.ok,result.error);assert.equal(result.json,groupV6Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV6Text);
  assert(result.ok,result.error);assert.equal(result.components,7);assert.equal(snapshots,junctionShots+1);
  const networkCalls=commands.slice(junctionStart);
  const junctionCall=networkCalls.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringComponentArrays'&&c.payload.args[2]===junctionType);
  assert(junctionCall);assert.equal(junctionCall.payload.args[0],result.root);
  assert.deepEqual(junctionCall.payload.args[3],junctionV6.arrays);
  const targetIds=junctionCall.payload.args[4];assert.equal(targetIds.length,2);assert.notEqual(targetIds[0],targetIds[1]);
  assert(!targetIds.includes(junctionCall.payload.args[1]));
  assert(networkCalls.indexOf(junctionCall)>networkCalls.map(c=>c.method).lastIndexOf('create-node'));
  selected=['source'];failJunctionRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV6Text);
  assert.equal(result.ok,false);assert.match(result.error,/Junction restore failed/);
  assert.equal(removed,junctionRemoved+1);assert.equal(snapshots,junctionShots+1);failJunctionRestore=false;
  selected=['source'];
  const trafficShots=snapshots,trafficRemoved=removed,trafficStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(7);assert(result.ok,result.error);assert.equal(result.json,groupV7Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV7Text);assert(result.ok,result.error);assert.equal(result.components,8);assert.equal(snapshots,trafficShots+1);
  const trafficCalls=commands.slice(trafficStart).filter(c=>c.method==='execute-scene-script');
  const trafficBinding=trafficCalls.find(c=>c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[2]===trafficType);
  const restoredJunction=trafficCalls.find(c=>c.payload.method==='restoreAuthoringComponentArrays'&&c.payload.args[2]===junctionType);
  assert(trafficBinding&&restoredJunction);assert.equal(trafficBinding.payload.args[3],restoredJunction.payload.args[1]);
  assert(trafficCalls.indexOf(trafficBinding)>trafficCalls.indexOf(restoredJunction));
  selected=['source'];failTrafficRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV7Text);assert.equal(result.ok,false);assert.match(result.error,/Traffic reference restore failed/);assert.equal(removed,trafficRemoved+1);assert.equal(snapshots,trafficShots+1);failTrafficRestore=false;
  selected=['source'];
  const rendererShots=snapshots,rendererStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(8);assert(result.ok,result.error);assert.equal(result.json,groupV8Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV8Text);assert(result.ok,result.error);assert.equal(result.components,10);assert.equal(snapshots,rendererShots+1);
  const rendererCalls=commands.slice(rendererStart);
  const modifierBinding=rendererCalls.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='modifiers');
  assert(modifierBinding);assert.equal(modifierBinding.payload.args[2],roadType);
  assert(rendererCalls.some(c=>c.method==='set-property'&&c.payload.path.endsWith('.asphaltColor')&&c.payload.dump.value.r===20));
  selected=['source'];
  const roadShots=snapshots,roadRemoved=removed,roadStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(9);assert(result.ok,result.error);assert.equal(result.json,groupV9Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV9Text);assert(result.ok,result.error);assert.equal(result.components,11);assert.equal(snapshots,roadShots+1);
  const sourceCalls=commands.slice(roadStart).filter(c=>c.method==='execute-scene-script');
  const sources=sourceCalls.find(c=>c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='conflictRoadSources');
  assert(sources);assert.equal(sources.payload.args[3].length,3);assert.equal(sources.payload.args[3][0],sources.payload.args[3][2]);assert.notEqual(sources.payload.args[3][0],sources.payload.args[3][1]);
  assert(sourceCalls.indexOf(sources)>sourceCalls.findIndex(c=>c.payload.args[4]==='modifiers'));
  selected=['source'];failRoadSources=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV9Text);assert.equal(result.ok,false);assert.match(result.error,/Road source restore failed/);assert.equal(removed,roadRemoved+1);assert.equal(snapshots,roadShots+1);failRoadSources=false;
  selected=['source'];
  const graphShots=snapshots,graphRemoved=removed,graphStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(10);assert(result.ok,result.error);assert.equal(result.json,groupV10Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV10Text);assert(result.ok,result.error);assert.equal(result.components,5);assert.equal(snapshots,graphShots+1);
  const graphCalls=commands.slice(graphStart).filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[2]===graphType);
  assert.equal(graphCalls.length,3);assert(graphCalls.some(c=>c.payload.args[4]==='splineB'));assert(graphCalls.some(c=>c.payload.args[4]==='splineC'));
  const rebuildCall=commands.slice(graphStart).find(c=>c.method==='execute-scene-script'&&c.payload.method==='rebuildPortableAuthoringGraph');
  assert(rebuildCall);assert.equal(rebuildCall.payload.args[0],result.root);assert.equal(rebuildCall.payload.args[1],graphCalls[0].payload.args[1]);assert(commands.indexOf(rebuildCall)>commands.indexOf(graphCalls[2]));
  selected=['source'];failGraphRebuild=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV10Text);assert.equal(result.ok,false);assert.match(result.error,/Graph rebuild failed/);assert.equal(removed,graphRemoved+1);assert.equal(snapshots,graphShots+1);failGraphRebuild=false;
  selected=['source'];
  const popShots=snapshots,popRemoved=removed,popStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(11);assert(result.ok,result.error);assert.equal(result.json,groupV11Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV11Text);assert(result.ok,result.error);assert.equal(result.components,5);assert.equal(snapshots,popShots+1);
  const popCalls=commands.slice(popStart);
  const popRefs=popCalls.filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[2]===populationType);
  assert.equal(popRefs.length,2);assert(popRefs.some(c=>c.payload.args[4]==='graphSplineB'));assert(popRefs.some(c=>c.payload.args[4]==='graphSplineC'));
  assert(popCalls.some(c=>c.method==='set-property'&&c.payload.path.endsWith('.spawnOnStart')&&c.payload.dump.value===false));
  assert(!popCalls.some(c=>c.method==='execute-scene-script'&&/spawnPopulation|respawn/i.test(c.payload.method)));
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV11Text);assert.equal(result.ok,false);assert.equal(removed,popRemoved+1);assert.equal(snapshots,popShots+1);failReferenceRestore=false;
  selected=['source'];
  const assetShots=snapshots,assetRemoved=removed,assetStart=commands.length,assetNodes=next;
  result=await methods.exportSplineAuthoringGroupJSON(12);assert(result.ok,result.error);assert.equal(result.json,groupV12Text);
  failPrefabAsset=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV12Text);assert.equal(result.ok,false);assert.match(result.error,/Required Prefab asset missing/);assert.equal(next,assetNodes);assert.equal(snapshots,assetShots);assert.equal(removed,assetRemoved);failPrefabAsset=false;
  result=await methods.importSplineAuthoringGroupJSON(groupV12Text);assert(result.ok,result.error);assert.equal(result.components,5);assert.equal(snapshots,assetShots+1);
  const assetCalls=commands.slice(assetStart);
  const restore=assetCalls.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringPrefabAssets');
  assert(restore);assert.equal(restore.payload.args[0],result.root);assert.deepEqual(restore.payload.args[2],[prefabA.uuid,prefabB.uuid]);
  assert(assetCalls.findIndex(c=>c.method==='query-asset-info')<assetCalls.findIndex(c=>c.method==='create-node'));
  assert(assetCalls.indexOf(restore)>assetCalls.findIndex(c=>c.method==='execute-scene-script'&&c.payload.args[4]==='graphSplineC'));
  selected=['source'];failPrefabRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV12Text);assert.equal(result.ok,false);assert.match(result.error,/Prefab restore failed/);assert.equal(removed,assetRemoved+1);assert.equal(snapshots,assetShots+1);failPrefabRestore=false;
  selected=['source'];
  const materialShots=snapshots,materialRemoved=removed,materialStart=commands.length,materialNodes=next;
  result=await methods.exportSplineAuthoringGroupJSON(13);assert(result.ok,result.error);assert.equal(result.json,groupV13Text);
  failMaterialAsset=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV13Text);assert.equal(result.ok,false);assert.match(result.error,/Required Material asset missing/);assert.equal(next,materialNodes);assert.equal(snapshots,materialShots);failMaterialAsset=false;
  result=await methods.importSplineAuthoringGroupJSON(groupV13Text);assert(result.ok,result.error);assert.equal(result.components,7);assert.equal(snapshots,materialShots+1);
  const matCalls=commands.slice(materialStart);
  const matRestore=matCalls.filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringMaterialAssets');
  assert.equal(matRestore.length,3);assert.deepEqual(matRestore.find(c=>c.payload.args[2]===graphType).payload.args[3],graphV13.materialUuids);
  const graphRebuild=matCalls.find(c=>c.method==='execute-scene-script'&&c.payload.method==='rebuildPortableAuthoringGraph');
  assert(matCalls.indexOf(graphRebuild)>matCalls.indexOf(matRestore[2]));
  selected=['source'];failMaterialRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV13Text);assert.equal(result.ok,false);assert.match(result.error,/Material restore failed/);assert.equal(removed,materialRemoved+1);assert.equal(snapshots,materialShots+1);failMaterialRestore=false;
  selected=['source'];
  const inputShots=snapshots,inputRemoved=removed,inputStart=commands.length,inputNodes=next;
  result=await methods.exportSplineAuthoringGroupJSON(14);assert(result.ok,result.error);assert.equal(result.json,groupV14Text);
  failGraphInputAsset=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV14Text);assert.equal(result.ok,false);assert.equal(next,inputNodes);assert.equal(snapshots,inputShots);failGraphInputAsset=false;
  result=await methods.importSplineAuthoringGroupJSON(groupV14Text);assert(result.ok,result.error);assert.equal(result.components,5);assert.equal(snapshots,inputShots+1);
  const inputCalls=commands.slice(inputStart),inputRestore=inputCalls.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringGraphInputAssets');
  assert(inputRestore);assert.deepEqual(inputRestore.payload.args[2],graphV14.graphInputUuids);
  assert(inputCalls.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='rebuildPortableAuthoringGraph')>inputCalls.indexOf(inputRestore));
  selected=['source'];failGraphInputRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV14Text);assert.equal(result.ok,false);assert.match(result.error,/Graph input restore failed/);assert.equal(removed,inputRemoved+1);assert.equal(snapshots,inputShots+1);failGraphInputRestore=false;
  selected=['source'];
  const sharedShots=snapshots,sharedRemoved=removed,sharedStart=commands.length,sharedNodes=next;
  result=await methods.exportSplineAuthoringGroupJSON(15);assert(result.ok,result.error);assert.equal(result.json,groupV15Text);
  failSharedAsset=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV15Text);assert.equal(result.ok,false);assert.equal(next,sharedNodes);assert.equal(snapshots,sharedShots);failSharedAsset=false;
  result=await methods.importSplineAuthoringGroupJSON(groupV15Text);assert(result.ok,result.error);assert.equal(result.components,6);assert.equal(snapshots,sharedShots+1);
  const sharedCalls=commands.slice(sharedStart).filter(c=>c.method==='execute-scene-script');
  const sharedRestores=sharedCalls.filter(c=>c.payload.method==='restoreAuthoringSharedGraphAsset');
  assert.equal(sharedRestores.length,2);
  for(const method of ['restoreAuthoringPrefabAssets','restoreAuthoringGraphInputAssets','rebuildPortableAuthoringGraph'])
    assert(sharedCalls.findIndex(c=>c.payload.method===method)>sharedCalls.indexOf(sharedRestores[1]));
  selected=['source'];failSharedRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV15Text);assert.equal(result.ok,false);assert.match(result.error,/Shared Graph content mismatch/);assert.equal(removed,sharedRemoved+1);assert.equal(snapshots,sharedShots+1);failSharedRestore=false;
  selected=['source'];
  const mapShots=snapshots,mapRemoved=removed,mapNodes=next,mapStart=commands.length;
  result=await methods.inspectSplineAuthoringGroupAssets(groupV15Text);
  assert(result.ok,result.error);assert.equal(result.ready,true);assert.equal(result.changed,0);assert.equal(JSON.parse(result.mapping).entries.length,6);
  result=await methods.inspectSplineAuthoringGroupAssets(groupV15Text,mapText);assert(result.ok,result.error);assert.equal(result.ready,true);assert.equal(result.changed,3);
  failMappedAsset=true;
  result=await methods.inspectSplineAuthoringGroupAssets(groupV15Text,mapText);assert(result.ok);assert.equal(result.ready,false);
  result=await methods.importSplineAuthoringGroupJSON(groupV15Text,mapText);assert.equal(result.ok,false);assert.equal(next,mapNodes);assert.equal(snapshots,mapShots);assert.equal(removed,mapRemoved);
  failMappedAsset=false;mappedReadback=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV15Text,mapText);assert(result.ok,result.error);assert.equal(result.mappedAssets,3);assert.equal(snapshots,mapShots+1);
  const mapCalls=commands.slice(mapStart),mapShared=mapCalls.filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSharedGraphAsset');
  assert(mapShared.some(c=>c.payload.args[3].uuid===mappedShared));
  assert(mapCalls.some(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringPrefabAssets'&&c.payload.args[2][0]===mappedPrefab));
  assert(mapCalls.some(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringGraphInputAssets'&&c.payload.args[2][1]===mappedMesh));
  selected=['source'];failSharedRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV15Text,mapText);assert.equal(result.ok,false);assert.equal(removed,mapRemoved+1);assert.equal(snapshots,mapShots+1);failSharedRestore=false;mappedReadback=false;
  selected=['source'];
  const depShots=snapshots,depRemoved=removed,depStart=commands.length;
  result=await methods.exportSplineAuthoringGroupJSON(16);assert(result.ok,result.error);assert.equal(result.json,groupV16Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV16Text);assert(result.ok,result.error);assert.equal(result.components,5);assert.equal(snapshots,depShots+1);
  const depCalls=commands.slice(depStart).filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[2]===populationType);
  for(const field of ['modifiers','noise','parentNode'])assert(depCalls.some(c=>c.payload.args[4]===field));
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV16Text);assert.equal(result.ok,false);assert.equal(removed,depRemoved+1);assert.equal(snapshots,depShots+1);failReferenceRestore=false;
  selected=['source'];
  const emptyStart17=commands.length,emptyFirst17=next,emptyShots17=snapshots;
  result=await methods.exportSplineAuthoringGroupJSON(17);assert(result.ok,result.error);assert.equal(result.json,groupV17Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV17Text);assert(result.ok,result.error);assert.equal(snapshots,emptyShots17+1);
  const emptyCalls17=commands.slice(emptyStart17),created17=emptyCalls17.filter(c=>c.method==='create-node');
  const targetCreate17=created17.findIndex(c=>c.payload.name==='Empty target V17');
  assert(targetCreate17>=0);assert(!created17.some(c=>c.payload.name==='Unused V17'));
  const parentBind17=emptyCalls17.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='parentNode');
  assert(parentBind17);assert.equal(parentBind17.payload.args[3],'new-'+(emptyFirst17+targetCreate17+1));
  selected=['source'];
  const boxStart18=commands.length,boxFirst18=next,boxShots18=snapshots,boxRemoved18=removed;
  result=await methods.exportSplineAuthoringGroupJSON(18);assert(result.ok,result.error);assert.equal(result.json,groupV18Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV18Text);assert(result.ok,result.error);assert.equal(snapshots,boxShots18+1);
  const boxCalls18=commands.slice(boxStart18),created18=boxCalls18.filter(c=>c.method==='create-node');
  const boxCreated18=created18.findIndex(c=>c.payload.name==='Obstacle V18');assert(boxCreated18>=0);
  const expectedBox18='new-'+(boxFirst18+boxCreated18+1);
  const boxBind18=boxCalls18.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='obstacleColliders');
  assert(boxBind18);assert.deepEqual(boxBind18.payload.args[3],[expectedBox18,expectedBox18]);
  assert(boxCalls18.some(c=>c.method==='create-component'&&c.payload.component==='cc.BoxCollider'&&c.payload.uuid===expectedBox18));
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV18Text);assert.equal(result.ok,false);assert.equal(removed,boxRemoved18+1);assert.equal(snapshots,boxShots18+1);failReferenceRestore=false;
  selected=['source'];
  const primitiveStart19=commands.length,primitiveFirst19=next,primitiveShots19=snapshots;
  result=await methods.exportSplineAuthoringGroupJSON(19);assert(result.ok,result.error);assert.equal(result.json,groupV19Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV19Text);assert(result.ok,result.error);assert.equal(snapshots,primitiveShots19+1);
  const primitiveCalls19=commands.slice(primitiveStart19),created19=primitiveCalls19.filter(c=>c.method==='create-node');
  const createdId19=name=>{const index=created19.findIndex(c=>c.payload.name===name);assert(index>=0);return 'new-'+(primitiveFirst19+index+1);};
  const sphereId19=createdId19('Sphere V19'),capsuleId19=createdId19('Capsule V19'),boxId19=createdId19('Obstacle V18');
  const binding19=primitiveCalls19.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='obstacleColliders');
  assert(binding19);assert.deepEqual(binding19.payload.args[3],[capsuleId19,boxId19,sphereId19,capsuleId19]);
  for(const [type,id] of [['cc.SphereCollider',sphereId19],['cc.CapsuleCollider',capsuleId19]])assert(primitiveCalls19.some(c=>c.method==='create-component'&&c.payload.component===type&&c.payload.uuid===id));
  selected=['source'];
  const surfaceStart20=commands.length,surfaceFirst20=next,surfaceShots20=snapshots,surfaceRemoved20=removed;
  result=await methods.exportSplineAuthoringGroupJSON(20);assert(result.ok,result.error);assert.equal(result.json,groupV20Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV20Text);assert(result.ok,result.error);assert.equal(snapshots,surfaceShots20+1);
  const surfaceCalls20=commands.slice(surfaceStart20),created20=surfaceCalls20.filter(c=>c.method==='create-node');
  const id20=name=>{const i=created20.findIndex(c=>c.payload.name===name);assert(i>=0);return 'new-'+(surfaceFirst20+i+1);};
  const surfaceBind20=surfaceCalls20.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='surfaceColliders');
  const obstacleBind20=surfaceCalls20.find(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='obstacleColliders');
  assert(surfaceBind20&&obstacleBind20);
  assert.deepEqual(surfaceBind20.payload.args[3],[id20('Sphere V19'),id20('Capsule V19'),id20('Obstacle V18')]);
  assert.deepEqual(obstacleBind20.payload.args[3],[id20('Obstacle V18'),id20('Capsule V19')]);
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV20Text);assert.equal(result.ok,false);assert.equal(removed,surfaceRemoved20+1);assert.equal(snapshots,surfaceShots20+1);failReferenceRestore=false;
  selected=['source'];const start21=commands.length,first21=next,shots21=snapshots,removed21=removed;
  result=await methods.exportSplineAuthoringGroupJSON(21);assert(result.ok,result.error);assert.equal(result.json,groupV21Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV21Text);assert(result.ok,result.error);assert.equal(snapshots,shots21+1);
  const calls21=commands.slice(start21),created21=calls21.filter(c=>c.method==='create-node');
  const meshCreated21=created21.findIndex(c=>c.payload.name==='Mesh V21');assert(meshCreated21>=0);
  const id21='new-'+(first21+meshCreated21+1),restore21=calls21.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringColliderMeshAsset');
  const binding21=calls21.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='surfaceColliders');
  assert(restore21>=0&&binding21>restore21);assert.deepEqual(calls21[restore21].payload.args.slice(1),[id21,meshInput.uuid]);
  assert(calls21[binding21].payload.args[3].includes(id21));
  selected=['source'];failGraphInputAsset=true;const beforeMissing21=next;
  result=await methods.importSplineAuthoringGroupJSON(groupV21Text);assert.equal(result.ok,false);assert.equal(next,beforeMissing21);failGraphInputAsset=false;
  selected=['source'];failGraphInputRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV21Text);assert.equal(result.ok,false);assert.equal(removed,removed21+1);assert.equal(snapshots,shots21+1);failGraphInputRestore=false;
  selected=['source'];const start22=commands.length,first22=next,shots22=snapshots,removed22=removed;
  result=await methods.exportSplineAuthoringGroupJSON(22);assert(result.ok,result.error);assert.equal(result.json,groupV22Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV22Text);assert(result.ok,result.error);assert.equal(snapshots,shots22+1);
  const calls22=commands.slice(start22),created22=calls22.filter(c=>c.method==='create-node');
  const terrainCreated22=created22.findIndex(c=>c.payload.name==='Terrain V22');assert(terrainCreated22>=0);
  const id22='new-'+(first22+terrainCreated22+1),restore22=calls22.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringTerrainAsset');
  const binding22=calls22.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='graphTerrainNodes');
  assert(restore22>=0&&binding22>restore22);assert.deepEqual(calls22[restore22].payload.args.slice(1),[id22,terrainAsset22.uuid]);assert.deepEqual(calls22[binding22].payload.args[3],[id22,id22]);
  selected=['source'];failGraphInputAsset=true;const missing22=next;
  result=await methods.importSplineAuthoringGroupJSON(groupV22Text);assert.equal(result.ok,false);assert.equal(next,missing22);failGraphInputAsset=false;
  selected=['source'];failGraphInputRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV22Text);assert.equal(result.ok,false);assert.equal(removed,removed22+1);assert.equal(snapshots,shots22+1);failGraphInputRestore=false;
  selected=['source'];const start23=commands.length,first23=next,shots23=snapshots,removed23=removed;
  result=await methods.exportSplineAuthoringGroupJSON(23);assert(result.ok,result.error);assert.equal(result.json,groupV23Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV23Text);assert(result.ok,result.error);assert.equal(snapshots,shots23+1);
  const calls23=commands.slice(start23),created23=calls23.filter(c=>c.method==='create-node');
  const materialCreated23=created23.findIndex(c=>c.payload.name==='Material V23');assert(materialCreated23>=0);
  const id23='new-'+(first23+materialCreated23+1),restore23=calls23.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringMaterialSourceAssets');
  const binding23=calls23.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='graphMaterialNodes');
  assert(restore23>=0&&binding23>restore23);assert.deepEqual(calls23[restore23].payload.args.slice(1),[id23,densityMesh23.uuid,[materialA.uuid,materialB.uuid]]);assert.deepEqual(calls23[binding23].payload.args[3],[id23,id23]);
  selected=['source'];failMaterialAsset=true;const missing23=next;
  result=await methods.importSplineAuthoringGroupJSON(groupV23Text);assert.equal(result.ok,false);assert.equal(next,missing23);failMaterialAsset=false;
  selected=['source'];failGraphInputRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV23Text);assert.equal(result.ok,false);assert.equal(removed,removed23+1);assert.equal(snapshots,shots23+1);failGraphInputRestore=false;
  selected=['source'];const start24=commands.length,first24=next,shots24=snapshots,removed24=removed;
  result=await methods.exportSplineAuthoringGroupJSON(24);assert(result.ok,result.error);assert.equal(result.json,groupV24Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV24Text);assert(result.ok,result.error);assert.equal(snapshots,shots24+1);
  const calls24=commands.slice(start24),created24=calls24.filter(c=>c.method==='create-node');
  const id24=name=>{const i=created24.findIndex(c=>c.payload.name===name);assert(i>=0);return 'new-'+(first24+i+1);};
  const bindings24=calls24.filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='occupancyPeerNodes');
  assert.equal(bindings24.length,2);assert.deepEqual(bindings24[0].payload.args[3],[id24('Peer B V24'),id24('Peer A V24')]);assert.deepEqual(bindings24[1].payload.args[3],[id24('Peer A V24')]);
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV24Text);assert.equal(result.ok,false);assert.equal(removed,removed24+1);assert.equal(snapshots,shots24+1);failReferenceRestore=false;
  selected=['source'];const start25=commands.length,first25=next,shots25=snapshots,removed25=removed;
  result=await methods.exportSplineAuthoringGroupJSON(25);assert(result.ok,result.error);assert.equal(result.json,groupV25Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV25Text);assert(result.ok,result.error);assert.equal(snapshots,shots25+1);
  const calls25=commands.slice(start25),created25=calls25.filter(c=>c.method==='create-node');
  const id25=name=>{const i=created25.findIndex(c=>c.payload.name===name);assert(i>=0);return 'new-'+(first25+i+1);};
  const visual25=calls25.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringTerrainAsset');
  const colliderCalls25=calls25.filter(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringTerrainColliderAsset');
  const surface25=calls25.findIndex(c=>c.method==='execute-scene-script'&&c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[4]==='surfaceColliders');
  assert.equal(colliderCalls25.length,2);assert(visual25>=0&&colliderCalls25.every(c=>calls25.indexOf(c)>visual25&&calls25.indexOf(c)<surface25));
  assert.deepEqual(colliderCalls25.map(c=>c.payload.args.slice(1)),[[id25('Terrain V22'),terrainAsset22.uuid],[id25('Standalone TerrainCollider V25'),terrainAsset22.uuid]]);
  selected=['source'];failGraphInputAsset=true;const missing25=next;
  result=await methods.importSplineAuthoringGroupJSON(groupV25Text);assert.equal(result.ok,false);assert.equal(next,missing25);failGraphInputAsset=false;
  selected=['source'];failGraphInputRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV25Text);assert.equal(result.ok,false);assert.equal(removed,removed25+1);assert.equal(snapshots,shots25+1);failGraphInputRestore=false;
  selected=['source'];const start26=commands.length,shots26=snapshots;
  result=await methods.exportSplineAuthoringGroupJSON(26);assert(result.ok,result.error);assert.equal(result.json,groupV26Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV26Text);assert(result.ok,result.error);assert.equal(snapshots,shots26+1);
  assert.equal(commands.slice(start26).filter(c=>c.method==='set-property'&&c.payload.path.endsWith('.useNoiseLayers')).length,2);
  selected=['source'];const start27=commands.length,shots27=snapshots,removed27=removed;
  result=await methods.exportSplineAuthoringGroupJSON(27);assert(result.ok,result.error);assert.equal(result.json,groupV27Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV27Text);assert(result.ok,result.error);assert.equal(snapshots,shots27+1);
  const calls27=commands.slice(start27),load27=calls27.findIndex(c=>c.payload.method==='restoreAuthoringDeformMeshAsset'),build27=calls27.findIndex(c=>c.payload.method==='rebuildPortableAuthoringDeform');
  assert(load27>=0&&build27>load27);assert.equal(calls27[load27].payload.args[2],meshInput.uuid);
  selected=['source'];failGraphInputRestore=true;result=await methods.importSplineAuthoringGroupJSON(groupV27Text);assert.equal(result.ok,false);assert.equal(removed,removed27+1);failGraphInputRestore=false;
  selected=['source'];failGraphRebuild=true;result=await methods.importSplineAuthoringGroupJSON(groupV27Text);assert.equal(result.ok,false);assert.equal(removed,removed27+2);assert.equal(snapshots,shots27+1);failGraphRebuild=false;
  selected=['source'];const exportNext28=next,exportShots28=snapshots;
  result=await methods.exportSplineAuthoringGroupJSON(28);assert(result.ok,result.error);assert.equal(result.json,groupV28Text);assert.equal(next,exportNext28);assert.equal(snapshots,exportShots28);
  benderAssetFailure28='missing';result=await methods.exportSplineAuthoringGroupJSON(28);assert.equal(result.ok,false);assert.match(result.error,/Required Object Bender Source Mesh asset missing/);benderAssetFailure28='';
  result=await methods.exportSplineAuthoringGroupJSON(33);assert.equal(result.ok,false);assert.equal(next,exportNext28);
  selected=['source'];const before28=next,shots28=snapshots,removed28=removed,start28=commands.length;
  result=await methods.importSplineAuthoringGroupJSON(groupV28Text);assert(result.ok,result.error);assert.equal(snapshots,shots28+1);assert.equal(removed,removed28);
  const calls28=commands.slice(start28),created28=calls28.filter(c=>c.method==='create-node');
  const root28='new-'+(before28+created28.findIndex(c=>c.payload.name==='Bender V28')+1);
  const bind28=calls28.findIndex(c=>c.payload.method==='restoreAuthoringBenderRestAssets');
  const owner28=calls28.findIndex(c=>c.method==='create-component'&&c.payload.component===benderType28);
  const reference28=calls28.findIndex(c=>c.payload.method==='restoreAuthoringSplineReference'&&c.payload.args[2]===benderType28);
  const activate28=calls28.findIndex(c=>c.method==='set-property'&&c.payload.uuid===root28&&c.payload.path==='active'&&c.payload.dump.value===true);
  const verify28=calls28.findIndex(c=>c.payload.method==='verifyPortableAuthoringBender');
  const snapshot28=calls28.findIndex(c=>c.method==='snapshot');
  assert(bind28>=0&&owner28>bind28&&reference28>owner28&&activate28>reference28&&verify28>activate28&&snapshot28>verify28);
  assert(calls28.some(c=>c.method==='set-property'&&c.payload.uuid===root28&&c.payload.path==='active'&&c.payload.dump.value===false));
  for(const failure of ['bind','verify','parity']){
    selected=['source'];const oldRemoved=removed,oldNext=next;benderSceneFailure28=failure;
    result=await methods.importSplineAuthoringGroupJSON(groupV28Text);assert.equal(result.ok,false);assert.equal(removed,oldRemoved+1);assert.equal(snapshots,shots28+1);
    assert.equal(commands.filter(c=>c.method==='remove-node').at(-1).payload.uuid,'new-'+(oldNext+1));
  }
  benderSceneFailure28='';selected=['source'];const beforeInspect28=next;
  benderAssetFailure28='missing';result=await methods.importSplineAuthoringGroupJSON(groupV28Text);assert.equal(result.ok,false);assert.equal(next,beforeInspect28);benderAssetFailure28='';
  result=await methods.inspectSplineAuthoringGroupAssets(groupV28Text);assert(result.ok,result.error);assert.equal(result.ready,true);
  assert(result.assets.some(a=>a.uuid===onlyMesh28.uuid&&a.type==='cc.Mesh'&&a.status==='ok'));
  assert(result.assets.some(a=>a.uuid===onlyMaterial28.uuid&&a.type==='cc.Material'&&a.status==='ok'));
  for(const failure of ['missing','wrong-type']){
    benderAssetFailure28=failure;result=await methods.inspectSplineAuthoringGroupAssets(groupV28Text);
    assert(result.ok,result.error);assert.equal(result.ready,false);
    assert(result.assets.some(a=>a.uuid===(failure==='missing'?onlyMesh28.uuid:onlyMaterial28.uuid)&&a.status===failure));
  }
  benderAssetFailure28='';result=await methods.inspectSplineAuthoringGroupAssets(groupV28Text,JSON.stringify(mapping28));
  assert(result.ok,result.error);assert.equal(result.ready,true);assert.equal(result.changed,3);
  assert(result.assets.some(a=>a.uuid===mappedOnlyMesh28));assert(result.assets.some(a=>a.uuid===mappedOnlyMaterial28));
  assert.equal(next,beforeInspect28);assert.equal(snapshots,shots28+1);
  // Main-process writes exact Enum through native dump, then verifies the
  // entire group by recapture. Missing field or lost World rolls back.
  selected=['source'];
  const start29=commands.length,shots29=snapshots,removed29=removed;
  result=await methods.exportSplineAuthoringGroupJSON(29);assert(result.ok,result.error);assert.equal(result.json,groupV29Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV29Text);assert(result.ok,result.error);assert.equal(snapshots,shots29+1);
  assert(commands.slice(start29).some(c=>c.method==='set-property'&&c.payload.path.endsWith('.lengthSpace')&&c.payload.dump.type==='Enum'&&c.payload.dump.value===1));
  selected=['source'];lengthReadback29=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV29Text);assert.equal(result.ok,false);assert.equal(removed,removed29+1);assert.equal(snapshots,shots29+1);lengthReadback29=false;
  selected=['source'];lengthMissing29=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV29Text);assert.equal(result.ok,false);assert.match(result.error,/Missing portable property/);assert.equal(removed,removed29+2);assert.equal(snapshots,shots29+1);lengthMissing29=false;
  selected=['source'];const start30=commands.length,shots30=snapshots,removed30=removed;
  result=await methods.exportSplineAuthoringGroupJSON(30);assert(result.ok,result.error);assert.equal(result.json,groupV30Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV30Text);assert(result.ok,result.error);assert.equal(snapshots,shots30+1);
  const calls30=commands.slice(start30);
  assert(calls30.some(c=>c.method==='set-property'&&c.payload.path.endsWith('.hysteresis')&&c.payload.dump.value===1.25));
  assert(calls30.some(c=>c.payload.method==='restoreAuthoringComponentArrays'&&c.payload.args[2]===monitor.type&&JSON.stringify(c.payload.args[3])===JSON.stringify(thresholdRecord30.arrays)));
  selected=['source'];lengthReadback30=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV30Text);assert.equal(result.ok,false);assert.equal(removed,removed30+1);assert.equal(snapshots,shots30+1);lengthReadback30=false;
  selected=['source'];failTypedRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV30Text);assert.equal(result.ok,false);assert.equal(removed,removed30+2);assert.equal(snapshots,shots30+1);failTypedRestore=false;
  selected=['source'];const start31=commands.length,shots31=snapshots,removed31=removed;
  result=await methods.exportSplineAuthoringGroupJSON(31);assert(result.ok,result.error);assert.equal(result.json,groupV31Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV31Text);assert(result.ok,result.error);assert.equal(snapshots,shots31+1);
  const calls31=commands.slice(start31).filter(c=>c.payload?.method==='restoreAuthoringSplineReference');
  const binding31=(type,field)=>calls31.find(c=>c.payload.args[2]===type&&c.payload.args[4]===field);
  assert.equal(binding31(projector31,'sourceNode').payload.args[3],binding31(positioner31,'followTarget').payload.args[3]);
  assert.equal(binding31(projector31,'projectedNode').payload.args[3],binding31(positioner31,'target').payload.args[3]);
  selected=['source'];failReferenceRestore=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV31Text);assert.equal(result.ok,false);assert.equal(removed,removed31+1);assert.equal(snapshots,shots31+1);failReferenceRestore=false;
  selected=['source'];projectionReadback31=true;
  result=await methods.importSplineAuthoringGroupJSON(groupV31Text);assert.equal(result.ok,false);assert.match(result.error,/Node binding readback mismatch/);assert.equal(removed,removed31+2);assert.equal(snapshots,shots31+1);projectionReadback31=false;
  selected=['source'];const start32=commands.length,shots32=snapshots,removed32=removed;
  result=await methods.exportSplineAuthoringGroupJSON(32);assert(result.ok,result.error);assert.equal(result.json,groupV32Text);
  result=await methods.importSplineAuthoringGroupJSON(groupV32Text);assert(result.ok,result.error);
  assert.equal(snapshots,shots32+1);
  const laneCall32=commands.slice(start32).find(c=>c.payload?.method==='restoreAuthoringComponentArrays'&&c.payload.args[2]===junctionType);
  assert(laneCall32);assert.equal(laneCall32.payload.args[5],32);
  assert.deepEqual(laneCall32.payload.args[3].laneMappings,mapped32.arrays.laneMappings);
  failJunctionRestore=true;selected=['source'];
  result=await methods.importSplineAuthoringGroupJSON(groupV32Text);assert.equal(result.ok,false);
  assert.equal(removed,removed32+1);assert.equal(snapshots,shots32+1);failJunctionRestore=false;
  await require('./authoring-asset-package-integration.cjs')([groupText,groupV2Text,groupV3Text,groupV4Text,groupV5Text,groupV6Text,groupV7Text,groupV8Text,groupV9Text,groupV10Text,groupV11Text,groupV12Text,groupV13Text,groupV14Text,groupV15Text,groupV16Text,groupV17Text,groupV18Text,groupV19Text,groupV20Text,groupV21Text,groupV22Text,groupV23Text,groupV24Text,groupV25Text,groupV26Text,groupV27Text,groupV28Text,groupV29Text,groupV30Text,groupV31Text,groupV32Text]);
  const cfg=require('../package.json').contributions.messages;
  assert.deepEqual(cfg['inspect-spline-authoring-group-assets'].methods,['inspectSplineAuthoringGroupAssets']);
  assert.deepEqual(cfg['import-spline-authoring-group-json'].methods,['importSplineAuthoringGroupJSON']);
  assert.deepEqual(cfg['export-spline-authoring-group-json'].methods,['exportSplineAuthoringGroupJSON']);
  assert.deepEqual(cfg['save-spline-authoring-group-json'].methods,['saveSplineAuthoringGroupJSON']);
  assert.deepEqual(cfg['import-spline-authoring-json'].methods,['importSplineAuthoringJSON']);
  assert.deepEqual(cfg['export-spline-authoring-json'].methods,['exportSplineAuthoringJSON']);
  assert.deepEqual(cfg['import-spline-json'].methods,['importSplineJSON']);
  assert.deepEqual(cfg['export-spline-json'].methods,['exportSplineJSON']);
  const panel=require('../dist/contributions/inspector/Container.js');
  assert(panel.template.includes('value="17"'),'Inspector missing V17 option');
  assert(panel.template.includes('value="18"'),'Inspector missing V18 option');
  assert(panel.template.includes('value="19"'),'Inspector missing V19 option');
  assert(panel.template.includes('value="20"'),'Inspector missing V20 option');
  assert(panel.template.includes('value="21"'),'Inspector missing V21 option');
  assert(panel.template.includes('value="22"'),'Inspector missing V22 option');
  assert(panel.template.includes('value="23"'),'Inspector missing V23 option');
  assert(panel.template.includes('value="24"'),'Inspector missing V24 option');
  assert(panel.template.includes('value="25"'),'Inspector missing V25 option');
  assert(panel.template.includes('value="26"'),'Inspector missing V26 option');
  assert(panel.template.includes('value="27"'),'Inspector missing V27 option');
  assert(panel.template.includes('value="28"'),'Inspector missing V28 option');
  assert(panel.template.includes('value="29"'),'Inspector missing V29 option');
  assert(panel.template.includes('value="30"'),'Inspector missing V30 option');assert(panel.template.includes('value="31"'),'Inspector missing V31 option');assert(panel.template.includes('value="32"'),'Inspector missing V32 option');
  const examplePath=path.resolve(__dirname,'../examples/installable/ObjectBender/PortableBenderV28.json');
  const example28=parseSplineAuthoringGroupJSON(require('node:fs').readFileSync(examplePath,'utf8'));
  assert.equal(example28.version,28);assert.deepEqual(groupAuthoringStats(example28),{nodes:6,splines:1,knots:3,components:1});
  assert.equal(collectPortableAssetReferences(example28).length,2);
  assert(assertAuthoringGroupParity(example28,parseSplineAuthoringGroupJSON(serializeSplineAuthoringGroupJSON(example28))));
  const exampleMap28=createPortableAssetMapping(example28);exampleMap28.entries.find(e=>e.type==='cc.Mesh').targetUuid=onlyMesh28.uuid;exampleMap28.entries.find(e=>e.type==='cc.Material').targetUuid=onlyMaterial28.uuid;
  const mappedExample28=remapPortableAuthoringAssets(example28,JSON.stringify(exampleMap28)).model;
  assert.deepEqual(collectPortableAssetReferences(mappedExample28).map(r=>r.uuid).sort(),[onlyMesh28.uuid,onlyMaterial28.uuid].sort());
  const {EXAMPLE_FILES:exampleFiles,groupedExamplePath}=require('../src/SplineExampleInstaller');
  for(const name of ['PortableBenderV28.json','PortableBenderV28Setup.md']){
    const source='ObjectBender/'+name;
    assert(exampleFiles.some(([target,path])=>target===groupedExamplePath(source)&&path==='examples/installable/'+source));
  }
  assert(require('node:fs').readFileSync(path.resolve(__dirname,'../dist/contributions/inspector/Container.js'),'utf8').includes('schema>=3?schema:schema===2'));
  for(const selector of ['spl-native-json','spl-native-json-import','spl-native-json-export','spl-author-json','spl-author-json-import','spl-author-json-export','spl-author-group-json','spl-author-group-import','spl-author-group-export','spl-author-group-components','spl-author-group-mapping','spl-author-group-check-assets'])
    assert(panel.template.includes(selector),'Inspector missing JSON control '+selector);
  assert(commands.filter(c=>c.method==='remove-node').every(c=>c.payload.uuid!=='source'),
    'Only newly constructed root may be removed');
  console.log('JSON ROUNDTRIP V2 PASS: exact cubics, dimensions, settings, transforms, validation, Editor rollback.');
})().catch(e=>{console.error(e);process.exitCode=1;});
