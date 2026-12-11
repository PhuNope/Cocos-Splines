'use strict';
const {load}=require('./analyze-route-trace.cjs');
const {renderRouteTraceHtml}=require('../../dist/SplineRouteTraceViewer');
if(require.main===module){
 try{
  const [file,...rest]=process.argv.slice(2);
  if(!file||rest.length)throw Error('Usage: node docs/native-qa/view-route-trace.cjs TRACE.json > report.html');
  const input=load(file);
  process.stdout.write(renderRouteTraceHtml(input.report,input.sha256)+'\n');
 }catch(e){console.error(String(e.message||e));process.exitCode=2;}
}
