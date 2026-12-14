'use strict';
// Only scalar authoring data crosses IPC. Do not expose native refs or imply live clearance.
function validateJunctionLaneDiagnostics(value){
 const fail=()=>{throw Error('Invalid Junction lane diagnostics.');};
 const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const idx=v=>Number.isInteger(v)&&v>=0&&v<32;
 if(!obj(value)||!['disabled','invalid','valid'].includes(value.status))fail();
 if(value.status==='disabled')return {status:'disabled'};
 if(value.status==='invalid'){
  if(typeof value.error!=='string'||!value.error.trim())fail();
  return {status:'invalid',error:value.error.slice(0,512)};
 }
 if(!Array.isArray(value.rows)||value.rows.length>1024||!Array.isArray(value.uncovered)||value.uncovered.length>1024)fail();
 const seen=new Set(),outgoing=new Set(),mergeCounts=new Map();
 const layout=l=>{
  if(!obj(l)||!Number.isInteger(l.laneCount)||l.laneCount<1||l.laneCount>32||
    !Number.isFinite(l.laneWidth)||l.laneWidth<=0||l.laneWidth>100)fail();
  return {laneCount:l.laneCount,laneWidth:l.laneWidth};
 };
 const layouts=new Map();
 const setLayout=(i,l)=>{
  const prior=layouts.get(i);
  if(prior&&(prior.laneCount!==l.laneCount||prior.laneWidth!==l.laneWidth))fail();
  layouts.set(i,l);
 };
 const key=r=>r.entryIndex+':'+r.exitIndex+':'+r.toLane;
 const rows=Array.from(value.rows,r=>{
  if(!obj(r)||![r.entryIndex,r.exitIndex,r.fromLane,r.toLane].every(idx)||
     r.entryIndex===r.exitIndex||typeof r.merge!=='boolean')fail();
  const sourceLayout=layout(r.sourceLayout),destinationLayout=layout(r.destinationLayout);
  if(r.fromLane>=sourceLayout.laneCount||r.toLane>=destinationLayout.laneCount||
     !Number.isFinite(r.fromOffset)||!Number.isFinite(r.toOffset)||
     r.fromOffset!==(r.fromLane-(sourceLayout.laneCount-1)/2)*sourceLayout.laneWidth||
     r.toOffset!==(r.toLane-(destinationLayout.laneCount-1)/2)*destinationLayout.laneWidth)fail();
  setLayout(r.entryIndex,sourceLayout);setLayout(r.exitIndex,destinationLayout);
  const id=r.entryIndex+':'+r.exitIndex+':'+r.fromLane;
  if(seen.has(id))fail();seen.add(id);
  outgoing.add(r.entryIndex+':'+r.fromLane);mergeCounts.set(key(r),(mergeCounts.get(key(r))??0)+1);
  return {entryIndex:r.entryIndex,exitIndex:r.exitIndex,fromLane:r.fromLane,toLane:r.toLane,
    sourceLayout,destinationLayout,fromOffset:r.fromOffset,toOffset:r.toOffset,merge:r.merge};
 });
 if(rows.some(r=>r.merge!==(mergeCounts.get(key(r))>1)))fail();
 const uncovered=Array.from(value.uncovered,r=>{
  if(!obj(r)||!idx(r.entryIndex)||!idx(r.fromLane)||!Number.isFinite(r.offset)||Math.abs(r.offset)>1550)fail();
  const id=r.entryIndex+':'+r.fromLane,l=layouts.get(r.entryIndex);
  if(outgoing.has(id)||l&&(r.fromLane>=l.laneCount||r.offset!==(r.fromLane-(l.laneCount-1)/2)*l.laneWidth))fail();
  outgoing.add(id);
  return {entryIndex:r.entryIndex,fromLane:r.fromLane,offset:r.offset};
 });
 return {status:'valid',rows,uncovered};
}
function formatJunctionLaneDiagnostics(value){
 const d=validateJunctionLaneDiagnostics(value);
 if(d.status==='disabled')return 'Lane Mapping disabled. Draft mappings are not evaluated.';
 if(d.status==='invalid')return 'Invalid Lane Mapping: '+d.error;
 const merges=d.rows.filter(r=>r.merge).length;
 const lines=['Valid · '+d.rows.length+' mappings · '+merges+' merge rows · '+d.uncovered.length+' uncovered lanes'];
 for(const r of d.rows.slice(0,24))lines.push('Connection '+r.entryIndex+' / Lane '+r.fromLane+' → '+r.exitIndex+' / Lane '+r.toLane+(r.merge?' · Merge':''));
 if(d.rows.length>24)lines.push('… '+(d.rows.length-24)+' more mapping rows');
 for(const r of d.uncovered.slice(0,24))lines.push('Uncovered: Connection '+r.entryIndex+' / Lane '+r.fromLane);
 if(d.uncovered.length>24)lines.push('… '+(d.uncovered.length-24)+' more uncovered lanes');
 lines.push('Uncovered = no outgoing mapping. Sparse tables are allowed. Authoring snapshot only; not traffic clearance.');
 return lines.join('\n');
}
module.exports={validateJunctionLaneDiagnostics,formatJunctionLaneDiagnostics};
