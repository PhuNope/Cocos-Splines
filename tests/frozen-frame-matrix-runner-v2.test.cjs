'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'frozen-matrix-runner-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,
  path.resolve(__dirname,'../examples/installable/Performance/NativeFrozenFrameMatrixMath.ts')]);
 const {frozenFrameMatrixSchedule}=require(path.join(dir,'NativeFrozenFrameMatrixMath.js'));
 const {CELLS,ENV,reviewSession}=require('../docs/native-qa/review-frozen-frame-matrix.cjs');
 for(let repeats=2;repeats<=5;repeats++){
  const schedule=frozenFrameMatrixSchedule(repeats);assert.equal(schedule.length,24*repeats);
  assert(Object.isFrozen(schedule));assert(schedule.every(Object.isFrozen));
  for(const [i,s] of schedule.entries()){
   assert.equal(s.index,i);assert.equal(s.repeat,Math.floor(i/24)+1);
   assert.equal(s.caseId+'/'+(s.capsule?'capsule':'box')+'/'+(s.reverse?'reverse':'forward'),CELLS[i%24]);
  }
 }
 assert.throws(()=>frozenFrameMatrixSchedule(1));assert.throws(()=>frozenFrameMatrixSchedule(6));
 const environment=Object.fromEntries(ENV.map(k=>[k,'synthetic']));
 const session={schema:'cocos-splines/frozen-frame-matrix-session/v1',buildSha:'a'.repeat(40),
  runLabel:'matrix',repeats:3,status:'blocked',reason:'setup failed',expectedRuns:72,settledRuns:0,
  records:[],cleanupFrames:4,sessionScope:'single-play',nativeAcceptance:'NOT_CERTIFIED'};
 const report=reviewSession(session,environment);
 assert.equal(report.status,'incomplete-or-inconsistent');assert.equal(report.independentRuns,false);
 assert.equal(report.nativeCertified,false);assert.equal(report.cells.length,24);
 assert.throws(()=>reviewSession({...session,settledRuns:1},environment),/session record/);
 assert.throws(()=>reviewSession({...session,sessionScope:'independent'},environment),/session record/);
 console.log('FROZEN FRAME MATRIX RUNNER PASS: pure schedule and incomplete-session review; native NOT RUN.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
