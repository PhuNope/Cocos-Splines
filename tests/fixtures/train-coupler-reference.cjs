'use strict';
// Frozen 5.1c9a valid-input local coupler solver; keep probe order intact.
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
module.exports=function reference(rear,forward,nominalGap,available,target,sample){
 const minimum=nominalGap*.5,maximum=Math.min(nominalGap*2,available);
 if(maximum<minimum)return null;
 const tolerance=Math.max(1e-5,target*1e-5);
 const evaluate=gap=>{
  const s=sample(gap),d={x:rear.x-s.front.x,y:rear.y-s.front.y,z:rear.z-s.front.z};
  const measured=Math.hypot(d.x,d.y,d.z),a=dot(d,forward),b=dot(d,s.forward);
  if(![measured,a,b].every(Number.isFinite))throw Error('Invalid train coupler sample.');
  const valid=a>0&&b>0&&dot(forward,s.forward)>0;
  return {result:{gap,measured,sample:s},valid,error:valid?measured-target:-measured-target};
 };
 const accepted=v=>v.valid&&Math.abs(v.result.measured-target)<=tolerance;
 if(nominalGap<=maximum){const v=evaluate(nominalGap);if(accepted(v))return v.result;}
 let lo=minimum,prior=evaluate(lo);
 if(accepted(prior))return prior.result;
 for(let step=1;step<=16;step++){
  let hi=minimum+(maximum-minimum)*step/16;
  const next=evaluate(hi);
  if(accepted(next))return next.result;
  if(prior.error<0&&next.error>0){
   for(let i=0;i<32;i++){
    const mid=lo+(hi-lo)*.5,v=evaluate(mid);
    if(accepted(v))return v.result;
    if(v.error<0)lo=mid;else hi=mid;
   }
   return null;
  }
  lo=hi;prior=next;
 }
 return null;
};
