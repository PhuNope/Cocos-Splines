'use strict';
// Offline review of operator-supplied probe JSON. No native certification.
const fs=require('node:fs'),crypto=require('node:crypto');
const IDS=['FF01','FF02','FF03','FF04','FF05','FF06'];
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const count=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max;
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const unit=v=>finite(v,0,1);
const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
/** Replay reported scalar arithmetic and sample order. The underlying
 * native poses are not independently observed by this offline reviewer. */
function inspectErrorMeasurement(r){
 const o=r.options,e=r.errorMeasurement;
 const issues=[],expect=(ok,msg)=>{if(!ok)issues.push(msg);};
 if(r.schema==='cocos-splines/frozen-frame-native-probe/v1')
  return {issues:['Native error measurement missing (legacy v1 evidence).'],observedMax:null,sampleCount:0};
 assert(Number.isInteger(o.errorSamples)&&o.errorSamples>=2&&o.errorSamples<=257&&e&&
    ['measured','unavailable'].includes(e.status)&&e.nativeCertified===false&&e.continuousBound===false,
    'Invalid native error measurement header.');
 if(e.status==='unavailable'){
  assert(text(e.reason),'Missing native error reason.');
  expect(r.caseId==='FF05'&&e.reason==='alignment-settings','Native error measurement unavailable: '+e.reason);
  return {issues,observedMax:null,sampleCount:0};
 }
 expect(r.caseId!=='FF05','Unsupported alignment must not produce error samples.');
 assert(e.scope==='evaluator-samples-and-current-start-readback'&&
  finite(e.pivotRadius,Number.MIN_VALUE,100)&&e.modelAllowance===o.modelAllowance&&
  Array.isArray(e.samples)&&e.samples.length===o.errorSamples&&
  typeof e.observedWithinAllowance==='boolean'&&finite(e.observedMax,0,Number.MAX_VALUE),
  'Invalid native error sample summary.');
 const near=(a,b)=>Math.abs(a-b)<=1e-12*Math.max(1,Math.abs(a),Math.abs(b));
 let observedMax=0;
 function verifyRow(row){
  assert(row&&['positionError','frameError','pointErrorEstimate','maxAxisError'].every(k=>
    finite(row[k],0,Number.MAX_VALUE)),'Invalid native error row.');
  const estimate=row.positionError+e.pivotRadius*row.frameError;
  assert(Number.isFinite(estimate),'Native error estimate overflow.');
  expect(near(estimate,row.pointErrorEstimate),'Point error arithmetic mismatch.');
  expect(row.frameError+1e-12>=row.maxAxisError&&
    row.frameError<=Math.sqrt(3)*row.maxAxisError+1e-12,'Frame/axis error mismatch.');
  observedMax=Math.max(observedMax,estimate);
 }
 for(const [i,row] of e.samples.entries()){
  const p=i===0?r.from:i===o.errorSamples-1?r.to:r.from+(r.to-r.from)*i/(o.errorSamples-1);
  assert(row&&unit(row.progress),'Invalid native error progress.');
  expect(near(row.progress,p),'Native error sample schedule mismatch.');
  verifyRow(row);
 }
 verifyRow(e.actualStart);
 expect(near(e.observedMax,observedMax),'Native error maximum mismatch.');
 expect(e.observedWithinAllowance===(observedMax<=o.modelAllowance),'Native allowance flag mismatch.');
 expect(observedMax<=o.modelAllowance,'Observed native error exceeds model allowance.');
 return {issues,observedMax,sampleCount:e.samples.length};
}
function checkReport(r){
 assert(r&&['cocos-splines/frozen-frame-native-probe/v1','cocos-splines/frozen-frame-native-probe/v2'].includes(r.schema)&&
    /^[a-f0-9]{40}$/.test(r.buildSha)&&IDS.includes(r.caseId)&&text(r.runLabel)&&
    r.nativeAcceptance==='NOT_CERTIFIED','Invalid probe identity.');
 const o=r.options,s=r.shadow,w=r.write;
 assert(unit(r.from)&&unit(r.to)&&[1,-1].includes(r.dir)&&r.dir*(r.to-r.from)>=0&&o&&
    finite(o.tolerance,Number.MIN_VALUE,100)&&finite(o.modelAllowance,Number.MIN_VALUE,100)&&
    count(o.maxPairTests,4096)&&count(o.maxIntervals,256),'Invalid probe options.');
 assert([r.before,r.after].every(a=>Array.isArray(a)&&a.length===8&&a.every(Number.isFinite))&&
    typeof r.poseUnchanged==='boolean','Invalid pose evidence.');
 assert(s&&['compared','incomplete','unavailable'].includes(s.status)&&
    w&&['compared','unavailable'].includes(w.status),'Invalid diagnostic status.');
 const issues=[],expect=(v,msg)=>{if(!v)issues.push(msg);};
 expect(r.poseUnchanged&&r.before.every((v,i)=>v===r.after[i])&&r.before[0]===r.from,'Pose changed during probe.');
 if(s.status==='compared'){
  const b=s.baseline,f=s.frozen;
  assert(count(s.pieceCount,256)&&s.pieceCount>0&&count(s.visited,65535)&&
    finite(s.maxPadding,0,o.tolerance)&&b&&['clear','budget','obstacle'].includes(b.reason)&&
    [b.requestedDistance,b.coveredDistance,b.availableDistance].every(x=>finite(x,0,1e9))&&
    b.availableDistance<=b.coveredDistance&&b.coveredDistance<=b.requestedDistance&&count(b.windows,8)&&
    typeof b.obstacle==='boolean'&&f&&['clear','uncertain','budget'].includes(f.status)&&
    count(f.clearedPieces,s.pieceCount)&&count(f.pairTests,o.maxPairTests)&&
    count(f.fallbackTests,f.pairTests)&&typeof f.obstacle==='boolean','Invalid shadow evidence.');
  expect(f.status==='clear'?f.clearedPieces===s.pieceCount:f.clearedPieces<s.pieceCount,'Invalid piece coverage.');
  expect(f.status!=='budget'||!f.obstacle,'Budget must not claim an obstacle.');
  const comparison=b.reason==='budget'||f.status==='budget'?'inconclusive':
    b.reason==='clear'?(f.status==='clear'?'both-clear':'frozen-uncertain-only'):
    f.status==='clear'?'orbit-limited-only':'both-limited';
  expect(s.comparison===comparison,'Shadow comparison label mismatch.');
 }else assert(text(s.reason),'Missing shadow reason.');
 if(w.status==='compared'){
  assert(typeof w.guardLimited==='boolean'&&['clear','uncertain','budget'].includes(w.writeStatus)&&
    count(w.intervals,o.maxIntervals)&&Array.isArray(w.legs)&&w.legs.length>=1&&w.legs.length<=2&&
    w.legs.every((l,i)=>l.kind===(i===0?'translation':'rotation')&&
      ['clear','uncertain','budget'].includes(l.status)&&count(l.intervals,o.maxIntervals)&&
      count(l.pairTests,4096)&&typeof l.obstacle==='boolean'),'Invalid write evidence.');
  expect(w.legs.reduce((n,l)=>n+l.intervals,0)===w.intervals,'Write interval sum mismatch.');
  expect(w.legs.length!==2||w.legs[0].status==='clear','Second leg followed unresolved first leg.');
  const last=w.legs.at(-1),status=last.status==='budget'?'budget':
    w.legs.length===2&&w.legs.every(l=>l.status==='clear')?'clear':'uncertain';
  expect(w.writeStatus===status,'Write status mismatch.');
  const comparison=status==='budget'?'inconclusive':w.guardLimited?
    (status==='clear'?'orbit-limited-only':'both-limited'):(status==='clear'?'both-clear':'write-uncertain-only');
  expect(w.comparison===comparison,'Write comparison label mismatch.');
 }else assert(text(w.reason),'Missing write reason.');
 const sc=s.status==='compared',wc=w.status==='compared';
 switch(r.caseId){
 case 'FF01':expect(sc&&wc&&s.comparison==='both-clear'&&w.comparison==='both-clear','Expected unobstructed comparison.');break;
 case 'FF02':expect(sc&&wc&&s.comparison==='orbit-limited-only'&&w.writeStatus==='clear','Expected lateral orbit-only limitation.');break;
 case 'FF03':expect(sc&&wc&&s.frozen.status==='uncertain'&&w.writeStatus==='uncertain','Expected blocking obstacle in both models.');break;
 case 'FF04':expect(r.from===r.to&&sc&&wc&&s.frozen.status==='uncertain'&&w.writeStatus==='uncertain','Expected stationary overlap.');break;
 case 'FF05':expect(s.status==='unavailable'&&w.status==='unavailable','Expected unsupported configuration.');break;
 case 'FF06':expect(o.maxPairTests===0&&o.maxIntervals===0&&sc&&wc&&
     s.frozen.status==='budget'&&w.writeStatus==='budget','Expected bounded work exhaustion.');break;
 }
 issues.push(...inspectErrorMeasurement(r).issues);
 return issues;
}
function parse(raw){
 const prefix='[CocosSplinesNativeFrozenFrame]';
 const str=raw.trim();
 if(str.startsWith('{'))return JSON.parse(str);
 const lines=str.split(/\r?\n/).filter(l=>l.includes(prefix));
 assert(lines.length===1,'Expected exactly one probe report.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length).trim());
}
function review(reports){
 assert(Array.isArray(reports)&&reports.length<=6,'Expected at most six distinct case reports.');
 const seen=new Set(),issues=[],cases=[];let sha=null;
 for(const raw of reports){
  const r=parse(raw),errors=checkReport(r);
  assert(!seen.has(r.caseId),'Duplicate case.');seen.add(r.caseId);
  assert(sha===null||sha===r.buildSha,'Mixed build SHA.');sha=r.buildSha;
  cases.push({id:r.caseId,sha256:crypto.createHash('sha256').update(raw).digest('hex'),issues:errors});
  issues.push(...errors.map(e=>r.caseId+': '+e));
 }
 for(const id of IDS)if(!seen.has(id))issues.push(id+': NOT RUN');
 return {buildSha:sha,status:issues.length?'incomplete-or-inconsistent':'ready-for-manual-review',
    nativeCertified:false,issues,cases,limitations:'Reported diagnostics only; no independent native execution, interpolation, scene or model allowance proof.'};
}
module.exports={checkReport,inspectErrorMeasurement,parse,review,IDS};
if(require.main===module){
 try{
  const args=process.argv.slice(2);assert(args.length<=6,'Expected up to six report files.');
  const r=review(args.map(file=>{const stat=fs.lstatSync(file);
    assert(stat.isFile()&&stat.size>0&&stat.size<=256*1024,'Expected bounded regular report file.');
    const raw=fs.readFileSync(file,'utf8');assert(Buffer.byteLength(raw)<=256*1024,'Report too large.');return raw;}));
  console.log(JSON.stringify(r,null,2));if(r.issues.length)process.exitCode=2;
 }catch(e){console.error(String(e));process.exitCode=1;}
}
