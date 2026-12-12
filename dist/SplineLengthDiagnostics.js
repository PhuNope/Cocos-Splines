'use strict';
// Bounded scalar-only projection of the recorded runtime baseline.
// Never expose Component/Node references or imply fresh geometry.
function validateLengthDiagnostics(value){
 const fail=()=>{throw Error('Invalid length diagnostics snapshot.');};
 const num=n=>Number.isFinite(n)&&n>=0;
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!object(value))fail();
 const {space,baselineStatus,lengthBaseline,effectiveTolerance,autoCheck,additionalStatus}=value;
 if(![null,0,1].includes(space)||!['inactive','unavailable','pending','ready'].includes(baselineStatus)||
    (space===null&&!['inactive','unavailable'].includes(baselineStatus))||
    (baselineStatus==='ready'?!num(lengthBaseline):lengthBaseline!==null)||
    !num(effectiveTolerance)||effectiveTolerance<1e-8||typeof autoCheck!=='boolean'||
    !['valid','invalid'].includes(additionalStatus)||!Array.isArray(value.thresholds)||value.thresholds.length>64||
    (additionalStatus==='invalid'&&value.thresholds.length!==0))fail();
 const ids=new Set();
 function row(r,index){
    if(!object(r))fail();
    const {id,status,threshold,hysteresis,lowerThreshold,upperThreshold,baselineLength,latchedSide,sampleSide}=r;
    if(r.index!==index||!['invalid','disabled','pending','ready'].includes(status))fail();
    if(index===null){if(id!==null||status==='disabled')fail();}
    else{
        if(typeof id!=='string'||!id.trim()||id.length>64||/[\u0000-\u001f\u007f]/.test(id)||ids.has(id)||status==='invalid')fail();
        ids.add(id);
    }
    if(status==='invalid'){
        if([threshold,hysteresis,lowerThreshold,upperThreshold].some(n=>n!==null))fail();
    }else if(![threshold,hysteresis,lowerThreshold,upperThreshold].every(num)||
        lowerThreshold!==Math.max(0,threshold-hysteresis)||upperThreshold!==threshold+hysteresis)fail();
    if(status==='ready'){
        if(baselineStatus!=='ready'||!num(baselineLength)||
           sampleSide!==(baselineLength===threshold?'equal':baselineLength>threshold?'above':'below')||
           (hysteresis>0?!['above','below'].includes(latchedSide):latchedSide!==null))fail();
    }else if(baselineLength!==null||latchedSide!==null||sampleSide!==null)fail();
    return {id,index,status,threshold,hysteresis,lowerThreshold,upperThreshold,baselineLength,latchedSide,sampleSide};
 }
 const primary=row(value.primary,null),thresholds=[];
 for(let i=0;i<value.thresholds.length;i++)thresholds.push(row(value.thresholds[i],i));
 return {space,baselineStatus,lengthBaseline,effectiveTolerance,autoCheck,primary,additionalStatus,thresholds};
}
function formatLengthDiagnostics(value){
 const d=validateLengthDiagnostics(value),n=v=>v===null?'—':String(v);
 const lines=['Recorded runtime baseline: '+d.baselineStatus+' · '+(d.space===0?'Local':d.space===1?'World':'Unknown'),
  'Length baseline: '+n(d.lengthBaseline)+' · Tolerance: '+n(d.effectiveTolerance)+' · Auto Check: '+(d.autoCheck?'On':'Off')];
 const row=(name,r)=>name+' · '+r.status+'\n  Threshold: '+n(r.threshold)+' · Hysteresis: '+n(r.hysteresis)+
   ' · Band: '+n(r.lowerThreshold)+' / '+n(r.upperThreshold)+'\n  Baseline: '+n(r.baselineLength)+
   ' · Sample: '+(r.sampleSide??'—')+' · Latch: '+(r.latchedSide??'—');
 lines.push(row('Primary',d.primary));
 lines.push(d.additionalStatus==='invalid'?'Additional thresholds: invalid list (suppressed)':'Additional thresholds: '+d.thresholds.length);
 for(const r of d.thresholds)lines.push(row('#'+(r.index+1)+' '+r.id,r));
 lines.push('Recorded snapshot only, not current geometry. Zero hysteresis has no latch. Refresh to read again.');
 return lines.join('\n');
}
module.exports={validateLengthDiagnostics,formatLengthDiagnostics};
