'use strict';
const {validateRouteTelemetry}=require('./SplineRouteTelemetry');
const SCHEMA='cocos-splines/route-itinerary-trace/v1',MAX_CODE_UNITS=2*1024*1024,MAX_BYTES=MAX_CODE_UNITS*3;
const count=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const time=n=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER;
const check=(ok,message)=>{if(!ok)throw Error(message);};
function normalizeRouteTrace(v){
 check(v&&v.schema===SCHEMA&&typeof v.label==='string'&&v.label.length<=128&&
  !/[\u0000-\u001f\u007f]/.test(v.label)&&count(v.capacity,512)&&v.capacity>0&&
  typeof v.recording==='boolean'&&(v.recording?v.stopReason===null:['manual','disabled','capture-error','clock-overflow'].includes(v.stopReason))&&
  time(v.elapsedSeconds)&&count(v.totalSamples)&&count(v.droppedSamples)&&count(v.invalidTicks)&&Array.isArray(v.samples),
  'Invalid route trace metadata/schema.');
 const n=Math.min(v.totalSamples,v.capacity),dropped=v.totalSamples-n;
 check(v.samples.length===n&&v.droppedSamples===dropped,'Invalid retained trace sample count.');
 check(n>0||v.stopReason==='capture-error'&&v.elapsedSeconds===0&&v.invalidTicks===0,'Invalid empty trace.');
 let previous=0;
 const samples=Array.from(v.samples,(s,i)=>{
  check(s&&s.sequence===dropped+i&&time(s.elapsedSeconds)&&s.elapsedSeconds>=previous&&s.elapsedSeconds<=v.elapsedSeconds&&
   (s.sequence!==0||s.elapsedSeconds===0),'Invalid trace sequence/time at sample '+i+'.');
  previous=s.elapsedSeconds;
  return {sequence:s.sequence,elapsedSeconds:s.elapsedSeconds,telemetry:validateRouteTelemetry(s.telemetry)};
 });
 if(n&&v.stopReason!=='capture-error')check(previous===v.elapsedSeconds,'Trace clock differs from last sample.');
 if(v.stopReason==='manual'||v.stopReason==='disabled'){
  check(v.totalSamples>=2,'Missing final trace observation.');
  if(n>1)check(samples[n-2].elapsedSeconds===previous,'Final observation must share the trace clock.');
 }
 return {schema:SCHEMA,label:v.label,capacity:v.capacity,recording:v.recording,stopReason:v.stopReason,
  elapsedSeconds:v.elapsedSeconds,totalSamples:v.totalSamples,droppedSamples:dropped,invalidTicks:v.invalidTicks,samples};
}
function parseRouteTrace(raw){
 check(typeof raw==='string'&&raw.length<=MAX_CODE_UNITS&&Buffer.byteLength(raw,'utf8')<=MAX_BYTES,'Route trace exceeds size budget.');
 return normalizeRouteTrace(JSON.parse(raw));
}
const modes=['idle','traveling','traffic-wait','dwelling','retrying','paused','completed','failed','unowned'];
function classify(t){
 if(t.phase&&!t.ownsActiveCommand)return 'unowned';
 if(t.state==='traveling'&&t.waitingForTraffic)return 'traffic-wait';
 return t.state;
}
/** Previous-sample hold estimate only. No assumption about exact transition
 * times or a single continuous execution. Every interval has two observed
 * endpoints; dropped prefix and unsampled tail are excluded. */
function analyzeRouteTrace(value){
 const v=normalizeRouteTrace(value),s=v.samples,n=s.length;
 const secondsByMode=Object.fromEntries(modes.map(k=>[k,0])),samplesByMode={...secondsByMode};
 const transitions=[],segments=[],observations=[];
 const first=s[0]?.elapsedSeconds??null,last=s[n-1]?.elapsedSeconds??null;
 let maxInterval=0,zeroIntervals=0,positiveArrivalChanges=0,arrivalCounterDrops=0;
 const configKeys=['directional','repeat','committedWaypointCount','firstPassWaypointCount','retryBudget'];
 for(let i=0;i<n;i++){
  const a=s[i],t=a.telemetry,mode=classify(t);
  samplesByMode[mode]++;
  if(t.phase&&!t.ownsActiveCommand)observations.push({sequence:a.sequence,kind:'ACTIVE_WITHOUT_OWNERSHIP'});
  if(t.state==='failed')observations.push({sequence:a.sequence,kind:'FAILED_SAMPLE'});
  if(i===0)continue;
  const b=s[i-1],p=b.telemetry,prior=classify(p),dt=a.elapsedSeconds-b.elapsedSeconds;
  secondsByMode[prior]+=dt;maxInterval=Math.max(maxInterval,dt);if(dt===0)zeroIntervals++;
  // Coalesce only adjacent intervals with identical previous-sample mode.
  if(dt>0){
   const seg=segments[segments.length-1];
   if(seg&&seg.mode===prior&&seg.endSeconds===b.elapsedSeconds){
    seg.endSeconds=a.elapsedSeconds;seg.endSequence=a.sequence;
   }else segments.push({mode:prior,startSeconds:b.elapsedSeconds,endSeconds:a.elapsedSeconds,startSequence:b.sequence,endSequence:a.sequence});
  }
  const changedFields=['state','phase','waitingForTraffic','ownsActiveCommand','authoredWaypointIndex','requiredArrivalDirection','completedArrivals','retryCount'].filter(k=>p[k]!==t[k]);
  if(changedFields.length)transitions.push({fromSequence:b.sequence,toSequence:a.sequence,fromSeconds:b.elapsedSeconds,toSeconds:a.elapsedSeconds,fromMode:prior,toMode:mode,changedFields});
  const delta=t.completedArrivals-p.completedArrivals;
  if(delta>0)positiveArrivalChanges+=1;
  if(delta<0){arrivalCounterDrops++;observations.push({sequence:a.sequence,kind:'ARRIVAL_COUNTER_DECREASE',previous:p.completedArrivals,current:t.completedArrivals});}
  if(delta>1)observations.push({sequence:a.sequence,kind:'ARRIVAL_COUNTER_JUMP',previous:p.completedArrivals,current:t.completedArrivals});
  if(configKeys.some(k=>p[k]!==t[k]))observations.push({sequence:a.sequence,kind:'REPORTED_CONFIGURATION_CHANGE'});
 }
 const notes=[];
 if(v.droppedSamples)notes.push('DROPPED_PREFIX');
 if(v.invalidTicks)notes.push('INVALID_TICKS_SKIPPED');
 if(v.recording)notes.push('RECORDING_NOT_FINISHED');
 if(v.stopReason==='capture-error'||v.stopReason==='clock-overflow')notes.push('RECORDER_FAULT');
 if(n<2)notes.push('INSUFFICIENT_INTERVALS');
 if(last!==null&&last<v.elapsedSeconds)notes.push('UNSAMPLED_TAIL');
 return {schema:'cocos-splines/route-itinerary-trace-analysis/v1',label:v.label,
  nativeAcceptance:'NOT_CERTIFIED',scope:'Previous-sample hold estimates on retained tick-clock intervals only; not actual event times, wall time, session continuity or movement time.',
  coverage:{recording:v.recording,stopReason:v.stopReason,totalSamples:v.totalSamples,retainedSamples:n,droppedSamples:v.droppedSamples,invalidTicks:v.invalidTicks,
   elapsedSeconds:v.elapsedSeconds,firstSampleSeconds:first,lastSampleSeconds:last,
   retainedIntervalSeconds:n?last-first:0,unobservedPrefixSeconds:first,unobservedTailSeconds:n?v.elapsedSeconds-last:null,
   maxSampleIntervalSeconds:maxInterval,zeroDurationIntervals:zeroIntervals},
  secondsByMode,samplesByMode,segments,transitions,observations,notes,
  counters:{firstObservedArrivals:s[0]?.telemetry.completedArrivals??null,lastObservedArrivals:s[n-1]?.telemetry.completedArrivals??null,
   positiveArrivalChanges,arrivalCounterDrops}};
}
module.exports={MAX_CODE_UNITS,MAX_BYTES,normalizeRouteTrace,parseRouteTrace,analyzeRouteTrace};
