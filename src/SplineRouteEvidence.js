'use strict';
// Offline observation only. No Cocos imports, Scene access or replay.
const {validateRouteTelemetry}=require('./SplineRouteTelemetry');
const SCHEMA='cocos-splines/route-itinerary-evidence/v1';
const MAX_CODE_UNITS=128*1024,MAX_BYTES=MAX_CODE_UNITS*3;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const num=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;
const plain=(s,allowEmpty=false)=>typeof s==='string'&&(allowEmpty||s.length>0)&&s.length<=128&&!/[\u0000-\u001f\u007f]/.test(s);
const uuid=s=>s===null||plain(s);
function normalizeRouteEvidence(value){
 check(value&&value.schema===SCHEMA&&plain(value.label,true)&&uuid(value.controllerNodeUuid)&&
  (value.sampleTimeSeconds===null||num(value.sampleTimeSeconds,Number.MAX_VALUE)),'Invalid route evidence metadata/schema.');
 const t=validateRouteTelemetry(value.telemetry),n=t.committedWaypointCount;
 check(Array.isArray(value.committedWaypoints)&&value.committedWaypoints.length===n&&
  (n?num(value.committedRetryDelaySeconds,60)&&value.committedRetryDelaySeconds>=.05:value.committedRetryDelaySeconds===null),
  'Invalid committed itinerary configuration.');
 const seen=new Set();
 const rows=Array.from(value.committedWaypoints,(r,i)=>{
  check(r&&r.executionIndex===i&&count(r.authoredWaypointIndex,127)&&!seen.has(r.authoredWaypointIndex)&&
   uuid(r.splineNodeUuid)&&num(r.targetProgress,1)&&num(r.dwellSeconds,3600)&&
   (t.directional?r.requiredArrivalDirection===1||r.requiredArrivalDirection===-1:
    r.requiredArrivalDirection===null&&r.authoredWaypointIndex===i),'Invalid committed waypoint row '+i+'.');
  seen.add(r.authoredWaypointIndex);
  return {executionIndex:i,authoredWaypointIndex:r.authoredWaypointIndex,splineNodeUuid:r.splineNodeUuid,
   targetProgress:r.targetProgress,dwellSeconds:r.dwellSeconds,requiredArrivalDirection:r.requiredArrivalDirection};
 });
 if(t.directional){
  const ordered=[...seen].sort((a,b)=>a-b);
  check(ordered.every((x,i)=>x===ordered[0]+i)&&(!t.repeat||ordered[0]===0&&rows[0].authoredWaypointIndex===0),
   'Invalid directional authored suffix.');
 }
 if(t.executionIndex!==null){
  const r=rows[t.executionIndex];
  check(r&&r.authoredWaypointIndex===t.authoredWaypointIndex&&r.targetProgress===t.targetProgress&&
   r.requiredArrivalDirection===t.requiredArrivalDirection&&t.dwellRemainingSeconds<=r.dwellSeconds,
   'Telemetry target or dwell does not match committed row.');
 }
 check(t.retryRemainingSeconds<=(value.committedRetryDelaySeconds??0),'Retry clock exceeds committed delay.');
 return {schema:SCHEMA,label:value.label,sampleTimeSeconds:value.sampleTimeSeconds,
  controllerNodeUuid:value.controllerNodeUuid,telemetry:t,committedRetryDelaySeconds:value.committedRetryDelaySeconds,committedWaypoints:rows};
}
function parseRouteEvidence(raw){
 check(typeof raw==='string'&&raw.length<=MAX_CODE_UNITS&&Buffer.byteLength(raw,'utf8')<=MAX_BYTES,'Route evidence exceeds size budget.');
 return normalizeRouteEvidence(JSON.parse(raw));
}
const configKeys=['directional','repeat','committedWaypointCount','firstPassWaypointCount','retryBudget'];
const rowKeys=['authoredWaypointIndex','splineNodeUuid','targetProgress','dwellSeconds','requiredArrivalDirection'];
const metadata=e=>({label:e.label,sampleTimeSeconds:e.sampleTimeSeconds,controllerNodeUuid:e.controllerNodeUuid});
function diffFields(a,b,keys){
 return keys.filter(k=>a[k]!==b[k]).map(field=>({field,before:a[field],after:b[field]}));
}
/** Exact reported-value comparison. UUIDs are observations, not an identity
 * mapping. Row pairing by execution index deliberately exposes reordering. */
function compareRouteEvidence(before,after){
 const a=normalizeRouteEvidence(before),b=normalizeRouteEvidence(after);
 const config=diffFields(a.telemetry,b.telemetry,configKeys);
 config.push(...diffFields(a,b,['committedRetryDelaySeconds']));
 const rowChanges=[];
 for(let i=0;i<Math.max(a.committedWaypoints.length,b.committedWaypoints.length);i++){
  const x=a.committedWaypoints[i],y=b.committedWaypoints[i];
  if(!x||!y)rowChanges.push({executionIndex:i,status:x?'ONLY_BEFORE':'ONLY_AFTER',before:x??null,after:y??null});
  else{
   const fields=diffFields(x,y,rowKeys);
   if(fields.length)rowChanges.push({executionIndex:i,status:'CHANGED',fields});
  }
 }
 const state=diffFields(a.telemetry,b.telemetry,Object.keys(a.telemetry).filter(k=>!configKeys.includes(k)));
 const configurationChanged=config.length>0||rowChanges.length>0;
 const sameController=a.controllerNodeUuid!==null&&a.controllerNodeUuid===b.controllerNodeUuid;
 const sampleTimeMatch=a.sampleTimeSeconds!==null&&a.sampleTimeSeconds===b.sampleTimeSeconds;
 const identity=a.controllerNodeUuid===null||b.controllerNodeUuid===null?'UNAVAILABLE':sameController?'REPORTED_MATCH':'REPORTED_DIFFERENT';
 const clock=a.sampleTimeSeconds===null||b.sampleTimeSeconds===null?'UNAVAILABLE':sampleTimeMatch?'REPORTED_MATCH':'REPORTED_DIFFERENT';
 const comparableCounts=!configurationChanged&&sameController&&a.committedWaypoints.length>0;
 const deltas=comparableCounts?Object.fromEntries(['completedArrivals','arrivalCompletedPasses','completedDirectionalCycles','retryCount'].map(k=>[k,b.telemetry[k]-a.telemetry[k]])):null;
 return {schema:'cocos-splines/route-itinerary-comparison/v1',
  status:configurationChanged||state.length||identity==='REPORTED_DIFFERENT'?'OBSERVED_DIFFERENCES':'OBSERVED_MATCH',
  nativeAcceptance:'NOT_CERTIFIED',
  scope:'Exact reported snapshots only; no topology, native origin, session identity, clock alignment, performance or replay equivalence is established.',
  before:metadata(a),after:metadata(b),controllerUuidComparison:identity,sampleTimeComparison:clock,
  configurationChanged,configurationChanges:config,waypointChanges:rowChanges,telemetryChanges:state,
  reportedCounterDeltas:deltas};
}
module.exports={MAX_CODE_UNITS,MAX_BYTES,normalizeRouteEvidence,parseRouteEvidence,compareRouteEvidence};
