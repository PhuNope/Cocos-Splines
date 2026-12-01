'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {previewMetadata,createManifest,review}=require('../docs/native-qa/lod-qa-acceptance.cjs');
const catalog=require('../docs/native-qa/lod-qa-cases.json').cases;
const doc=fs.readFileSync(path.join(__dirname,'../docs/native-qa/README.md'),'utf8');
assert(catalog.length>=75);assert.equal(new Set(catalog.map(c=>c.id)).size,catalog.length);
for(const c of catalog)assert(doc.includes('| '+c.id.split('/')[1]+' | '+c.action+' | '+c.expected+' | NOT RUN |'));
assert(catalog.some(c=>c.id==='assetdb/LR01')&&catalog.some(c=>c.id==='refresh/LR01'));
const env={...previewMetadata('Commit: '+'a'.repeat(40)+'\nExtension package version: 0.9.12\n'),creator:'3.8.8',gizmos:'3.0.3',target:'editor',device:'fixture'};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lod-qa-'));
try{
 const m=createManifest(env);assert.equal(review(m,dir).totals['NOT RUN'],catalog.length);
 assert.equal(review(m,dir).nativeAcceptance,'NOT_CERTIFIED');
 const r=m.cases[0];r.status='PASS';assert.throws(()=>review(m,dir),/requires observations/);
 r.observations='Observed expected output';r.evidence=['log.txt'];fs.writeFileSync(path.join(dir,'log.txt'),'actual fixture log');
 const report=review(m,dir);assert.equal(report.totals.PASS,1);assert.equal(report.cases[0].evidence[0].sha256,crypto.createHash('sha256').update('actual fixture log').digest('hex'));
 r.evidence=['../outside.txt'];assert.throws(()=>review(m,dir),/without traversal/);
 r.evidence=['log.txt'];m.cases[1].id=r.id;assert.throws(()=>review(m,dir),/duplicate/);
 const all=createManifest(env);for(const c of all.cases)Object.assign(c,{status:'PASS',observations:'synthetic test fixture',evidence:['log.txt']});
 const reviewed=review(all,dir);assert.equal(reviewed.status,'reported-pass-review-required');assert.equal(reviewed.nativeAcceptance,'NOT_CERTIFIED');assert.equal(reviewed.uniqueEvidenceFiles,1);
 assert.throws(()=>previewMetadata('Commit: abcdef0\nExtension package version: 0.9.12'),/full commit/);
 console.log('LOD QA acceptance toolkit PASS: scoped IDs, evidence checks, no certification.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
