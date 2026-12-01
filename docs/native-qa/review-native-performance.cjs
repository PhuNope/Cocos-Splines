'use strict';
// Independent, offline performance budget gate. No native attestation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {compare}=require('./compare-native-profiles.cjs');
const MAX_FILE=2*1024*1024,MAX_TOTAL=64*1024*1024;
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const METRICS=Object.freeze([
 'wall.meanMs','wall.p50Ms','wall.p95Ms','wall.p99Ms','wall.maxMs','wall.over16_67ms','wall.over33_33ms',
 'engineDelta.meanMs','engineDelta.p95Ms','engineDelta.p99Ms',
 'workPerFrame.headwayQueries','workPerFrame.headwayCandidates','workPerFrame.indexedHeadwayQueries',
 'workPerFrame.proximityQueries','workPerFrame.proximityCandidates','workPerFrame.proximityFallbacks','workPerFrame.proximitySegmentTests'
]);
function validatePolicy(rules){
 check(Array.isArray(rules)&&rules.length>=2&&rules.length<=METRICS.length,'Provide explicit performance budgets.');
 const seen=new Set();
 for(const r of rules){
  check(r&&METRICS.includes(r.metric)&&!seen.has(r.metric)&&Object.keys(r).every(k=>['metric','maxIncreaseAbsolute','maxIncreasePercent','maxCandidateMedian'].includes(k)),'Unknown or duplicate budget metric.');
  seen.add(r.metric);
  check(nonnegative(r.maxIncreaseAbsolute)&&nonnegative(r.maxIncreasePercent)&&r.maxIncreasePercent<=1000,'Budget requires finite nonnegative absolute and percent tolerances (percent <= 1000).');
  if(r.maxCandidateMedian!==undefined)check(nonnegative(r.maxCandidateMedian),'Invalid absolute candidate median cap.');
 }
 check(seen.has('wall.p95Ms')&&seen.has('wall.p99Ms'),'Wall P95 and P99 budgets are required.');
 return rules;
}
function relativePath(v){
 check(typeof v==='string'&&v.length>0&&v.length<=1024&&!path.isAbsolute(v)&&!v.includes('\\')&&!v.includes(':')&&v.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Evidence path must be relative without traversal.');
 return v;
}
function captureFile(base,relative){
 let file=base;
 for(const part of relativePath(relative).split('/')){
  file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink is not allowed: '+relative);
 }
 const st=fs.lstatSync(file);
 check(st.isFile()&&st.size>0&&st.size<=MAX_FILE,'Expected bounded regular evidence file: '+relative);
 const bytes=fs.readFileSync(file);check(bytes.length===st.size,'Evidence changed during read: '+relative);
 return bytes;
}
function reviewPerformance(manifest,folder){
 check(manifest?.schema==='cocos-splines-native-performance-review-v1','Invalid performance review schema.');
 const rules=validatePolicy(manifest.budgets),input=manifest.comparison;
 check(input?.schema==='cocos-splines-native-comparison-v1','Missing comparison manifest.');
 for(const g of [input.baseline,input.candidate])check(Array.isArray(g?.reports)&&g.reports.length>=3&&g.reports.length<=30,'Provide 3–30 reports per build.');
 const base=fs.realpathSync(folder),cache=new Map(),evidence=[],hashes=new Map(),blockers=[];let total=0;
 for(const side of ['baseline','candidate'])for(const relative of input[side].reports){
  relativePath(relative);
  if(!cache.has(relative)){
   const bytes=captureFile(base,relative);total+=bytes.length;check(total<=MAX_TOTAL,'Performance evidence exceeds 64 MiB.');
   cache.set(relative,{bytes,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
  }
  const item=cache.get(relative),previous=hashes.get(item.sha256);
  if(previous)blockers.push('Duplicate report bytes: '+previous+' and '+side+'/'+relative+'. Independent runs require separate evidence.');
  else hashes.set(item.sha256,side+'/'+relative);
  evidence.push({side,path:relative,bytes:item.bytes.length,sha256:item.sha256});
 }
 const comparison=compare(input,file=>cache.get(file).bytes.toString('utf8'));
 blockers.push(...comparison.blockers);
 // Passive observations lack isolated workload correctness guarantees.
 if(comparison.baseline.config[0]!==true||comparison.candidate.config[0]!==true)blockers.push('Budget gate requires isolated generated fixtures; passive observations are descriptive only.');
 const checks=[];
 if(!blockers.length)for(const rule of rules){
  const [group,metric]=rule.metric.split('.'),a=comparison.baseline.stats[group][metric].median,b=comparison.candidate.stats[group][metric].median;
  const allowed=Math.max(rule.maxIncreaseAbsolute,a*rule.maxIncreasePercent/100);
  check(Number.isFinite(allowed)&&Number.isFinite(b-a),'Nonfinite budget calculation.');
  const increase=b-a,cap=rule.maxCandidateMedian??null,within=increase<=allowed&&(cap===null||b<=cap);
  checks.push({metric:rule.metric,baselineMedian:a,candidateMedian:b,increase,allowedIncrease:allowed,candidateMedianCap:cap,status:within?'within-budget':'over-budget'});
 }
 const status=blockers.length?'NOT_COMPARABLE':checks.some(c=>c.status==='over-budget')?'OVER_BUDGET':'WITHIN_REPORTED_BUDGET';
 return {schema:'cocos-splines-native-performance-review-result-v1',status,blockers,checks,evidence,evidenceBytes:total,comparison,
  nativeAcceptance:'NOT_CERTIFIED',notes:['Allowed increase = max(absolute tolerance, baseline median × percent tolerance / 100). Optional candidate cap is independently enforced.',
   'All supplied runs retained. Exact duplicate bytes blocked; independent execution and environment are operator assertions.',
   'Wall frame intervals are not isolated spline CPU/GPU time. No heap, GC or geometry rebuild time is inferred. Budgets are operator-defined, not release approval.']};
}
if(require.main===module)try{
 check(process.argv.length===3,'Usage: review-native-performance.cjs /path/to/performance-review.json');
 const file=path.resolve(process.argv[2]),st=fs.lstatSync(file);check(st.isFile()&&st.size<=MAX_FILE,'Expected bounded regular manifest.');
 const result=reviewPerformance(JSON.parse(fs.readFileSync(file,'utf8')),path.dirname(file));
 console.log(JSON.stringify(result,null,2));process.exitCode=result.status==='WITHIN_REPORTED_BUDGET'?0:1;
}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={reviewPerformance,validatePolicy};
