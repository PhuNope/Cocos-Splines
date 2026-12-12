'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module');
const root=path.resolve(__dirname,'..');
const {validateLengthDiagnostics:validate,formatLengthDiagnostics:format}=require('../dist/SplineLengthDiagnostics');
const panel=require('../dist/contributions/inspector/LengthMonitor');
const primary={id:null,index:null,status:'ready',threshold:10,hysteresis:1,lowerThreshold:9,upperThreshold:11,baselineLength:10.5,latchedSide:'below',sampleSide:'above'};
const row={id:'zero',index:0,status:'ready',threshold:10,hysteresis:0,lowerThreshold:10,upperThreshold:10,baselineLength:10,latchedSide:null,sampleSide:'equal'};
const sample={space:1,baselineStatus:'ready',lengthBaseline:10.5,effectiveTolerance:.001,autoCheck:true,primary,additionalStatus:'valid',thresholds:[row]};
assert.deepEqual(validate({...sample,native:{a:1},primary:{...primary,native:{}}}),sample);
assert.match(format(sample),/Sample: above · Latch: below/);assert.match(format(sample),/Sample: equal · Latch: —/);
const max={...sample,thresholds:Array.from({length:64},(_,index)=>({...row,index,id:String(index)}))};
assert.equal(validate(max).thresholds.length,64);assert.match(format(max),/#64 63/);
const copy=validate(sample);copy.primary.threshold=8;copy.thresholds[0].id='changed';assert.equal(sample.primary.threshold,10);assert.equal(row.id,'zero');
for(const mutate of [
 d=>d.space=9,d=>d.lengthBaseline=NaN,d=>d.baselineStatus='pending',d=>d.effectiveTolerance=0,
 d=>d.primary.sampleSide='below',d=>d.primary.latchedSide=null,d=>d.primary.upperThreshold=12,
 d=>d.primary.status='disabled',d=>d.thresholds[0].index=1,d=>d.thresholds[0].latchedSide='above',
 d=>d.thresholds[0].id='x'.repeat(65),d=>d.thresholds[0].id='a\n',d=>d.thresholds.push({...row,index:1}),
 d=>d.additionalStatus='invalid',d=>d.thresholds=Array(65).fill(row),d=>d.thresholds=Array(1),
 d=>d.thresholds[0].status='pending'
]){const d=JSON.parse(JSON.stringify(sample));mutate(d);assert.throws(()=>validate(d),/Invalid length diagnostics/);}
const noState={baselineLength:null,latchedSide:null,sampleSide:null};
assert.match(format({...sample,baselineStatus:'pending',lengthBaseline:null,primary:{...primary,...noState,status:'pending'},thresholds:[{...row,...noState,status:'disabled'}]}),/disabled/);
assert.match(format({...sample,additionalStatus:'invalid',thresholds:[]}),/invalid list/);
assert.match(format({...sample,primary:{...primary,...noState,status:'invalid',threshold:null,hysteresis:null,lowerThreshold:null,upperThreshold:null}}),/Primary · invalid/);
for(const rel of ['SplineLengthDiagnostics.js','contributions/inspector/LengthMonitor.js','scene.js','main.js'])
 assert.equal(fs.readFileSync(path.join(root,'src',rel),'utf8'),fs.readFileSync(path.join(root,'dist',rel),'utf8'));
let edit=true,reads=0,selected=['length'],calls=[],deferred=null,hold=false,malformed=false;
const monitor={getLengthDiagnostics(){reads++;return malformed?{...sample,space:9}:sample;},
 measureLength(){throw Error('Unexpected measure');},checkNow(){throw Error('Unexpected check');},reset(){throw Error('Unexpected reset');}};
const node={uuid:'length',children:[],components:[monitor]};
const cc={director:{getScene:()=>({uuid:'scene',children:[node]})},js:{getClassName:()=> 'Splines.SplineLengthMonitor'}};
const orig=Module._load,oldEditor=global.Editor;
Module._load=function(id,...rest){if(id==='cc')return cc;if(id==='cc/env')return {EDITOR_NOT_IN_PREVIEW:edit};return orig.call(this,id,...rest);};
function el(){return {textContent:'',disabled:false,events:{},addEventListener(t,fn){this.events[t]=fn;},render(){},dispatch(){throw Error('Unexpected write');}};}
const ui={$:Object.fromEntries(Object.keys(panel.$).map(k=>[k,el()]))},dump={value:{}};
async function run(){
 try{
  const scene=require('../dist/scene').methods;
  assert.equal(scene.queryLengthRuntimeDiagnostics('length').ok,false);assert.equal(reads,0);
  edit=false;assert.deepEqual(scene.queryLengthRuntimeDiagnostics('length'),{ok:true,diagnostics:sample});
  node.components.push(monitor);assert.equal(scene.queryLengthRuntimeDiagnostics('length').ok,false);node.components.pop();
  monitor.enabled=false;assert.equal(scene.queryLengthRuntimeDiagnostics('length').ok,false);monitor.enabled=true;
  node.activeInHierarchy=false;assert.equal(scene.queryLengthRuntimeDiagnostics('length').ok,false);node.activeInHierarchy=true;
  malformed=true;assert.equal(scene.queryLengthRuntimeDiagnostics('length').ok,false);malformed=false;
  assert.equal(scene.queryLengthRuntimeDiagnostics('missing').ok,false);
  global.Editor={Selection:{getSelected:()=>selected},Message:{request:async(pkg,method,...args)=>{
   calls.push([pkg,method,...args]);
   if(pkg==='scene'&&method==='execute-scene-script'){
    assert.equal(args[0].method,'queryLengthRuntimeDiagnostics');
    if(hold)return new Promise(resolve=>{deferred=resolve;});
    return scene.queryLengthRuntimeDiagnostics(args[0].args[0]);
   }
   if(pkg==='cocos-splines'&&method==='query-length-runtime-diagnostics')return main.queryLengthRuntimeDiagnostics(args[0]);
   throw Error('Unexpected request: '+method);
  }}};
  const main=require('../dist/main').methods;
  assert.deepEqual(await main.queryLengthRuntimeDiagnostics('length'),{ok:true,diagnostics:sample});
  assert.equal((await main.queryLengthRuntimeDiagnostics('wrong')).ok,false);
  panel.ready.call(ui);const before=calls.length;panel.update.call(ui,dump);assert.equal(calls.length,before);
  await ui.$.runtimeRefresh.events.click();assert.match(ui.$.runtimeResults.textContent,/Sample: above · Latch: below/);
  assert.equal(ui.$.runtimeRefresh.disabled,false);
  edit=true;await ui.$.runtimeRefresh.events.click();assert.match(ui.$.runtimeResults.textContent,/Runtime Scene unavailable/);edit=false;
  panel.update.call(ui,{values:[{},{}],value:{}});assert(ui.$.runtimeRefresh.disabled);
  const count=calls.length;await ui.$.runtimeRefresh.events.click();assert.equal(calls.length,count);
  panel.update.call(ui,dump);hold=true;
  const pending=ui.$.runtimeRefresh.events.click();assert(ui.$.runtimeRefresh.disabled);
  const busyCalls=calls.length;await ui.$.runtimeRefresh.events.click();assert.equal(calls.length,busyCalls);
  selected=['other'];panel.update.call(ui,dump);deferred({ok:true,diagnostics:sample});await pending;
  assert.doesNotMatch(ui.$.runtimeResults.textContent,/Sample: above/);
  selected=['length'];panel.update.call(ui,dump);
  const closing=ui.$.runtimeRefresh.events.click();panel.close.call(ui);deferred({ok:true,diagnostics:sample});await closing;
  assert(ui.$.runtimeRefresh.disabled);assert.doesNotMatch(ui.$.runtimeResults.textContent,/Sample: above/);
  assert(calls.every(c=>['execute-scene-script','query-length-runtime-diagnostics'].includes(c[1])));
  assert.deepEqual(require('../package.json').contributions.messages['query-length-runtime-diagnostics'].methods,['queryLengthRuntimeDiagnostics']);
  console.log('LENGTH RUNTIME DIAGNOSTICS INSPECTOR PASS: scalar validation, manual refresh, mode/selection/close guards, no writes.');
 }finally{Module._load=orig;global.Editor=oldEditor;}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
