'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const {parseRouteTrace,analyzeRouteTrace,MAX_CODE_UNITS,MAX_BYTES}=require(root+'/dist/SplineRouteTraceAnalysis');
const idle={state:'idle',phase:null,pendingStart:false,ownsActiveCommand:false,directional:false,repeat:false,
 committedWaypointCount:0,firstPassWaypointCount:0,executionIndex:null,authoredWaypointIndex:null,targetProgress:null,
 requiredArrivalDirection:null,completedArrivals:0,arrivalCompletedPasses:0,completedDirectionalCycles:0,
 remainingArrivalsThisPass:null,dwellRemainingSeconds:0,retryCount:0,retryBudget:0,retryRemainingSeconds:0,
 waitingForTraffic:false,followerPlaying:null,travelDirection:null,lastError:''};
const active={...idle,state:'traveling',phase:'traveling',ownsActiveCommand:true,committedWaypointCount:1,firstPassWaypointCount:1,
 executionIndex:0,authoredWaypointIndex:0,targetProgress:.5,remainingArrivalsThisPass:1,retryBudget:2,followerPlaying:true,travelDirection:1};
const dwell={...active,state:'dwelling',phase:'dwelling',completedArrivals:1,arrivalCompletedPasses:1,remainingArrivalsThisPass:0,dwellRemainingSeconds:1,followerPlaying:false};
const terminal={...dwell,state:'completed',phase:null,ownsActiveCommand:false,remainingArrivalsThisPass:null,dwellRemainingSeconds:0,followerPlaying:null,travelDirection:null};
const samples=[[0,idle],[1,active],[2,{...active,waitingForTraffic:true}],[5,{...active,state:'paused',followerPlaying:false,waitingForTraffic:true}],
 [7,{...active,state:'retrying',phase:'retrying',retryRemainingSeconds:.5,followerPlaying:false}],[8,dwell],[9,terminal],[9,terminal]];
const base={schema:'cocos-splines/route-itinerary-trace/v1',label:'fixture',capacity:8,recording:false,stopReason:'manual',
 elapsedSeconds:9,totalSamples:8,droppedSamples:0,invalidTicks:0,samples:samples.map(([elapsedSeconds,telemetry],sequence)=>({sequence,elapsedSeconds,telemetry}))};
const copy=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(parseRouteTrace(JSON.stringify(base)),base);
let r=analyzeRouteTrace(base);
assert.deepEqual(r.secondsByMode,{idle:1,traveling:1,'traffic-wait':3,dwelling:1,retrying:1,paused:2,completed:0,failed:0,unowned:0});
assert.equal(r.coverage.retainedIntervalSeconds,9);assert.equal(r.coverage.zeroDurationIntervals,1);
assert.equal(r.coverage.maxSampleIntervalSeconds,3);assert.equal(r.counters.positiveArrivalChanges,1);
assert.equal(r.segments.length,6);assert.equal(r.transitions.length,6);assert.equal(r.nativeAcceptance,'NOT_CERTIFIED');
const wrap={...base,capacity:3,droppedSamples:5,samples:base.samples.slice(5),invalidTicks:2};
r=analyzeRouteTrace(wrap);assert.equal(r.coverage.unobservedPrefixSeconds,8);assert.equal(r.coverage.retainedIntervalSeconds,1);
assert.equal(r.secondsByMode.dwelling,1);assert(r.notes.includes('DROPPED_PREFIX'));assert(r.notes.includes('INVALID_TICKS_SKIPPED'));
const fault={...wrap,stopReason:'capture-error',elapsedSeconds:12};
r=analyzeRouteTrace(fault);assert.equal(r.coverage.unobservedTailSeconds,3);assert(r.notes.includes('RECORDER_FAULT'));
const empty={...base,stopReason:'capture-error',elapsedSeconds:0,totalSamples:0,samples:[]};
r=analyzeRouteTrace(empty);assert.equal(r.coverage.firstSampleSeconds,null);assert(r.notes.includes('INSUFFICIENT_INTERVALS'));
const one={...base,capacity:1,totalSamples:8,droppedSamples:7,samples:base.samples.slice(-1)};
assert.equal(analyzeRouteTrace(one).coverage.retainedIntervalSeconds,0);
const reset={...base,recording:true,stopReason:null,samples:[...base.samples.slice(0,7),{sequence:7,elapsedSeconds:9,telemetry:idle}]};
r=analyzeRouteTrace(reset);assert.equal(r.counters.arrivalCounterDrops,1);assert(r.notes.includes('RECORDING_NOT_FINISHED'));
assert(r.observations.some(o=>o.kind==='ARRIVAL_COUNTER_DECREASE'));
for(const change of [
 x=>x.schema='bad',x=>x.capacity=513,x=>x.droppedSamples=1,x=>x.samples.pop(),x=>x.samples[0].sequence=1,
 x=>x.samples[1].elapsedSeconds=-1,x=>x.samples[1].elapsedSeconds=6,x=>x.elapsedSeconds=10,
 x=>x.recording=true,x=>x.samples[7].elapsedSeconds=8,x=>x.samples[2].telemetry.waitingForTraffic='yes',
 x=>x.label='bad\nlabel',x=>x.invalidTicks=-1
]){const bad=copy(base);change(bad);assert.throws(()=>parseRouteTrace(JSON.stringify(bad)),/Invalid|differs|Final/);}
assert.throws(()=>parseRouteTrace(' '.repeat(MAX_CODE_UNITS+1)),/size/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'route-trace-analysis-'));
try{
 const file=path.join(dir,'trace.json'),cli=path.join(root,'docs/native-qa/analyze-route-trace.cjs');
 fs.writeFileSync(file,JSON.stringify(base));
 const run=()=>cp.spawnSync(process.execPath,[cli,file],{encoding:'utf8'});
 let p=run();assert.equal(p.status,0,p.stderr);
 assert.equal(JSON.parse(p.stdout).inputSha256,crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
 fs.writeFileSync(file,Buffer.from([0xff]));assert.equal(run().status,2);
 fs.writeFileSync(file,Buffer.alloc(MAX_BYTES+1));assert.equal(run().status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('ROUTE TRACE ANALYSIS PASS: retained intervals, state estimates, wrap, fault, reset observations, bounds and CLI.');
