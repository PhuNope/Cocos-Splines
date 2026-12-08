'use strict';
const assert=require('node:assert/strict');
const {review,checkReport,parse}=require('../docs/native-qa/review-frozen-frame.cjs');
function fixture(id){
 const blocked=['FF03','FF04'].includes(id),budget=id==='FF06',lateral=id==='FF02';
 const limited=blocked||lateral,cmp=budget?'inconclusive':blocked?'both-limited':lateral?'orbit-limited-only':'both-clear';
 const pose=[0,0,0,0,0,0,0,1],status=budget?'budget':blocked?'uncertain':'clear';
 return {schema:'cocos-splines/frozen-frame-native-probe/v1',buildSha:'a'.repeat(40),caseId:id,runLabel:'synthetic',
  nativeAcceptance:'NOT_CERTIFIED',from:0,to:id==='FF04'?0:.2,dir:1,
  options:{tolerance:.05,modelAllowance:.001,maxPairTests:budget?0:4096,maxIntervals:budget?0:256},
  before:pose,after:[...pose],poseUnchanged:true,
  shadow:id==='FF05'?{status:'unavailable',reason:'alignment-settings'}:{status:'compared',
    comparison:cmp,pieceCount:1,visited:1,maxPadding:.01,
    baseline:{reason:limited?'obstacle':'clear',requestedDistance:2,coveredDistance:2,availableDistance:limited?0:2,windows:1,obstacle:limited},
    frozen:{status,clearedPieces:status==='clear'?1:0,pairTests:budget?0:1,fallbackTests:0,obstacle:blocked}},
  write:id==='FF05'?{status:'unavailable',reason:'alignment-settings'}:{status:'compared',comparison:cmp,guardLimited:limited,
    writeStatus:status,intervals:budget?0:status==='clear'?2:1,
    legs:status==='clear'?[{kind:'translation',status,intervals:1,pairTests:1,obstacle:false},
      {kind:'rotation',status,intervals:1,pairTests:1,obstacle:false}]:
      [{kind:'translation',status,intervals:budget?0:1,pairTests:budget?0:1,obstacle:blocked}]}
 };
}
const rows=Array.from({length:6},(_,i)=>fixture('FF0'+(i+1)));
const encoded=rows.map(r=>JSON.stringify(r));
assert.equal(review([]).issues.length,6);
const complete=review(encoded);assert.equal(complete.status,'ready-for-manual-review');assert.equal(complete.nativeCertified,false);
assert(complete.cases.every(c=>c.sha256.length===64));
assert.deepEqual(parse('[CocosSplinesNativeFrozenFrame] '+encoded[0]),rows[0]);
assert.throws(()=>review([encoded[0],encoded[0]]),/Duplicate/);
assert.throws(()=>review([encoded[0],JSON.stringify({...rows[1],buildSha:'b'.repeat(40)})]),/Mixed/);
assert(checkReport({...rows[0],after:[0,1,0,0,0,0,0,1]}).length);
assert(checkReport({...rows[0],shadow:{...rows[0].shadow,comparison:'both-limited'}}).length);
assert.throws(()=>checkReport({...rows[0],write:{...rows[0].write,intervals:257}}),/write evidence/);
assert(checkReport({...rows[0],write:{...rows[0].write,intervals:1}}).length);
assert.equal(review(encoded.slice(0,5)).status,'incomplete-or-inconsistent');
console.log('FROZEN FRAME NATIVE REVIEW PASS: synthetic evidence only; native NOT RUN.');
