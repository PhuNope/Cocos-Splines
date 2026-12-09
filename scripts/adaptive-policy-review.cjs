'use strict';
// Observational paired comparisons only; no timing-based CI failure or
// automatic runtime policy change. Pair by measured round, not sorted rank.
function comparePaired(baseline,candidate,margin=.05){
 if(!Array.isArray(baseline)||!Array.isArray(candidate)||baseline.length!==candidate.length||
    baseline.length<3||baseline.length>32||!Number.isFinite(margin)||margin<0||margin>=1)
  throw Error('Invalid paired timing comparison.');
 const ratios=[];
 for(let i=0;i<baseline.length;i++){
  const a=baseline[i],b=candidate[i];
  if(!Number.isFinite(a)||!Number.isFinite(b)||a<=0||b<=0)throw Error('Invalid measured timing.');
  const ratio=b/a;
  if(!Number.isFinite(ratio)||ratio<=0)throw Error('Invalid timing ratio.');
  ratios.push(ratio);
 }
 const ordered=ratios.slice().sort((a,b)=>a-b),mid=Math.floor(ordered.length/2);
 const median=ordered.length%2?ordered[mid]:ordered[mid-1]+(ordered[mid]-ordered[mid-1])/2;
 const faster=ratios.filter(x=>x<1-margin).length,slower=ratios.filter(x=>x>1+margin).length;
 return {rounds:ratios.length,margin,ratios,medianRatio:median,minRatio:ordered[0],maxRatio:ordered.at(-1),
  faster,slower,neutral:ratios.length-faster-slower,
  observation:faster===ratios.length?'CONSISTENTLY_FASTER':slower===ratios.length?'CONSISTENTLY_SLOWER':
   faster===0&&slower===0?'WITHIN_MARGIN':'MIXED'};
}
// Classify stable candidate reuse separately from source-restriction reuse.
 // Source interval hits can occur even when every target span changed.
function classifyReuse(adaptive,overlap){
 const samples=[adaptive,overlap];
 for(const s of samples){
  if(!s||!Number.isSafeInteger(s.calls)||s.calls<1||
     !['sourceHits','proofHits','spanHits'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0))
   throw Error('Invalid cache reuse counters.');
  if(s.calls===1&&(s.sourceHits||s.proofHits||s.spanHits))
   throw Error('Deferred single-candidate policy cannot have cache hits.');
 }
 if(adaptive.calls!==overlap.calls)throw Error('Policy candidate counts differ.');
 const stable=samples.some(s=>s.proofHits>0||s.spanHits>0);
 const interval=samples.some(s=>s.sourceHits>0);
 return {workloadClass:adaptive.calls===1?'single':stable?'positiveReuse':'noStableReuse',
  reuseKind:stable?'proofOrSpan':interval?'sourceOnly':'none'};
}
function reviewPolicy(scenarios){
 const entries=Object.entries(scenarios);
 if(!entries.length)throw Error('No measured workloads.');
 const groups={single:0,noStableReuse:0,positiveReuse:0},reuseKinds={none:0,sourceOnly:0,proofOrSpan:0},observations={CONSISTENTLY_FASTER:0,CONSISTENTLY_SLOWER:0,WITHIN_MARGIN:0,MIXED:0};
 for(const [name,row] of entries){
  const group=row.workloadClass,observation=row.overlapComparison?.observation;
  const kind=row.reuseKind;
  if(!Object.hasOwn(groups,group)||!Object.hasOwn(observations,observation)||!Object.hasOwn(reuseKinds,kind)||
     (group==='single'&&kind!=='none')||(group==='positiveReuse')!==(kind==='proofOrSpan'))
   throw Error('Invalid workload classification: '+name);
  groups[group]++;reuseKinds[kind]++;observations[observation]++;
 }
 return {groups,reuseKinds,observations,coverageComplete:Object.values(groups).every(x=>x>0),
  recommendation:'KEEP_ADAPTIVE_DEFAULT',
  reason:'Observational same-run evidence only; review independent runs, high-reuse workloads and native behavior before changing the default.'};
}
// Summarize measured alternatives against the same unchanged default.
// Separate time observations from deterministic work/retention deltas.
// A small cache is not necessarily a faster cache.
function reviewAlternatives(scenarios){
 const base=reviewPolicy(scenarios);
 const observations=()=>({CONSISTENTLY_FASTER:0,CONSISTENTLY_SLOWER:0,WITHIN_MARGIN:0,MIXED:0});
 const groups=()=>({single:0,noStableReuse:0,positiveReuse:0});
 const alternatives={};
 for(const [policy,field] of [['overlap','overlapComparison'],['stableSpans','stableSpanComparison']]){
  const counts=observations(),slowerByClass=groups(),fasterByClass=groups();
  const moreProofWork=[],moreArcWork=[],lessRetainedProof=[],lessRetainedArc=[],regressions=[];
  for(const [name,row] of Object.entries(scenarios)){
   const actual=row[field],timings=row.pairedTimingsMs;
   const expected=comparePaired(timings?.adaptive,timings?.[policy]);
   if(!actual||actual.observation!==expected.observation||actual.medianRatio!==expected.medianRatio||
      actual.rounds!==expected.rounds||actual.margin!==expected.margin)
    throw Error('Inconsistent paired policy observation: '+name+'/'+policy);
   const baseline=row.comparison?.complete,candidate=row.comparison?.[policy];
   const keys=['computedNodes','builtPieces','proofEntries','storedPieces','proofHits','spanHits'];
   for(const c of [baseline,candidate])
    if(!c||!keys.every(k=>Number.isSafeInteger(c[k])&&c[k]>=0))
     throw Error('Invalid policy work counters: '+name+'/'+policy);
   counts[expected.observation]++;
   if(expected.observation==='CONSISTENTLY_FASTER')fasterByClass[row.workloadClass]++;
   if(expected.observation==='CONSISTENTLY_SLOWER'){
    slowerByClass[row.workloadClass]++;
    regressions.push({name,workloadClass:row.workloadClass,medianRatio:expected.medianRatio});
   }
   if(candidate.computedNodes>baseline.computedNodes)moreProofWork.push(name);
   if(candidate.builtPieces>baseline.builtPieces)moreArcWork.push(name);
   if(candidate.proofEntries<baseline.proofEntries)lessRetainedProof.push(name);
   if(candidate.storedPieces<baseline.storedPieces)lessRetainedArc.push(name);
  }
  alternatives[policy]={observations:counts,fasterByClass,slowerByClass,regressions,
   moreProofWork,moreArcWork,lessRetainedProof,lessRetainedArc};
 }
 return {...base,alternatives,recommendation:'KEEP_ADAPTIVE_DEFAULT',
  reason:'No automatic promotion: alternative policies are workload-dependent. Review paired timing, deterministic work, retained entries and native evidence separately.'};
}
module.exports={comparePaired,classifyReuse,reviewPolicy,reviewAlternatives};
