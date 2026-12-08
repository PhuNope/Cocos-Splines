'use strict';
const assert=require('node:assert/strict');
const {template,review,GROUPS,ENV}=require('../docs/native-qa/review-frozen-frame-unified.cjs');
const m=template();m.buildSha='a'.repeat(40);for(const k of ENV)m.environment[k]='synthetic';
const empty=review(m,()=>{throw Error('Unexpected read');});
assert.equal(empty.status,'incomplete-or-inconsistent');assert.equal(empty.requiredRuns,204);
assert.equal(empty.suppliedRuns,0);assert.equal(empty.matchedRuns,0);
assert.equal(empty.nativeCertified,false);assert.equal(empty.admissionRelaxationAllowed,false);
assert.equal(empty.runtimeAuthority,'orbit-sphere');
assert.deepEqual(Object.keys(empty.groups),GROUPS);
assert.equal(empty.issues.length,68);
assert.throws(()=>review({...m,repeats:1},()=>''),/settings/);
assert.throws(()=>review({...m,modelAllowance:1},()=>''),/settings/);
assert.throws(()=>review({...m,executionScope:'single-play'},()=>''),/settings/);
assert.throws(()=>review({...m,groups:{...m.groups,other:[]}},()=>''),/settings/);
const positive={...m,groups:{...m.groups,positive:['session.json']}};
assert.throws(()=>review(positive,()=>JSON.stringify({schema:'cocos-splines/frozen-frame-matrix-session/v1'})),/standalone fixture/);
assert.throws(()=>review(positive,()=>JSON.stringify({status:'ready-for-manual-review'})),/standalone fixture/);
assert.throws(()=>review({...m,groups:{...m.groups,positive:['../bad']}},()=>''),/path/);
const blocked={schema:'cocos-splines/frozen-frame-rejection/v1',status:'blocked',reason:'setup failed',
 buildSha:m.buildSha,caseId:'source-shear',capsule:false,direction:1,runLabel:'r1',baseline:null,evidence:null,
 ownedOccupantRemoved:true,nativeCertified:false,runtimeAuthority:'orbit-sphere'};
const partial=review({...m,groups:{...m.groups,rejection:['negative.json']}},()=>JSON.stringify(blocked));
assert.equal(partial.suppliedRuns,1);assert(partial.issues.some(x=>x.includes('setup failed')));
assert.throws(()=>review({...m,groups:{...m.groups,rejection:['a','b']}},()=>JSON.stringify(blocked)),/Duplicate evidence bytes/);
assert.throws(()=>review({...m,groups:{...m.groups,rejection:['a']}},()=>JSON.stringify({...blocked,buildSha:'b'.repeat(40)})),/identity/);
// Reuse a valid report in a second group is refused before that reviewer
// can interpret the record. Positive fixture must itself be valid.
const fixture={schema:'cocos-splines/frozen-frame-fixture-run/v1',buildSha:m.buildSha,runLabel:'r1',
 caseId:'FF01',capsule:false,direction:1,status:'blocked',reason:'setup failed',frames:8,warmupFrames:8,timeoutFrames:120,
 config:{caseId:'FF01',capsule:false,direction:1,from:.2,to:.4,length:10,boxHalf:{x:.2,y:.2,z:2},
 capsuleRadius:.2,capsuleCylinderHeight:3.6,gap:.1,tolerance:.05,modelAllowance:.001,
 maxPairTests:4096,maxIntervals:256,unsupportedUp:false,obstacle:null},probeJson:null,
 ownedOccupantsRemoved:true,nativeAcceptance:'NOT_CERTIFIED'};
assert.throws(()=>review({...m,groups:{...m.groups,positive:['same'],identity:['same']}},()=>JSON.stringify(fixture)),/reused evidence path/);
assert.throws(()=>review({...m,groups:{...m.groups,positive:['a'],identity:['b']}},()=>JSON.stringify(fixture)),/Duplicate evidence bytes/);
console.log('FROZEN FRAME UNIFIED EVIDENCE PASS: empty, partial and invalid evidence; native NOT RUN.');
