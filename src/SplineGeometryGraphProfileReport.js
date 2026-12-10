'use strict';
/** Minimal, bounded, text-only formatting for Inspector CPU diagnostics.
 * Renderer data is untrusted IPC input: do not inject HTML or accept arbitrary
 * property bags. Node timing excludes Spline sampling/GPU mesh allocation.
 */
const idPattern=/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/;
const types=new Set(['spline','meshAsset','offset','width','ribbon','tube',
  'extrude','meshDeform','output','transform','noise','reverse','clip','resample','conform','mergePath','mergeMesh']);
function validTiming(t){
  return t&&typeof t==='object'&&typeof t.id==='string'&&idPattern.test(t.id)&&
    typeof t.type==='string'&&types.has(t.type)&&
    typeof t.cached==='boolean'&&typeof t.durationMs==='number'&&
    Number.isFinite(t.durationMs)&&t.durationMs>=0&&t.durationMs<=60000;
}
function validRun(run){
  return run&&typeof run==='object'&&Number.isInteger(run.computed)&&
    Number.isInteger(run.reused)&&Number.isFinite(run.totalMs)&&
    run.totalMs>=0&&run.totalMs<=32*60000&&Array.isArray(run.nodes)&&
    run.nodes.length>=3&&run.nodes.length<=32&&
    run.computed+run.reused===run.nodes.length&&
    run.nodes.every(validTiming)&&
    run.nodes.every(n=>!n.cached||n.durationMs===0)&&
    Math.abs(run.nodes.reduce((sum,n)=>sum+n.durationMs,0)-run.totalMs)<.01&&
    run.nodes.filter(n=>n.cached).length===run.reused&&
    new Set(run.nodes.map(n=>n.id)).size===run.nodes.length;
}
const ms=value=>value.toFixed(3)+' ms';
const reductionStops=['end','keyOrCoincident','spacing','target','travel','position','width','direction','magnitude','invalid'];
const reductionMax={travelDegrees:45,position:.1,directionDegrees:10,magnitudeRelative:.05,widthFactor:.05};
const reductionSlack={travelDegrees:1e-8,position:0,directionDegrees:1e-9,magnitudeRelative:1e-12,widthFactor:0};
const intRange=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
function validReduction(r,ids){
 if(!r||!ids.has(r.id)||!intRange(r.requestedSegments,3,1024)||!intRange(r.inputRings,2,1025)||
    !intRange(r.outputRings,Math.min(r.inputRings,r.requestedSegments+1),r.inputRings)||
    r.removedRings!==r.inputRings-r.outputRings||!intRange(r.referenceRings,r.inputRings,1025)||
    r.referenceRemovedRings!==r.referenceRings-r.outputRings||!r.stops||!r.maxAccepted||!r.limits||!r.configuredLimits||
    r.limits.travelDegrees!==45||r.configuredLimits.travelDegrees!==45)return false;
 return Object.keys(r.stops).length===reductionStops.length&&reductionStops.every(k=>intRange(r.stops[k],0,1024))&&
    reductionStops.reduce((n,k)=>n+r.stops[k],0)===r.outputRings-1&&
    Object.keys(r.configuredLimits).length===Object.keys(reductionMax).length&&
    Object.keys(r.limits).length===Object.keys(reductionMax).length&&
    Object.keys(r.maxAccepted).length===Object.keys(reductionMax).length&&
    Object.entries(reductionMax).every(([k,max])=>Number.isFinite(r.configuredLimits[k])&&r.configuredLimits[k]>=0&&r.configuredLimits[k]<=max&&
      Number.isFinite(r.limits[k])&&r.limits[k]>=0&&r.limits[k]<=r.configuredLimits[k]&&
      Number.isFinite(r.maxAccepted[k])&&r.maxAccepted[k]>=0&&r.maxAccepted[k]<=r.limits[k]+reductionSlack[k]&&
      (r.referenceRemovedRings!==0||r.maxAccepted[k]===0));
}
function formatGeometryGraphProfile(input){
  if(!input||typeof input!=='object'||![1,2].includes(input.graphVersion)||
     typeof input.outputId!=='string'||!idPattern.test(input.outputId)||!Number.isInteger(input.sampledFrames)||
     input.sampledFrames<2||input.sampledFrames>1025||
     !validRun(input.cold)||!validRun(input.warm)||
     input.cold.nodes.length!==input.warm.nodes.length)
    throw Error('Invalid or oversized Geometry Graph timing report.');
  const cold=input.cold,warm=input.warm;
  for(let i=0;i<cold.nodes.length;i++){
    if(cold.nodes[i].id!==warm.nodes[i].id||
       cold.nodes[i].type!==warm.nodes[i].type)
      throw Error('Geometry Graph timing nodes do not align.');
  }
  const lines=[
    'Graph v'+input.graphVersion+' · Output: '+input.outputId+
      ' · sampled frames: '+input.sampledFrames,
    'Cold CPU: '+ms(cold.totalMs)+' · computed '+cold.computed+
      ', cache hits '+cold.reused,
    'Warm CPU: '+ms(warm.totalMs)+' · computed '+warm.computed+
      ', cache hits '+warm.reused,
    'Node ID (type) | Cold | Warm',
  ];
  for(let i=0;i<cold.nodes.length;i++){
    const a=cold.nodes[i],b=warm.nodes[i];
    lines.push(a.id+' ('+a.type+') | '+
      (a.cached?'cached':ms(a.durationMs))+' | '+
      (b.cached?'cached':ms(b.durationMs)));
  }
  if(input.rollSampling!==undefined){
    const reports=input.rollSampling;
    const transformIds=new Set(cold.nodes.filter(n=>n.type==='transform').map(n=>n.id));
    if(!Array.isArray(reports)||reports.length>32||new Set(reports.map(r=>r?.id)).size!==reports.length||
       !reports.every(r=>r&&transformIds.has(r.id)&&r.thresholdDegrees===45&&
          Number.isInteger(r.sampledSegments)&&r.sampledSegments>=1&&r.sampledSegments<=1024&&
          Number.isFinite(r.totalTravelDegrees)&&r.totalTravelDegrees>=0&&r.totalTravelDegrees<=120000&&
          Number.isFinite(r.maxTravelDegrees)&&r.maxTravelDegrees>=0&&r.maxTravelDegrees<=r.totalTravelDegrees+1e-7&&
          Number.isInteger(r.overBudgetSegments)&&r.overBudgetSegments>=0&&r.overBudgetSegments<=r.sampledSegments&&
          Number.isInteger(r.worstSegment)&&r.worstSegment>=-1&&r.worstSegment<r.sampledSegments&&
          (r.maxTravelDegrees===0)===(r.worstSegment===-1)&&
          (r.maxTravelDegrees>45+1e-8)===(r.overBudgetSegments>0)&&
          Number.isInteger(r.recommendedUniformSegments)&&r.recommendedUniformSegments>=1&&r.recommendedUniformSegments<=1000000&&
          r.exceedsFrameBudget===(r.recommendedUniformSegments>1024)&&
          (r.originalSampledSegments===undefined||(Number.isInteger(r.originalSampledSegments)&&
           r.originalSampledSegments>=1&&r.originalSampledSegments<=r.sampledSegments&&r.overBudgetSegments===0))))
      throw Error('Invalid Geometry Graph roll sampling report.');
    if(reports.length){
      lines.push('Roll sampling · advisory (45° travel per interval)');
      for(const r of reports){
        lines.push(r.id+' | '+r.sampledSegments+' intervals | max '+r.maxTravelDegrees.toFixed(2)+'° | '+
          r.overBudgetSegments+' over budget'+(r.worstSegment>=0?' | worst interval #'+(r.worstSegment+1):''));
        if(r.originalSampledSegments!==undefined)lines.push('  Adaptive: '+r.originalSampledSegments+' → '+r.sampledSegments+' intervals (budget met).');
        lines.push('  Conservative uniform arc target: '+r.recommendedUniformSegments+' segments'+
          (r.exceedsFrameBudget?(r.originalSampledSegments!==undefined?' (uniform target exceeds 1024; adaptive fits)':' (uniform target exceeds 1024; use adaptive or soften the roll curve)'):
           r.overBudgetSegments?' (increase Samples Per Curve or resample before Transform)':'')+'.');
      }
      lines.push('Advisory only: uses authored unwrapped angle travel at each Transform before roll (after optional refinement); downstream sampling, curvature and surface quality are not certified.');
    }
  }
  if(input.rollReduction!==undefined){
    const reports=input.rollReduction,ids=new Set(cold.nodes.filter(n=>n.type==='resample').map(n=>n.id));
    if(!Array.isArray(reports)||reports.length>32||new Set(reports.map(r=>r?.id)).size!==reports.length||
       !reports.every(r=>validReduction(r,ids)))throw Error('Invalid Geometry Graph roll reduction report.');
    if(reports.length){
      lines.push('Roll reduction · sampled per-node diagnostics');
      for(const r of reports){
        const e=r.maxAccepted,s=r.stops,l=r.limits,c=r.configuredLimits;
        lines.push(r.id+' | '+r.inputRings+' → '+r.outputRings+' rings | removed '+r.removedRings+
          ' ('+(100*r.removedRings/r.inputRings).toFixed(1)+'%) | target '+r.requestedSegments+' segments');
        lines.push('  Original reference: '+r.referenceRings+' rings | cumulatively removed '+r.referenceRemovedRings);
        lines.push('  Accepted merged spans vs original reference: travel '+e.travelDegrees.toFixed(3)+'° | position '+e.position.toFixed(6)+
          ' | direction '+e.directionDegrees.toFixed(3)+'° | magnitude '+(100*e.magnitudeRelative).toFixed(3)+'% | width '+e.widthFactor.toFixed(6));
        lines.push('  Configured limits: travel '+c.travelDegrees+'° | position '+c.position+
          ' | direction '+c.directionDegrees+'° | magnitude '+(100*c.magnitudeRelative)+'% | width '+c.widthFactor);
        lines.push('  Effective chain limits: travel '+l.travelDegrees+'° | position '+l.position+
          ' | direction '+l.directionDegrees+'° | magnitude '+(100*l.magnitudeRelative)+'% | width '+l.widthFactor);
        lines.push('  Retained-edge stops: '+reductionStops.filter(k=>s[k]>0).map(k=>k+' '+s[k]).join(', '));
      }
      lines.push('Original sampled reference across consecutive reductions; maxima exclude rejected trials and edges omitting no original rings. Stop counts are first reasons in greedy order. No continuous surface error certificate; intervening path changes are not covered.');
    }
  }
  lines.push('CPU node evaluation only; excludes frame sampling, JSON validation, Mesh upload and gizmos. Timings are diagnostic, not frame-rate benchmarks.');
  return lines.join('\n');
}
/** Paired implicit LOD evidence, separate from authored Resample reports. */
function formatRollLodProfile(input){
 const bad=()=>{throw Error('Invalid Geometry Graph Roll LOD report.');};
 if(!input||!Array.isArray(input.levels)||input.levels.length!==2)bad();
 const [medium,far]=input.levels;
 const defaults={travelDegrees:45,position:.01,directionDegrees:2,magnitudeRelative:.01,widthFactor:.005};
 const errorKeys=Object.keys(defaults);
 for(const [index,level] of input.levels.entries()){
  if(!level||level.level!==index+1||!Array.isArray(level.generators)||!intRange(level.generators.length,1,32))bad();
  const ids=new Set();
  for(const g of level.generators){
   if(!g||typeof g.id!=='string'||!idPattern.test(g.id)||ids.has(g.id)||g.level!==level.level||
      !intRange(g.inputRings,2,1025)||!intRange(g.outputRings,2,g.inputRings)||
      !Array.isArray(g.stages)||g.stages.length!==level.level||
      (g.profileProtectedRings!==undefined&&!intRange(g.profileProtectedRings,2,g.outputRings)))bad();
   ids.add(g.id);
   for(const [i,r] of g.stages.entries()){
    const previous=g.stages[i-1];
    if(!validReduction(r,new Set([g.id]))||
       r.inputRings!==(previous?previous.outputRings:g.inputRings)||!intRange(r.referenceRings,g.inputRings,1025)||(previous&&r.referenceRings!==previous.referenceRings)||
       (g.profileProtectedRings!==undefined&&(r.referenceRings!==g.inputRings||r.outputRings<g.profileProtectedRings))||
       (r.maxProfileVertexError!==undefined&&(g.profileProtectedRings===undefined||
          !Number.isFinite(r.maxProfileVertexError)||r.maxProfileVertexError<0||r.maxProfileVertexError>.01||
          (r.referenceRemovedRings===0&&r.maxProfileVertexError!==0)))||
       (r.profileVertexStops!==undefined&&(r.maxProfileVertexError===undefined||
         !intRange(r.profileVertexStops,0,r.stops.position)))||
       (previous&&(r.maxProfileVertexError===undefined)!==(previous.maxProfileVertexError===undefined))||
       ![3,4].some(min=>r.requestedSegments===Math.max(min,Math.ceil((g.inputRings-1)/(i===0?2:4))))||
       !errorKeys.every(k=>r.configuredLimits[k]===defaults[k]&&
         (r.referenceRings===g.inputRings?r.limits[k]===defaults[k]:r.limits[k]<=defaults[k])&&
         (!previous||r.limits[k]===previous.limits[k])))bad();
   }
   if(g.stages[g.stages.length-1].outputRings!==g.outputRings)bad();
   if(g.profile!==undefined){
    const p=g.profile,policies=['vertex-error','step','complex-topology','nonconvex','uv-layout'];
    if(!p||!policies.includes(p.policy)||g.profileProtectedRings===undefined||
       !['keyBrackets','transitionSamples','uvLayoutRings'].every(k=>intRange(p[k],0,g.inputRings))||
       p.keyBrackets+p.transitionSamples+p.uvLayoutRings!==g.profileProtectedRings||
       !Array.isArray(p.regions)||!intRange(p.regions.length,1,15)||
       (p.policy==='uv-layout'?(p.uvLayoutRings!==g.inputRings||p.keyBrackets!==0||p.transitionSamples!==0):
        (p.uvLayoutRings!==0||p.keyBrackets<2))||
       !g.stages.every(s=>p.policy==='vertex-error'?
         s.maxProfileVertexError!==undefined&&s.profileVertexStops!==undefined:
         s.maxProfileVertexError===undefined&&s.profileVertexStops===undefined))bad();
    let input=0,output=0,protectedCount=0;
    for(const [i,r] of p.regions.entries()){
     const prev=p.regions[i-1];
     if(!r||!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.start<0||r.end>1||
        r.end-r.start<.001-1e-9||(prev?r.start!==prev.end||r.fromSlot!==prev.toSlot:r.start!==0)||
        !intRange(r.fromSlot,0,2)||!intRange(r.toSlot,0,2)||
        !intRange(r.inputRings,0,g.inputRings)||!intRange(r.protectedRings,0,r.inputRings)||
        !intRange(r.outputRings,r.protectedRings,r.inputRings))bad();
     input+=r.inputRings;output+=r.outputRings;protectedCount+=r.protectedRings;
    }
    if(p.regions[p.regions.length-1].end!==1||input!==g.inputRings||output!==g.outputRings||
       protectedCount!==g.profileProtectedRings)bad();
   }
  }
 }
 const byId=new Map(far.generators.map(g=>[g.id,g]));
 if(medium.generators.length!==far.generators.length)bad();
 const sameStage=(a,b)=>['id','requestedSegments','inputRings','outputRings','removedRings','referenceRings','referenceRemovedRings','maxProfileVertexError','profileVertexStops'].every(k=>a[k]===b[k])&&
   reductionStops.every(k=>a.stops[k]===b.stops[k])&&
   ['maxAccepted','limits','configuredLimits'].every(field=>errorKeys.every(k=>a[field][k]===b[field][k]));
 const lines=['Roll-aware LOD · manual CPU snapshot (all graph generators)',
  'Generator | Full rings | LOD1 rings | LOD2 rings'];
 for(const m of medium.generators){
  const f=byId.get(m.id);
  if(!f||m.inputRings!==f.inputRings||f.outputRings>m.outputRings||f.profileProtectedRings!==m.profileProtectedRings||!sameStage(m.stages[0],f.stages[0]))bad();
  lines.push(m.id+' | '+m.inputRings+' | '+m.outputRings+' | '+f.outputRings);
  if(m.profileProtectedRings!==undefined)lines.push('  Profile protected rings: '+m.profileProtectedRings+' (key brackets, mandatory transition samples or protected UV layout; included in keyOrCoincident stops).');
  if((m.profile===undefined)!==(f.profile===undefined))bad();
  if(m.profile){
   const a=m.profile,b=f.profile;
   if(!['policy','keyBrackets','transitionSamples','uvLayoutRings'].every(k=>a[k]===b[k])||
      a.regions.length!==b.regions.length)bad();
   const policyLabels={'vertex-error':'sampled world vertex error','step':'Step transition protection',
     'complex-topology':'complex contour fallback','nonconvex':'nonconvex/collinear fallback','uv-layout':'UV layout: all rings retained'};
   lines.push('  Profile LOD policy: '+policyLabels[a.policy]);
   lines.push('  Mandatory profile rings (disjoint): key brackets '+a.keyBrackets+' | extra transition samples '+a.transitionSamples+' | UV layout '+a.uvLayoutRings);
   lines.push('  Profile key intervals (half-open; last includes endpoint) | Full / LOD1 / LOD2 rings | protected | reduction LOD1 / LOD2');
   const pct=(full,kept)=>full?((full-kept)*100/full).toFixed(1)+'%':'n/a';
   for(const [i,r] of a.regions.entries()){
    const s=b.regions[i];
    if(!['start','end','fromSlot','toSlot','inputRings','protectedRings'].every(k=>r[k]===s[k])||s.outputRings>r.outputRings)bad();
    lines.push('  '+(r.start*100).toFixed(2)+'–'+(r.end*100).toFixed(2)+'% | slot '+r.fromSlot+' → '+r.toSlot+' | '+
      r.inputRings+' / '+r.outputRings+' / '+s.outputRings+' | '+r.protectedRings+' | '+pct(r.inputRings,r.outputRings)+' / '+pct(r.inputRings,s.outputRings));
   }
  }
  if(m.stages[0].referenceRings>m.inputRings){
   const l=m.stages[0].limits;
   lines.push('  Authored reduction reference: '+m.stages[0].referenceRings+' rings | already removed '+(m.stages[0].referenceRings-m.inputRings)+' before LOD0');
   lines.push('  Effective cumulative limits: travel '+l.travelDegrees+'° | position '+l.position+' | direction '+l.directionDegrees+'° | magnitude '+(100*l.magnitudeRelative)+'% | width '+l.widthFactor);
  }
  for(const [i,r] of f.stages.entries()){
   const e=r.maxAccepted;
   lines.push('  LOD'+(i+1)+': target '+r.requestedSegments+' segments · '+r.referenceRemovedRings+' cumulatively removed'+
     ' ('+(100*r.referenceRemovedRings/r.referenceRings).toFixed(1)+'%)');
   lines.push('  Sampled accepted maxima: travel '+e.travelDegrees.toFixed(3)+'° | position '+e.position.toFixed(6)+
     ' | direction '+e.directionDegrees.toFixed(3)+'° | magnitude '+(100*e.magnitudeRelative).toFixed(3)+'% | width '+e.widthFactor.toFixed(6));
   if(r.maxProfileVertexError!==undefined)lines.push('  Sampled world vertex-chord error: '+r.maxProfileVertexError.toFixed(6)+' / 0.01 (position stops include vertex failures).');
   if(r.profileVertexStops!==undefined)lines.push('  Profile vertex first-stop count: '+r.profileVertexStops+' / '+r.stops.position+' position stops (not all rejected trials).');
   lines.push('  Retained-edge stops: '+reductionStops.filter(k=>r.stops[k]>0).map(k=>k+' '+r.stops[k]).join(', '));
  }
 }
 // Actual generated CPU stream counts, not estimates from ring counts.
 if(!Array.isArray(input.geometry)||input.geometry.length!==3)bad();
 const validCounts=r=>r&&typeof r.id==='string'&&idPattern.test(r.id)&&
   intRange(r.vertices,4,65536)&&intRange(r.indices,3,393216)&&
   intRange(r.triangles,1,131072)&&r.indices===r.triangles*3;
 const genIds=new Set(medium.generators.map(g=>g.id));
 // Legacy all-protected payloads can omit this field.
 const ordinary=(level)=>{
  const entries=level.ordinaryGenerators===undefined?[]:level.ordinaryGenerators;
  if(!Array.isArray(entries)||entries.length>32)bad();
  const ids=new Set();
  for(const g of entries){
   if(!g||typeof g.id!=='string'||!idPattern.test(g.id)||genIds.has(g.id)||ids.has(g.id)||
      g.level!==level.level||typeof g.closed!=='boolean'||!intRange(g.inputRings,2,1025)||
      !intRange(g.outputRings,2,g.inputRings)||
      g.outputRings!==1+Math.min(g.inputRings-1,Math.max(g.closed?4:2,Math.ceil((g.inputRings-1)/(g.level===1?2:4)))))bad();
   ids.add(g.id);
  }
  return entries;
 };
 const om=ordinary(medium),of=ordinary(far);
 if(om.length!==of.length||genIds.size+om.length>32)bad();
 if(om.length)lines.push('Ordinary generator subsets (no Roll sampled error limits)');
 for(const m of om){
  const f=of.find(g=>g.id===m.id);
  if(!f||f.inputRings!==m.inputRings||f.closed!==m.closed||f.outputRings>m.outputRings)bad();
  genIds.add(m.id);
  lines.push(m.id+' | '+m.inputRings+' | '+m.outputRings+' | '+f.outputRings+' | ordinary nested subset');
 }
 let outputIds;
 for(const [i,level] of input.geometry.entries()){
  if(!level||level.level!==i||!Array.isArray(level.generators)||
     level.generators.length!==genIds.size||!Array.isArray(level.outputs)||
     !intRange(level.outputs.length,1,4)||!level.generators.every(validCounts)||!level.outputs.every(validCounts)||
     new Set(level.generators.map(r=>r.id)).size!==genIds.size||
     !level.generators.every(r=>genIds.has(r.id))||
     new Set(level.outputs.map(r=>r.id)).size!==level.outputs.length||
     level.outputs.some(r=>genIds.has(r.id)))bad();
  const ids=level.outputs.map(r=>r.id);
  if(i===0)outputIds=ids;
  else if(ids.length!==outputIds.length||ids.some((id,j)=>id!==outputIds[j]))bad();
 }
 const counts=r=>r.vertices+' / '+r.indices+' / '+r.triangles;
 const reduction=(full,actual)=>((full-actual)*100/full).toFixed(1)+'%';
 const row=(id,a,b,c)=>id+' | '+counts(a)+' | '+counts(b)+' | '+counts(c)+
   ' | triangles reduced '+reduction(a.triangles,b.triangles)+' / '+reduction(a.triangles,c.triangles);
 lines.push('Actual CPU mesh counts · vertices / indices / triangles (signed triangle reduction vs Full)');
 lines.push('Generator | Full | LOD1 | LOD2 | Reduction LOD1 / LOD2');
 const [full,midGeometry,farGeometry]=input.geometry;
 for(const a of full.generators){
  lines.push(row(a.id,a,midGeometry.generators.find(r=>r.id===a.id),farGeometry.generators.find(r=>r.id===a.id)));
 }
 lines.push('Selected output(s) · counts before upload/chunking/optimization');
 for(const [i,a] of full.outputs.entries())lines.push(row(a.id,a,midGeometry.outputs[i],farGeometry.outputs[i]));
 const total=level=>level.outputs.reduce((a,r)=>({vertices:a.vertices+r.vertices,indices:a.indices+r.indices,triangles:a.triangles+r.triangles}),
   {vertices:0,indices:0,triangles:0});
 lines.push(row('Output total',total(full),total(midGeometry),total(farGeometry)));
 lines.push('Each selected output is counted once, including separate output instances sharing a generator. Generator totals are not added to output totals. Negative reduction means an increase.');
 lines.push('Implicit configured limits: travel 45° | World position 0.01 | direction 2° | magnitude 1% | width factor 0.005. Stricter effective authored limits are retained.');
 lines.push('Targets are not guaranteed ring counts. Original sampled reference; no continuous surface error certificate, GPU or collider benchmark. Refresh after input changes.');
 return lines.join('\n');
}
module.exports={formatGeometryGraphProfile,formatRollLodProfile};
