'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const {MAX_BYTES,parseBatchEvidence,compareBatchEvidence}=require('../../dist/SplinePopulationBatchEvidence');
function load(file){
 const st=fs.lstatSync(file);
 if(!st.isFile()||st.isSymbolicLink()||st.size<=0||st.size>MAX_BYTES)throw Error('Expected bounded regular evidence file.');
 const bytes=fs.readFileSync(file);
 if(bytes.length!==st.size)throw Error('Evidence changed during read.');
 return {report:parseBatchEvidence(bytes.toString('utf8')),sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
}
if(require.main===module){
 try{
  const [before,after,...rest]=process.argv.slice(2);
  if(!before||!after||rest.length)throw Error('Usage: node docs/native-qa/compare-population-batch.cjs BEFORE.json AFTER.json');
  const a=load(before),b=load(after),result=compareBatchEvidence(a.report,b.report);
  console.log(JSON.stringify({...result,inputSha256:{before:a.sha256,after:b.sha256}},null,2));
  process.exitCode=result.status==='OBSERVED_MATCH'?0:1;
 }catch(e){console.error(String(e.message||e));process.exitCode=2;}
}
