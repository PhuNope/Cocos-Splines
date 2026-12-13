'use strict';
const assert=require('node:assert/strict');
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const project=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'splines-network-'));
try{
 cp.execFileSync('tsc',['-p',path.join(project,'tsconfig.runtime.json'),'--noEmit','false','--outDir',tmp]);
 const {findNetworkRoute}=require(path.join(tmp,'Core/SplineNetworkGraph.js'));
 const spline=(id,length,closed=false)=>({id,length,closed});
 const link=(splineId,progress,linkIndex,exitDirection=0,world)=>({splineId,progress,linkIndex,exitDirection,world});
 const S=[spline('A',10),spline('B',20),spline('C',4)];
 const J=[
   {id:'J1',links:[link('A',.5,0),link('B',.1,1),link('C',.25,2)]},
   {id:'J2',links:[link('B',.8,0),link('C',.75,1)]},
 ];
 const anchor=(splineId,progress)=>({splineId,progress});
 const near=(a,b)=>assert(Math.abs(a-b)<1e-6,String(a)+' != '+String(b));
 let route=findNetworkRoute(S,J,anchor('A',.2),anchor('C',.95),{startDirection:1});
 assert(route);
 near(route.distance,5.8);assert.equal(route.switchCount,1);
 const switches=route.steps.filter(e=>e.kind==='switch');
 assert.equal(switches.length,1);
 assert.equal(switches[0].junctionId,'J1');
 assert.equal(switches[0].exitIndex,2);
 assert.equal(switches[0].direction,1);
 // Deterministic even when input order differs.
 const permuted=findNetworkRoute([...S].reverse(),[...J].reverse(),anchor('A',.2),anchor('C',.95),{startDirection:1});
 assert.deepEqual(permuted,route);
 // Lane-aware route must carry the mapped layout through intermediate
 // splines, not merely filter the first exit or collapse states by spline.
 {
  const layout=(laneCount,laneWidth)=>({laneCount,laneWidth});
  const row=(entryIndex,exitIndex,fromLane,toLane)=>({entryIndex,exitIndex,fromLane,toLane});
  const L=[spline('A',10),spline('B',10),spline('C',10),spline('D',10)];
  const junctions=[
   {id:'short',links:[link('A',.2,0),link('D',.8,1)],laneTable:{layouts:[layout(3,3),layout(2,4)],rows:[row(0,1,0,0)]}},
   {id:'first',links:[link('A',.4,0),link('B',.1,1)],laneTable:{layouts:[layout(3,3),layout(4,4)],rows:[row(0,1,1,2),row(0,1,2,2)]}},
   {id:'second',links:[link('B',.5,0),link('D',.4,1)],laneTable:{layouts:[layout(4,4),layout(2,5)],rows:[row(0,1,2,1)]}},
  ];
  const options={startDirection:1,startLane:{laneCount:3,laneWidth:3,laneId:1}};
  const start=anchor('A',0),goal=anchor('D',.9);
  assert.equal(findNetworkRoute(L,junctions,start,goal,{startDirection:1}).steps.find(x=>x.kind==='switch').junctionId,'short');
  const route=findNetworkRoute(L,junctions,start,goal,options);
  assert(route);assert.deepEqual(route.steps.filter(x=>x.kind==='switch').map(x=>[x.junctionId,x.fromLane.laneId,x.toLane.laneId]),[['first',1,2],['second',2,1]]);
  assert.deepEqual(route.arrivalLane,{laneCount:2,laneWidth:5,laneId:1});
  assert.deepEqual(findNetworkRoute([...L].reverse(),[...junctions].reverse(),start,goal,options),route);
  assert.equal(findNetworkRoute(L,junctions,start,goal,{...options,goalLaneId:0}),null);
  assert.equal(findNetworkRoute(L,junctions,start,goal,{...options,startLane:{...options.startLane,laneWidth:9}}),null);
  assert.equal(findNetworkRoute(L,junctions,anchor('D',.9),anchor('A',0),{startDirection:-1,startLane:route.arrivalLane}),null);
  assert(findNetworkRoute(L,junctions,start,goal,{...options,startLane:{...options.startLane,laneId:2}}));
  const legacy=[{id:'legacy',links:[link('A',.4,0),link('C',0,1)]}];
  assert.deepEqual(findNetworkRoute(L,legacy,start,anchor('C',1),options).arrivalLane,options.startLane);
  assert.throws(()=>findNetworkRoute(L,junctions,start,goal,{...options,startLane:{...options.startLane,laneId:3}}),/lane layout/);
  route.arrivalLane.laneId=99;assert.equal(findNetworkRoute(L,junctions,start,goal,options).arrivalLane.laneId,1);
  const pair={...options,startLane:{...options.startLane,secondaryLaneId:2}};
  assert.equal(findNetworkRoute(L,junctions,start,goal,pair),null);
  junctions[1].laneTable.rows[1].toLane=3;
  junctions[2].laneTable.rows.push(row(0,1,3,0));
  const pairRoute=findNetworkRoute(L,junctions,start,goal,pair);
  assert(pairRoute);assert.deepEqual(pairRoute.arrivalLane,{laneId:1,laneCount:2,laneWidth:5,secondaryLaneId:0});
  assert.equal(pairRoute.steps.filter(x=>x.kind==='switch')[0].toLane.secondaryLaneId,3);
  assert.throws(()=>findNetworkRoute(L,junctions,start,goal,{...options,startLane:{...options.startLane,laneId:0,secondaryLaneId:2}}),/adjacent lane pair/);
 }
 // A forward-only follower cannot jump backwards to reach a marker it passed.
 assert.equal(findNetworkRoute(S,J,anchor('A',.8),anchor('C',.95),{startDirection:1}),null);
 assert.equal(findNetworkRoute(S,J,anchor('A',.8),anchor('C',.95),{startDirection:-1}),
   null,'Preserve exit direction cannot turn around on C to reach .95');
 assert(findNetworkRoute(S,J,anchor('A',.8),anchor('C',.1),{startDirection:-1}),
   'Backward travel can reach a target behind the exit marker');
 // Preserve/force destination direction determines whether the target is reachable.
 const only=[spline('X',10),spline('Y',10)];
 const wrong=[{id:'J',links:[link('X',.5,0),link('Y',.1,3,2)]}];
 assert.equal(findNetworkRoute(only,wrong,anchor('X',.1),anchor('Y',.9),{startDirection:1}),null);
 const right=[{id:'J',links:[link('X',.5,0),link('Y',.1,3,1)]}];
 assert(findNetworkRoute(only,right,anchor('X',.1),anchor('Y',.9),{startDirection:1}));
 const noSwitch=findNetworkRoute(S,J,anchor('A',.2),anchor('A',.8),{startDirection:1});
 near(noSwitch.distance,6);assert.equal(noSwitch.switchCount,0);
 // A zero-distance self-route must not switch indefinitely.
 const noop=findNetworkRoute(S,J,anchor('C',.25),anchor('C',.25),{startDirection:1});
 near(noop.distance,0);assert.equal(noop.switchCount,0);
 // Closed seam does not cost another whole spline circuit.
 const circle=[spline('ring',100,true)];
 route=findNetworkRoute(circle,[],anchor('ring',.95),anchor('ring',.05),{startDirection:1});
 near(route.distance,10);assert(route.steps.some(e=>e.fromProgress===1&&e.toProgress===0));
 assert.equal(findNetworkRoute([spline('line',10)],[],anchor('line',.95),anchor('line',.05),{startDirection:1}),null);
 // World-gap threshold prevents unintended teleport between distant links.
 const far=[{id:'far',links:[
   link('X',.5,0,0,{x:0,y:0,z:0}),
   link('Y',.1,1,0,{x:100,y:0,z:0}),
 ]}];
 assert.equal(findNetworkRoute(only,far,anchor('X',0),anchor('Y',1),
   {startDirection:1,maxWorldGap:.25}),null);
 assert(findNetworkRoute(only,far,anchor('X',0),anchor('Y',1),
   {startDirection:1}));
 const nearJ=[{id:'near',links:[
   link('X',.5,0,0,{x:0,y:0,z:0}),
   link('Y',.1,1,0,{x:.05,y:0,z:0}),
 ]}];
 assert(findNetworkRoute(only,nearJ,anchor('X',0),anchor('Y',1),
   {startDirection:1,maxWorldGap:.25,transferPenalty:2}));
 assert.throws(()=>findNetworkRoute(S,J,anchor('missing',0),anchor('C',0)),/anchor/);
 assert.throws(()=>findNetworkRoute([spline('A',1),spline('A',2)],[],anchor('A',0),anchor('A',1)),/duplicate/);
 assert.throws(()=>findNetworkRoute(S,[{id:'bad',links:[link('A',.5,0),link('B',.5,0)]}],anchor('A',0),anchor('C',1)),/link/);
 assert.throws(()=>findNetworkRoute(S,J,anchor('A',0),anchor('C',1),{transferPenalty:-1}),/options/);
 // Saturation filters operate on destination exits without deleting links,
 // retaining valid transfer routes and deterministic alternate selection.
 const filtered=findNetworkRoute(S,J,anchor('A',.2),anchor('C',.95),{
   startDirection:1,excludedExits:[{junctionId:'J1',exitIndex:2}],
 });
 assert(filtered);
 assert.equal(filtered.steps.find(x=>x.kind==='switch').exitIndex,1);
 assert(filtered.switchCount>=2);
 const fullyBlocked=findNetworkRoute(only,right,anchor('X',.1),anchor('Y',.9),{
   startDirection:1,excludedExits:[{junctionId:'J',exitIndex:3}],
 });
 assert.equal(fullyBlocked,null);
 assert.throws(()=>findNetworkRoute(S,J,anchor('A',0),anchor('C',1),
   {excludedExits:[{junctionId:'J1',exitIndex:-1}]}),/excluded exit/);

 // First-arrival direction is optional and may select a longer route.
 const directional=[{id:'early',links:[link('X',.3,0),link('Y',.1,1,1)]},
  {id:'late',links:[link('X',.6,0),link('Y',.8,1,2)]}];
 const unrestricted=findNetworkRoute(only,directional,anchor('X',.2),anchor('Y',.5),{startDirection:1});
 const plus=findNetworkRoute(only,directional,anchor('X',.2),anchor('Y',.5),{startDirection:1,goalDirection:1});
 const minus=findNetworkRoute(only,directional,anchor('X',.2),anchor('Y',.5),{startDirection:1,goalDirection:-1});
 assert.deepEqual(unrestricted,plus);near(plus.distance,5);near(minus.distance,7);
 assert.equal(minus.steps.at(-1).direction,-1);
 assert.equal(findNetworkRoute(only,[],anchor('X',.2),anchor('X',.5),{startDirection:1,goalDirection:-1}),null);
 assert.equal(findNetworkRoute(only,directional,anchor('Y',.5),anchor('Y',.5),{startDirection:1,goalDirection:-1}),null);
 assert.deepEqual(findNetworkRoute(only,directional,anchor('Y',.5),anchor('Y',.5),{startDirection:1,goalDirection:1}).steps,[]);
 assert.throws(()=>findNetworkRoute(only,directional,anchor('X',.2),anchor('Y',.5),{goalDirection:0}),/options/);

 // Exercise the real graph solver together with itinerary DP, not a mock
 // diagnosis table. Compare with exhaustive order/direction enumeration.
 {
  const {previewSplineItinerary:greedy,previewOptimizedSplineItinerary:opt}=
    require(path.join(tmp,'Core/SplineRouteItineraryMath.js'));
  const waypoint=(spline,progress,dwellSeconds=0)=>({spline,progress,dwellSeconds});
  // ItineraryAnchor is not a dwell-bearing ItineraryWaypoint.
  const startAnchor=(spline,progress)=>({spline,progress});
  const origin=startAnchor('X',.2);
  const network=[{...only[0],worldArc:[{progress:0,distance:0},{progress:1,distance:20}]},
   {...only[1],worldArc:[{progress:0,distance:0},{progress:1,distance:10}]}];
  const blocked=[{junctionId:'late',exitIndex:0}];
  // Independent route-step replay: validate the concrete path, rather than
  // trusting aggregate distance/cost or only comparing planner outputs.
  // These integration fixtures have linear world arcs by construction.
  function replay(route,splines,junctions,options,from,dir,to,arrival){
   let id=from.spline,progress=from.progress,distance=0,switches=0;
   const atGoal=()=>id===to.spline&&Math.abs(progress-to.progress)<1e-9;
   for(const step of route.steps){
    assert(!atGoal(),'A first-arrival route must terminate at the waypoint');
    near(step.fromProgress,progress);
    if(step.kind==='travel'){
     assert.equal(step.splineId,id);assert.equal(step.direction,dir);
     const s=splines.find(s=>s.id===id);assert(s);
     const seam=s.closed&&(dir===1?step.fromProgress===1&&step.toProgress===0:step.fromProgress===0&&step.toProgress===1);
     if(!seam)assert((step.toProgress-step.fromProgress)*dir>0);
     const length=options.costSpace==='world'?s.worldArc.at(-1).distance:s.length;
     const expected=seam?0:Math.abs(step.toProgress-step.fromProgress)*length;
     near(step.distance,expected);distance+=expected;
    }else{
     assert.equal(step.kind,'switch');
     assert.equal(step.fromSplineId,id);
     const j=junctions.find(j=>j.id===step.junctionId);assert(j);
     const entry=j.links.find(l=>l.linkIndex===step.entryIndex);
     const exit=j.links.find(l=>l.linkIndex===step.exitIndex);
     assert(entry&&exit&&entry!==exit);
     assert.equal(entry.splineId,id);near(entry.progress,progress);
     assert.equal(exit.splineId,step.toSplineId);near(exit.progress,step.toProgress);
     assert(!(options.excludedExits||[]).some(e=>e.junctionId===j.id&&e.exitIndex===exit.linkIndex));
     dir=exit.exitDirection===1?1:exit.exitDirection===2?-1:dir;
     assert.equal(step.direction,dir);assert.equal(step.distance,0);
     id=exit.splineId;switches++;
    }
    progress=step.toProgress;
   }
   assert(atGoal(),'Route must end at the requested spline/progress');
   if(arrival!==undefined)assert.equal(dir,arrival);
   near(route.distance,distance);assert.equal(route.switchCount,switches);
   near(route.cost,distance+switches*(options.transferPenalty||0));
  }
  function planner(splines,junctions,options){
   return (from,dir,to,arrival)=>{
    const route=findNetworkRoute(splines,junctions,anchor(from.spline,from.progress),
      anchor(to.spline,to.progress),{...options,startDirection:dir,goalDirection:arrival});
    if(route)replay(route,splines,junctions,options,from,dir,to,arrival);
    return {status:route?'reachable':'unreachable',message:route?'OK':'No route',route};
   };
  }
  const permute=xs=>xs.length?xs.flatMap((x,i)=>permute(xs.filter((_,j)=>j!==i)).map(t=>[x,...t])):[[]];
  function exhaustive(inspect,start,dir,points,startIndex,repeat,fixed){
   const ids=points.map((_,i)=>i).slice(startIndex);
   const orders=fixed?[ids]:repeat?permute(ids.slice(1)).map(t=>[ids[0],...t]):permute(ids);
   let best=null;
   for(const order of orders){
    const visits=repeat?[...order,order[0]]:order;
    function walk(i,from,d,first,cost,switches,distance){
     if(i===visits.length){
      if(!best||cost<best.cost||(cost===best.cost&&switches<best.switches)||
       (cost===best.cost&&switches===best.switches&&distance<best.distance))
       best={cost,switches,distance};
      return;
     }
     for(const arrival of [1,-1]){
      if(repeat&&i===visits.length-1&&arrival!==first)continue;
      const to=points[visits[i]],result=inspect(from,d,to,arrival);
      if(!result.route)continue;
      const r=result.route;
      walk(i+1,to,arrival,i===0?arrival:first,cost+r.cost,switches+r.switchCount,distance+r.distance);
     }
    }
    walk(0,start,dir,null,0,0,0);
   }
   return best;
  }
  function check(inspect,start,dir,points,startIndex,repeat,space,fixed){
   const expected=exhaustive(inspect,start,dir,points,startIndex,repeat,fixed);
   const p=opt(start,dir,points,startIndex,repeat,space,inspect,inspect,repeat,fixed);
   assert.equal(p.status,expected?'reachable':'unreachable');
   if(!expected)return p;
   near(p.preview.cost,expected.cost);near(p.preview.distance,expected.distance);
   assert.equal(p.preview.switchCount,expected.switches);
   assert.equal(p.preview.legs.length,points.length-startIndex+Number(repeat));
   assert.equal(p.preview.dwellSeconds,points.slice(startIndex).reduce((n,w)=>n+w.dwellSeconds,0));
   if(fixed)assert.deepEqual(p.order,points.map((_,i)=>i).slice(startIndex));
   if(repeat)assert.equal(p.preview.legs.at(-1).arrivalDirection,p.preview.legs[0].arrivalDirection);
   let from=start,d=dir;
   for(const leg of p.preview.legs){
    assert.deepEqual(leg.from,{spline:from.spline,progress:from.progress});
    assert.equal(leg.startDirection,d);
    const actual=inspect(from,d,leg.to,leg.arrivalDirection);
    assert.deepEqual(leg.route,actual.route);
    from=leg.to;d=leg.arrivalDirection;
   }
   return p;
  }
  const trap=[waypoint('Y',.5,2),waypoint('Y',.25,3)];
  for(const space of ['local','world']){
   const options={costSpace:space,excludedExits:blocked,transferPenalty:0};
   const inspect=planner(network,directional,options);
   const g=greedy(origin,1,trap,0,false,space,inspect);
   assert.equal(g.status,'unreachable');assert.equal(g.legs[0].arrivalDirection,1);
   const p=check(inspect,origin,1,trap,0,false,space,true);
   assert.equal(p.status,'reachable');assert.deepEqual(p.preview.legs.map(l=>l.arrivalDirection),[-1,-1]);
   near(p.preview.cost,space==='local'?9.5:13.5);
   assert.equal(p.preview.switchCount,1);
   const denied=planner(network,directional,{...options,excludedExits:[...blocked,{junctionId:'late',exitIndex:1}]});
   assert.equal(check(denied,origin,1,trap,0,false,space,true).status,'unreachable');
   const reversed=planner([...network].reverse(),[...directional].reverse().map(j=>({...j,links:[...j.links].reverse()})),options);
   assert.deepEqual(opt(origin,1,trap,0,false,space,reversed,reversed,false,true),p);
   for(const penalty of [0,2]){
    const query=planner(network,directional,{costSpace:space,transferPenalty:penalty});
    for(const dir of [1,-1])for(const fixed of [true,false]){
     const points=[waypoint('Y',.5,1),waypoint('X',.45,2),waypoint('Y',.25,3)];
     check(query,origin,dir,points,0,false,space,fixed);
     check(query,origin,dir,points,1,false,space,fixed);
     check(query,origin,dir,points,0,true,space,fixed);
    }
   }
  }
  // Closed seam and empty final return leg must preserve arrival direction;
  // repeat dwell is counted once. Exercise both directions and metric spaces.
  const ring=[{id:'ring',length:10,closed:true,worldArc:[{progress:0,distance:0},{progress:1,distance:30}]}];
  const ringStart=startAnchor('ring',.9),ringPoints=[waypoint('ring',.1,2),waypoint('ring',.7,4),waypoint('ring',.1,8)];
  for(const space of ['local','world'])for(const dir of [1,-1]){
   const inspect=planner(ring,[],{costSpace:space});
   const p=check(inspect,ringStart,dir,ringPoints,0,true,space,true);
   assert.equal(p.status,'reachable');assert.deepEqual(p.preview.legs.at(-1).route.steps,[]);
   assert(p.preview.legs.some(l=>l.route.steps.some(s=>s.kind==='travel'&&s.distance===0&&s.fromProgress!==s.toProgress)));
   assert.equal(p.preview.dwellSeconds,14);
  }
  // Exercise the maximum authored length with the actual network solver,
  // including empty legs and a nonempty closed-seam return.
  const long=Array.from({length:128},(_,i)=>waypoint('ring',i%4<2?.25:.75,1));
  const query=planner(ring,[],{costSpace:'world'});
  const p=opt(ringStart,1,long,0,true,'world',query,query,true,true);
  assert.equal(p.status,'reachable');assert.equal(p.preview.legs.length,129);
  assert.equal(p.preview.dwellSeconds,128);assert(p.plannerQueries<=4*129);
  assert.deepEqual(p.order,long.map((_,i)=>i));
  assert(p.preview.legs.slice(0,-1).some(l=>l.route.steps.length===0));
  assert(p.preview.legs.at(-1).route.steps.some(s=>s.kind==='travel'&&s.fromProgress===1&&s.toProgress===0));
 }
 console.log('NETWORK GRAPH PASS: shortest paths, direction, closed seam, deterministic ties, gap filtering, itinerary exhaustive oracle and route replay.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
