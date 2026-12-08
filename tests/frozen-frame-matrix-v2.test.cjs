'use strict';
const assert=require('node:assert/strict');
const {template,reviewMatrix,CELLS,ENV}=require('../docs/native-qa/review-frozen-frame-matrix.cjs');
function errorEvidence(from,to,unsupported){
 const row={positionError:.00001,frameError:.00001,maxAxisError:.00001,pointErrorEstimate:.00003};
 return unsupported?{status:'unavailable',reason:'alignment-settings',nativeCertified:false,continuousBound:false}:
 {status:'measured',scope:'evaluator-samples-and-current-start-readback',nativeCertified:false,continuousBound:false,
  pivotRadius:2,modelAllowance:.001,observedMax:.00003,observedWithinAllowance:true,
  actualStart:{...row},samples:Array.from({length:17},(_,i)=>({...row,progress:i===0?from:i===16?to:from+(to-from)*i/16}))};
}
function fixture(cell,repeat){
 const [id,shape,direction]=cell.split('/'),capsule=shape==='capsule',dir=direction==='forward'?1:-1;
 const from=dir===1?.2:.8,to=id==='FF04'?from:from+dir*.2,runLabel='r'+repeat+'-'+shape+'-'+direction;
 const budget=id==='FF06',blocked=id==='FF03'||id==='FF04',lateral=id==='FF02',unsupported=id==='FF05';
 const limited=blocked||lateral,status=budget?'budget':blocked?'uncertain':'clear';
 const cmp=budget?'inconclusive':blocked?'both-limited':lateral?'orbit-limited-only':'both-clear';
 const config={caseId:id,direction:dir,from,to,capsule,
  obstacle:id==='FF01'||unsupported?null:{x:lateral||budget?1.2:0,y:0,z:(from+to)*5,radius:.2},
  length:10,boxHalf:{x:.2,y:.2,z:2},capsuleRadius:.2,capsuleCylinderHeight:3.6,gap:.1,tolerance:.05,
  modelAllowance:.001,maxPairTests:budget?0:4096,maxIntervals:budget?0:256,unsupportedUp:unsupported};
 const pose=[from,0,0,from*10,0,dir===1?0:1,0,dir===1?1:0];
 const probe={schema:'cocos-splines/frozen-frame-native-probe/v2',buildSha:'a'.repeat(40),caseId:id,runLabel,
  nativeAcceptance:'NOT_CERTIFIED',from,to,dir,options:{tolerance:.05,modelAllowance:.001,
  maxPairTests:config.maxPairTests,maxIntervals:config.maxIntervals,errorSamples:17},errorMeasurement:errorEvidence(from,to,unsupported),before:pose,after:[...pose],poseUnchanged:true,
  shadow:unsupported?{status:'unavailable',reason:'alignment-settings'}:{status:'compared',comparison:cmp,
   pieceCount:1,visited:1,maxPadding:.01,baseline:{reason:limited?'obstacle':'clear',requestedDistance:2,
    coveredDistance:2,availableDistance:limited?0:2,windows:1,obstacle:limited},
   frozen:{status,clearedPieces:status==='clear'?1:0,pairTests:budget?0:1,fallbackTests:0,obstacle:blocked}},
  write:unsupported?{status:'unavailable',reason:'alignment-settings'}:{status:'compared',comparison:cmp,
   guardLimited:limited,writeStatus:status,intervals:budget?0:status==='clear'?2:1,
   legs:status==='clear'?[{kind:'translation',status,intervals:1,pairTests:1,obstacle:false},
    {kind:'rotation',status,intervals:1,pairTests:1,obstacle:false}]:
    [{kind:'translation',status,intervals:budget?0:1,pairTests:budget?0:1,obstacle:blocked}]}};
 return {schema:'cocos-splines/frozen-frame-fixture-run/v1',buildSha:probe.buildSha,runLabel,caseId:id,
  status:'captured',reason:'',frames:8,warmupFrames:8,timeoutFrames:120,capsule,direction:dir,config,
  probeJson:JSON.stringify(probe),ownedOccupantsRemoved:true,nativeAcceptance:'NOT_CERTIFIED'};
}
const manifest=template();manifest.buildSha='a'.repeat(40);
for(const key of ENV)manifest.environment[key]='synthetic';
const files=new Map();
for(const cell of CELLS)for(let i=1;i<=3;i++){
 const file=cell.replaceAll('/','-')+'-'+i+'.log';
 manifest.runs.push(file);files.set(file,JSON.stringify(fixture(cell,i)));
}
const run=(m=manifest)=>reviewMatrix(m,file=>files.get(file));
assert.equal(run().status,'ready-for-manual-review');assert.equal(run().matchedRuns,72);
assert.equal(run().nativeCertified,false);
assert.equal(run().cells[0].errorMeasurement.measuredRuns,3);
assert.equal(run().cells[0].errorMeasurement.sampleCount,51);
assert.equal(run().cells.find(c=>c.id.startsWith('FF05')).errorMeasurement.observedMax,null);assert.equal(run().cells.length,24);
assert.equal(run({...manifest,runs:manifest.runs.slice(1)}).status,'incomplete-or-inconsistent');
const file=manifest.runs[0],original=files.get(file),r=JSON.parse(original);
files.set(file,JSON.stringify({...r,ownedOccupantsRemoved:false}));
assert(run().issues.some(x=>x.includes('cleanup')));
files.set(file,JSON.stringify({...r,status:'blocked',reason:'bounds timeout',probeJson:null}));
assert(run().issues.some(x=>x.includes('bounds timeout')));
files.set(file,JSON.stringify({...r,config:{...r.config,gap:.2}}));
assert(run().issues.some(x=>x.includes('constants')));
files.set(file,JSON.stringify({...r,runLabel:'wrong'}));assert.throws(()=>run(),/identity mismatch/);
files.set(file,JSON.stringify({...r,buildSha:'b'.repeat(40)}));assert.throws(()=>run(),/identity/);
files.set(file,files.get(manifest.runs[1]));assert.throws(()=>run(),/Duplicate report bytes/);
files.set(file,original);
assert.throws(()=>run({...manifest,runs:['../x']}),/path/);
assert.throws(()=>run({...manifest,runs:[file,file]}),/duplicate report path/);
console.log('FROZEN FRAME MATRIX REVIEW PASS: 72 synthetic runs, no native certification.');
