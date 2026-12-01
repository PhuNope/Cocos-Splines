'use strict';
const fs=require('node:fs');
const PREFIX='[CocosSplinesNativeLodProbe] ',MAX_BYTES=262144;
const USAGES=[.8,.4,.1,.4,.8],LEVELS=[0,1,2,1,0],RATIOS=[.6,.25,0];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const text=(v,max)=>typeof v==='string'&&v.length<=max;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
function parseProbe(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=MAX_BYTES,'Probe report exceeds 256 KiB.');
 const raw=text.trim();
 if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected exactly one camera probe Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
function validateProbe(r,{expectedBuildSha}={}){
 const v2=r?.schema==='cocos-splines-native-lod-camera-probe-v2';
 check(v2||r?.schema==='cocos-splines-native-lod-camera-probe-v1','Unsupported camera probe schema.');
 check(text(r.runLabel,256)&&['matched','mismatch','blocked','canceled'].includes(r.status)&&text(r.reason,512)&&typeof r.restored==='boolean'&&r.nativeAcceptance==='NOT_CERTIFIED'&&Array.isArray(r.rows)&&r.rows.length<=5,'Invalid camera probe metadata.');
 const finished=['matched','mismatch'].includes(r.status),issues=[];
 if(finished)check(r.rows.length===5&&r.reason==='','Completed sweep requires five steps and no failure reason.');
 else check(r.reason.trim().length>0,'Incomplete sweep requires a reason.');
 let expectedSamples=null;
 if(v2){
  check(text(r.buildSha,64),'Invalid build SHA field.');
  if(!sha(r.buildSha))issues.push('Full preview build SHA not recorded.');
  if(expectedBuildSha!==undefined){check(sha(expectedBuildSha),'Invalid expected build SHA.');if(!sha(r.buildSha)||r.buildSha.toLowerCase()!==expectedBuildSha.toLowerCase())issues.push('Probe build SHA differs from manifest.');}
  if(r.config===null)check(!finished&&!r.rows.length,'Missing run configuration.');
  else{check(integer(r.config?.samplesPerStep,1,10)&&integer(r.config?.settleFrames,2,30),'Invalid probe configuration.');expectedSamples=r.config.samplesPerStep;}
 }else issues.push('Legacy v1 report lacks configured sample count and build SHA; rerun v2 for evidence.');
 let product=null,rendererCounts=null,samples=0,mismatches=0;const steps=[];
 for(const [i,row] of r.rows.entries()){
  const s=row?.step;check(s?.targetUsage===USAGES[i]&&s.expectedLevel===LEVELS[i]&&finite(s.distance)&&s.distance>0&&Array.isArray(row.samples)&&row.samples.length<=10,'Invalid camera sweep step '+i);
  const k=s.distance*s.targetUsage;check(finite(k)&&k>0,'Invalid camera distance product.');
  if(product===null)product=k;else check(Math.abs(k-product)<=1e-8*Math.max(k,product),'Inconsistent camera-distance plan.');
  if(expectedSamples!==null)check(row.samples.length<=expectedSamples&&(!finished&&i===r.rows.length-1||row.samples.length===expectedSamples),'Incomplete or excessive samples at step '+i);
  else if(finished)check(row.samples.length>=1&&row.samples.length===r.rows[0].samples.length,'Inconsistent legacy sample counts.');
  let failures=0;
  for(const sample of row.samples){
   check(finite(sample?.usage)&&sample.usage>=0&&integer(sample.selected,-1,2)&&typeof sample.matched==='boolean'&&Array.isArray(sample.rendererCounts)&&sample.rendererCounts.length===3&&sample.rendererCounts.every(n=>integer(n,1,128))&&Array.isArray(sample.visibleCounts)&&sample.visibleCounts.length===3&&sample.visibleCounts.every((n,j)=>integer(n,0,sample.rendererCounts[j])),'Invalid sample at step '+i);
   if(rendererCounts===null)rendererCounts=sample.rendererCounts.slice();
   else check(rendererCounts.every((n,j)=>n===sample.rendererCounts[j]),'Renderer counts changed within sweep.');
   const expected=RATIOS.findIndex(t=>sample.usage>=t);
   const match=Math.abs(sample.usage-s.targetUsage)<=.025&&expected===s.expectedLevel&&sample.selected===s.expectedLevel&&sample.visibleCounts.every((n,j)=>n===(j===sample.selected?sample.rendererCounts[j]:0));
   check(match===sample.matched,'Reported matched flag disagrees with recomputed sample.');
   samples++;if(!match){mismatches++;failures++;}
  }
  steps.push({index:i,targetUsage:s.targetUsage,expectedLevel:s.expectedLevel,samples:row.samples.length,mismatches:failures});
 }
 if(finished)check((r.status==='matched')===(mismatches===0),'Reported sweep status disagrees with samples.');
 if(!finished)issues.push('Sweep did not complete: '+r.status+'.');
 if(mismatches)issues.push('Native selection/cull mismatch in '+mismatches+' sample(s).');
 if(!r.restored)issues.push('Camera restoration not confirmed.');
 return {schema:'cocos-splines-lod-camera-probe-review-v1',sourceSchema:r.schema,buildSha:v2?r.buildSha:null,status:issues.length?'review-required':'matched-reported-evidence',reportedStatus:r.status,samples,mismatches,rendererCounts,steps,issues,nativeAcceptance:'NOT_CERTIFIED'};
}
function main(args){
 check(args.length===1||args.length===2,'Usage: validate-lod-camera-probe.cjs report.json [expected-build-sha]');
 const file=args[0],st=fs.lstatSync(file);check(st.isFile()&&st.size<=MAX_BYTES,'Expected bounded regular report file.');
 const result=validateProbe(parseProbe(fs.readFileSync(file,'utf8')),{expectedBuildSha:args[1]});
 console.log(JSON.stringify(result,null,2));return result.status==='matched-reported-evidence'?0:1;
}
if(require.main===module)try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={parseProbe,validateProbe};
