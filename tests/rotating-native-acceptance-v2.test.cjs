'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {template,review,parseComparison,checkComparison,ENV}=require('../docs/native-qa/rotating-qa-acceptance.cjs');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'rotating-qa-'));
try{
 const m=template();assert(m.cases.every(c=>c.status==='NOT RUN'));
 assert.throws(()=>review(m,folder),/SHA/);
 m.buildSha='a'.repeat(40);for(const key of ENV)m.environment[key]='fixture';
 let r=review(m,folder);assert.equal(r.status,'incomplete-or-inconsistent');assert.equal(r.issues.length,8);assert.equal(r.nativeCertified,false);
 const counts=(extra={})=>({candidates:1,segments:16,clear:16,contact:0,uncertain:0,budgetExhausted:0,fallback:0,intervals:32,meshWork:0,queryBudgetFallback:0,...extra});
 const report={envelope:0,toward:.904,away:1,mesh:.99,towardMetrics:counts({clear:15,uncertain:1}),
  awayMetrics:counts(),meshMetrics:counts({clear:15,uncertain:1,meshWork:40}),meshBvhNodes:20,meshTriangleTests:20};
 assert.deepEqual(checkComparison(report),[]);
 assert.deepEqual(parseComparison('[Rotating Proximity Example] '+JSON.stringify(report)),report);
 assert.throws(()=>parseComparison('nothing'),/one/);
 assert(checkComparison({...report,toward:0}).length);
 assert.throws(()=>checkComparison({...report,meshMetrics:counts({meshWork:65537})}),/counters/);
 for(const row of m.cases){
  row.status='PASS';row.observations='Synthetic fixture only, not native evidence.';
  const file=row.id+'.txt';row.evidence=[file];fs.writeFileSync(path.join(folder,file),row.observations);
 }
 assert.equal(review(m,folder).status,'incomplete-or-inconsistent');
 m.cases[0].comparisonLog='RC01.txt';fs.writeFileSync(path.join(folder,'RC01.txt'),'[Rotating Proximity Example] '+JSON.stringify(report));
 r=review(m,folder);assert.equal(r.status,'ready-for-manual-review');assert.equal(r.nativeCertified,false);
 assert(r.cases.every(c=>c.evidence[0].sha256.length===64));
 fs.writeFileSync(path.join(folder,'RC01.txt'),JSON.stringify({...report,away:0}));
 assert.equal(review(m,folder).status,'incomplete-or-inconsistent');
 m.cases[1].evidence=['../outside'];assert.throws(()=>review(m,folder),/path/);
 m.cases[1].evidence=['link'];fs.symlinkSync(path.join(folder,'RC02.txt'),path.join(folder,'link'));
 assert.throws(()=>review(m,folder),/symlink/);
 m.cases[1].evidence=['RC02.txt'];m.cases[1].status='NOT RUN';assert.throws(()=>review(m,folder),/NOT RUN/);
 console.log('ROTATING NATIVE QA REVIEW PASS: incomplete/consistent evidence, numeric gates, hashes and path rejection.');
}finally{fs.rmSync(folder,{recursive:true,force:true});}
