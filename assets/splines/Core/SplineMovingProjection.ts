/** Shared fixed-axis angular projection bounds for moving primitives.
 * Internal to the validated moving-pair solver; not a standalone validator.
 * Ordinary floating-point bounds with caller-provided numerical margin. */
import type {ProximityVec3 as V} from './SplineProximityShapes';
const sub=(a:V,b:V):V=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const dot=(a:V,b:V)=>a.x*b.x+a.y*b.y+a.z*b.z;
const mul=(a:V,k:number):V=>({x:a.x*k,y:a.y*k,z:a.z*k});
const cross=(a:V,b:V):V=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
export interface AngularProjectionTerms {
    readonly k:V;
    readonly cosLoss:number;
    readonly sinMax:number;
}
export function angularProjectionTerms(k:V,h:number):AngularProjectionTerms {
    // Maxima saturate independently; large rotations do not cancel.
    return {k,cosLoss:2*Math.sin(Math.min(h,Math.PI)/2)**2,
        sinMax:Math.sin(Math.min(h,Math.PI/2))};
}
export function projectionChange(v:V,n:V,t:AngularProjectionTerms):number {
    const perpendicular=sub(v,mul(t.k,dot(t.k,v)));
    return Math.abs(dot(n,perpendicular))*t.cosLoss+Math.abs(dot(n,cross(t.k,v)))*t.sinMax;
}

/** Upper support extent along a fixed unit WORLD direction, for a box
 * whose midpoint axes are given. Rotation preserves each axis length. */
export function boxProjectionExtent(n:V,axes:readonly [V,V,V],half:V,t:AngularProjectionTerms):number {
    const bound=(v:V)=>Math.min(Math.hypot(v.x,v.y,v.z),Math.abs(dot(n,v))+projectionChange(v,n,t));
    return half.x*bound(axes[0])+half.y*bound(axes[1])+half.z*bound(axes[2]);
}
/** Project the two endpoints of a spine, bounding all intermediate
 * points by convexity. Radius and relative travel are caller additions. */
export function spineProjectionRange(n:V,points:readonly [V,V],radial:readonly [V,V],
    t:AngularProjectionTerms):{min:number;max:number} {
    const a=dot(points[0],n),b=dot(points[1],n);
    const da=projectionChange(radial[0],n,t),db=projectionChange(radial[1],n,t);
    return {min:Math.min(a-da,b-db),max:Math.max(a+da,b+db)};
}
