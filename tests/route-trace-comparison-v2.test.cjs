'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const {compareRouteTraces}=require(root+'/dist/SplineRouteTraceComparison');
const active={state:'traveling',phase:'traveling',pendingStart:false,ownsActiveCommand:true,directional:true,repeat:true,
 committedWaypointCount:1,firstPassWaypointCount:1,executionIndex:0,authoredWaypointIndex:0,targetProgress:.5,
 requiredArrivalDirection:1,completedArrivals:0,arrivalCompletedPasses:0,completedDirectionalCycles:0,
 remainingArrivalsThisPass:1,dwellRemainingSeconds:0,retryCount:0,retryBudget:2,retryRemainingSeconds:0,
 waitingForTraffic:false,followerPlaying:true,travelDirection:1,lastError:''};
const dwell={...active,state:'dwelling',phase:'dwelling',completedArrivals:1,arrivalCompletedPasses:1,remainingArrivalsThisPass:0,dwellRemainingSeconds:.5,followerPlaying:false};
const trace=(label,wait)=>({schema:'cocos-splines/route-itinerary-trace/v1',label,capacity:8,recording:false,stopReason:'manual',
 elapsedSeconds:6,totalSamples:5,droppedSamples:0,invalidTicks:0,samples:[
 {sequence:0,elapsedSeconds:0,telemetry:active},{sequence:1,elapsedSeconds:1,telemetry:{...active,waitingForTraffic:true}},
 {sequence:2,elapsedSeconds:1+wait,telemetry:active},{sequence:3,elapsedSeconds:6,telemetry:dwell},{sequence:4,elapsedSeconds:6,telemetry:dwell}]});
const a=trace('before',3),b=trace('after',1),copy=x=>JSON.parse(JSON.stringify(x));
let r=compareRouteTraces(a,b);
assert.equal(r.status,'OBSERVED_WINDOWS_COMPARABLE');assert.deepEqual(r.blockers,[]);
assert.equal(r.durations.find(x=>x.mode==='traffic-wait').deltaSeconds,-2);
assert.equal(r.durations.find(x=>x.mode==='traveling').deltaSeconds,2);
assert.equal(r.counters.find(x=>x.field==='completedArrivals').delta,0);
assert.equal(r.nativeAcceptance,'NOT_CERTIFIED');
assert.deepEqual(compareRouteTraces(a,b),r);
assert.equal(compareRouteTraces(b,a).durations.find(x=>x.mode==='traffic-wait').deltaSeconds,2);
const limited=(x,reason)=>{const q=compareRouteTraces(a,x);assert.equal(q.status,'LIMITED_OBSERVATIONS');assert(q.blockers.includes(reason),q.blockers.join(','));assert(q.durations.every(d=>d.deltaSeconds===null));assert(q.counters.every(d=>d.delta===null));};
limited({...b,capacity:3,droppedSamples:2,samples:b.samples.slice(2)},'AFTER_DROPPED_PREFIX');
limited({...b,recording:true,stopReason:null},'AFTER_RECORDING_NOT_FINISHED');
limited({...b,invalidTicks:1},'AFTER_INVALID_TICKS_SKIPPED');
limited({...b,stopReason:'capture-error',elapsedSeconds:8},'AFTER_UNSAMPLED_TAIL');
const longer=copy(b);longer.elapsedSeconds=7;longer.samples[3].elapsedSeconds=7;longer.samples[4].elapsedSeconds=7;limited(longer,'UNEQUAL_RETAINED_DURATION');
const config=copy(b);config.samples.forEach(s=>s.telemetry.retryBudget=3);limited(config,'ENDPOINT_CONFIGURATION_DIFFERS');
const changed=copy(b);changed.samples[1].telemetry.retryBudget=3;limited(changed,'AFTER_CONFIGURATION_CHANGE');
const reset=copy(b);reset.samples[4].telemetry={...active};limited(reset,'AFTER_COUNTER_DECREASE');
const empty={...b,stopReason:'capture-error',elapsedSeconds:0,totalSamples:0,samples:[]};limited(empty,'AFTER_NO_POSITIVE_INTERVAL');
assert.throws(()=>compareRouteTraces(a,{...b,droppedSamples:1}),/Invalid/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'route-trace-compare-'));
try{
 const x=path.join(dir,'before.json'),y=path.join(dir,'after.json'),cli=path.join(root,'docs/native-qa/compare-route-traces.cjs');
 fs.writeFileSync(x,JSON.stringify(a));fs.writeFileSync(y,JSON.stringify(b));
 const run=()=>cp.spawnSync(process.execPath,[cli,x,y],{encoding:'utf8'});
 let p=run();assert.equal(p.status,0,p.stderr);assert.equal(JSON.parse(p.stdout).inputSha256.before,crypto.createHash('sha256').update(fs.readFileSync(x)).digest('hex'));
 fs.writeFileSync(y,JSON.stringify(empty));assert.equal(run().status,1);
 fs.writeFileSync(y,'{}');assert.equal(run().status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('ROUTE TRACE COMPARISON PASS: independent windows, duration/counter deltas, limited coverage gates and CLI.');
