/** Q2f: directional interval exclusion for a moving OBB and capsule.
 * Validated fixed-axis inputs, midpoint orientation at interval-start
 * pivot. Relative delta always means box travel minus capsule travel.
 * A successful fixed projection excludes the interval, false is unknown. */
import type {ProximityObb,ProximityCapsule,ProximityVec3 as V} from './SplineProximityShapes';
import {angularProjectionTerms,projectionChange,boxProjectionExtent,spineProjectionRange} from './SplineMovingProjection';
const add=(a:V,b:V):V=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const sub=(a:V,b:V):V=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const dot=(a:V,b:V)=>a.x*b.x+a.y*b.y+a.z*b.z;
const mul=(a:V,k:number):V=>({x:a.x*k,y:a.y*k,z:a.z*k});
const cross=(a:V,b:V):V=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const norm=(a:V)=>Math.hypot(a.x,a.y,a.z);
interface AngularPose {
    readonly pivot:V;
    readonly axis:V;
    readonly halfAngle:number;
}
interface AngularBox extends AngularPose {readonly box:ProximityObb}
interface AngularCapsule extends AngularPose {readonly capsule:ProximityCapsule}
export function movingBoxCapsuleIntervalSeparated(a:AngularBox,b:AngularCapsule,
    relativeDelta:V,gap:number):boolean {
    const A=a.box,B=b.capsule;
    const center=sub(A.center,a.pivot);
    // Origin at the frozen box center; avoid subtracting large absolute
    // projected coordinates. Relative capsule points are held stationary.
    const points=[sub(B.a,A.center),sub(B.b,A.center)] as const;
    const radial=[sub(B.a,b.pivot),sub(B.b,b.pivot)] as const;
    const at=angularProjectionTerms(a.axis,a.halfAngle),bt=angularProjectionTerms(b.axis,b.halfAngle);
    const padding=1e-7*(1+norm(center)+norm(A.half)+norm(relativeDelta)+gap+B.radius+
        [...points,...radial].reduce((s,v)=>s+norm(v),0));
    const separates=(raw:V):boolean=>{
        const length=norm(raw);
        if(length<=1e-8)return false;
        const n=mul(raw,1/length),travel=dot(relativeDelta,n);
        const extent=boxProjectionExtent(n,A.axes,A.half,at)+projectionChange(center,n,at);
        const min=-extent+Math.min(0,travel),max=extent+Math.max(0,travel);
        const spine=spineProjectionRange(n,points,radial,bt),r=B.radius+gap+padding;
        return min>spine.max+r||spine.min>max+r;
    };
    // Face normals and segment-edge cross products are cheap candidates.
    // Endpoint-to-box and corner-to-spine directions help rounded corners,
    // including a zero-length capsule spine. All directions are fixed.
    const spine=sub(points[1],points[0]),mid=mul(add(points[0],points[1]),.5);
    const candidates:V[]=[...A.axes,...A.axes.map(v=>cross(v,spine)),spine,a.axis,b.axis,mid,
        sub(mid,mul(relativeDelta,.5))];
    for(const p of points){
        let closest:V={x:0,y:0,z:0};
        const h=[A.half.x,A.half.y,A.half.z];
        for(let i=0;i<3;i++)closest=add(closest,mul(A.axes[i],Math.max(-h[i],Math.min(h[i],dot(p,A.axes[i])))));
        candidates.push(sub(p,closest));
    }
    const n=dot(spine,spine);
    for(const x of [-A.half.x,A.half.x])for(const y of [-A.half.y,A.half.y])for(const z of [-A.half.z,A.half.z]){
        const corner=add(add(mul(A.axes[0],x),mul(A.axes[1],y)),mul(A.axes[2],z));
        const d=sub(corner,points[0]),t=n>0?Math.max(0,Math.min(1,dot(d,spine)/n)):0;
        candidates.push(sub(d,mul(spine,t)));
    }
    return candidates.some(separates);
}
