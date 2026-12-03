'use strict';
// Frozen pre-optimization grid query (03e24f3), valid inputs only.
// Production validation is tested independently. Do not import in runtime.
function referenceSharedOccupancy(candidates,occupied,clearance){
 if(!occupied.length||!candidates.length)return candidates.slice();
 let maxCandidateRadius=0,maxOccupiedRadius=0;
 for(const c of candidates)maxCandidateRadius=Math.max(maxCandidateRadius,c.radius);
 for(const item of occupied)maxOccupiedRadius=Math.max(maxOccupiedRadius,item.radius);
 const cell=Math.max(.001,maxCandidateRadius+maxOccupiedRadius+clearance);
 const keyFor=(v,dx=0,dy=0,dz=0)=>(Math.floor(v.x/cell)+dx)+','+(Math.floor(v.y/cell)+dy)+','+(Math.floor(v.z/cell)+dz);
 const grid=new Map();
 for(const item of occupied){
  const key=keyFor(item.position),list=grid.get(key);
  if(list)list.push(item);else grid.set(key,[item]);
 }
 return candidates.filter(candidate=>{
  const center=candidate.position;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
   const entries=grid.get(keyFor(center,dx,dy,dz));if(!entries)continue;
   for(const item of entries){
    const x=center.x-item.position.x,y=center.y-item.position.y,z=center.z-item.position.z;
    const radius=clearance+candidate.radius+item.radius;
    if(x*x+y*y+z*z<=radius*radius)return false;
   }
  }
  return true;
 });
}
module.exports={referenceSharedOccupancy};
