'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const panel=require(root+'/dist/contributions/inspector/GeometryGraph.js');
const model=require(root+'/dist/SplineGeometryGraphVisualModel.js');
const original=JSON.stringify({version:1,nodes:[
 {id:'source',type:'spline'},
 {id:'ribbon',type:'ribbon',input:'source',width:2},
 {id:'output',type:'output',input:'ribbon'},
],output:'output'});
function el(){
 return {events:{},innerHTML:'',textContent:'',value:'',disabled:false,
  classList:{toggle(){}},addEventListener(name,fn){this.events[name]=fn;},
  dispatch(){throw Error('Unexpected Scene write');},render(){},
  setPointerCapture(){},releasePointerCapture(){}};
}
const ui={$:{}},commits=[],dump={value:{
 graphJson:{value:original},graphLayoutJson:{value:'{}'},
}};
for(const key of Object.keys(panel.$))ui.$[key]=el();
for(const key of ['graphJson','graphLayoutJson']){
 ui.$['p_'+key].dispatch=function(event){
  assert.equal(event,'change-dump');
  commits.push({key,event,value:this.dump.value});
 };
 ui.$['p_'+key].render=function(p){this.lastDump=p;};
}
const card=id=>({dataset:{node:id},closest(sel){
 return sel==='.spl-vg-card'?this:null;
}});
const update=(key,value)=>ui.$.vgProperties.events.change({target:{
 dataset:{graphParam:key},value,
 closest(sel){return sel==='[data-graph-param]'?this:null;},
}});
try{
 panel.ready.call(ui);panel.update.call(ui,dump);
 ui.$.vgAddWidth.events.click();
 const parsed=model.parseGraph(dump.value.graphJson.value);
 assert.equal(parsed.map.get('width1').input,'source');
 ui.$.vgStage.events.click({target:card('width1')});
 assert.match(ui.$.vgProperties.innerHTML,/data-graph-param="multiplier"/);
 assert.match(ui.$.vgProperties.innerHTML,/data-graph-param="midMultiplier"/);
 assert.match(ui.$.vgProperties.innerHTML,/data-graph-param="endMultiplier"/);
 assert.match(ui.$.vgProperties.innerHTML,/data-graph-param="taperMode"/);
 assert.match(ui.$.vgProperties.innerHTML,/data-width-action="enable"/);
 assert.doesNotMatch(ui.$.vgProperties.innerHTML,/closed splines/);
 const source=original;
 update('multiplier','2');
 update('midMultiplier','0.7');
 update('endMultiplier','0.3');
 update('taperMode','1');
 const tapered=model.parseGraph(dump.value.graphJson.value).map.get('width1');
 assert.deepEqual([tapered.multiplier,tapered.midMultiplier,
  tapered.endMultiplier,tapered.taperMode],[2,.7,.3,1]);
 assert.equal(commits.length,5);
 assert(commits.every(c=>c.key==='graphJson'),
  'Width parameter edits must not write Graph layout');
 assert.equal(dump.value.graphLayoutJson.value,'{}');
 const valid=dump.value.graphJson.value;
 update('endMultiplier','20.5');
 assert.equal(dump.value.graphJson.value,valid,'Out-of-bounds input cannot mutate graph');
 assert.equal(commits.length,5);
 update('midMultiplier','not-a-number');
 assert.equal(commits.length,5);
 assert.equal(dump.value.graphJson.value,valid);
 update('taperMode','0.5');
 assert.equal(commits.length,5);
 update('endMultiplier','');
 assert.equal(model.parseGraph(dump.value.graphJson.value).map.get('width1').endMultiplier,
  undefined,'Empty End means uniform Start');
 update('midMultiplier','');
 assert.equal(model.parseGraph(dump.value.graphJson.value).map.get('width1').midMultiplier,
  undefined,'Empty Mid means automatic interpolation');
 assert.equal(model.parseGraph(dump.value.graphJson.value).map.get('width1').taperMode,1);
 assert.match(ui.$.vgProperties.innerHTML,/Auto \(linear midpoint\)/);
 assert.match(ui.$.vgProperties.innerHTML,/Same as Start/);
 assert.equal(commits.length,7);
 // Native Undo/Redo rehydrates serialized Graph data correctly, without
 // new snapshot IPC or edits to attached source/Scene components.
 dump.value.graphJson.value=valid;
 panel.update.call(ui,dump);
 assert.equal(model.parseGraph(ui._vgGraphJson).map.get('width1').endMultiplier,.3);
 assert.equal(model.parseGraph(ui._vgGraphJson).map.get('width1').midMultiplier,.7);
 dump.value.graphJson.value=source;
 panel.update.call(ui,dump);
 assert.deepEqual(model.parseGraph(ui._vgGraphJson).ordered.map(n=>n.id),
  ['source','ribbon','output']);

 // Multi-key graph edits commit only serialized graphJson, never its layout.
 dump.value.graphJson.value=valid;
 panel.update.call(ui,dump);
 ui.$.vgStage.events.click({target:card('width1')});
 const widthButton=(action,index)=>({disabled:false,
   dataset:{widthAction:action,widthIndex:String(index??0)},
   closest(sel){return sel==='[data-width-action]'?this:null;}});
 const clickWidth=(action,index)=>ui.$.vgProperties.events.click({
   target:widthButton(action,index)});
 const changeWidth=(field,index,value)=>ui.$.vgProperties.events.change({target:{
   dataset:{widthField:field,widthIndex:String(index)},value,
   closest(sel){return sel==='[data-width-field]'?this:null;},
 }});
 const keyCommitStart=commits.length;
 clickWidth('enable');
 let keys=model.parseGraph(dump.value.graphJson.value).map.get('width1').widthKeys;
 assert.deepEqual(keys.map(k=>k.progress),[0,.5,1]);
 assert.match(ui.$.vgProperties.innerHTML,/data-width-key="1"/);
 clickWidth('add');
 keys=model.parseGraph(dump.value.graphJson.value).map.get('width1').widthKeys;
 assert.equal(keys.length,4);
 changeWidth('multiplier',1,'4');
 keys=model.parseGraph(dump.value.graphJson.value).map.get('width1').widthKeys;
 assert.equal(keys[1].multiplier,4);
 const snapshot=dump.value.graphJson.value,commitCount=commits.length;
 changeWidth('progress',1,'0.6'); // Must not cross the next key at 0.5.
 assert.equal(dump.value.graphJson.value,snapshot);
 changeWidth('multiplier',1,'');
 assert.equal(dump.value.graphJson.value,snapshot);
 assert.equal(commits.length,commitCount);
 // SVG pointermove is preview only; one pointerup produces exactly one commit.
 const attributes={};
 const circle={setAttribute(k,v){attributes[k]=v;}};
 const line={setAttribute(k,v){attributes[k]=v;}};
 const svg={getBoundingClientRect(){return {left:0,top:0,width:320,height:140};},
   querySelector(sel){return sel.includes('data-width-line')?line:circle;}};
 ui.$.vgProperties.querySelector=sel=>sel==='.spl-vg-width-svg'?svg:null;
 const target={dataset:{widthKey:'1'},
   closest(sel){return sel==='[data-width-key]'?this:null;}};
 ui.$.vgProperties.events.pointerdown({target,button:0,pointerId:5,
   preventDefault(){}});
 ui.$.vgProperties.events.pointermove({pointerId:5,clientX:90,clientY:100});
 assert.equal(commits.length,commitCount,'No native writes during handle drag');
 assert(attributes.cy);
 ui.$.vgProperties.events.pointerup({pointerId:5,type:'pointerup'});
 assert.equal(commits.length,commitCount+1);
 assert.notEqual(dump.value.graphJson.value,snapshot);
 clickWidth('remove',1);
 keys=model.parseGraph(dump.value.graphJson.value).map.get('width1').widthKeys;
 assert.equal(keys.length,3);
 assert(commits.slice(keyCommitStart).every(c=>c.key==='graphJson'));
 assert.equal(dump.value.graphLayoutJson.value,'{}');
 // Roll visual integration: conversion, numeric edits, one-commit drag and stale cancellation.
 const rollFixture=JSON.stringify({version:1,output:'output',nodes:[
  {id:'source',type:'spline'},{id:'transform',type:'transform',input:'source',frameRoll:20,frameTwist:40,frameRollMode:1},
  {id:'ribbon',type:'ribbon',input:'transform'},{id:'output',type:'output',input:'ribbon'}]});
 dump.value.graphJson.value=rollFixture;panel.update.call(ui,dump);
 ui.$.vgStage.events.click({target:card('transform')});
 assert.match(ui.$.vgProperties.innerHTML,/data-roll-action="enable"/);
 const clickRoll=(action,index)=>ui.$.vgProperties.events.click({target:{disabled:false,
  dataset:{rollAction:action,rollIndex:String(index??0)},closest(sel){return sel==='[data-roll-action]'?this:null;}}});
 const changeRoll=(field,index,value)=>ui.$.vgProperties.events.change({target:{value,
  dataset:{rollField:field,rollIndex:String(index)},closest(sel){return sel==='[data-roll-field]'?this:null;}}});
 const rollKeys=()=>model.parseGraph(dump.value.graphJson.value).map.get('transform').frameRollKeys;
 const rollStart=commits.length;
 clickRoll('enable');assert.deepEqual(rollKeys(),[{progress:0,degrees:20},{progress:1,degrees:60}]);
 clickRoll('add');assert.deepEqual(rollKeys()[1],{progress:.5,degrees:40});
 changeRoll('degrees',1,'-35');assert.equal(rollKeys()[1].degrees,-35);
 changeRoll('progress',1,'0.3');assert.equal(rollKeys()[1].progress,.3);
 assert.equal(commits.length,rollStart+4);
 const rollSnapshot=dump.value.graphJson.value,rollCount=commits.length;
 changeRoll('progress',0,'.1');changeRoll('degrees',1,'');changeRoll('degrees',1,'3961');clickRoll('remove',0);
 assert.equal(commits.length,rollCount);assert.equal(dump.value.graphJson.value,rollSnapshot);
 assert.match(ui.$.vgProperties.innerHTML,/data-roll-key="1"/);
 const rollAttrs={};
 const rollSvg={getBoundingClientRect(){return {left:0,top:0,width:320,height:140};},
  querySelector(){return {setAttribute(k,v){rollAttrs[k]=v;}};}};
 ui.$.vgProperties.querySelector=sel=>sel==='.spl-vg-roll-svg'?rollSvg:null;
 const rollDown=id=>ui.$.vgProperties.events.pointerdown({target:{dataset:{rollKey:'1'},
  closest(sel){return sel==='[data-roll-key]'?this:null;}},button:0,pointerId:id,preventDefault(){}});
 const rollMove=id=>ui.$.vgProperties.events.pointermove({pointerId:id,clientX:160,clientY:43});
 rollDown(7);rollMove(7);assert(rollAttrs.d);assert.equal(commits.length,rollCount);
 ui.$.vgProperties.events.pointercancel({pointerId:7,type:'pointercancel'});
 assert.equal(dump.value.graphJson.value,rollSnapshot);assert.equal(commits.length,rollCount);
 rollDown(8);rollMove(8);ui.$.vgProperties.events.pointerup({pointerId:8,type:'pointerup'});
 assert.equal(commits.length,rollCount+1);assert.deepEqual(rollKeys()[1],{progress:.5,degrees:45});
 const afterRoll=dump.value.graphJson.value;
 rollDown(9);rollMove(9);dump.value.graphJson.value=rollSnapshot;panel.update.call(ui,dump);
 ui.$.vgProperties.events.pointerup({pointerId:9,type:'pointerup'});
 assert.equal(commits.length,rollCount+1);assert.equal(dump.value.graphJson.value,rollSnapshot);
 dump.value.graphJson.value=afterRoll;panel.update.call(ui,dump);
 // A changed native dump intentionally clears graph selection. Re-select
 // before testing the next actual gesture, just as a user must.
 ui.$.vgStage.events.click({target:card('transform')});
 rollDown(10);assert(ui._vgRollDrag,'Lost-capture test must start a real drag');rollMove(10);ui.$.vgProperties.events.lostpointercapture({pointerId:10,type:'lostpointercapture'});
 assert.equal(commits.length,rollCount+1);
 clickRoll('remove',1);assert.equal(rollKeys().length,2);
 assert(commits.slice(rollStart).every(c=>c.key==='graphJson'));
 assert.equal(dump.value.graphLayoutJson.value,'{}');
 panel.close.call(ui);
 assert(require(root+'/package.json').scripts.test.includes(
  'geometry-graph-width-taper-inspector-v2.test.cjs'));
 console.log('WIDTH CURVE INSPECTOR V2 PASS: optional Mid/End editing/clearing, smoothstep, validation, native property Undo, no layout writes.');
}catch(error){console.error(error);process.exitCode=1;}

 // Transform frame roll controls use existing typed visual graph mutation.
 const rollGraph=JSON.stringify({version:1,output:'output',nodes:[
  {id:'source',type:'spline'},{id:'transform',type:'transform',input:'source'},
  {id:'ribbon',type:'ribbon',input:'transform'},{id:'output',type:'output',input:'ribbon'}]});
 const rollHtml=model.renderNodeParameters(rollGraph,'transform');
 assert.match(rollHtml,/data-graph-param="frameRoll"/);
 assert.match(rollHtml,/data-graph-param="frameTwist"/);
 assert.match(rollHtml,/data-graph-param="frameRollMode"/);
 assert.match(rollHtml,/Smoothstep/);
 const easedRoll=model.applyGraphEdit(rollGraph,'param',{id:'transform',key:'frameRollMode',value:1});
 assert.equal(model.parseGraph(easedRoll).map.get('transform').frameRollMode,1);
 for(const value of [2,.5,null,'1']){
  assert.throws(()=>model.applyGraphEdit(rollGraph,'param',{id:'transform',key:'frameRollMode',value}));
  const bad=JSON.parse(rollGraph);bad.nodes[1].frameRollMode=value;
  assert.throws(()=>model.parseGraph(JSON.stringify(bad)));
 }
 const rollNode=JSON.parse(rollGraph);rollNode.nodes[1].frameRoll=90;rollNode.nodes[1].frameTwist=-720;
 assert.equal(model.parseGraph(JSON.stringify(rollNode)).map.get('transform').frameTwist,-720);
 rollNode.nodes[1].frameTwist=3601;assert.throws(()=>model.parseGraph(JSON.stringify(rollNode)));
 // Keyed roll pure Editor model: exact two-key conversion, no mixed modes,
 // and immutable validated replacement. UI gesture integration is separate.
 {
  const source=JSON.parse(rollGraph);
  source.nodes[1].frameRoll=90;source.nodes[1].frameTwist=-720;source.nodes[1].frameRollMode=1;
  const json=JSON.stringify(source);
  const enabled=model.applyGraphEdit(json,'roll-keys-enable',{id:'transform'});
  const node=model.parseGraph(enabled).map.get('transform');
  assert.deepEqual(node.frameRollKeys,[{progress:0,degrees:90},{progress:1,degrees:-630}]);
  assert.equal(node.frameRollMode,1);
  assert.equal(node.frameRoll,undefined);assert.equal(node.frameTwist,undefined);
  assert(!model.supportsGraphParameter(node,'frameRoll'));assert(model.supportsGraphParameter(node,'frameRollMode'));
  const html=model.renderNodeParameters(enabled,'transform');
  assert.match(html,/Roll keys \(2\)/);assert(!html.includes('data-graph-param="frameRoll"'));
  const keys=[{progress:0,degrees:90},{progress:.5,degrees:0},{progress:1,degrees:-630}];
  const edited=model.applyGraphEdit(enabled,'roll-keys-set',{id:'transform',keys});
  assert.deepEqual(model.parseGraph(edited).map.get('transform').frameRollKeys,keys);
  assert.throws(()=>model.applyGraphEdit(edited,'param',{id:'transform',key:'frameRoll',value:0}));
  assert.throws(()=>model.applyGraphEdit(edited,'roll-keys-set',{id:'transform',keys:[keys[0],,keys[2]]}));
  const mixed=JSON.parse(edited);mixed.nodes[1].frameTwist=0;
  assert.throws(()=>model.parseGraph(JSON.stringify(mixed)),/cannot mix/);
  assert.throws(()=>model.applyGraphEdit(enabled,'roll-keys-set',{id:'transform',keys:[keys[0],{progress:1,degrees:3961}]}));
 }
 // Chart plot matches the interpolation contract and stays bounded.
 {
  const keys=[{progress:0,degrees:0},{progress:.5,degrees:90},{progress:1,degrees:-90}];
  const linear=model.rollCurvePlot(keys,0),smooth=model.rollCurvePlot(keys,1);
  assert.equal(linear.limit,180);assert.deepEqual(linear.points,smooth.points);
  assert.match(linear.path,/ L/);assert.match(smooth.path,/ C/);
  assert.equal(model.rollCurvePlot(keys,1,360).limit,360);
  assert.throws(()=>model.rollCurvePlot(keys,0,0));
 }
