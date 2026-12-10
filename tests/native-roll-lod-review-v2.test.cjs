'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {parseProbe,validateProbe,createManifest,review}=require('../docs/native-qa/review-native-roll-lod.cjs');
const A='a'.repeat(40),B='b'.repeat(40);
const schedule=[[10.5,0,0],[12,0,1],[9.5,1,1],[8,1,0],[25,0,1],[42,1,1],[45,1,2],[38,2,2],[35,2,1],[8,1,0],[70,0,2],[0,2,0]];
function fixture(closed=false){
 const rings=[257,129,65],bands=closed?4:1,expected=rings.map(n=>({id:'output',vertices:n*2*bands,indices:(n-1)*6*bands,triangles:(n-1)*2*bands}));
 return {schema:'cocos-splines-native-roll-lod-v1',nativeAcceptance:'NOT_CERTIFIED',
  scope:'synchronous runtime update and CPU mesh readback; no GPU or physics contact certification',
  buildSha:A,runLabel:closed?'closed-session':'open-session',closed,status:'matched',reason:'',
  rings,expected,initialColliderCounts:{vertices:257*2,indices:expected[0].indices,triangles:expected[0].triangles},
  rows:schedule.map(([distance,from,to])=>({distance,from,to,counts:{...expected[to]},meshReused:from===to,
   colliderReused:true,fullBakeUnchanged:true,retainedUv:true,fullRestored:to===0,seamError:0,frameBuilds:0,matched:true})),
  cleanupRequested:true,colliderReleased:true};
}
const line=r=>'Console [CocosSplinesNativeRollLod] '+JSON.stringify(r);
for(const closed of [false,true]){
 const r=fixture(closed);assert.deepEqual(parseProbe(line(r)),r);assert.deepEqual(parseProbe(JSON.stringify(r)),r);
 assert.equal(validateProbe(r,A,closed).status,'MATCHED_REPORTED_CPU');
 assert.equal(validateProbe(r,B,closed).status,'REVIEW_REQUIRED');
 assert.equal(validateProbe(r,A,!closed).status,'REVIEW_REQUIRED');
}
assert.throws(()=>parseProbe(line(fixture())+'\n'+line(fixture())),/exactly one/);
assert.throws(()=>parseProbe('x'.repeat(131073)),/oversized/);
for(const change of [
 r=>r.rows.pop(),r=>r.rows[0].colliderReused=false,r=>r.rows[1].fullBakeUnchanged=false,
 r=>r.rows[2].retainedUv=false,r=>r.rows[0].meshReused=false,r=>r.rows[0].fullRestored=false,
 r=>r.rows[0].seamError=.01,r=>r.rows[0].frameBuilds=1,r=>r.rows[0].counts.indices=7,
 r=>r.rows[1].distance=13,r=>r.rows[1].matched=false,r=>r.nativeAcceptance='PASS'
]){
 const r=fixture();change(r);assert.throws(()=>validateProbe(r,A,false));
}
let r=fixture();r.colliderReleased=false;assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();r.rings[2]=130;assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();r.rows[0].colliderReused=false;r.rows[0].matched=false;r.rows=r.rows.slice(0,1);
r.status='mismatch';r.reason='failed step';assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();r.status='canceled';r.reason='canceled';r.rows=[];assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();const {schema,nativeAcceptance,scope,closed,buildSha}=r;
assert.equal(validateProbe({schema,nativeAcceptance,scope,closed,buildSha,status:'blocked',reason:'backend unavailable'}).status,'REVIEW_REQUIRED');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roll-lod-review-'));
try{
 const preview='Commit: '+A+'\nExtension package version: 0.9.12\n';
 const m=createManifest(preview);assert.equal(m.cases.length,10);assert.equal(review(m,dir).status,'INCOMPLETE');
 Object.assign(m.environment,{creator:'3.8.8',gizmos:'test',platform:'test',device:'test',gpu:'test',physicsBackend:'test',date:'2026-12-10'});
 for(const key of ['open','closed']){m.cpuLogs[key]=key+'.txt';fs.writeFileSync(path.join(dir,m.cpuLogs[key]),line(fixture(key==='closed')));}
 assert.equal(review(m,dir).status,'INCOMPLETE');
 for(const c of m.cases){
  c.status='PASS';c.observations='Synthetic unit test only.';
  c.evidence=[c.id==='RL01'?'open.txt':c.id==='RL02'?'closed.txt':c.id+'.txt'];
  if(!fs.existsSync(path.join(dir,c.evidence[0])))fs.writeFileSync(path.join(dir,c.evidence[0]),'mock evidence');
 }
 let result=review(m,dir);assert.equal(result.status,'READY_FOR_HUMAN_REVIEW');assert.equal(result.nativeAcceptance,'NOT_CERTIFIED');
 assert.match(result.cpu.open.sha256,/^[a-f0-9]{64}$/);
 m.cases[0].evidence=['closed.txt'];assert.equal(review(m,dir).status,'REVIEW_REQUIRED');m.cases[0].evidence=['open.txt'];
 m.cases[3].status='FAIL';assert.equal(review(m,dir).status,'REVIEW_REQUIRED');m.cases[3].status='PASS';
 m.cpuLogs.closed='open.txt';assert.equal(review(m,dir).status,'REVIEW_REQUIRED');m.cpuLogs.closed='closed.txt';
 r=fixture(true);r.runLabel=fixture().runLabel;fs.writeFileSync(path.join(dir,'closed.txt'),line(r));
 assert.equal(review(m,dir).status,'REVIEW_REQUIRED');fs.writeFileSync(path.join(dir,'closed.txt'),line(fixture(true)));
 m.cases[3].evidence=['../outside'];assert.throws(()=>review(m,dir),/relative/);
 fs.symlinkSync(path.join(dir,'RL04.txt'),path.join(dir,'link'));m.cases[3].evidence=['link'];assert.throws(()=>review(m,dir),/symlink/);
 m.cases[3].evidence=['RL04.txt'];
 const cli=path.resolve(__dirname,'../docs/native-qa/review-native-roll-lod.cjs'),manifest=path.join(dir,'manifest.json'),previewFile=path.join(dir,'PREVIEW_BUILD.txt');
 fs.writeFileSync(previewFile,preview);
 const run=(...args)=>cp.spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
 assert.equal(run('init',previewFile,manifest).status,0);assert.equal(run('init',previewFile,manifest).status,2);
 assert.equal(run('review',manifest).status,1);
 fs.writeFileSync(manifest,JSON.stringify(m));let output=run('review',manifest);assert.equal(output.status,0,output.stderr);
 assert.equal(JSON.parse(output.stdout).nativeAcceptance,'NOT_CERTIFIED');
 fs.writeFileSync(manifest,'{');assert.equal(run('review',manifest).status,2);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('NATIVE ROLL LOD REVIEW PASS: independent schedule predicates, bounded raw evidence and manual review; synthetic only.');
