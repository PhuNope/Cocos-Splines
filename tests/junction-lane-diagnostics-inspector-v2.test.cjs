'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {validateJunctionLaneDiagnostics:validate,formatJunctionLaneDiagnostics:format}=require('../dist/SplineJunctionLaneDiagnostics');
const panel=require('../dist/contributions/inspector/Junction');
const sourceLayout={laneCount:3,laneWidth:3.5},destinationLayout={laneCount:2,laneWidth:4};
const row=(fromLane)=>({entryIndex:0,exitIndex:1,fromLane,toLane:0,sourceLayout,destinationLayout,fromOffset:(fromLane-1)*3.5,toOffset:-2,merge:true});
const sample={status:'valid',rows:[row(0),row(1)],uncovered:[{entryIndex:0,fromLane:2,offset:3.5},{entryIndex:1,fromLane:0,offset:-2},{entryIndex:1,fromLane:1,offset:2}]};
assert.deepEqual(validate(sample),sample);assert.match(format(sample),/2 mappings · 2 merge rows · 3 uncovered lanes/);
assert.match(format(sample),/Connection 0 \/ Lane 1 → 1 \/ Lane 0 · Merge/);
const copy=validate({...sample,native:{}});copy.rows[0].sourceLayout.laneWidth=99;assert.equal(sourceLayout.laneWidth,3.5);
assert.match(format({status:'disabled'}),/disabled/);assert.match(format({status:'invalid',error:'duplicate'}),/duplicate/);
for(const mutate of [s=>s.rows[0].merge=false,s=>s.rows.push(s.rows[0]),s=>s.rows[0].fromLane=3,s=>s.rows[0].toOffset=NaN,
 s=>s.uncovered.push(s.uncovered[0]),s=>s.uncovered[0].fromLane=0,s=>s.rows=Array(2),s=>s.rows[0].destinationLayout.laneCount=33]){
 const s=structuredClone(sample);mutate(s);assert.throws(()=>validate(s),/Invalid Junction/);
}
const large={status:'valid',rows:[],uncovered:Array.from({length:32},(_,fromLane)=>({entryIndex:0,fromLane,offset:fromLane-15.5}))};
assert.match(format(large),/8 more uncovered lanes/);
for(const rel of ['SplineJunctionLaneDiagnostics.js','contributions/inspector/Junction.js','scene.js','main.js'])
 assert.equal(fs.readFileSync(path.resolve(__dirname,'../src',rel),'utf8'),fs.readFileSync(path.resolve(__dirname,'../dist',rel),'utf8'));
let edit=true,reads=0,selected=['junction'],calls=[],deferred=null,hold=false,malformed=false;
const junction={inspectLaneMapping(){reads++;return malformed?{status:'valid',rows:[]}:sample;}};
const node={uuid:'junction',children:[],components:[junction]};
const cc={director:{getScene:()=>({uuid:'scene',children:[node]})},js:{getClassName:()=> 'Splines.SplineJunction'}};
const orig=Module._load,oldEditor=global.Editor;
Module._load=function(id,...rest){if(id==='cc')return cc;if(id==='cc/env')return {EDITOR_NOT_IN_PREVIEW:edit};return orig.call(this,id,...rest);};
function el(){return {textContent:'',disabled:false,events:{},addEventListener(t,fn){this.events[t]=fn;},render(){},dispatch(){throw Error('Unexpected write');}};}
const ui={$:Object.fromEntries(Object.keys(panel.$).map(k=>[k,el()]))},dump={value:{}};
async function run(){
 try{
  const scene=require('../dist/scene').methods;
  edit=false;assert.equal(scene.queryJunctionLaneDiagnostics('junction').ok,false);assert.equal(reads,0);
  edit=true;assert.deepEqual(scene.queryJunctionLaneDiagnostics('junction'),{ok:true,diagnostics:sample});
  node.components.push(junction);assert.equal(scene.queryJunctionLaneDiagnostics('junction').ok,false);node.components.pop();
  junction.enabled=false;assert.equal(scene.queryJunctionLaneDiagnostics('junction').ok,true);
  malformed=true;assert.equal(scene.queryJunctionLaneDiagnostics('junction').ok,false);malformed=false;
  assert.equal(scene.queryJunctionLaneDiagnostics('missing').ok,false);
  global.Editor={Selection:{getSelected:()=>selected},Message:{request:async(pkg,method,...args)=>{
   calls.push([pkg,method,...args]);
   if(pkg==='scene'&&method==='execute-scene-script'){
    assert.equal(args[0].method,'queryJunctionLaneDiagnostics');
    if(hold)return new Promise(resolve=>{deferred=resolve;});
    return scene.queryJunctionLaneDiagnostics(args[0].args[0]);
   }
   if(pkg==='cocos-splines'&&method==='query-junction-lane-diagnostics')return main.queryJunctionLaneDiagnostics(args[0]);
   throw Error('Unexpected request: '+method);
  }}};
  const main=require('../dist/main').methods;
  assert.deepEqual(await main.queryJunctionLaneDiagnostics('junction'),{ok:true,diagnostics:sample});
  assert.equal((await main.queryJunctionLaneDiagnostics('wrong')).ok,false);
  panel.ready.call(ui);const before=calls.length;panel.update.call(ui,dump);assert.equal(calls.length,before);
  await ui.$.runtimeRefresh.events.click();assert.match(ui.$.runtimeResults.textContent,/2 mappings/);
  panel.update.call(ui,{values:[{},{}],value:{}});assert(ui.$.runtimeRefresh.disabled);
  panel.update.call(ui,dump);hold=true;
  const pending=ui.$.runtimeRefresh.events.click();assert(ui.$.runtimeRefresh.disabled);
  selected=['other'];panel.update.call(ui,dump);deferred({ok:true,diagnostics:sample});await pending;
  assert.doesNotMatch(ui.$.runtimeResults.textContent,/2 mappings/);
  selected=['junction'];panel.update.call(ui,dump);
  const closing=ui.$.runtimeRefresh.events.click();panel.close.call(ui);deferred({ok:true,diagnostics:sample});await closing;
  assert(ui.$.runtimeRefresh.disabled);assert.doesNotMatch(ui.$.runtimeResults.textContent,/2 mappings/);
  assert(calls.every(c=>['execute-scene-script','query-junction-lane-diagnostics'].includes(c[1])));
  console.log('JUNCTION LANE DIAGNOSTICS INSPECTOR PASS: bounded scalar readback, stale selection and close guards, no writes.');
 }finally{Module._load=orig;global.Editor=oldEditor;}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
