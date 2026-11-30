/** Bounded, data-only world-space density regions. No engine or physics dependency. */
import {populationGate,type PopulationCandidate,type PopulationVector} from './SplinePopulationMath';
interface RegionBase{center:PopulationVector;density:number;falloff?:number}
export type PopulationDensityRegion=(RegionBase&{shape:'sphere';radius:number})|
    (RegionBase&{shape:'box';halfExtents:PopulationVector});
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const bounded=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const keys=(v:Record<string,unknown>,allowed:string[])=>Object.keys(v).every(k=>allowed.includes(k));
const vector=(v:unknown,min:number,max:number):v is PopulationVector=>rec(v)&&keys(v,['x','y','z'])&&
    ['x','y','z'].every(k=>bounded(v[k],min,max));
export function validateDensityRegions(raw:unknown):asserts raw is PopulationDensityRegion[]{
    if(!Array.isArray(raw)||raw.length>64)throw Error('Spatial density supports up to 64 regions.');
    for(const region of raw){
        if(!rec(region)||!vector(region.center,-1e7,1e7)||!bounded(region.density,0,1)||
            (region.falloff!==undefined&&!bounded(region.falloff,0,10000)))
            throw Error('Invalid spatial density region.');
        const common=['shape','center','density','falloff'];
        if(region.shape==='sphere'){
            if(!keys(region,[...common,'radius'])||!bounded(region.radius,.001,10000))
                throw Error('Invalid spatial density sphere.');
        }else if(region.shape==='box'){
            if(!keys(region,[...common,'halfExtents'])||!vector(region.halfExtents,.001,10000))
                throw Error('Invalid spatial density box.');
        }else throw Error('Unsupported spatial density shape.');
    }
}
/** Inside/on the core boundary, weight=1. Outside, smoothstep over a world-unit
 * falloff shell. Zero falloff gives an inclusive hard boundary. Ordered layers
 * blend over the previous density; later full-weight regions override earlier. */
function sampleValidated(point:PopulationVector,regions:readonly PopulationDensityRegion[],base:number):number{
    let density=base;
    for(const region of regions){
        const x=Math.abs(point.x-region.center.x),y=Math.abs(point.y-region.center.y),z=Math.abs(point.z-region.center.z);
        const distance=region.shape==='sphere'?Math.max(0,Math.hypot(x,y,z)-region.radius):
            Math.hypot(Math.max(0,x-region.halfExtents.x),Math.max(0,y-region.halfExtents.y),Math.max(0,z-region.halfExtents.z));
        if(distance===0){density=region.density;continue;}
        const falloff=region.falloff??0;
        if(distance>=falloff)continue;
        const t=1-distance/falloff,w=t*t*(3-2*t);
        density+=(region.density-density)*w;
    }
    return Math.min(1,Math.max(0,density));
}
export function spatialDensityAt(point:PopulationVector,regions:readonly PopulationDensityRegion[],base=1):number{
    validateDensityRegions(regions);
    if(!vector(point,-1e7,1e7)||!bounded(base,0,1))throw Error('Invalid spatial density sample.');
    return sampleValidated(point,regions,base);
}
/** Validate all inputs before filtering. Candidate identity and order unchanged. */
export function planSpatialDensity(candidates:readonly PopulationCandidate[],regions:readonly PopulationDensityRegion[],
    base:number,seed:number,onReject?:(index:number)=>void):number[]{
    validateDensityRegions(regions);
    if(!bounded(base,0,1)||!Number.isInteger(seed)||Math.abs(seed)>2147483647||
        !Array.isArray(candidates)||candidates.length>2048)throw Error('Invalid spatial density policy.');
    let previous=-1;
    for(const c of candidates){
        if(!c||!Number.isInteger(c.index)||c.index<=previous||c.index>2047||
            !bounded(c.progress,0,1)||!vector(c.position,-1e7,1e7))throw Error('Invalid spatial density candidate.');
        previous=c.index;
    }
    const kept:number[]=[];
    for(const c of candidates){
        const probability=sampleValidated(c.position,regions,base);
        if(populationGate(seed,c.index)<probability)kept.push(c.index);
        else onReject?.(c.index);
    }
    return kept;
}
