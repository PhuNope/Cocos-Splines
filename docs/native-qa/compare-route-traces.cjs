'use strict';
const {load}=require('./analyze-route-trace.cjs');
const {compareRouteTraces}=require('../../dist/SplineRouteTraceComparison');
if(require.main===module){
 try{
  const [before,after,...rest]=process.argv.slice(2);
  if(!before||!after||rest.length)throw Error('Usage: node docs/native-qa/compare-route-traces.cjs BEFORE.json AFTER.json');
  const a=load(before),b=load(after),r=compareRouteTraces(a.report,b.report);
  console.log(JSON.stringify({...r,inputSha256:{before:a.sha256,after:b.sha256}},null,2));
  process.exitCode=r.status==='OBSERVED_WINDOWS_COMPARABLE'?0:1;
 }catch(e){console.error(String(e.message||e));process.exitCode=2;}
}
