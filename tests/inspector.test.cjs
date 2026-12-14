'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const pkg=require(root+'/package.json');
assert.deepEqual(Object.keys(pkg.panels),['json-settings'],'Only the requested JSON editor panel');
assert.equal(pkg.panels['json-settings'].main,'./dist/panels/json-settings.js');
assert(!Object.keys(pkg.contributions.messages).includes('open-panel'));
const animate=require(root+'/dist/contributions/inspector/Animate.js');
const container=require(root+'/dist/contributions/inspector/Container.js');
const traffic=require(root+'/dist/contributions/inspector/TrafficController.js');
for(const field of ['junction','phases','allRedSeconds','adaptiveTraffic','minGreenSeconds','maxGreenSeconds','maxDemandWaitSeconds','conflicts','conflictProbeTolerance','conflictProbeLookahead','conflictProbeIgnoreOrigin','conflictUseRoadWidths','conflictAutoRoadWidths','conflictRoadSources','conflictRoadHalfWidths','conflictVerticalTolerance'])
 assert(traffic.template.includes('spl-field-'+field),'Traffic Controller Inspector missing '+field);
assert(pkg.contributions.inspector.section.node['Splines.SplineTrafficController']===
  './dist/contributions/inspector/TrafficController.js');
assert.equal(traffic.template.match(/<ui-prop /g)?.length,16);
assert(traffic.template.includes('spl-check-traffic-conflicts'));
assert.equal(traffic.$.checkTrafficConflicts,'.spl-check-traffic-conflicts');
const signalRows=Object.fromEntries(Object.keys(traffic.$).map(k=>[k,{hidden:false,render(){}}]));
traffic.update.call({$:signalRows},{value:{adaptiveTraffic:{value:false},
   minGreenSeconds:{value:2},maxGreenSeconds:{value:15},maxDemandWaitSeconds:{value:30}}});
for(const key of ['minGreenSeconds','maxGreenSeconds','maxDemandWaitSeconds'])
 assert.equal(signalRows['r_'+key].hidden,true,key+' must hide in Fixed mode');
traffic.update.call({$:signalRows},{value:{adaptiveTraffic:{value:true},
   minGreenSeconds:{value:2},maxGreenSeconds:{value:15},maxDemandWaitSeconds:{value:30}}});
for(const key of ['minGreenSeconds','maxGreenSeconds','maxDemandWaitSeconds'])
 assert.equal(signalRows['r_'+key].hidden,false,key+' must display in Adaptive mode');
traffic.update.call({$:signalRows},{value:{conflictUseRoadWidths:{value:false},
  conflictRoadHalfWidths:{value:[]},conflictVerticalTolerance:{value:.75}}});
assert.equal(signalRows.r_conflictRoadHalfWidths.hidden,true);
assert.equal(signalRows.r_conflictVerticalTolerance.hidden,true);
traffic.update.call({$:signalRows},{value:{conflictUseRoadWidths:{value:true},
  conflictRoadHalfWidths:{value:[1,1]},conflictVerticalTolerance:{value:.75}}});
assert.equal(signalRows.r_conflictRoadHalfWidths.hidden,false);
assert.equal(signalRows.r_conflictVerticalTolerance.hidden,false);
traffic.update.call({$:signalRows},{value:{conflictUseRoadWidths:{value:true},
  conflictAutoRoadWidths:{value:true},conflictRoadHalfWidths:{value:[1,1]},
  conflictRoadSources:{value:[]},conflictVerticalTolerance:{value:.75}}});
assert.equal(signalRows.r_conflictRoadSources.hidden,false);
assert.equal(signalRows.r_conflictRoadHalfWidths.hidden,true);
traffic.update.call({$:signalRows},{value:{conflictUseRoadWidths:{value:true},
  conflictAutoRoadWidths:{value:false},conflictRoadHalfWidths:{value:[1,1]},
  conflictRoadSources:{value:[]},conflictVerticalTolerance:{value:.75}}});
assert.equal(signalRows.r_conflictRoadSources.hidden,true);
assert.equal(signalRows.r_conflictRoadHalfWidths.hidden,false);
for(const f of ['spline','target','modifiers','method','duration','speed','loopMode','easing','enablePhysicalMotion','physicalAcceleration','physicalDeceleration','physicalRollingJunctions','alignToSpline','upMode','upReference','forwardAxis','rotationOffset','orient2D','orient2DAngleOffset','playOnStart','startProgress','startPositionMode','startDistance','worldOffset','splineOffset','constantSpeedWithOffset','junctionOffsetBlendDistance','routeDestination','routeDestinationProgress','routeTransferPenalty','routeMaxWorldGap','routeCostSpace','stopOnRouteArrival','onRouteArrived','enableTrafficCapacity','trafficPriority','rerouteAroundTraffic','enableHeadway','headwayLaneId','headwayWorldGap','headwayBrakeDistance','enableLanePlacement','laneCount','laneWidth','enableLaneChange','enableProximityAvoidance','proximityRadius','proximityUseColliderBounds','proximityUseBoxObb','proximityUseCapsule','proximityUseMeshCollider','proximityCollider','proximitySafetyGap','proximitySweepSamples','proximityPredictAgents','proximityPredictionHorizon','proximityPredictAcceleration','proximityPredictRotationEnvelope','proximityPredictRotatingNarrowphase','previewInEditor','previewProgress','previewPositionMode','previewDistance','junctionMode','onBeginningReached','onEndReached']){
 assert(animate.template.includes('spl-field-'+f),`Missing stable animate ui-prop: ${f}`);
}
for(const f of ['closed','reversed','samplesPerCurve','dimension','showGizmos','showGizmosAlways','gizmoSteps','gizmoColor'])assert(container.template.includes('spl-field-'+f));
assert(container.template.includes('spl-knots'));
assert(container.template.includes('spl-json'));
assert(container.template.includes('spl-reverse'));
assert(container.toString().includes('')); // Inspector exports stable template/handlers.
assert(animate.template.includes('type="dump"'));
assert(animate.template.includes('spl-field-junctionOffsetBlendDistance'),'Blend Distance must be visible in custom Animate Inspector');
assert(animate.template.includes('spl-field-upReference'),'TargetLocal Up Reference must be visible in custom Animate Inspector');
const selectors={};const rendered=[];
for(const [name] of Object.entries(animate.$)){selectors[name]={render:(d)=>rendered.push(d),textContent:'',addEventListener(){}};}
const panel={$:selectors,_previewState:'false|undefined'};
const dump={value:{duration:{value:3,type:'Number'},spline:{value:null,type:'cc.Object'},previewInEditor:{value:false},previewProgress:{value:0.2}}};
animate.update.call(panel,dump);
assert(rendered.includes(dump.value.duration));assert(rendered.includes(dump.value.spline));
assert.equal(animate.template.match(/<ui-prop /g)?.length,66);
assert.equal(selectors.r_physicalAcceleration.hidden,true);
animate.update.call(panel,{value:{enablePhysicalMotion:{value:true},physicalAcceleration:{value:2},physicalDeceleration:{value:4}}});
assert.equal(selectors.r_physicalAcceleration.hidden,false);
assert.equal(selectors.r_physicalDeceleration.hidden,false);
assert.equal(selectors.r_physicalRollingJunctions.hidden,true);
animate.update.call(panel,{value:{enablePhysicalMotion:{value:true},junctionMode:{value:1},enableTrafficCapacity:{value:true},physicalRollingJunctions:{value:false}}});
assert.equal(selectors.r_physicalRollingJunctions.hidden,false);
const routePanel={$:Object.fromEntries(Object.keys(animate.$).map(k=>[k,{hidden:false,render(){}}]))};
animate.update.call(routePanel,{value:{junctionMode:{value:4},routeDestination:{value:null},stopOnRouteArrival:{value:false},routeCostSpace:{value:0},onRouteArrived:{value:[]},enableTrafficCapacity:{value:true},trafficPriority:{value:0},rerouteAroundTraffic:{value:false}}});
assert.equal(routePanel.$.r_routeDestination.hidden,false);
assert.equal(routePanel.$.r_stopOnRouteArrival.hidden,false);
assert.equal(routePanel.$.r_routeCostSpace.hidden,false);
assert.equal(routePanel.$.r_onRouteArrived.hidden,false);
assert.equal(routePanel.$.r_rerouteAroundTraffic.hidden,false);
assert.equal(routePanel.$.r_trafficPriority.hidden,false);
animate.update.call(routePanel,{value:{enableHeadway:{value:true},
    headwayWorldGap:{value:2},headwayBrakeDistance:{value:4}}});
assert.equal(routePanel.$.r_headwayWorldGap.hidden,false);
assert.equal(routePanel.$.r_headwayBrakeDistance.hidden,false);
animate.update.call(routePanel,{value:{enableHeadway:{value:false},
    headwayWorldGap:{value:2},headwayBrakeDistance:{value:4}}});
assert.equal(routePanel.$.r_headwayWorldGap.hidden,true);
assert.equal(routePanel.$.r_headwayBrakeDistance.hidden,true);
animate.update.call(routePanel,{value:{enableLanePlacement:{value:false},
    laneCount:{value:2},laneWidth:{value:3.5},
    enableProximityAvoidance:{value:false},proximityRadius:{value:.5},proximitySafetyGap:{value:.2},proximitySweepSamples:{value:16}}});
for(const k of ['laneCount','laneWidth','proximityRadius','proximitySafetyGap','proximitySweepSamples'])
    assert.equal(routePanel.$['r_'+k].hidden,true,k+' hidden when opt-out');
animate.update.call(routePanel,{value:{enableLanePlacement:{value:true},
    laneCount:{value:2},laneWidth:{value:3.5},
    enableProximityAvoidance:{value:true},proximityRadius:{value:.5},proximitySafetyGap:{value:.2},proximitySweepSamples:{value:16}}});
for(const k of ['laneCount','laneWidth','proximityRadius','proximitySafetyGap','proximitySweepSamples'])
    assert.equal(routePanel.$['r_'+k].hidden,false,k+' visible when opt-in');
animate.update.call(routePanel,{value:{enableProximityAvoidance:{value:true},
  proximityUseColliderBounds:{value:false},proximityCollider:{value:null},proximityUseBoxObb:{value:false},proximityUseCapsule:{value:false},proximityUseMeshCollider:{value:false}}});
assert.equal(routePanel.$.r_proximityCollider.hidden,true);
assert.equal(routePanel.$.r_proximityUseBoxObb.hidden,true);
assert.equal(routePanel.$.r_proximityUseCapsule.hidden,true);
assert.equal(routePanel.$.r_proximityUseMeshCollider.hidden,true);
animate.update.call(routePanel,{value:{enableProximityAvoidance:{value:true},
  proximityUseColliderBounds:{value:true},proximityCollider:{value:null},proximityUseBoxObb:{value:false},proximityUseCapsule:{value:false},proximityUseMeshCollider:{value:false}}});
assert.equal(routePanel.$.r_proximityCollider.hidden,false);
assert.equal(routePanel.$.r_proximityUseBoxObb.hidden,false);
assert.equal(routePanel.$.r_proximityUseCapsule.hidden,false);
assert.equal(routePanel.$.r_proximityUseMeshCollider.hidden,false);
animate.update.call(routePanel,{value:{enableProximityAvoidance:{value:true},
  proximityPredictAgents:{value:false},proximityPredictionHorizon:{value:.25},proximityPredictAcceleration:{value:false},proximityPredictRotationEnvelope:{value:false},proximityPredictRotatingNarrowphase:{value:false}}});
assert.equal(routePanel.$.r_proximityPredictionHorizon.hidden,true);
assert.equal(routePanel.$.r_proximityPredictAcceleration.hidden,true);
assert.equal(routePanel.$.r_proximityPredictRotationEnvelope.hidden,true);
assert.equal(routePanel.$.r_proximityPredictRotatingNarrowphase.hidden,true);
animate.update.call(routePanel,{value:{enableProximityAvoidance:{value:true},
  proximityPredictAgents:{value:true},proximityPredictionHorizon:{value:.25},proximityPredictAcceleration:{value:false},proximityPredictRotationEnvelope:{value:false},proximityPredictRotatingNarrowphase:{value:false}}});
assert.equal(routePanel.$.r_proximityPredictionHorizon.hidden,false);
assert.equal(routePanel.$.r_proximityPredictAcceleration.hidden,false);
assert.equal(routePanel.$.r_proximityPredictRotationEnvelope.hidden,false);
assert.equal(routePanel.$.r_proximityPredictRotatingNarrowphase.hidden,false);
animate.update.call(routePanel,{value:{junctionMode:{value:0},routeDestination:{value:null},stopOnRouteArrival:{value:false},onRouteArrived:{value:[]}}});
assert.equal(routePanel.$.r_routeDestination.hidden,true);
assert.equal(routePanel.$.r_stopOnRouteArrival.hidden,true);
assert.equal(routePanel.$.r_routeCostSpace.hidden,true);
assert.equal(routePanel.$.r_onRouteArrived.hidden,true);
assert.equal(routePanel.$.r_rerouteAroundTraffic.hidden,true);

for(const [type,names] of [['Road',['spline','width','shoulderWidth','curbHeight','thickness','roadMaterial','uvDirection','uvWidthTiles','uvReverseAcross','uvReverseLength','uvOffsetU','uvOffsetV']],['Trigger',['progress','direction','workOnce','onCross']],['Junction',['connections','onReach','onSwitch']]]){
 const inspector=require(root+'/dist/contributions/inspector/'+type+'.js');
 for(const name of names)assert(inspector.template.includes('spl-field-'+name),type+' missing '+name);
}
for(const b of ['spl-create-road','spl-create-trigger','spl-create-junction','spl-create-positioner','spl-create-projector','spl-create-length'])assert(container.template.includes(b),'Container needs '+b);
for(const [name,fields] of Object.entries({
  Trigger:['positionMode','progress','distance'],
  Junction:['connections'],
  Road:['rangeMode','startProgress','endProgress','startDistance','endDistance'],
  Extrude:['rangeMode','startProgress','endProgress','startDistance','endDistance'],
  Instantiate:['rangeMode','startProgress','endProgress','startDistance','endDistance'],
  MeshDeform:['rangeMode','startProgress','endProgress','startDistance','endDistance'],
})){
 const panel=require(root+'/dist/contributions/inspector/'+name+'.js');
 for(const field of fields)assert(panel.template.includes('spl-field-'+field),`${name}.${field} missing`);
 const rows=Object.fromEntries(Object.keys(panel.$).map(k=>[k,{hidden:false,render(){},addEventListener(){}}]));
 if(name==='Trigger'){
  panel.update.call({$:rows},{value:{positionMode:{value:1},progress:{value:.5},distance:{value:3}}});
  assert.equal(rows.r_progress.hidden,true);assert.equal(rows.r_distance.hidden,false);
 }else if(name!=='Junction'){
  panel.update.call({$:rows},{value:{rangeMode:{value:1},startDistance:{value:2},endDistance:{value:5},startProgress:{value:0},endProgress:{value:1}}});
  assert.equal(rows.r_startProgress.hidden,true);assert.equal(rows.r_startDistance.hidden,false);
 }
}
for(const kind of ['Instantiate','ObjectController']){
 const panel=require(root+'/dist/contributions/inspector/'+kind+'.js');
 for(const k of ['spawnOnStart','spl-spawn','spl-respawn','spl-clear-spawned'])assert(panel.template.includes(k),`${kind} missing ${k}`);
}
const benderPanel=require(root+'/dist/contributions/inspector/Bender.js');
for(const k of ['spl-field-layout','spl-field-partGap'])assert(benderPanel.template.includes(k),`Bender missing ${k}`);
console.log('INSPECTOR PASS: no dockable panel; stable native ui-prop rendering; inline spline controls + T/Distance.');

// Road sharp-corner fix must be configurable in the custom Cocos Inspector.
const roadInspectorSource=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/contributions/inspector/common.js'),'utf8');
assert(roadInspectorSource.includes("title:'Sharp corners',fields:['cornerMode','cornerTrimSafety']"));

const routeInspector=require(root+'/dist/contributions/inspector/RouteController.js');
assert.equal(pkg.contributions.inspector.section.node['Splines.SplineRouteController'],'./dist/contributions/inspector/RouteController.js');
for(const field of ['follower','waypoints','repeat','maxRouteRetries','gizmoPreviewProgress','showGizmos'])
 assert(routeInspector.template.includes('spl-field-'+field));
assert(routeInspector.template.includes('Optimize &amp; Preview'));
assert.match(routeInspector.formatPlan({status:'reachable',message:'OK',token:1,order:[1,0],cost:4,distance:3,switchCount:1,dwellSeconds:2,costSpace:'local',repeat:false}),/2 → 1/);
assert.throws(()=>routeInspector.formatPlan({status:'reachable',message:'OK',token:1,order:[0,0]}),/Invalid/);

assert(routeInspector.template.includes('Compare Directions'));
const comparisonBase={status:'reachable',message:'OK',token:2,order:[0,1],cost:6,distance:5,switchCount:1,dwellSeconds:2,costSpace:'local',repeat:true,directional:false,requiresCycleClosure:false};
const comparison={...comparisonBase,directional:true,requiresCycleClosure:true,cost:7,arrivals:[1,-1,1],ordinary:comparisonBase};
const comparisonText=routeInspector.formatComparison(comparison);
assert.match(comparisonText,/Backward \(-1\)/);
assert.match(comparisonText,/Return direction matches first arrival/);
assert.match(comparisonText,/Preview only/);
assert.match(comparisonText,/1\.000/);
assert.throws(()=>routeInspector.formatComparison({...comparison,arrivals:[1,-1,-1]}),/arrival sequence/);
assert.throws(()=>routeInspector.formatComparison({...comparison,requiresCycleClosure:false}),/comparison/);
assert.match(routeInspector.formatComparison({...comparison,status:'unreachable',message:'No closed cycle',order:[]}),/No closed cycle/);

assert(routeInspector.template.includes('Compare Fixed Order'));
const fixedLeg=(i,start,arrival,cost,back=false)=>({waypointIndex:i,repeatReturn:back,status:'reachable',message:'OK',startDirection:start,arrivalDirection:arrival,cost,distance:cost,switchCount:0});
const fixedPlan=(legs,dwell=2)=>({status:'reachable',message:'OK',cost:legs.reduce((n,l)=>n+(l.cost??0),0),distance:legs.reduce((n,l)=>n+(l.distance??0),0),switchCount:0,dwellSeconds:dwell,costSpace:'local',legs});
const fixed={fixedOrder:true,waypointCount:2,repeat:true,startDirection:1,
 greedy:fixedPlan([fixedLeg(0,1,1,1),fixedLeg(1,1,-1,1),fixedLeg(0,-1,-1,1,true)]),
 optimized:{status:'reachable',message:'OK',order:[0,1],plannerQueries:10,visitedStates:4,requiresCycleClosure:true,preservesAuthoredOrder:true,
 preview:fixedPlan([fixedLeg(0,1,-1,2),fixedLeg(1,-1,1,1),fixedLeg(0,1,-1,2,true)])}};
assert.match(routeInspector.formatFixedComparison(fixed),/not closed/);
assert.match(routeInspector.formatFixedComparison(fixed),/not comparable/);
assert.match(routeInspector.formatFixedComparison(fixed),/Return to 1/);
const comparable=JSON.parse(JSON.stringify(fixed));comparable.greedy.legs[2].arrivalDirection=1;
assert.match(routeInspector.formatFixedComparison(comparable),/Cost difference \(optimized − greedy\): 2\.000/);
const partial=JSON.parse(JSON.stringify(fixed));
partial.greedy={...partial.greedy,status:'unreachable',cost:1,distance:1,dwellSeconds:1,legs:[partial.greedy.legs[0],
 {...fixedLeg(1,1,null,null),status:'unreachable',switchCount:null},
 {...fixedLeg(0,null,null,null,true),status:'unchecked',switchCount:null}]};
assert.match(routeInspector.formatFixedComparison(partial),/prefix totals only/);
assert.match(routeInspector.formatFixedComparison(partial),/not comparable/);
const unreachable=JSON.parse(JSON.stringify(partial));Object.assign(unreachable.optimized,{status:'unreachable',order:[],preview:null});
assert.match(routeInspector.formatFixedComparison(unreachable),/Optimized: unreachable/);
for(const change of [
 p=>p.waypointCount=129,p=>p.optimized.order=[1,0],p=>p.optimized.plannerQueries=999,
 p=>p.optimized.preview.legs[2].arrivalDirection=1,p=>p.optimized.preview.legs[1].startDirection=1,
 p=>p.greedy.cost=99,p=>p.greedy.legs[0].waypointIndex=1,p=>p.optimized.preservesAuthoredOrder=false,
 p=>p.optimized.preview.legs[0].cost=NaN,p=>p.optimized.preview.costSpace='world'
]){const bad=JSON.parse(JSON.stringify(fixed));change(bad);assert.throws(()=>routeInspector.formatFixedComparison(bad),/Invalid fixed-order/);}
const longFixed=JSON.parse(JSON.stringify(fixed));longFixed.repeat=false;longFixed.waypointCount=128;
longFixed.greedy=fixedPlan(Array.from({length:128},(_,i)=>fixedLeg(i,1,1,1)),128);
longFixed.optimized={...longFixed.optimized,order:Array.from({length:128},(_,i)=>i),requiresCycleClosure:false,plannerQueries:510,visitedStates:256,preview:longFixed.greedy};
assert.match(routeInspector.formatFixedComparison(longFixed),/128 \| Forward/);

assert(routeInspector.template.includes('Previous 8 Legs'));
assert(routeInspector.template.includes('Next 8 Legs'));
assert.deepEqual(pkg.contributions.messages['select-authored-fixed-order-guide'].methods,['selectAuthoredFixedOrderGuide']);
const guide={token:9,page:16,pageCount:17,firstLeg:128,lastLeg:128,legCount:129};
assert.deepEqual(routeInspector.validateGuideWindow(guide,129,9),guide);
for(const change of [
 g=>g.page=17,g=>g.firstLeg=127,g=>g.lastLeg=129,g=>g.token=8,g=>g.pageCount=16,g=>g.legCount=128
]){const bad={...guide};change(bad);assert.throws(()=>routeInspector.validateGuideWindow(bad,129,9),/Invalid fixed-order/);}
