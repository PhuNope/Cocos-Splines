'use strict';
const {readHealthReport,compareHealthReports}=require('../../dist/SplineLodHealthReport');
try{
 if(process.argv.length!==4)throw Error('Usage: node docs/native-qa/compare-lod-health.cjs before.json after.json');
 const result=compareHealthReports(readHealthReport(process.argv[2]),readHealthReport(process.argv[3]));
 console.log(JSON.stringify(result,null,2));
 process.exitCode=result.status==='unchanged'?0:1;
}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
