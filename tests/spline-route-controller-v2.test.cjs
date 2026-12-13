'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'spline-route-'));
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit','false','--outDir',dir],{stdio:'pipe'});
 class Component{constructor(){this.enabled=true;this.node={isValid:true,activeInHierarchy:true};}}
 class SplineContainer extends Component{constructor(){super();this.count=2;this.length=10;}distanceAtT(t){return t*t*10;}}
 class SplineAnimate extends Component{
  constructor(){super();this.currentSpline=new SplineContainer();this.currentProgress=0;this.travelDirection=1;this.routeCostSpace=0;this.inspections=[];this.junctionMode=0;this.routeDestination=null;this.routeDestinationProgress=0;this.stopOnRouteArrival=false;this.routeArrived=false;this.isPlaying=false;this.isWaitingForTraffic=false;this.commands=[];this.cancels=0;}
  inspectRouteTo(s,p,arrival){return this.inspectRouteFrom(this.currentSpline,this.currentProgress,this.travelDirection,s,p,arrival);}
  inspectRouteFrom(from,p,dir,s,goal,arrival){this.inspections.push([from,p,dir,s,goal]);const end=s.arrivalDirection||dir;return s.unreachable||s.requiredDirection&&dir!==s.requiredDirection||arrival!==undefined&&arrival!==(s.empty?dir:end)?{status:'unreachable',route:null,message:'No route'}:{status:'reachable',route:{steps:s.empty?[]:[{kind:'travel',direction:end,distance:5}],distance:s.empty?0:5,cost:s.empty?0:5.2,switchCount:s.empty?0:1},message:'OK'};}
  suspendRouteNavigation(){this.pause();this.isWaitingForTraffic=false;}
  setCurrentSpline(s,p,d){if(this.failPlacement){this.failPlacement=false;throw Error('injected formation placement failure');}this.currentSpline=s;this.currentProgress=p;this.travelDirection=d;}
  followRouteTo(s,p,stop,arrival){this.junctionMode=4;this.routeDestination=s;this.routeDestinationProgress=p;this.stopOnRouteArrival=stop;this.routeArrivalDirection=arrival??null;this.routeNavigationError='';this.routeArrived=false;this.commands.push(arrival===undefined?[s,p]:[s,p,arrival]);}
  play(){this.isPlaying=true;}pause(){this.isPlaying=false;}
  cancelRouteNavigation(){this.pause();this.routeDestination=null;this.junctionMode=0;this.routeArrivalDirection=null;this.routeArrived=false;this.cancels++;}
  arrive(){this.currentSpline=this.routeDestination;this.currentProgress=this.routeDestinationProgress;this.travelDirection=this.currentSpline.arrivalDirection||this.travelDirection;this.routeArrived=true;this.pause();}
 }
 const orig=Module._load;let editor=false;
 Module._load=function(name,parent,isMain){
  if(name==='cc')return {_decorator:{ccclass:()=>x=>x,menu:()=>x=>x,property:()=>{}},Component,Enum:x=>x};
  if(name==='cc/env')return {get EDITOR_NOT_IN_PREVIEW(){return editor;}};
  if(name==='../Core/SplineContainer')return {SplineContainer};
  if(name==='../Core/SplineHeadwayWorldArc')return {headwayWorldArc:s=>s.arc||[{progress:0,distance:0},{progress:1,distance:10}]};
  if(name==='./SplineAnimate')return {SplineAnimate,JunctionMode:{Off:0,ShortestRoute:4},RouteCostSpace:{Local:0,World:1}};
  return orig.call(this,name,parent,isMain);
 };
 try{
  const {SplineRouteController}=require(dir+'/Components/SplineRouteController.js');
  const f=new SplineAnimate(),a=new SplineContainer(),b=new SplineContainer();
  const w=(s,p=1,dwell=0,mode=0,distance=0)=>({spline:s,progress:p,dwellSeconds:dwell,positionMode:mode,distance});
  const r=new SplineRouteController();r.follower=f;r.waypoints=[w(a,.5,2),w(b,.5,0,2),w(a,0,0,1,3)];
  assert.equal(r.inspectWaypoint(0).status,'reachable');assert.equal(f.commands.length,0);
  r.onEnable();assert.equal(f.commands.length,0);r.lateUpdate(0);assert.equal(r.state,'traveling');assert.deepEqual(f.commands,[[a,.5]]);
  const competitor=new SplineRouteController();competitor.follower=f;competitor.waypoints=[w(b)];assert(!competitor.startRoute());assert.equal(f.cancels,0);
  f.isWaitingForTraffic=true;r.lateUpdate(1);assert(r.isWaitingForTraffic);f.isWaitingForTraffic=false;
  f.arrive();r.lateUpdate(100);assert.equal(r.state,'dwelling');assert.equal(r.dwellRemaining,2);assert.equal(r.completedWaypoints,1);
  r.lateUpdate(1);assert(r.pauseRoute());r.lateUpdate(20);assert.equal(r.dwellRemaining,1);assert(r.resumeRoute());r.lateUpdate(1);
  assert.deepEqual(f.commands[1],[b,.25]);assert.equal(r.waypointIndex,1);
  assert(r.pauseRoute());assert(!f.isPlaying);assert(r.resumeRoute());assert(f.isPlaying);
  f.arrive();r.lateUpdate(0);r.lateUpdate(0);assert.deepEqual(f.commands[2],[a,.3]);f.arrive();r.lateUpdate(0);r.lateUpdate(0);assert.equal(r.state,'completed');assert.equal(r.completedWaypoints,3);assert.equal(f.cancels,1);
  assert(competitor.startRoute());competitor.stopRoute();assert.equal(f.cancels,2);
  r.repeat=true;r.waypoints=[w(a),w(b)];assert(r.startRoute());r.waypoints[1].spline=null;f.arrive();r.lateUpdate(0);r.lateUpdate(0);assert.equal(f.routeDestination,b);f.arrive();r.lateUpdate(0);r.lateUpdate(0);assert.equal(f.routeDestination,a);assert.equal(r.completedWaypoints,2);
  f.followRouteTo(b,.4,true);r.lateUpdate(0);assert.equal(r.state,'failed');assert.equal(f.routeDestination,b);assert.equal(f.routeDestinationProgress,.4);assert(f.isPlaying);
  r.waypoints=[w(a),w(b)];assert(r.startRoute());b.unreachable=true;f.arrive();r.lateUpdate(0);r.lateUpdate(0);assert.equal(r.state,'failed');assert.match(r.lastError,/No route/);assert.equal(f.routeDestination,null);b.unreachable=false;
  assert(r.startRoute());f.pause();r.lateUpdate(0);assert.equal(r.state,'failed');assert.match(r.lastError,/stopped/);
  assert(r.startRoute());r.onDisable();assert.equal(r.state,'idle');assert.equal(f.routeDestination,null);
  r.waypoints=[w(a,0,0,1,11)];assert(!r.startRoute());assert.match(r.lastError,/Invalid route waypoint/);
  // Preview chains direction across legs, including empty routes and repeat return.
  const pf=new SplineAnimate(),pr=new SplineRouteController();pr.follower=pf;pr.repeat=true;pf.routeCostSpace=1;
  const c=new SplineContainer(),empty=new SplineContainer();c.arrivalDirection=-1;empty.empty=true;b.requiredDirection=-1;
  pr.waypoints=[w(c,.5,2),w(empty,.5,3),w(b,.7,4)];
  const report=pr.previewItinerary();assert.equal(report.status,'reachable');assert.equal(report.costSpace,'world');assert.equal(report.distance,15);assert.equal(report.switchCount,3);assert.equal(report.dwellSeconds,9);assert.equal(report.legs.length,4);
  assert.deepEqual(report.legs.map(l=>[l.startDirection,l.arrivalDirection]),[[1,-1],[-1,-1],[-1,-1],[-1,-1]]);assert(report.legs[3].repeatReturn);assert.equal(pf.commands.length,0);assert.equal(pf.currentProgress,0);
  b.requiredDirection=1;const bad=pr.previewItinerary();assert.equal(bad.status,'unreachable');assert.equal(bad.legs[3].status,'unchecked');assert.equal(bad.distance,5);
  pr.requireReachableItinerary=true;assert(!pr.startRoute());assert.equal(pf.commands.length,0);pr.requireReachableItinerary=false;b.requiredDirection=undefined;
  pr.repeat=false;pr.waypoints=[w(c),w(b)];pr.maxRouteRetries=2;pr.retryDelay=.5;c.unreachable=true;
  assert(pr.startRoute());assert.equal(pr.state,'retrying');assert(!pf.isPlaying);assert.equal(pr.routeRetryCount,0);
  pr.lateUpdate(.25);assert.equal(pr.routeRetryRemaining,.25);assert(pr.pauseRoute());pr.lateUpdate(10);assert.equal(pr.routeRetryRemaining,.25);assert(pr.resumeRoute());
  pr.lateUpdate(.25);assert.equal(pr.routeRetryCount,1);assert.equal(pr.state,'retrying');c.unreachable=false;pr.lateUpdate(.5);assert.equal(pr.routeRetryCount,2);assert.equal(pr.state,'traveling');
  pf.isWaitingForTraffic=true;const commands=pf.commands.length;assert(!pr.replanCurrentWaypoint());pr.lateUpdate(100);assert.equal(pf.commands.length,commands);pf.isWaitingForTraffic=false;assert(pr.replanCurrentWaypoint());
  pf.arrive();pr.lateUpdate(0);b.unreachable=true;pr.lateUpdate(0);assert.equal(pr.state,'retrying');assert.equal(pr.routeRetryCount,0);pr.lateUpdate(100);assert.equal(pr.routeRetryCount,1);pr.lateUpdate(100);assert.equal(pr.state,'failed');assert.match(pr.lastError,/No route/);assert.equal(pf.routeDestination,null);
  b.unreachable=false;assert(pr.startRoute());pf.pause();pr.lateUpdate(0);assert.equal(pr.state,'retrying');pr.lateUpdate(.5);assert.equal(pr.state,'traveling');assert(pf.isPlaying);pr.stopRoute();

  // Lane state must propagate across every preview leg, including an
  // empty leg, and distinguish DP states at the same waypoint/direction.
  {
   const {previewSplineItinerary:greedy,previewOptimizedSplineItinerary:opt}=require(dir+'/Core/SplineRouteItineraryMath.js');
   const lane=(id)=>({laneId:id,laneCount:3,laneWidth:4});
   const start={spline:99,progress:0,lane:lane(0)};
   const rows=[1,2,3].map(spline=>({spline,progress:.5,dwellSeconds:0}));
   const no={status:'unreachable',message:'blocked',route:null};
   const ok=(id,cost=1,dir=1)=>({status:'reachable',message:'OK',route:{steps:cost?[{kind:'travel',direction:dir,distance:cost}]:[],cost,distance:cost,switchCount:0,arrivalLane:lane(id)}});
   const inspect=(from,dir,to)=>{
    const id=from.lane?.laneId;
    if(from.spline===99&&to.spline===1)return ok(1);
    if(from.spline===1&&to.spline===2&&id===1)return ok(1,0);
    if(from.spline===2&&to.spline===3&&id===1)return ok(2);
    return no;
   };
   const seq=greedy(start,1,rows,0,false,'local',inspect);
   assert.equal(seq.status,'reachable');assert.deepEqual(seq.legs.map(l=>l.from.lane.laneId),[0,1,1]);
   assert.equal(seq.legs[2].route.arrivalLane.laneId,2);
   seq.legs[0].route.arrivalLane.laneId=99;assert.equal(seq.legs[1].from.lane.laneId,1);
   assert.equal(greedy(start,1,rows,0,false,'local',()=>({status:'reachable',message:'bad',route:{steps:[],cost:0,distance:0,switchCount:0}})).status,'invalid');
   const ordered=opt(start,1,rows,0,false,'local',inspect);
   assert.equal(ordered.status,'reachable');assert.deepEqual(ordered.order,[0,1,2]);
   assert.deepEqual(ordered.preview.legs.map(l=>l.from.lane.laneId),[0,1,1]);
   // Same first arrival direction, different returning layout: closure fails.
   const repeat=(from,dir,to,arrival)=>arrival===-1?no:ok(from.spline===99?1:2);
   assert.equal(opt(start,1,rows.slice(0,1),0,true,'local',repeat,repeat,true).status,'unreachable');
   const laneFollower=new SplineAnimate(),controller=new SplineRouteController();
   controller.follower=laneFollower;controller.waypoints=[w(a),w(b)];
   laneFollower.routeLaneState=()=>lane(0);
   laneFollower.inspectRouteFrom=(from,p,dir,to,q,arrival,seed)=>to===a&&seed?.laneId===0?ok(1):to===b&&seed?.laneId===1?ok(2):no;
   assert.equal(controller.previewItinerary().status,'reachable');
   assert.deepEqual(controller.previewOptimizedItinerary().order,[0,1]);
  }
  // Optimized order is read-only and carries arrival direction. Compare
  // the subset DP against an independent exhaustive permutation oracle.
  {
   const {previewOptimizedSplineItinerary:opt}=require(dir+'/Core/SplineRouteItineraryMath.js');
   const anchor=id=>({spline:id,progress:.5}),waypoints=Array.from({length:5},(_,i)=>({...anchor(i+1),dwellSeconds:i+1}));
   const diagnose=(from,dir,to)=>{
    const a=from.spline,b=to.spline;
    if((a*3+b+dir+9)%7===0)return {status:'unreachable',message:'blocked',route:null};
    const cost=1+(a*11+b*7+dir+20)%13,end=(a+b)%3===0?-dir:dir;
    return {status:'reachable',message:'OK',route:{steps:[{kind:'travel',direction:end,distance:cost}],
      cost,distance:cost,switchCount:0}};
   };
   const permute=xs=>xs.length?xs.flatMap((x,i)=>permute(xs.filter((_,j)=>i!==j)).map(t=>[x,...t])):[[]];
   for(const repeat of [false,true])for(const direction of [1,-1]){
    const orders=repeat?permute([1,2,3,4]).map(x=>[0,...x]):permute([0,1,2,3,4]);
    const valid=[];
    for(const order of orders){
     let from=anchor(99),dir=direction,cost=0,ok=true;
     for(const i of repeat?[...order,0]:order){
      const to=waypoints[i],d=diagnose(from,dir,to);
      if(d.status!=='reachable'){ok=false;break;}
      cost+=d.route.cost;dir=d.route.steps.at(-1).direction;from=to;
     }
     if(ok)valid.push({order,cost});
    }
    valid.sort((a,b)=>a.cost-b.cost||a.order.join('').localeCompare(b.order.join('')));
    const r=opt(anchor(99),direction,waypoints,0,repeat,'world',diagnose);
    assert.equal(r.status,valid.length?'reachable':'unreachable');
    if(valid.length){
     assert.deepEqual(r.order,valid[0].order);assert.equal(r.preview.cost,valid[0].cost);
     assert.equal(r.preview.dwellSeconds,15);assert.equal(r.preview.legs.length,repeat?6:5);
     assert.equal(r.preview.legs.at(-1).repeatReturn,repeat);assert.equal(r.fixedFirst,repeat);
    }
    assert(r.plannerQueries<=5+2*5*5);
   }
   const empty=(from,dir,to)=>({status:'reachable',message:'OK',route:{steps:[],distance:0,cost:0,switchCount:0}});
   const suffix=opt(anchor(99),-1,waypoints,2,false,'local',empty);
   assert.deepEqual(suffix.order,[2,3,4]);assert(suffix.preview.legs.every(l=>l.arrivalDirection===-1));
   assert.throws(()=>opt(anchor(99),1,waypoints,2,true,'local',empty),/start index 0/);
   assert.throws(()=>opt(anchor(99),1,Array(9).fill(waypoints[0]),0,false,'local',empty),/at most 8/);
   const max=opt(anchor(99),1,Array.from({length:8},(_,i)=>({...anchor(i+1),dwellSeconds:0})),0,false,'local',empty);
   assert.deepEqual(max.order,[0,1,2,3,4,5,6,7]);assert(max.plannerQueries<=136);assert(max.visitedStates<=2048);
   const failed=opt(anchor(99),1,waypoints,0,false,'local',()=>({status:'unreachable',message:'blocked',route:null}));
   assert.equal(failed.status,'unreachable');assert.equal(failed.preview,null);
   const invalid=opt(anchor(99),1,waypoints,0,false,'local',()=>({status:'invalid',message:'invalid topology',route:null}));
   assert.equal(invalid.status,'invalid');assert.match(invalid.message,/invalid topology/);
   const malformed=opt(anchor(99),1,waypoints,0,false,'local',()=>({status:'reachable',message:'bad',route:{steps:[],distance:0,cost:NaN,switchCount:0}}));
   assert.equal(malformed.status,'invalid');

   // A longer first leg arrives with the direction required by the next
   // waypoint. The other permutation is impossible.
   const pair=[{...anchor(1),dwellSeconds:1},{...anchor(2),dwellSeconds:2}];
   const noRoute={status:'unreachable',message:'blocked',route:null};
   const route=(cost,end)=>({status:'reachable',message:'OK',route:{steps:[{kind:'travel',direction:end,distance:cost}],distance:cost,cost,switchCount:0}});
   const constrained=(from,dir,to,arrival)=>{
    if(from.spline===99&&to.spline===1)return route(arrival===1?1:3,arrival);
    if(from.spline===1&&to.spline===2&&dir===-1&&arrival===-1)return route(2,-1);
    return noRoute;
   };
   const greedy=(from,dir,to)=>constrained(from,dir,to,1);
   assert.equal(opt(anchor(99),1,pair,0,false,'local',greedy).status,'unreachable');
   const improved=opt(anchor(99),1,pair,0,false,'local',greedy,constrained);
   assert.equal(improved.status,'reachable');assert.deepEqual(improved.order,[0,1]);
   assert.equal(improved.preview.cost,5);assert(improved.alternativeArrivalDirections);
   assert.deepEqual(improved.preview.legs.map(l=>l.arrivalDirection),[-1,-1]);
   const wrong=opt(anchor(99),1,pair,0,false,'local',greedy,()=>route(1,1));
   assert.equal(wrong.status,'invalid');assert.match(wrong.message,/wrong itinerary arrival/);
   // Exhaustive order AND direction oracle for both repeat and open.
   const both=(from,dir,to,arrival)=>{
    const a=from.spline,b=to.spline;
    if((a*3+b+dir+arrival+12)%7===0)return noRoute;
    return route(1+(a*11+b*7+dir+arrival+22)%13,arrival);
   };
   for(const repeat of [false,true]){
    const valid=[];
    for(const order of repeat?permute([1,2,3,4]).map(x=>[0,...x]):permute([0,1,2,3,4])){
     const sequence=repeat?[...order,0]:order;
     for(let mask=0;mask<1<<sequence.length;mask++){
      let from=anchor(99),dir=1,cost=0,ok=true;
      const arrivals=[];
      for(let j=0;j<sequence.length;j++){
       const to=waypoints[sequence[j]],arrival=mask&(1<<j)?-1:1,d=both(from,dir,to,arrival);
       if(d.status!=='reachable'){ok=false;break;}
       cost+=d.route.cost;arrivals.push(arrival);from=to;dir=arrival;
      }
      if(ok)valid.push({order,cost,arrivals});
     }
    }
    valid.sort((a,b)=>a.cost-b.cost||a.order.join('').localeCompare(b.order.join(''))||
     a.arrivals.reduce((v,x,i)=>v||b.arrivals[i]-x,0));
    const actual=opt(anchor(99),1,waypoints,0,repeat,'world',greedy,both);
    assert.equal(actual.status,'reachable');assert.equal(actual.preview.cost,valid[0].cost);
    assert.deepEqual(actual.order,valid[0].order);
    assert.deepEqual(actual.preview.legs.map(l=>l.arrivalDirection),valid[0].arrivals);
    assert(actual.plannerQueries<=2*(5+2*5*5));
   }

   // Closure must retain first arrival direction as an independent DP
   // state: a cheaper prefix may merge into the same later state but
   // cannot return to its own initial arrival direction.
   const closurePoints=[{...anchor(1),dwellSeconds:2},{...anchor(2),dwellSeconds:3}];
   const cycleLeg=(from,dir,to,arrival)=>{
    if(from.spline===99&&to.spline===1)return route(arrival===1?1:4,arrival);
    if(from.spline===1&&to.spline===2&&arrival===1)return route(2,1);
    if(from.spline===2&&to.spline===1&&arrival===-1)return route(3,-1);
    return noRoute;
   };
   const unclosed=opt(anchor(99),1,closurePoints,0,true,'local',greedy,cycleLeg);
   assert.equal(unclosed.preview.cost,6);assert.equal(unclosed.preview.legs[0].arrivalDirection,1);
   assert.equal(unclosed.preview.legs[2].arrivalDirection,-1);
   const closed=opt(anchor(99),1,closurePoints,0,true,'local',greedy,cycleLeg,true);
   assert.equal(closed.status,'reachable');assert(closed.requiresCycleClosure);assert.equal(closed.preview.cost,9);
   assert.deepEqual(closed.preview.legs.map(l=>l.arrivalDirection),[-1,1,-1]);assert.equal(closed.preview.dwellSeconds,5);
   const noClosure=(from,dir,to,arrival)=>from.spline===99&&arrival===-1?noRoute:cycleLeg(from,dir,to,arrival);
   assert.equal(opt(anchor(99),1,closurePoints,0,true,'local',greedy,noClosure,true).status,'unreachable');
   assert.throws(()=>opt(anchor(99),1,closurePoints,0,false,'local',greedy,cycleLeg,true),/Cycle closure/);
   assert.throws(()=>opt(anchor(99),1,closurePoints,0,true,'local',greedy,undefined,true),/Cycle closure/);
   // Fixed-order direction DP must match a separate exhaustive oracle;
   // a cheaper reorder is never selected and closure uses the first direction.
   for(const repeat of [false,true])for(const startIndex of repeat?[0]:[0,2,4])for(const initial of [1,-1]){
    const order=waypoints.map((_,i)=>i).slice(startIndex),sequence=repeat?[...order,0]:order,valid=[];
    for(let mask=0;mask<1<<sequence.length;mask++){
     const arrivals=sequence.map((_,i)=>mask&(1<<i)?-1:1);
     if(repeat&&arrivals[0]!==arrivals.at(-1))continue;
     let from=anchor(99),dir=initial,cost=0,ok=true;
     for(const [j,i] of sequence.entries()){
      const to=waypoints[i],d=both(from,dir,to,arrivals[j]);
      if(d.status!=='reachable'){ok=false;break;}
      cost+=d.route.cost;dir=arrivals[j];from=to;
     }
     if(ok)valid.push({cost,arrivals});
    }
    valid.sort((a,b)=>a.cost-b.cost||a.arrivals.reduce((v,x,i)=>v||b.arrivals[i]-x,0));
    const actual=opt(anchor(99),initial,waypoints,startIndex,repeat,'world',greedy,both,repeat,true);
    assert.equal(actual.status,valid.length?'reachable':'unreachable');assert.equal(actual.preservesAuthoredOrder,true);
    if(valid.length){
     assert.deepEqual(actual.order,order);assert.equal(actual.preview.cost,valid[0].cost);
     assert.deepEqual(actual.preview.legs.map(l=>l.arrivalDirection),valid[0].arrivals);
     assert.equal(actual.preview.dwellSeconds,order.reduce((n,i)=>n+waypoints[i].dwellSeconds,0));
    }
    assert(actual.plannerQueries<=2+4*sequence.length);assert(actual.visitedStates<=4*order.length);
   }
   // 128 entries, including indices beyond the 32-bit subset mask width.
   const many=Array.from({length:128},(_,i)=>({...anchor(i+1),dwellSeconds:1}));
   for(const repeat of [false,true]){
    const max=opt(anchor(999),-1,many,0,repeat,'local',greedy,(from,dir,to,arrival)=>route(1,arrival),repeat,true);
    assert.equal(max.status,'reachable');assert.deepEqual(max.order,many.map((_,i)=>i));
    assert.equal(max.preview.cost,128+Number(repeat));assert.equal(max.preview.dwellSeconds,128);
    assert(max.preview.legs.every(l=>l.arrivalDirection===1));
    assert(max.plannerQueries<=514);assert(max.visitedStates<=512);
   }
   const fixed=opt(anchor(99),1,pair,0,false,'local',greedy,constrained,false,true);
   assert.equal(fixed.status,'reachable');assert.equal(fixed.preview.cost,5);
   assert.deepEqual(fixed.preview.legs.map(l=>l.arrivalDirection),[-1,-1]);
   const fixedCycle=opt(anchor(99),1,closurePoints,0,true,'local',greedy,cycleLeg,true,true);
   assert.equal(fixedCycle.preview.cost,9);assert.deepEqual(fixedCycle.preview.legs.map(l=>l.arrivalDirection),[-1,1,-1]);
   assert.throws(()=>opt(anchor(99),1,pair,0,false,'local',greedy,undefined,false,true),/directional leg queries/);
   const emptyDirectional=(from,dir,to,arrival)=>dir===arrival?empty(from,dir,to):noRoute;
   const emptyFixed=opt(anchor(99),-1,pair,0,true,'local',empty,emptyDirectional,true,true);
   assert(emptyFixed.preview.legs.every(l=>l.arrivalDirection===-1));assert.equal(emptyFixed.preview.cost,0);
   // Independent exhaustive cycle oracle: optimize order AND all arrival
   // directions, with the return direction forced to match the first.
   const cycles=[];
   for(const order of permute([1,2,3,4]).map(x=>[0,...x])){
    for(let mask=0;mask<1<<order.length;mask++){
     let from=anchor(99),dir=1,cost=0,ok=true;
     const arrivals=order.map((_,i)=>mask&(1<<i)?-1:1);arrivals.push(arrivals[0]);
     for(let j=0;j<arrivals.length;j++){
      const to=waypoints[j===order.length?0:order[j]],d=both(from,dir,to,arrivals[j]);
      if(d.status!=='reachable'){ok=false;break;}
      cost+=d.route.cost;from=to;dir=arrivals[j];
     }
     if(ok)cycles.push({order,cost,arrivals});
    }
   }
   cycles.sort((a,b)=>a.cost-b.cost||a.order.join('').localeCompare(b.order.join(''))||
     a.arrivals.reduce((v,x,i)=>v||b.arrivals[i]-x,0));
   const bestCycle=opt(anchor(99),1,waypoints,0,true,'world',greedy,both,true);
   assert.equal(bestCycle.status,cycles.length?'reachable':'unreachable');
   if(cycles.length){
    assert.equal(bestCycle.preview.cost,cycles[0].cost);assert.deepEqual(bestCycle.order,cycles[0].order);
    assert.deepEqual(bestCycle.preview.legs.map(l=>l.arrivalDirection),cycles[0].arrivals);
   }
   assert(bestCycle.plannerQueries<=2*(5+2*5*5));
   // Greedy authored sequence is unreachable but another order works.
   const f=new SplineAnimate(),c=new SplineRouteController(),first=new SplineContainer(),second=new SplineContainer();
   first.requiredDirection=-1;second.arrivalDirection=-1;c.follower=f;c.waypoints=[w(first),w(second)];
   assert.equal(c.previewItinerary().status,'unreachable');
   const recommendation=c.previewOptimizedItinerary();
   assert.equal(recommendation.status,'reachable');assert.deepEqual(recommendation.order,[1,0]);
   assert.deepEqual(c.waypoints.map(x=>x.spline),[first,second]);assert.equal(f.commands.length,0);assert.equal(c.state,'idle');
  }

  // Authored fixed-order comparison uses the hypothetical source, not
  // the live anchor; a bounded guide token is separate from Apply.
  {
   const f=new SplineAnimate(),r=new SplineRouteController(),source=new SplineContainer(),first=new SplineContainer(),second=new SplineContainer();
   f.spline=source;r.follower=f;r.gizmoPreviewProgress=.25;r.gizmoReverse=true;
   first.arrivalDirection=-1;second.arrivalDirection=1;
   const rows=Array.from({length:128},(_,i)=>w(i%2?second:first,.5,1));
   r.waypoints=rows;r.repeat=true;
   assert.throws(()=>r.compareAuthoredFixedOrderItinerary(),/Edit Mode/);
   editor=true;
   const p=r.compareAuthoredFixedOrderItinerary();
   assert.equal(p.waypointCount,128);assert.equal(p.repeat,true);assert.equal(p.startDirection,-1);
   assert.equal(p.greedy.status,'reachable');assert.equal(p.optimized.status,'reachable');
   assert.equal(p.optimized.preview.legs.length,129);assert.equal(p.optimized.preview.dwellSeconds,128);
   assert.equal(p.optimized.preservesAuthoredOrder,true);assert.equal(p.optimized.requiresCycleClosure,true);
   assert(f.inspections.some(x=>x[0]===source&&x[1]===.25&&x[2]===-1));
   assert.equal(r.waypoints,rows);assert.equal(f.commands.length,0);assert.equal(r.state,'idle');
   assert.deepEqual(p.guide,{token:p.guide.token,page:0,pageCount:17,firstLeg:0,lastLeg:7,legCount:129});
   const beforeQueries=f.inspections.length,firstPage=r.previewSelectedItineraryGuide();
   assert.equal(f.inspections.length-beforeQueries,8);
   assert.deepEqual(firstPage.legs.map(l=>l.waypointIndex),[0,1,2,3,4,5,6,7]);
   const pageQueries=f.inspections.length;
   assert.equal(r.selectAuthoredFixedOrderGuide(p.guide.token,15).firstLeg,120);
   assert.equal(f.inspections.length-pageQueries,8);
   const lastQueries=f.inspections.length;
   assert.deepEqual(r.selectAuthoredFixedOrderGuide(p.guide.token,16),{...p.guide,page:16,firstLeg:128,lastLeg:128});
   const returnPage=r.previewSelectedItineraryGuide();
   assert.equal(f.inspections.length-lastQueries,2);
   assert.equal(returnPage.legs.length,1);assert.equal(returnPage.legs[0].repeatReturn,true);assert.equal(returnPage.legs[0].waypointIndex,0);
   assert.equal(r.applyAuthoredWaypointOrder(p.guide.token).status,'rejected');
   assert.throws(()=>r.selectAuthoredFixedOrderGuide(p.guide.token,17),/page/);
   assert.throws(()=>r.selectAuthoredFixedOrderGuide(p.guide.token+1,0),/stale/);
   // A changed visible route suppresses drawing, without rerunning DP.
   first.unreachable=true;
   assert.throws(()=>r.previewSelectedItineraryGuide(),/stale/);
   assert.throws(()=>r.selectAuthoredFixedOrderGuide(p.guide.token,0),/stale/);
   first.unreachable=false;
   r.gizmoReverse=false;assert.throws(()=>r.previewSelectedItineraryGuide(),/stale/);r.gizmoReverse=true;
   // Consumer mutations cannot corrupt the saved step or anchor data.
   p.optimized.preview.legs[128].route.steps[0].distance=999;
   assert.equal(r.previewSelectedItineraryGuide().legs[0].route.steps[0].distance,5);
   r.clearAuthoredWaypointOrder();assert.throws(()=>r.previewSelectedItineraryGuide(),/1–8/);
   assert.throws(()=>r.selectAuthoredFixedOrderGuide(p.guide.token,0),/stale/);
   r.waypoints=rows.slice(0,2);const token=r.prepareAuthoredWaypointOrder().token;
   r.compareAuthoredFixedOrderItinerary();assert.equal(r.applyAuthoredWaypointOrder(token).status,'rejected');
   first.unreachable=true;const blocked=r.compareAuthoredFixedOrderItinerary();
   assert.equal(blocked.greedy.status,'unreachable');assert.equal(blocked.greedy.legs[1].status,'unchecked');
   assert.equal(blocked.optimized.status,'unreachable');assert.equal(blocked.optimized.preview,null);
   first.unreachable=false;
   const inspect=f.inspectRouteFrom.bind(f);
   f.inspectRouteFrom=(...args)=>{r.gizmoPreviewProgress=.3;return inspect(...args);};
   assert.throws(()=>r.compareAuthoredFixedOrderItinerary(),/configuration changed/);
   editor=false;
  }
  // Runtime recommendation is one-use, controller-local and revalidated.
  {
   const f=new SplineAnimate(),r=new SplineRouteController(),first=new SplineContainer(),second=new SplineContainer();
   first.requiredDirection=-1;second.arrivalDirection=-1;r.follower=f;
   const rowA=w(first,.4,2),rowB=w(second,.7,3),original=[rowA,rowB];r.waypoints=original;
   const readonly=r.previewOptimizedItinerary();
   assert.deepEqual(readonly.order,[1,0]);assert.equal(r.applyOptimizedWaypointOrder(readonly).status,'rejected');
   const p=r.prepareOptimizedWaypointOrder();
   assert.equal(p.status,'reachable');assert.equal(r.waypoints,original);
   const foreign=new SplineRouteController();foreign.follower=f;foreign.waypoints=original;
   assert.equal(foreign.applyOptimizedWaypointOrder(p).status,'rejected');
   p.order.reverse();assert.equal(r.applyOptimizedWaypointOrder(p).status,'rejected');assert.equal(r.waypoints,original);
   const stale=r.prepareOptimizedWaypointOrder();rowA.dwellSeconds=4;
   assert.equal(r.applyOptimizedWaypointOrder(stale).status,'rejected');rowA.dwellSeconds=2;
   const moved=r.prepareOptimizedWaypointOrder();f.currentProgress=.1;
   assert.equal(r.applyOptimizedWaypointOrder(moved).status,'rejected');f.currentProgress=0;
   const topology=r.prepareOptimizedWaypointOrder();second.unreachable=true;
   assert.equal(r.applyOptimizedWaypointOrder(topology).status,'rejected');second.unreachable=false;
   const policy=r.prepareOptimizedWaypointOrder();f.routeCostSpace=1;
   assert.equal(r.applyOptimizedWaypointOrder(policy).status,'rejected');f.routeCostSpace=0;
   const playing=r.prepareOptimizedWaypointOrder();f.play();
   assert.equal(r.applyOptimizedWaypointOrder(playing).status,'rejected');f.pause();
   const waiting=r.prepareOptimizedWaypointOrder();f.isWaitingForTraffic=true;
   assert.equal(r.applyOptimizedWaypointOrder(waiting).status,'rejected');f.isWaitingForTraffic=false;
   const older=r.prepareOptimizedWaypointOrder(),latest=r.prepareOptimizedWaypointOrder();
   assert.equal(r.applyOptimizedWaypointOrder(older).status,'rejected');
   const applied=r.applyOptimizedWaypointOrder(latest);assert.equal(applied.status,'applied');
   assert.deepEqual(applied.order,[1,0]);assert.deepEqual(r.waypoints,[rowB,rowA]);
   assert.equal(r.waypoints[0],rowB);assert.equal(r.waypoints[1],rowA);assert.deepEqual(original,[rowA,rowB]);
   assert.equal(f.commands.length,0);assert.equal(f.cancels,0);assert.equal(r.state,'idle');
   assert.equal(r.applyOptimizedWaypointOrder(latest).status,'rejected');
   const unchanged=r.prepareOptimizedWaypointOrder(),same=r.waypoints;
   assert.equal(r.applyOptimizedWaypointOrder(unchanged).status,'unchanged');assert.equal(r.waypoints,same);
   const directional=r.previewOptimizedItinerary(0,true);
   assert.equal(r.applyOptimizedWaypointOrder(directional).status,'rejected');
   const pending=r.prepareOptimizedWaypointOrder();r.onEnable();
   assert.equal(r.applyOptimizedWaypointOrder(pending).status,'rejected');
   assert.throws(()=>r.prepareOptimizedWaypointOrder(),/idle runtime/);r.stopRoute();
   const start=r.prepareOptimizedWaypointOrder();assert(r.startRoute());
   assert.equal(r.applyOptimizedWaypointOrder(start).status,'rejected');
   assert.throws(()=>r.prepareOptimizedWaypointOrder(),/idle runtime/);r.stopRoute();
   editor=true;assert.throws(()=>r.prepareOptimizedWaypointOrder(),/idle runtime/);editor=false;
   const prefix=w(new SplineContainer(),.2,1);r.waypoints=[prefix,rowA,rowB];
   const suffix=r.prepareOptimizedWaypointOrder(1);assert.deepEqual(suffix.order,[2,1]);
   assert.equal(r.applyOptimizedWaypointOrder(suffix).status,'applied');assert.deepEqual(r.waypoints,[prefix,rowB,rowA]);
  }
  // An externally constrained command with the same destination is not
  // owned by the ordinary itinerary controller.
  {
   const f=new SplineAnimate(),r=new SplineRouteController();r.follower=f;r.waypoints=[w(a)];
   assert(r.startRoute());f.routeArrivalDirection=-1;r.lateUpdate(0);
   assert.equal(r.state,'failed');assert.equal(f.cancels,0);assert.equal(f.routeDestination,a);
  }

  // Explicit one-pass directional execution keeps authored indices and
  // direction constraints across retry, dwell, pause and traffic waits.
  {
   const f=new SplineAnimate(),r=new SplineRouteController(),first=new SplineContainer(),second=new SplineContainer();
   first.requiredDirection=-1;second.arrivalDirection=-1;r.follower=f;
   const original=[w(first,.4,1),w(second,.7,2)];r.waypoints=original;r.maxRouteRetries=2;r.retryDelay=.5;
   r.repeat=true;assert.throws(()=>r.prepareDirectionalItinerary(1),/start index 0/);r.repeat=false;
   const p=r.prepareDirectionalItinerary();assert.deepEqual(p.order,[1,0]);
   assert.equal(r.applyOptimizedWaypointOrder(p).status,'rejected');assert.equal(f.commands.length,0);
   const ordinary=r.prepareOptimizedWaypointOrder();
   assert.equal(r.startPreparedDirectionalItinerary(ordinary).status,'rejected');
   const stale=r.prepareDirectionalItinerary();first.unreachable=true;
   assert.equal(r.startPreparedDirectionalItinerary(stale).status,'rejected');first.unreachable=false;
   const changed=r.prepareDirectionalItinerary();r.retryDelay=1;
   assert.equal(r.startPreparedDirectionalItinerary(changed).status,'rejected');r.retryDelay=.5;
   const p2=r.prepareDirectionalItinerary();assert.equal(r.startPreparedDirectionalItinerary(p2).status,'started');
   assert.equal(r.waypoints,original);assert.deepEqual(r.directionalExecutionOrder,[1,0]);
   assert.equal(r.waypointIndex,1);assert.equal(r.waypointArrivalDirection,-1);assert.deepEqual(f.commands,[[second,.7,-1]]);
   assert.equal(r.startPreparedDirectionalItinerary(p2).status,'rejected');
   f.isWaitingForTraffic=true;assert(!r.replanCurrentWaypoint());r.lateUpdate(5);
   assert.equal(r.state,'traveling');assert.equal(f.commands.length,1);f.isWaitingForTraffic=false;
   assert(r.pauseRoute());assert(r.resumeRoute());
   f.arrive();r.lateUpdate(0);assert.equal(r.completedWaypoints,1);assert.equal(r.dwellRemaining,2);
   first.unreachable=true;r.lateUpdate(2);assert.equal(r.state,'retrying');assert.equal(r.waypointIndex,0);
   assert.equal(f.routeArrivalDirection,-1);assert.equal(r.routeRetryCount,0);
   first.unreachable=false;r.lateUpdate(.5);assert.equal(r.state,'traveling');assert.equal(r.routeRetryCount,1);
   assert.deepEqual(f.commands.at(-1),[first,.4,-1]);
   f.arrive();r.lateUpdate(0);r.lateUpdate(1);assert.equal(r.state,'completed');assert.equal(r.completedWaypoints,2);
   assert.equal(f.routeArrivalDirection,null);assert.equal(r.waypoints,original);r.stopRoute();
   assert.equal(r.directionalExecutionOrder,null);
   f.currentProgress=0;f.travelDirection=1;
   const bad=r.prepareDirectionalItinerary();assert.equal(r.startPreparedDirectionalItinerary(bad).status,'started');
   f.arrive();f.travelDirection=1;r.lateUpdate(0);assert.equal(r.state,'failed');assert.match(r.lastError,/arrival mismatch/);
   assert.equal(r.completedWaypoints,0);r.stopRoute();
   const external=r.prepareDirectionalItinerary();assert.equal(r.startPreparedDirectionalItinerary(external).status,'started');
   f.followRouteTo(f.routeDestination,f.routeDestinationProgress,true);const cancels=f.cancels;
   r.lateUpdate(0);assert.equal(r.state,'failed');assert.equal(f.cancels,cancels);
   assert(f.isPlaying);f.cancelRouteNavigation();r.stopRoute();
   const dwell=r.prepareDirectionalItinerary();assert.equal(r.startPreparedDirectionalItinerary(dwell).status,'started');
   f.arrive();r.lateUpdate(0);f.currentProgress=.1;r.lateUpdate(0);
   assert.equal(r.state,'failed');assert.match(r.lastError,/during dwell/);r.stopRoute();
   assert(r.startRoute(1));assert.equal(r.waypointIndex,1);assert.equal(r.waypointArrivalDirection,null);r.stopRoute();
  }

  // Scalar telemetry must not query routes, scan authored rows or sample
  // geometry. Partial first passes differ from full subsequent repeat passes.
  {
   const f=new SplineAnimate(),r=new SplineRouteController();r.follower=f;
   r.waypoints=[w(a,.1,0),w(b,.4,2),w(a,.8,1)];r.repeat=true;r.maxRouteRetries=1;r.retryDelay=.5;
   let q=r.getItineraryTelemetry();assert.equal(q.state,'idle');assert.equal(q.phase,null);
   assert.equal(q.committedWaypointCount,0);assert.equal(q.remainingArrivalsThisPass,null);
   r.onEnable();assert(r.getItineraryTelemetry().pendingStart);
   assert(r.startRoute(1));q=r.getItineraryTelemetry();
   assert.equal(q.firstPassWaypointCount,2);assert.equal(q.committedWaypointCount,3);
   assert.equal(q.executionIndex,1);assert.equal(q.authoredWaypointIndex,1);assert.equal(q.targetProgress,.4);
   assert.equal(q.remainingArrivalsThisPass,2);assert.equal(q.completedArrivals,0);assert.equal(q.arrivalCompletedPasses,0);
   assert(q.ownsActiveCommand);assert(q.followerPlaying);assert.equal(q.travelDirection,1);
   f.isWaitingForTraffic=true;const reads=f.inspections.length,commands=f.commands.length;
   const authored=r.waypoints;r.waypoints=new Proxy([],{get(){throw Error('telemetry read authored rows');}});
   Object.defineProperty(f,'currentProgress',{configurable:true,get(){throw Error('telemetry sampled pose');}});
   for(let i=0;i<1024;i++){const sample=r.getItineraryTelemetry();assert(sample.waitingForTraffic);assert.equal(sample.authoredWaypointIndex,1);}
   q.authoredWaypointIndex=99;assert.equal(r.getItineraryTelemetry().authoredWaypointIndex,1);
   assert.equal(f.inspections.length,reads);assert.equal(f.commands.length,commands);
   Object.defineProperty(f,'currentProgress',{configurable:true,writable:true,value:0});r.waypoints=authored;
   f.isWaitingForTraffic=false;f.arrive();r.lateUpdate(0);r.lateUpdate(.5);q=r.getItineraryTelemetry();
   assert.equal(q.phase,'dwelling');assert.equal(q.dwellRemainingSeconds,1.5);assert.equal(q.remainingArrivalsThisPass,1);
   assert(r.pauseRoute());q=r.getItineraryTelemetry();assert.equal(q.state,'paused');assert.equal(q.phase,'dwelling');
   assert.equal(q.dwellRemainingSeconds,1.5);assert(r.resumeRoute());r.lateUpdate(1.5);
   f.arrive();r.lateUpdate(0);q=r.getItineraryTelemetry();
   assert.equal(q.arrivalCompletedPasses,1);assert.equal(q.completedArrivals,2);assert.equal(q.remainingArrivalsThisPass,0);
   r.lateUpdate(1);q=r.getItineraryTelemetry();assert.equal(q.executionIndex,0);assert.equal(q.remainingArrivalsThisPass,3);
   for(let i=0;i<3;i++){f.arrive();r.lateUpdate(0);r.lateUpdate(2);}
   q=r.getItineraryTelemetry();assert.equal(q.arrivalCompletedPasses,2);assert.equal(q.completedArrivals,5);
   assert.equal(q.completedDirectionalCycles,0);
   f.routeDestination=a; // next target is already a; change direction constraint instead
   f.routeArrivalDirection=-1;q=r.getItineraryTelemetry();assert(!q.ownsActiveCommand);
   assert.equal(q.followerPlaying,null);assert.equal(q.travelDirection,null);assert.equal(q.remainingArrivalsThisPass,null);
   const cancels=f.cancels;r.lateUpdate(0);q=r.getItineraryTelemetry();assert.equal(q.state,'failed');
   assert.equal(q.completedArrivals,5);assert.match(q.lastError,/externally/);assert.equal(f.cancels,cancels);
   r.stopRoute();f.cancelRouteNavigation();q=r.getItineraryTelemetry();assert.equal(q.state,'idle');
   assert.equal(q.firstPassWaypointCount,0);assert.equal(q.retryBudget,0);assert.equal(q.completedArrivals,0);
   // Retry telemetry distinguishes a scheduled retry from an attempted one.
   r.repeat=false;r.waypoints=[w(b)];b.unreachable=true;assert(r.startRoute());
   q=r.getItineraryTelemetry();assert.equal(q.phase,'retrying');assert.equal(q.retryCount,0);assert.equal(q.retryRemainingSeconds,.5);
   assert.equal(q.retryBudget,1);assert(r.pauseRoute());assert.equal(r.getItineraryTelemetry().retryRemainingSeconds,.5);
   assert(r.resumeRoute());b.unreachable=false;r.lateUpdate(.5);assert.equal(r.getItineraryTelemetry().retryCount,1);
   f.arrive();r.lateUpdate(0);r.lateUpdate(0);q=r.getItineraryTelemetry();
   assert.equal(q.state,'completed');assert.equal(q.arrivalCompletedPasses,1);assert.equal(q.remainingArrivalsThisPass,null);
   r.stopRoute();
   // A prepared directional suffix retains its authored indices.
   r.waypoints=[w(a),w(b),w(a)];const plan=r.prepareFixedOrderDirectionalItinerary(1);
   assert.equal(r.startPreparedDirectionalItinerary(plan).status,'started');
   q=r.getItineraryTelemetry();assert(q.directional);assert.equal(q.executionIndex,0);assert.equal(q.authoredWaypointIndex,1);
   assert.equal(q.firstPassWaypointCount,2);assert.equal(q.committedWaypointCount,2);
   assert.equal(q.requiredArrivalDirection,1);r.stopRoute();
  }

  // Bounded trace is opt-in, chronological after wrap and does not turn
  // invalid dt into simulated time or issue commands while sampling.
  {
   const f=new SplineAnimate(),r=new SplineRouteController();r.follower=f;r.playOnStart=false;
   r.waypoints=[w(a,.5,1)];r.onEnable();
   assert.equal(r.getItineraryTrace(),null);assert.equal(r.exportItineraryTrace(),null);
   assert.equal(r.stopItineraryTrace(),false);
   assert.throws(()=>r.startItineraryTrace('bad',513),/settings/);
   assert.throws(()=>r.startItineraryTrace('bad',0),/settings/);
   editor=true;try{assert.throws(()=>r.startItineraryTrace(),/runtime/);}finally{editor=false;}
   r.startItineraryTrace('cycle',4);
   assert.throws(()=>r.startItineraryTrace(),/Stop/);assert.throws(()=>r.clearItineraryTrace(),/Stop/);
   assert(r.startRoute());r.lateUpdate(.25);
   f.isWaitingForTraffic=true;r.lateUpdate(.5);
   let q=r.getItineraryTrace();
   assert.deepEqual(q.samples.map(s=>s.telemetry.state),['idle','traveling','traveling']);
   assert(q.samples[2].telemetry.waitingForTraffic);
   assert.deepEqual(q.samples.map(s=>s.elapsedSeconds),[0,.25,.75]);
   const reads=f.inspections.length,commands=f.commands.length,cancels=f.cancels;
   f.isWaitingForTraffic=false;assert(r.pauseRoute());r.lateUpdate(.25);
   r.lateUpdate(NaN);r.lateUpdate(-1);assert(r.resumeRoute());
   f.arrive();r.lateUpdate(.5);r.lateUpdate(.25);
   q=r.getItineraryTrace();assert.equal(q.invalidTicks,2);assert.equal(q.totalSamples,6);
   assert.equal(q.droppedSamples,2);assert.deepEqual(q.samples.map(s=>s.sequence),[2,3,4,5]);
   assert.deepEqual(q.samples.map(s=>s.telemetry.state),['traveling','paused','dwelling','dwelling']);
   assert.equal(q.samples[3].telemetry.dwellRemainingSeconds,.75);
   assert.equal(q.elapsedSeconds,1.75);
   q.samples[0].telemetry.state='failed';assert.equal(r.getItineraryTrace().samples[0].telemetry.state,'traveling');
   const {validateRouteTelemetry}=require(root+'/dist/SplineRouteTelemetry.js');
   for(const s of JSON.parse(r.exportItineraryTrace()).samples)validateRouteTelemetry(s.telemetry);
   assert.equal(f.inspections.length,reads);assert.equal(f.commands.length,commands);assert.equal(f.cancels,cancels);
   r.lateUpdate(.75);assert.equal(r.state,'completed');
   assert(r.stopItineraryTrace());q=r.getItineraryTrace();
   assert.equal(q.recording,false);assert.equal(q.stopReason,'manual');
   assert.equal(q.samples.at(-1).telemetry.state,'completed');
   assert.equal(q.samples.at(-1).elapsedSeconds,2.5);
   const {parseRouteTrace,analyzeRouteTrace}=require(root+'/dist/SplineRouteTraceAnalysis.js');
   const frozen=r.exportItineraryTrace();
   const analysis=analyzeRouteTrace(parseRouteTrace(frozen));
   assert.equal(analysis.coverage.retainedSamples,4);assert.equal(analysis.coverage.retainedIntervalSeconds,1);
   assert.equal(analysis.secondsByMode.dwelling,1);assert(analysis.notes.includes('DROPPED_PREFIX'));
   r.lateUpdate(3);assert.equal(r.exportItineraryTrace(),frozen);
   assert(!r.stopItineraryTrace());r.stopRoute();assert.equal(r.exportItineraryTrace(),frozen);
   r.clearItineraryTrace();assert.equal(r.getItineraryTrace(),null);
   // Disable retains a final idle sample, never auto-restarts on enable.
   r.startItineraryTrace('disable',1);assert(r.startRoute());r.lateUpdate(0);r.onDisable();
   q=r.getItineraryTrace();assert.equal(q.stopReason,'disabled');assert.equal(q.totalSamples,3);
   assert.equal(q.droppedSamples,2);assert.equal(q.samples[0].telemetry.state,'idle');
   r.onEnable();r.lateUpdate(1);assert.equal(r.getItineraryTrace().totalSamples,3);
   // A diagnostic failure freezes recording, not the controller.
   r.startItineraryTrace('fault',2);const read=r.getItineraryTelemetry;
   r.getItineraryTelemetry=()=>{throw Error('injected capture failure');};
   assert(r.startRoute());assert.doesNotThrow(()=>r.lateUpdate(0));
   r.getItineraryTelemetry=read;assert.equal(r.state,'traveling');
   assert.equal(r.getItineraryTrace().stopReason,'capture-error');r.stopRoute();
   r.startItineraryTrace('overflow',2);r.lateUpdate(Number.MAX_VALUE);
   assert.equal(r.getItineraryTrace().stopReason,'clock-overflow');
   r.startItineraryTrace('bounded',512);
   for(let i=0;i<2048;i++)r.lateUpdate(0);
   q=r.getItineraryTrace();assert.equal(q.samples.length,512);assert.equal(q.totalSamples,2049);
   assert.equal(q.droppedSamples,1537);assert.equal(q.samples.at(-1).sequence,2048);
   assert(r.exportItineraryTrace().length<2*1024*1024);
   r.onDestroy();assert.equal(r.getItineraryTrace(),null);
  }

  // Explicit JSON evidence is independent of native Preview IPC, records
  // committed rows only, and never walks component graphs or authored rows.
  {
   const f=new SplineAnimate(),r=new SplineRouteController();r.follower=f;
   r.node.uuid='controller-evidence';
   const first=new SplineContainer(),second=new SplineContainer();
   first.node.uuid='road-A';second.node.uuid='road-B';
   first.node.circular=first;second.node.circular=second;
   const parse=()=>JSON.parse(r.exportItineraryEvidence('case-01',2.5));
   const {parseRouteEvidence}=require(root+'/dist/SplineRouteEvidence.js');
   const idle=parseRouteEvidence(r.exportItineraryEvidence('case-01',2.5));assert.equal(idle.schema,'cocos-splines/route-itinerary-evidence/v1');
   assert.equal(idle.label,'case-01');assert.equal(idle.sampleTimeSeconds,2.5);
   assert.equal(idle.controllerNodeUuid,'controller-evidence');assert.deepEqual(idle.committedWaypoints,[]);
   assert.equal(idle.committedRetryDelaySeconds,null);
   assert.throws(()=>r.exportItineraryEvidence('x'.repeat(129)),/metadata/);
   assert.throws(()=>r.exportItineraryEvidence('bad\nlabel'),/metadata/);
   assert.throws(()=>r.exportItineraryEvidence('',Infinity),/metadata/);
   assert.throws(()=>r.exportItineraryEvidence('',-1),/metadata/);
   editor=true;try{assert.throws(()=>r.exportItineraryEvidence(),/runtime/);}finally{editor=false;}
   first.requiredDirection=-1;second.arrivalDirection=-1;
   r.waypoints=[w(first,.4,1),w(second,.7,2)];r.maxRouteRetries=2;r.retryDelay=.5;
   const p=r.prepareDirectionalItinerary();assert.deepEqual(p.order,[1,0]);
   assert.equal(r.startPreparedDirectionalItinerary(p).status,'started');
   const original=r.waypoints;r.waypoints=new Proxy([],{get(){throw Error('evidence read authored rows');}});
   r.retryDelay=10;f.isWaitingForTraffic=true;
   const reads=f.inspections.length,commands=f.commands.length,cancels=f.cancels;
   Object.defineProperty(f,'currentProgress',{configurable:true,get(){throw Error('evidence read pose');}});
   const json=r.exportItineraryEvidence('case-01',2.5),report=JSON.parse(json);
   assert.equal(r.exportItineraryEvidence('case-01',2.5),json);
   assert.deepEqual(parseRouteEvidence(json),report);
   assert.equal(report.committedRetryDelaySeconds,.5);assert(report.telemetry.waitingForTraffic);
   assert.deepEqual(report.telemetry,r.getItineraryTelemetry());
   assert.deepEqual(report.committedWaypoints,[
    {executionIndex:0,authoredWaypointIndex:1,splineNodeUuid:'road-B',targetProgress:.7,dwellSeconds:2,requiredArrivalDirection:-1},
    {executionIndex:1,authoredWaypointIndex:0,splineNodeUuid:'road-A',targetProgress:.4,dwellSeconds:1,requiredArrivalDirection:-1}
   ]);
   report.committedWaypoints[0].targetProgress=0;report.telemetry.completedArrivals=999;
   assert.equal(r.exportItineraryEvidence('case-01',2.5),json);
   assert.equal(f.inspections.length,reads);assert.equal(f.commands.length,commands);assert.equal(f.cancels,cancels);
   Object.defineProperty(f,'currentProgress',{configurable:true,writable:true,value:0});r.waypoints=original;
   f.isWaitingForTraffic=false;f.arrive();r.lateUpdate(0);
   assert.equal(parse().telemetry.completedArrivals,1);r.lateUpdate(2);f.arrive();r.lateUpdate(0);r.lateUpdate(1);
   assert.equal(parse().telemetry.state,'completed');assert.equal(parse().committedWaypoints.length,2);
   r.stopRoute();assert.deepEqual(parse().committedWaypoints,[]);
   // Max authored rows; ordinary first-pass suffix still records the whole
   // committed array, because later ordinary repeat can visit its prefix.
   first.requiredDirection=undefined;first.node.uuid='x'.repeat(128);r.repeat=true;
   r.waypoints=Array.from({length:128},(_,i)=>w(first,i/128,0));
   assert(r.startRoute(127));const full=r.exportItineraryEvidence();const q=JSON.parse(full);
   assert.deepEqual(parseRouteEvidence(full),q);
   assert(full.length<128*1024);assert.equal(q.committedWaypoints.length,128);
   assert.equal(q.telemetry.firstPassWaypointCount,1);assert.equal(q.telemetry.executionIndex,127);
   assert.equal(q.committedWaypoints[127].requiredArrivalDirection,null);
   assert.equal(q.sampleTimeSeconds,null);assert.equal(q.label,'');
   first.node.uuid='x'.repeat(129);assert.equal(parse().committedWaypoints[0].splineNodeUuid,null);
   r.stopRoute();
  }

  // Remaining preview reads the active committed order, not edited authored
  // rows, and never changes commands, retry clocks, dwell or traffic waits.
  {
   const f=new SplineAnimate(),r=new SplineRouteController(),first=new SplineContainer(),second=new SplineContainer();
   first.requiredDirection=-1;second.arrivalDirection=-1;
   r.follower=f;r.waypoints=[w(first,.4,1),w(second,.7,2)];
   r.maxRouteRetries=2;r.retryDelay=.5;
   assert.throws(()=>r.previewRemainingItinerary(),/active owned runtime route/);
   const p=r.prepareDirectionalItinerary();assert.deepEqual(p.order,[1,0]);
   assert.equal(r.startPreparedDirectionalItinerary(p).status,'started');
   r.waypoints=[w(a)]; // intentionally no longer matches the committed rows
   f.isWaitingForTraffic=true;const commands=f.commands.length,cancels=f.cancels;
   let remaining=r.previewRemainingItinerary();
   assert.equal(remaining.state,'traveling');assert(remaining.waitingForTraffic);
   assert.deepEqual(remaining.waypointIndices,[1,0]);assert.deepEqual(remaining.requiredArrivalDirections,[-1,-1]);
   assert.deepEqual(remaining.preview.legs.map(l=>[l.waypointIndex,l.arrivalDirection]),[[1,-1],[0,-1]]);
   assert.equal(remaining.preview.dwellSeconds,3);assert.equal(remaining.preview.status,'reachable');
   remaining.waypointIndices[0]=99;remaining.requiredArrivalDirections[0]=1;remaining.preview.legs[0].route.steps[0].direction=1;
   assert.deepEqual(r.previewRemainingItinerary().waypointIndices,[1,0]);
   assert.equal(r.previewRemainingItinerary().preview.legs[0].route.steps[0].direction,-1);
   assert.equal(f.commands.length,commands);assert.equal(f.cancels,cancels);assert(f.isWaitingForTraffic);
   f.isWaitingForTraffic=false;assert(r.pauseRoute());remaining=r.previewRemainingItinerary();
   assert.equal(remaining.state,'paused');assert.equal(remaining.phase,'traveling');assert(!f.isPlaying);assert(r.resumeRoute());
   f.arrive();r.lateUpdate(0);r.lateUpdate(.5);
   remaining=r.previewRemainingItinerary();assert.equal(remaining.phase,'dwelling');
   assert.equal(remaining.currentDwellSeconds,1.5);assert.equal(remaining.preview.dwellSeconds,1);
   assert.deepEqual(remaining.waypointIndices,[0]);assert.equal(r.dwellRemaining,1.5);
   assert(r.pauseRoute());assert.equal(r.previewRemainingItinerary().currentDwellSeconds,1.5);assert(r.resumeRoute());
   first.unreachable=true;r.lateUpdate(1.5);assert.equal(r.state,'retrying');
   remaining=r.previewRemainingItinerary();assert.equal(remaining.retryRemainingSeconds,.5);
   assert.equal(remaining.preview.status,'unreachable');assert.equal(r.routeRetryCount,0);
   first.unreachable=false;assert.equal(r.previewRemainingItinerary().preview.status,'reachable');
   assert.equal(r.routeRetryRemaining,.5);r.lateUpdate(.5);f.arrive();r.lateUpdate(0);
   remaining=r.previewRemainingItinerary();assert.equal(remaining.currentDwellSeconds,1);
   assert.deepEqual(remaining.waypointIndices,[]);assert.deepEqual(remaining.preview.legs,[]);assert.equal(remaining.preview.cost,0);
   r.lateUpdate(1);assert.throws(()=>r.previewRemainingItinerary(),/active owned runtime route/);r.stopRoute();
   // Ordinary repeat only previews the current suffix; no implicit wrap.
   r.repeat=true;r.waypoints=[w(a),w(b),w(a)];assert(r.startRoute(1));
   remaining=r.previewRemainingItinerary();assert(remaining.repeat);
   assert.deepEqual(remaining.waypointIndices,[1,2]);assert.deepEqual(remaining.requiredArrivalDirections,[null,null]);
   assert(remaining.preview.legs.every(l=>!l.repeatReturn));
   f.routeDestination=a;assert.throws(()=>r.previewRemainingItinerary(),/active owned runtime route/);
   r.stopRoute();f.cancelRouteNavigation();
  }

  // Fixed-order preparation shares the exclusive lease and validation
  // contract. A reorder would succeed in this fixture, fixed order must fail.
  {
   const f=new SplineAnimate(),r=new SplineRouteController(),first=new SplineContainer(),second=new SplineContainer();
   r.follower=f;first.requiredDirection=-1;second.arrivalDirection=-1;
   r.waypoints=[w(first),w(second)];
   assert.equal(r.previewOptimizedItinerary(0,true).status,'reachable');
   assert.equal(r.previewFixedOrderItinerary().status,'unreachable');assert.equal(f.commands.length,0);
   const impossible=r.prepareFixedOrderDirectionalItinerary();assert.equal(r.startPreparedDirectionalItinerary(impossible).status,'rejected');
   first.requiredDirection=undefined;
   const original=Array.from({length:12},(_,i)=>w(i%2?second:first,.5,0));
   r.waypoints=original;
   const preview=r.previewFixedOrderItinerary();assert.equal(preview.status,'reachable');assert.equal(preview.preservesAuthoredOrder,true);
   assert.deepEqual(preview.order,original.map((_,i)=>i));assert.equal(f.commands.length,0);
   const tampered=r.prepareFixedOrderDirectionalItinerary();delete tampered.preservesAuthoredOrder;
   assert.equal(r.startPreparedDirectionalItinerary(tampered).status,'rejected');assert.equal(f.commands.length,0);
   const stale=r.prepareFixedOrderDirectionalItinerary();second.unreachable=true;
   assert.equal(r.startPreparedDirectionalItinerary(stale).status,'rejected');second.unreachable=false;
   const suffix=r.prepareFixedOrderDirectionalItinerary(2);
   assert.deepEqual(suffix.order,original.map((_,i)=>i).slice(2));
   assert.equal(r.startPreparedDirectionalItinerary(suffix).status,'started');
   assert.equal(r.waypointIndex,2);assert.equal(r.waypoints,original);
   for(let i=2;i<12;i++){
    assert.equal(r.waypointIndex,i);assert.equal(f.routeDestination,original[i].spline);
    f.arrive();r.lateUpdate(0);r.lateUpdate(0);
   }
   assert.equal(r.state,'completed');assert.equal(r.completedWaypoints,10);assert.equal(r.waypoints,original);
   r.stopRoute();
   r.repeat=true;first.arrivalDirection=1;second.arrivalDirection=-1;
   const cycle=r.prepareFixedOrderDirectionalItinerary();
   assert.equal(cycle.status,'reachable');assert.equal(cycle.preview.legs.at(-1).arrivalDirection,cycle.preview.legs[0].arrivalDirection);
   assert.equal(r.startPreparedDirectionalItinerary(cycle).status,'started');
   for(let i=0;i<13;i++){assert.equal(r.waypointIndex,i%12);f.arrive();r.lateUpdate(0);r.lateUpdate(0);}
   assert.equal(r.completedDirectionalCycles,1);r.stopRoute();assert.equal(f.routeArrivalDirection,null);
  }
  // Repeat pins the first authored row and reuses its committed arrival
  // direction on every return. No row mutation or automatic teleport.
  {
   const f=new SplineAnimate(),r=new SplineRouteController(),first=new SplineContainer(),second=new SplineContainer();
   first.arrivalDirection=-1;second.arrivalDirection=1;r.follower=f;r.repeat=true;
   const original=[w(first,.3,1),w(second,.6,2)];r.waypoints=original;r.maxRouteRetries=1;r.retryDelay=.5;
   const plan=r.prepareDirectionalItinerary();assert.equal(plan.status,'reachable');assert(plan.requiresCycleClosure);
   assert.deepEqual(plan.order,[0,1]);assert.deepEqual(plan.preview.legs.map(l=>l.arrivalDirection),[-1,1,-1]);
   assert.equal(r.startPreparedDirectionalItinerary(plan).status,'started');assert.equal(r.completedDirectionalCycles,0);
   for(let i=0;i<6;i++){
    const index=i%2;assert.equal(r.waypointIndex,index);assert.equal(f.routeArrivalDirection,index?1:-1);
    f.arrive();r.lateUpdate(0);assert.equal(r.completedDirectionalCycles,Math.floor(i/2));
    assert.equal(r.dwellRemaining,index?2:1);assert.equal(r.completedWaypoints,i+1);
    if(i===1){
     first.unreachable=true;r.lateUpdate(2);assert.equal(r.state,'retrying');assert.equal(f.routeArrivalDirection,-1);
     first.unreachable=false;r.lateUpdate(.5);assert.equal(r.state,'traveling');assert.equal(r.routeRetryCount,1);
    }else{r.lateUpdate(index?2:1);assert.equal(r.state,'traveling');}
   }
   assert.deepEqual(f.commands.filter((c,i)=>i===0||c[0]!==f.commands[i-1][0]).map(c=>c[2]),[-1,1,-1,1,-1,1,-1]);
   assert.equal(r.waypoints,original);assert.equal(r.completedDirectionalCycles,2);r.stopRoute();
   assert.equal(r.completedDirectionalCycles,0);assert.equal(f.routeArrivalDirection,null);
   const stale=r.prepareDirectionalItinerary();r.repeat=false;
   assert.equal(r.startPreparedDirectionalItinerary(stale).status,'rejected');r.repeat=true;
   // Single-waypoint repeat permits an empty return and remains bounded
   // by the existing one-stage-per-lateUpdate orchestration.
   r.waypoints=[w(first,.3,0)];const single=r.prepareDirectionalItinerary();
   assert.equal(single.status,'reachable');assert.equal(r.startPreparedDirectionalItinerary(single).status,'started');
   f.arrive();r.lateUpdate(100);assert.equal(r.completedWaypoints,1);assert.equal(r.state,'dwelling');
   r.lateUpdate(100);assert.equal(r.state,'traveling');assert.equal(r.completedWaypoints,1);r.stopRoute();
  }
  // Group shares the same ownership lease, and does not mutate route settings.
  const {SplineGroupController}=require(dir+'/Components/SplineGroupController.js');
  const {followerControllerRate,followerControllerOwner}=require(dir+'/Core/SplineFollowerControlRegistry.js');
  const gf=new SplineAnimate(),g2=new SplineAnimate(),g=new SplineGroupController();
  g.followers=[gf,g2];g.speedMultiplier=2;g.onEnable();assert.equal(g.state,'idle');g.lateUpdate();
  assert.equal(g.state,'playing');assert(gf.isPlaying&&g2.isPlaying);assert.equal(followerControllerRate(gf),2);
  const blockedRoute=new SplineRouteController();blockedRoute.follower=gf;blockedRoute.waypoints=[w(a)];
  assert(!blockedRoute.startRoute());assert.equal(followerControllerOwner(gf),g);assert(gf.isPlaying);
  const duplicateGroup=new SplineGroupController();duplicateGroup.followers=[new SplineAnimate(),gf];assert(!duplicateGroup.startGroup());assert.equal(followerControllerOwner(duplicateGroup.followers[0]),undefined);
  gf.isWaitingForTraffic=true;g2.isHeadwayBlocked=true;assert.deepEqual(g.getStatus(),{total:2,playing:2,stopped:0,trafficWaiting:1,headwayBlocked:1,proximityBlocked:0});
  g2.pause();assert(g.pauseGroup());assert(!gf.isPlaying);assert(gf.isWaitingForTraffic);assert(g.setSpeedMultiplier(.5));assert.equal(followerControllerRate(gf),.5);assert(g.resumeGroup());assert(gf.isPlaying);assert(!g2.isPlaying);
  assert(!g.setSpeedMultiplier(0));assert.equal(followerControllerRate(gf),.5);gf.pause();g.lateUpdate();assert.equal(g.state,'completed');assert.equal(followerControllerRate(gf),1);assert.equal(followerControllerOwner(g2),undefined);
  assert(blockedRoute.startRoute());assert(!g.startGroup());blockedRoute.stopRoute();assert(g.startGroup());
  g.followers=[gf];g.lateUpdate();assert.equal(g.state,'failed');assert(!gf.isPlaying&&!g2.isPlaying);assert.equal(followerControllerRate(g2),1);
  g.followers=[gf,gf];assert(!g.startGroup());g.followers=[gf,g2];g2.target=gf.node;assert(!g.startGroup());g2.target=null;
  assert(g.startGroup());g.onDisable();assert.equal(g.state,'idle');assert(!gf.isPlaying&&!g2.isPlaying);assert.equal(followerControllerOwner(gf),undefined);
  const {planGroupFormation,GroupFormationMode:M}=require(dir+'/Core/SplineGroupFormationMath.js');
  const arc=[{progress:0,distance:0},{progress:.5,distance:2},{progress:1,distance:10}];
  assert.deepEqual(planGroupFormation(arc,false,3,M.NormalizedRange,0,1,1).points.map(p=>p.worldDistance),[0,2,10]);
  assert.deepEqual(planGroupFormation(arc,false,3,M.WorldRange,0,1,1).points.map(p=>p.worldDistance),[0,5,10]);
  assert.deepEqual(planGroupFormation(arc,true,4,M.WorldRange,0,1,1).points.map(p=>p.worldDistance),[0,2.5,5,7.5]);
  assert.deepEqual(planGroupFormation(arc,true,3,M.FixedWorldSpacing,.75,.25,2,true).points.map(p=>p.worldDistance),[0,8,6]);
  assert.throws(()=>planGroupFormation(arc,true,4,M.FixedWorldSpacing,0,1,3),/fit/);
  assert.throws(()=>planGroupFormation(arc,false,2,M.WorldRange,.5,.5,1),/length/);
  assert.throws(()=>planGroupFormation(arc,false,2,M.WorldRange,.8,.2,1));
  assert.throws(()=>planGroupFormation([{progress:0,distance:0},{progress:1,distance:0}],false,2,M.WorldRange,0,1,1));
  const sf=new SplineContainer();sf.arc=arc;gf.currentSpline=g2.currentSpline=sf;gf.currentProgress=.2;g2.currentProgress=.4;
  g.formationSpline=sf;g.formationMode=M.FixedWorldSpacing;g.formationSpacing=3;g.formationBackwards=true;
  assert.equal(g.previewFormation().points.length,2);assert.equal(gf.currentProgress,.2);
  g2.enableTrafficCapacity=true;assert(!g.initializeFormation());assert.equal(gf.currentProgress,.2);g2.enableTrafficCapacity=false;
  g2.failPlacement=true;assert(!g.initializeFormation());assert.match(g.lastError,/injected/);assert.equal(gf.currentProgress,.2);assert.equal(g2.currentProgress,.4);assert.equal(gf.travelDirection,1);
  assert(g.initializeFormation());assert.equal(gf.currentProgress,.5625);assert.equal(g2.currentProgress,0);assert.equal(gf.travelDirection,-1);assert.equal(g.inspectSpacing().minWorldGap,3);
  g2.currentSpline=a;assert.equal(g.inspectSpacing(),null);g2.currentSpline=sf;
  g.initializeFormationOnStart=true;assert(g.startGroup());assert(!g.initializeFormation());g.stopGroup();
  editor=true;assert(!g.initializeFormation());assert(!g.startGroup());r.waypoints=[w(a)];assert(!r.startRoute());r.onEnable();r.lateUpdate(1);assert.equal(f.routeDestination,null);
 }finally{Module._load=orig;}
 console.log('ROUTE CONTROLLER V2 PASS: waypoint modes, delayed start, dwell, pause, repeat, ownership, failure and lifecycle.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
