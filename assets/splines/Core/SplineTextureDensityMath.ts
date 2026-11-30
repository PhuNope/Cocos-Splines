/** CPU density texture: row-major normalized scalar samples, independent of Cocos.
 * Grid endpoints are at UV 0 and 1. Repeat wraps normalized coordinates before
 * interpolation (not GPU texel-center filtering); author matching seam edges.
 */
import {populationGate,type PopulationCandidate,type PopulationVector} from './SplinePopulationMath';
export interface PopulationDensityTexture{
    width:number;height:number;values:readonly number[];
    plane?:'xz'|'xy'|'yz';
    minU:number;maxU:number;minV:number;maxV:number;
    filter?:'nearest'|'bilinear';outside?:'reject'|'clamp'|'repeat';
    flipV?:boolean;invert?:boolean;
}
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const bound=(v:unknown,a:number,b:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const vector=(p:PopulationVector):boolean=>!!p&&bound(p.x,-1e7,1e7)&&bound(p.y,-1e7,1e7)&&bound(p.z,-1e7,1e7);
export function validateDensityTexture(t:unknown):asserts t is PopulationDensityTexture{
    if(!rec(t)||!Object.keys(t).every(k=>['width','height','values','plane','minU','maxU','minV','maxV','filter','outside','flipV','invert'].includes(k))||
        !bound(t.width,1,64)||!Number.isInteger(t.width)||!bound(t.height,1,64)||!Number.isInteger(t.height)||
        !Array.isArray(t.values)||t.values.length!==t.width*t.height||Array.from(t.values).some(v=>!bound(v,0,1))||
        !bound(t.minU,-1e7,1e7)||!bound(t.maxU,-1e7,1e7)||t.maxU-t.minU<.001||
        !bound(t.minV,-1e7,1e7)||!bound(t.maxV,-1e7,1e7)||t.maxV-t.minV<.001||
        (t.plane!==undefined&&!['xz','xy','yz'].includes(t.plane as string))||
        (t.filter!==undefined&&!['nearest','bilinear'].includes(t.filter as string))||
        (t.outside!==undefined&&!['reject','clamp','repeat'].includes(t.outside as string))||
        (t.flipV!==undefined&&typeof t.flipV!=='boolean')||(t.invert!==undefined&&typeof t.invert!=='boolean'))
        throw Error('Invalid density texture: 1–64 dimensions, normalized values and nondegenerate World UV bounds required.');
}
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
function sampleValidated(p:PopulationVector,t:PopulationDensityTexture):number{
    const plane=t.plane??'xz';
    let u=((plane==='yz'?p.y:p.x)-t.minU)/(t.maxU-t.minU),
        v=((plane==='xy'?p.y:p.z)-t.minV)/(t.maxV-t.minV);
    const outside=t.outside??'reject';
    if(outside==='reject'&&(u<0||u>1||v<0||v>1))return 0;
    if(outside==='repeat'){u=u-Math.floor(u);v=v-Math.floor(v);}
    else{u=clamp(u);v=clamp(v);}
    if(t.flipV)v=1-v;
    const x=u*(t.width-1),y=v*(t.height-1);
    let density:number;
    if(t.filter==='nearest')density=t.values[Math.round(y)*t.width+Math.round(x)];
    else{
        const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(t.width-1,x0+1),y1=Math.min(t.height-1,y0+1);
        const a=t.values[y0*t.width+x0],b=t.values[y0*t.width+x1],
            c=t.values[y1*t.width+x0],d=t.values[y1*t.width+x1];
        const top=a+(b-a)*(x-x0),bottom=c+(d-c)*(x-x0);
        density=top+(bottom-top)*(y-y0);
    }
    return clamp(t.invert?1-density:density);
}
export function textureDensityAt(p:PopulationVector,t:PopulationDensityTexture):number{
    validateDensityTexture(t);if(!vector(p))throw Error('Invalid density texture sample position.');
    return sampleValidated(p,t);
}
export function planTextureDensity(candidates:readonly PopulationCandidate[],t:PopulationDensityTexture,
    seed:number,onReject?:(index:number)=>void):number[]{
    validateDensityTexture(t);
    if(!Array.isArray(candidates)||candidates.length>2048||!Number.isInteger(seed)||Math.abs(seed)>2147483647)
        throw Error('Invalid texture density policy.');
    let last=-1;
    for(const p of candidates){
        if(!p||!Number.isInteger(p.index)||p.index<=last||p.index>2047||!bound(p.progress,0,1)||!vector(p.position))
            throw Error('Invalid texture density candidate.');
        last=p.index;
    }
    const kept:number[]=[];
    for(const p of candidates){
        if(populationGate(seed,p.index)<sampleValidated(p.position,t))kept.push(p.index);
        else onReject?.(p.index);
    }
    return kept;
}
