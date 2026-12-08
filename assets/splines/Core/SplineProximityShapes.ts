/** Pure swept sphere vs world-axis-aligned Collider AABB narrowphase.
 * Conservative against actual rotated collider/mesh shapes: the engine AABB
 * encloses them. Computes exact first sphere-AABB contact along LINE SEGMENT,
 * including rounded corners, rather than sweeping an expanded sharp-corner box.
 */
export interface ProximityVec3 {x:number;y:number;z:number}
export interface ProximityAabb {min:ProximityVec3;max:ProximityVec3}
const finite=(n:number)=>Number.isFinite(n);
export function validProximityAabb(b:ProximityAabb|null|undefined):b is ProximityAabb {
    if(!b?.min||!b?.max)return false;
    for(const axis of ['x','y','z'] as const)
        if(!finite(b.min[axis])||!finite(b.max[axis])||
           b.min[axis]>b.max[axis])return false;
    return true;
}
export function aabbFromCenterHalfExtents(
    center:ProximityVec3,half:ProximityVec3,
):ProximityAabb|null {
    if(!center||!half||!['x','y','z'].every(k=>{
        const key=k as keyof ProximityVec3;
        return finite(center[key])&&finite(half[key])&&half[key]>=0;
    }))return null;
    const min={x:center.x-half.x,y:center.y-half.y,z:center.z-half.z};
    const max={x:center.x+half.x,y:center.y+half.y,z:center.z+half.z};
    const bounds={min,max};
    return validProximityAabb(bounds)?bounds:null;
}
function distanceSquared(p:ProximityVec3,b:ProximityAabb):number{
    let result=0;
    for(const axis of ['x','y','z'] as const){
        const delta=p[axis]<b.min[axis]?p[axis]-b.min[axis]:
            p[axis]>b.max[axis]?p[axis]-b.max[axis]:0;
        result+=delta*delta;
    }
    return result;
}
/** First contact t in [0,1], or null. Piecewise quadratic distance to AABB:
 * split the interval at every crossing of a slab plane, then minimize the
 * quadratic on each interval and bisect its FIRST crossing. 8 breakpoints max.
 */
export function sweptSphereAabbEntry(
    start:ProximityVec3,end:ProximityVec3,b:ProximityAabb,radius:number,
):number|null {
    if(!start||!end||!['x','y','z'].every(k=>{
        const a=k as keyof ProximityVec3;
        return finite(start[a])&&finite(end[a]);
    })||!validProximityAabb(b)||!finite(radius)||radius<=0||radius>200)
        throw Error('Invalid swept sphere/AABB query.');
    const delta={x:end.x-start.x,y:end.y-start.y,z:end.z-start.z};
    const r2=radius*radius,at=(t:number):ProximityVec3=>({
        x:start.x+delta.x*t,y:start.y+delta.y*t,z:start.z+delta.z*t,
    });
    const f=(t:number)=>distanceSquared(at(t),b)-r2;
    if(f(0)<=1e-12)return 0;
    const cuts=[0,1];
    for(const axis of ['x','y','z'] as const){
        const d=delta[axis];
        if(Math.abs(d)<=1e-14)continue;
        for(const plane of [b.min[axis],b.max[axis]]){
            const t=(plane-start[axis])/d;
            if(t>0&&t<1)cuts.push(t);
        }
    }
    cuts.sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++){
        const lo=cuts[i-1],hi=cuts[i];
        if(hi-lo<1e-14)continue;
        if(f(lo)<=1e-12)return lo;
        const middle=(lo+hi)/2;
        let quadratic=0,linear=0;
        for(const axis of ['x','y','z'] as const){
            const test=start[axis]+delta[axis]*middle;
            const wall=test<b.min[axis]?b.min[axis]:
                test>b.max[axis]?b.max[axis]:null;
            if(wall===null)continue;
            const diff=start[axis]-wall;
            quadratic+=delta[axis]*delta[axis];
            linear+=2*diff*delta[axis];
        }
        const min=quadratic>1e-18?
            Math.max(lo,Math.min(hi,-linear/(2*quadratic))):lo;
        if(f(min)>1e-12)continue;
        let left=lo,right=min;
        for(let pass=0;pass<48;pass++){
            const mid=(left+right)/2;
            if(f(mid)<=0)right=mid;else left=mid;
        }
        return right;
    }
    return null;
}

/** Explicit WORLD OBB. Axes must form an orthonormal basis; no shear or scale.
 * Half extents are world distances along those axes. */
export interface ProximityObb {
    center:ProximityVec3;
    half:ProximityVec3;
    axes:readonly [ProximityVec3,ProximityVec3,ProximityVec3];
}
const validVector=(v:ProximityVec3)=>!!v&&finite(v.x)&&finite(v.y)&&finite(v.z);
const dot=(a:ProximityVec3,b:ProximityVec3)=>a.x*b.x+a.y*b.y+a.z*b.z;
export function validProximityObb(box:ProximityObb|null|undefined):box is ProximityObb {
    if(!box||!validVector(box.center)||!validVector(box.half)||
       box.half.x<0||box.half.y<0||box.half.z<0||
       !Array.isArray(box.axes)||box.axes.length!==3||
       !box.axes.every(validVector))return false;
    const [x,y,z]=box.axes;
    const epsilon=1e-8;
    return [x,y,z].every(a=>Math.abs(dot(a,a)-1)<=epsilon)&&
        Math.abs(dot(x,y))<=epsilon&&Math.abs(dot(x,z))<=epsilon&&
        Math.abs(dot(y,z))<=epsilon;
}
export function copyProximityObb(box:ProximityObb):ProximityObb {
    return {center:{...box.center},half:{...box.half},
        axes:[{...box.axes[0]},{...box.axes[1]},{...box.axes[2]}]};
}
/** First contact of a moving sphere with a stationary explicit OBB.
 * Transform endpoints to the box basis and reuse the rounded AABB sweep.
 * Exact for an orthonormal box and a linear segment, within numeric tolerance. */
export function sweptSphereObbEntry(start:ProximityVec3,end:ProximityVec3,
    box:ProximityObb,radius:number):number|null {
    if(!validProximityObb(box)||!validVector(start)||!validVector(end))
        throw Error('Invalid swept sphere/OBB query.');
    const local=(p:ProximityVec3):ProximityVec3=>{
        const d={x:p.x-box.center.x,y:p.y-box.center.y,z:p.z-box.center.z};
        return {x:dot(d,box.axes[0]),y:dot(d,box.axes[1]),z:dot(d,box.axes[2])};
    };
    const h=box.half;
    return sweptSphereAabbEntry(local(start),local(end),
        {min:{x:-h.x,y:-h.y,z:-h.z},max:{...h}},radius);
}

/** World capsule: the segment between the centers of the two hemispheres,
 * plus a constant world radius. Coincident endpoints represent a sphere. */
export interface ProximityCapsule {
    a:ProximityVec3;b:ProximityVec3;radius:number;
}
export function validProximityCapsule(c:ProximityCapsule|null|undefined):c is ProximityCapsule {
    return !!c&&validVector(c.a)&&validVector(c.b)&&finite(c.radius)&&
        c.radius>0&&c.radius<=100&&finite(Math.hypot(c.b.x-c.a.x,c.b.y-c.a.y,c.b.z-c.a.z));
}
export function copyProximityCapsule(c:ProximityCapsule):ProximityCapsule {
    return {a:{...c.a},b:{...c.b},radius:c.radius};
}
const subtract=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>
    ({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const times=(a:ProximityVec3,s:number):ProximityVec3=>({x:a.x*s,y:a.y*s,z:a.z*s});
/** First contact along one linear segment against a stationary capsule.
 * Inflate the capsule by the moving sphere radius. Split the sweep at the
 * two planes through its end centers: squared distance is quadratic within
 * each cap/cylinder region. Bounded minimization and bisection include grazing
 * contacts, axial/parallel motion and a zero-length capsule. */
export function sweptSphereCapsuleEntry(start:ProximityVec3,end:ProximityVec3,
    capsule:ProximityCapsule,radius:number):number|null {
    if(!validVector(start)||!validVector(end)||!validProximityCapsule(capsule)||
       !finite(radius)||radius<=0||radius>200)throw Error('Invalid swept sphere/capsule query.');
    const axis=subtract(capsule.b,capsule.a);
    const length=Math.hypot(axis.x,axis.y,axis.z);
    const u=length>0?times(axis,1/length):{x:0,y:0,z:0};
    const offset=subtract(start,capsule.a),velocity=subtract(end,start);
    const s=dot(offset,u),v=dot(velocity,u);
    const combined=radius+capsule.radius,r2=combined*combined;
    const eps=1e-12*Math.max(1,r2);
    const cuts=[0,1];
    if(length>0&&v!==0){
        for(const plane of [0,length]){
            const t=(plane-s)/v;
            if(t>0&&t<1)cuts.push(t);
        }
    }
    cuts.sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++){
        const lo=cuts[i-1],hi=cuts[i];
        const axial=s+v*((lo+hi)/2);
        let q=offset,w=velocity;
        if(length>0&&axial>=length)q=subtract(offset,axis);
        else if(length>0&&axial>0){
            q=subtract(offset,times(u,s));
            w=subtract(velocity,times(u,v));
        }
        const f=(t:number)=>{
            const x=q.x+w.x*t,y=q.y+w.y*t,z=q.z+w.z*t;
            return x*x+y*y+z*z-r2;
        };
        if(f(lo)<=eps)return lo;
        const speed2=dot(w,w);
        const min=speed2>0?Math.max(lo,Math.min(hi,-dot(q,w)/speed2)):lo;
        if(f(min)>eps)continue;
        let left=lo,right=min;
        for(let pass=0;pass<48;pass++){
            const mid=(left+right)/2;
            if(f(mid)<=eps)right=mid;else left=mid;
        }
        return right;
    }
    return null;
}

/** Fixed-orientation WORLD primitive snapshot. Translation is an explicit
 * displacement from this pose, not a velocity or normalized spline t.
 * All shapes must fit within a 100-world-unit enclosing radius. */
export type ProximityPrimitive=
    {readonly kind:'sphere';readonly center:ProximityVec3;readonly radius:number}|
    {readonly kind:'obb';readonly box:ProximityObb}|
    {readonly kind:'capsule';readonly capsule:ProximityCapsule};
export interface PrimitiveSweepResult {
    readonly fraction:number|null;
    /** Exact means linear translation, within existing sphere sweep tolerance.
     * SAT padding and omitted near-parallel axes are conservative.
     * Sphere fallback may stop early; never equate it to exact contact. */
    readonly method:'sphere-relative'|'box-sat'|'capsule-minkowski'|'box-capsule-axis'|'box-capsule-sat'|'sphere-fallback';
}
export function primitiveEnclosure(shape:ProximityPrimitive):{center:ProximityVec3;radius:number}{
    const bounded=(v:ProximityVec3)=>validVector(v)&&
        [v.x,v.y,v.z].every(x=>Math.abs(x)<=1e7);
    let center:ProximityVec3,radius:number;
    if(shape?.kind==='sphere'){
        center=shape.center;radius=shape.radius;
    }else if(shape?.kind==='obb'&&validProximityObb(shape.box)&&bounded(shape.box.center)){
        center=shape.box.center;
        radius=Math.hypot(shape.box.half.x,shape.box.half.y,shape.box.half.z);
    }else if(shape?.kind==='capsule'&&validProximityCapsule(shape.capsule)&&
        bounded(shape.capsule.a)&&bounded(shape.capsule.b)){
        const {a,b,radius:r}=shape.capsule;
        center={x:a.x/2+b.x/2,y:a.y/2+b.y/2,z:a.z/2+b.z/2};
        radius=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/2+r;
    }else throw Error('Invalid translated primitive shape.');
    if(!bounded(center)||!finite(radius)||radius<=0||radius>100)
        throw Error('Invalid translated primitive enclosure.');
    return {center,radius};
}
const plus=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>
    ({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const cross=(a:ProximityVec3,b:ProximityVec3):ProximityVec3=>
    ({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
/** Sweep two fixed-orientation boxes using continuous SAT. The overlap
 * interval is clipped on at most 15 axes. Gap is a conservative projection
 * padding, not Euclidean rounded-box separation. Very small cross axes are
 * omitted (may yield early stop, never justify a separating axis). */
function translatedBoxSat(moving:ProximityObb,delta:ProximityVec3,
    stationary:ProximityObb,gap:number):number|null{
    const axes:ProximityVec3[]=[...moving.axes,...stationary.axes];
    for(const a of moving.axes)for(const b of stationary.axes)axes.push(cross(a,b));
    const relative=subtract(moving.center,stationary.center);
    const projection=(box:ProximityObb,axis:ProximityVec3)=>
        Math.abs(dot(box.axes[0],axis))*box.half.x+
        Math.abs(dot(box.axes[1],axis))*box.half.y+
        Math.abs(dot(box.axes[2],axis))*box.half.z;
    let enter=0,exit=1;
    for(const raw of axes){
        const length=Math.hypot(raw.x,raw.y,raw.z);
        if(length<=1e-8)continue;
        const axis=times(raw,1/length),offset=dot(relative,axis),speed=dot(delta,axis);
        const sum=projection(moving,axis)+projection(stationary,axis)+gap;
        // Inflate rather than lose a grazing contact to roundoff.
        const extent=sum+1e-8*Math.max(1,sum);
        if(speed===0){
            if(Math.abs(offset)>extent)return null;
            continue;
        }
        const a=(-extent-offset)/speed,b=(extent-offset)/speed;
        enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
        if(enter>exit)return null;
    }
    return Math.max(0,enter);
}
/** Translate one capsule against another by sweeping the origin along
 * displacement through the rounded Minkowski difference B - A. Its core
 * is a parallelogram (or a segment/point when axes are parallel/degenerate).
 * Four edge capsules and the normal slab clipped to the face cover that
 * rounded core. Near-parallel nonzero cross products use the caller's
 * enclosing-sphere fallback rather than unstable face classification.
 * Constant work, no iterative segment-distance search or native queries. */
function translatedCapsuleEntry(moving:ProximityCapsule,delta:ProximityVec3,
    stationary:ProximityCapsule,gap:number):{fraction:number|null}|null{
    const a=subtract(moving.b,moving.a),b=subtract(stationary.b,stationary.a);
    const la=Math.hypot(a.x,a.y,a.z),lb=Math.hypot(b.x,b.y,b.z);
    const normal=cross(b,times(a,-1)),area=Math.hypot(normal.x,normal.y,normal.z);
    // An exactly parallel core is a line. Edges cover it completely.
    // For a very thin but nondegenerate face do not silently drop it.
    if(area>0&&area<=1e-7*la*lb)return null;
    const vertices=[subtract(stationary.a,moving.a),subtract(stationary.b,moving.a),
        subtract(stationary.b,moving.b),subtract(stationary.a,moving.b)];
    const origin={x:0,y:0,z:0},radius=moving.radius+gap;
    let first:number|null=null;
    const accept=(hit:number|null)=>{if(hit!==null)first=first===null?hit:Math.min(first,hit);};
    for(let i=0;i<4;i++){
        accept(sweptSphereCapsuleEntry(origin,delta,
            {a:vertices[i],b:vertices[(i+1)%4],radius:stationary.radius},radius));
    }
    if(area===0)return {fraction:first};
    const n=times(normal,1/area),v=vertices[0];
    // Clip [0,1] against n·(p-v) in [-R,R] and the four
    // inward edge halfspaces. Projection along n leaves edge tests unchanged.
    let enter=0,exit=1;
    const pad=1e-8*Math.max(1,la,lb,radius+stationary.radius);
    const clip=(offset:number,speed:number,limit:number):boolean=>{
        if(speed===0)return offset<=limit;
        const t=(limit-offset)/speed;
        if(speed>0)exit=Math.min(exit,t);else enter=Math.max(enter,t);
        return enter<=exit;
    };
    const planeOffset=-dot(v,n),planeSpeed=dot(delta,n),combined=radius+stationary.radius+pad;
    if(clip(planeOffset,planeSpeed,combined)&&clip(-planeOffset,-planeSpeed,combined)){
        let valid=true;
        // Construct edge normals from the original axes rather than
        // subtracting large world-offset vertices a second time.
        const edges=[b,times(a,-1),times(b,-1),a];
        for(let i=0;i<4;i++){
            const edge=edges[i],length=Math.hypot(edge.x,edge.y,edge.z);
            const inward=cross(n,times(edge,1/length));
            // -inward · (p - vertex) <= pad.
            if(!clip(dot(inward,vertices[i]),-dot(inward,delta),pad)){
                valid=false;break;
            }
        }
        if(valid)accept(Math.max(0,enter));
    }
    return {fraction:first};
}
/** Capsule translation relative to a fixed OBB. Transform into box
 * coordinates. An axial capsule produces a rounded extruded AABB.
 * Otherwise clip continuous SAT on box normals and segment cross axes,
 * then intersect that necessary interval with a conservative union of
 * eight swept spheres covering the entire capsule. Neither bound alone
 * nor their intersection may be interpreted as exact skew contact.
 * Work is fixed: at most six axes and eight rounded-AABB sweeps. */
function translatedCapsuleBox(capsule:ProximityCapsule,delta:ProximityVec3,
    box:ProximityObb,gap:number):PrimitiveSweepResult{
    const local=(v:ProximityVec3):ProximityVec3=>({
        x:dot(v,box.axes[0]),y:dot(v,box.axes[1]),z:dot(v,box.axes[2]),
    });
    const a=local(subtract(capsule.a,box.center)),b=local(subtract(capsule.b,box.center)),
        velocity=local(delta),axis=subtract(b,a),center=times(plus(a,b),.5);
    const length=Math.hypot(axis.x,axis.y,axis.z),h=box.half,r=capsule.radius+gap;
    const result=(fraction:number|null,method:PrimitiveSweepResult['method'])=>
        Object.freeze({fraction,method});
    const bounds={min:{x:-h.x,y:-h.y,z:-h.z},max:{...h}};
    // Only exact axial vectors are treated as axial; no dropping a small
    // transverse component. A point capsule follows the same branch.
    if([axis.x,axis.y,axis.z].filter(v=>v!==0).length<=1){
        const expanded={min:{x:-h.x-Math.abs(axis.x)/2,y:-h.y-Math.abs(axis.y)/2,z:-h.z-Math.abs(axis.z)/2},
            max:{x:h.x+Math.abs(axis.x)/2,y:h.y+Math.abs(axis.y)/2,z:h.z+Math.abs(axis.z)/2}};
        return result(sweptSphereAabbEntry(center,plus(center,velocity),expanded,r),'box-capsule-axis');
    }
    const basis=[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}];
    const normals=[...basis,...basis.map(v=>cross(v,axis))];
    let enter=0,exit=1;
    for(const raw of normals){
        const norm=Math.hypot(raw.x,raw.y,raw.z);
        if(norm<=1e-8)continue;
        const n=times(raw,1/norm),offset=dot(center,n),speed=dot(velocity,n);
        const extent=h.x*Math.abs(n.x)+h.y*Math.abs(n.y)+h.z*Math.abs(n.z)+
            Math.abs(dot(axis,n))/2+r;
        const padded=extent+1e-8*Math.max(1,extent,length);
        if(speed===0){
            if(Math.abs(offset)>padded)return result(null,'box-capsule-sat');
            continue;
        }
        const lo=(-padded-offset)/speed,hi=(padded-offset)/speed;
        enter=Math.max(enter,Math.min(lo,hi));exit=Math.min(exit,Math.max(lo,hi));
        if(enter>exit)return result(null,'box-capsule-sat');
    }
    // Cover each axial subsegment by its midpoint sphere, inflated by
    // half the subsegment length. This is a strict superset of the
    // capsule, including the ends. Large legal query radii may exceed
    // the sphere kernel's 200 limit; SAT alone is still conservative.
    const count=8,inflated=r+length/(2*count);
    if(inflated>200)return result(enter,'box-capsule-sat');
    let first:number|null=null;
    for(let i=0;i<count;i++){
        const midpoint=plus(a,times(axis,(i+.5)/count));
        const hit=sweptSphereAabbEntry(midpoint,plus(midpoint,velocity),bounds,inflated);
        if(hit!==null)first=first===null?hit:Math.min(first,hit);
    }
    if(first===null)return result(null,'box-capsule-sat');
    // The two lower bounds may be combined, but their individual
    // conservative contact sets need not coincide exactly.
    return result(Math.max(enter,first),'box-capsule-sat');
}
function spherePrimitiveEntry(start:ProximityVec3,end:ProximityVec3,
    radius:number,shape:ProximityPrimitive):number|null{
    if(shape.kind==='sphere')return sweptSphereCapsuleEntry(start,end,
        {a:shape.center,b:shape.center,radius:shape.radius},radius);
    if(shape.kind==='obb')return sweptSphereObbEntry(start,end,shape.box,radius);
    return sweptSphereCapsuleEntry(start,end,shape.capsule,radius);
}
/** Pure fixed-orientation primitive translation query.
 * Sphere pairs use relative motion (including a moving box/capsule vs a
 * stationary sphere). Box pairs use continuous SAT; capsule pairs use a
 * rounded Minkowski difference; mixed box/capsule pairs use relative
 * rounded axial sweep or conservative SAT and covering spheres.
 * Ill-conditioned capsule axes deliberately sweep an enclosing sphere against
 * the stationary primitive. Unsupported/malformed input throws, never clear.
 * Does not mutate snapshots, write poses, or query a native physics world. */
export function sweepTranslatedPrimitive(moving:ProximityPrimitive,displacement:ProximityVec3,
    stationary:ProximityPrimitive,safetyGap=0):PrimitiveSweepResult{
    if(!validVector(displacement)||Math.hypot(displacement.x,displacement.y,displacement.z)>1e7||
        !finite(safetyGap)||safetyGap<0||safetyGap>100)
        throw Error('Invalid translated primitive sweep.');
    const from=primitiveEnclosure(moving);
    primitiveEnclosure(stationary);
    const result=(fraction:number|null,method:PrimitiveSweepResult['method'])=>
        Object.freeze({fraction,method});
    if(moving.kind==='sphere')
        return result(spherePrimitiveEntry(from.center,plus(from.center,displacement),
            from.radius+safetyGap,stationary),'sphere-relative');
    if(stationary.kind==='sphere')
        return result(spherePrimitiveEntry(stationary.center,subtract(stationary.center,displacement),
            stationary.radius+safetyGap,moving),'sphere-relative');
    if(moving.kind==='obb'&&stationary.kind==='obb')
        return result(translatedBoxSat(moving.box,displacement,stationary.box,safetyGap),'box-sat');
    if(moving.kind==='capsule'&&stationary.kind==='obb')
        return translatedCapsuleBox(moving.capsule,displacement,stationary.box,safetyGap);
    if(moving.kind==='obb'&&stationary.kind==='capsule')
        return translatedCapsuleBox(stationary.capsule,times(displacement,-1),moving.box,safetyGap);
    if(moving.kind==='capsule'&&stationary.kind==='capsule'){
        const hit=translatedCapsuleEntry(moving.capsule,displacement,stationary.capsule,safetyGap);
        if(hit!==null)return result(hit.fraction,'capsule-minkowski');
    }
    return result(spherePrimitiveEntry(from.center,plus(from.center,displacement),
        from.radius+safetyGap,stationary),'sphere-fallback');
}

/** Copy the shape into a new world location by translation only. */
export function translateProximityPrimitive(shape:ProximityPrimitive,delta:ProximityVec3):ProximityPrimitive{
    primitiveEnclosure(shape);
    if(!validVector(delta)||Math.hypot(delta.x,delta.y,delta.z)>2e7)
        throw Error('Invalid primitive translation.');
    if(shape.kind==='sphere')return {kind:'sphere',center:plus(shape.center,delta),radius:shape.radius};
    if(shape.kind==='obb')return {kind:'obb',box:{...copyProximityObb(shape.box),center:plus(shape.box.center,delta)}};
    return {kind:'capsule',capsule:{a:plus(shape.capsule.a,delta),b:plus(shape.capsule.b,delta),radius:shape.capsule.radius}};
}

/** One explicitly modeled motion: the pivot travels along a straight
 * segment while the initial WORLD shape rotates about a fixed WORLD
 * axis at a constant signed angular rate. Not arbitrary spline alignment
 * or endpoint quaternion interpolation with unknown intermediate poses. */
export interface PrimitiveRigidMotion{
    readonly pivot:ProximityVec3;
    readonly displacement:ProximityVec3;
    readonly axis:ProximityVec3;
    readonly angle:number; // signed radians, full revolutions preserved
}
export const MAX_RIGID_PRIMITIVE_INTERVALS=256;
export type RigidPrimitiveSweepResult=
    {readonly status:'clear';readonly intervals:number;readonly fallbackIntervals:number}|
    {readonly status:'uncertain';readonly lower:number;readonly upper:number;
        readonly reason:'budget'|'tolerance';readonly intervals:number;readonly fallbackIntervals:number};
/** Conservative first not-excluded interval for a rotating own primitive
 * against a stationary primitive. For each interval, freeze the shape at
 * its midpoint orientation, translate its pivot along the interval, and
 * inflate the gap by a bound on every point's rotation displacement.
 * Search left first; never skip unresolved intervals to claim clearance.
 * No exact TOI or overlap witness is claimed even at tolerance.
 * Bounded pair dispatches; no native transform or registry writes. */
export function sweepRigidPrimitive(moving:ProximityPrimitive,motion:PrimitiveRigidMotion,
    stationary:ProximityPrimitive,safetyGap=0,
    options:{fractionTolerance?:number;maxIntervals?:number;stopAtStart?:boolean}={}):RigidPrimitiveSweepResult{
    const tolerance=options.fractionTolerance??1e-3,cap=options.maxIntervals??MAX_RIGID_PRIMITIVE_INTERVALS;
    const bounded=(v:ProximityVec3)=>validVector(v)&&[v.x,v.y,v.z].every(x=>Math.abs(x)<=1e5);
    if(!motion||!bounded(motion.pivot)||!bounded(motion.displacement)||!bounded(motion.axis)||
        !finite(motion.angle)||Math.abs(motion.angle)>8*Math.PI||
        !finite(safetyGap)||safetyGap<0||safetyGap>100||
        !finite(tolerance)||tolerance<1e-6||tolerance>.1||
        !Number.isInteger(cap)||cap<0||cap>MAX_RIGID_PRIMITIVE_INTERVALS)
        throw Error('Invalid rigid primitive motion or budget.');
    const axisLength=Math.hypot(motion.axis.x,motion.axis.y,motion.axis.z);
    if(Math.abs(axisLength-1)>1e-8)throw Error('Invalid rigid primitive rotation axis.');
    const own=primitiveEnclosure(moving),other=primitiveEnclosure(stationary);
    if(!bounded(own.center)||!bounded(other.center))throw Error('Invalid rigid primitive world domain.');
    const orbit=(own.radius+Math.hypot(own.center.x-motion.pivot.x,own.center.y-motion.pivot.y,
        own.center.z-motion.pivot.z))*(1+1e-7);
    if(!finite(orbit)||orbit<=0||orbit>100)throw Error('Invalid rigid primitive orbit radius.');
    const axis=times(motion.axis,1/axisLength),pivot={...motion.pivot},travel={...motion.displacement};
    const rotate=(v:ProximityVec3,angle:number):ProximityVec3=>{
        const c=Math.cos(angle),s=Math.sin(angle);
        return plus(plus(times(v,c),times(cross(axis,v),s)),times(axis,dot(axis,v)*(1-c)));
    };
    const at=(orientation:number,position:number):ProximityPrimitive=>{
        const angle=motion.angle*orientation,anchor=plus(pivot,times(travel,position));
        const transform=(p:ProximityVec3)=>plus(anchor,rotate(subtract(p,pivot),angle));
        if(moving.kind==='sphere')return {kind:'sphere',center:transform(moving.center),radius:moving.radius};
        if(moving.kind==='capsule')return {kind:'capsule',capsule:{
            a:transform(moving.capsule.a),b:transform(moving.capsule.b),radius:moving.capsule.radius}};
        const box=moving.box;
        return {kind:'obb',box:{center:transform(box.center),half:{...box.half},
            axes:[rotate(box.axes[0],angle),rotate(box.axes[1],angle),rotate(box.axes[2],angle)]}};
    };
    let intervals=0,fallbackIntervals=0;
    const unresolved=(lo:number,hi:number,reason:'budget'|'tolerance'):RigidPrimitiveSweepResult=>
        Object.freeze({status:'uncertain',lower:lo,upper:hi,reason,intervals,fallbackIntervals});
    const stack=[{lo:0,hi:1}];
    while(stack.length){
        const {lo,hi}=stack.pop()!;
        if(intervals>=cap)return unresolved(lo,hi,'budget');
        intervals++;
        const width=hi-lo,mid=(lo+hi)/2;
        const padding=Math.min(2*orbit,orbit*Math.abs(motion.angle)*width/2)+
            1e-7*Math.max(1,orbit);
        const delta=times(travel,width);
        let hit:number|null;
        if(safetyGap+padding<=100){
            try{
                const q=sweepTranslatedPrimitive(at(mid,lo),delta,stationary,safetyGap+padding);
                hit=q.fraction;
                if(q.method==='sphere-fallback')fallbackIntervals++;
            }catch{
                // A precise kernel domain failure is not clearance.
                fallbackIntervals++;
                hit=sweepTranslatedPrimitive({kind:'sphere',center:plus(pivot,times(travel,lo)),
                    radius:orbit},delta,stationary,safetyGap).fraction;
            }
        }else{
            // The whole pivot sphere covers every orientation; avoid
            // exceeding the supported gap/radius of the primitive kernels.
            fallbackIntervals++;
            hit=sweepTranslatedPrimitive({kind:'sphere',center:plus(pivot,times(travel,lo)),
                radius:orbit},delta,stationary,safetyGap).fraction;
        }
        if(hit===null)continue;
        // With no rotation the padded primitive at the root is already
        // the start orientation. A zero hit is a possible start contact;
        // further bisection cannot improve a diagnostic zero-prefix hold.
        // Preserve exhaustive/default behavior and all rotating cases.
        if(options.stopAtStart&&motion.angle===0&&lo===0&&hit===0)
            return unresolved(0,0,'tolerance');
        if(width<=tolerance)return unresolved(lo,hi,'tolerance');
        stack.push({lo:mid,hi},{lo,hi:mid});
    }
    return Object.freeze({status:'clear',intervals,fallbackIntervals});
}

/** Explicit sampled pose model for the rotating primitive kernel. These
 * poses describe a piecewise linear pivot / shortest-arc orientation
 * interpolation, not a certificate of an arbitrary spline between samples. */
export interface PrimitivePoseQuaternion{readonly x:number;readonly y:number;readonly z:number;readonly w:number}
export interface PrimitiveWorldPose{
    readonly position:ProximityVec3;
    readonly rotation:PrimitivePoseQuaternion;
}
export interface PrimitivePoseSample extends PrimitiveWorldPose{readonly fraction:number}
export interface PrimitivePoseMotionSegment{
    readonly fromFraction:number;readonly toFraction:number;
    readonly shape:ProximityPrimitive;readonly motion:PrimitiveRigidMotion;
}
export interface PrimitivePoseMotionPlan{
    readonly model:'linear-pivot-shortest-arc';
    readonly segments:ReadonlyArray<PrimitivePoseMotionSegment>;
}
const poseVector=(p:ProximityVec3)=>validVector(p)&&
    [p.x,p.y,p.z].every(x=>Math.abs(x)<=1e5);
function normalizedPoseQuaternion(q:PrimitivePoseQuaternion):PrimitivePoseQuaternion{
    if(!q||![q.x,q.y,q.z,q.w].every(finite))throw Error('Invalid primitive pose quaternion.');
    const norm=Math.hypot(q.x,q.y,q.z,q.w);
    if(!finite(norm)||Math.abs(norm-1)>1e-3)throw Error('Invalid primitive pose quaternion norm.');
    return {x:q.x/norm,y:q.y/norm,z:q.z/norm,w:q.w/norm};
}
function copyPrimitivePose(p:PrimitiveWorldPose):PrimitiveWorldPose{
    if(!p||!poseVector(p.position))throw Error('Invalid primitive world pose.');
    return {position:{...p.position},rotation:normalizedPoseQuaternion(p.rotation)};
}
/** World delta qTo * conjugate(qFrom), not local-space delta. */
function poseQuaternionDelta(from:PrimitivePoseQuaternion,to:PrimitivePoseQuaternion):PrimitivePoseQuaternion{
    const a={x:to.x,y:to.y,z:to.z},b={x:-from.x,y:-from.y,z:-from.z};
    const v=plus(plus(times(a,from.w),times(b,to.w)),cross(a,b));
    return normalizedPoseQuaternion({...v,w:to.w*from.w-dot(a,b)});
}
function rotatePoseVector(v:ProximityVec3,q:PrimitivePoseQuaternion):ProximityVec3{
    const u={x:q.x,y:q.y,z:q.z},t=times(cross(u,v),2);
    return plus(plus(v,times(t,q.w)),cross(u,t));
}
/** Reconstruct a world primitive from the original verified snapshot and
 * two rigid poses. Avoid repeatedly rotating previously reconstructed
 * shapes. Source geometry must actually be rigid relative to source pose. */
export function rebasePrimitivePose(shape:ProximityPrimitive,source:PrimitiveWorldPose,
    destination:PrimitiveWorldPose):ProximityPrimitive{
    const from=copyPrimitivePose(source),to=copyPrimitivePose(destination);
    primitiveEnclosure(shape);
    const q=poseQuaternionDelta(from.rotation,to.rotation);
    const point=(p:ProximityVec3)=>plus(to.position,rotatePoseVector(subtract(p,from.position),q));
    let result:ProximityPrimitive;
    if(shape.kind==='sphere')result={kind:'sphere',center:point(shape.center),radius:shape.radius};
    else if(shape.kind==='capsule')result={kind:'capsule',capsule:{
        a:point(shape.capsule.a),b:point(shape.capsule.b),radius:shape.capsule.radius}};
    else result={kind:'obb',box:{center:point(shape.box.center),half:{...shape.box.half},
        axes:[rotatePoseVector(shape.box.axes[0],q),rotatePoseVector(shape.box.axes[1],q),
            rotatePoseVector(shape.box.axes[2],q)]}};
    primitiveEnclosure(result);
    return result;
}
/** Convert ordered pose samples into bounded explicit rigid segments.
 * Fractions are caller coordinates (not elapsed seconds). Every segment
 * uses a straight pivot and shortest quaternion arc with a fixed WORLD
 * axis. Near half-turns are deliberately rejected rather than choosing
 * an arbitrary spin. Equal endpoint quaternions cannot encode full turns;
 * callers must supply intermediate samples for the intended winding.
 * No clearance inference, native mutation, or automatic curve sampling. */
export function compilePrimitivePoseMotion(shape:ProximityPrimitive,source:PrimitiveWorldPose,
    samples:readonly PrimitivePoseSample[],maxAngularStep=Math.PI/2):PrimitivePoseMotionPlan{
    if(!Array.isArray(samples)||samples.length<2||samples.length>65||
        !finite(maxAngularStep)||maxAngularStep<=0||maxAngularStep>Math.PI-1e-6)
        throw Error('Invalid primitive pose sampling budget or angular step.');
    const anchor=copyPrimitivePose(source),enclosure=primitiveEnclosure(shape);
    const orbit=(enclosure.radius+Math.hypot(enclosure.center.x-anchor.position.x,
        enclosure.center.y-anchor.position.y,enclosure.center.z-anchor.position.z))*(1+1e-7);
    if(!finite(orbit)||orbit<=0||orbit>100||!poseVector(enclosure.center))
        throw Error('Invalid primitive pose orbit radius.');
    let previous=-1;
    const poses=samples.map(s=>{
        if(!s||!finite(s.fraction)||s.fraction<0||s.fraction>1||s.fraction<=previous)
            throw Error('Invalid primitive pose sample fraction.');
        previous=s.fraction;
        return {...copyPrimitivePose(s),fraction:s.fraction};
    });
    const segments:PrimitivePoseMotionSegment[]=[];
    for(let i=1;i<poses.length;i++){
        const from=poses[i-1],to=poses[i];
        let q=poseQuaternionDelta(from.rotation,to.rotation);
        // q and -q are the same orientation. Canonicalize to the shortest
        // arc, retaining world-axis sign for reverse motion.
        if(q.w<0)q={x:-q.x,y:-q.y,z:-q.z,w:-q.w};
        const sine=Math.hypot(q.x,q.y,q.z);
        const angle=2*Math.atan2(sine,q.w);
        if(angle>maxAngularStep+1e-12)throw Error('Primitive pose angular step requires subdivision.');
        const displacement=subtract(to.position,from.position);
        if(!poseVector(displacement))throw Error('Invalid primitive pose displacement.');
        const axis=sine>0?{x:q.x/sine,y:q.y/sine,z:q.z/sine}:{x:0,y:0,z:1};
        const snapshot=rebasePrimitivePose(shape,anchor,from);
        // Own each nested value so mutable pose/geometry inputs cannot
        // retroactively change the plan. Shapes are fresh reconstruction.
        if(snapshot.kind==='sphere')Object.freeze(snapshot.center);
        else if(snapshot.kind==='capsule'){
            Object.freeze(snapshot.capsule.a);Object.freeze(snapshot.capsule.b);Object.freeze(snapshot.capsule);
        }else{
            Object.freeze(snapshot.box.center);Object.freeze(snapshot.box.half);
            snapshot.box.axes.forEach(v=>Object.freeze(v));Object.freeze(snapshot.box.axes);Object.freeze(snapshot.box);
        }
        segments.push(Object.freeze({fromFraction:from.fraction,toFraction:to.fraction,
            shape:Object.freeze(snapshot),motion:Object.freeze({pivot:Object.freeze({...from.position}),
                displacement:Object.freeze(displacement),axis:Object.freeze(axis),angle})}));
    }
    return Object.freeze({model:'linear-pivot-shortest-arc',segments:Object.freeze(segments)});
}

/** Detached target-local rigid geometry for a frozen-frame compiler.
 * Native shape validity/ownership must be established by the caller.
 * Every nested value is owned and immutable; no live engine references. */
export function snapshotTargetLocalPrimitive(shape:ProximityPrimitive,source:PrimitiveWorldPose):ProximityPrimitive{
    const local=rebasePrimitivePose(shape,source,{position:{x:0,y:0,z:0},rotation:{x:0,y:0,z:0,w:1}});
    if(local.kind==='sphere')Object.freeze(local.center);
    else if(local.kind==='capsule'){
        Object.freeze(local.capsule.a);Object.freeze(local.capsule.b);Object.freeze(local.capsule);
    }else{
        Object.freeze(local.box.center);Object.freeze(local.box.half);
        local.box.axes.forEach(v=>Object.freeze(v));Object.freeze(local.box.axes);Object.freeze(local.box);
    }
    return Object.freeze(local);
}
/** Exact same-pose witness comparison. Deliberately rejects even tiny
 * finite changes rather than using an unaccounted geometric tolerance.
 * Signed zero denotes the same coordinate. */
export function sameFrozenGeometryValues(a:readonly number[],b:readonly number[]):boolean{
    return a.length===b.length&&a.every((v,i)=>finite(v)&&finite(b[i])&&v===b[i]);
}

/** Model the two writes of SplineAnimate.apply(): translate at the old
 * orientation, then rotate at the destination. This is NOT the cubic
 * spline pose path, nor evidence that a native physics backend interpolates
 * between writes this way. Keep both legs even for stationary poses. */
export function compilePositionThenRotation(shape:ProximityPrimitive,source:PrimitiveWorldPose,
    destination:PrimitiveWorldPose,maxAngularStep=Math.PI/2):PrimitivePoseMotionPlan{
    return compilePrimitivePoseMotion(shape,source,[
        {...source,fraction:0},{position:destination.position,rotation:source.rotation,fraction:.5},
        {...destination,fraction:1}],maxAngularStep);
}

/** Same-kind local geometry discrepancy at two sampled poses. Pair the
 * same normalized box coordinates or capsule axis/sphere coordinates.
 * This numerical estimate is not an outward-rounded native error bound. */
export function measureLocalPrimitiveDiscrepancy(reference:ProximityPrimitive,observed:ProximityPrimitive):number|null{
    primitiveEnclosure(reference);primitiveEnclosure(observed);
    const dist=(a:ProximityVec3,b:ProximityVec3)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    if(reference.kind==='sphere'&&observed.kind==='sphere')
        return dist(reference.center,observed.center)+Math.abs(reference.radius-observed.radius);
    if(reference.kind==='capsule'&&observed.kind==='capsule'){
        const a=reference.capsule,b=observed.capsule;
        return Math.min(Math.max(dist(a.a,b.a),dist(a.b,b.b)),Math.max(dist(a.a,b.b),dist(a.b,b.a)))+
            Math.abs(a.radius-b.radius);
    }
    if(reference.kind==='obb'&&observed.kind==='obb'){
        const a=reference.box,b=observed.box,keys=['x','y','z'] as const;
        return dist(a.center,b.center)+keys.reduce((sum,k,i)=>{
            const u=a.axes[i],w=b.axes[i];
            const x={x:u.x*a.half[k],y:u.y*a.half[k],z:u.z*a.half[k]};
            const y={x:w.x*b.half[k],y:w.y*b.half[k],z:w.z*b.half[k]};
            // Axis sign does not change a symmetric box.
            return sum+Math.min(dist(x,y),dist(x,{x:-y.x,y:-y.y,z:-y.z}));
        },0);
    }
    return null;
}
