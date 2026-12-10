'use strict';
const assert=require('node:assert/strict');
const {formatGeometryGraphProfile,formatRollLodProfile}=require('../src/SplineGeometryGraphProfileReport');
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
const reductionTimings=[...rollTimings.slice(0,2),{id:'reduce',type:'resample',cached:false,durationMs:.25},...rollTimings.slice(2)];
const reduction={...adaptive,cold:{totalMs:2.25,computed:5,reused:0,nodes:reductionTimings},
 warm:{totalMs:0,computed:0,reused:5,nodes:reductionTimings.map(n=>({...n,cached:true,durationMs:0}))},
 rollReduction:[{id:'reduce',requestedSegments:8,inputRings:65,outputRings:17,removedRings:48,referenceRings:65,referenceRemovedRings:48,
 stops:{end:1,keyOrCoincident:1,spacing:2,target:0,travel:10,position:2,width:0,direction:0,magnitude:0,invalid:0},
 limits:{travelDegrees:45,position:.01,directionDegrees:2,magnitudeRelative:.01,widthFactor:.005},
 configuredLimits:{travelDegrees:45,position:.01,directionDegrees:2,magnitudeRelative:.01,widthFactor:.005},
 maxAccepted:{travelDegrees:44.5,position:.009,directionDegrees:1.9,magnitudeRelative:.009,widthFactor:.004}}]};
const rt=formatGeometryGraphProfile(reduction);
assert.match(rt,/65 → 17 rings/);assert.match(rt,/removed 48/);assert.match(rt,/travel 10/);
assert.match(rt,/No continuous surface error certificate/);assert.match(rt,/Original reference: 65 rings/);assert.match(rt,/Effective chain limits/);
assert.match(rt,/Configured limits: travel 45°/);
const relaxed={...reduction.rollReduction[0],limits:{...reduction.rollReduction[0].limits,position:.1},configuredLimits:{...reduction.rollReduction[0].configuredLimits,position:.1},maxAccepted:{...reduction.rollReduction[0].maxAccepted,position:.09}};
assert.match(formatGeometryGraphProfile({...reduction,rollReduction:[relaxed]}),/position 0.1/);
for(const change of [{id:'road'},{removedRings:49},{requestedSegments:17},{outputRings:1026},{referenceRings:64},{referenceRemovedRings:47},{configuredLimits:null},{configuredLimits:{...reduction.rollReduction[0].configuredLimits,position:.001}},
 {stops:{...reduction.rollReduction[0].stops,travel:11}},{stops:{...reduction.rollReduction[0].stops,evil:0}},
 {limits:null},{limits:{...reduction.rollReduction[0].limits,travelDegrees:46}},
 {limits:{...reduction.rollReduction[0].limits,position:.101}},{limits:{...reduction.rollReduction[0].limits,position:0}},
 {maxAccepted:{...reduction.rollReduction[0].maxAccepted,position:.02}},
 {maxAccepted:{...reduction.rollReduction[0].maxAccepted,directionDegrees:NaN}}]){
 assert.throws(()=>formatGeometryGraphProfile({...reduction,rollReduction:[{...reduction.rollReduction[0],...change}]}),/Invalid/);
}
assert.throws(()=>formatGeometryGraphProfile({...reduction,rollReduction:[...reduction.rollReduction,...reduction.rollReduction]}),/Invalid/);
// Valid chained no-op with prior omitted samples: nonzero maxima are
// measured against the original reference, not this node's removals.
const noOp={...reduction.rollReduction[0],requestedSegments:1024,inputRings:17,outputRings:17,removedRings:0,
 stops:{end:0,keyOrCoincident:0,spacing:0,target:16,travel:0,position:0,width:0,direction:0,magnitude:0,invalid:0}};
assert.match(formatGeometryGraphProfile({...reduction,rollReduction:[noOp]}),/cumulatively removed 48/);
assert.throws(()=>formatGeometryGraphProfile({...reduction,rollReduction:[{...noOp,referenceRings:17,referenceRemovedRings:0}]}),/Invalid/);
const baseStage=reduction.rollReduction[0];
const stage=(target,input,output)=>({...baseStage,id:'road',requestedSegments:target,inputRings:input,outputRings:output,
 removedRings:input-output,referenceRings:65,referenceRemovedRings:65-output,
 stops:{end:1,keyOrCoincident:0,spacing:output-2,target:0,travel:0,position:0,width:0,direction:0,magnitude:0,invalid:0}});
const med=stage(32,65,33),far=stage(16,33,17);
const lod={levels:[{level:1,generators:[{id:'road',level:1,inputRings:65,outputRings:33,stages:[med]}]},
 {level:2,generators:[{id:'road',level:2,inputRings:65,outputRings:17,stages:[med,far]}]}],
 geometry:[65,33,17].map((rings,level)=>{
  const counts={vertices:rings*2,indices:(rings-1)*6,triangles:(rings-1)*2};
  return {level,generators:[{id:'road',...counts}],outputs:[{id:'out',...counts}]};
 })};
assert.match(formatRollLodProfile(lod),/road \| 65 \| 33 \| 17/);
assert.match(formatRollLodProfile(lod),/LOD2: target 16 segments/);
assert.match(formatRollLodProfile(lod),/No continuous surface error certificate/i);
assert.match(formatRollLodProfile(lod),/Output total \| 130 \/ 384 \/ 128 \| 66 \/ 192 \/ 64 \| 34 \/ 96 \/ 32 \| triangles reduced 50.0% \/ 75.0%/);
const sharedOutputs=JSON.parse(JSON.stringify(lod));
for(const level of sharedOutputs.geometry)level.outputs.push({...level.outputs[0],id:'outB'});
assert.match(formatRollLodProfile(sharedOutputs),/Output total \| 260 \/ 768 \/ 256/);
const growth=JSON.parse(JSON.stringify(lod));
growth.geometry[2].outputs[0]={id:'out',vertices:200,indices:768,triangles:256};
assert.match(formatRollLodProfile(growth),/50.0% \/ -100.0%/);
const mixed=JSON.parse(JSON.stringify(lod));
for(const l of mixed.levels)l.ordinaryGenerators=[{id:'pipe',level:l.level,inputRings:65,outputRings:l.level===1?33:17,closed:false}];
for(const l of mixed.geometry)l.generators.push({...l.generators[0],id:'pipe'});
assert.match(formatRollLodProfile(mixed),/pipe \| 65 \| 33 \| 17 \| ordinary nested subset/);
for(const change of [
 p=>delete p.levels[1].ordinaryGenerators,p=>p.levels[0].ordinaryGenerators[0].id='road',
 p=>p.levels[1].ordinaryGenerators[0].outputRings=18,p=>p.levels[1].ordinaryGenerators[0].closed=true,
 p=>p.geometry[0].generators.pop(),p=>p.levels[0].ordinaryGenerators.push(p.levels[0].ordinaryGenerators[0])
]){const bad=JSON.parse(JSON.stringify(mixed));change(bad);assert.throws(()=>formatRollLodProfile(bad),/Invalid/);}
const authored=JSON.parse(JSON.stringify(lod));
for(const l of authored.levels)for(const s of l.generators[0].stages){
 s.referenceRings=129;s.referenceRemovedRings=129-s.outputRings;
 s.limits.position=.005;s.maxAccepted.position=.004;
}
assert.match(formatRollLodProfile(authored),/Authored reduction reference: 129 rings/);
assert.match(formatRollLodProfile(authored),/Effective cumulative limits/);
for(const change of [
 p=>p.levels[1].generators[0].stages[1].referenceRings=130,
 p=>p.levels[1].generators[0].stages[1].limits.position=.006,
 p=>p.levels[0].generators[0].stages[0].limits.position=.02,
 p=>p.levels[1].generators[0].stages[0].configuredLimits.position=.005
]){const bad=JSON.parse(JSON.stringify(authored));change(bad);assert.throws(()=>formatRollLodProfile(bad),/Invalid/);}
const keyed=JSON.parse(JSON.stringify(lod));
for(const l of keyed.levels)l.generators[0].profileProtectedRings=10;
assert.match(formatRollLodProfile(keyed),/Profile protected rings: 10/);
for(const change of [
 p=>p.levels[0].generators[0].profileProtectedRings=1,
 p=>p.levels[1].generators[0].profileProtectedRings=18,
 p=>delete p.levels[0].generators[0].profileProtectedRings,
 p=>p.levels[1].generators[0].profileProtectedRings=11
]){const bad=JSON.parse(JSON.stringify(keyed));change(bad);assert.throws(()=>formatRollLodProfile(bad),/Invalid/);}
const morph=JSON.parse(JSON.stringify(keyed));
for(const l of morph.levels)for(const s of l.generators[0].stages)s.maxProfileVertexError=.004;
assert.match(formatRollLodProfile(morph),/Sampled world vertex-chord error: 0.004000/);
for(const change of [
 p=>p.levels[0].generators[0].stages[0].maxProfileVertexError=.01001,
 p=>p.levels[1].generators[0].stages[0].maxProfileVertexError=.003,
 p=>delete p.levels[1].generators[0].stages[1].maxProfileVertexError,
 p=>p.levels[1].generators[0].stages[1].maxProfileVertexError=-1,
 p=>{for(const l of p.levels)delete l.generators[0].profileProtectedRings;}
]){const bad=JSON.parse(JSON.stringify(morph));change(bad);assert.throws(()=>formatRollLodProfile(bad),/Invalid/);}
const detailed=JSON.parse(JSON.stringify(morph));
for(const l of detailed.levels){
 const g=l.generators[0];
 g.profile={policy:'vertex-error',keyBrackets:6,transitionSamples:4,uvLayoutRings:0,regions:[
  {start:0,end:.5,fromSlot:0,toSlot:1,inputRings:32,protectedRings:5,outputRings:l.level===1?16:8},
  {start:.5,end:1,fromSlot:1,toSlot:0,inputRings:33,protectedRings:5,outputRings:l.level===1?17:9}]};
 for(const s of g.stages)s.profileVertexStops=0;
}
assert.match(formatRollLodProfile(detailed),/Profile LOD policy: sampled world vertex error/);
assert.match(formatRollLodProfile(detailed),/0.00–50.00% \| slot 0 → 1 \| 32 \/ 16 \/ 8 \| 5 \| 50.0% \/ 75.0%/);
assert.match(formatRollLodProfile(detailed),/Profile vertex first-stop count: 0/);
for(const change of [
 p=>p.levels[0].generators[0].profile.policy='<script>',
 p=>p.levels[1].generators[0].profile.keyBrackets=7,
 p=>p.levels[1].generators[0].profile.regions[0].outputRings=9,
 p=>p.levels[1].generators[0].profile.regions[0].protectedRings=9,
 p=>p.levels[1].generators[0].profile.regions[1].start=.6,
 p=>p.levels[1].generators[0].profile.regions[1].fromSlot=2,
 p=>p.levels[0].generators[0].stages[0].profileVertexStops=1,
 p=>delete p.levels[1].generators[0].stages[1].profileVertexStops,
 p=>delete p.levels[0].generators[0].profile,
 p=>p.levels[0].generators[0].profile.regions=Array(16).fill({})
]){const bad=JSON.parse(JSON.stringify(detailed));change(bad);assert.throws(()=>formatRollLodProfile(bad),/Invalid/);}
const lodBefore=JSON.stringify(lod);
for(const edit of [
 p=>p.levels.reverse(),p=>p.levels[0].generators.push(p.levels[0].generators[0]),
 p=>p.levels[1].generators[0].stages.pop(),p=>p.levels[1].generators[0].stages[1].referenceRings=33,
 p=>p.levels[1].generators[0].stages[0].maxAccepted.position=.008,
 p=>p.levels[1].generators[0].stages[1].requestedSegments=3,
 p=>p.levels[1].generators[0].stages[1].limits.position=.1,
 p=>p.levels[0].generators[0].id='<script>',p=>p.levels[1].generators[0].outputRings=34,
 p=>p.levels[1].generators[0].stages[1].stops.spacing=999,
 p=>delete p.geometry,p=>p.geometry.pop(),p=>p.geometry.reverse(),
 p=>p.geometry[1].outputs[0].indices=7,p=>p.geometry[2].outputs[0].vertices=65537,
 p=>p.geometry[0].outputs[0].triangles=NaN,p=>p.geometry[1].outputs[0].id='another',
 p=>p.geometry[1].generators[0].id='out',p=>p.geometry[0].outputs.push(p.geometry[0].outputs[0])]){
 const bad=JSON.parse(lodBefore);edit(bad);assert.throws(()=>formatRollLodProfile(bad),/Invalid/);
}
assert.equal(JSON.stringify(lod),lodBefore);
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
