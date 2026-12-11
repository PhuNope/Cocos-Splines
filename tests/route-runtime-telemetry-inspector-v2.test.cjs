'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module');
const root=path.resolve(__dirname,'..');
const {validateRouteTelemetry,formatRouteTelemetry}=require(root+'/dist/SplineRouteTelemetry.js');
const panel=require(root+'/dist/contributions/inspector/RouteController.js');
const idle={state:'idle',phase:null,pendingStart:false,ownsActiveCommand:false,directional:false,repeat:false,
 committedWaypointCount:0,firstPassWaypointCount:0,executionIndex:null,authoredWaypointIndex:null,targetProgress:null,
 requiredArrivalDirection:null,completedArrivals:0,arrivalCompletedPasses:0,completedDirectionalCycles:0,
 remainingArrivalsThisPass:null,dwellRemainingSeconds:0,retryCount:0,retryBudget:0,retryRemainingSeconds:0,
 waitingForTraffic:false,followerPlaying:null,travelDirection:null,lastError:''};
const sample={...idle,state:'traveling',phase:'traveling',ownsActiveCommand:true,directional:true,repeat:true,
 committedWaypointCount:2,firstPassWaypointCount:2,executionIndex:1,authoredWaypointIndex:0,targetProgress:.6,
 requiredArrivalDirection:-1,completedArrivals:1,remainingArrivalsThisPass:1,retryBudget:3,
 waitingForTraffic:true,followerPlaying:true,travelDirection:1};
assert.deepEqual(validateRouteTelemetry({...sample,native:{unexpected:true}}),sample);
assert.match(formatRouteTelemetry(sample),/Authored waypoint: 1 · Execution row: 2 \/ 2/);
assert.match(formatRouteTelemetry(sample),/Backward \(-1\)/);
assert.match(formatRouteTelemetry(idle),/No active command/);
const paused={...sample,state:'paused',phase:'dwelling',completedArrivals:2,arrivalCompletedPasses:1,
 remainingArrivalsThisPass:0,dwellRemainingSeconds:1.25,waitingForTraffic:false,followerPlaying:false};
assert.match(formatRouteTelemetry(paused),/Dwell remaining: 1\.25 s/);
for(const change of [
 t=>t.phase='retrying',t=>t.authoredWaypointIndex=128,t=>t.targetProgress=NaN,t=>t.retryCount=4,
 t=>t.completedDirectionalCycles=2,t=>t.arrivalCompletedPasses=1,t=>t.remainingArrivalsThisPass=2,
 t=>t.ownsActiveCommand=false,t=>t.lastError='x'.repeat(513),t=>t.committedWaypointCount=129
]){const t={...sample};change(t);assert.throws(()=>validateRouteTelemetry(t),/Invalid runtime/);}
let edit=true,reads=0,selected=['route'],calls=[],deferred=null,hold=false;
const controller={getItineraryTelemetry(){reads++;return {...sample,native:{ignored:true}};}};
const node={uuid:'route',children:[],components:[controller]};
const cc={director:{getScene:()=>({uuid:'scene',children:[node]})},js:{getClassName:()=> 'Splines.SplineRouteController'}};
const orig=Module._load,oldEditor=global.Editor;
Module._load=function(id,...rest){if(id==='cc')return cc;if(id==='cc/env')return {EDITOR_NOT_IN_PREVIEW:edit};return orig.call(this,id,...rest);};
function el(){return {textContent:'',disabled:false,events:{},addEventListener(t,fn){this.events[t]=fn;},render(){},dispatch(){throw Error('Unexpected write');}};}
const ui={$:Object.fromEntries(Object.keys(panel.$).map(k=>[k,el()]))};
const dump={value:{waypoints:{value:[]}}};
async function run(){
 try{
  const scene=require(root+'/dist/scene.js').methods;
  assert.equal(scene.queryRouteRuntimeTelemetry('route').ok,false);assert.equal(reads,0);
  edit=false;assert.deepEqual(scene.queryRouteRuntimeTelemetry('route'),{ok:true,telemetry:sample});assert.equal(reads,1);
  node.components.push(controller);assert.equal(scene.queryRouteRuntimeTelemetry('route').ok,false);node.components.pop();
  controller.enabled=false;assert.equal(scene.queryRouteRuntimeTelemetry('route').ok,false);controller.enabled=true;
  assert.equal(scene.queryRouteRuntimeTelemetry('missing').ok,false);
  global.Editor={Selection:{getSelected:()=>selected},Message:{request:async(pkg,method,...args)=>{
   calls.push([pkg,method,...args]);
   if(pkg==='scene'&&method==='execute-scene-script'){
    assert.equal(args[0].method,'queryRouteRuntimeTelemetry');
    if(hold)return new Promise(resolve=>{deferred=resolve;});
    return scene.queryRouteRuntimeTelemetry(args[0].args[0]);
   }
   if(pkg==='cocos-splines'&&method==='query-route-runtime-telemetry')return main.queryRouteRuntimeTelemetry(args[0]);
   throw Error('Unexpected request: '+method);
  }}};
  const main=require(root+'/dist/main.js').methods;
  assert.deepEqual(await main.queryRouteRuntimeTelemetry('route'),{ok:true,telemetry:sample});
  assert.equal((await main.queryRouteRuntimeTelemetry('wrong')).ok,false);
  panel.ready.call(ui);panel.update.call(ui,dump);
  assert.equal(calls.filter(c=>c[1]==='query-route-runtime-telemetry').length,0);
  await ui.$.runtimeRefresh.events.click();assert.match(ui.$.runtimeResults.textContent,/Traffic waiting: Yes/);
  assert.equal(ui.$.runtimeRefresh.disabled,false);
  edit=true;await ui.$.runtimeRefresh.events.click();assert.match(ui.$.runtimeResults.textContent,/Runtime Scene unavailable/);
  edit=false;hold=true;const pending=ui.$.runtimeRefresh.events.click();
  assert(ui.$.runtimeRefresh.disabled);const duplicate=ui.$.runtimeRefresh.events.click();await duplicate;
  selected=['other'];panel.update.call(ui,dump);deferred({ok:true,telemetry:sample});await pending;
  assert.doesNotMatch(ui.$.runtimeResults.textContent,/Traffic waiting: Yes/);
  selected=['route'];panel.update.call(ui,dump);const closing=ui.$.runtimeRefresh.events.click();panel.close.call(ui);
  deferred({ok:true,telemetry:sample});await closing;assert(ui.$.runtimeRefresh.disabled);
  assert(calls.every(c=>['execute-scene-script','query-route-runtime-telemetry'].includes(c[1])));
  assert.deepEqual(require(root+'/package.json').contributions.messages['query-route-runtime-telemetry'].methods,['queryRouteRuntimeTelemetry']);
  console.log('ROUTE RUNTIME TELEMETRY INSPECTOR PASS: mode/selection guards, scalar validation, snapshot refresh, no writes, stale/close rejection.');
 }finally{Module._load=orig;global.Editor=oldEditor;}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
