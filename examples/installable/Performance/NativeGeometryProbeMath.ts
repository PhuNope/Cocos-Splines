/** One operation per frame: stable update, explicit warm rebuild, dirty rebuild. */
export const GEOMETRY_PROBE_MODES=['stable-update','warm-rebuild','dirty-rebuild'] as const;
export type GeometryProbeMode=typeof GEOMETRY_PROBE_MODES[number];
export function geometryProbeStep(index:number,warmup:number,samples:number){
    if(!Number.isInteger(index)||index<0||!Number.isInteger(warmup)||warmup<1||warmup>30||
       !Number.isInteger(samples)||samples<3||samples>120||index>=3*(warmup+samples))throw Error('Invalid geometry probe schedule.');
    return {mode:GEOMETRY_PROBE_MODES[index%3],record:Math.floor(index/3)>=warmup,done:index+1===3*(warmup+samples)};
}
export function checkGeometryProbeSample(mode:GeometryProbeMode,changedMesh:boolean,computed:number,reused:number,frameBuilds:number,frameReuses:number,planParses:number):boolean{
    if(![computed,reused,frameBuilds,frameReuses,planParses].every(v=>Number.isSafeInteger(v)&&v>=0))return false;
    if(planParses!==0)return false;
    if(mode==='stable-update')return !changedMesh&&frameBuilds===0&&frameReuses===0;
    if(mode==='warm-rebuild')return changedMesh&&computed===0&&reused===5&&frameBuilds===0&&frameReuses===1;
    return changedMesh&&computed>0&&computed+reused===5&&frameBuilds===1&&frameReuses===0;
}
