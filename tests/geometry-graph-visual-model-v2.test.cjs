'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),
  cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-visual-model-'));
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit',
   'false','--outDir',temp],{stdio:'pipe'});
 const core=require(temp+'/Core/SplineGeometryGraph.js');
 const m=require(root+'/dist/SplineGeometryGraphVisualModel.js');
 const source=core.DEFAULT_GEOMETRY_GRAPH;
 assert.equal(m.parseGraph(source).ordered.length,3);
 assert.deepEqual(m.parseGraph(source).ordered.map(n=>n.id),
   core.parseGeometryGraph(source).nodes.map(n=>n.id));
 let transform=m.applyGraphEdit(source,'insert',{type:'transform',before:'ribbon'});
 assert.equal(m.parseGraph(transform).map.get('ribbon').input,'transform1');
 transform=m.applyGraphEdit(transform,'param',{id:'transform1',key:'rotateY',value:90});
 transform=m.applyGraphEdit(transform,'param',{id:'transform1',key:'pathScale',value:2});
 assert.equal(m.parseGraph(transform).map.get('transform1').rotateY,90);
 for(const key of ['translateX','translateY','translateZ','rotateX','rotateY','rotateZ','pathScale'])
  assert(m.renderNodeParameters(transform,'transform1').includes('data-graph-param="'+key+'"'));
 assert.throws(()=>m.applyGraphEdit(transform,'param',{id:'transform1',key:'pathScale',value:0}));
 transform=m.applyGraphEdit(transform,'remove',{id:'transform1'});
 assert.equal(m.parseGraph(transform).map.get('ribbon').input,'source');
 let noise=m.applyGraphEdit(source,'insert',{type:'noise',before:'ribbon'});
 noise=m.applyGraphEdit(noise,'param',{id:'noise1',key:'noiseRight',value:.5});
 noise=m.applyGraphEdit(noise,'param',{id:'noise1',key:'noiseSeed',value:17});
 assert.equal(m.parseGraph(noise).map.get('noise1').noiseSeed,17);
 for(const key of ['noiseRight','noiseUp','noiseForward','noiseFrequency','noiseOctaves','noisePersistence','noisePhase','noiseSeed','noiseFadeEnds'])
  assert(m.renderNodeParameters(noise,'noise1').includes('data-graph-param="'+key+'"'));
 for(const [key,value] of [['noiseSeed',1.2],['noiseFrequency',1.5],['noiseOctaves',7],['noiseFadeEnds',.6]])
  assert.throws(()=>m.applyGraphEdit(noise,'param',{id:'noise1',key,value}));
 assert(m.renderNodeParameters(noise,'noise1').includes('Component Layers (same Node)'));
 noise=m.applyGraphEdit(noise,'param',{id:'noise1',key:'noiseMode',value:1});
 assert.equal(m.parseGraph(noise).map.get('noise1').noiseMode,1);
 assert(!m.renderNodeParameters(noise,'noise1').includes('data-graph-param="noiseRight"'));
 assert.throws(()=>m.applyGraphEdit(noise,'param',{id:'noise1',key:'noiseMode',value:.5}));
 noise=m.applyGraphEdit(noise,'param',{id:'noise1',key:'noiseMode',value:0});
 assert.equal(m.parseGraph(noise).map.get('noise1').noiseRight,.5);
 assert(m.renderNodeParameters(noise,'noise1').includes('data-graph-param="noiseRight"'));
 noise=m.applyGraphEdit(noise,'remove',{id:'noise1'});
 assert.equal(m.parseGraph(noise).map.get('ribbon').input,'source');
 for(const type of ['reverse','clip','resample']){
  let p=m.applyGraphEdit(source,'insert',{type,before:'ribbon'});
  const id=type+'1';
  assert.equal(m.parseGraph(p).map.get('ribbon').input,id);
  if(type==='clip'){
   p=m.applyGraphEdit(p,'param',{id,key:'clipStart',value:.25});
   assert.throws(()=>m.applyGraphEdit(p,'param',{id,key:'clipEnd',value:.1}));
   assert(m.renderNodeParameters(p,id).includes('data-graph-param="clipEnd"'));
  }
  if(type==='resample'){
   p=m.applyGraphEdit(p,'param',{id,key:'resampleSegments',value:64});
   assert.throws(()=>m.applyGraphEdit(p,'param',{id,key:'resampleSegments',value:4.5}));
   assert(m.renderNodeParameters(p,id).includes('data-graph-param="resampleSegments"'));
  }
  p=m.applyGraphEdit(p,'remove',{id});
  assert.equal(m.parseGraph(p).map.get('ribbon').input,'source');
 }
 let conform=m.applyGraphEdit(source,'insert',{type:'conform',before:'ribbon'});
 for(const key of ['conformRayHeight','conformRayDepth','conformOffset','conformMinNormalY','conformMissing','conformAlign'])assert(m.renderNodeParameters(conform,'conform1').includes('data-graph-param="'+key+'"'));
 conform=m.applyGraphEdit(conform,'param',{id:'conform1',key:'conformMissing',value:1});
 assert.throws(()=>m.applyGraphEdit(conform,'param',{id:'conform1',key:'conformAlign',value:.5}));
 conform=m.applyGraphEdit(conform,'remove',{id:'conform1'});
 assert.equal(m.parseGraph(conform).map.get('ribbon').input,'source');
 let multiSpline=m.applyGraphEdit(source,'add-spline-output',{fromOutputId:'output'});
 let view=m.parseGraph(multiSpline);
 assert.equal(view.graph.version,2);
 assert.equal(view.map.get('splineSource').slot,1);
 assert.equal(view.map.get(view.map.get('outputBranch').input).input,'splineSource');
 assert(m.renderNodeParameters(multiSpline,'splineSource').includes('B (Spline B)'));
 assert.throws(()=>m.applyGraphEdit(multiSpline,'param',{id:'splineSource',key:'slot',value:0}));
 multiSpline=m.applyGraphEdit(multiSpline,'add-spline-output',{fromOutputId:'outputBranch'});
 view=m.parseGraph(multiSpline);
 assert.equal(view.map.get('splineSource1').slot,2);
 assert.throws(()=>m.applyGraphEdit(multiSpline,'add-spline-output',{fromOutputId:'output'}),/slots/i);
 multiSpline=m.applyGraphEdit(multiSpline,'remove-output',{id:'outputBranch1'});
 multiSpline=m.applyGraphEdit(multiSpline,'set-default-output',{id:'outputBranch'});
 multiSpline=m.applyGraphEdit(multiSpline,'remove-output',{id:'output'});
 view=m.parseGraph(multiSpline);
 assert.equal(view.graph.version,1);
 assert.equal(view.map.get('splineSource').slot,1);
 // Named ports are mirrored between Core and the editor model.
 for(const type of Object.keys(m.TYPES)){
  assert.deepEqual(m.inputPorts(type).map(({key,type,required})=>({key,type,required})),core.geometryInputPorts(type));
 }
 assert.deepEqual(core.geometryInputLinks({id:'d',type:'meshDeform',input:'p',meshInput:'asset'}).map(l=>[l.port.key,l.sourceId]),[['input','p'],['meshInput','asset']]);
 assert.throws(()=>m.applyGraphEdit(source,'connect',{source:'source',target:'ribbon',port:'meshInput'}),/socket/i);
 assert.throws(()=>m.applyGraphEdit(source,'connect',{source:'source',target:'ribbon',port:'__proto__'}),/socket/i);
 assert.equal(m.applyGraphEdit(source,'connect',{source:'source',target:'ribbon',port:'input'}),source);
 // Add a second source and merge in one validated transaction.
 let joined=m.applyGraphEdit(source,'add-merge-path',{before:'ribbon'});
 let jview=m.parseGraph(joined);
 assert.equal(jview.graph.version,1);
 assert.equal(jview.map.get('mergePath').input,'source');
 assert.equal(jview.map.get('mergePath').pathInputB,'splineSource');
 assert.equal(jview.map.get('ribbon').input,'mergePath');
 assert.deepEqual(core.parseGeometryGraph(joined).nodes.map(n=>n.id),jview.ordered.map(n=>n.id));
 assert(m.renderGraphCanvas(joined,'{}',null,null).includes('data-port="pathInputB"'));
 assert.throws(()=>m.applyGraphEdit(joined,'connect',{source:'source',target:'mergePath'}),/ambiguous/i);
 assert.throws(()=>m.applyGraphEdit(joined,'connect',{source:'source',target:'mergePath',port:'pathInputB'}),/distinct/i);
 assert.throws(()=>m.applyGraphEdit(joined,'connect',{source:'mergePath',target:'mergePath',port:'pathInputB'}),/itself/i);
 joined=m.applyGraphEdit(joined,'param',{id:'mergePath',key:'mergeDirection',value:2});
 assert(m.renderNodeParameters(joined,'mergePath').includes('Nearest endpoint'));
 joined=m.applyGraphEdit(joined,'remove',{id:'mergePath'});
 assert.equal(m.parseGraph(joined).ordered.length,3);
 let meshJoined=m.applyGraphEdit(source,'add-merge-mesh',{before:'output'});
 let meshView=m.parseGraph(meshJoined);
 assert.equal(meshView.map.get('mergeMesh').input,'ribbon');
 assert.equal(meshView.map.get('mergeMesh').meshInputB,'tube');
 assert.equal(meshView.map.get('output').input,'mergeMesh');
 assert.deepEqual(core.parseGeometryGraph(meshJoined).nodes.map(n=>n.id),meshView.ordered.map(n=>n.id));
 assert(m.renderGraphCanvas(meshJoined,'{}',null,null).includes('data-port="meshInputB"'));
 assert.throws(()=>m.applyGraphEdit(meshJoined,'connect',{source:'ribbon',target:'mergeMesh'}),/ambiguous/i);
 assert.throws(()=>m.applyGraphEdit(meshJoined,'connect',{source:'ribbon',target:'mergeMesh',port:'meshInputB'}),/distinct/i);
 assert.throws(()=>m.applyGraphEdit(meshJoined,'connect',{source:'source',target:'mergeMesh',port:'meshInputB'}),/socket/i);
 assert(m.renderNodeParameters(meshJoined,'mergeMesh').includes('No vertex welding'));
 meshJoined=m.applyGraphEdit(meshJoined,'remove',{id:'mergeMesh'});
 assert.equal(m.parseGraph(meshJoined).ordered.length,3);
 let json=m.applyGraphEdit(source,'insert',{type:'offset',before:'ribbon'});
 assert.deepEqual(m.parseGraph(json).ordered.map(n=>n.type),
  ['spline','offset','ribbon','output']);
 assert.deepEqual(core.parseGeometryGraph(json).nodes.map(n=>n.id),
   m.parseGraph(json).ordered.map(n=>n.id));
 json=m.applyGraphEdit(json,'param',{id:'offset1',key:'right',value:5});
 assert.equal(m.parseGraph(json).map.get('offset1').right,5);
 assert.equal(m.parseGraph(json).map.get('ribbon').input,'offset1');
 json=m.applyGraphEdit(json,'insert',{type:'width',before:'ribbon'});
 assert.deepEqual(m.parseGraph(json).ordered.map(n=>n.type),
  ['spline','offset','width','ribbon','output']);
 json=m.applyGraphEdit(json,'param',{id:'width1',key:'multiplier',value:2});
 json=m.applyGraphEdit(json,'param',{id:'ribbon',key:'capEnds',value:true});
 json=m.applyGraphEdit(json,'param',{id:'ribbon',key:'cornerMode',value:1});
 assert.equal(m.parseGraph(json).map.get('ribbon').capEnds,true);
 assert.equal(m.parseGraph(json).map.get('ribbon').cornerMode,1);
 const before=json;
 const reordered=m.applyGraphEdit(json,'connect',{source:'width1',target:'offset1'});
 assert.deepEqual(m.parseGraph(reordered).ordered.map(n=>n.type),
   ['spline','width','offset','ribbon','output'],
   'Typed socket relink should reorder nodes without orphaning them');
 assert.equal(core.parseGeometryGraph(reordered).nodes.length,5);
 assert.equal(m.parseGraph(reordered).map.get('ribbon').input,'offset1');
 assert.equal(m.parseGraph(reordered).map.get('width1').input,'source');
 const restored=m.applyGraphEdit(reordered,'connect',{source:'offset1',target:'width1'});
 assert.deepEqual(m.parseGraph(restored).ordered.map(n=>n.type),
   ['spline','offset','width','ribbon','output']);
 assert.throws(()=>m.applyGraphEdit(json,'connect',{
   source:'ribbon',target:'offset1'
 }),/type|socket/i);
 assert.throws(()=>m.applyGraphEdit(json,'connect',{
   source:'offset1',target:'offset1'
 }),/itself/i);
 assert.throws(()=>m.applyGraphEdit(json,'connect',{
   source:'source',target:'width1'
 }),/disconnected/i);
 assert.throws(()=>m.applyGraphEdit(json,'param',{
   id:'width1',key:'multiplier',value:100
 }),/range/i);
 assert.throws(()=>m.applyGraphEdit(json,'param',{
   id:'ribbon',key:'width',value:NaN
 }),/Non-finite/);
 assert.throws(()=>m.applyGraphEdit(json,'param',{
   id:'output',key:'width',value:4
 }),/does not support/);
 assert.throws(()=>m.applyGraphEdit(json,'param',{
   id:'ribbon',key:'cornerMode',value:.5
 }),/range/i);
 assert.throws(()=>m.applyGraphEdit(json,'remove',{id:'source'}),/Cannot delete/);
 assert.throws(()=>m.applyGraphEdit(json,'remove',{id:'ribbon'}),/Cannot delete/);
 assert.throws(()=>m.applyGraphEdit(json,'insert',{type:'ribbon',before:'ribbon'}));
 assert.equal(json,before,'Rejected edits must not change source JSON');
 const positions=m.parseLayout('{}',json);
 assert.equal(Object.keys(positions).length,5);
 const originalGraph=JSON.stringify(m.parseGraph(json).graph);
 const moved=m.moveGraphNode('{}',json,'width1',100,240);
 assert.equal(m.parseLayout(moved,json).width1.x,100);
 assert.equal(m.parseLayout(moved,json).width1.y,240);
 assert.equal(JSON.stringify(m.parseGraph(json).graph),originalGraph,
  'Moving node positions cannot alter graph geometry JSON');
 const clamped=m.moveGraphNode(moved,json,'width1',99999,99999);
 assert.equal(m.parseLayout(clamped,json).width1.x,
   m.STAGE.width-m.STAGE.cardWidth);
 assert.equal(m.parseLayout(clamped,json).width1.y,
   m.STAGE.height-m.STAGE.cardHeight);
 assert.throws(()=>m.moveGraphNode('{}',json,'missing',10,10));
 assert.throws(()=>m.moveGraphNode('{}',json,'width1',Infinity,10));
 assert.throws(()=>m.parseLayout('{"width1":{"x":-1,"y":1}}',json));
 assert.throws(()=>m.parseLayout('{"width1":{"x":1,"y":"nan"}}',json));
 assert.throws(()=>m.parseLayout('{bad',json));
 assert.deepEqual(m.parseLayout('{"obsolete":{"x":1,"y":1}}',json),positions,
  'Removed node layout is ignored on read');
 const cleaned=JSON.parse(m.cleanGraphLayout('{"obsolete":{"x":1,"y":1}}',json));
 assert.equal(cleaned.obsolete,undefined);
 const canvas=m.renderGraphCanvas(json,moved,'width1','offset1');
 assert(canvas.includes('<svg'));
 assert(canvas.includes('spl-vg-wire-path'));
 assert(canvas.includes('spl-vg-wire-mesh'));
 assert(canvas.includes('class="spl-vg-card selected"'));
 assert(canvas.includes('class="spl-vg-card pending"'));
 assert(canvas.includes('data-node="width1"'));
 // Depth-based deterministic layout, fan-out/fan-in and partial saved positions.
 const layoutsGraph=m.applyGraphEdit(source,'add-spline-output',{fromOutputId:'output'});
 const layoutMerged=m.applyGraphEdit(layoutsGraph,'add-merge-mesh',{before:'output',sourceId:'ribbonBranch'});
 function checkAutoLayout(graphJson){
  const view=m.parseGraph(graphJson),pos=m.parseLayout('{}',graphJson);
  for(const n of view.ordered)for(const link of m.inputLinks(n))
   assert(pos[n.id].x>=pos[link.sourceId].x+m.STAGE.cardWidth,'Dependencies run left to right');
  const nodes=Object.values(pos);
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)
   assert(Math.abs(nodes[i].x-nodes[j].x)>=m.STAGE.cardWidth||Math.abs(nodes[i].y-nodes[j].y)>=m.STAGE.cardHeight,'Auto cards cannot overlap');
  const size=m.graphCanvasSize(pos);
  assert(size.width<=m.STAGE.width&&size.height<=m.STAGE.height);
  for(const p of nodes)assert(p.x>=0&&p.y>=0&&p.x+m.STAGE.cardWidth<=size.width&&p.y+m.STAGE.cardHeight<=size.height);
  const reversed={...view.graph,nodes:view.graph.nodes.slice().reverse()};
  assert.deepEqual(m.parseLayout('{}',JSON.stringify(reversed)),pos);
  return pos;
 }
 // Socket-aware crossing reduction: primary port is below secondary.
 const crossingGraph=JSON.stringify({version:1,output:'out',nodes:[
  {id:'a',type:'spline',slot:0},{id:'b',type:'spline',slot:1},
  {id:'merge',type:'mergePath',input:'a',pathInputB:'b'},
  {id:'r',type:'ribbon',input:'merge'},{id:'out',type:'output',input:'r'}]});
 const crossingView=m.parseGraph(crossingGraph);
 const baselineLayout=m.autoGraphLayout(crossingView,{optimize:false});
 const optimizedLayout=m.autoGraphLayout(crossingView);
 assert.equal(m.graphLayoutCrossings(crossingView,baselineLayout),1);
 assert.equal(m.graphLayoutCrossings(crossingView,optimizedLayout),0);
 assert(optimizedLayout.a.y>optimizedLayout.b.y,'Primary input should align below secondary');
 checkAutoLayout(crossingGraph);
 assert.deepEqual(m.parseLayout('{}',crossingGraph),optimizedLayout);
 const fixed=m.parseLayout(JSON.stringify({a:baselineLayout.a}),crossingGraph);
 assert.deepEqual(fixed.a,baselineLayout.a,'Manual placement is never optimized away');
 for(const g of [source,layoutsGraph,layoutMerged,crossingGraph]){
  const view=m.parseGraph(g),before=m.autoGraphLayout(view,{optimize:false}),after=m.autoGraphLayout(view);
  assert(m.graphLayoutCrossings(view,after)<=m.graphLayoutCrossings(view,before));
  for(const n of view.ordered)assert.equal(after[n.id].x,before[n.id].x);
 }
 const clean=m.diagnoseGraphLayout(crossingView,optimizedLayout);
 assert.equal(clean.straightWireCrossings,0);assert.equal(clean.overlapPairs,0);
 assert.equal(clean.backwardWires,0);assert.equal(clean.fanInNodes,1);
 assert.equal(clean.nodeCount,5);assert.equal(clean.wireCount,4);
 const dirty=JSON.parse(JSON.stringify(optimizedLayout));dirty.a={...dirty.b};
 dirty.r={...dirty.merge};
 const diag=m.diagnoseGraphLayout(crossingView,dirty);
 assert.equal(diag.overlapPairs,2);assert.equal(diag.backwardWires,1);
 assert.deepEqual(diag.overlapExamples,[['a','b'],['merge','r']]);
 assert.deepEqual(diag.backwardExamples,[{source:'merge',target:'r',port:'input'}]);
 assert.match(m.formatGraphLayoutDiagnostics(diag),/Overlapping card pairs: 2/);
 assert.deepEqual(m.diagnoseGraphLayout(m.parseGraph(JSON.stringify({...crossingView.graph,nodes:crossingView.graph.nodes.slice().reverse()})),dirty),diag);
 const touching={...optimizedLayout,a:{x:optimizedLayout.b.x,y:optimizedLayout.b.y+m.STAGE.cardHeight}};
 assert.equal(m.diagnoseGraphLayout(crossingView,touching).overlapPairs,0);
 const miniSize={width:6600,height:410},miniView={x:600,y:0,width:300,height:220};
 const mt=m.graphMinimapTransform(miniSize);
 assert(mt.y>m.MINIMAP.padding,'Wide graph is letterboxed vertically');
 const nav=m.graphMinimapNavigate(miniSize,miniView,mt.x+1200*mt.scale,mt.y+100*mt.scale);
 assert(Math.abs(nav.x-1050)<1e-8);assert.equal(nav.y,0);
 assert.deepEqual(m.graphMinimapNavigate(miniSize,miniView,-100,-100),{x:0,y:0});
 assert.deepEqual(m.graphMinimapNavigate(miniSize,miniView,9999,9999),{x:6300,y:190});
 assert.deepEqual(m.graphMinimapNavigate({width:860,height:410},{width:1200,height:600},140,56),{x:0,y:0});
 assert.throws(()=>m.graphMinimapNavigate(miniSize,miniView,NaN,0),/pointer/);
 const mini=m.renderGraphMinimap(crossingView,optimizedLayout,'merge',{x:0,y:0,width:300,height:220});
 assert(mini.includes('spl-vg-mini-node selected'));assert(mini.includes('spl-vg-mini-viewport'));
 assert.equal((mini.match(/class="spl-vg-mini-wire"/g)||[]).length,4);
 assert.equal((mini.match(/<title>/g)||[]).length,5);
 const focusGraph=JSON.stringify({version:2,output:'outA',nodes:[
  {id:'s',type:'spline'},{id:'other',type:'spline',slot:1},
  {id:'a',type:'ribbon',input:'s'},{id:'b',type:'tube',input:'s'},
  {id:'c',type:'ribbon',input:'other'},
  {id:'merge',type:'mergeMesh',input:'a',meshInputB:'c'},
  {id:'outA',type:'output',input:'merge'},{id:'outB',type:'output',input:'b'}]});
 const fv=m.parseGraph(focusGraph),ids=f=>[...f.nodes].sort();
 assert.deepEqual(ids(m.graphFocus(fv,'a','upstream')),['a','s']);
 assert.deepEqual(ids(m.graphFocus(fv,'a','downstream')),['a','merge','outA']);
 assert.deepEqual(ids(m.graphFocus(fv,'a','dependencies')),['a','merge','outA','s']);
 const branch=m.graphFocus(fv,'s','output');
 assert.equal(branch.outputId,'outA');
 assert.deepEqual(ids(branch),['a','c','merge','other','outA','s']);
 assert(branch.edgeKeys.has('merge|meshInputB'));assert(!branch.edgeKeys.has('b|input'));
 assert.equal(m.graphFocus(fv,'outB','output').outputId,'outB');
 assert.equal(m.graphFocus(fv,'missing','output'),null);
 assert.equal(m.graphFocus(fv,'a','all'),null);
 assert.throws(()=>m.graphFocus(fv,'a','invalid'),/focus mode/);
 const focused=m.renderGraphCanvas(focusGraph,'{}','a',null,'dependencies');
 assert(focused.includes('spl-vg-card focus-muted" data-node="other"'));
 assert(focused.includes('spl-vg-card selected focus-active" data-node="a"'));
 const fpos=m.parseLayout('{}',focusGraph),bounds=m.graphFocusBounds(fpos,branch);
 assert(bounds.width>=m.STAGE.cardWidth);assert(bounds.height>=m.STAGE.cardHeight);
 assert(m.renderGraphMinimap(fv,fpos,'a',{width:300,height:220},'dependencies').includes('focus-muted'));
 const duplicated=m.planDuplicateOutputBranch(fv,'outA');
 assert.equal(duplicated.copiedCount,4);assert.equal(duplicated.sharedCount,2);
 assert.equal(duplicated.outputId,'outACopy');
 const dv=m.parseGraph(duplicated.json);
 assert.equal(dv.graph.output,'outA');assert.equal(dv.graph.version,2);
 assert.equal(dv.map.get('mergeCopy').input,'aCopy');
 assert.equal(dv.map.get('mergeCopy').meshInputB,'cCopy');
 assert.equal(dv.map.get('aCopy').input,'s');
 assert.equal(dv.map.get('cCopy').input,'other');
 assert.equal(dv.map.get('outACopy').input,'mergeCopy');
 assert.deepEqual(core.parseGeometryGraph(duplicated.json).nodes.map(n=>n.id),dv.ordered.map(n=>n.id));
 assert.deepEqual(m.parseGraph(m.applyGraphEdit(duplicated.json,'remove-output',{id:duplicated.outputId})).graph,fv.graph);
 const second=m.planDuplicateOutputBranch(dv,'outA');
 assert.equal(second.outputId,'outACopy1');
 assert.throws(()=>m.planDuplicateOutputBranch(m.parseGraph(second.json),'outA'),/four Outputs/);
 const nested=JSON.stringify({version:1,output:'out',nodes:[
   {id:'s',type:'spline'},{id:'asset',type:'meshAsset'},
   {id:'w',type:'width',input:'s',widthKeys:[{progress:0,multiplier:1},{progress:1,multiplier:2}]},
   {id:'d',type:'meshDeform',input:'w',meshInput:'asset'},
   {id:'out',type:'output',input:'d'}]});
 const nestedCopy=m.applyGraphEdit(nested,'duplicate-output-branch',{fromOutputId:'out'});
 const nv=m.parseGraph(nestedCopy);
 assert.equal(nv.map.get('dCopy').meshInput,'asset');
 assert.equal(nv.map.get('dCopy').input,'wCopy');
 assert.deepEqual(nv.map.get('wCopy').widthKeys,nv.map.get('w').widthKeys);
 nv.map.get('wCopy').widthKeys[0].multiplier=9;
 assert.equal(nv.map.get('w').widthKeys[0].multiplier,1);
 assert.equal(nv.ordered.filter(n=>n.type==='meshAsset').length,1);
 const longId='a'.repeat(40);
 const longGraph=JSON.stringify({version:1,output:'out',nodes:[{id:'s',type:'spline'},{id:longId,type:'ribbon',input:'s'},{id:'out',type:'output',input:longId}]});
 assert(m.parseGraph(m.applyGraphEdit(longGraph,'duplicate-output-branch')).ordered.every(n=>n.id.length<=40));
 const fullBranch={version:1,output:'out',nodes:[{id:'s',type:'spline'}]};
 for(let i=0;i<15;i++)fullBranch.nodes.push({id:'p'+i,type:'offset',input:i?'p'+(i-1):'s'});
 fullBranch.nodes.push({id:'r',type:'ribbon',input:'p14'},{id:'out',type:'output',input:'r'});
 assert.throws(()=>m.planDuplicateOutputBranch(m.validateGraph(fullBranch),'out'),/32 node/);
 const clipText=m.exportGraphBranch(fv,'outA');
 const imported=m.parseGraphBranch(clipText);
 assert.equal(imported.graph.version,1);assert.equal(imported.ordered.length,6);
 assert(!imported.map.has('b'));assert(!imported.map.has('outB'));
 const slotMap=JSON.stringify({spline:[1,0,2],meshAsset:[0,1,2]});
 const pasted=m.planPasteGraphBranch(m.parseGraph(source),clipText,slotMap);
 const pv=m.parseGraph(pasted.json);
 assert.equal(pv.graph.output,'output');assert.equal(pv.outputs.length,2);
 assert.equal(pv.map.get('cPaste').input,'source');
 assert.equal(pv.map.get('sPaste').slot,1);
 assert.equal(pv.map.get('mergePaste').meshInputB,'cPaste');
 assert.equal(pasted.bindings.filter(b=>b.reused).length,1);
 assert.deepEqual(core.parseGeometryGraph(pasted.json).nodes.map(n=>n.id),pv.ordered.map(n=>n.id));
 const nestedText=m.exportGraphBranch(m.parseGraph(nested),'out');
 const meshPaste=m.planPasteGraphBranch(m.parseGraph(source),nestedText,JSON.stringify({spline:[0,1,2],meshAsset:[2,1,0]}));
 assert.equal(m.parseGraph(meshPaste.json).map.get('assetPaste').slot,2);
 assert.equal(m.parseGraph(meshPaste.json).map.get('dPaste').meshInput,'assetPaste');
 assert.throws(()=>m.parseBranchSlotMapping('{"spline":[0,0,2],"meshAsset":[0,1,2]}'),/permutations/);
 assert.throws(()=>m.parseGraphBranch('{"schema":"other"}'),/schema/);
 assert.throws(()=>m.parseGraphBranch(' '.repeat(20001)),/20000/);
 assert.throws(()=>m.planPasteGraphBranch(m.parseGraph(second.json),clipText,slotMap),/four Outputs/);
 const groupLayout=JSON.stringify({source:{x:10,y:20},ribbon:{x:200,y:120},output:{x:500,y:100}});
 const groupBefore=m.parseLayout(groupLayout,source);
 const movedGroup=m.parseLayout(m.moveGraphNodes(groupLayout,source,['source','ribbon'],-100,-200),source);
 assert.deepEqual(movedGroup.source,{x:0,y:0});assert.deepEqual(movedGroup.ribbon,{x:190,y:100});
 assert.deepEqual(movedGroup.output,groupBefore.output);
 const bounded=m.parseLayout(m.moveGraphNodes(groupLayout,source,['source','ribbon'],99999,99999),source);
 assert.equal(bounded.ribbon.x,m.STAGE.width-m.STAGE.cardWidth);
 assert.equal(bounded.ribbon.y,m.STAGE.height-m.STAGE.cardHeight);
 assert.equal(bounded.ribbon.x-bounded.source.x,190);
 assert.equal(bounded.ribbon.y-bounded.source.y,100);
 assert.equal(m.moveGraphNodes(groupLayout,source,['source','ribbon'],0,0),groupLayout);
 assert.throws(()=>m.moveGraphNodes(groupLayout,source,['source','source'],1,1),/group move/);
 assert.throws(()=>m.moveGraphNodes(groupLayout,source,['missing'],1,1),/group node/);
 assert(m.renderGraphCanvas(source,groupLayout,'source',null,'all',['source','ribbon']).includes('spl-vg-card group-selected" data-node="ribbon"'));
 assert(m.renderGraphMinimap(m.parseGraph(source),groupBefore,'source',{width:300,height:220},'all',['source','ribbon']).includes('spl-vg-mini-node group-selected'));
 const arranged=m.parseLayout(m.arrangeGraphNodes(groupLayout,source,['source','ribbon'],'center-x'),source);
 assert.deepEqual(arranged.source,{x:105,y:20});assert.deepEqual(arranged.ribbon,{x:105,y:120});
 assert.deepEqual(arranged.output,groupBefore.output);
 for(const [mode,axis,value] of [['left','x',10],['right','x',200],['top','y',20],['bottom','y',120],['center-y','y',70]]){
  const p=m.parseLayout(m.arrangeGraphNodes(groupLayout,source,['ribbon','source'],mode),source);
  assert.equal(p.source[axis],value);assert.equal(p.ribbon[axis],value);
  assert.deepEqual(p.output,groupBefore.output);
 }
 const dist=m.parseLayout(m.arrangeGraphNodes(groupLayout,source,['output','source','ribbon'],'distribute-x'),source);
 assert.equal(dist.source.x,10);assert.equal(dist.ribbon.x,255);assert.equal(dist.output.x,500);
 assert.equal(dist.ribbon.y,120);
 assert.equal(m.arrangeGraphNodes(JSON.stringify(dist),source,['source','ribbon','output'],'distribute-x'),JSON.stringify(dist));
 const vertical=JSON.stringify({source:{x:10,y:10},ribbon:{x:200,y:120},output:{x:500,y:410}});
 const vp=m.parseLayout(m.arrangeGraphNodes(vertical,source,['output','source','ribbon'],'distribute-y'),source);
 assert.equal(vp.ribbon.y,210);assert.equal(vp.source.y,10);assert.equal(vp.output.y,410);
 assert.throws(()=>m.arrangeGraphNodes(groupLayout,source,['source','ribbon','output'],'distribute-y'),/Not enough span/);
 assert.throws(()=>m.arrangeGraphNodes(groupLayout,source,['source','ribbon'],'distribute-x'),/three distinct/);
 assert.throws(()=>m.arrangeGraphNodes(groupLayout,source,['source','missing'],'left'),/Unknown/);
 assert.throws(()=>m.arrangeGraphNodes(groupLayout,source,['source','source'],'left'),/two distinct/);
 assert.throws(()=>m.arrangeGraphNodes(groupLayout,source,['source','ribbon'],'bad'),/arrangement/);
 const batchFixture=JSON.stringify({version:2,output:'outA',nodes:[
  {id:'s',type:'spline'},{id:'a',type:'ribbon',input:'s',width:2,uvMetersPerRepeat:3},
  {id:'b',type:'tube',input:'s',radius:2,uvMetersPerRepeat:4},
  {id:'outA',type:'output',input:'a'},{id:'outB',type:'output',input:'b'}]});
 const bv=m.parseGraph(batchFixture);
 assert.deepEqual(m.batchGraphParameterKeys(bv,['a','b']),['capEnds','uvMetersPerRepeat']);
 assert.deepEqual(m.batchGraphParameterKeys(bv,['s','a']),[]);
 const batch=m.planBatchGraphParameter(batchFixture,['b','a'],'uvMetersPerRepeat',8);
 assert.deepEqual(batch.changes,[{id:'a',before:3,after:8},{id:'b',before:4,after:8}]);
 assert.equal(m.parseGraph(batch.json).map.get('a').width,2);
 assert.equal(m.parseGraph(batch.json).map.get('b').radius,2);
 assert.deepEqual(core.parseGeometryGraph(batch.json).nodes.map(n=>n.id),m.parseGraph(batch.json).ordered.map(n=>n.id));
 assert.equal(m.planBatchGraphParameter(batch.json,['a','b'],'uvMetersPerRepeat',8).json,batch.json);
 assert.equal(m.planBatchGraphParameter(batchFixture,['a','b'],'capEnds',true).changes.length,2);
 assert.throws(()=>m.planBatchGraphParameter(batchFixture,['a','b'],'width',5),/same batch parameter/);
 assert.throws(()=>m.planBatchGraphParameter(batchFixture,['a','b'],'uvMetersPerRepeat',0),/out of range/);
 const clips=JSON.stringify({version:2,output:'o1',nodes:[{id:'s',type:'spline'},
  {id:'c1',type:'clip',input:'s',clipEnd:.9},{id:'c2',type:'clip',input:'s',clipEnd:.4},
  {id:'r1',type:'ribbon',input:'c1'},{id:'r2',type:'ribbon',input:'c2'},
  {id:'o1',type:'output',input:'r1'},{id:'o2',type:'output',input:'r2'}]});
 assert.throws(()=>m.planBatchGraphParameter(clips,['c1','c2'],'clipStart',.5),/c2:/);
 assert.equal(m.parseGraph(clips).map.get('c1').clipStart,undefined);
 const taperGraph=JSON.stringify({version:2,output:'o1',nodes:[{id:'s',type:'spline'},
  {id:'w1',type:'width',input:'s',midMultiplier:2},{id:'w2',type:'width',input:'s',midMultiplier:3},
  {id:'r1',type:'ribbon',input:'w1'},{id:'r2',type:'ribbon',input:'w2'},
  {id:'o1',type:'output',input:'r1'},{id:'o2',type:'output',input:'r2'}]});
 const taperBatch=m.planBatchGraphParameter(taperGraph,['w1','w2'],'midMultiplier',null);
 assert.equal(taperBatch.changes.length,2);
 assert.equal(m.parseGraph(taperBatch.json).map.get('w1').midMultiplier,undefined);
 const removalFixture=JSON.stringify({version:2,output:'outA',nodes:[
  {id:'s',type:'spline'},{id:'other',type:'spline',slot:1},
  {id:'off',type:'offset',input:'s'},{id:'w',type:'width',input:'off'},
  {id:'a',type:'ribbon',input:'w'},{id:'b',type:'tube',input:'w'},
  {id:'c',type:'ribbon',input:'other'},{id:'merge',type:'mergeMesh',input:'a',meshInputB:'c'},
  {id:'outA',type:'output',input:'merge'},{id:'outB',type:'output',input:'b'}]});
 const rp=m.planBatchGraphRemoval(removalFixture,['w','off','merge']);
 assert.deepEqual(rp.removed,['merge','off','w']);
 assert.deepEqual(rp.pruned,['c','other']);
 assert.deepEqual(rp.rewired,[{target:'a',port:'input',from:'w',to:'s'},
  {target:'b',port:'input',from:'w',to:'s'},{target:'outA',port:'input',from:'merge',to:'a'}]);
 const rv=m.parseGraph(rp.json);
 assert.deepEqual(rv.outputs,['outA','outB']);assert.equal(rv.graph.output,'outA');
 assert.deepEqual(core.parseGeometryGraph(rp.json).nodes.map(n=>n.id),rv.ordered.map(n=>n.id));
 assert.equal(m.planBatchGraphRemoval(removalFixture,['merge','off','w']).json,rp.json);
 assert.throws(()=>m.planBatchGraphRemoval(removalFixture,['w','a']),/Protected node/);
 assert.throws(()=>m.planBatchGraphRemoval(removalFixture,['w','w']),/distinct/);
 assert.throws(()=>m.planBatchGraphRemoval(removalFixture,['w','missing']),/existing/);
 const retained=JSON.parse(removalFixture);retained.nodes.find(n=>n.id==='outB').input='c';
 retained.nodes=retained.nodes.filter(n=>n.id!=='b');
 const keep=m.planBatchGraphRemoval(JSON.stringify(retained),['merge','off']);
 assert.deepEqual(keep.pruned,[]);assert(m.parseGraph(keep.json).map.has('c'));
 const collapse=JSON.stringify({version:1,output:'out',nodes:[
  {id:'s',type:'spline'},{id:'a',type:'offset',input:'s'},{id:'b',type:'width',input:'s'},
  {id:'merge',type:'mergePath',input:'a',pathInputB:'b'},{id:'r',type:'ribbon',input:'merge'},
  {id:'out',type:'output',input:'r'}]});
 assert.throws(()=>m.planBatchGraphRemoval(collapse,['a','b']),/distinct input/);
 const sizeCam={width:6600,height:410},screenCam={x:400,y:20,width:300,height:220};
 assert.deepEqual(m.graphCameraViewport(screenCam,.5),{x:800,y:40,width:600,height:440});
 assert.deepEqual(m.graphCameraScroll(sizeCam,screenCam,.5,{x:1100,y:260}),{x:400,y:0});
 assert.deepEqual(m.graphCameraScroll(sizeCam,screenCam,.5,{x:99999,y:99999}),{x:3000,y:0});
 assert.equal(m.graphDragDelta(40,20,2),30);
 assert.equal(m.graphDragDelta(40,20,.5),120);
 assert.equal(m.clampGraphZoom(100),2);assert.equal(m.clampGraphZoom(.001),.025);
 assert.throws(()=>m.clampGraphZoom(NaN),/zoom/);
 const fit=m.fitGraphCamera({x:100,y:20,width:6600,height:410},screenCam);
 assert(Math.abs(fit.zoom-268/6600)<1e-10);assert.equal(fit.limited,false);
 assert.deepEqual(fit.center,{x:3400,y:225});
 assert.equal(m.fitGraphCamera({x:0,y:0,width:6600,height:410},{width:50,height:50}).limited,true);
 assert.equal(m.fitGraphCamera({x:0,y:0,width:144,height:90},{width:600,height:600}).zoom,1);
 assert.equal(m.fitGraphCamera({x:0,y:0,width:144,height:90},{width:0,height:0}),null);
 const layoutPositions=checkAutoLayout(layoutMerged);
 assert.notEqual(layoutPositions.ribbon.y,layoutPositions.ribbonBranch.y);
 const partial=m.parseLayout(JSON.stringify({source:layoutPositions.ribbon}),layoutMerged);
 assert.deepEqual(partial.source,layoutPositions.ribbon,'Existing manual position remains fixed');
 assert(Math.abs(partial.ribbon.y-partial.source.y)>=m.STAGE.cardHeight||Math.abs(partial.ribbon.x-partial.source.x)>=m.STAGE.cardWidth);
 const chain={version:1,output:'out',nodes:[{id:'s',type:'spline'}]};
 for(let i=0;i<29;i++)chain.nodes.push({id:'p'+i,type:'offset',input:i?'p'+(i-1):'s'});
 chain.nodes.push({id:'r',type:'ribbon',input:'p28'},{id:'out',type:'output',input:'r'});
 const chainJson=JSON.stringify(chain),chainPos=checkAutoLayout(chainJson);
 assert(m.graphCanvasSize(chainPos).width>m.STAGE.minWidth);
 assert(chainPos.out.x>chainPos.s.x+5000);
 assert(m.renderGraphCanvas(chainJson,'{}',null,null).includes('data-target-node="out"'));
 const panel=m.renderNodeParameters(json,'ribbon');
 for(const name of ['width','endWidth','uvMetersPerRepeat','thickness',
   'cornerMode','capEnds'])assert(panel.includes('data-graph-param="'+name+'"'));
 assert(!m.renderNodeParameters(json,'unknown').includes('data-graph-param'));
 assert.throws(()=>m.parseGraph('{"version":1,"nodes":[],"output":"o"}'));
 assert.throws(()=>m.parseGraph('{'));
 assert.throws(()=>m.parseGraph(' '.repeat(16385)));
 // The model and runtime compiler must reject the same invalid DAG categories.
 const g=JSON.parse(json);
 const invalid=[
  {...g,version:2},
  {...g,output:'missing'},
  {...g,nodes:g.nodes.map(n=>n.id==='offset1'?{...n,input:'width1'}:n)},
  {...g,nodes:g.nodes.map(n=>n.id==='ribbon'?{...n,input:'output'}:n)},
  {...g,nodes:g.nodes.map(n=>n.id==='ribbon'?{...n,width:-2}:n)},
  {...g,nodes:g.nodes.map(n=>n.id==='ribbon'?{...n,width:2,unsafeJS:'alert(1)'}:n)},
  {...g,nodes:[...g.nodes,{id:'missingNode',type:'width',input:'source'}]},
  {...g,nodes:[...g.nodes,g.nodes[0]]},
 ];
 for(const item of invalid){
   assert.throws(()=>m.validateGraph(item));
   assert.throws(()=>core.compileGeometryGraph(item));
 }
 // Editor must not accept untrusted properties or code in canvas labels.
 assert.throws(()=>m.validateGraph({...g,nodes:g.nodes.map(n=>
  n.id==='offset1'?{...n,id:'<img onerror=alert(1)>'}:n)}));
 const many={version:1,nodes:[{id:'source',type:'spline'}],
  output:'output'};
 let previous='source';
 for(let i=0;i<29;i++){
   const id='w'+i;many.nodes.push({id,type:'width',input:previous});
   previous=id;
 }
 many.nodes.push({id:'ribbon',type:'ribbon',input:previous},
  {id:'output',type:'output',input:'ribbon'});
 assert.equal(m.validateGraph(many).ordered.length,32);
 assert.throws(()=>m.applyGraphEdit(JSON.stringify(many),'insert',
   {type:'width',before:'ribbon'}),/limit/i);
 assert(m.renderGraphCanvas(JSON.stringify(many),'{}','w3',null).length<30000);
 const pkg=require(root+'/package.json');
 assert(pkg.scripts.test.includes('geometry-graph-visual-model-v2.test.cjs'));
 console.log('GEOMETRY VISUAL MODEL V2 PASS: typed insertion/removal, connections, parameter bounds, layout isolation, safe markup and core parity.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
