/** Fixed transition schedule, no engine dependencies. */
export const LOD_CHUNK_STEPS=[{from:0,to:1,distance:35},{from:1,to:2,distance:90},{from:2,to:1,distance:35},{from:1,to:0,distance:5},{from:0,to:0,distance:5}] as const;
export function lodChunkProbeStep(index:number,warmup:number,samples:number){
    if(!Number.isInteger(index)||index<0||!Number.isInteger(warmup)||warmup<1||warmup>10||
       !Number.isInteger(samples)||samples<3||samples>60||index>=5*(warmup+samples))throw Error('Invalid LOD chunk probe schedule.');
    return {...LOD_CHUNK_STEPS[index%5],step:index%5,record:Math.floor(index/5)>=warmup,done:index+1===5*(warmup+samples)};
}
export interface LodChunkObservation{
    from:number;to:number;expectedFrom:number;expectedTo:number;meshCount:number;triangles:number;vertices:number;
    reusedMeshes:number;priorMeshCount:number;maxMeshTriangles:number;colliderTriangles:number;colliderReused:boolean;
    frameBuilds:number;frameReuses:number;planParses:number;
}
export function checkLodChunkObservation(s:LodChunkObservation,chunked:boolean,collider:boolean,fullTriangles:number,budget:number):boolean{
    if(![s.meshCount,s.triangles,s.vertices,s.reusedMeshes,s.priorMeshCount,s.maxMeshTriangles,s.colliderTriangles,s.frameBuilds,s.frameReuses,s.planParses,fullTriangles].every(n=>Number.isSafeInteger(n)&&n>=0))return false;
    const same=s.expectedFrom===s.expectedTo,expected=Math.ceil(fullTriangles/(s.expectedTo===0?1:s.expectedTo===1?2:4));
    if(s.from!==s.expectedFrom||s.to!==s.expectedTo||s.triangles!==expected||s.vertices<1||s.meshCount<1||s.priorMeshCount<1||s.maxMeshTriangles<1||s.maxMeshTriangles>s.triangles||
       s.reusedMeshes>Math.min(s.priorMeshCount,s.meshCount)||s.frameBuilds!==0||s.frameReuses!==1||s.planParses!==0)return false;
    if(chunked){if(s.maxMeshTriangles>budget||same&&(s.reusedMeshes!==s.meshCount||s.meshCount!==s.priorMeshCount))return false;}
    else if(s.meshCount!==1||s.reusedMeshes!==0||s.maxMeshTriangles!==s.triangles)return false;
    return collider?s.colliderTriangles===fullTriangles&&s.colliderReused===!same:s.colliderTriangles===0&&!s.colliderReused;
}
