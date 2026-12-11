'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const {TextDecoder}=require('node:util');
const {MAX_BYTES,parseRouteTrace,analyzeRouteTrace}=require('../../dist/SplineRouteTraceAnalysis');
function load(file){
 const st=fs.lstatSync(file);
 if(!st.isFile()||st.isSymbolicLink()||st.size<=0||st.size>MAX_BYTES)throw Error('Expected bounded regular route trace file.');
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{
  const opened=fs.fstatSync(fd);
  if(!opened.isFile()||opened.dev!==st.dev||opened.ino!==st.ino||opened.size!==st.size)throw Error('Evidence changed before read.');
  const bytes=Buffer.alloc(opened.size+1);
  let n=0;
  while(n<bytes.length){const read=fs.readSync(fd,bytes,n,bytes.length-n,null);if(!read)break;n+=read;}
  const end=fs.fstatSync(fd);
  if(n!==opened.size||end.size!==opened.size||end.mtimeMs!==opened.mtimeMs||end.ctimeMs!==opened.ctimeMs)throw Error('Evidence changed during read.');
  const raw=bytes.subarray(0,n);
  return {report:parseRouteTrace(new TextDecoder('utf-8',{fatal:true}).decode(raw)),
   sha256:crypto.createHash('sha256').update(raw).digest('hex')};
 }finally{fs.closeSync(fd);}
}
if(require.main===module){
 try{
  const [file,...rest]=process.argv.slice(2);
  if(!file||rest.length)throw Error('Usage: node docs/native-qa/analyze-route-trace.cjs TRACE.json');
  const input=load(file),r=analyzeRouteTrace(input.report);
  console.log(JSON.stringify({...r,inputSha256:input.sha256},null,2));
  process.exitCode=0;
 }catch(e){console.error(String(e.message||e));process.exitCode=2;}
}
module.exports={load};
