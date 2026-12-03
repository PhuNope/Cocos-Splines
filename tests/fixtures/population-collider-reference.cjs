'use strict';
// Frozen valid-input pre-optimization narrowphase, with original obstacle order.
// Mesh delegates to the unchanged production BVH query. No validation here.
function referenceCollider(candidates,obstacles,clearance,radii,sphereMeshContact){
 const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
 return candidates.filter((c,i)=>!obstacles.some(o=>{
  const p=c.position,r=clearance+(typeof radii==='number'?radii:radii[i]),r2=r*r;
  if(o.kind==='aabb'){
   const b=o.bounds,dx=Math.max(0,Math.abs(p.x-b.center.x)-b.halfExtents.x),dy=Math.max(0,Math.abs(p.y-b.center.y)-b.halfExtents.y),dz=Math.max(0,Math.abs(p.z-b.center.z)-b.halfExtents.z);
   return dx*dx+dy*dy+dz*dz<=r2;
  }
  if(o.kind==='obb'){
   const b=o.box,d={x:p.x-b.center.x,y:p.y-b.center.y,z:p.z-b.center.z};
   const x=Math.max(0,Math.abs(dot(d,b.axes[0]))-b.half.x),y=Math.max(0,Math.abs(dot(d,b.axes[1]))-b.half.y),z=Math.max(0,Math.abs(dot(d,b.axes[2]))-b.half.z);
   return x*x+y*y+z*z<=r2;
  }
  if(o.kind==='mesh')return sphereMeshContact(p,o.mesh,r);
  const s=o.capsule,ax=s.b.x-s.a.x,ay=s.b.y-s.a.y,az=s.b.z-s.a.z,len2=ax*ax+ay*ay+az*az;
  const px=p.x-s.a.x,py=p.y-s.a.y,pz=p.z-s.a.z,t=len2>1e-14?Math.max(0,Math.min(1,(px*ax+py*ay+pz*az)/len2)):0;
  const dx=px-ax*t,dy=py-ay*t,dz=pz-az*t,rr=s.radius+r;
  return dx*dx+dy*dy+dz*dz<=rr*rr;
 }));
}
module.exports={referenceCollider};
