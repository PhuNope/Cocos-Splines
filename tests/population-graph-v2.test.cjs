'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'population-graph-'));
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit','false','--outDir',dir],{stdio:'pipe'});
 const {compilePopulationGraph,parsePopulationGraph,PopulationGraphRunner,DEFAULT_POPULATION_GRAPH,populationGraphPorts}=require(dir+'/Core/SplinePopulationGraph.js');
 const {populationGate,planPopulation}=require(dir+'/Core/SplinePopulationMath.js');
 const {selectWeightedPrefab}=require(dir+'/Core/SplinePopulationPlacementMath.js');
 const v=(x=0,y=0,z=0)=>({x,y,z});
 const frame=x=>({position:v(x),forward:v(1),up:v(0,1),distance:x});
 const source={frames:[frame(0),frame(1),frame(10)],revision:'one',closed:false};
 const ctx={sources:[source],prefabSlotCount:2};
 const graph={version:1,output:'out',nodes:[
  {id:'path',type:'spline'},{id:'count',type:'count',input:'path',count:11},
  {id:'filter',type:'density',input:'count',density:.75,seed:19,exclusions:[{startProgress:.2,endProgress:.4}],minWorldSpacing:1.5},
  {id:'variant',type:'prefab',input:'filter',weights:[1,3],seed:55},{id:'out',type:'output',input:'variant'}
 ]};
 const runner=new PopulationGraphRunner(),plan=compilePopulationGraph(graph);
 const first=runner.evaluate(plan,ctx),expected=planPopulation(Array.from({length:11},(_,index)=>({index,progress:index/10,position:v(index)})),{density:.75,seed:19,exclusions:graph.nodes[2].exclusions,minWorldSpacing:1.5,densityKeys:[],closed:false});
 assert.deepEqual(first.instances.map(p=>p.index),expected);
 for(const p of first.instances){assert.equal(p.position.x,p.index);assert.equal(p.distance,p.index);assert.equal(p.prefabSlot,selectWeightedPrefab([1,3],populationGate(55,p.index)));}
 assert.deepEqual(first.metrics,{computed:5,reused:0,nodes:5});
 assert.deepEqual(runner.evaluate(plan,ctx).metrics,{computed:0,reused:5,nodes:5});
 // Shared occupancy consumes a bounded host snapshot, preserving original indexes.
 const occupancyGraph={version:1,output:'out',nodes:[
  {id:'path',type:'spline'},{id:'dist',type:'count',input:'path',count:6},
  {id:'peer',type:'sharedOccupancy',input:'dist',clearance:.5,footprintRadius:.5},
  {id:'variant',type:'prefab',input:'peer',weights:[1,3],seed:55},{id:'out',type:'output',input:'variant'}]};
 const occupancyPlan=compilePopulationGraph(occupancyGraph),occupancyRunner=new PopulationGraphRunner();
 const occupancy={revision:'peer1',occupants:[{position:v(0),radius:1},{position:v(10),radius:1}]};
 const oc={...ctx,occupancy};
 assert.throws(()=>occupancyRunner.evaluate(occupancyPlan,ctx),/shared occupancy snapshot/);
 const occ=occupancyRunner.evaluate(occupancyPlan,oc,true);
 assert.deepEqual(occ.instances.map(p=>p.index),[2,3]);
 assert.deepEqual(occ.diagnostics.filter(d=>d.reason==='peer').map(d=>d.index),[0,1,4,5]);
 assert(occ.diagnostics.filter(d=>d.reason==='peer').every(d=>d.radius===.5));
 assert.deepEqual(occ.stages.find(s=>s.id==='peer'),{id:'peer',type:'sharedOccupancy',input:6,output:2,rejected:4,examples:[0,1,4]});
 assert.deepEqual(occupancyRunner.evaluate(occupancyPlan,oc).metrics,{computed:0,reused:5,nodes:5});
 assert.throws(()=>occupancyRunner.evaluate(occupancyPlan,{...oc,occupancy:{...occupancy,occupants:[{position:v(NaN),radius:1}]}}),/invalid World position/);
 assert.deepEqual(occupancyRunner.metrics,{computed:0,reused:5,nodes:5});
 const moved=occupancyRunner.evaluate(occupancyPlan,{...oc,occupancy:{revision:'peer2',occupants:[{position:v(4),radius:1}]}});
 assert.deepEqual(moved.instances.map(p=>p.index),[0,4,5]);
 assert.deepEqual(moved.metrics,{computed:3,reused:2,nodes:5});
 assert.throws(()=>compilePopulationGraph({...occupancyGraph,nodes:occupancyGraph.nodes.map(n=>n.id==='peer'?{...n,footprintRadius:101}:n)}));
 const occupancyVisual=require(root+'/dist/SplinePopulationGraphVisualModel.js');
 assert(occupancyVisual.FILTERS.includes('sharedOccupancy'));
 assert.deepEqual(occupancyVisual.parse(JSON.stringify(occupancyGraph)).nodes,occupancyPlan.nodes);
 // Automatic occupancy looks ahead to the same deterministic prefab selection.
 const automatic=JSON.parse(JSON.stringify(occupancyGraph));
 automatic.nodes[2].autoFootprint=true;automatic.nodes[2].footprintRadius=.25;
 automatic.nodes.splice(2,0,{id:'scale',type:'scale',input:'dist',minScale:2,maxScale:2});
 automatic.nodes[3].input='scale';
 const autoPlan=compilePopulationGraph(automatic),autoRunner=new PopulationGraphRunner();
 const autoCtx={...oc,prefabFootprints:{radii:[.5,1.5],parentStretch:1}};
 assert.throws(()=>autoRunner.evaluate(autoPlan,oc),/footprint radii/);
 const autoResult=autoRunner.evaluate(autoPlan,autoCtx,true);
 const expectedAuto=Array.from({length:6},(_,i)=>i).filter(i=>{
  const slot=selectWeightedPrefab([1,3],populationGate(55,i)),r=[1,3][slot];
  return Math.min(i*2,10-i*2)>r+1+.5;
 });
 assert.deepEqual(autoResult.instances.map(p=>p.index),expectedAuto);
 for(const d of autoResult.diagnostics)assert.equal(d.radius,[1,3][selectWeightedPrefab([1,3],populationGate(55,d.index))]);
 assert.deepEqual(autoRunner.evaluate(autoPlan,autoCtx).metrics,{computed:0,reused:6,nodes:6});
 const changedSelector=JSON.parse(JSON.stringify(automatic));changedSelector.nodes[4].weights=[1,0];
 const changedAuto=autoRunner.evaluate(compilePopulationGraph(changedSelector),autoCtx);
 assert.deepEqual(changedAuto.instances.map(p=>p.index),[2,3]);
 assert.deepEqual(changedAuto.metrics,{computed:3,reused:3,nodes:6});
 const stretched=autoRunner.evaluate(compilePopulationGraph(changedSelector),{...autoCtx,prefabFootprints:{radii:[.5,1.5],parentStretch:2}});
 assert.deepEqual(stretched.instances.map(p=>p.index),[2,3]);
 assert.equal(stretched.metrics.computed,3);
 assert.throws(()=>autoRunner.evaluate(autoPlan,{...autoCtx,prefabFootprints:{radii:[NaN,1],parentStretch:1}}),/footprint radii/);
 const lateScale=JSON.parse(JSON.stringify(automatic));
 lateScale.nodes[2].input='peer';lateScale.nodes[3].input='dist';lateScale.nodes[4].input='scale';
 assert.throws(()=>compilePopulationGraph(lateScale),/must follow/);
 assert.throws(()=>occupancyVisual.parse(JSON.stringify(lateScale)),/must follow/);
 assert.deepEqual(occupancyVisual.parse(JSON.stringify(automatic)).nodes,autoPlan.nodes);
 // Shipped presets are evaluated as-is, against the documented 10-unit fixture.
 const readPreset=file=>JSON.parse(fs.readFileSync(root+'/examples/installable/Population/'+file+'.json','utf8'));
 const fixedPreset=readPreset('SharedOccupancyPopulationGraph');
 const fixedResult=new PopulationGraphRunner().evaluate(compilePopulationGraph(fixedPreset),{...oc,prefabSlotCount:1},true);
 assert.deepEqual(fixedResult.instances.map(p=>p.index),[2,3]);
 assert.deepEqual(fixedResult.diagnostics.filter(d=>d.reason==='peer').map(d=>d.index),[0,1,4,5]);
 const automaticPreset=readPreset('AutoFootprintPopulationGraph');
 const autoPresetContext={...oc,prefabFootprints:{radii:[.5,1.5],parentStretch:1}};
 const presetResult=new PopulationGraphRunner().evaluate(compilePopulationGraph(automaticPreset),autoPresetContext,true);
 // Independent baseline evaluates the same transforms and weighted selection
 // with the filter removed, then checks the sphere distance directly.
 const baseline=JSON.parse(JSON.stringify(automaticPreset));
 baseline.nodes=baseline.nodes.filter(n=>n.type!=='sharedOccupancy');
 baseline.nodes.find(n=>n.type==='prefab').input='scale';
 const allPreset=new PopulationGraphRunner().evaluate(compilePopulationGraph(baseline),ctx).instances;
 const expectedPreset=allPreset.filter(p=>Math.min(p.position.x,10-p.position.x)>1.5+Math.max(.25,[.5,1.5][p.prefabSlot]*p.scale));
 assert(expectedPreset.length>0&&expectedPreset.length<allPreset.length);
 assert.deepEqual(presetResult.instances,expectedPreset);
 assert.equal(presetResult.diagnostics.length,6);
 for(const d of presetResult.diagnostics){
  const p=allPreset.find(p=>p.index===d.index);
  assert.equal(d.radius,Math.max(.25,[.5,1.5][p.prefabSlot]*p.scale));
 }
 const before=JSON.stringify(first.instances);
 first.instances[0].position.x=999;
 assert.equal(JSON.stringify(runner.evaluate(plan,ctx).instances),before);
 const edited=JSON.parse(JSON.stringify(graph));edited.nodes[3].weights=[0,1];
 const changed=runner.evaluate(compilePopulationGraph(edited),ctx);
 assert.deepEqual(changed.metrics,{computed:2,reused:3,nodes:5});assert(changed.instances.every(x=>x.prefabSlot===1));
 const metrics=runner.metrics;
 assert.throws(()=>runner.evaluate(plan,{...ctx,prefabSlotCount:1}),/weights|weighted/i);
 assert.deepEqual(runner.metrics,metrics);
 assert.deepEqual(runner.evaluate(compilePopulationGraph(edited),ctx).metrics,{computed:0,reused:5,nodes:5});
 const reverse={...graph,nodes:[...graph.nodes].reverse()};assert.deepEqual(compilePopulationGraph(reverse).nodes,plan.nodes);
 assert.equal(Object.isFrozen(plan.nodes[2].exclusions),true);
 assert.deepEqual(populationGraphPorts('prefab'),{input:'candidates',output:'instances'});
 for(const mutate of [
  g=>g.nodes[1].input='variant',g=>g.nodes[2].input='filter',g=>g.nodes[2].input='missing',
  g=>g.nodes.push({id:'dead',type:'spline'}),g=>g.nodes[1].count=2049,g=>g.nodes[3].weights=[0,0],
  g=>g.nodes[0].script='evil',g=>g.nodes[0].type='constructor',g=>g.nodes[1].id='path'
 ]){const bad=JSON.parse(JSON.stringify(graph));mutate(bad);assert.throws(()=>compilePopulationGraph(bad));}
 const closed={closed:true,revision:'loop',frames:[frame(0),frame(5),{...frame(10),position:v(0)}]};
 const defaultPlan=parsePopulationGraph(DEFAULT_POPULATION_GRAPH);
 const loop=runner.evaluate(defaultPlan,{sources:[closed],prefabSlotCount:1}).instances;
 assert.equal(loop.length,10);assert.equal(loop[9].progress,.9);
 assert.throws(()=>runner.evaluate(defaultPlan,{sources:[{...closed,frames:[frame(0),frame(10)]}],prefabSlotCount:1}),/closed path/i);
 const one=JSON.parse(DEFAULT_POPULATION_GRAPH);one.nodes[1].count=1;
 assert.equal(runner.evaluate(compilePopulationGraph(one),{sources:[source],prefabSlotCount:1}).instances[0].progress,0);
 const example=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/BasicPopulationGraph.json','utf8'));
 assert(runner.evaluate(compilePopulationGraph(example),ctx).instances.length>0);
 // Distribution nodes and range masks preserve stable candidate indexes.
 const {distributionDistances,inPopulationProgressRange}=require(dir+'/Core/SplinePopulationDistributionMath.js');
 const distribute=(node,range)=>compilePopulationGraph({version:1,output:'out',nodes:[
  {id:'path',type:'spline'},{id:'dist',input:'path',...node},
  ...(range?[{id:'range',type:'range',input:'dist',...range}]:[]),
  {id:'variant',type:'prefab',input:range?'range':'dist',weights:[1,3],seed:55},
  {id:'out',type:'output',input:'variant'}]});
 const samples=(node,range,context=ctx)=>runner.evaluate(distribute(node,range),context).instances;
 assert.deepEqual(samples({type:'spacing',spacing:3}).map(p=>p.distance),[0,3,6,9]);
 assert.deepEqual(samples({type:'spacing',spacing:3,includeEnd:true}).map(p=>p.distance),[0,3,6,9,10]);
 assert.deepEqual(samples({type:'spacing',spacing:5,includeEnd:true}).map(p=>p.distance),[0,5,10]);
 assert.deepEqual(samples({type:'spacing',spacing:5,includeEnd:true},null,{...ctx,sources:[closed]}).map(p=>p.distance),[0,5]);
 assert.deepEqual(samples({type:'spacing',spacing:20,includeEnd:true}).map(p=>p.distance),[0,10]);
 const random={type:'random',count:32,seed:19};
 const randomAll=samples(random);
 assert.deepEqual(samples(random),randomAll);
 assert(randomAll.some((p,i)=>i>0&&p.progress<randomAll[i-1].progress));
 assert(randomAll.every(p=>p.progress>=0&&p.progress<1&&Math.abs(p.position.x-p.distance)<1e-9));
 assert.notDeepEqual(samples({...random,seed:20}).map(p=>p.progress),randomAll.map(p=>p.progress));
 const ranged=samples(random,{startProgress:.2,endProgress:.7});
 assert.deepEqual(ranged,randomAll.filter(p=>p.progress>=.2&&p.progress<.7));
 const countNode={type:'count',count:11};
 assert.deepEqual(samples(countNode,{startProgress:.7,endProgress:1}).map(p=>p.index),[7,8,9,10]);
 assert.deepEqual(samples(countNode,{startProgress:.4,endProgress:.4}),[]);
 assert.throws(()=>samples(countNode,{startProgress:.8,endProgress:.2}),/closed path/i);
 const closedCtx={...ctx,sources:[closed]};
 assert.deepEqual(samples({type:'count',count:10},{startProgress:.8,endProgress:.2},closedCtx).map(p=>p.index),[0,1,8,9]);
 assert.deepEqual(samples({type:'count',count:10},{startProgress:0,endProgress:1},closedCtx).map(p=>p.index),Array.from({length:10},(_,i)=>i));
 assert.equal(inPopulationProgressRange(0,1,0,true),false);
 const centered=samples({type:'jitter',count:4,jitter:0});
 assert.deepEqual(centered.map(p=>p.distance),[1.25,3.75,6.25,8.75]);
 const jitter={type:'jitter',count:32,jitter:1,seed:7};
 const jittered=samples(jitter);
 assert(jittered.every((p,i)=>p.progress>=i/32&&p.progress<(i+1)/32));
 assert.deepEqual(samples(jitter),jittered);
 assert.notDeepEqual(jittered.map(p=>p.progress),samples({...jitter,seed:8}).map(p=>p.progress));
 assert.equal(distributionDistances(2048,true,{type:'spacing',spacing:1}).length,2048);
 assert.throws(()=>distributionDistances(2048,false,{type:'spacing',spacing:1,includeEnd:true}),/2048/i);
 assert.throws(()=>samples({type:'spacing',spacing:.001}),/2048/i);
 for(const node of [{type:'spacing',spacing:0},{type:'random',count:2049},{type:'jitter',count:4,jitter:1.1},{type:'random',count:4,seed:1.5}])assert.throws(()=>distribute(node));
 assert.throws(()=>distribute(countNode,{startProgress:-1,endProgress:1}));
 const good=distribute(random,{startProgress:.2,endProgress:.7});
 runner.evaluate(good,ctx);
 const changedRange=runner.evaluate(distribute(random,{startProgress:.3,endProgress:.7}),ctx);
 assert.deepEqual(changedRange.metrics,{computed:3,reused:2,nodes:5});
 const lastMetrics=runner.metrics;
 assert.throws(()=>samples(countNode,{startProgress:.8,endProgress:.2}),/closed path/i);
 assert.deepEqual(runner.metrics,lastMetrics);
 assert.deepEqual(runner.evaluate(distribute(random,{startProgress:.3,endProgress:.7}),ctx).metrics,{computed:0,reused:5,nodes:5});
 for(const file of ['SpacingPopulationGraph','RandomPopulationGraph','JitterPopulationGraph']){
  const g=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/'+file+'.json','utf8'));
  assert(runner.evaluate(compilePopulationGraph(g),ctx).instances.length>0);
 }
 // Transform/filter pipeline with host snapshots. Preserve candidate identity,
 // surface miss handling, normal alignment, scale, RNG and atomic cache.
 const chain=(stages)=>compilePopulationGraph({version:1,output:'out',nodes:[
  {id:'path',type:'spline'},{id:'dist',type:'count',input:'path',count:5},
  ...stages.map((s,i)=>({id:'stage'+i,input:i?'stage'+(i-1):'dist',...s})),
  {id:'variant',type:'prefab',input:stages.length?'stage'+(stages.length-1):'dist',weights:[1,3],seed:55},
  {id:'out',type:'output',input:'variant'}]});
 const run=(stages,context=ctx)=>runner.evaluate(chain(stages),context).instances;
 const base=run([]);
 const localOffset=run([{type:'offset',offset:v(2,3,4)}]);
 assert.deepEqual(localOffset[0].position,v(4,3,-2));
 assert.deepEqual(run([{type:'offset',offset:v(2,3,4),space:'world'}])[0].position,v(2,3,4));
 const yaw={type:'rotation',minDegrees:v(0,90,0),maxDegrees:v(0,90,0)};
 const rotated=run([yaw]);assert(Math.abs(rotated[0].forward.z+1)<1e-9);
 assert(Math.abs(rotated[0].forward.x)<1e-9);
 const randomRotation={type:'rotation',minDegrees:v(-20,-180,-15),maxDegrees:v(20,180,15),seed:23};
 const randomScale={type:'scale',minScale:.5,maxScale:1.5,seed:23};
 const transforms=[randomRotation,randomScale];
 const transformed=run(transforms);
 assert.deepEqual(run(transforms),transformed);
 assert.notDeepEqual(run([{...randomRotation,seed:24},randomScale]),transformed);
 assert(transformed.every(p=>p.scale>=.5&&p.scale<=1.5&&Math.abs(Math.hypot(p.forward.x,p.forward.y,p.forward.z)-1)<1e-9&&Math.abs(p.up.x*p.forward.x+p.up.y*p.forward.y+p.up.z*p.forward.z)<1e-9));
 assert.deepEqual(run([{type:'range',startProgress:.25,endProgress:.75},...transforms]),transformed.filter(p=>p.progress>=.25&&p.progress<.75));
 assert.deepEqual(run(transforms).map(p=>p.prefabSlot),base.map(p=>p.prefabSlot));
 assert.equal(run([{type:'scale',minScale:2,maxScale:2},{type:'scale',minScale:3,maxScale:3}])[0].scale,6);
 assert.deepEqual(run([yaw,{type:'align',alignment:'world'}])[0].forward,v(0,0,1));
 let rayCount=0;
 const surface={revision:'surface-a',targetCount:1,raycast:(origin,length)=>{
  rayCount++;assert.equal(length,15);
  if(origin.x===5)return [];
  return [{targetIndex:99,distance:1,point:v(origin.x,4,origin.z),normal:v(0,1)},
   {targetIndex:0,distance:3,point:v(origin.x,2,origin.z),normal:v(0,1,1)}];
 }};
 const ground={type:'surface',surfaceOffset:1,skipMissing:true},align={type:'align',alignment:'surface'};
 const obstacles={revision:'obstacle-a',shapes:[{kind:'aabb',bounds:{center:v(2.5,2+Math.SQRT1_2,Math.SQRT1_2),halfExtents:v(.1,.1,.1)}}]};
 const surfaceCtx={...ctx,surface,obstacles};
 const projected=run([ground,align],surfaceCtx);
 assert.deepEqual(projected.map(p=>p.index),[0,1,3,4]);
 assert(Math.abs(projected[0].up.y-Math.SQRT1_2)<1e-9);
 assert(Math.abs(projected[0].position.y-2-Math.SQRT1_2)<1e-9);
 const keepMiss=run([{...ground,skipMissing:false},align],surfaceCtx);
 assert.equal(keepMiss[2].surfaceNormal,null);assert.deepEqual(keepMiss[2].position,base[2].position);
 const filteredStages=[ground,align,{type:'obstacle',clearance:0,footprintRadius:0},randomScale];
 const filtered=run(filteredStages,surfaceCtx);
 assert.deepEqual(filtered.map(p=>p.index),[0,3,4]);
 assert.deepEqual(filtered.map(p=>p.prefabSlot),base.filter(p=>[0,3,4].includes(p.index)).map(p=>p.prefabSlot));
 const rays=rayCount;assert.deepEqual(run(filteredStages,surfaceCtx),filtered);assert.equal(rayCount,rays);
 const changedObstacle={...surfaceCtx,obstacles:{revision:'obstacle-b',shapes:[]}};
 const changedFilter=runner.evaluate(chain(filteredStages),changedObstacle);
 assert.deepEqual(changedFilter.instances.map(p=>p.index),[0,1,3,4]);
 assert.deepEqual(changedFilter.metrics,{computed:4,reused:4,nodes:8});assert.equal(rayCount,rays);
 const changedSurface={...changedObstacle,surface:{...surface,revision:'surface-b'}};
 runner.evaluate(chain(filteredStages),changedSurface);assert.equal(rayCount,rays+5);
 const last=runner.metrics;
 assert.throws(()=>run(filteredStages,{...changedSurface,surface:{...surface,revision:'fail',raycast:()=>{throw Error('ray failed');}}}),/ray failed/);
 assert.deepEqual(runner.metrics,last);
 assert.throws(()=>run(filteredStages,ctx),/surface snapshot/i);
 assert.throws(()=>run([{type:'obstacle'}],ctx),/obstacle snapshot/i);
 const copy=run(filteredStages,changedSurface);copy[0].surfaceNormal.y=100;
 assert(Math.abs(run(filteredStages,changedSurface)[0].surfaceNormal.y-Math.SQRT1_2)<1e-9);
 for(const bad of [{type:'offset',offset:v(10001)},{type:'rotation',minDegrees:v(1),maxDegrees:v(0)},{type:'scale',minScale:0,maxScale:1},{type:'align',alignment:'bad'},{type:'surface',rayHeight:0,rayDepth:0},{type:'obstacle',footprintRadius:101}])assert.throws(()=>chain([bad]));
 assert(Object.isFrozen(chain([yaw]).nodes[2].minDegrees));
 const transformExample=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/TransformPopulationGraph.json','utf8'));
 assert(runner.evaluate(compilePopulationGraph(transformExample),ctx).instances.length>0);
 const surfaceExample=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/SurfacePopulationGraph.json','utf8'));
 assert(runner.evaluate(compilePopulationGraph(surfaceExample),surfaceCtx).instances.length>0);
 // Surface-region masks use the chosen hit, not ray order or deeper
 // alternatives; rejection stays deterministic by original index.
 {
  const maskSurface={revision:'mask-v1',targetCount:3,raycast:(origin)=>{
   if(origin.x===5)return [];
   const slot=origin.x<5?0:2;
   return [{targetIndex:1,distance:4,point:v(origin.x,1),normal:v(0,1)},
    {targetIndex:slot,distance:2,point:v(origin.x,3),normal:v(0,1)}];
  }};
  const mc={...ctx,surface:maskSurface};
  const mask={type:'surface',targetDensities:[0,1,1],densitySeed:91};
  const p=chain([mask]),masked=runner.evaluate(p,mc,true);
  assert.deepEqual(masked.instances.map(x=>x.index),[3,4]);
  assert.deepEqual(masked.diagnostics.map(x=>x.reason),['density','density','surface','accepted','accepted']);
  assert.equal(masked.instances[0].position.y,3,'Do not fall through to a deeper hit');
  assert(Object.isFrozen(p.nodes[2].targetDensities));
  assert.deepEqual(run([{...mask,skipMissing:false}],mc).map(x=>x.index),[2,3,4]);
  assert.deepEqual(run([{...mask,targetDensities:[]}],mc),run([{type:'surface'}],mc));
  const half={...mask,targetDensities:[.5,1,.5]};
  const expected=[0,1,3,4].filter(i=>populationGate(91,i)<.5);
  assert.deepEqual(run([half],mc).map(x=>x.index),expected);
  assert.deepEqual(run([{type:'range',startProgress:.25,endProgress:1},half],mc).map(x=>x.index),expected.filter(i=>i>=1));
  const warm=runner.evaluate(chain([half]),mc,true);const repeated=runner.evaluate(chain([half]),mc,true);
  assert.deepEqual(repeated.instances,warm.instances);assert.equal(repeated.metrics.computed,0);
  const metricsBefore=runner.metrics;
  assert.throws(()=>run([{...mask,targetDensities:[1]}],mc),/assigned target count/);
  assert.deepEqual(runner.metrics,metricsBefore);
  for(const bad of [null,[-.1],[1.01],[null],Array(65).fill(1)])assert.throws(()=>chain([{...mask,targetDensities:bad}]),/densities/);
  assert.throws(()=>chain([{...mask,densitySeed:1.2}]),/seed/);
  const example=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/SurfaceDensityPopulationGraph.json','utf8'));
  assert(runner.evaluate(compilePopulationGraph(example),mc).instances.every(x=>x.position.y===3));
 }
 // World-space layered density fields: inclusive cores, smooth outside shell,
 // actual post-offset/post-projection position, deterministic identity.
 {
  const {spatialDensityAt,planSpatialDensity}=require(dir+'/Core/SplineSpatialDensityMath.js');
  const sphere={shape:'sphere',center:v(5),radius:2,density:0,falloff:2};
  const box={shape:'box',center:v(5),halfExtents:v(1,1,1),density:1,falloff:2};
  for(const [x,expected] of [[0,1],[1,1],[2,.5],[3,0],[5,0],[7,0],[8,.5],[9,1],[10,1]])
    assert.equal(spatialDensityAt(v(x),[sphere]),expected);
  assert.equal(spatialDensityAt(v(5),[sphere,box]),1);
  assert.equal(spatialDensityAt(v(5),[box,sphere]),0);
  assert.equal(spatialDensityAt(v(7),[sphere,box]),.5);
  assert.equal(spatialDensityAt(v(6,1,1),[box],0),1);
  assert.equal(spatialDensityAt(v(8,1,1),[box],0),0);
  const corner={...box,center:v(),halfExtents:v(1,1,1)};
  assert.equal(spatialDensityAt(v(1,2,1),[corner],0),.5);
  assert(spatialDensityAt(v(2,2,1),[corner],0)<.5);
  assert.equal(spatialDensityAt(v(5),[],.25),.25);
  const hard={...sphere,falloff:0};
  assert.equal(spatialDensityAt(v(7),[hard]),0);
  assert.equal(spatialDensityAt(v(7.00001),[hard]),1);
  const field={type:'spatialDensity',regions:[sphere],baseDensity:1,seed:67};
  const expected=base.filter(p=>populationGate(67,p.index)<spatialDensityAt(p.position,[sphere]));
  const result=runner.evaluate(chain([field]),ctx,true);
  assert.deepEqual(result.instances,expected);
  assert(result.diagnostics.every(d=>d.reason===(expected.some(p=>p.index===d.index)?'accepted':'density')));
  assert.equal(runner.evaluate(chain([field]),ctx,true).metrics.computed,0);
  assert.deepEqual(run([{type:'range',startProgress:.25,endProgress:1},field]),expected.filter(p=>p.progress>=.25));
  assert.deepEqual(run([{type:'spatialDensity'}]),base);
  assert.deepEqual(run([{...field,baseDensity:0,regions:[]}]),[]);
  const offset={type:'offset',space:'world',offset:v(0,20,0)};
  assert.deepEqual(run([offset,field]),run([offset]));
  assert.deepEqual(run([field,offset]).map(p=>p.index),expected.map(p=>p.index));
  const afterSurface={type:'spatialDensity',baseDensity:0,regions:[{shape:'box',center:v(5,3,0),halfExtents:v(10,1,10),density:1}]};
  assert.equal(run([afterSurface]).length,0);
  assert.deepEqual(run([ground,afterSurface],surfaceCtx),run([ground],surfaceCtx));
  const compiled=chain([{...field,regions:[sphere,box]}]);
  assert(Object.isFrozen(compiled.nodes[2].regions)&&Object.isFrozen(compiled.nodes[2].regions[0].center)&&Object.isFrozen(compiled.nodes[2].regions[1].halfExtents));
  const mutable={...sphere,center:v(5)};
  const frozen=chain([{...field,regions:[mutable]}]);mutable.center.x=999;
  assert.equal(frozen.nodes[2].regions[0].center.x,5);
  const big=Array.from({length:2048},(_,index)=>({index,progress:index/2047,position:v(index/204.7)}));
  const layers=Array.from({length:64},(_,i)=>({shape:'sphere',center:v(i/8),radius:.05,falloff:.2,density:i%2}));
  assert.deepEqual(planSpatialDensity(big,layers,.7,19),big.filter(p=>populationGate(19,p.index)<spatialDensityAt(p.position,layers,.7)).map(p=>p.index));
  let rejects=0;assert.throws(()=>planSpatialDensity([...big.slice(0,2),{...big[2],position:v(NaN)}],[],0,19,()=>rejects++));assert.equal(rejects,0);
  const editor=require(root+'/dist/SplinePopulationGraphVisualModel.js');
  for(const regions of [null,[{...sphere,shape:'capsule'}],[{...sphere,radius:0}],[{...sphere,density:1.01}],
    [{...sphere,falloff:-1}],[{...box,halfExtents:v(1,0,1)}],[{...sphere,unknown:true}],Array(65).fill(sphere)]){
   const raw={version:1,output:'out',nodes:[{id:'s',type:'spline'},{id:'c',input:'s',type:'count',count:5},
    {id:'f',input:'c',type:'spatialDensity',regions},{id:'p',input:'f',type:'prefab',weights:[1]},{id:'out',input:'p',type:'output'}]};
   assert.throws(()=>compilePopulationGraph(raw));assert.throws(()=>editor.parse(JSON.stringify(raw)));
  }
  assert.throws(()=>chain([{...field,baseDensity:-1}]));assert.throws(()=>chain([{...field,seed:1.5}]));
  const example=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/SpatialDensityPopulationGraph.json','utf8'));
  const demo=runner.evaluate(compilePopulationGraph(example),ctx,true);
  assert(demo.instances.length>0&&demo.diagnostics.some(d=>d.reason==='density'));
  console.log('SPATIAL DENSITY PASS: sphere/box shells, ordered overrides, 2048 candidates x 64 regions, stable IDs and schema parity.');
 }
 // CPU scalar density map: explicit UV grid endpoints and row orientation.
 {
  const {textureDensityAt,planTextureDensity}=require(dir+'/Core/SplineTextureDensityMath.js');
  const tex={width:2,height:2,values:[0,1,.5,0],minU:0,maxU:10,minV:0,maxV:10};
  assert.equal(textureDensityAt(v(0,0,0),tex),0);
  assert.equal(textureDensityAt(v(10,0,0),tex),1);
  assert.equal(textureDensityAt(v(0,0,10),tex),.5);
  assert.equal(textureDensityAt(v(10,0,10),tex),0);
  assert.equal(textureDensityAt(v(5,0,5),tex),.375);
  assert.equal(textureDensityAt(v(5,0,0),tex),.5);
  assert.equal(textureDensityAt(v(5,0,5),{...tex,filter:'nearest'}),0);
  assert.equal(textureDensityAt(v(0,0,0),{...tex,flipV:true}),.5);
  assert.equal(textureDensityAt(v(5,0,5),{...tex,invert:true}),.625);
  assert.equal(textureDensityAt(v(-1,0,0),{...tex,invert:true}),0,'Reject outside even if inverted');
  assert.equal(textureDensityAt(v(11,0,0),{...tex,outside:'clamp'}),1);
  assert(Math.abs(textureDensityAt(v(-5,0,0),{...tex,outside:'repeat'})-.5)<1e-12);
  assert.equal(textureDensityAt(v(10,0,0),{...tex,outside:'repeat'}),0);
  assert.equal(textureDensityAt(v(5,5,999),{...tex,plane:'xy'}),.375);
  assert.equal(textureDensityAt(v(999,5,5),{...tex,plane:'yz'}),.375);
  assert.equal(textureDensityAt(v(5,0,5),{...tex,width:1,height:1,values:[.25]}),.25);
  const node={type:'textureDensity',texture:tex,seed:67};
  const expected=base.filter(p=>populationGate(67,p.index)<textureDensityAt(p.position,tex));
  const result=runner.evaluate(chain([node]),ctx,true);
  assert.deepEqual(result.instances,expected);
  assert(result.diagnostics.every(d=>d.reason===(expected.some(p=>p.index===d.index)?'accepted':'density')));
  assert.equal(runner.evaluate(chain([node]),ctx,true).metrics.computed,0);
  assert.deepEqual(run([{type:'range',startProgress:.25,endProgress:1},node]),expected.filter(p=>p.progress>=.25));
  const offset={type:'offset',space:'world',offset:v(0,0,20)};
  assert.equal(run([offset,node]).length,0);
  assert.deepEqual(run([node,offset]).map(p=>p.index),expected.map(p=>p.index));
  const projectedTex={...tex,plane:'xy',minV:1,maxV:4,values:[1,1,1,1]};
  assert.equal(run([{type:'textureDensity',texture:projectedTex}]).length,0);
  assert.deepEqual(run([ground,{type:'textureDensity',texture:projectedTex}],surfaceCtx),run([ground],surfaceCtx));
  const mutable={...tex,values:[...tex.values]},plan=chain([{...node,texture:mutable}]);
  mutable.values[0]=1;
  assert.equal(plan.nodes[2].texture.values[0],0);
  assert(Object.isFrozen(plan.nodes[2].texture)&&Object.isFrozen(plan.nodes[2].texture.values));
  const edited=runner.evaluate(chain([{...node,texture:{...tex,values:[1,1,1,1]}}]),ctx);
  assert.deepEqual(edited.instances,base);
  const grid={...tex,width:64,height:64,values:Array.from({length:4096},(_,i)=>(i%17)/16)};
  const big=Array.from({length:2048},(_,index)=>({index,progress:index/2047,position:v(index/204.7,0,(index%64)/6.3)}));
  const oracle=big.filter(p=>populationGate(19,p.index)<textureDensityAt(p.position,grid)).map(p=>p.index);
  assert.deepEqual(planTextureDensity(big,grid,19),oracle);
  let rejects=0;assert.throws(()=>planTextureDensity([...big.slice(0,2),{...big[2],position:v(NaN)}],tex,19,()=>rejects++));assert.equal(rejects,0);
  const editor=require(root+'/dist/SplinePopulationGraphVisualModel.js');
  for(const texture of [null,{...tex,width:0},{...tex,width:65},{...tex,values:[0]},{...tex,values:[0,1,2,0]},
    {...tex,minU:10},{...tex,filter:'cubic'},{...tex,outside:'mirror'},{...tex,plane:'zx'},{...tex,flipV:1},{...tex,unknown:true}]){
   const raw={version:1,output:'out',nodes:[{id:'s',type:'spline'},{id:'c',input:'s',type:'count',count:5},
    {id:'f',input:'c',type:'textureDensity',texture},{id:'p',input:'f',type:'prefab',weights:[1]},{id:'out',input:'p',type:'output'}]};
   assert.throws(()=>compilePopulationGraph(raw));assert.throws(()=>editor.parse(JSON.stringify(raw)));
  }
  assert.throws(()=>chain([{...node,seed:1.5}]));
  const example=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/TextureDensityPopulationGraph.json','utf8'));
  const demo=runner.evaluate(compilePopulationGraph(example),ctx,true);
  assert(demo.instances.length>0&&demo.diagnostics.some(d=>d.reason==='density'));
  console.log('TEXTURE DENSITY PASS: UV planes, endpoint sampling, interpolation, boundary/invert semantics, 64x64 grid x 2048 candidates and schema parity.');
 }
 // Terrain CPU source: per-block channel IDs, normalization, no seam bleed.
 {
  const {createTerrainDensitySampler,planTerrainDensity}=require(dir+'/Core/SplineTerrainDensityMath.js');
  const policy={layers:[{layerId:7,density:1},{layerId:19,density:0}],defaultDensity:.25,outsideDensity:0,seed:67};
  let reads=0;
  const source={width:10,depth:4,blocksX:2,blocksZ:1,weightMapSize:2,
   layersAtBlock:x=>x===0?[7,19,-1,-1]:[19,7,-1,-1],
   weightAt:(x,z)=>{reads++;return {x:x%2===0?1:0,y:x%2===0?0:1,z:0,w:0};},
   worldToLocal:p=>p};
  const sampler=createTerrainDensitySampler(source);
  assert.equal(sampler(v(0,0,0),policy),1);
  assert.equal(sampler(v(2.5,0,0),policy),.5);
  assert(sampler(v(4.999,0,0),policy)<.001);
  assert.equal(sampler(v(5,0,0),policy),0);
  assert.equal(sampler(v(7.5,0,4),policy),.5);
  const cornerReads=reads;
  assert.equal(sampler(v(10,0,4),policy),1);
  assert.equal(reads-cornerReads,1);
  let oneReads=0,paint=1;
  const one=createTerrainDensitySampler({...source,weightMapSize:1,weightAt:()=>{
   oneReads++;return {x:paint,y:1-paint,z:0,w:0};
  }});
  assert.equal(one(v(2.5,0,2),policy),1);
  assert.equal(oneReads,1);
  paint=0;
  assert.equal(one(v(2.5,0,2),policy),0);
  assert.equal(oneReads,2);
  assert.equal(sampler(v(-.01),policy),0);
  assert.equal(sampler(v(10.01),{...policy,outsideDensity:.8}),.8);
  const before=reads;
  const single=createTerrainDensitySampler({...source,layersAtBlock:()=>[19,-1,-1,-1]});
  assert.equal(single(v(3),policy),0);assert.equal(reads,before);
  assert.equal(createTerrainDensitySampler({...source,layersAtBlock:()=>[-1,-1,-1,-1]})(v(3),policy),.25);
  const translated=createTerrainDensitySampler({...source,worldToLocal:p=>v(p.x-100,p.y,p.z-20)});
  assert.equal(translated(v(102.5,0,20),policy),.5);
  const weighted=createTerrainDensitySampler({...source,weightAt:()=>({x:.2,y:.3,z:.5,w:0})});
  assert(Math.abs(weighted(v(2),policy)-.4)<1e-12);
  assert.throws(()=>createTerrainDensitySampler({...source,weightAt:()=>({x:0,y:0,z:0,w:0})})(v(2),policy),/zero/);
  const node={type:'terrainDensity',slot:0,...policy},tc={...ctx,terrains:[{revision:'terrain1',sample:sampler}]};
  const expected=base.filter(p=>populationGate(67,p.index)<sampler(p.position,policy));
  const result=runner.evaluate(chain([node]),tc,true);assert.deepEqual(result.instances,expected);
  assert(result.diagnostics.every(d=>d.reason===(expected.some(p=>p.index===d.index)?'accepted':'density')));
  assert.equal(runner.evaluate(chain([node]),tc,true).metrics.computed,0);
  const changed=runner.evaluate(chain([node]),{...tc,terrains:[{revision:'terrain2',sample:()=>1}]});
  assert.deepEqual(changed.instances,base);assert.equal(changed.metrics.computed,3);
  const prior=runner.metrics;assert.throws(()=>run([node],ctx),/terrain density snapshot/);assert.deepEqual(runner.metrics,prior);
  assert.deepEqual(run([{type:'offset',space:'world',offset:v(100)},node],tc),[]);
  let rejects=0;assert.throws(()=>planTerrainDensity(base,p=>p.x===10?NaN:0,policy,()=>rejects++));assert.equal(rejects,0);
  const frozen=chain([node]);assert(Object.isFrozen(frozen.nodes[2].layers)&&Object.isFrozen(frozen.nodes[2].layers[0]));
  for(const edit of [{slot:8},{layers:[{layerId:256,density:1}]},{layers:[{layerId:7,density:1},{layerId:7,density:0}]},{outsideDensity:-1},{defaultDensity:null},{seed:1.2}])
   assert.throws(()=>chain([{...node,...edit}]));
  const example=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/TerrainDensityPopulationGraph.json','utf8'));
  assert(runner.evaluate(compilePopulationGraph(example),tc,true).instances.length>0);
  console.log('TERRAIN DENSITY PASS: local block channels, seam handling, normalized blend, outside policy and graph cache/rollback.');
 }
 // Material density: nearest double-sided triangle, stable tie order, cache.
 {
  const {createMaterialDensitySource,planMaterialDensity}=require(dir+'/Core/SplineMaterialDensityMath.js');
  const {buildProximityTriangleMesh}=require(dir+'/Core/SplineProximityMesh.js');
  const quad=(a,b,y)=>buildProximityTriangleMesh([v(a,y,-1),v(b,y,-1),v(b,y,1),v(a,y,1)],[0,1,2,0,2,3]);
  const lower=quad(0,10,-1),upper=quad(0,5,2);
  assert.throws(()=>createMaterialDensitySource(new Array(2)),/Invalid material mesh sources/);
  assert.throws(()=>createMaterialDensitySource([lower,,upper]),/Invalid material mesh sources/);
  const material=createMaterialDensitySource([lower,upper]);
  assert.equal(material.hit(v(0),5,10),1);assert.equal(material.hit(v(5),5,10),1);
  assert.equal(material.hit(v(5.01),5,10),0);assert.equal(material.hit(v(10),5,10),0);
  assert.equal(material.hit(v(11),5,10),null);assert.equal(material.hit(v(2),1,10),0);
  assert.equal(material.hit(v(2),1,0),null);
  assert.equal(createMaterialDensitySource([upper,upper]).hit(v(2),5,10),0);
  const node={type:'materialDensity',materialDensities:[1,0],seed:67};
  const mc={...ctx,materials:[{revision:'mesh1',source:material}]};
  const result=runner.evaluate(chain([node]),mc,true);
  assert.deepEqual(result.instances.map(p=>p.index),[3,4]);
  assert.deepEqual(result.diagnostics.map(d=>d.reason),['density','density','density','accepted','accepted']);
  assert.equal(runner.evaluate(chain([node]),mc,true).metrics.computed,0);
  const changed=runner.evaluate(chain([node]),{...mc,materials:[{revision:'mesh2',source:createMaterialDensitySource([lower,quad(20,30,2)])}]});
  assert.deepEqual(changed.instances,base);assert.equal(changed.metrics.computed,3);
  assert.deepEqual(run([{type:'offset',space:'world',offset:v(0,0,5)},node],mc),[]);
  assert.deepEqual(run([{...node,outsideDensity:1},{type:'offset',space:'world',offset:v(0,0,5)}],mc).map(x=>x.index),[3,4]);
  const prior=runner.metrics;assert.throws(()=>run([{...node,materialDensities:[1]}],mc),/slot count/);assert.deepEqual(runner.metrics,prior);
  assert.throws(()=>run([node],ctx),/material density snapshot/);
  for(const change of [{materialDensities:[]},{materialDensities:[2,0]},{slot:8},{rayHeight:-1},{rayHeight:0,rayDepth:0},{seed:1.2}])
   assert.throws(()=>chain([{...node,...change}]));
  const matPolicy={densities:[1,0],rayHeight:5,rayDepth:10,outsideDensity:0,seed:0};
  let queries=0,earlyRejects=0;
  const counted={slotCount:2,hit:()=>{queries++;return 1;}};
  for(const invalid of [[base[0],{...base[1],position:v(NaN)}],[base[0],base[0]],[base[0],,base[2]]]){
   assert.throws(()=>planMaterialDensity(invalid,counted,matPolicy,()=>earlyRejects++),/candidate/);
  }
  assert.throws(()=>planMaterialDensity(base,{hit:counted.hit},matPolicy),/input/);
  assert.equal(queries,0);assert.equal(earlyRejects,0);
  assert.deepEqual(planMaterialDensity(base,counted,matPolicy),[]);
  assert.equal(queries,base.length);
  let rejected=0;assert.throws(()=>planMaterialDensity(base,{slotCount:2,hit:p=>p.x===10?2:1},{densities:[1,0],rayHeight:5,rayDepth:10,outsideDensity:0,seed:0},()=>rejected++));assert.equal(rejected,0);
  const demo=JSON.parse(fs.readFileSync(root+'/examples/installable/Population/MaterialDensityPopulationGraph.json','utf8'));
  assert(runner.evaluate(compilePopulationGraph(demo),mc,true).instances.length>0);
  console.log('MATERIAL DENSITY PASS: nearest slot, no fallthrough, bounded rays, stable ties, cache and rollback.');
 }
 // Exact trace from cached values, with no extra raycasts or RNG pass.
 const tracePlan=chain([{type:'range',startProgress:0,endProgress:.8},ground,align,{type:'obstacle',clearance:0}, {type:'density',density:0}]);
 const traceBefore=rayCount;const traced=runner.evaluate(tracePlan,surfaceCtx,true);
 assert.equal(rayCount,traceBefore+4);assert.equal(traced.instances.length,0);
 assert.deepEqual(traced.diagnostics.map(d=>d.reason),['density','collider','surface','density','exclusion']);
 assert.deepEqual(traced.stages.map(s=>[s.type,s.input,s.output,s.rejected]),[['count',0,5,0],['range',5,4,1],['surface',4,3,1],['align',3,3,0],['obstacle',3,2,1],['density',2,0,2],['prefab',0,0,0],['output',0,0,0]]);
 assert(Math.abs(traced.diagnostics[1].position.y-2-Math.SQRT1_2)<1e-9);
 const traceRays=rayCount,again=runner.evaluate(tracePlan,surfaceCtx,true);assert.equal(rayCount,traceRays);assert.deepEqual(again.diagnostics,traced.diagnostics);
 traced.diagnostics[1].position.y=999;traced.stages[1].examples[0]=999;
 assert.deepEqual(runner.evaluate(tracePlan,surfaceCtx,true).diagnostics,again.diagnostics);
 assert.deepEqual(runner.evaluate(tracePlan,surfaceCtx,true).stages,again.stages);
 assert.equal(runner.evaluate(tracePlan,surfaceCtx).diagnostics,undefined);
 // Visual model parity with the authoritative runtime compiler.
 const visual=require(root+'/dist/SplinePopulationGraphVisualModel.js');
 let visualText=DEFAULT_POPULATION_GRAPH;
 for(const type of visual.DISTRIBUTIONS){
  visualText=visual.edit(visualText,{kind:'distribution',id:'distribution',type});
  parsePopulationGraph(visualText);
 }
 for(const type of visual.FILTERS){
  visualText=visual.edit(visualText,{kind:'insert',id:'distribution',type});
  parsePopulationGraph(visualText);
 }
 const ordered=visual.parse(visualText);
 assert.equal(ordered.nodes.length,4+visual.FILTERS.length);
 const filter=ordered.nodes[2].id;
 visualText=visual.edit(visualText,{kind:'move',id:filter,delta:1});
 parsePopulationGraph(visualText);
 visualText=visual.edit(visualText,{kind:'remove',id:filter});parsePopulationGraph(visualText);
 assert.throws(()=>visual.edit(visualText,{kind:'remove',id:'source'}));
 assert.throws(()=>visual.edit(visualText,{kind:'insert',id:'output',type:'offset'}));
 assert.throws(()=>visual.edit(visualText,{kind:'parameters',id:'distribution',params:{count:0}}));
 for(const file of fs.readdirSync(root+'/examples/installable/Population').filter(f=>f.endsWith('Graph.json'))){
  const text=fs.readFileSync(root+'/examples/installable/Population/'+file,'utf8');
  assert.deepEqual(visual.parse(text).nodes,parsePopulationGraph(text).nodes);
 }
 // Actual installed diagnostics graph: deterministic four-reason fixture.
 const diagnosticFolder=root+'/examples/installable/Population/Diagnostics/';
 const diagnosticPlan=parsePopulationGraph(fs.readFileSync(diagnosticFolder+'DiagnosticsPopulationGraph.json','utf8'));
 assert.deepEqual(visual.parse(fs.readFileSync(diagnosticFolder+'DiagnosticsPopulationGraph.json','utf8')).nodes,diagnosticPlan.nodes);
 const diagnosticContext={sources:[{frames:[frame(0),frame(10)],revision:'diagnostic-line',closed:false}],prefabSlotCount:2,
  obstacles:{revision:'diagnostic-box',shapes:[{kind:'aabb',bounds:{center:v(0),halfExtents:v(.25,.25,.25)}}]},
  occupancy:{revision:'diagnostic-peer',occupants:[{position:v(10),radius:1}]}};
 const diagnosticRunner=new PopulationGraphRunner();
 const diagnosticResult=diagnosticRunner.evaluate(diagnosticPlan,diagnosticContext,true);
 assert.deepEqual(diagnosticResult.instances.map(p=>[p.index,p.prefabSlot]),[[1,1],[3,1]]);
 assert.deepEqual(diagnosticResult.diagnostics.map(d=>d.reason),['collider','accepted','density','accepted','spacing','peer']);
 const {createPlacementReport}=require(dir+'/Core/SplinePlacementDiagnostics.js');
 const diagnosticReport=createPlacementReport(diagnosticResult.diagnostics,diagnosticResult.instances,diagnosticResult.stages);
 assert.deepEqual(diagnosticReport.summary.prefabVariants,[{slot:1,accepted:2}]);
 assert.deepEqual(diagnosticReport.summary.graphStages.map(s=>[s.input,s.output,s.rejected]),[[0,6,0],[6,5,1],[5,4,1],[4,3,1],[3,2,1],[2,2,0],[2,2,0]]);
 const {formatPlacementCsv}=require(root+'/dist/contributions/inspector/common.js');
 const actualCSV=formatPlacementCsv(diagnosticReport.summary,diagnosticReport.rows);
 const actualRows=actualCSV.trim().split(/\r?\n/).map(s=>s.split(','));
 const expectedRows=fs.readFileSync(diagnosticFolder+'ExpectedGraphReport.csv','utf8').trim().split(/\r?\n/).map(s=>s.split(','));
 assert.deepEqual(actualRows[0],expectedRows[0]);
 assert.equal(actualRows.length,expectedRows.length);
 for(let i=1;i<actualRows.length;i++){
  for(let j=0;j<=5;j++)assert(Math.abs(Number(actualRows[i][j])-Number(expectedRows[i][j]))<=1e-9,'numeric CSV row '+i+' field '+j);
  assert.deepEqual(actualRows[i].slice(6),expectedRows[i].slice(6));
 }
 assert.deepEqual(createPlacementReport(diagnosticRunner.evaluate(diagnosticPlan,diagnosticContext,true).diagnostics,diagnosticResult.instances,diagnosticResult.stages),diagnosticReport);

 // Frozen previous trace vs optimized trace using real compiled graph/cache.
 const {referenceTrace}=require('./fixtures/population-trace-reference.cjs');
 const compareTrace=(p,c)=>{
  const current=new PopulationGraphRunner(),prior=new PopulationGraphRunner();
  prior.trace=referenceTrace;
  const a=current.evaluate(p,c,true),b=prior.evaluate(p,c,true);
  assert.deepEqual(a,b);
  assert.deepEqual(current.evaluate(p,c,true),prior.evaluate(p,c,true));
  assert.deepEqual(current.evaluate(p,c),prior.evaluate(p,c));
  return a;
 };
 compareTrace(diagnosticPlan,diagnosticContext);
 compareTrace(autoPlan,autoCtx);
 compareTrace(plan,ctx);
 // Sparse indexes after early rejection, later transforms and multiple
 // occupancy stages; maximum radius must retain its previous value.
 const sparsePlan=compilePopulationGraph({version:1,output:'out',nodes:[
  {id:'path',type:'spline'},{id:'dist',type:'count',input:'path',count:2048},
  {id:'range',type:'range',input:'dist',startProgress:.1,endProgress:.9},
  {id:'peer1',type:'sharedOccupancy',input:'range',footprintRadius:.5,clearance:0},
  {id:'shift',type:'offset',input:'peer1',offset:{x:0,y:3,z:0},space:'world'},
  {id:'peer2',type:'sharedOccupancy',input:'shift',footprintRadius:.1,clearance:0},
  {id:'mask',type:'density',input:'peer2',density:.5,seed:13},
  {id:'variant',type:'prefab',input:'mask',weights:[0,1],seed:0},
  {id:'out',type:'output',input:'variant'}]});
 const sparseContext={...ctx,sources:[{frames:[frame(0),frame(4094)],revision:'long-trace',closed:false}],
  occupancy:{revision:'trace-peer',occupants:[{position:v(1000),radius:1},{position:v(2000,3),radius:1}]}};
 const sparse=compareTrace(sparsePlan,sparseContext);
 assert.equal(sparse.diagnostics.length,2048);
 assert.deepEqual(sparse.diagnostics.map(d=>d.index),Array.from({length:2048},(_,i)=>i));
 assert(sparse.diagnostics.some(d=>d.reason==='peer'));
 assert(sparse.diagnostics.filter(d=>d.reason==='accepted').every(d=>d.radius===.5&&d.position.y===3));
 const zeroPlan=compilePopulationGraph({version:1,output:'out',nodes:[
  {id:'path',type:'spline'},{id:'dist',type:'count',input:'path',count:2048},
  {id:'mask',type:'density',input:'dist',density:0},
  {id:'variant',type:'prefab',input:'mask',weights:[0,1]},
  {id:'out',type:'output',input:'variant'}]});
 assert.equal(compareTrace(zeroPlan,ctx).instances.length,0);
 const detached=new PopulationGraphRunner(),snap=detached.evaluate(sparsePlan,sparseContext,true);
 const savedTrace=JSON.parse(JSON.stringify({diagnostics:snap.diagnostics,stages:snap.stages}));
 snap.diagnostics[0].position.x=999;snap.diagnostics[0].radius=99;snap.stages[1].examples.push(999);
 const nextTrace=detached.evaluate(sparsePlan,sparseContext,true);
 assert.deepEqual({diagnostics:nextTrace.diagnostics,stages:nextTrace.stages},savedTrace);

 // Fake Inspector: native dump commit, read-only shared asset, invalid edits.
 const panel=require(root+'/dist/contributions/inspector/ObjectController.js');
 const el=()=>({events:{},innerHTML:'',textContent:'',value:'',disabled:false,hidden:false,addEventListener(k,fn){this.events[k]=fn;},render(){},querySelectorAll(){return this.widgets||[];}});
 const inspector={$:{}},commits=[];
 for(const k of Object.keys(panel.$))inspector.$[k]=el();
 const dump={value:{usePopulationGraph:{value:true},populationGraphAsset:{value:null},populationGraphJson:{value:DEFAULT_POPULATION_GRAPH}}};
 inspector.$.p_populationGraphJson.dispatch=function(event){assert.equal(event,'change-dump');assert.equal(this.dump,dump.value.populationGraphJson);commits.push(this.dump.value);};
 panel.ready.call(inspector);panel.update.call(inspector,dump);
 assert(inspector.$.pgChain.innerHTML.includes('data-pg-node="distribution"'));
 assert.equal(inspector.$.pgRemove.disabled,true);
 inspector.$.pgFilter.value='offset';inspector.$.pgInsert.events.click();
 assert.equal(commits.length,1);parsePopulationGraph(commits[0]);
 const select=id=>inspector.$.pgChain.events.click({target:{closest:()=>({dataset:{pgNode:id}})}});
 select('offset1');inspector.$.pgFields.widgets=[{dataset:{pgParam:'offset'},value:'{"x":2,"y":0,"z":0}'},{dataset:{pgParam:'space'},value:'world'}];
 inspector.$.pgApply.events.click();assert.equal(commits.length,2);
 assert.deepEqual(visual.parse(commits[1]).nodes.find(n=>n.id==='offset1').offset,{x:2,y:0,z:0});
 inspector.$.pgFields.widgets[0].value='{"x":99999,"y":0,"z":0}';inspector.$.pgApply.events.click();assert.equal(commits.length,2);
 dump.value.populationGraphAsset.value={uuid:'shared'};panel.update.call(inspector,dump);
 inspector.$.pgInsert.events.click();assert.equal(commits.length,2);assert(inspector.$.pgInsert.disabled);
 dump.value.populationGraphAsset.value=null;dump.value.populationGraphJson.values=[commits[1],commits[1]];panel.update.call(inspector,dump);
 inspector.$.pgRemove.events.click();assert.equal(commits.length,2);
 panel.close.call(inspector);
 console.log('POPULATION GRAPH V2 PASS: typed DAG, arc-count placement, shared policy, deterministic prefab slots, cache and rollback.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
