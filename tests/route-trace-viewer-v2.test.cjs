'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const {MAX_HTML,renderRouteTraceHtml}=require(root+'/dist/SplineRouteTraceViewer');
const idle={state:'idle',phase:null,pendingStart:false,ownsActiveCommand:false,directional:false,repeat:false,
 committedWaypointCount:0,firstPassWaypointCount:0,executionIndex:null,authoredWaypointIndex:null,targetProgress:null,
 requiredArrivalDirection:null,completedArrivals:0,arrivalCompletedPasses:0,completedDirectionalCycles:0,
 remainingArrivalsThisPass:null,dwellRemainingSeconds:0,retryCount:0,retryBudget:0,retryRemainingSeconds:0,
 waitingForTraffic:false,followerPlaying:null,travelDirection:null,lastError:''};
const active={...idle,state:'traveling',phase:'traveling',ownsActiveCommand:true,committedWaypointCount:1,firstPassWaypointCount:1,
 executionIndex:0,authoredWaypointIndex:0,targetProgress:.5,remainingArrivalsThisPass:1,retryBudget:2,followerPlaying:true,travelDirection:1};
const badText='</pre><script>alert(1)</script><img src=x onerror=alert(2)>';
const failed={...active,state:'failed',phase:null,ownsActiveCommand:false,remainingArrivalsThisPass:null,
 followerPlaying:null,travelDirection:null,lastError:badText};
const trace={schema:'cocos-splines/route-itinerary-trace/v1',label:badText,capacity:4,recording:false,stopReason:'manual',
 elapsedSeconds:5,totalSamples:6,droppedSamples:2,invalidTicks:1,samples:[
 {sequence:2,elapsedSeconds:2,telemetry:active},{sequence:3,elapsedSeconds:3,telemetry:{...active,waitingForTraffic:true}},
 {sequence:4,elapsedSeconds:5,telemetry:failed},{sequence:5,elapsedSeconds:5,telemetry:failed}]};
const hash='a'.repeat(64),html=renderRouteTraceHtml(trace,hash);
assert.equal(renderRouteTraceHtml(trace,hash),html);
assert.match(html,/NOT CERTIFIED/);assert.match(html,/DROPPED_PREFIX/);assert.match(html,/INVALID_TICKS_SKIPPED/);
assert.match(html,/FAILED_SAMPLE/);assert.match(html,/Traffic wait/);assert.match(html,/Input SHA-256: a{64}/);
assert.match(html,/Content-Security-Policy/);assert.match(html,/default-src 'none'/);
assert(!html.includes('<script'));assert(!html.includes('<img'));assert(html.includes('&lt;script&gt;'));
assert(!html.includes('id="sample-0"'));assert(!html.includes('id="sample-1"'));
for(const n of [2,3,4,5])assert.equal((html.match(new RegExp('id="sample-'+n+'"','g'))||[]).length,1);
for(const m of html.matchAll(/href="#(sample-\d+)"/g))assert(html.includes('id="'+m[1]+'"'));
assert.equal((html.match(/<rect /g)||[]).length,2);
const empty={...trace,recording:false,stopReason:'capture-error',totalSamples:0,droppedSamples:0,invalidTicks:0,elapsedSeconds:0,samples:[]};
assert.match(renderRouteTraceHtml(empty),/No retained samples/);
const single={...trace,capacity:1,samples:trace.samples.slice(-1),droppedSamples:5};
assert.match(renderRouteTraceHtml(single),/No positive retained interval/);
const full={...trace,capacity:512,totalSamples:512,droppedSamples:0,recording:true,stopReason:null,elapsedSeconds:511,
 samples:Array.from({length:512},(_,sequence)=>({sequence,elapsedSeconds:sequence,telemetry:{...idle,lastError:'<>&"'.repeat(128)}}))};
assert(Buffer.byteLength(renderRouteTraceHtml(full),'utf8')<=MAX_HTML);
assert.throws(()=>renderRouteTraceHtml(trace,'x'),/SHA-256/);
assert.throws(()=>renderRouteTraceHtml({...trace,droppedSamples:0}),/Invalid/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'route-viewer-'));
try{
 const file=path.join(dir,'trace.json'),cli=path.join(root,'docs/native-qa/view-route-trace.cjs');
 fs.writeFileSync(file,JSON.stringify(trace));
 const run=()=>cp.spawnSync(process.execPath,[cli,file],{encoding:'utf8'});
 const p=run();assert.equal(p.status,0,p.stderr);assert(p.stdout.includes(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')));
 fs.writeFileSync(file,'{}');assert.equal(run().status,2);
 assert.equal(cp.spawnSync(process.execPath,[cli],{encoding:'utf8'}).status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('ROUTE TRACE VIEWER PASS: deterministic offline HTML, coverage, anchors, escaping, no scripts, bounded render and CLI.');
