'use strict';
// Frozen Phase 5.1c7 valid-input reference. Do not optimize.
module.exports=function reference(route,center,target,sample){
 const maximum=Math.min(target*4,route.loop?route.length*.5:route.length);
 const tolerance=Math.max(1e-6,target*1e-6);
 const evaluate=span=>{
  const rearDistance=route.loop?center-span*.5:Math.max(0,Math.min(route.length-span,center-span*.5));
  const frontDistance=rearDistance+span;
  const a=sample(rearDistance),ax=a.x,ay=a.y,az=a.z,b=sample(frontDistance);
  const measured=Math.hypot(b.x-ax,b.y-ay,b.z-az);
  if(!Number.isFinite(measured))throw Error('Invalid train wheelbase sample.');
  return {rearDistance,frontDistance,measured};
 };
 let lo=0;
 for(let step=1;step<=32;step++){
  let hi=maximum*step/32;
  const candidate=evaluate(hi);
  if(Math.abs(candidate.measured-target)<=tolerance)return candidate;
  if(candidate.measured>target){
   for(let i=0;i<32;i++){
    const mid=lo+(hi-lo)*.5,result=evaluate(mid);
    if(Math.abs(result.measured-target)<=tolerance)return result;
    if(result.measured<target)lo=mid;else hi=mid;
   }
   return null;
  }
  lo=hi;
 }
 return null;
};
