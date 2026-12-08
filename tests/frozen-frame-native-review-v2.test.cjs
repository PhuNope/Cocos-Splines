'use strict';
const assert=require('node:assert/strict');
const {review,checkReport,parse}=require('../docs/native-qa/review-frozen-frame.cjs');
function errorEvidence(from,to,unsupported){
 const row={positionError:.00001,frameError:.00001,maxAxisError:.00001,pointErrorEstimate:.00003};
 return unsupported?{status:'unavailable',reason:'alignment-settings',nativeCertified:false,continuousBound:false}:
 {status:'measured',scope:'evaluator-samples-and-current-start-readback',nativeCertified:false,continuousBound:false,
  pivotRadius:2,modelAllowance:.001,observedMax:.00003,observedWithinAllowance:true,
  actualStart:{...row},samples:Array.from({length:17},(_,i)=>({...row,progress:i===0?from:i===16?to:from+(to-from)*i/16}))};
}
function fixture(id){
 const blocked=['FF03','FF04'].includes(id),budget=id==='FF06',lateral=id==='FF02';
 const limited=blocked||lateral,cmp=budget?'inconclusive':blocked?'both-limited':lateral?'orbit-limited-only':'both-clear';
 const pose=[0,0,0,0,0,0,0,1],status=budget?'budget':blocked?'uncertain':'clear';
 return {schema:'cocos-splines/frozen-frame-native-probe/v2',buildSha:'a'.repeat(40),caseId:id,runLabel:'synthetic',
  nativeAcceptance:'NOT_CERTIFIED',from:0,to:id==='FF04'?0:.2,dir:1,
  options:{tolerance:.05,modelAllowance:.001,maxPairTests:budget?0:4096,maxIntervals:budget?0:256,errorSamples:17},
  before:pose,after:[...pose],poseUnchanged:true,
  errorMeasurement:errorEvidence(0,id==='FF04'?0:.2,id==='FF05'),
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
const measured=rows[0].errorMeasurement;
assert(checkReport({...rows[0],schema:'cocos-splines/frozen-frame-native-probe/v1'}).some(x=>x.includes('missing')));
assert.throws(()=>checkReport({...rows[0],errorMeasurement:undefined}),/measurement header/);
assert(checkReport({...rows[0],errorMeasurement:{...measured,observedMax:0}}).some(x=>x.includes('maximum')));
assert(checkReport({...rows[0],errorMeasurement:{...measured,actualStart:{...measured.actualStart,
 positionError:.01,pointErrorEstimate:.01002},observedMax:.01002,observedWithinAllowance:false}}).some(x=>x.includes('exceeds')));
assert(checkReport({...rows[0],errorMeasurement:{...measured,samples:measured.samples.map((r,i)=>i===1?{...r,progress:.2}:r)}}).some(x=>x.includes('schedule')));
console.log('FROZEN FRAME NATIVE REVIEW PASS: synthetic evidence only; native NOT RUN.');
