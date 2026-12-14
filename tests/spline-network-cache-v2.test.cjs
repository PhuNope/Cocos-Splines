'use strict';
const assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),
 os=require('node:os'),path=require('node:path'),Module=require('node:module');
const root=path.resolve(__dirname,'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spline-network-cache-'));
try{
 cp.execFileSync('tsc',['-p',path.join(root,'tsconfig.runtime.json'),
   '--noEmit','false','--outDir',tmp]);
 const {SplineNetworkMemo}=require(path.join(tmp,'Core/SplineNetworkCache.js'));
 const memo=new SplineNetworkMemo(2,2);
 let builds=0,calculations=0;
 const value=k=>memo.snapshot(k,()=>{builds++;return {k}});
 const route=k=>memo.route('a',k,()=>{
   calculations++;return {steps:[{kind:'travel',splineId:'A',
     fromProgress:0,toProgress:1,direction:1,distance:10}],
     cost:10,distance:10,switchCount:0};
 });
 value('a');value('a');assert.equal(builds,1);
 let first=route('0'),second=route('0');
 assert.equal(calculations,1);
 first.steps[0].splineId='mutated';
 assert.equal(second.steps[0].splineId,'A','defensive route clone');
 memo.route('a','null',()=>null);
 assert.equal(memo.route('a','null',()=>{throw Error('No negative cache');}),null);
 route('third');route('0');assert.equal(calculations,3,'LRU evicted oldest route');
 value('b');value('a');value('c');
 assert.equal(memo.stats.snapshots,2);
 assert.equal(memo.stats.graphBuilds,3);
 assert(memo.stats.routeHits>=2);
 memo.clear();assert.equal(memo.stats.snapshots,0);
 assert.throws(()=>new SplineNetworkMemo(0,1),/capacity/);
 class Node{
    constructor(uuid){this.uuid=uuid;this.isValid=true;this.parent=null;this.events=[];}
    emit(name,payload){this.events.push({name,payload});}
    getComponent(){return null;}
 }
 class Component{constructor(){this.enabled=true;this.node=new Node('comp');}getComponent(){return null;}}
 class Color{constructor(r=0,g=0,b=0,a=0){Object.assign(this,{r,g,b,a});}}
 const decorator=(...args)=>args.length>1?undefined:()=>{};
 const cc={_decorator:{ccclass:()=>x=>x,property:decorator,menu:()=>x=>x,
   executeInEditMode:()=>x=>x},Component,Node,Color,
   Vec3:class{},Quat:class{},Enum:x=>x,EventHandler:class{}};
 const original=Module._load;
 Module._load=function(name,parent,isMain){
   if(name==='cc')return cc;
   if(name==='cc/env')return {EDITOR_NOT_IN_PREVIEW:false};
   return original.call(this,name,parent,isMain);
 };
 try{
   const {SplineJunction}=require(path.join(tmp,'Components/SplineJunction.js'));
   const {planSplineRoute,nextShortestJunctionExit,invalidateSplineNetworkCache,
     getSplineNetworkCacheStats}=require(path.join(tmp,'Core/SplineNetwork.js'));
   invalidateSplineNetworkCache();
   let evaluations=0;
   const makeSpline=(id,length,offset)=>{
     const node=new Node(id);
     node.worldMatrix={m00:1,m01:0,m02:0,m04:0,m05:1,m06:0,
       m08:0,m09:0,m10:1,m12:offset,m13:0,m14:0};
     return {node,enabled:true,count:2,length,closed:false,reversed:false,
       dimension:0,rev:'r1',getRevision(){return this.rev;},
       evaluateWorldPosition(p){evaluations++;
         return {x:p*this.length*node.worldMatrix.m00+node.worldMatrix.m12,y:0,z:0};}};
   };
   const A=makeSpline('A',10,0),B=makeSpline('B',20,5);
   const connection=(spline,progress,exitDirection=0)=>({spline,
     positionMode:0,progress,distance:0,exitDirection,getProgress(){return this.progress;}});
   const J={node:new Node('J'),enabled:true,connections:[
     connection(A,.5),connection(B,0)],
     entries(){return this.connections.map((link,index)=>({link,index}));}};
   SplineJunction.active.add(J);
   const query=(start=.1,goal=.8,options={})=>planSplineRoute(A,start,B,goal,
     {startDirection:1,transferPenalty:.01,...options});
   const before=getSplineNetworkCacheStats();
   let one=query();
   assert(one&&one.switchCount===1);
   assert.equal(evaluations,2);
   assert.equal(getSplineNetworkCacheStats().graphBuilds,before.graphBuilds+1);
   let two=query();
   assert(two&&two.switchCount===1);
   assert.equal(evaluations,2,'Route cache avoids repeated world position samples');
   assert.equal(getSplineNetworkCacheStats().routeHits,before.routeHits+1);
   one.steps[0].splineId='bad';
   one.splines.clear();one.junctions.clear();
   assert(two.steps.every(s=>s.splineId!=='bad'));
   assert(two.splines.has('A')&&two.junctions.has('J'));
   query(.2,.8);
   assert.equal(evaluations,2,'Changing start progress only reruns Dijkstra');
   // Goal direction partitions positive/negative memo entries.
   assert(query(.1,.8,{goalDirection:1}));
   assert.equal(query(.1,.8,{goalDirection:-1}),null);
   const goalHits=getSplineNetworkCacheStats().routeHits;
   assert.equal(query(.1,.8,{goalDirection:-1}),null);
   assert.equal(getSplineNetworkCacheStats().routeHits,goalHits+1);
   assert.throws(()=>query(.1,.8,{goalDirection:null}),/goal direction/);
   assert(query(.1,.8));
   const builds=getSplineNetworkCacheStats().graphBuilds;
   A.rev='geometry-2';query();
   assert.equal(getSplineNetworkCacheStats().graphBuilds,builds+1,
     'Spline geometry revision invalidates network snapshot');
   const afterRevision=evaluations;
   B.node.worldMatrix.m12+=30;
   query();
   assert(evaluations>afterRevision,'World transform change invalidates endpoints');
   assert.equal(query(.1,.8,{maxWorldGap:.1}),null,
     'No teleport when current links are farther than world gap threshold');
   B.node.worldMatrix.m12=5;
   let actual=query(.1,.8,{maxWorldGap:.1});
   assert(actual,'Moved link points should rebuild graph and restore reachability');
   J.connections[1].progress=.2;
   assert(query(.1,.8,{maxWorldGap:.1})===null,
     'Moving Junction link invalidates graph even with same spline geometry');
   J.connections[1].progress=0;
   B.length=40;B.rev='longer';
   const lengthChange=query();
   assert(lengthChange&&lengthChange.distance>two.distance,
     'Changed arc length updates network path cost');
   // Temporary traffic closures must NOT poison the cached base route.
   const blocked=query(.1,.8,{excludedExits:[{junctionId:'J',exitIndex:1}]});
   assert.equal(blocked,null);
   const unblocked=query(.1,.8);
   assert(unblocked,'Standard route remains reachable after a blocked query');
   const hitsBefore=getSplineNetworkCacheStats().routeHits;
   assert.equal(query(.1,.8,{excludedExits:[{junctionId:'J',exitIndex:1}]}),null);
   assert(getSplineNetworkCacheStats().routeHits>hitsBefore,
     'Excluded-exit query is memoized independently of normal route');
   const cached=getSplineNetworkCacheStats().routeHits;
   assert.equal(nextShortestJunctionExit(J,0,A,.5,1,B,.8,
      {transferPenalty:.01}),1);
   assert.equal(nextShortestJunctionExit(J,0,A,.5,1,B,.8,
      {transferPenalty:.01}),1);
   assert(getSplineNetworkCacheStats().routeHits>cached,
      'Multiple followers reuse the same crossing-path computation');
   J.connections[1].exitDirection=2;
   assert.equal(nextShortestJunctionExit(J,0,A,.5,1,B,.8,
      {transferPenalty:.01}),null,'Exit direction change invalidates route');
   J.connections[1].exitDirection=0;
   J.enabled=false;
   assert.equal(query(),null,'Disabled Junction removed from active graph');
   J.enabled=true;
   const prior=getSplineNetworkCacheStats().graphBuilds;
   SplineJunction.active.delete(J);
   assert.equal(query(),null,'OnDisable registration removes available routes');
   SplineJunction.active.add(J);
   // World cost is an independent snapshot. A nonuniform world transform
   // changes route distance even when local arc length stays the same.
   B.node.worldMatrix.m00=3;
   const localCost=query(.1,.8,{costSpace:'local'});
   const worldBefore=getSplineNetworkCacheStats();
   const worldCost=query(.1,.8,{costSpace:'world'});
   assert(worldCost&&localCost&&worldCost.distance>localCost.distance,
     'Nonuniform world scale affects world-distance cost');
   const sampled=evaluations;
   const worldAgain=query(.1,.8,{costSpace:'world'});
   assert.equal(worldAgain.distance,worldCost.distance);
   assert.equal(evaluations,sampled,
     'Cached world arc sampling not repeated on identical route query');
   assert(getSplineNetworkCacheStats().routeHits>worldBefore.routeHits);
   B.node.worldMatrix.m00=4;
   const changedWorld=query(.1,.8,{costSpace:'world'});
   assert(changedWorld.distance>worldCost.distance,
     'Changing world scale invalidates sampled World arc and Dijkstra');
   assert(evaluations>sampled);
   B.node.worldMatrix.m00=3;
   invalidateSplineNetworkCache();
   assert.equal(getSplineNetworkCacheStats().snapshots,0);
   assert(query(),'Manual invalidation rebuilds valid network');
   assert(getSplineNetworkCacheStats().graphBuilds>prior);
   // Lane-aware snapshots retain authored indices, validate enabled
   // tables, and never share mutable nested route state with a caller.
   Object.setPrototypeOf(J,SplineJunction.prototype);
   J.enableLaneMapping=true;
   Object.assign(J.connections[0],{laneCount:3,laneWidth:3});
   Object.assign(J.connections[1],{laneCount:2,laneWidth:4});
   J.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:1,toLane:0}];
   const laneOptions={startLane:{laneId:1,laneCount:3,laneWidth:3}};
   const laneQuery=(options={})=>query(.1,.8,{...laneOptions,...options});
   const laneRoute=laneQuery();
   assert(laneRoute);assert.deepEqual(laneRoute.arrivalLane,{laneId:0,laneCount:2,laneWidth:4});
   const laneSwitch=laneRoute.steps.find(s=>s.kind==='switch');
   assert.equal(laneSwitch.fromLane.laneId,1);assert.equal(laneSwitch.toLane.laneId,0);
   const laneHits=getSplineNetworkCacheStats().routeHits;
   laneSwitch.toLane.laneId=99;laneSwitch.fromLane.laneWidth=99;laneRoute.arrivalLane.laneId=99;
   const detached=laneQuery();assert.equal(getSplineNetworkCacheStats().routeHits,laneHits+1);
   assert.equal(detached.arrivalLane.laneId,0);
   assert.equal(detached.steps.find(s=>s.kind==='switch').fromLane.laneWidth,3);
   assert.equal(detached.steps.find(s=>s.kind==='switch').toLane.laneId,0);
   assert.equal(laneQuery({startLane:{...laneOptions.startLane,laneId:0}}),null);
   assert.equal(laneQuery({goalLaneId:1}),null);assert(laneQuery({goalLaneId:0}));
   const activeOptions={startLane:{...laneOptions.startLane,secondaryLaneId:2}};
   assert.equal(laneQuery(activeOptions),null);assert(laneQuery());
   J.laneMappings.push({entryIndex:0,exitIndex:1,fromLane:2,toLane:1});
   const pairRoute=laneQuery(activeOptions);assert(pairRoute);assert.equal(pairRoute.arrivalLane.secondaryLaneId,1);
   pairRoute.arrivalLane.secondaryLaneId=99;
   assert.equal(laneQuery(activeOptions).arrivalLane.secondaryLaneId,1);
   J.laneMappings.pop();laneQuery();
   assert.throws(()=>laneQuery({goalLaneId:null}),/goal lane/);
   assert.throws(()=>laneQuery({startLane:{...laneOptions.startLane,laneWidth:NaN}}),/lane layout/);
   assert.throws(()=>laneQuery({startLane:{...laneOptions.startLane,laneId:99,enabled:false}}),/lane layout/);
   const laneBuilds=getSplineNetworkCacheStats().graphBuilds;
   J.laneMappings[0].toLane=1;
   assert.equal(laneQuery().arrivalLane.laneId,1);
   assert.equal(getSplineNetworkCacheStats().graphBuilds,laneBuilds+1);
   assert.equal(laneQuery({goalLaneId:0}),null);
   J.connections[1].laneWidth=5;
   assert.equal(laneQuery().arrivalLane.laneWidth,5);
   J.laneMappings[0].toLane=99;
   assert.throws(()=>laneQuery(),/Invalid Network lane mapping/);
   assert(query(),'Legacy routing ignores invalid enabled lane tables');
   J.enableLaneMapping=false;
   assert.deepEqual(laneQuery().arrivalLane,laneOptions.startLane);
   J.enableLaneMapping=true;J.laneMappings[0].toLane=0;
   assert.equal(nextShortestJunctionExit(J,0,A,.5,1,B,.8,laneOptions),1);
   J.laneMappings=[];
   assert.equal(laneQuery(),null);
   assert.equal(nextShortestJunctionExit(J,0,A,.5,1,B,.8,laneOptions),null);
   assert(query(),'Lane-specific negative route cannot poison legacy cache');
   // Q1c1: shared compiled table, full scalar mutation witness, detached
   // lookups, invalid data fail closed, bounded retained table per owner.
   const {JunctionLaneMapMemo,compileJunctionLaneMap}=require(path.join(tmp,'Core/SplineLaneLayout.js'));
   const layouts=[{laneCount:32,laneWidth:3.5},{laneCount:32,laneWidth:4}];
   const rows=Array.from({length:64},(_,i)=>({entryIndex:i<32?0:1,exitIndex:i<32?1:0,fromLane:i%32,toLane:(31-i%32)}));
   const mapMemo=new JunctionLaneMapMemo(),oracle=compileJunctionLaneMap(layouts,rows);
   for(let i=0;i<1024;i++){
    const e=i%2,lane=i%32;
    const mapped=mapMemo.read(layouts,rows).resolve(e,1-e,lane);
    assert.deepEqual(mapped,oracle.resolve(e,1-e,lane));
    mapped.destinationLayout.laneWidth=99;
   }
   assert.deepEqual(mapMemo.stats,{requests:1024,hits:1023,builds:1,failures:0,retained:true});
   rows[0].toLane=0;
   assert.equal(mapMemo.read(layouts,rows).resolve(0,1,0).toLane,0);
   layouts[1].laneWidth=5;
   assert.equal(mapMemo.read(layouts,rows).resolve(0,1,0).destinationLayout.laneWidth,5);
   const stable=mapMemo.stats.builds;
   assert.equal(mapMemo.read(layouts.map(l=>({...l})),rows.map(r=>({...r}))).resolve(0,1,0).toLane,0);
   assert.equal(mapMemo.stats.builds,stable,'Equal content replacement is safe to reuse');
   rows[0].toLane=NaN;
   assert.throws(()=>mapMemo.read(layouts,rows),/lane layout/);assert.equal(mapMemo.stats.retained,false);
   rows[0].toLane=0;assert(mapMemo.read(layouts,rows));assert.equal(mapMemo.stats.builds,stable+1);
   assert.throws(()=>mapMemo.read(layouts,Array(2)),/mapping row/);
   assert.throws(()=>mapMemo.read(layouts,[rows[0],rows[0]]),/Duplicate/);
   mapMemo.read(layouts,rows);mapMemo.clear();assert.equal(mapMemo.stats.retained,false);
   // Runtime adapter and admission/query share one Junction memo.
   J.laneMappings=[{entryIndex:0,exitIndex:1,fromLane:1,toLane:0}];
   assert(laneQuery());const stats=J.laneMappingCacheStats,networkHits=getSplineNetworkCacheStats().routeHits;
   for(let i=0;i<256;i++){
    assert.equal(J.queryLaneMapping(0,1,1).status,'mapped');
    assert.equal(J.validateLaneMapping().status,'valid');
    assert.equal(J.inspectLaneMapping().status,'valid');
    assert(laneQuery());
   }
   assert.equal(J.laneMappingCacheStats.builds,stats.builds);
   assert.equal(J.laneMappingCacheStats.hits,stats.hits+1024);
   assert.equal(getSplineNetworkCacheStats().routeHits,networkHits+256);
   J.connections[0].spline.count=1;
   assert.equal(J.queryLaneMapping(0,1,1).status,'invalid');
   J.connections[0].spline.count=2;assert.equal(J.queryLaneMapping(0,1,1).status,'mapped');
   J.laneMappings[0].toLane=1;assert.equal(J.queryLaneMapping(0,1,1).transfer.toLane,1);
   assert.equal(laneQuery().arrivalLane.laneId,1);
   // Q1c2: opaque immutable witnesses are shared with graph search.
   const laneCore=require(path.join(tmp,'Core/SplineLaneLayout.js'));
   const {findNetworkRoute}=require(path.join(tmp,'Core/SplineNetworkGraph.js'));
   const witness=J.getLaneMappingSnapshot();
   assert(Object.isFrozen(witness)&&Object.isFrozen(witness.layouts)&&Object.isFrozen(witness.rows));
   assert(Object.isFrozen(witness.layouts[0])&&Object.isFrozen(witness.rows[0]));
   assert.throws(()=>{witness.rows[0].toLane=0;},TypeError);
   const compiled=laneCore.getJunctionLaneTableMap(witness);
   assert(Object.isFrozen(compiled));
   assert.equal(J.getLaneMappingSnapshot(),witness);
   assert.equal(laneCore.getJunctionLaneTableMap(witness),compiled);
   const plain=structuredClone(witness);
   assert.equal(laneCore.isPreparedJunctionLaneTable(plain),false);
   assert.notEqual(laneCore.getJunctionLaneTableMap(plain),compiled);
   plain.rows[0].toLane=99;plain.map=compiled;
   assert.throws(()=>laneCore.getJunctionLaneTableMap(plain),/lane layout/);
   // Instrument the graph boundary: distinct progress keys force Dijkstra
   // misses but all must consume the exact prepared compiler.
   const getMap=laneCore.getJunctionLaneTableMap;
   let graphReads=0;
   laneCore.getJunctionLaneTableMap=table=>{
    const map=getMap(table);
    if(laneCore.isPreparedJunctionLaneTable(table)){assert.equal(map,compiled);graphReads++;}
    return map;
   };
   try{
    const before=getSplineNetworkCacheStats(),stableBuilds=J.laneMappingCacheStats.builds;
    for(let i=0;i<128;i++){
     const start=.001+i*.002;
     const route=query(start,.8,laneOptions);assert(route);assert.equal(route.arrivalLane.laneId,1);
    }
    assert.equal(getSplineNetworkCacheStats().graphBuilds,before.graphBuilds);
    assert.equal(J.laneMappingCacheStats.builds,stableBuilds);
    assert(graphReads>=120,'Distinct route misses must reuse prepared compiler');
   }finally{laneCore.getJunctionLaneTableMap=getMap;}
   // Pure raw and prepared paths must produce the same route; raw edits
   // cannot borrow a compiler by including a map-shaped property.
   const graph=[{id:'A',length:10},{id:'B',length:40}];
   const links=[{splineId:'A',progress:.5,linkIndex:0},{splineId:'B',progress:0,linkIndex:1}];
   const start={splineId:'A',progress:.1},goal={splineId:'B',progress:.8};
   const pureOptions={startDirection:1,...laneOptions};
   const raw={layouts:structuredClone(witness.layouts),rows:structuredClone(witness.rows)};
   assert.deepEqual(findNetworkRoute(graph,[{id:'J',links,laneTable:witness}],start,goal,pureOptions),
      findNetworkRoute(graph,[{id:'J',links,laneTable:raw}],start,goal,pureOptions));
   raw.rows[0].toLane=99;
   assert.throws(()=>findNetworkRoute(graph,[{id:'J',links,laneTable:{...raw,map:compiled}}],start,goal,pureOptions),/lane layout/);
   J.laneMappings[0].toLane=0;
   const edited=J.getLaneMappingSnapshot();assert.notEqual(edited,witness);
   assert.equal(laneCore.getJunctionLaneTableMap(witness).resolve(0,1,1).toLane,1);
   assert.equal(laneCore.getJunctionLaneTableMap(edited).resolve(0,1,1).toLane,0);
   assert.equal(laneQuery().arrivalLane.laneId,0);
   J.onDisable();assert.equal(J.laneMappingCacheStats.retained,false);
   SplineJunction.active.clear();
   console.log('LANE MAP MEMO GATE: 1024 stable pure lookups / 1 compile; 1024 shared runtime reads / 0 additional compiles.');
   console.log('NETWORK CACHE PASS: snapshot/route LRU, shared followers, negative results, revisions, transform, links and active Junction invalidation.');
 }finally{Module._load=original;}
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
