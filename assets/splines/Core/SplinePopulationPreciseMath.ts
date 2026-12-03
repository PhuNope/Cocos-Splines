/**
 * Opt-in shape-aware population placement: sphere(center, footprint+clearance)
 * against stationary BoxCollider OBB / CapsuleCollider capsule with AABB fallback.
 * Pure world-space geometry; never touches Physics or scene Nodes.
 */
import type {PopulationCandidate,PopulationVector} from './SplinePopulationMath';
import type {PopulationWorldAabb} from './SplinePopulationPlacementMath';
import {validProximityObb,validProximityCapsule,
    type ProximityObb,type ProximityCapsule} from './SplineProximityShapes';
import {sphereMeshContact,type ProximityTriangleMesh} from './SplineProximityMesh';

export type PopulationObstacleShape =
    {kind:'aabb';bounds:PopulationWorldAabb} |
    {kind:'obb';box:ProximityObb} |
    {kind:'capsule';capsule:ProximityCapsule} |
    {kind:'mesh';mesh:ProximityTriangleMesh};

const finite=(n:number):boolean=>typeof n==='number'&&Number.isFinite(n);
const point=(p:PopulationVector):boolean=>!!p&&
    finite(p.x)&&finite(p.y)&&finite(p.z)&&
    [p.x,p.y,p.z].every(n=>Math.abs(n)<=1e7);
// Nonnegative partial sums can reject a separated axis without changing
// the final squared-distance predicate or its floating-point evaluation order.
function touchesAabb(p:PopulationVector,b:PopulationWorldAabb,r2:number):boolean{
    const dx=Math.max(0,Math.abs(p.x-b.center.x)-b.halfExtents.x);
    const x2=dx*dx;
    if(x2>r2)return false;
    const dy=Math.max(0,Math.abs(p.y-b.center.y)-b.halfExtents.y);
    const xy2=x2+dy*dy;
    if(xy2>r2)return false;
    const dz=Math.max(0,Math.abs(p.z-b.center.z)-b.halfExtents.z);
    return xy2+dz*dz<=r2;
}
function touchesObb(p:PopulationVector,b:ProximityObb,r2:number):boolean{
    const dx=p.x-b.center.x,dy=p.y-b.center.y,dz=p.z-b.center.z;
    const a=b.axes[0],x=Math.max(0,Math.abs(dx*a.x+dy*a.y+dz*a.z)-b.half.x);
    const x2=x*x;
    if(x2>r2)return false;
    const d=b.axes[1],y=Math.max(0,Math.abs(dx*d.x+dy*d.y+dz*d.z)-b.half.y);
    const xy2=x2+y*y;
    if(xy2>r2)return false;
    const e=b.axes[2],z=Math.max(0,Math.abs(dx*e.x+dy*e.y+dz*e.z)-b.half.z);
    return xy2+z*z<=r2;
}
function squaredToCapsule(p:PopulationVector,c:ProximityCapsule):number{
    const ax=c.b.x-c.a.x,ay=c.b.y-c.a.y,az=c.b.z-c.a.z;
    const len2=ax*ax+ay*ay+az*az;
    const px=p.x-c.a.x,py=p.y-c.a.y,pz=p.z-c.a.z;
    const t=len2>1e-14?Math.max(0,Math.min(1,(px*ax+py*ay+pz*az)/len2)):0;
    const dx=px-ax*t,dy=py-ay*t,dz=pz-az*t;
    return dx*dx+dy*dy+dz*dz;
}
function validateObstacle(shape:PopulationObstacleShape):void{
    if(!shape)throw Error('Population obstacle shape is missing.');
    if(shape.kind==='aabb'){
        const b=shape.bounds;
        if(!b||!point(b.center)||!point(b.halfExtents)||
           b.halfExtents.x<0||b.halfExtents.y<0||b.halfExtents.z<0)
            throw Error('Population AABB has invalid World bounds.');
    }else if(shape.kind==='obb'){
        if(!validProximityObb(shape.box)||!point(shape.box.center)||
           !point(shape.box.half))
            throw Error('Population OBB must have a valid finite orthonormal basis.');
    }else if(shape.kind==='capsule'){
        if(!validProximityCapsule(shape.capsule)||!point(shape.capsule.a)||
           !point(shape.capsule.b))
            throw Error('Population Capsule has invalid World geometry.');
    }else if(shape.kind==='mesh'){
        if(!shape.mesh?.root||!Number.isInteger(shape.mesh.triangleCount)||
           shape.mesh.triangleCount<1||shape.mesh.triangleCount>16384)
            throw Error('Population Mesh BVH has invalid geometry.');
    }else throw Error('Unsupported population obstacle shape.');
}
/** Clearance is additional space around a candidate footprint sphere.
 * At radius 0, a center inside/touching an obstacle still gets rejected.
 * Reject input entirely before returning any filtered result.
 */
export function filterPopulationShapeCandidates(
    candidates:ReadonlyArray<PopulationCandidate>,
    obstacles:ReadonlyArray<PopulationObstacleShape>,
    clearance:number,footprintRadius:number,
):PopulationCandidate[]{
    if(!Array.isArray(candidates)||candidates.length>2048||
       !Array.isArray(obstacles)||obstacles.length>64||
       !finite(clearance)||clearance<0||clearance>10000||
       !finite(footprintRadius)||footprintRadius<0||footprintRadius>100)
        throw Error('Population precise obstacle/footprint limits exceeded.');
    for(const obstacle of obstacles)validateObstacle(obstacle);
    let previous=-1;
    for(const c of candidates){
        if(!c||!Number.isSafeInteger(c.index)||c.index<=previous||c.index>2047||
           !finite(c.progress)||c.progress<0||c.progress>1||!point(c.position))
            throw Error('Population precise candidates must have finite ordered positions.');
        previous=c.index;
    }
    return filterValidated(candidates,obstacles,clearance,footprintRadius);
}
/** Per-candidate prefab sphere radii, aligned to the candidate array.
 * Validate all positions/radii BEFORE producing the first accepted candidate.
 */
export function filterPopulationShapeCandidatesForRadii(
    candidates:ReadonlyArray<PopulationCandidate>,
    obstacles:ReadonlyArray<PopulationObstacleShape>,
    clearance:number,radii:ReadonlyArray<number>,
):PopulationCandidate[]{
    if(!Array.isArray(candidates)||!Array.isArray(radii)||radii.length!==candidates.length||
       !Array.isArray(obstacles)||obstacles.length>64||candidates.length>2048||
       !finite(clearance)||clearance<0||clearance>10000||
       !radii.every(n=>finite(n)&&n>=0&&n<=100))
        throw Error('Invalid per-candidate prefab radii or collision clearance.');
    for(const obstacle of obstacles)validateObstacle(obstacle);
    let previous=-1;
    for(const candidate of candidates){
        if(!candidate||!Number.isSafeInteger(candidate.index)||candidate.index<=previous||
           candidate.index>2047||!finite(candidate.progress)||
           candidate.progress<0||candidate.progress>1||!point(candidate.position))
            throw Error('Invalid per-candidate population position or candidate index.');
        previous=candidate.index;
    }
    return filterValidated(candidates,obstacles,clearance,radii);
}
/** Both public entry points validate before filtering. Fixed radius needs no
 * temporary radius array or second validation pass. Preserve obstacle order,
 * capsule predicate and mesh query (including its validation/tolerance). */
function filterValidated(
    candidates:ReadonlyArray<PopulationCandidate>,
    obstacles:ReadonlyArray<PopulationObstacleShape>,
    clearance:number,radii:number|ReadonlyArray<number>,
):PopulationCandidate[]{
    if(!obstacles.length)return candidates.slice();
    const kept:PopulationCandidate[]=[];
    candidateLoop:for(let i=0;i<candidates.length;i++){
        const c=candidates[i],r=clearance+(typeof radii==='number'?radii:radii[i]),r2=r*r;
        for(const obstacle of obstacles){
            if(obstacle.kind==='aabb'){
                if(touchesAabb(c.position,obstacle.bounds,r2))continue candidateLoop;
            }else if(obstacle.kind==='obb'){
                if(touchesObb(c.position,obstacle.box,r2))continue candidateLoop;
            }else if(obstacle.kind==='mesh'){
                if(sphereMeshContact(c.position,obstacle.mesh,r))continue candidateLoop;
            }else{
                const capsule=obstacle.capsule,radius=capsule.radius+r;
                if(squaredToCapsule(c.position,capsule)<=radius*radius)continue candidateLoop;
            }
        }
        kept.push(c);
    }
    return kept;
}
