/** World-space closest point search for an arbitrary continuous spline sampler.
 * Refinement is done against world positions, so it stays correct under non-uniform scale.
 * Pure TypeScript: no engine or editor dependencies.
 */
export interface ProjectionVector {x:number;y:number;z:number}
export interface ProjectionResult {t:number;squaredDistance:number}
const clamp01=(x:number)=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
export function closestParameter(
    sample:(t:number)=>ProjectionVector,
    point:ProjectionVector,
    steps=128,
):ProjectionResult {
    const divisions=Math.max(8,Math.min(4096,Math.floor(Number.isFinite(steps)?steps:128)));
    const dist=(t:number):number=>{
        const p=sample(clamp01(t));
        const dx=p.x-point.x,dy=p.y-point.y,dz=p.z-point.z;
        const d=dx*dx+dy*dy+dz*dz;
        return Number.isFinite(d)?d:Number.POSITIVE_INFINITY;
    };
    const scored:{t:number,d:number}[]=[];
    for(let i=0;i<=divisions;i++){
        const t=i/divisions;scored.push({t,d:dist(t)});
    }
    const selected=scored.slice().sort((a,b)=>a.d-b.d).slice(0,Math.min(12,scored.length));
    let best:ProjectionResult={t:0,squaredDistance:scored[0].d};
    for(const guess of selected){
        // Global candidate search + golden section refinement of nearby intervals.
        let a=Math.max(0,guess.t-1/divisions),b=Math.min(1,guess.t+1/divisions);
        for(let j=0;j<24;j++){
            const c=b-(b-a)*0.6180339887498949,d=a+(b-a)*0.6180339887498949;
            if(dist(c)<=dist(d))b=d;else a=c;
        }
        for(const t of [guess.t,a,b,(a+b)*.5]){
            const ds=dist(t);
            if(ds<best.squaredDistance)best={t:clamp01(t),squaredDistance:ds};
        }
    }
    return best;
}

/** Explicit geometric parameter range, not normalized arc distance.
 * Descending endpoints wrap across the seam only when closed is true.
 * Equal endpoints select one point; [0,1] is the full curve. */
export function closestParameterInRange(
    sample:(t:number)=>ProjectionVector,point:ProjectionVector,
    startT:number,endT:number,closed=false,steps=128,
):ProjectionResult{
    if(!point||![point.x,point.y,point.z].every(Number.isFinite))throw Error('Invalid projection point.');
    if(![startT,endT].every(t=>Number.isFinite(t)&&t>=0&&t<=1)||
       typeof closed!=='boolean'||(!closed&&startT>endT))throw Error('Invalid projection parameter range.');
    const target={x:point.x,y:point.y,z:point.z};
    const pieces:readonly (readonly [number,number])[]=startT<=endT?[[startT,endT]]:[[startT,1],[0,endT]];
    const budget=Math.max(16,Math.min(4096,Math.floor(Number.isFinite(steps)?steps:128)));
    const span=pieces.reduce((sum,[a,b])=>sum+b-a,0);
    let best:ProjectionResult|null=null;
    const consider=(t:number,d:number)=>{
        if(!Number.isFinite(d))throw Error('Invalid projection distance.');
        // Strict comparison preserves traversal order for exact ties.
        if(best===null||d<best.squaredDistance)best={t,squaredDistance:d};
    };
    const checked=(t:number):ProjectionVector=>{
        const p=sample(t);
        if(!p||![p.x,p.y,p.z].every(Number.isFinite))throw Error('Invalid projection sample.');
        return p;
    };
    const distance=(t:number)=>{
        const p=checked(t),dx=p.x-target.x,dy=p.y-target.y,dz=p.z-target.z;
        return dx*dx+dy*dy+dz*dz;
    };
    // The sum of coarse divisions is bounded by budget (minimum eight per
    // nondegenerate piece). Refine each side of the seam independently.
    const firstSpan=pieces[0][1]-pieces[0][0];
    const firstSteps=pieces.length===1?budget:Math.max(8,Math.min(budget-8,Math.round(budget*(span>0?firstSpan/span:0))));
    for(let i=0;i<pieces.length;i++){
        const [a,b]=pieces[i],map=(u:number)=>u===0?a:u===1?b:Math.max(a,Math.min(b,a+(b-a)*u));
        consider(a,distance(a));
        if(a===b)continue;
        const hit=closestParameter(u=>checked(map(u)),target,i===0?firstSteps:budget-firstSteps);
        consider(map(hit.t),hit.squaredDistance);
        consider(b,distance(b));
    }
    if(best===null)throw Error('Projection unavailable.');
    return best;
}

/** Symmetric geometric T window; width is twice halfWidth before clipping.
 * Closed curves wrap at the seam. A half-width of .5 covers a full loop. */
export function projectionTrackingWindow(anchor:number,halfWidth:number,closed:boolean):{startT:number;endT:number}{
    if(!Number.isFinite(anchor)||anchor<0||anchor>1||!Number.isFinite(halfWidth)||
       halfWidth<=0||halfWidth>.5||typeof closed!=='boolean')throw Error('Invalid projection tracking window.');
    if(!closed)return {startT:Math.max(0,anchor-halfWidth),endT:Math.min(1,anchor+halfWidth)};
    if(halfWidth===.5)return {startT:0,endT:1};
    const a=anchor-halfWidth,b=anchor+halfWidth;
    return {startT:a<0?a+1:a,endT:b>1?b-1:b};
}
