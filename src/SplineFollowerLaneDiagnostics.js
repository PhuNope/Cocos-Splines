'use strict';
// Snapshot only; no geometry sampling, admission, queue mutation or native references.
const reasons=Object.freeze(['unsupported-settings','invalid-destination','invalid-mapping','missing-mapping',
 'layout-mismatch','primary-headway','secondary-headway','invalid-active-pair','missing-secondary-mapping',
 'invalid-geometry','blend-required','proximity','invalid-traffic-settings','signal','capacity','queue','stale-wait','route-unavailable']);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const laneId=v=>integer(v,0,31);
const unit=v=>Number.isFinite(v)&&v>=0&&v<=1;
const validLayout=(count,width,id)=>integer(count,1,32)&&Number.isFinite(width)&&width>0&&width<=100&&integer(id,0,count-1);
const uuid=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f\u007f]/.test(v);
function validateFollowerLaneDiagnostics(value){
 const fail=()=>{throw Error('Invalid follower lane diagnostics.');};
 if(!object(value))fail();
 const {layoutStatus,playing,waiting,queuePosition,blocked}=value;
 if(!['disabled','invalid','valid'].includes(layoutStatus)||![playing,waiting,blocked].every(v=>typeof v==='boolean')||
    !integer(queuePosition,0,Number.MAX_SAFE_INTEGER)||(!waiting&&queuePosition!==0))fail();
 let lane=null,transition=null,reservation=null,wait=null;
 if(layoutStatus==='valid'){
  const l=value.lane;
  if(!object(l)||!validLayout(l.laneCount,l.laneWidth,l.laneId)||!Number.isFinite(l.offset)||Math.abs(l.offset)>1550)fail();
  lane={laneCount:l.laneCount,laneWidth:l.laneWidth,laneId:l.laneId,offset:l.offset};
  if(value.transition!==null){
   const t=value.transition;
   if(!object(t)||!integer(t.secondaryLaneId,0,l.laneCount-1)||Math.abs(t.secondaryLaneId-l.laneId)!==1||
      typeof t.returning!=='boolean'||!unit(t.progress)||t.targetLaneId!==(t.returning?l.laneId:t.secondaryLaneId))fail();
   transition={secondaryLaneId:t.secondaryLaneId,targetLaneId:t.targetLaneId,returning:t.returning,progress:t.progress};
  }
 }else if(value.lane!==null||value.transition!==null)fail();
 if(value.reservation!==null){
  const r=value.reservation;
  if(!object(r)||!uuid(r.junctionUuid)||!integer(r.exitIndex,0,Number.MAX_SAFE_INTEGER))fail();
  reservation={junctionUuid:r.junctionUuid,exitIndex:r.exitIndex};
 }
 if(value.wait!==null){
  const w=value.wait;
  if(!waiting||!object(w)||!reasons.includes(w.reason)||!laneId(w.entryIndex)||!laneId(w.exitIndex)||
     w.entryIndex===w.exitIndex||!unit(w.progress)||w.queuePosition!==queuePosition||
     !integer(w.primaryLane,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)||
     (w.secondaryLane!==null&&!laneId(w.secondaryLane)))fail();
  if(lane&&(w.primaryLane!==lane.laneId||w.secondaryLane!==(transition?.secondaryLaneId??null)))fail();
  wait={reason:w.reason,entryIndex:w.entryIndex,exitIndex:w.exitIndex,progress:w.progress,
   primaryLane:w.primaryLane,secondaryLane:w.secondaryLane,queuePosition:w.queuePosition};
 }
 return {layoutStatus,lane,transition,playing,blocked,waiting,queuePosition,reservation,wait};
}
function captureFollowerLaneDiagnostics(f){
 const count=f.currentLaneCount,width=f.currentLaneWidth,id=f.currentLaneId;
 let layoutStatus=f.enableLanePlacement?'invalid':'disabled',lane=null,transition=null;
 if(f.enableLanePlacement&&validLayout(count,width,id)){
  // This getter evaluates only the scalar lateral easing; no pose sampling.
  let offset;
  try{offset=f.currentLateralOffset;}catch{}
  if(Number.isFinite(offset)&&Math.abs(offset)<=1550){
   layoutStatus='valid';lane={laneCount:count,laneWidth:width,laneId:id,offset};
   if(f.isChangingLane)transition={secondaryLaneId:f.reservedSecondaryLaneId,
    targetLaneId:f.targetLaneId,returning:f.isReturningLane,progress:f.laneChangeProgress};
  }
 }
 const slot=f.trafficReservation;
 return validateFollowerLaneDiagnostics({layoutStatus,lane,transition,
  playing:f.isPlaying,blocked:f.isLaneChangeBlocked,waiting:f.isWaitingForTraffic,
  queuePosition:f.trafficQueuePosition,reservation:slot?{junctionUuid:slot.junction?.node?.uuid,exitIndex:slot.exitIndex}:null,
  wait:f.mappedJunctionWaitDiagnostic});
}
function formatFollowerLaneDiagnostics(value){
 const d=validateFollowerLaneDiagnostics(value),lines=['Recorded runtime snapshot · '+(d.playing?'Playing':'Paused')];
 if(d.lane){
  const l=d.lane;lines.push('Lane '+l.laneId+' / '+(l.laneCount-1)+' · Width '+l.laneWidth+' · Offset '+l.offset.toFixed(3));
  if(d.transition){const t=d.transition;lines.push((t.returning?'Returning':'Changing')+' · Target '+t.targetLaneId+
   ' · Reserved secondary '+t.secondaryLaneId+' · '+(t.progress*100).toFixed(1)+'%');}
  else lines.push('No active lane change');
 }else lines.push('Physical lane placement: '+d.layoutStatus);
 lines.push('Lane held: '+(d.blocked?'Yes':'No')+' · Traffic wait: '+(d.waiting?'Yes':'No')+' · Queue: '+(d.queuePosition||'—'));
 lines.push(d.reservation?'Held slot: '+d.reservation.junctionUuid+' / Exit '+d.reservation.exitIndex:'Held slot: None');
 if(d.wait){const w=d.wait;lines.push('Last mapped rejection: '+w.reason,'Entry '+w.entryIndex+' → Exit '+w.exitIndex+
  ' · Progress '+w.progress.toFixed(4)+' · Source lanes '+w.primaryLane+(w.secondaryLane===null?'':' / '+w.secondaryLane));}
 else lines.push('No recorded mapped rejection');
 lines.push('Snapshot only; not live clearance. Refresh to read again.');
 return lines.join('\n');
}
module.exports={captureFollowerLaneDiagnostics,validateFollowerLaneDiagnostics,formatFollowerLaneDiagnostics};
