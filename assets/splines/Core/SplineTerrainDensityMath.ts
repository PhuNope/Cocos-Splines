/** Read-only per-evaluation Terrain CPU weights, mapped by global layer ID. */
import {populationGate,type PopulationCandidate,type PopulationVector} from './SplinePopulationMath';
export interface TerrainDensityLayer{layerId:number;density:number}
export interface TerrainDensityPolicy{layers:readonly TerrainDensityLayer[];defaultDensity:number;outsideDensity:number;seed:number}
export interface TerrainWeightSource{
    width:number;depth:number;blocksX:number;blocksZ:number;weightMapSize:number;
    layersAtBlock:(x:number,z:number)=>readonly number[];
    weightAt:(x:number,z:number)=>{x:number;y:number;z:number;w:number};
    worldToLocal:(point:PopulationVector)=>PopulationVector;
}
export type TerrainDensitySampler=(point:PopulationVector,policy:TerrainDensityPolicy)=>number;
const bound=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
const integer=(x:unknown,a:number,b:number):x is number=>bound(x,a,b)&&Number.isInteger(x);
const vec=(v:PopulationVector)=>!!v&&[v.x,v.y,v.z].every(x=>bound(x,-1e7,1e7));
export function validateTerrainDensityLayers(raw:unknown):asserts raw is TerrainDensityLayer[]{
    if(!Array.isArray(raw)||raw.length>256)throw Error('Terrain density supports up to 256 layer IDs.');
    const seen=new Set<number>();
    for(const item of raw){
        if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).some(k=>k!=='layerId'&&k!=='density')||
            !integer(item.layerId,0,255)||!bound(item.density,0,1)||seen.has(item.layerId))
            throw Error('Invalid or duplicate terrain density layer ID.');
        seen.add(item.layerId);
    }
}
export function validateTerrainDensityPolicy(p:TerrainDensityPolicy):void{
    validateTerrainDensityLayers(p.layers);
    if(!bound(p.defaultDensity,0,1)||!bound(p.outsideDensity,0,1)||!integer(p.seed,-2147483647,2147483647))
        throw Error('Invalid terrain density policy.');
}
export function createTerrainDensitySampler(source:TerrainWeightSource):TerrainDensitySampler{
    const {width,depth,blocksX,blocksZ,weightMapSize:n}=source;
    if(!bound(width,.001,1e7)||!bound(depth,.001,1e7)||!integer(blocksX,1,4096)||!integer(blocksZ,1,4096)||
        !integer(n,1,4096)||typeof source.layersAtBlock!=='function'||typeof source.weightAt!=='function'||typeof source.worldToLocal!=='function')
        throw Error('Invalid Terrain weight source dimensions or API.');
    const sx=width/blocksX,sz=depth/blocksZ;
    const blockCache=new Map<number,readonly number[]>();
    return (point,policy)=>{
        const local=source.worldToLocal(point);
        if(!vec(local))throw Error('Invalid Terrain local sample position.');
        if(local.x<0||local.z<0||local.x>width||local.z>depth)return policy.outsideDensity;
        const bx=Math.min(blocksX-1,Math.floor(local.x/sx)),bz=Math.min(blocksZ-1,Math.floor(local.z/sz)),key=bz*blocksX+bx;
        let ids=blockCache.get(key);
        if(!ids){
            const raw=source.layersAtBlock(bx,bz);
            if(!Array.isArray(raw)||raw.length!==4||Array.from(raw).some(id=>!integer(id,-1,255)))throw Error('Invalid Terrain block layer IDs.');
            ids=raw.slice();blockCache.set(key,ids);
        }
        const active=ids.filter(id=>id>=0);
        const density=(id:number)=>policy.layers.find(l=>l.layerId===id)?.density??policy.defaultDensity;
        if(!active.length)return policy.defaultDensity;
        if(active.length===1)return density(active[0]);
        const u=Math.max(0,Math.min(n-1,(local.x/sx-bx)*(n-1)));
        const v=Math.max(0,Math.min(n-1,(local.z/sz-bz)*(n-1)));
        const x0=Math.floor(u),z0=Math.floor(v),x1=Math.min(n-1,x0+1),z1=Math.min(n-1,z0+1);
        const densities=ids.map(id=>density(id));
        const read=(x:number,z:number)=>{
            const w=source.weightAt(bx*n+x,bz*n+z);
            if(!w||![w.x,w.y,w.z,w.w].every(x=>bound(x,0,1)))throw Error('Invalid Terrain weight sample.');
            const a=[w.x,w.y,w.z,w.w];let sum=0,total=0;
            for(let i=0;i<4;i++)if(ids![i]>=0){sum+=a[i]*densities[i];total+=a[i];}
            return [sum,total];
        };
        // At the last texel or on a one-texel map, neighboring coordinates
        // collapse. Reuse the same sample within this call (never across paint edits).
        const a=read(x0,z0),b=x1===x0?a:read(x1,z0);
        const c=z1===z0?a:read(x0,z1),d=z1===z0?b:x1===x0?c:read(x1,z1);
        const mix=(i:number)=>{const top=a[i]+(b[i]-a[i])*(u-x0),bottom=c[i]+(d[i]-c[i])*(u-x0);return top+(bottom-top)*(v-z0);};
        const total=mix(1);
        if(total<=1e-10)throw Error('Terrain active blend weights are zero.');
        return Math.max(0,Math.min(1,mix(0)/total));
    };
}
export function planTerrainDensity(candidates:readonly PopulationCandidate[],sampler:TerrainDensitySampler,policy:TerrainDensityPolicy,onReject?:(index:number)=>void):number[]{
    validateTerrainDensityPolicy(policy);
    if(!Array.isArray(candidates)||candidates.length>2048||typeof sampler!=='function')throw Error('Invalid terrain density input.');
    let last=-1;
    for(const p of candidates){
        if(!p||!integer(p.index,0,2047)||p.index<=last||!bound(p.progress,0,1)||!vec(p.position))throw Error('Invalid terrain density candidate.');
        last=p.index;
    }
    const probabilities=candidates.map(p=>sampler(p.position,policy));
    if(probabilities.some(p=>!bound(p,0,1)))throw Error('Invalid terrain density probability.');
    const kept:number[]=[];
    for(let i=0;i<candidates.length;i++){
        const index=candidates[i].index;
        if(populationGate(policy.seed,index)<probabilities[i])kept.push(index);else onReject?.(index);
    }
    return kept;
}
