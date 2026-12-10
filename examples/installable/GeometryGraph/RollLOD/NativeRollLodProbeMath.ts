/** Pure fixed-distance schedule and CPU mesh evidence checks. */
export const ROLL_LOD_STEPS=[
    {distance:10.5,from:0,to:0},{distance:12,from:0,to:1},
    {distance:9.5,from:1,to:1},{distance:8,from:1,to:0},
    {distance:25,from:0,to:1},{distance:42,from:1,to:1},
    {distance:45,from:1,to:2},{distance:38,from:2,to:2},
    {distance:35,from:2,to:1},{distance:8,from:1,to:0},
    {distance:70,from:0,to:2},{distance:0,from:2,to:0},
] as const;
export interface ProbeMesh{positions:number[];normals:number[];uvs:number[];indices:number[]}
export interface ProbeCounts{vertices:number;indices:number;triangles:number}
export function probeCounts(m:ProbeMesh):ProbeCounts{
    const vertices=m.positions.length/3,indices=m.indices.length;
    if(!Number.isInteger(vertices)||vertices<4||vertices>65536||indices<3||indices>393216||indices%3!==0||
       m.normals.length!==m.positions.length||m.uvs.length!==vertices*2||
       [m.positions,m.normals,m.uvs].some(a=>a.some(v=>!Number.isFinite(v)))||
       m.indices.some(v=>!Number.isInteger(v)||v<0||v>=vertices))throw Error('Invalid Roll LOD CPU mesh streams.');
    return {vertices,indices,triangles:indices/3};
}
export function sameProbeCounts(a:ProbeCounts,b:ProbeCounts):boolean{
    return a.vertices===b.vertices&&a.indices===b.indices&&a.triangles===b.triangles;
}
export function sameProbeMesh(a:ProbeMesh,b:ProbeMesh):boolean{
    return (['positions','normals','uvs','indices'] as const).every(k=>a[k].length===b[k].length&&a[k].every((v,i)=>v===b[k][i]));
}
/** Exact represented position+UV tuple membership, including duplicated
 * seam vertices. This checks retained sample data, not triangle interiors. */
export function retainedUvPositions(full:ProbeMesh,actual:ProbeMesh):boolean{
    const key=(m:ProbeMesh,i:number)=>[m.positions[3*i],m.positions[3*i+1],m.positions[3*i+2],m.uvs[2*i],m.uvs[2*i+1]].join(',');
    const tuples=new Set(Array.from({length:full.positions.length/3},(_,i)=>key(full,i)));
    return Array.from({length:actual.positions.length/3},(_,i)=>key(actual,i)).every(k=>tuples.has(k));
}
/** Closed static rectangular Extrude uses two vertices per band per ring. */
export function closedProbeSeam(m:ProbeMesh,rings:number,bands:number):number{
    if(!Number.isInteger(rings)||rings<4||!Number.isInteger(bands)||bands<1||bands>128||
       m.positions.length!==rings*bands*6||m.normals.length!==m.positions.length)throw Error('Unexpected closed Extrude ring layout.');
    let max=0;
    for(let band=0;band<bands;band++)for(let side=0;side<2;side++){
        const a=(band*rings*2+side)*3,b=a+(rings-1)*6;
        for(let k=0;k<3;k++)max=Math.max(max,Math.abs(m.positions[a+k]-m.positions[b+k]),Math.abs(m.normals[a+k]-m.normals[b+k]));
    }
    if(!Number.isFinite(max))throw Error('Invalid closed seam.');
    return max;
}
export interface RollLodObservation{
    from:number;to:number;counts:ProbeCounts;meshReused:boolean;colliderReused:boolean;
    fullBakeUnchanged:boolean;retainedUv:boolean;fullRestored:boolean;seamError:number;
    frameBuilds:number;
}
export function matchesRollLodStep(index:number,row:RollLodObservation,expected:ProbeCounts):boolean{
    const step=ROLL_LOD_STEPS[index];
    return !!step&&row.from===step.from&&row.to===step.to&&sameProbeCounts(row.counts,expected)&&
        row.meshReused===(step.from===step.to)&&row.colliderReused===true&&
        row.fullBakeUnchanged===true&&row.retainedUv===true&&
        (step.to!==0||row.fullRestored===true)&&Number.isFinite(row.seamError)&&row.seamError>=0&&row.seamError<=1e-6&&row.frameBuilds===0;
}
