'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const model=require(root+'/dist/SplineGeometryGraphVisualModel.js');
const panel=require(root+'/dist/contributions/inspector/GeometryGraph.js');
function el(){
 return {
  events:{},innerHTML:'',textContent:'',value:'',disabled:false,
  classList:{toggle(){}},style:{},scrollLeft:0,scrollTop:0,clientWidth:300,clientHeight:220,
  addEventListener(name,callback){this.events[name]=callback;},
  dispatch(){},
  setPointerCapture(){},releasePointerCapture(){},
 };
}
const initial=JSON.stringify({version:1,nodes:[
 {id:'source',type:'spline'},
 {id:'ribbon',type:'ribbon',input:'source',width:3},
 {id:'output',type:'output',input:'ribbon'},
],output:'output'},null,2);
const dump={value:{
 graphJson:{value:initial},
 graphLayoutJson:{value:'{}'},
}};
const ui={$:{}},commits=[];
for(const name of Object.keys(panel.$))ui.$[name]=el();
for(const key of ['graphJson','graphLayoutJson']){
 const property=ui.$['p_'+key];
 property.dispatch=function(event){
  assert.equal(event,'change-dump','Must use Cocos ui-prop native change-dump');
  assert.equal(this.dump,dump.value[key],'Dispatch must bind correct native property dump');
  commits.push({key,event,value:this.dump.value});
 };
 property.render=function(p){this.lastDump=p;};
}
panel.ready.call(ui);
panel.update.call(ui,dump);
assert(panel.template.includes('spl-vg-stage'));
assert(panel.template.includes('spl-vg-add-offset'));
assert(panel.template.includes('spl-field-graphLayoutJson'));
assert(panel.template.includes('spl-vg-properties'));
assert.equal(ui.$.vgRemove.disabled,true);
assert(ui.$.vgStage.innerHTML.includes('data-node="ribbon"'));
assert(ui.$.vgStage.style.width.endsWith('px'));
assert.match(ui.$.vgLayoutDiagnostics.textContent,/3 nodes · 2 wires/);
assert.match(ui.$.vgLayoutDiagnostics.textContent,/Overlapping card pairs: 0/);
assert(ui.$.vgJump.innerHTML.includes('value="ribbon"'));
ui.$.vgJump.events.change({target:{value:'output'}});
assert.equal(ui._vgSelected,'output');
assert(ui.$.vgViewport.scrollLeft>0);
assert.equal(commits.length,0,'Jump to node is view-only');
assert(ui.$.vgMinimap.innerHTML.includes('spl-vg-mini-node selected'));
const beforeMini=ui.$.vgMinimap.innerHTML;
ui.$.vgViewport.scrollLeft=100;ui.$.vgViewport.events.scroll();
assert.notEqual(ui.$.vgMinimap.innerHTML,beforeMini);
ui.$.vgMinimap.querySelector=()=>({getBoundingClientRect:()=>({left:20,top:30,width:140,height:56})});
ui.$.vgMinimap.events.click({clientX:155,clientY:58});
assert.equal(ui.$.vgViewport.scrollLeft,560);
ui.$.vgMinimap.events.keydown({key:'ArrowLeft',preventDefault(){}});
assert(Math.abs(ui.$.vgViewport.scrollLeft-480)<1e-8);
assert.equal(ui._vgSelected,'output','Minimap navigation preserves node selection');
assert.equal(commits.length,0,'Minimap navigation is view-only');
ui.$.vgFocusMode.events.change({target:{value:'downstream'}});
assert.match(ui.$.vgFocusSummary.textContent,/1\/3 nodes/);
assert(ui.$.vgStage.innerHTML.includes('spl-vg-card focus-muted" data-node="source"'));
assert(ui.$.vgMinimap.innerHTML.includes('focus-muted'));
ui.$.vgFocusCenter.events.click();
assert.equal(ui._vgSelected,'output');assert.equal(commits.length,0);
ui.$.vgFocusMode.events.change({target:{value:'all'}});
assert(!ui.$.vgStage.innerHTML.includes('focus-muted'));
assert.equal(commits.length,0);
ui.$.vgViewport.scrollLeft=0;ui.$.vgViewport.scrollTop=0;
assert(ui.$.r_graphLayoutJson.hidden,'Layout dump widget hidden from manual UI, but retained');
function click(name){ui.$[name].events.click();}
function element(selector,id,property){
 return {dataset:{node:id,socket:property},closest(query){
  if(query===selector)return this;return null;
 }};
}
const card=id=>element('.spl-vg-card',id);
const output=id=>element('[data-socket]',id,'out');
const input=id=>element('[data-socket]',id,'in');
const header=id=>({
 dataset:{drag:id},closest(selector){return selector==='[data-drag]'?this:null;}
});
click('vgAddOffset');
assert.equal(commits.length,1);
assert.equal(commits[0].key,'graphJson');
assert.deepEqual(model.parseGraph(dump.value.graphJson.value).ordered.map(n=>n.type),
 ['spline','offset','ribbon','output']);
assert.equal(dump.value.graphLayoutJson.value,'{}');
assert.match(ui.$.vgLayoutDiagnostics.textContent,/4 nodes · 3 wires/);
click('vgAddWidth');
assert.equal(commits.length,2);
assert.deepEqual(model.parseGraph(dump.value.graphJson.value).ordered.map(n=>n.type),
 ['spline','offset','width','ribbon','output']);
const graphAfterInsert=dump.value.graphJson.value;
ui.$.vgStage.events.click({target:card('offset1')});
assert(ui.$.vgProperties.innerHTML.includes('data-graph-param="right"'));
ui.$.vgProperties.events.change({
 target:{dataset:{graphParam:'right'},value:'4.5',closest(sel){
  return sel==='[data-graph-param]'?this:null;
 }}
});
assert.equal(commits.length,3);
assert.equal(model.parseGraph(dump.value.graphJson.value).map.get('offset1').right,4.5);
assert.equal(commits.at(-1).key,'graphJson');
// Typed output -> typed input should reorder path operations preserving all nodes.
ui.$.vgStage.events.click({target:output('width1')});
assert(ui._vgPending==='width1');
ui.$.vgStage.events.click({target:input('offset1')});
assert.equal(commits.length,4);
assert.deepEqual(model.parseGraph(dump.value.graphJson.value).ordered.map(n=>n.type),
 ['spline','width','offset','ribbon','output']);
assert(ui._vgPending===null);
const stableGeometry=dump.value.graphJson.value;
// Invalid socket type must not change graph or generate a dump commit.
ui.$.vgStage.events.click({target:output('ribbon')});
ui.$.vgStage.events.click({target:input('offset1')});
assert.equal(commits.length,4);
assert.equal(dump.value.graphJson.value,stableGeometry);
assert.match(ui.$.vgStatus.textContent,/incompatible socket/i);
const initialPos=model.parseLayout('{}',stableGeometry).offset1;
ui.$.vgStage.events.pointerdown({
 button:0,pointerId:5,clientX:100,clientY:100,target:header('offset1'),
 preventDefault(){}
});
assert(ui._vgDrag);
ui.$.vgViewport.scrollLeft=20;
const beforePreviewDiagnostics=ui.$.vgLayoutDiagnostics.textContent;
ui.$.vgStage.events.pointermove({pointerId:5,clientX:144,clientY:125});
assert.equal(ui.$.vgLayoutDiagnostics.textContent,beforePreviewDiagnostics);
assert.equal(commits.length,4,'Pointermove must not persist any draft');
assert.equal(dump.value.graphJson.value,stableGeometry);
ui.$.vgStage.events.pointerup({pointerId:5,type:'pointerup'});
assert.equal(commits.length,5);
assert.equal(commits.at(-1).key,'graphLayoutJson');
assert.equal(dump.value.graphJson.value,stableGeometry);
let position=model.parseLayout(dump.value.graphLayoutJson.value,stableGeometry).offset1;
assert.equal(position.x,initialPos.x+64);
assert.equal(position.y,initialPos.y+25);
const afterDrag=commits.length;
ui.$.vgStage.events.pointerdown({
 button:0,pointerId:6,clientX:130,clientY:130,target:header('offset1')
});
ui.$.vgStage.events.pointermove({pointerId:6,clientX:155,clientY:154});
ui.$.vgStage.events.pointercancel({pointerId:6,type:'pointercancel'});
assert.equal(commits.length,afterDrag,'Canceled drag must not persist');
assert.equal(dump.value.graphJson.value,stableGeometry);
ui.$.vgStage.events.keydown({key:'ArrowRight',shiftKey:true,preventDefault(){}});
assert.equal(commits.length,6);
assert.equal(commits.at(-1).key,'graphLayoutJson');
position=model.parseLayout(dump.value.graphLayoutJson.value,stableGeometry).offset1;
assert.equal(position.x,initialPos.x+64+24);
assert.equal(dump.value.graphJson.value,stableGeometry);
click('vgAuto');
assert.equal(commits.length,7);
assert.equal(dump.value.graphLayoutJson.value,'{}');
assert.equal(ui.$.vgViewport.scrollLeft,0);
ui.$.vgStage.events.click({target:card('offset1')});
click('vgRemove');
assert.equal(commits.length,8);
assert.deepEqual(model.parseGraph(dump.value.graphJson.value).ordered.map(n=>n.type),
 ['spline','width','ribbon','output']);
// Simulate Undo/Redo reloading a native serialized dump.
dump.value.graphJson.value=graphAfterInsert;
panel.update.call(ui,dump);
assert.equal(ui._vgGraphJson,graphAfterInsert);
assert(ui.$.vgStage.innerHTML.includes('data-node="offset1"'));
// Invalid raw JSON remains editable and may not be silently overwritten by canvas.
const bad='{not json';
dump.value.graphJson.value=bad;
panel.update.call(ui,dump);
assert.match(ui.$.vgStatus.textContent,/malformed/i);
assert.equal(ui.$.vgLayoutDiagnostics.textContent,'Layout diagnostics unavailable.');
assert.equal(ui.$.vgMinimap.disabled,true);assert.equal(ui.$.vgMinimap.innerHTML,'');
assert.equal(ui.$.vgFocusMode.disabled,true);assert.equal(ui.$.vgFocusCenter.disabled,true);
assert.equal(ui.$.vgZoomIn.disabled,true);assert.equal(ui.$.vgFitGraph.disabled,true);
const beforeBad=commits.length;
click('vgAddWidth');
assert.equal(commits.length,beforeBad);
assert.equal(dump.value.graphJson.value,bad);
dump.value.graphJson.value=initial;
panel.update.call(ui,dump);
assert.equal(model.parseGraph(ui._vgGraphJson).ordered.length,3);
const overlapLayout=JSON.stringify({source:{x:12,y:12},ribbon:{x:12,y:12},output:{x:500,y:12}});
dump.value.graphLayoutJson.value=overlapLayout;
const beforeDiagnostics=commits.length;panel.update.call(ui,dump);
assert.match(ui.$.vgLayoutDiagnostics.textContent,/Overlapping card pairs: 1/);
assert.match(ui.$.vgLayoutDiagnostics.textContent,/Backward wires: 1/);
assert.equal(commits.length,beforeDiagnostics,'Diagnostics must not commit properties');
dump.value.graphLayoutJson.value='{}';panel.update.call(ui,dump);
const beforeZoom=commits.length,graphBeforeZoom=dump.value.graphJson.value;
ui.$.vgViewport.scrollLeft=100;ui.$.vgViewport.scrollTop=0;
click('vgZoomIn');assert.equal(ui._vgZoom,1.25);
assert.equal(ui.$.vgStage.style.transform,'scale(1.25)');
assert.equal(ui.$.vgCamera.style.width,'1075px');
assert.equal(ui.$.vgViewport.scrollLeft,162.5);
assert.equal(ui.$.vgZoomReset.textContent,'125%');
click('vgFitGraph');assert(ui._vgZoom<1);
assert.equal(commits.length,beforeZoom);
ui.$.vgJump.events.change({target:{value:'output'}});
ui.$.vgFocusMode.events.change({target:{value:'downstream'}});
click('vgFitFocus');assert.equal(ui._vgZoom,1);
click('vgZoomOut');assert.equal(ui._vgZoom,.8);
ui.$.vgViewport.scrollLeft=0;ui.$.vgViewport.scrollTop=0;
const originalPosition=model.parseLayout('{}',graphBeforeZoom).ribbon;
ui.$.vgStage.events.pointerdown({button:0,pointerId:80,clientX:100,clientY:100,target:header('ribbon')});
assert.equal(ui.$.vgZoomIn.disabled,true);
click('vgZoomIn');assert.equal(ui._vgZoom,.8);
ui.$.vgViewport.scrollLeft=8;
ui.$.vgStage.events.pointermove({pointerId:80,clientX:132,clientY:116});
assert.equal(commits.length,beforeZoom);
ui.$.vgStage.events.pointerup({pointerId:80,type:'pointerup'});
assert.equal(commits.length,beforeZoom+1);
const zoomMoved=model.parseLayout(dump.value.graphLayoutJson.value,graphBeforeZoom).ribbon;
assert.equal(zoomMoved.x,originalPosition.x+50);
assert.equal(zoomMoved.y,originalPosition.y+20);
assert.equal(dump.value.graphJson.value,graphBeforeZoom);
click('vgZoomReset');assert.equal(ui._vgZoom,1);
assert.equal(commits.length,beforeZoom+1);
// Deep duplicate is one graph-only native property commit.
dump.value.graphJson.value=initial;dump.value.graphLayoutJson.value='{}';panel.update.call(ui,dump);
const beforeDuplicate=commits.length,priorDup=model.parseGraph(initial);
assert.equal(ui.$.vgDuplicateBranch.disabled,false);
click('vgDuplicateBranch');
assert.equal(commits.length,beforeDuplicate+1);
assert.equal(commits.at(-1).key,'graphJson');
const dupView=model.parseGraph(dump.value.graphJson.value);
assert.equal(dupView.graph.version,2);assert.equal(dupView.graph.output,priorDup.graph.output);
assert.equal(dupView.ordered.length,5);
assert.equal(ui._vgSelected,priorDup.graph.output+'Copy');
assert.equal(dump.value.graphLayoutJson.value,'{}');
const beforeCopy=commits.length;
click('vgCopyBranch');
assert(ui.$.vgBranchText.value.includes('cocos-splines-geometry-branch-v1'));
assert.equal(commits.length,beforeCopy);
click('vgPreviewPaste');assert.equal(ui.$.vgPasteBranch.disabled,false);
assert.match(ui.$.vgBranchStatus.textContent,/reuse/);
ui.$.vgBranchMap.value='{"spline":[1,0,2],"meshAsset":[0,1,2]}';
click('vgPasteBranch');assert.equal(commits.length,beforeCopy);
assert.equal(ui.$.vgPasteBranch.disabled,true);
click('vgPreviewPaste');assert.equal(ui.$.vgPasteBranch.disabled,false);
click('vgPasteBranch');assert.equal(commits.length,beforeCopy+1);
assert.equal(commits.at(-1).key,'graphJson');
assert.equal(model.parseGraph(dump.value.graphJson.value).outputs.length,3);
assert.equal(dump.value.graphLayoutJson.value,'{}');
assert.equal(ui.$.vgPasteBranch.disabled,true);
// Group selection and movement: graph stays byte-identical and one layout commit.
dump.value.graphJson.value=initial;dump.value.graphLayoutJson.value='{}';panel.update.call(ui,dump);
ui._vgIgnoreClick=false;
const groupCount=commits.length;
ui.$.vgStage.events.click({target:card('source')});
ui.$.vgStage.events.click({target:card('ribbon'),ctrlKey:true});
assert.equal(ui._vgSelected,'ribbon');
assert.deepEqual(new Set(ui._vgGroupIds),new Set(['source','ribbon']));
assert.match(ui.$.vgStage.innerHTML,/class="spl-vg-card group-selected(?: [^"]+)?" data-node="source"/);
assert(ui.$.vgMinimap.innerHTML.includes('group-selected'));
assert.match(ui.$.vgGroupSummary.textContent,/2 selected/);
assert.equal(commits.length,groupCount);
click('vgZoomOut');assert.equal(ui._vgZoom,.8);
ui.$.vgViewport.scrollLeft=0;ui.$.vgViewport.scrollTop=0;
const groupStart=model.parseLayout('{}',initial);
ui.$.vgStage.events.pointerdown({button:0,pointerId:90,clientX:100,clientY:100,target:header('source')});
ui.$.vgStage.events.pointermove({pointerId:90,clientX:116,clientY:116});
assert.equal(commits.length,groupCount);
ui.$.vgStage.events.pointerup({pointerId:90,type:'pointerup'});
assert.equal(commits.length,groupCount+1);
assert.equal(commits.at(-1).key,'graphLayoutJson');
const moved=model.parseLayout(dump.value.graphLayoutJson.value,initial);
for(const id of ['source','ribbon'])assert.deepEqual(moved[id],{x:groupStart[id].x+20,y:groupStart[id].y+20});
assert.deepEqual(moved.output,groupStart.output);
ui.$.vgStage.events.keydown({key:'ArrowRight',shiftKey:true,preventDefault(){}});
assert.equal(commits.length,groupCount+2);
const nudged=model.parseLayout(dump.value.graphLayoutJson.value,initial);
assert.equal(nudged.source.x,moved.source.x+24);assert.equal(nudged.ribbon.x,moved.ribbon.x+24);
ui.$.vgStage.events.pointerdown({button:0,pointerId:91,clientX:100,clientY:100,target:header('source')});
ui.$.vgStage.events.pointermove({pointerId:91,clientX:140,clientY:140});
ui.$.vgStage.events.pointercancel({pointerId:91,type:'pointercancel'});
assert.equal(commits.length,groupCount+2);
assert.equal(dump.value.graphJson.value,initial);
click('vgSelectAll');assert.equal(ui._vgGroupIds.length,3);
click('vgClearGroup');assert.equal(ui._vgGroupIds.length,1);
ui._vgIgnoreClick=false;
ui.$.vgStage.events.click({target:card('source'),shiftKey:true});
assert.equal(ui._vgSelected,null);assert.equal(ui._vgGroupIds.length,0);
assert.equal(commits.length,groupCount+2);
// Arrangement operations share one layout-only commit and preserve primary.
dump.value.graphLayoutJson.value=JSON.stringify({source:{x:10,y:20},ribbon:{x:200,y:120},output:{x:500,y:100}});
panel.update.call(ui,dump);
ui.$.vgStage.events.click({target:card('source')});
ui.$.vgStage.events.click({target:card('ribbon'),ctrlKey:true});
const beforeArrange=commits.length;
ui.$.vgArrangeMode.value='top';ui.$.vgArrangeMode.events.change();
assert.equal(ui.$.vgArrange.disabled,false);
click('vgArrange');assert.equal(commits.length,beforeArrange+1);
assert.equal(commits.at(-1).key,'graphLayoutJson');
let ap=model.parseLayout(dump.value.graphLayoutJson.value,initial);
assert.equal(ap.source.y,20);assert.equal(ap.ribbon.y,20);assert.equal(ap.output.y,100);
assert.equal(ui._vgSelected,'ribbon');assert.equal(ui._vgGroupIds.length,2);
click('vgArrange');assert.equal(commits.length,beforeArrange+1);
ui.$.vgArrangeMode.value='distribute-x';ui.$.vgArrangeMode.events.change();
assert.equal(ui.$.vgArrange.disabled,true);
click('vgSelectAll');assert.equal(ui.$.vgArrange.disabled,false);
click('vgArrange');assert.equal(commits.length,beforeArrange+2);
ap=model.parseLayout(dump.value.graphLayoutJson.value,initial);
assert.equal(ap.ribbon.x,255);
assert.equal(dump.value.graphJson.value,initial);
ui.$.vgArrangeMode.value='distribute-y';ui.$.vgArrangeMode.events.change();
click('vgArrange');assert.equal(commits.length,beforeArrange+2);
assert.match(ui.$.vgStatus.textContent,/Not enough span/);
// Batch uses common keys, explicit preview and a single graph-only write.
const batchInitial=model.applyGraphEdit(initial,'duplicate-output-branch',{fromOutputId:'output'});
dump.value.graphJson.value=batchInitial;dump.value.graphLayoutJson.value='{}';panel.update.call(ui,dump);
ui.$.vgStage.events.click({target:card('ribbon')});
ui.$.vgStage.events.click({target:card('ribbonCopy'),ctrlKey:true});
const beforeBatch=commits.length;
assert.equal(ui.$.vgBatchPreview.disabled,false);
assert(ui.$.vgBatchKey.innerHTML.includes('value="width"'));
ui.$.vgBatchKey.value='width';ui.$.vgBatchValue.value='7';
click('vgBatchPreview');assert.equal(ui.$.vgBatchApply.disabled,false);
assert.match(ui.$.vgBatchStatus.textContent,/2 changed nodes/);
assert.equal(commits.length,beforeBatch);
ui.$.vgBatchValue.value='8';click('vgBatchApply');
assert.equal(commits.length,beforeBatch);
click('vgBatchPreview');click('vgBatchApply');
assert.equal(commits.length,beforeBatch+1);
assert.equal(commits.at(-1).key,'graphJson');
const batchView=model.parseGraph(dump.value.graphJson.value);
assert.equal(batchView.map.get('ribbon').width,8);
assert.equal(batchView.map.get('ribbonCopy').width,8);
assert.equal(dump.value.graphLayoutJson.value,'{}');
assert.equal(ui._vgGroupIds.length,2);
ui.$.vgBatchValue.value='0';click('vgBatchPreview');
assert.equal(ui.$.vgBatchApply.disabled,true);
assert.match(ui.$.vgBatchStatus.textContent,/out of range/);
assert.equal(commits.length,beforeBatch+1);
ui.$.vgBatchValue.value='9';click('vgBatchPreview');
click('vgClearGroup');assert.equal(ui.$.vgBatchApply.disabled,true);
click('vgBatchApply');assert.equal(commits.length,beforeBatch+1);
const removalInitial=model.applyGraphEdit(model.applyGraphEdit(initial,'insert',{type:'offset',before:'ribbon'}),'insert',{type:'width',before:'ribbon'});
dump.value.graphJson.value=removalInitial;dump.value.graphLayoutJson.value='{}';panel.update.call(ui,dump);
ui.$.vgStage.events.click({target:card('offset1')});
ui.$.vgStage.events.click({target:card('width1'),ctrlKey:true});
const beforeRemoval=commits.length;
assert.equal(ui.$.vgRemovePreview.disabled,false);
click('vgRemovePreview');
assert.equal(ui.$.vgRemoveApply.disabled,false);
assert.match(ui.$.vgRemoveStatus.textContent,/ribbon.input: width1 → source/);
assert.equal(commits.length,beforeRemoval);
click('vgClearGroup');assert.equal(ui.$.vgRemoveApply.disabled,true);
click('vgRemoveApply');assert.equal(commits.length,beforeRemoval);
ui.$.vgStage.events.click({target:card('offset1'),ctrlKey:true});
click('vgRemovePreview');click('vgRemoveApply');
assert.equal(commits.length,beforeRemoval+1);
assert.equal(commits.at(-1).key,'graphJson');
assert.deepEqual(model.parseGraph(dump.value.graphJson.value).graph,model.parseGraph(initial).graph);
assert.equal(dump.value.graphLayoutJson.value,'{}');
assert.equal(ui._vgGroupIds.length,0);
panel.close.call(ui);
assert.equal(ui.$.vgRemoveApply.disabled,true);
assert.equal(ui.$.vgBatchApply.disabled,true);
assert.equal(ui.$.vgArrange.disabled,true);
assert.equal(ui._vgGroupIds.length,0);
assert.equal(ui.$.vgBranchText.value,'');
assert.equal(ui._vgZoom,1);assert.equal(ui.$.vgZoomIn.disabled,true);
assert.equal(ui.$.vgLayoutDiagnostics.textContent,'');
assert.equal(ui.$.vgMinimap.disabled,true);assert.equal(ui._vgMinimapState,null);
assert.equal(ui._vgGraphJson,null);
const pkg=require(root+'/package.json');
assert(pkg.scripts.test.includes('geometry-graph-visual-inspector-v2.test.cjs'));
const source=require('node:fs').readFileSync(root+'/src/contributions/inspector/GeometryGraph.js','utf8');
assert(source.includes("prop.dispatch('change-dump')"));
assert(!source.includes("Editor.Message.request('scene','set-property'"),
  'Visual Inspector must not call low-level Scene set-property');
assert(!source.includes('await snapshot('),'Visual Inspector must not create an Undo snapshot');
console.log('VISUAL GRAPH INSPECTOR V2 PASS: UI add/remove, typed wires, safe properties, one drag commit, undo reload and invalid JSON isolation.');
