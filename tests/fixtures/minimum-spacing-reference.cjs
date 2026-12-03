'use strict';
// Frozen pre-optimization minimum spacing grid, valid candidates only.
// Density/exclusions and validation are outside this test-only helper.
function referenceMinimumSpacing(candidates,spacing,onReject){
 const kept=[],grid=new Map(),spacing2=spacing*spacing;
 const key=(x,y,z)=>x+','+y+','+z;
 for(const candidate of candidates){
  const p=candidate.position;
  if(spacing>0){
   const x=Math.floor(p.x/spacing),y=Math.floor(p.y/spacing),z=Math.floor(p.z/spacing);
   let blocked=false;
   for(let dx=-1;dx<=1&&!blocked;dx++)
    for(let dy=-1;dy<=1&&!blocked;dy++)
     for(let dz=-1;dz<=1&&!blocked;dz++){
      const neighbors=grid.get(key(x+dx,y+dy,z+dz));
      if(!neighbors)continue;
      for(const q of neighbors){
       const a=p.x-q.x,b=p.y-q.y,c=p.z-q.z;
       if(a*a+b*b+c*c<spacing2){blocked=true;break;}
      }
     }
   if(blocked){onReject?.(candidate.index,'spacing');continue;}
   const cell=key(x,y,z);
   if(!grid.has(cell))grid.set(cell,[]);
   grid.get(cell).push(p);
  }
  kept.push(candidate.index);
 }
 return kept;
}
module.exports={referenceMinimumSpacing};
