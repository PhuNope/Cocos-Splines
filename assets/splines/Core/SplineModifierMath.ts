/** Keyed per-path modifiers. Progress is normalized ARC distance (0..1).
 * Pure math used by ObjectController and SplineModifiers; key arrays never mutate.
 */
export interface ModifierValues {
    offset:{x:number;y:number;z:number};
    scale:{x:number;y:number;z:number};
    width:number;speed:number;roll:number;
}
export interface ModifierPoint extends ModifierValues { progress:number }
export type ModifierInterpolation='linear'|'smooth';
const clamp=(n:number)=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
const finite=(n:number,f:number)=>Number.isFinite(n)?n:f;
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
export function createModifierValues():ModifierValues{
    return {offset:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},width:1,speed:1,roll:0};
}
interface KeyOrder {sorted:ReadonlyArray<ModifierPoint>;finiteProgress:boolean}
function orderKeys(keys:ReadonlyArray<ModifierPoint>):KeyOrder{
    const sorted=keys.slice().sort((a,b)=>a.progress-b.progress);
    return {sorted,finiteProgress:sorted.every(k=>Number.isFinite(k.progress))};
}
/** Cache only ordering, not values. Direct progress edits, key replacement,
 * insertion, deletion and array reordering invalidate stable tie order. */
export class ModifierKeyOrderCache{
    private source:ModifierPoint[]=[];
    private progress:number[]=[];
    private order:KeyOrder|null=null;
    public get rebuildCount():number{return this.rebuilds;}
    private rebuilds=0;
    public resolve(keys:ReadonlyArray<ModifierPoint>):KeyOrder{
        let same=!!this.order&&keys.length===this.source.length;
        if(same)for(let i=0;i<keys.length;i++){
            if(keys[i]!==this.source[i]||!Object.is(keys[i].progress,this.progress[i])){same=false;break;}
        }
        if(same)return this.order!;
        this.source=keys.slice();this.progress=keys.map(k=>k.progress);
        this.order=orderKeys(keys);this.rebuilds++;return this.order;
    }
}
function vectorInto(out:ModifierValues['offset'],a:ModifierValues['offset'],b:ModifierValues['offset'],d:number,u:number):void{
    out.x=lerp(finite(a?.x,d),finite(b?.x,d),u);
    out.y=lerp(finite(a?.y,d),finite(b?.y,d),u);
    out.z=lerp(finite(a?.z,d),finite(b?.z,d),u);
}
/** Binary lower bound preserves the old first matching interior key,
 * stable duplicate ordering and explicit first/last endpoint rules.
 * Nonfinite authored progress uses the legacy linear selection. */
export function evaluateOrderedModifier(order:KeyOrder,progress:number,interpolation:ModifierInterpolation='linear',
    out:ModifierValues=createModifierValues()):ModifierValues{
    const sorted=order.sorted;
    if(!sorted.length){
        out.offset.x=out.offset.y=out.offset.z=0;out.scale.x=out.scale.y=out.scale.z=1;
        out.width=out.speed=1;out.roll=0;return out;
    }
    const t=clamp(progress);
    let a=sorted[0],b=sorted[sorted.length-1];
    if(t<=a.progress)b=a;
    else if(t>=b.progress)a=b;
    else if(order.finiteProgress){
        let lo=1,hi=sorted.length-1;
        while(lo<hi){const mid=(lo+hi)>>>1;if(t<=sorted[mid].progress)hi=mid;else lo=mid+1;}
        a=sorted[lo-1];b=sorted[lo];
    }else for(let i=1;i<sorted.length;i++){if(t<=sorted[i].progress){a=sorted[i-1];b=sorted[i];break;}}
    const raw=b.progress>a.progress?clamp((t-a.progress)/(b.progress-a.progress)):0;
    const u=interpolation==='smooth'?raw*raw*(3-2*raw):raw;
    vectorInto(out.offset,a.offset,b.offset,0,u);
    vectorInto(out.scale,a.scale,b.scale,1,u);
    out.width=Math.max(.01,lerp(finite(a.width,1),finite(b.width,1),u));
    out.speed=Math.max(.01,lerp(finite(a.speed,1),finite(b.speed,1),u));
    out.roll=lerp(finite(a.roll,0),finite(b.roll,0),u);
    return out;
}
export function evaluateModifier(keys:ReadonlyArray<ModifierPoint>,progress:number,interpolation:ModifierInterpolation='linear'):ModifierValues{
    return evaluateOrderedModifier(orderKeys(keys),progress,interpolation);
}
