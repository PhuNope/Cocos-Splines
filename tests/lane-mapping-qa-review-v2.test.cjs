'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const script=path.resolve(__dirname,'../docs/native-qa/review-lane-mapping.cjs');
const {CASES,template,review}=require(script);
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'lane-mapping-review-'));
const build='a'.repeat(40);
try{
 const m=template(build);assert.equal(m.cases.length,10);
 assert.equal(review(m,folder).status,'INCOMPLETE_OR_INCONSISTENT');
 Object.assign(m.environment,{gizmos:'test',os:'test',device:'synthetic',operator:'test'});
 for(const row of m.cases){row.status='PASS';row.notes='Synthetic '+row.id;row.evidence=[row.id+'.log'];fs.writeFileSync(path.join(folder,row.evidence[0]),row.notes);}
 const fixture=fs.readFileSync(path.resolve(__dirname,'../examples/installable/Traffic/PortableLaneMappingV32.json'));
 fs.writeFileSync(path.join(folder,'before.json'),fixture);fs.writeFileSync(path.join(folder,'after.json'),fixture);
 m.roundTrip={before:'before.json',after:'after.json'};
 const ready=review(m,folder);assert.equal(ready.status,'REPORTED_READY_FOR_MANUAL_REVIEW');
 assert.equal(ready.nativeAcceptance,'NOT_CERTIFIED');assert.equal(ready.releaseApproval,'NOT_GRANTED');
 assert.equal(ready.roundTrip.status,'MATCHED_REPORTED_V32');assert.equal(ready.inputs.length,12);
 assert(ready.inputs.every(e=>/^[a-f0-9]{64}$/.test(e.sha256)));
 const bad=structuredClone(m);bad.cases[0].status='FAIL';assert.equal(review(bad,folder).status,'INCOMPLETE_OR_INCONSISTENT');
 bad.cases[0].status='NOT RUN';assert.throws(()=>review(bad,folder),/NOT RUN/);
 const duplicate=structuredClone(m);duplicate.cases[1].id=CASES[0];assert.throws(()=>review(duplicate,folder),/duplicate/);
 const missing=structuredClone(m);missing.roundTrip.after=null;assert.equal(review(missing,folder).status,'INCOMPLETE_OR_INCONSISTENT');
 const unsafe=structuredClone(m);unsafe.cases[0].evidence=['../outside.log'];assert.throws(()=>review(unsafe,folder),/Unsafe/);
 fs.copyFileSync(path.join(folder,'LM01.log'),path.join(folder,'duplicate.log'));
 const duplicated=structuredClone(m);duplicated.cases[1].evidence=['duplicate.log'];assert(review(duplicated,folder).issues.some(x=>x.includes('Duplicate evidence bytes')));
 const changed=JSON.parse(fixture);changed.roots[3].components[0].arrays.laneMappings[0].toLane=1;
 fs.writeFileSync(path.join(folder,'after.json'),JSON.stringify(changed));
 assert.equal(review(m,folder).roundTrip.status,'REPORTED_MISMATCH');
 fs.writeFileSync(path.join(folder,'after.json'),fixture);
 const run=(...args)=>cp.spawnSync(process.execPath,[script,...args],{cwd:folder,encoding:'utf8'}).status;
 assert.equal(run('init',build,'template.json'),0);assert.equal(run('init',build,'template.json'),2);
 assert.equal(run('review','template.json','incomplete.json'),1);
 fs.writeFileSync(path.join(folder,'manifest.json'),JSON.stringify(m));
 assert.equal(run('review','manifest.json','result.json'),0);
 assert.equal(run('review','manifest.json','result.json'),2);
 assert.equal(run('init','invalid','bad.json'),2);
}finally{fs.rmSync(folder,{recursive:true,force:true});}
console.log('LANE MAPPING QA REVIEW PASS: synthetic reports, V32 parity, evidence hashes, blockers and CLI; NOT_CERTIFIED.');
