/** Q2e: fixed-axis directional exclusion for rotating capsule pairs.
 * The capsule is a segment Minkowski-summed with an invariant sphere.
 * Bound the two segment endpoint projections; every intermediate spine
 * point is covered by convexity. False means not excluded, not contact. */
import type {ProximityCapsule,ProximityVec3 as V} from './SplineProximityShapes';
import {angularProjectionTerms,projectionChange} from './SplineMovingProjection';
const add=(a:V,b:V):V=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const sub=(a:V,b:V):V=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const dot=(a:V,b:V)=>a.x*b.x+a.y*b.y+a.z*b.z;
const mul=(a:V,k:number):V=>({x:a.x*k,y:a.y*k,z:a.z*k});
const cross=(a:V,b:V):V=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=(a:V)=>Math.hypot(a.x,a.y,a.z);
interface AngularCapsule {
    readonly capsule:ProximityCapsule;
    readonly pivot:V;
    readonly axis:V;
    readonly halfAngle:number;
}
function pointSegmentVector(p:V,a:V,b:V):V {
    const d=sub(b,a),q=sub(p,a),n=dot(d,d);
    const t=n>0?Math.max(0,Math.min(1,dot(q,d)/n)):0;
    return sub(q,mul(d,t));
}
/** Inputs already validated by the moving-pair solver. Midpoint orientation,
 * interval-start pivot; relativeDelta is A travel minus B travel.
 * Candidate axes are heuristic: each successful fixed projection is
 * sufficient, but failure never implies contact or complete SAT coverage. */
export function movingCapsuleIntervalSeparated(a:AngularCapsule,b:AngularCapsule,
    relativeDelta:V,gap:number):boolean {
    const A=a.capsule,B=b.capsule,origin=A.a;
    const ar=[sub(A.a,a.pivot),sub(A.b,a.pivot)],
        br=[sub(B.a,b.pivot),sub(B.b,b.pivot)];
    const ap=[sub(A.a,origin),sub(A.b,origin)],
        bp=[sub(B.a,origin),sub(B.b,origin)];
    const at=angularProjectionTerms(a.axis,a.halfAngle),bt=angularProjectionTerms(b.axis,b.halfAngle);
    const padding=1e-7*(1+norm(relativeDelta)+gap+A.radius+B.radius+
        [...ar,...br,...ap,...bp].reduce((s,v)=>s+norm(v),0));
    const separates=(raw:V):boolean=>{
        const length=norm(raw);
        if(length<=1e-8)return false;
        const n=mul(raw,1/length),d=dot(relativeDelta,n);
        let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
        for(let i=0;i<2;i++){
            const av=dot(ap[i],n),ae=projectionChange(ar[i],n,at);
            const bv=dot(bp[i],n),be=projectionChange(br[i],n,bt);
            amin=Math.min(amin,av-ae);amax=Math.max(amax,av+ae);
            bmin=Math.min(bmin,bv-be);bmax=Math.max(bmax,bv+be);
        }
        amin+=Math.min(0,d);amax+=Math.max(0,d);
        const r=A.radius+B.radius+gap+padding;
        return amin>bmax+r||bmin>amax+r;
    };
    const midA=mul(add(ap[0],ap[1]),.5),midB=mul(add(bp[0],bp[1]),.5);
    const u=sub(ap[1],ap[0]),v=sub(bp[1],bp[0]);
    // Spine directions help axial end separation; cross product helps skew
    // lines. Endpoint-to-spine closest vectors cover parallel/point cases.
    const candidates=[u,v,cross(u,v),sub(midA,midB),a.axis,b.axis,
        pointSegmentVector(ap[0],bp[0],bp[1]),pointSegmentVector(ap[1],bp[0],bp[1]),
        pointSegmentVector(bp[0],ap[0],ap[1]),pointSegmentVector(bp[1],ap[0],ap[1]),
        sub(add(midA,mul(relativeDelta,.5)),midB)];
    return candidates.some(separates);
}
