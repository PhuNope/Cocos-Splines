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
