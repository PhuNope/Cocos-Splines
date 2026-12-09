'use strict';
const assert=require('node:assert/strict');
const {comparePaired,reviewPolicy}=require('../scripts/adaptive-policy-review.cjs');
const a=comparePaired([10,20,40],[8,16,32]);
assert.equal(a.observation,'CONSISTENTLY_FASTER');assert.deepEqual(a.ratios,[.8,.8,.8]);assert.equal(a.medianRatio,.8);
assert.equal(comparePaired([10,20,40],[12,24,48]).observation,'CONSISTENTLY_SLOWER');
assert.equal(comparePaired([10,20,40],[10,20,40]).observation,'WITHIN_MARGIN');
const mixed=comparePaired([10,100,20],[8,110,20]);assert.equal(mixed.observation,'MIXED');assert.equal(mixed.medianRatio,1);
assert.equal(comparePaired([1,1,1,1],[.5,.8,1,2]).medianRatio,.9);
for(const bad of [[1,2], [0,1,2],[1,NaN,2],[1,Infinity,2],[-1,1,2]])
 assert.throws(()=>comparePaired([1,2,3],bad));
assert.throws(()=>comparePaired([1,2,3],[1,2,3],1));
const row=(workloadClass,observation)=>({workloadClass,overlapComparison:{observation}});
const review=reviewPolicy({a:row('single','WITHIN_MARGIN'),b:row('zeroReuse','CONSISTENTLY_FASTER'),c:row('positiveReuse','CONSISTENTLY_SLOWER')});
assert.equal(review.coverageComplete,true);assert.equal(review.recommendation,'KEEP_ADAPTIVE_DEFAULT');
assert.equal(reviewPolicy({a:row('single','WITHIN_MARGIN')}).coverageComplete,false);
assert.throws(()=>reviewPolicy({}));assert.throws(()=>reviewPolicy({a:row('unknown','MIXED')}));
console.log('ADAPTIVE POLICY REVIEW PASS: paired observations, coverage and conservative recommendation.');
