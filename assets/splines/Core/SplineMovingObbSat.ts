/** Q2d: directional interval exclusion for two moving OBBs.
 * Internal helper for validated, fixed-axis motion. Boxes are frozen at the
 * interval midpoint orientation but placed at the interval start pivot.
 * All axes tested are fixed WORLD axes over this interval.
 * Returning false means not excluded, NOT overlap. */
import type {ProximityObb,ProximityVec3 as V} from './SplineProximityShapes';
const sub=(a:V,b:V):V=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const dot=(a:V,b:V)=>a.x*b.x+a.y*b.y+a.z*b.z;
const mul=(a:V,k:number):V=>({x:a.x*k,y:a.y*k,z:a.z*k});
const cross=(a:V,b:V):V=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=(a:V)=>Math.hypot(a.x,a.y,a.z);
interface AngularBox {
    readonly box:ProximityObb;
    readonly pivot:V;
    readonly axis:V; // validated unit axis
    readonly halfAngle:number; // nonnegative maximum angle from midpoint
}
interface ProjectionTerms {
    readonly center:V;
    readonly axes:readonly [V,V,V];
    readonly half:V;
    readonly k:V;
    readonly cosLoss:number;
    readonly sinMax:number;
}
function terms(b:AngularBox):ProjectionTerms {
    const h=b.halfAngle;
    // For |theta| <= h, extrema of cos and sin saturate independently.
    // Do not use endpoint trigonometric values after pi or pi/2.
    return {center:sub(b.box.center,b.pivot),axes:b.box.axes,half:b.box.half,k:b.axis,
        cosLoss:2*Math.sin(Math.min(h,Math.PI)/2)**2,
        sinMax:Math.sin(Math.min(h,Math.PI/2))};
}
function projectionChange(v:V,n:V,t:ProjectionTerms):number {
    // Rodrigues: R(theta)v-v = (cos(theta)-1)*v_perp + sin(theta)*(k x v).
    // The component parallel to k is invariant.
    const perpendicular=sub(v,mul(t.k,dot(t.k,v)));
    return Math.abs(dot(n,perpendicular))*t.cosLoss+Math.abs(dot(n,cross(t.k,v)))*t.sinMax;
}
function extent(n:V,t:ProjectionTerms):number {
    const bound=(v:V)=>Math.min(norm(v),Math.abs(dot(n,v))+projectionChange(v,n,t));
    return t.half.x*bound(t.axes[0])+t.half.y*bound(t.axes[1])+t.half.z*bound(t.axes[2]);
}
/** A positive result proves one fixed separating projection throughout the
 * modeled interval (within ordinary bounded floating-point tolerance).
 * The axis set is the 15 midpoint SAT candidates; no assertion that it
 * is complete for rotating shapes. Degenerate cross axes are skipped.
 * The translation term is the exact range of linear relative displacement;
 * the independent rotation ranges may overestimate actual support.
 */
export function movingObbIntervalSeparated(a:AngularBox,b:AngularBox,relativeDelta:V,gap:number):boolean {
    const A=terms(a),B=terms(b),difference=sub(a.box.center,b.box.center);
    const scale=1+norm(difference)+norm(relativeDelta)+norm(A.center)+norm(B.center)+
        norm(A.half)+norm(B.half)+gap;
    // Retain margin for nearly orthonormal input bases, normalized axes,
    // cancellation and ordinary trigonometric rounding. Not directed rounding.
    const padding=1e-7*scale;
    const separates=(raw:V):boolean=>{
        const length=norm(raw);
        if(length<=1e-8)return false;
        const n=mul(raw,1/length),travel=dot(relativeDelta,n);
        const midpoint=dot(difference,n)+travel/2;
        const uncertainty=Math.abs(travel)/2+projectionChange(A.center,n,A)+projectionChange(B.center,n,B);
        return Math.abs(midpoint)>extent(n,A)+extent(n,B)+uncertainty+gap+padding;
    };
    for(const n of A.axes)if(separates(n))return true;
    for(const n of B.axes)if(separates(n))return true;
    for(const u of A.axes)for(const v of B.axes)if(separates(cross(u,v)))return true;
    return false;
}
