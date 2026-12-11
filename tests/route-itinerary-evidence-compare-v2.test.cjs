'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const {parseRouteEvidence,compareRouteEvidence,MAX_CODE_UNITS,MAX_BYTES}=require(root+'/dist/SplineRouteEvidence');
const idle={state:'idle',phase:null,pendingStart:false,ownsActiveCommand:false,directional:false,repeat:false,
 committedWaypointCount:0,firstPassWaypointCount:0,executionIndex:null,authoredWaypointIndex:null,targetProgress:null,
 requiredArrivalDirection:null,completedArrivals:0,arrivalCompletedPasses:0,completedDirectionalCycles:0,
 remainingArrivalsThisPass:null,dwellRemainingSeconds:0,retryCount:0,retryBudget:0,retryRemainingSeconds:0,
 waitingForTraffic:false,followerPlaying:null,travelDirection:null,lastError:''};
const base={schema:'cocos-splines/route-itinerary-evidence/v1',label:'before',sampleTimeSeconds:0,
 controllerNodeUuid:'route',telemetry:{...idle,state:'traveling',phase:'traveling',ownsActiveCommand:true,directional:true,
 repeat:true,committedWaypointCount:2,firstPassWaypointCount:2,executionIndex:0,authoredWaypointIndex:0,
 targetProgress:.4,requiredArrivalDirection:1,remainingArrivalsThisPass:2,retryBudget:2,followerPlaying:true,travelDirection:1},
 committedRetryDelaySeconds:.5,committedWaypoints:[
 {executionIndex:0,authoredWaypointIndex:0,splineNodeUuid:'A',targetProgress:.4,dwellSeconds:1,requiredArrivalDirection:1},
 {executionIndex:1,authoredWaypointIndex:1,splineNodeUuid:'B',targetProgress:.6,dwellSeconds:2,requiredArrivalDirection:-1}]};
const copy=x=>JSON.parse(JSON.stringify(x)),parse=x=>parseRouteEvidence(JSON.stringify(x));
assert.deepEqual(parse(base),base);
const identical=compareRouteEvidence(base,{...base,label:'after',sampleTimeSeconds:5});
assert.equal(identical.status,'OBSERVED_MATCH');assert.equal(identical.sampleTimeComparison,'REPORTED_DIFFERENT');
assert.equal(identical.nativeAcceptance,'NOT_CERTIFIED');
const changed=copy(base);changed.telemetry.waitingForTraffic=true;
let report=compareRouteEvidence(base,changed);assert.equal(report.status,'OBSERVED_DIFFERENCES');
assert(!report.configurationChanged);assert.deepEqual(report.telemetryChanges,[{field:'waitingForTraffic',before:false,after:true}]);
assert.equal(report.reportedCounterDeltas.completedArrivals,0);
changed.committedWaypoints[1].dwellSeconds=3;report=compareRouteEvidence(base,changed);
assert(report.configurationChanged);assert.equal(report.reportedCounterDeltas,null);
assert.equal(report.waypointChanges[0].fields[0].field,'dwellSeconds');
const other={...base,controllerNodeUuid:'other'};assert.equal(compareRouteEvidence(base,other).controllerUuidComparison,'REPORTED_DIFFERENT');
assert.equal(compareRouteEvidence(base,other).reportedCounterDeltas,null);
const noId={...base,controllerNodeUuid:null};assert.equal(compareRouteEvidence(noId,noId).controllerUuidComparison,'UNAVAILABLE');
assert.equal(compareRouteEvidence(noId,noId).reportedCounterDeltas,null);
const dwell=copy(base);Object.assign(dwell.telemetry,{state:'paused',phase:'dwelling',completedArrivals:1,
 remainingArrivalsThisPass:1,dwellRemainingSeconds:.5,followerPlaying:false});
assert.equal(compareRouteEvidence(base,dwell).reportedCounterDeltas.completedArrivals,1);
const stopped={...base,telemetry:idle,committedRetryDelaySeconds:null,committedWaypoints:[]};
assert.deepEqual(parse(stopped),stopped);assert.equal(compareRouteEvidence(base,stopped).waypointChanges.length,2);
const suffix=copy(base);suffix.telemetry.repeat=false;suffix.telemetry.authoredWaypointIndex=4;
suffix.committedWaypoints[0].authoredWaypointIndex=4;suffix.committedWaypoints[1].authoredWaypointIndex=3;
assert.deepEqual(parse(suffix),suffix);
const ordinary=copy(base);Object.assign(ordinary.telemetry,{directional:false,firstPassWaypointCount:1,executionIndex:1,authoredWaypointIndex:1,targetProgress:.6,requiredArrivalDirection:null,remainingArrivalsThisPass:1});
ordinary.committedWaypoints.forEach(r=>r.requiredArrivalDirection=null);
assert.deepEqual(parse(ordinary),ordinary);
for(const change of [
 x=>x.schema='wrong',x=>x.label='bad\nlabel',x=>x.sampleTimeSeconds=-1,x=>x.controllerNodeUuid='x'.repeat(129),
 x=>x.committedRetryDelaySeconds=.01,x=>x.committedWaypoints.pop(),x=>x.committedWaypoints[1].executionIndex=0,
 x=>x.committedWaypoints[1].authoredWaypointIndex=0,x=>x.committedWaypoints[1].authoredWaypointIndex=3,
 x=>x.committedWaypoints[0].targetProgress=.5,x=>x.committedWaypoints[0].requiredArrivalDirection=-1,
 x=>x.committedWaypoints[1].dwellSeconds=3601,x=>x.telemetry.completedDirectionalCycles=9,
 x=>{x.telemetry.state='retrying';x.telemetry.phase='retrying';x.telemetry.retryRemainingSeconds=1;}
]){const bad=copy(base);change(bad);assert.throws(()=>parse(bad),/Invalid|does not match|exceeds/);}
const badDwell=copy(dwell);badDwell.telemetry.dwellRemainingSeconds=1.1;assert.throws(()=>parse(badDwell),/dwell/);
assert.throws(()=>parseRouteEvidence(' '.repeat(MAX_CODE_UNITS+1)),/size/);
const max=copy(ordinary);Object.assign(max.telemetry,{committedWaypointCount:128,firstPassWaypointCount:1,executionIndex:127,authoredWaypointIndex:127,targetProgress:.5});
max.committedWaypoints=Array.from({length:128},(_,i)=>({executionIndex:i,authoredWaypointIndex:i,splineNodeUuid:'路'.repeat(128),targetProgress:.5,dwellSeconds:0,requiredArrivalDirection:null}));
assert.equal(parse(max).committedWaypoints.length,128);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'route-evidence-'));
try{
 const a=path.join(dir,'a.json'),b=path.join(dir,'b.json'),cli=path.join(root,'docs/native-qa/compare-route-itinerary.cjs');
 fs.writeFileSync(a,JSON.stringify(base));fs.writeFileSync(b,JSON.stringify(base));
 const run=()=>cp.spawnSync(process.execPath,[cli,a,b],{encoding:'utf8'});
 let p=run();assert.equal(p.status,0,p.stderr);
 assert.equal(JSON.parse(p.stdout).inputSha256.before,crypto.createHash('sha256').update(fs.readFileSync(a)).digest('hex'));
 fs.writeFileSync(b,JSON.stringify(changed));p=run();assert.equal(p.status,1,p.stderr);
 fs.writeFileSync(b,Buffer.from([0xff]));assert.equal(run().status,2);
 fs.writeFileSync(b,Buffer.alloc(MAX_BYTES+1));assert.equal(run().status,2);
 assert.equal(cp.spawnSync(process.execPath,[cli,a],{encoding:'utf8'}).status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('ROUTE EVIDENCE COMPARE PASS: schema, committed rows, observation deltas, bounds, hashes, CLI exit codes.');
