/** Deterministic camera-distance plan and per-frame native cache comparison. */
export const QA_LOD_RATIOS=[.6,.25,0] as const;
export interface LodProbeStep { targetUsage:number; distance:number; expectedLevel:number }
export function planLodProbe(size:number,projectionY:number,near:number,far:number):LodProbeStep[]{
    if(![size,projectionY,near,far].every(Number.isFinite)||size<=0||projectionY<=0||near<=0||far<=near)
        throw Error('Invalid perspective camera or LOD bounds.');
    return [.8,.4,.1,.4,.8].map(targetUsage=>{
        const distance=size*projectionY/(2*targetUsage);
        if(!Number.isFinite(distance)||distance<=near||distance>=far)
            throw Error('Probe target center is outside camera clip distances.');
        const expectedLevel=QA_LOD_RATIOS.findIndex(r=>targetUsage>=r);
        return {targetUsage,distance,expectedLevel};
    });
}
export function inspectLodProbeSample(step:LodProbeStep,usage:number,selected:number,culled:readonly (readonly boolean[])[]){
    if(!Number.isFinite(usage)||usage<0||!Number.isInteger(selected)||selected< -1||selected>2||
        culled.length!==3||culled.some(row=>!row.length||row.length>128||row.some(v=>typeof v!=='boolean')))
        throw Error('Invalid native LOD sample.');
    const expectedFromUsage=QA_LOD_RATIOS.findIndex(r=>usage>=r);
    const visibleCounts=culled.map(row=>row.filter(v=>!v).length);
    const matched=Math.abs(usage-step.targetUsage)<=.025&&expectedFromUsage===step.expectedLevel&&selected===step.expectedLevel&&
        visibleCounts.every((n,i)=>n===(i===selected?culled[i].length:0));
    return {usage,selected,visibleCounts,rendererCounts:culled.map(r=>r.length),matched};
}
