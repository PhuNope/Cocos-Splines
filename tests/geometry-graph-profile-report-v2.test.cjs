'use strict';
const assert=require('node:assert/strict');
const {formatGeometryGraphProfile}=require('../src/SplineGeometryGraphProfileReport');
const timings=[
 {id:'source',type:'spline',cached:false,durationMs:.25},
 {id:'road',type:'ribbon',cached:false,durationMs:1.125},
 {id:'outputRoad',type:'output',cached:false,durationMs:.125},
];
const success={graphVersion:2,outputId:'outputRoad',sampledFrames:16,
 cold:{totalMs:1.5,computed:3,reused:0,nodes:timings},
 warm:{totalMs:0,computed:0,reused:3,nodes:timings.map(t=>({...t,cached:true,durationMs:0}))}};
const report=formatGeometryGraphProfile(success);
assert(report.includes('Graph v2 · Output: outputRoad · sampled frames: 16'));
assert(report.includes('Cold CPU: 1.500 ms'));
assert(report.includes('Warm CPU: 0.000 ms'));
assert(report.includes('road (ribbon) | 1.125 ms | cached'));
assert(report.includes('excludes frame sampling'));
assert(!report.includes('<'));
const rollTimings=[timings[0],{id:'transform',type:'transform',cached:false,durationMs:.5},...timings.slice(1)];
const roll={...success,cold:{totalMs:2,computed:4,reused:0,nodes:rollTimings},
 warm:{totalMs:0,computed:0,reused:4,nodes:rollTimings.map(n=>({...n,cached:true,durationMs:0}))},
 rollSampling:[{id:'transform',sampledSegments:15,thresholdDegrees:45,maxTravelDegrees:90,totalTravelDegrees:720,
 overBudgetSegments:3,worstSegment:4,recommendedUniformSegments:24,exceedsFrameBudget:false}]};
const rollText=formatGeometryGraphProfile(roll);
assert.match(rollText,/Roll sampling/);assert.match(rollText,/3 over budget/);assert.match(rollText,/worst interval #5/);
assert.match(rollText,/24 segments/);
for(const change of [{id:'road'},{maxTravelDegrees:NaN},{sampledSegments:1025},{worstSegment:15},{overBudgetSegments:0},{exceedsFrameBudget:true},{recommendedUniformSegments:1.5}]){
 assert.throws(()=>formatGeometryGraphProfile({...roll,rollSampling:[{...roll.rollSampling[0],...change}]}),/Invalid/);
}
assert.throws(()=>formatGeometryGraphProfile({...roll,rollSampling:[...roll.rollSampling,...roll.rollSampling]}),/Invalid/);
const adaptive={...roll,rollSampling:[{...roll.rollSampling[0],originalSampledSegments:1,
 sampledSegments:32,maxTravelDegrees:45,overBudgetSegments:0,recommendedUniformSegments:16000,exceedsFrameBudget:true}]};
assert.match(formatGeometryGraphProfile(adaptive),/Adaptive: 1 → 32 intervals/);
assert.match(formatGeometryGraphProfile(adaptive),/adaptive fits/);
for(const originalSampledSegments of [0,33,null,1.5])
 assert.throws(()=>formatGeometryGraphProfile({...adaptive,rollSampling:[{...adaptive.rollSampling[0],originalSampledSegments}]}),/Invalid/);
const original=JSON.stringify(success);
formatGeometryGraphProfile(success);
assert.equal(JSON.stringify(success),original,'Formatting does not modify supplied data');
const invalid=[
 {...success,outputId:'<script>alert(1)</script>'},
 {...success,sampledFrames:999999},
 {...success,cold:{...success.cold,nodes:timings.concat(timings)}},
 {...success,cold:{...success.cold,totalMs:Infinity}},
 {...success,cold:{...success.cold,nodes:timings.map((n,i)=>i===1?{...n,durationMs:NaN}:n)}},
 {...success,warm:{...success.warm,nodes:success.warm.nodes.map((n,i)=>
  i===0?{...n,id:'wrong'}:n)}},
 {...success,warm:{...success.warm,computed:1,reused:3}},
];
for(const bad of invalid)assert.throws(()=>formatGeometryGraphProfile(bad),
 /Invalid|align/);
const large=JSON.parse(JSON.stringify(success));
large.cold.nodes=Array.from({length:33},(_,i)=>({
 id:'n'+i,type:'width',cached:false,durationMs:.125}));
large.cold.computed=33;large.warm.nodes=large.cold.nodes.map(n=>({
 ...n,cached:true,durationMs:0}));
large.warm.reused=33;
assert.throws(()=>formatGeometryGraphProfile(large),/Invalid/);
assert(require('../package.json').scripts.test.includes('geometry-graph-profile-report-v2.test.cjs'));
console.log('GRAPH PROFILE REPORT V2 PASS: bounded, aligned, text-only safe CPU timing output.');
