'use strict';
const assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),
 path=require('node:path'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-placement-summary-v2-'));
async function main(){
 try{
  cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json',
    '--noEmit','false','--outDir',tmp],{stdio:'pipe'});
  const {summarizePlacementDiagnostics,summarizePrefabVariants,createPlacementReport,PLACEMENT_REASONS}=
    require(tmp+'/Core/SplinePlacementDiagnostics.js');
  const pt=(index,reason)=>({index,progress:index/9,
    position:{x:index,y:0,z:0},radius:0.25,reason});
  const rows=PLACEMENT_REASONS.map((reason,index)=>pt(index,reason));
  const immutable=JSON.stringify(rows);
  const stats=summarizePlacementDiagnostics(rows);
  assert.equal(stats.total,7);
  assert.equal(stats.accepted,1);
  assert.equal(stats.rejected,6);
  assert.deepEqual(stats.byReason,{
    accepted:1,surface:1,collider:1,peer:1,exclusion:1,density:1,spacing:1,
  });
  assert.deepEqual(stats.examples,{surface:[1],collider:[2],peer:[3],
    exclusion:[4],density:[5],spacing:[6]});
  assert.equal(JSON.stringify(rows),immutable,'Summary must not modify diagnostic plan');
  const many=Array.from({length:2048},(_,index)=>({
    index,progress:index/2047,position:{x:index,y:0,z:0},radius:0,reason:'spacing'
  }));
  const big=summarizePlacementDiagnostics(many);
  assert.equal(big.total,2048);
  assert.equal(big.byReason.spacing,2048);
  assert.deepEqual(big.examples.spacing,[0,1,2],'Return at most three rejected indexes per class');
  assert.deepEqual(summarizePrefabVariants(rows,[{index:0,prefabSlot:4}]),[{slot:4,accepted:1}]);
  assert.deepEqual(summarizePrefabVariants([],[]),[]);
  assert.throws(()=>summarizePrefabVariants(rows,[]),/Incomplete/);
  assert.throws(()=>summarizePrefabVariants(rows,[{index:1,prefabSlot:0}]),/assignment/);
  assert.throws(()=>summarizePrefabVariants(rows,[{index:0,prefabSlot:-1}]),/assignment/);
  assert.throws(()=>summarizePrefabVariants(rows,[{index:0,prefabSlot:0},{index:0,prefabSlot:0}]),/assignment/);
  const report=createPlacementReport(rows,[{index:0,prefabSlot:4}]);
  assert.equal(report.rows[0].prefabSlot,4);
  assert(report.rows.slice(1).every(r=>r.prefabSlot===null));
  assert.deepEqual(report.summary.prefabVariants,[{slot:4,accepted:1}]);
  report.rows[0].position.x=99;assert.equal(rows[0].position.x,0);
  report.rows[0].position.x=0;
  const empty=summarizePlacementDiagnostics([]);
  assert.equal(empty.total,0);assert.equal(empty.accepted,0);
  assert.deepEqual(empty.examples.colliDER,undefined);
  assert.throws(()=>summarizePlacementDiagnostics([pt(1,'unknown')]));
  assert.throws(()=>summarizePlacementDiagnostics([pt(2,'spacing'),pt(1,'accepted')]));
  assert.throws(()=>summarizePlacementDiagnostics([pt(1,'accepted'),pt(1,'accepted')]));
  assert.throws(()=>summarizePlacementDiagnostics([{...pt(0,'accepted'),radius:NaN}]));
  assert.throws(()=>summarizePlacementDiagnostics(many.concat(many[0])));

  // Compare report and standalone histogram with frozen reference, including
  // unordered assignments and sparse authored slot IDs beyond the graph cap.
  const {referencePrefabVariants,referencePlacementReport}=require('./fixtures/placement-report-reference.cjs');
  let rng=0x2ae5f;
  const rand=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
  const compareReport=(items,assignments,stages)=>{
    const input=JSON.stringify([items,assignments,stages]);
    const expected=referencePlacementReport(items,assignments,stages,summarizePlacementDiagnostics);
    const actual=createPlacementReport(items,assignments,stages);
    assert.deepEqual(actual,expected);
    assert.deepEqual(summarizePrefabVariants(items,assignments),referencePrefabVariants(items,assignments));
    if(actual.rows.length)actual.rows[0].position.x=999;
    if(actual.summary.graphStages?.length)actual.summary.graphStages[0].examples.push(999);
    if(actual.summary.prefabVariants.length)actual.summary.prefabVariants[0].accepted=999;
    assert.equal(JSON.stringify([items,assignments,stages]),input);
    assert.deepEqual(createPlacementReport(items,assignments,stages),expected);
  };
  for(let pass=0;pass<120;pass++){
    const n=pass%5===0?2048:Math.floor(rand()*100);
    const items=Array.from({length:n},(_,i)=>({index:n===2048?i:i*2,progress:n<=1?0:i/(n-1),position:{x:rand()*100,y:-rand(),z:0},radius:rand(),reason:pass%3===0?'accepted':PLACEMENT_REASONS[Math.floor(rand()*PLACEMENT_REASONS.length)]}));
    const slots=[0,3,127,2048,Number.MAX_SAFE_INTEGER];
    const assignments=items.filter(d=>d.reason==='accepted').map(d=>({index:d.index,prefabSlot:slots[Math.floor(rand()*slots.length)]})).reverse();
    const stages=pass%2===0?[{id:'dist',type:'count',input:0,output:n,rejected:0,examples:[]}]:undefined;
    compareReport(items,assignments,stages);
  }
  compareReport([],[],[]);
  compareReport(many,[]);
  for(const bad of [[],[{index:1,prefabSlot:0}],[{index:0,prefabSlot:NaN}],[{index:0,prefabSlot:0},{index:0,prefabSlot:0}],[{index:0,prefabSlot:Number.MAX_SAFE_INTEGER+1}],[,]]){
    assert.throws(()=>createPlacementReport(rows,bad));
    assert.throws(()=>referencePlacementReport(rows,bad,undefined,summarizePlacementDiagnostics));
  }
  assert.throws(()=>createPlacementReport([{...rows[0],radius:NaN}],[{index:0,prefabSlot:0}]),/summary/);

  const registry=new Map();
  const sceneRoot={uuid:'scene',components:[],children:[],isValid:true};
  const component={kind:'Splines.SplineObjectController',enabled:true,
    summarizePlacement:()=>stats,previewPlacementReport:()=>report,setPlacementInspection:(index,r)=>{assert.equal(r,report);component.focus=index;}};
  const node={uuid:'controller',isValid:true,components:[component],
    children:[],parent:sceneRoot};
  sceneRoot.children.push(node);registry.set('controller',node);
  const cc={director:{getScene:()=>sceneRoot},js:{getClassName:x=>x.kind}};
  const original=Module._load;
  Module._load=function(request,parent,isMain){
    if(request==='cc')return cc;
    if(request==='./SplineExampleScene'&&parent?.filename.endsWith('scene.js'))
      return {queryExampleGalleryScene:()=>({})};
    if(request==='./SplineJunctionScene'&&parent?.filename.endsWith('scene.js'))
      return {createJunctionScene:()=>({})};
    return original.apply(this,arguments);
  };
  const oldEditor=globalThis.Editor;
  try{
   const scene=require(root+'/dist/scene.js');
   assert(typeof scene.methods.queryPlacementSummary==='function');
   assert.deepEqual(scene.methods.queryPlacementSummary('controller'),{ok:true,summary:stats});
   assert.equal(scene.methods.queryPlacementSummary('missing').ok,false);
   component.enabled=false;
   assert.equal(scene.methods.queryPlacementSummary('controller').ok,false);
   component.enabled=true;
   component.summarizePlacement=()=>{throw Error('Physics readback unavailable');};
   const failed=scene.methods.queryPlacementSummary('controller');
   assert.equal(failed.ok,false);
   assert.match(failed.error,/Physics readback unavailable/);
   component.summarizePlacement=()=>({total:2050,accepted:1});
   assert.equal(scene.methods.queryPlacementSummary('controller').ok,false);
   component.summarizePlacement=()=>stats;
   const calls=[];
   let selected='controller';
   globalThis.Editor={
    Selection:{getSelected:()=>selected?[selected]:[]},
    Message:{request:async (...args)=>{
     calls.push(args);
     if(args[0]==='cocos-splines'&&args[1]==='query-placement-summary')
      return extension.methods.queryPlacementSummary(...args.slice(2));
     if(args[0]==='scene'&&args[1]==='execute-scene-script'){
      const payload=args[2];
      assert.equal(payload.name,'cocos-splines');
      return scene.methods[payload.method](...payload.args);
     }
     throw Error('Read-only placement query must not invoke other Scene operations.');
    }}
   };
   const extension=require(root+'/dist/main.js');
   const result=await extension.methods.queryPlacementSummary();
   assert.deepEqual(result,{ok:true,summary:stats});
   assert.equal(calls.length,1,'One read-only Scene request');
   assert.equal(calls[0][2].method,'queryPlacementSummary');
   assert.deepEqual(calls[0][2].args,['controller']);
   selected='';
   assert.equal((await extension.methods.queryPlacementSummary()).ok,false);
   assert.equal(calls.length,1,'No request without selection');
   selected='controller';
   const panel=require(root+'/dist/contributions/inspector/ObjectController.js');
   assert.match(panel.template,/spl-placement-analyze/);
   assert.match(panel.template,/spl-placement-results/);
   const control=(id)=>({
    id,disabled:false,textContent:'',className:'',
    addEventListener(name,fn){this.events??={};this.events[name]=fn;}
   });
   const ui={$:{
    spawn:control('spawn'),respawn:control('respawn'),
    clearSpawned:control('clearSpawned'),
    placementAnalyze:control('placementAnalyze'),
    placementSummary:control('placementSummary'),
    placementCsv:{...control('csv'),value:'',hidden:true,focus(){},select(){this.selected=true;}},
    placementCsvSelect:control('csvSelect'),
    placementEvidence:{...control('evidence'),value:'',hidden:true,focus(){},select(){this.selected=true;}},
    placementEvidenceSelect:control('evidenceSelect'),
    placementIndex:{...control('index'),value:'4'},placementInspect:control('inspect'),placementClear:control('clear'),placementDetail:control('detail'),
    status:control('status'),
   }};
   panel.ready.call(ui);
   assert(ui.$.placementAnalyze.events.click);
   await ui.$.placementAnalyze.events.click();
   assert.match(ui.$.placementSummary.textContent,/Total: 7/);
   assert.match(ui.$.placementSummary.textContent,/Accepted: 1/);
   assert.match(ui.$.placementSummary.textContent,/Rejected: 6/);
   assert.match(ui.$.placementSummary.textContent,/Surface: 1/);
   assert.match(ui.$.placementSummary.textContent,/Spacing: 1/);
   assert.match(ui.$.placementSummary.textContent,/index 6/);
   assert.equal(ui.$.placementAnalyze.disabled,false);
   assert.equal(ui.$.placementCsv.hidden,false);
   assert.match(ui.$.placementCsv.value,/0,0,0,0,0,0.25,4,accepted,accepted/);
   ui.$.placementCsvSelect.events.click();assert.equal(ui.$.placementCsv.selected,true);
   const captured=JSON.parse(ui.$.placementEvidence.value);
   assert.equal(captured.schema,'cocos-splines/placement-evidence/v1');
   assert.equal(captured.capture.nodeUuid,'controller');
   assert.equal(captured.capture.pluginVersion,require(root+'/package.json').version);
   assert.equal(captured.mode,'ordinary');assert.equal(captured.stages,null);
   assert.equal(captured.csv,ui.$.placementCsv.value);
   assert.deepEqual(captured.summary.prefabVariants,[{slot:4,accepted:1}]);
   assert.equal(ui.$.placementEvidence.hidden,false);
   ui.$.placementEvidenceSelect.events.click();assert.equal(ui.$.placementEvidence.selected,true);
   assert.equal(calls.length,3,'Inspector click uses plugin and read-only Scene query');
   component.previewPlacementReport=()=>{throw Error('invalid density');};
   await ui.$.placementAnalyze.events.click();
   assert.match(ui.$.placementSummary.textContent,/invalid density/);
   assert.equal(ui.$.placementEvidence.hidden,true);assert.equal(ui.$.placementEvidence.value,'');
   assert.equal(ui.$.placementEvidenceSelect.disabled,true);
   assert.equal(ui.$.placementAnalyze.disabled,false);
   assert.equal(calls.length,5,'Second click repeats plugin and Scene query without snapshot');
   component.previewPlacementReport=()=>report;
   await ui.$.placementInspect.events.click();
   assert.equal(component.focus,4);
   assert.match(ui.$.placementDetail.textContent,/Candidate #4/);
   assert.match(ui.$.placementDetail.textContent,/exclusion/);
   assert.deepEqual(calls.at(-1)[2].args,['controller',true,4]);
   await ui.$.placementClear.events.click();
   assert.equal(component.focus,-1);assert.equal(ui.$.placementDetail.hidden,true);
   const {formatPlacementSummary,formatPlacementCsv,formatPlacementEvidence}=require(root+'/dist/contributions/inspector/common.js');
   assert.throws(()=>formatPlacementEvidence(report.summary,report.rows,{...captured.capture,buildSha:'abc'}),/metadata/);
   assert.throws(()=>formatPlacementEvidence(report.summary,report.rows,{...captured.capture,capturedAt:'2026-02-30T00:00:00.000Z'}),/metadata/);
   assert.throws(()=>formatPlacementEvidence(report.summary,report.rows.slice(1),captured.capture),/snapshot/);
   const clean=JSON.parse(formatPlacementEvidence(report.summary,report.rows,{...captured.capture,unexpected:'not copied'}));
   assert.equal(clean.capture.unexpected,undefined);
   assert.equal(ui.$.placementCsv.hidden,false);assert(ui.$.placementCsv.value.length>0);
   assert.equal(formatPlacementCsv(report.summary,report.rows).trim().split('\r\n').length,8);
   assert.match(formatPlacementCsv(report.summary,report.rows),/,rejected,surface/);
   assert.throws(()=>formatPlacementCsv(report.summary,report.rows.slice(1)));
   assert.throws(()=>formatPlacementCsv(report.summary,report.rows.map((r,i)=>i===0?{...r,prefabSlot:5}:r)),/totals/);
   assert.throws(()=>formatPlacementCsv(report.summary,report.rows.map((r,i)=>i===1?{...r,prefabSlot:4}:r)),/slot/);
   assert.equal(formatPlacementCsv(createPlacementReport([],[]).summary,[]).trim().split('\r\n').length,1);
   assert.match(formatPlacementSummary(empty),/Total: 0/);
   assert.match(formatPlacementSummary({...stats,prefabVariants:[{slot:4,accepted:1}]}),/Slot 4: 1/);
   assert.match(formatPlacementSummary({...empty,prefabVariants:[]}),/No accepted placements/);
   assert.throws(()=>formatPlacementSummary({...stats,prefabVariants:[]}),/totals/);
   assert.throws(()=>formatPlacementSummary({...stats,prefabVariants:[{slot:4,accepted:1},{slot:4,accepted:1}]}),/order/);
   assert.throws(()=>formatPlacementSummary({...stats,prefabVariants:[{slot:-1,accepted:1}]}));
   assert.throws(()=>formatPlacementSummary({...stats,rejected:99}));
   assert.throws(()=>formatPlacementSummary({...stats,byReason:{...stats.byReason,spacing:NaN}}));
   const graphSummary={...empty,total:3,accepted:1,rejected:2,byReason:{...empty.byReason,accepted:1,exclusion:1,surface:1},examples:{...empty.examples,exclusion:[2],surface:[0]},graphStages:[{id:'dist',type:'count',input:0,output:3,rejected:0,examples:[]},{id:'range',type:'range',input:3,output:2,rejected:1,examples:[2]},{id:'ground',type:'surface',input:2,output:1,rejected:1,examples:[0]},{id:'prefab',type:'prefab',input:1,output:1,rejected:0,examples:[]},{id:'out',type:'output',input:1,output:1,rejected:0,examples:[]}]};
   assert.match(formatPlacementSummary(graphSummary),/ground \(surface\): 2 → 1/);
   assert.throws(()=>formatPlacementSummary({...graphSummary,graphStages:graphSummary.graphStages.map(s=>s.id==='ground'?{...s,input:3}:s)}));
   const peerGraphSummary={...empty,total:3,accepted:1,rejected:2,byReason:{...empty.byReason,accepted:1,peer:2},examples:{...empty.examples,peer:[0,2]},graphStages:[{id:'dist',type:'count',input:0,output:3,rejected:0,examples:[]},{id:'peers',type:'sharedOccupancy',input:3,output:1,rejected:2,examples:[0,2]},{id:'prefab',type:'prefab',input:1,output:1,rejected:0,examples:[]},{id:'out',type:'output',input:1,output:1,rejected:0,examples:[]}]};
   assert.match(formatPlacementSummary(peerGraphSummary),/peers \(sharedOccupancy\): 3 → 1/);
   const unsafe={...stats,examples:{...stats.examples,surface:['<script>']}};
   assert.throws(()=>formatPlacementSummary(unsafe));
   // Batch diagnostics IPC transports bounded primitive snapshots, never native objects.
   const member={node:{uuid:'member',name:'<A>'}};
   const batch={kind:'Splines.SplinePopulationBatchController',enabled:true,
    previewBatchPlacement:()=>({completed:[{controller:member,priority:0,inputIndex:0,mode:'ordinary',
     internalPeers:[],externalPeers:[],internalOccupantCount:0,externalOccupantCount:0,
     publishesRoot:true,acceptedIndices:[0],summary:{...stats,prefabVariants:[{slot:4,accepted:1}]}}],failed:null,error:null,skipped:[],total:7,accepted:1,rejected:6})};
   const batchNode={uuid:'batch',name:'Batch',isValid:true,components:[batch],children:[],parent:sceneRoot};
   sceneRoot.children.push(batchNode);
   const snapshot=scene.methods.queryPopulationBatchSummary('batch');
   assert.equal(snapshot.ok,true);assert.equal(snapshot.summary.rows[0].name,'<A>');
   assert.deepEqual(snapshot.summary.rows[0].summary.prefabVariants,[{slot:4,accepted:1}]);
   assert(!JSON.stringify(snapshot).includes('controller'));
   assert.equal(scene.methods.queryPopulationBatchSummary('missing').ok,false);
   batchNode.components.push(batch);assert.equal(scene.methods.queryPopulationBatchSummary('batch').ok,false);batchNode.components.pop();
   const savedPreview=batch.previewBatchPlacement;
   batch.previewBatchPlacement=()=>({...savedPreview(),total:8});
   assert.equal(scene.methods.queryPopulationBatchSummary('batch').ok,false);
   batch.previewBatchPlacement=savedPreview;
   const batchPanel=require(root+'/dist/contributions/inspector/PopulationBatchController.js');
   assert.match(batchPanel.template,/Analyze Batch/);
   assert.match(batchPanel.template,/spl-field-controllers/);
   assert.match(batchPanel.formatBatchSummary(snapshot.summary),/<A>.*Priority 0/);
   assert.match(batchPanel.formatBatchSummary(snapshot.summary),/Rejected: 6/);
   assert.match(batchPanel.formatBatchSummary(snapshot.summary),/Slot 4: 1/);
   const graphPreview=()=>({completed:[{...savedPreview().completed[0],mode:'graph',acceptedIndices:[1],
    summary:{...graphSummary,prefabVariants:[{slot:2,accepted:1}]}}],
    failed:null,error:null,skipped:[],total:3,accepted:1,rejected:2});
   batch.previewBatchPlacement=graphPreview;
   const graphSnapshot=scene.methods.queryPopulationBatchSummary('batch');
   assert.equal(graphSnapshot.ok,true);
   assert.deepEqual(graphSnapshot.summary.rows[0].summary.graphStages,graphSummary.graphStages);
   assert.match(batchPanel.formatBatchSummary(graphSnapshot.summary),/ground \(surface\): 2 → 1/);
   assert.match(batchPanel.formatBatchSummary(graphSnapshot.summary),/Slot 2: 1/);
   for(const corrupt of [
    s=>delete s.prefabVariants,s=>s.prefabVariants[0].accepted=2,
    s=>s.prefabVariants.push({slot:2,accepted:1}),s=>delete s.graphStages,
    s=>s.graphStages[2].input=99,s=>s.graphStages[2].examples=['<script>'],
    s=>s.graphStages[0].id='bad<script>',s=>s.graphStages[1].output=3
   ]){
    batch.previewBatchPlacement=()=>{const p=JSON.parse(JSON.stringify(graphPreview()));corrupt(p.completed[0].summary);return p;};
    assert.equal(scene.methods.queryPopulationBatchSummary('batch').ok,false);
   }
   batch.previewBatchPlacement=savedPreview;
   assert.throws(()=>batchPanel.formatBatchSummary({...snapshot.summary,total:99}));
   const partial={...savedPreview(),failed:{node:{uuid:'failed',name:'B'}},error:'Invalid peer',skipped:[{node:{uuid:'skip',name:'C'}}]};
   batch.previewBatchPlacement=()=>partial;
   const partialResult=scene.methods.queryPopulationBatchSummary('batch');
   assert.match(batchPanel.formatBatchSummary(partialResult.summary),/Failed: B · Invalid peer/);
   assert.match(batchPanel.formatBatchSummary(partialResult.summary),/Skipped: C/);
   batch.previewBatchPlacement=savedPreview;
   const originalRequest=Editor.Message.request;
   let selectedIds=['batch'],pendingResolve;
   Editor.Selection.getSelected=()=>selectedIds;
   Editor.Message.request=async(...args)=>{
    if(args[0]==='cocos-splines'&&args[1]==='query-population-batch-summary')
     return extension.methods.queryPopulationBatchSummary(args[2]);
    return originalRequest(...args);
   };
   const beforeBatchCalls=calls.length;
   const batchCapture=await extension.methods.queryPopulationBatchSummary('batch');
   assert.equal(batchCapture.ok,true);assert.equal(batchCapture.capture.nodeUuid,'batch');
   assert.equal(batchCapture.capture.pluginVersion,require(root+'/package.json').version);
   assert.deepEqual(batchCapture.summary.rows[0].acceptedIndices,[0]);
   assert.equal(calls.length,beforeBatchCalls+1);
   assert.equal(calls.at(-1)[2].method,'queryPopulationBatchSummary');
   selectedIds=['batch','controller'];
   assert.equal((await extension.methods.queryPopulationBatchSummary('batch')).ok,false);
   selectedIds=['batch'];
   const batchUI={$:Object.fromEntries(Object.keys(batchPanel.$).map(k=>[k,control(k)]))};
   Object.assign(batchUI.$.evidence,{value:'',hidden:true,focus(){},select(){this.selected=true;}});
   const dump={value:{controllers:{value:[]},runOnStart:{value:false}}};
   batchPanel.ready.call(batchUI);batchPanel.update.call(batchUI,dump);
   await batchUI.$.analyze.events.click();
   assert.match(batchUI.$.results.textContent,/Total: 7/);
   assert.equal(batchUI.$.analyze.disabled,false);
   assert.equal(batchUI.$.evidence.hidden,false);
   batchUI.$.evidenceSelect.events.click();assert.equal(batchUI.$.evidence.selected,true);
   const {parseBatchEvidence,serializeBatchEvidence,compareBatchEvidence}=require(root+'/dist/SplinePopulationBatchEvidence');
   const originalEvidence=batchUI.$.evidence.value,ev=parseBatchEvidence(originalEvidence);
   assert.equal(ev.status,'COMPLETE_SIMULATION');assert.equal(ev.nativeAcceptance,'NOT_CERTIFIED');
   assert.deepEqual(ev.summary.rows[0].acceptedIndices,[0]);
   assert.equal(compareBatchEvidence(ev,ev).status,'OBSERVED_MATCH');
   const changed=JSON.parse(originalEvidence);changed.summary.rows[0].acceptedIndices=[7];changed.summary.rows[0].acceptedExamples=[7];
   const diff=compareBatchEvidence(ev,changed);assert.equal(diff.status,'OBSERVED_DIFFERENCES');
   assert.deepEqual(diff.rows[0].addedAcceptedIndices,[7]);assert.deepEqual(diff.rows[0].removedAcceptedIndices,[0]);
   const partialEvidence=parseBatchEvidence(serializeBatchEvidence(partialResult.summary,ev.capture));
   assert.equal(partialEvidence.status,'PARTIAL_SIMULATION');
   assert.equal(compareBatchEvidence(ev,partialEvidence).status,'PARTIAL_NOT_COMPARABLE');
   assert.equal(compareBatchEvidence(ev,partialEvidence).totals,null);
   const graphEvidence=parseBatchEvidence(serializeBatchEvidence(graphSnapshot.summary,ev.capture));
   assert.equal(graphEvidence.summary.rows[0].summary.graphStages.length,5);
   for(const corrupt of [
    p=>p.summary.rows[0].acceptedIndices=[1],p=>p.summary.rows[0].acceptedIndices=[0,1],
    p=>p.summary.rows[0].summary.prefabVariants[0].accepted=2,p=>p.summary.rows.push(p.summary.rows[0]),
    p=>p.status='PARTIAL_SIMULATION',p=>p.nativeAcceptance='PASS',p=>p.capture.buildSha='abc'
   ]){const bad=JSON.parse(originalEvidence);corrupt(bad);assert.throws(()=>parseBatchEvidence(JSON.stringify(bad)));}
   const compareCli=path.join(root,'docs/native-qa/compare-population-batch.cjs'),oldFile=path.join(tmp,'batch-old.json'),newFile=path.join(tmp,'batch-new.json');
   fs.writeFileSync(oldFile,originalEvidence);fs.writeFileSync(newFile,JSON.stringify(changed));
   const sameCli=cp.spawnSync(process.execPath,[compareCli,oldFile,oldFile],{encoding:'utf8'});
   assert.equal(sameCli.status,0,sameCli.stderr);assert.match(JSON.parse(sameCli.stdout).inputSha256.before,/^[a-f0-9]{64}$/);
   assert.equal(cp.spawnSync(process.execPath,[compareCli,oldFile,newFile],{encoding:'utf8'}).status,1);
   fs.writeFileSync(newFile,'{');assert.equal(cp.spawnSync(process.execPath,[compareCli,oldFile,newFile],{encoding:'utf8'}).status,2);
   Editor.Message.request=()=>new Promise(resolve=>{pendingResolve=resolve;});
   const pending=batchUI.$.analyze.events.click();
   selectedIds=['controller'];batchPanel.update.call(batchUI,dump);
   pendingResolve(snapshot);await pending;
   assert(!batchUI.$.results.textContent.includes('Total: 7'),'Discard stale response');
   assert.equal(batchUI.$.evidence.hidden,true);assert.equal(batchUI.$.evidence.value,'');
   selectedIds=['batch'];batchPanel.update.call(batchUI,{...dump,values:[{},{}]});
   assert.equal(batchUI.$.analyze.disabled,true);
   batchPanel.close.call(batchUI);assert.equal(batchUI.$.evidenceSelect.disabled,true);
   Editor.Message.request=originalRequest;
   // Mutation uses explicit confirmation and exactly one post-commit snapshot.
   selectedIds=['batch'];let decision=0,mutationCalls=0,snapshotCalls=0,snapshotFailure=false,changeSelection=false;
   batch.respawnEditorBatch=()=>{mutationCalls++;return {completed:[{controller:member,count:1}],cleanupErrors:[]};};
   Editor.Dialog={info:async()=>{if(changeSelection)selectedIds=['controller'];return {response:decision};}};
   Editor.Message.request=async(...args)=>{
    if(args[0]==='cocos-splines'&&args[1]==='respawn-population-batch')return extension.methods.respawnPopulationBatch(args[2]);
    if(args[0]==='scene'&&args[1]==='snapshot'){snapshotCalls++;return !snapshotFailure;}
    return originalRequest(...args);
   };
   assert.match(batchPanel.template,/Respawn Batch/);
   decision=1;assert.equal((await extension.methods.respawnPopulationBatch('batch')).canceled,true);
   assert.equal(mutationCalls,0);assert.equal(snapshotCalls,0);
   decision=0;changeSelection=true;
   assert.equal((await extension.methods.respawnPopulationBatch('batch')).committed,false);
   assert.equal(mutationCalls,0);changeSelection=false;selectedIds=['batch'];
   const edited=await extension.methods.respawnPopulationBatch('batch');
   assert.equal(edited.ok,true);assert.equal(edited.snapshotRecorded,true);assert.equal(edited.total,1);
   assert.equal(mutationCalls,1);assert.equal(snapshotCalls,1);
   snapshotFailure=true;
   const historyFailure=await extension.methods.respawnPopulationBatch('batch');
   assert.equal(historyFailure.ok,false);assert.equal(historyFailure.committed,true);
   assert.match(historyFailure.error,/snapshot failed/);assert.equal(snapshotCalls,2);
   snapshotFailure=false;
   batch.respawnEditorBatch=()=>{throw Error('invalid placement');};
   assert.equal((await extension.methods.respawnPopulationBatch('batch')).committed,false);assert.equal(snapshotCalls,2);
   batch.respawnEditorBatch=()=>{throw Error('staging failure; rollback failed: native callback');};
   assert.equal((await extension.methods.respawnPopulationBatch('batch')).committed,null);assert.equal(snapshotCalls,2);
   batch.respawnEditorBatch=()=>{mutationCalls++;return {completed:[{controller:member,count:1}],cleanupErrors:['cleanup warning']};};
   const editUI={$:Object.fromEntries(Object.keys(batchPanel.$).map(k=>[k,control(k)]))};
   batchPanel.ready.call(editUI);batchPanel.update.call(editUI,dump);
   await editUI.$.respawn.events.click();
   assert.match(editUI.$.actionResult.textContent,/Scene snapshot accepted/);
   assert.match(editUI.$.actionResult.textContent,/cleanup warning/);
   assert.equal(editUI.$.respawn.disabled,false);
   assert.equal(snapshotCalls,3);
   let confirmResolve;
   Editor.Dialog.info=()=>new Promise(resolve=>{confirmResolve=resolve;});
   const editing=editUI.$.respawn.events.click();
   assert.equal(editUI.$.analyze.disabled,true);assert.equal(editUI.$.respawn.disabled,true);
   assert.match((await extension.methods.respawnPopulationBatch('batch')).error,/already running/);
   confirmResolve({response:1});await editing;assert.equal(snapshotCalls,3);
   assert.equal(editUI.$.respawn.disabled,false);
   batchPanel.close.call(editUI);
   Editor.Message.request=originalRequest;
   panel.close.call(ui);assert.equal(ui.$.placementEvidence.hidden,true);assert.equal(ui.$.placementEvidenceSelect.disabled,true);
   const packageJSON=require(root+'/package.json');
   assert.deepEqual(packageJSON.contributions.messages['query-placement-summary'].methods,
      ['queryPlacementSummary']);
   assert(packageJSON.scripts.test.includes('placement-summary-v2.test.cjs'));
   const source=fs.readFileSync(root+'/src/main.js','utf8');
   const start=source.indexOf('async queryPlacementSummary(includeRows=false,focusIndex=null)');
   assert(start!==-1);
   const next=source.indexOf('async spawnPrefabs',start);
   assert(!source.slice(start,next).includes('snapshot('),
     'Summary should never create Scene Undo snapshot');
   console.log('PLACEMENT SUMMARY V2 PASS: 7 exact reason counts, example indexes, bounded Scene IPC, read-only Inspector snapshot and validation.');
  }finally{
   Module._load=original;
   globalThis.Editor=oldEditor;
  }
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
