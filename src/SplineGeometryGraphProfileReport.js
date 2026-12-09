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
  lines.push('CPU node evaluation only; excludes frame sampling, JSON validation, Mesh upload and gizmos. Timings are diagnostic, not frame-rate benchmarks.');
  return lines.join('\n');
}
module.exports={formatGeometryGraphProfile};
