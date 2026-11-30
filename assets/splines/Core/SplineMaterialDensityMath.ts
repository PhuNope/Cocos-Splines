/** Static, double-sided vertical mesh queries. Reuse immutable proximity BVHs,
 * but classify the nearest actual triangle by its primitive/material slot. */
import {populationGate,type PopulationCandidate,type PopulationVector} from './SplinePopulationMath';
import type {ProximityTriangleMesh} from './SplineProximityMesh';
export interface MaterialDensityPolicy{densities:readonly number[];rayHeight:number;rayDepth:number;outsideDensity:number;seed:number}
export interface MaterialDensitySource{slotCount:number;hit:(point:PopulationVector,height:number,depth:number)=>number|null}
const bound=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
export function validateMaterialDensity(p:MaterialDensityPolicy,slots?:number):void{
    if(!Array.isArray(p.densities)||p.densities.length<1||p.densities.length>16||
       Array.from(p.densities).some(x=>!bound(x,0,1))||(slots!==undefined&&p.densities.length!==slots)||
       !bound(p.rayHeight,0,10000)||!bound(p.rayDepth,0,10000)||p.rayHeight+p.rayDepth<=1e-6||
       !bound(p.outsideDensity,0,1)||!Number.isInteger(p.seed)||Math.abs(p.seed)>2147483647)
        throw Error('Invalid material density policy or submesh slot count.');
}
export function createMaterialDensitySource(meshes:readonly ProximityTriangleMesh[]):MaterialDensitySource{
    if(!Array.isArray(meshes)||meshes.length<1||meshes.length>16||
       Array.from(meshes).some(m=>!m?.root)||meshes.reduce((n,m)=>n+m.triangleCount,0)>16384)
        throw Error('Invalid material mesh sources (max 16 submeshes, 16384 triangles).');
    const fields=meshes.slice();
    return {slotCount:fields.length,hit(p,height,depth){
        if(!p||![p.x,p.y,p.z].every(x=>bound(x,-1e6,1e6))||!bound(height,0,10000)||!bound(depth,0,10000)||height+depth<=1e-6)
            throw Error('Invalid material density ray.');
        const top=p.y+height,bottom=p.y-depth;
        let best=bottom,slot:number|null=null;
        for(let s=0;s<fields.length;s++){
            const stack=[fields[s].root];
            while(stack.length){
                const n=stack.pop()!;
                if(p.x<n.min.x||p.x>n.max.x||p.z<n.min.z||p.z>n.max.z||n.min.y>top||n.max.y<best)continue;
                if(n.triangles){
                    for(const t of n.triangles){
                        if(p.x<t.min.x||p.x>t.max.x||p.z<t.min.z||p.z>t.max.z||t.min.y>top||t.max.y<best)continue;
                        const ux=t.b.x-t.a.x,uz=t.b.z-t.a.z,vx=t.c.x-t.a.x,vz=t.c.z-t.a.z;
                        const det=ux*vz-uz*vx;
                        if(det===0)continue; // Vertical/degenerate projected triangle.
                        const dx=p.x-t.a.x,dz=p.z-t.a.z;
                        const u=(dx*vz-dz*vx)/det,v=(ux*dz-uz*dx)/det;
                        if(u<0||v<0||u+v>1)continue;
                        const y=t.a.y+u*(t.b.y-t.a.y)+v*(t.c.y-t.a.y);
                        if(!Number.isFinite(y)||y>top||y<bottom)continue;
                        if(slot===null||y>best){slot=s;best=y;}
                    }
                }else{if(n.left)stack.push(n.left);if(n.right)stack.push(n.right);}
            }
        }
        return slot;
    }};
}
export function planMaterialDensity(candidates:readonly PopulationCandidate[],source:MaterialDensitySource,p:MaterialDensityPolicy,onReject?:(index:number)=>void):number[]{
    if(!source||!Number.isInteger(source.slotCount)||source.slotCount<1||source.slotCount>16||
       typeof source.hit!=='function'||!Array.isArray(candidates)||candidates.length>2048)throw Error('Invalid material density input.');
    validateMaterialDensity(p,source.slotCount);
    // Validate the entire batch before invoking any external mesh query.
    let last=-1;
    for(const c of candidates){
        if(!c||!Number.isInteger(c.index)||c.index<=last||c.index>2047||!bound(c.progress,0,1)||
           !c.position||![c.position.x,c.position.y,c.position.z].every(x=>bound(x,-1e6,1e6)))throw Error('Invalid material density candidate.');
        last=c.index;
    }
    const values=candidates.map(c=>{
        const slot=source.hit(c.position,p.rayHeight,p.rayDepth);
        if(slot===null)return p.outsideDensity;
        if(!Number.isInteger(slot)||slot<0||slot>=source.slotCount)throw Error('Invalid material density hit slot.');
        return p.densities[slot];
    });
    const kept:number[]=[];
    for(let i=0;i<candidates.length;i++){
        const index=candidates[i].index;
        if(populationGate(p.seed,index)<values[i])kept.push(index);else onReject?.(index);
    }
    return kept;
}
