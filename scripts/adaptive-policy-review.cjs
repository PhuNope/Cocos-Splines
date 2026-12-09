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
function reviewPolicy(scenarios){
 const entries=Object.entries(scenarios);
 if(!entries.length)throw Error('No measured workloads.');
 const groups={single:0,zeroReuse:0,positiveReuse:0},observations={CONSISTENTLY_FASTER:0,CONSISTENTLY_SLOWER:0,WITHIN_MARGIN:0,MIXED:0};
 for(const [name,row] of entries){
  const group=row.workloadClass,observation=row.overlapComparison?.observation;
  if(!Object.hasOwn(groups,group)||!Object.hasOwn(observations,observation))
   throw Error('Invalid workload classification: '+name);
  groups[group]++;observations[observation]++;
 }
 return {groups,observations,coverageComplete:Object.values(groups).every(x=>x>0),
  recommendation:'KEEP_ADAPTIVE_DEFAULT',
  reason:'Observational same-run evidence only; review independent runs, high-reuse workloads and native behavior before changing the default.'};
}
module.exports={comparePaired,reviewPolicy};
