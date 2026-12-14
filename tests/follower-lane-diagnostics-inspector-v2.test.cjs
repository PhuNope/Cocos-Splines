'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module');
const {captureFollowerLaneDiagnostics:capture,validateFollowerLaneDiagnostics:validate,formatFollowerLaneDiagnostics:format}=require('../dist/SplineFollowerLaneDiagnostics');
const panel=require('../dist/contributions/inspector/Animate');
const wait={reason:'signal',entryIndex:0,exitIndex:1,progress:.5,primaryLane:2,secondaryLane:3,queuePosition:1};
const follower={enableLanePlacement:true,currentLaneId:2,currentLaneCount:4,currentLaneWidth:4,currentLateralOffset:3,
 isChangingLane:true,reservedSecondaryLaneId:3,targetLaneId:3,isReturningLane:false,laneChangeProgress:.25,
 isPlaying:true,isWaitingForTraffic:true,isLaneChangeBlocked:true,trafficQueuePosition:1,
 trafficReservation:{junction:{node:{uuid:'previous-gate'}},exitIndex:1},mappedJunctionWaitDiagnostic:wait,
 sampleLaneWorldPosition(){throw Error('Unexpected geometry query');},play(){throw Error('Unexpected play');},pause(){throw Error('Unexpected pause');}};
const sample=capture(follower);
assert.deepEqual(sample.lane,{laneCount:4,laneWidth:4,laneId:2,offset:3});
assert.deepEqual(sample.transition,{secondaryLaneId:3,targetLaneId:3,returning:false,progress:.25});
assert.match(format(sample),/Last mapped rejection: signal/);assert.match(format(sample),/Held slot: previous-gate/);
sample.wait.reason='capacity';assert.equal(wait.reason,'signal');sample.wait.reason='signal';
const detached=validate(sample);detached.lane.laneWidth=99;assert.equal(sample.lane.laneWidth,4);
assert.match(format(capture({...follower,isReturningLane:true,targetLaneId:2})),/Returning/);
assert.equal(capture({...follower,enableLanePlacement:false}).layoutStatus,'disabled');
assert.equal(capture({...follower,currentLaneWidth:NaN}).layoutStatus,'invalid');
const settled=capture({...follower,isChangingLane:false,isWaitingForTraffic:false,trafficQueuePosition:0,mappedJunctionWaitDiagnostic:null,isLaneChangeBlocked:false,trafficReservation:null});
assert.equal(settled.transition,null);assert.match(format(settled),/No recorded mapped rejection/);
for(const mutate of [s=>s.lane.laneCount=33,s=>s.lane.offset=NaN,s=>s.transition.targetLaneId=2,
 s=>s.transition.secondaryLaneId=0,s=>s.transition.progress=2,s=>s.wait.reason='invented',
 s=>s.wait.queuePosition=9,s=>s.wait.primaryLane=0,s=>s.wait.exitIndex=0,s=>s.waiting=false,
 s=>s.reservation.junctionUuid='bad\n',s=>s.reservation.exitIndex=-1]){
 const s=structuredClone(sample);mutate(s);assert.throws(()=>validate(s),/Invalid follower/);
}
for(const rel of ['SplineFollowerLaneDiagnostics.js','contributions/inspector/Animate.js','scene.js','main.js'])
 assert.equal(fs.readFileSync(path.resolve(__dirname,'../src',rel),'utf8'),fs.readFileSync(path.resolve(__dirname,'../dist',rel),'utf8'));
let edit=true,selected=['follower'],calls=[],deferred=null,hold=false;
const node={uuid:'follower',children:[],components:[follower]};
const cc={director:{getScene:()=>({uuid:'scene',children:[node]})},js:{getClassName:()=> 'Splines.SplineAnimate'}};
const orig=Module._load,oldEditor=global.Editor;
Module._load=function(id,...rest){if(id==='cc')return cc;if(id==='cc/env')return {EDITOR_NOT_IN_PREVIEW:edit};return orig.call(this,id,...rest);};
function el(){return {textContent:'',disabled:false,events:{},addEventListener(t,fn){this.events[t]=fn;},render(){},dispatch(){throw Error('Unexpected write');}};}
const ui={$:Object.fromEntries(Object.keys(panel.$).map(k=>[k,el()]))},dump={value:{}};
async function run(){
 try{
  const scene=require('../dist/scene').methods;
  assert.equal(scene.queryFollowerLaneDiagnostics('follower').ok,false);
  edit=false;assert.deepEqual(scene.queryFollowerLaneDiagnostics('follower'),{ok:true,diagnostics:sample});
  node.components.push(follower);assert.equal(scene.queryFollowerLaneDiagnostics('follower').ok,false);node.components.pop();
  follower.enabled=false;assert.equal(scene.queryFollowerLaneDiagnostics('follower').ok,false);follower.enabled=true;
  node.activeInHierarchy=false;assert.equal(scene.queryFollowerLaneDiagnostics('follower').ok,false);node.activeInHierarchy=true;
  assert.equal(scene.queryFollowerLaneDiagnostics('missing').ok,false);
  global.Editor={Selection:{getSelected:()=>selected},Message:{request:async(pkg,method,...args)=>{
   calls.push([pkg,method,...args]);
   if(pkg==='scene'&&method==='execute-scene-script'){
    assert.equal(args[0].method,'queryFollowerLaneDiagnostics');
    if(hold)return new Promise(resolve=>{deferred=resolve;});
    return scene.queryFollowerLaneDiagnostics(args[0].args[0]);
   }
   if(pkg==='cocos-splines'&&method==='query-follower-lane-diagnostics')return main.queryFollowerLaneDiagnostics(args[0]);
   throw Error('Unexpected request: '+method);
  }}};
  const main=require('../dist/main').methods;
  assert.deepEqual(await main.queryFollowerLaneDiagnostics('follower'),{ok:true,diagnostics:sample});
  assert.equal((await main.queryFollowerLaneDiagnostics('wrong')).ok,false);
  panel.ready.call(ui);const before=calls.length;panel.update.call(ui,dump);assert.equal(calls.length,before);
  await ui.$.runtimeRefresh.events.click();assert.match(ui.$.runtimeResults.textContent,/Last mapped rejection: signal/);
  edit=true;await ui.$.runtimeRefresh.events.click();assert.match(ui.$.runtimeResults.textContent,/Runtime Scene unavailable/);edit=false;
  panel.update.call(ui,{values:[{},{}],value:{}});assert(ui.$.runtimeRefresh.disabled);
  panel.update.call(ui,dump);hold=true;
  const pending=ui.$.runtimeRefresh.events.click();assert(ui.$.runtimeRefresh.disabled);
  const count=calls.length;await ui.$.runtimeRefresh.events.click();assert.equal(calls.length,count);
  selected=['other'];panel.update.call(ui,dump);deferred({ok:true,diagnostics:sample});await pending;
  assert.doesNotMatch(ui.$.runtimeResults.textContent,/Last mapped rejection/);
  selected=['follower'];panel.update.call(ui,dump);
  const closing=ui.$.runtimeRefresh.events.click();panel.close.call(ui);deferred({ok:true,diagnostics:sample});await closing;
  assert(ui.$.runtimeRefresh.disabled);assert.doesNotMatch(ui.$.runtimeResults.textContent,/Last mapped rejection/);
  assert(calls.every(c=>['execute-scene-script','query-follower-lane-diagnostics'].includes(c[1])));
  console.log('FOLLOWER LANE DIAGNOSTICS INSPECTOR PASS: effective lane, active pair, recorded wait, runtime/selection guards, no writes.');
 }finally{Module._load=orig;global.Editor=oldEditor;}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
