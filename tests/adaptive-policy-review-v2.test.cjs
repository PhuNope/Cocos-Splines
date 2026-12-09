'use strict';
const assert=require('node:assert/strict');
const {comparePaired,classifyReuse,reviewPolicy,reviewAlternatives}=require('../scripts/adaptive-policy-review.cjs');
const a=comparePaired([10,20,40],[8,16,32]);
assert.equal(a.observation,'CONSISTENTLY_FASTER');assert.deepEqual(a.ratios,[.8,.8,.8]);assert.equal(a.medianRatio,.8);
assert.equal(comparePaired([10,20,40],[12,24,48]).observation,'CONSISTENTLY_SLOWER');
assert.equal(comparePaired([10,20,40],[10,20,40]).observation,'WITHIN_MARGIN');
const mixed=comparePaired([10,100,20],[8,110,20]);assert.equal(mixed.observation,'MIXED');assert.equal(mixed.medianRatio,1);
assert.equal(comparePaired([1,1,1,1],[.5,.8,1,2]).medianRatio,.9);
for(const bad of [[1,2], [0,1,2],[1,NaN,2],[1,Infinity,2],[-1,1,2]])
 assert.throws(()=>comparePaired([1,2,3],bad));
assert.throws(()=>comparePaired([1,2,3],[1,2,3],1));
const counts=(calls,sourceHits=0,proofHits=0,spanHits=0)=>({calls,sourceHits,proofHits,spanHits});
const row=(adaptive,overlap,observation)=>({...classifyReuse(adaptive,overlap),overlapComparison:{observation}});
const single=row(counts(1),counts(1),'WITHIN_MARGIN');
// Actual failed-run counters: dense_lobe_128 has 245 source hits but no
// complete proof or target span hits; this is NOT stable-span reuse.
const dense128=row(counts(3,245),counts(3),'CONSISTENTLY_FASTER');
const dense256=row(counts(3,492),counts(3),'CONSISTENTLY_FASTER');
const repeated=row(counts(11,994,13141,44),counts(11,994,13141,44),'MIXED');
assert.deepEqual(classifyReuse(counts(3,245),counts(3)),{workloadClass:'noStableReuse',reuseKind:'sourceOnly'});
assert.deepEqual(classifyReuse(counts(3),counts(3)),{workloadClass:'noStableReuse',reuseKind:'none'});
assert.deepEqual(classifyReuse(counts(4,0,1),counts(4)),{workloadClass:'positiveReuse',reuseKind:'proofOrSpan'});
assert.deepEqual(classifyReuse(counts(4),counts(4,0,0,1)),{workloadClass:'positiveReuse',reuseKind:'proofOrSpan'});
const review=reviewPolicy({single,dense128,dense256,repeated});
assert.deepEqual(review.groups,{single:1,noStableReuse:2,positiveReuse:1});
assert.deepEqual(review.reuseKinds,{none:1,sourceOnly:2,proofOrSpan:1});
assert.equal(review.coverageComplete,true);assert.equal(review.recommendation,'KEEP_ADAPTIVE_DEFAULT');
assert.equal(reviewPolicy({single,repeated}).coverageComplete,false);
assert.equal(reviewPolicy({single}).coverageComplete,false);
assert.throws(()=>reviewPolicy({}));
assert.throws(()=>reviewPolicy({a:{...single,workloadClass:'unknown'}}));
assert.throws(()=>reviewPolicy({a:{...single,reuseKind:'sourceOnly'}}));
assert.throws(()=>reviewPolicy({a:{...repeated,workloadClass:'noStableReuse'}}));
assert.throws(()=>classifyReuse(counts(1,1),counts(1)),/single-candidate/);
assert.throws(()=>classifyReuse(counts(3),counts(4)),/counts differ/);
assert.throws(()=>classifyReuse(counts(3,-1),counts(3)),/counters/);
assert.throws(()=>classifyReuse(counts(3),counts(3,0,NaN)),/counters/);
// Reproduce the relevant tradeoff: a smaller retained cache can incur
// more actual proof/arc work. Never promote on timing alone.
const sampleWork=(computedNodes,builtPieces,proofEntries,storedPieces,proofHits=0,spanHits=0)=>(
 {computedNodes,builtPieces,proofEntries,storedPieces,proofHits,spanHits});
const fullRow=(classification,adaptive,overlap,stableSpans,work)=>{
 const pairedTimingsMs={adaptive,overlap,stableSpans};
 return {...classification,pairedTimingsMs,overlapComparison:comparePaired(adaptive,overlap),
  stableSpanComparison:comparePaired(adaptive,stableSpans),comparison:work};
};
const same=sampleWork(10,20,0,0);
const fixtures={
 single:fullRow(single,[10,10,10],[10,10,10],[10,10,10],{complete:same,overlap:same,stableSpans:same}),
 dense:fullRow(dense128,[100,100,100],[86,86,86],[87,87,87],{
  complete:sampleWork(4554,12192,4096,8128),overlap:sampleWork(4554,12192,0,0),stableSpans:sampleWork(4554,12192,0,0)}),
 repeated:fullRow(repeated,[100,100,100],[99,99,99],[200,200,200],{
  complete:sampleWork(4117,11584,4066,8512,13141,44),overlap:sampleWork(4117,11584,4066,8512,13141,44),
  stableSpans:sampleWork(9706,19072,3541,5440,7552,29)})
};
const decision=reviewAlternatives(fixtures);
assert.equal(decision.recommendation,'KEEP_ADAPTIVE_DEFAULT');
assert.equal(decision.coverageComplete,true);
assert.equal(decision.alternatives.stableSpans.slowerByClass.positiveReuse,1);
assert.deepEqual(decision.alternatives.stableSpans.moreProofWork,['repeated']);
assert.deepEqual(decision.alternatives.stableSpans.moreArcWork,['repeated']);
assert.deepEqual(decision.alternatives.stableSpans.lessRetainedProof,['dense','repeated']);
assert.deepEqual(decision.alternatives.overlap.moreProofWork,[]);
assert.throws(()=>reviewAlternatives({...fixtures,repeated:{...fixtures.repeated,stableSpanComparison:{...fixtures.repeated.stableSpanComparison,observation:'WITHIN_MARGIN'}}}),/Inconsistent/);
assert.throws(()=>reviewAlternatives({...fixtures,repeated:{...fixtures.repeated,comparison:{...fixtures.repeated.comparison,stableSpans:sampleWork(-1,1,1,1)}}}),/counters/);
console.log('ADAPTIVE POLICY REVIEW PASS: paired observations, coverage and conservative recommendation.');
