'use strict';
const {normalizeRouteTrace,analyzeRouteTrace}=require('./SplineRouteTraceAnalysis');
const keys=['idle','traveling','traffic-wait','dwelling','retrying','paused','completed','failed','unowned'];
const configKeys=['directional','repeat','committedWaypointCount','firstPassWaypointCount','retryBudget'];
const endpointKeys=['state','phase','ownsActiveCommand','waitingForTraffic','authoredWaypointIndex','requiredArrivalDirection','completedArrivals','arrivalCompletedPasses','completedDirectionalCycles','retryCount','dwellRemainingSeconds','retryRemainingSeconds'];
const project=(t,keys)=>t?Object.fromEntries(keys.map(k=>[k,t[k]])):null;
const diff=(a,b)=>a&&b?Object.keys(a).filter(k=>a[k]!==b[k]).map(field=>({field,before:a[field],after:b[field]})):null;
function compareRouteTraces(before,after){
 const av=normalizeRouteTrace(before),bv=normalizeRouteTrace(after),a=analyzeRouteTrace(av),b=analyzeRouteTrace(bv);
 const coverage=x=>x.coverage;
 const ac=coverage(a),bc=coverage(b);
 const first=v=>v.samples[0]?.telemetry??null,last=v=>v.samples[v.samples.length-1]?.telemetry??null;
 const blockers=[];
 for(const [side,r] of [['BEFORE',a],['AFTER',b]]){
  for(const note of r.notes)blockers.push(side+'_'+note);
  if(r.coverage.retainedIntervalSeconds<=0)blockers.push(side+'_NO_POSITIVE_INTERVAL');
  if(r.observations.some(o=>o.kind==='ARRIVAL_COUNTER_DECREASE'))blockers.push(side+'_COUNTER_DECREASE');
  if(r.observations.some(o=>o.kind==='REPORTED_CONFIGURATION_CHANGE'))blockers.push(side+'_CONFIGURATION_CHANGE');
 }
 if(ac.retainedIntervalSeconds!==bc.retainedIntervalSeconds)blockers.push('UNEQUAL_RETAINED_DURATION');
 const configStart=diff(project(first(av),configKeys),project(first(bv),configKeys));
 const configEnd=diff(project(last(av),configKeys),project(last(bv),configKeys));
 if(!configStart||!configEnd)blockers.push('MISSING_ENDPOINT_CONFIGURATION');
 else if(configStart.length||configEnd.length)blockers.push('ENDPOINT_CONFIGURATION_DIFFERS');
 // Independent observed ranges may be compared descriptively, but numeric
 // deltas require complete, stopped, same-duration sampled windows with
 // stable matching reported endpoint config. Even then no run identity.
 const deltasAllowed=blockers.length===0;
 const durations=keys.map(mode=>{
  const x=a.secondsByMode[mode],y=b.secondsByMode[mode];
  return {mode,beforeSeconds:x,afterSeconds:y,deltaSeconds:deltasAllowed?y-x:null,
   beforeShare:ac.retainedIntervalSeconds>0?x/ac.retainedIntervalSeconds:null,
   afterShare:bc.retainedIntervalSeconds>0?y/bc.retainedIntervalSeconds:null};
 });
 const counters=['completedArrivals','arrivalCompletedPasses','completedDirectionalCycles'].map(field=>{
  const change=v=>{const f=first(v),l=last(v);return f&&l?l[field]-f[field]:null;};
  const x=change(av),y=change(bv);
  return {field,beforeObservedNetChange:x,afterObservedNetChange:y,delta:deltasAllowed?y-x:null};
 });
 const summary=(r,v)=>({label:v.label,coverage:r.coverage,notes:r.notes,
  transitionCount:r.transitions.length,reviewObservationCount:r.observations.length,
  firstEndpoint:project(first(v),endpointKeys),lastEndpoint:project(last(v),endpointKeys)});
 return {schema:'cocos-splines/route-itinerary-trace-comparison/v1',
  status:deltasAllowed?'OBSERVED_WINDOWS_COMPARABLE':'LIMITED_OBSERVATIONS',
  nativeAcceptance:'NOT_CERTIFIED',
  scope:'Independent sampled tick-clock windows only. No alignment, topology, workload, session identity, replay or performance equivalence established.',
  before:summary(a,av),after:summary(b,bv),blockers,configurationStartDifferences:configStart,configurationEndDifferences:configEnd,
  firstEndpointDifferences:diff(project(first(av),endpointKeys),project(first(bv),endpointKeys)),
  lastEndpointDifferences:diff(project(last(av),endpointKeys),project(last(bv),endpointKeys)),durations,counters};
}
module.exports={compareRouteTraces};
