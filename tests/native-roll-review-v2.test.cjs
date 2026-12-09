'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {parseProbe,validateProbe,createManifest,review}=require('../docs/native-qa/review-native-roll.cjs');
const fixture=()=>({scope:'native-cpu-probe',visualAcceptance:'MANUAL',passed:true,
 cases:Array.from({length:6},(_,i)=>({id:'RR0'+(i+1),ok:true,segments:i===0?2:16,vertices:i===0?24:144,
 overBudget:i===0?2:0,seamError:0}))});
const line=r=>'Console [Cocos Splines Roll QA] '+JSON.stringify(r);
assert.deepEqual(parseProbe(line(fixture())),fixture());
assert.equal(validateProbe(fixture()).status,'MATCHED_REPORTED_CPU');
assert.throws(()=>parseProbe(line(fixture())+'\n'+line(fixture())),/exactly one/);
assert.throws(()=>parseProbe('x'.repeat(65537)),/oversized/);
let r=fixture();r.cases[0].overBudget=0;assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();r.cases[4].seamError=.001;assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();r.cases[3].vertices++;assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();r.cases[1].segments=2;assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
r=fixture();r.cases[5].id='RR01';assert.throws(()=>validateProbe(r),/duplicate/);
r=fixture();r.cases[0]={id:'RR01',ok:false,error:'fixture failure'};assert.throws(()=>validateProbe(r),/passed flag/);
r.passed=false;assert.equal(validateProbe(r).status,'REVIEW_REQUIRED');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'roll-qa-review-'));
try{
 const m=createManifest('Commit: '+'a'.repeat(40)+'\nExtension package version: 0.9.12\n');
 assert.equal(m.cases.length,12);assert.equal(review(m,dir).status,'INCOMPLETE');
 Object.assign(m.environment,{creator:'3.8.8',gizmos:'test',platform:'test',gpu:'test',date:'2026-12-09'});
 fs.writeFileSync(path.join(dir,'cpu.txt'),line(fixture()));m.cpuLog='cpu.txt';
 assert.equal(review(m,dir).status,'INCOMPLETE');
 for(const c of m.cases){c.status='PASS';c.observations='Synthetic unit test only.';c.evidence=[c.id+'.txt'];fs.writeFileSync(path.join(dir,c.evidence[0]),'mock evidence');}
 let result=review(m,dir);assert.equal(result.status,'READY_FOR_HUMAN_REVIEW');assert.equal(result.nativeAcceptance,'NOT_CERTIFIED');
 assert.match(result.manual[0].evidence[0].sha256,/^[0-9a-f]{64}$/);
 m.cases[0].status='FAIL';assert.equal(review(m,dir).status,'REVIEW_REQUIRED');m.cases[0].status='PASS';
 m.cases[0].evidence=[];assert.equal(review(m,dir).status,'INCOMPLETE');
 m.cases[0].evidence=['../outside'];assert.throws(()=>review(m,dir),/relative/);
 m.cases[0].evidence=['link'];fs.symlinkSync(path.join(dir,'RR01.txt'),path.join(dir,'link'));
 assert.throws(()=>review(m,dir),/symlink/);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('NATIVE ROLL QA REVIEW V2 PASS: bounded CPU report, manual evidence, hashes and no automatic certification.');
