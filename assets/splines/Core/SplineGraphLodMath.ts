/** Runtime visual LOD for sampled paths. Full-resolution context remains
 * authoritative for bake and collision. No vertex decimation or resampling
 * of spline assets, and no engine dependencies in the pure policy.
 */
import type {GeometryGraphSplineSource,GeometryGraphNode} from './SplineGeometryGraph';
import type {V3} from './SplineRoadMath';
export type GraphLodLevel=0|1|2;
export function selectGraphLod(distance:number,near:number,far:number,previous:GraphLodLevel):GraphLodLevel{
    if(!Number.isFinite(distance)||distance<0||!Number.isFinite(near)||!Number.isFinite(far)||
       near<1||far<near*1.25||far>100000)
        throw Error('Graph LOD requires finite distances: near >= 1, far >= 1.25 * near, far <= 100000.');
    let level=previous;
    // Hysteresis: ten percent either side of each boundary.
    while(level<2&&distance>=(level===0?near:far)*1.1)level=(level+1) as GraphLodLevel;
    while(level>0&&distance<(level===1?near:far)*.9)level=(level-1) as GraphLodLevel;
    return level;
}
export function reduceGraphLodSource(source:GeometryGraphSplineSource,level:GraphLodLevel):GeometryGraphSplineSource{
    if(level===0)return source;
    const frames=source.frames,segments=frames.length-1;
    const minimum=source.closed?4:2;
    const count=Math.min(segments,Math.max(minimum,Math.ceil(segments/(level===1?2:4))));
    if(count===segments)return source;
    // Select original frames instead of altering their position/basis or arc
    // distance. Preserve open endpoints and duplicate closed seam frame.
    const reduced=Array.from({length:count+1},(_,i)=>frames[Math.round(i*segments/count)]);
    return {frames:reduced,closed:source.closed,revision:source.revision+'|visualLOD:'+level};
}
export function graphLodPathDistance(camera:V3,sources:ReadonlyArray<GeometryGraphSplineSource>,
    toWorld:(p:V3)=>V3):number{
    let best=Infinity;
    if(![camera.x,camera.y,camera.z].every(Number.isFinite))return Infinity;
    for(const source of sources){
        if(source.frames.length<2)continue;
        let a=toWorld(source.frames[0].position);
        for(let i=1;i<source.frames.length;i++){
            const b=toWorld(source.frames[i].position),dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
            const x=camera.x-a.x,y=camera.y-a.y,z=camera.z-a.z;
            const denominator=dx*dx+dy*dy+dz*dz;
            const t=denominator>0?Math.max(0,Math.min(1,(x*dx+y*dy+z*dz)/denominator)):0;
            best=Math.min(best,Math.hypot(x-t*dx,y-t*dy,z-t*dz));a=b;
        }
    }
    return best;
}
/** Conservative allowlist: path operations that can change their semantics
 * when sample density changes (e.g. Conform, Noise, Clip, Resample, Merge
 * Path, Mesh Deform) stay at full resolution in this first LOD slice.
 * Transform is intentionally excluded even with Adaptive Roll: reducing the
 * source first changes the sampled centerline/basis before refinement. */
const SUPPORTED=new Set(['spline','offset','width','reverse','ribbon','tube','extrude','mergeMesh','output']);
export function supportsGraphLod(nodes:ReadonlyArray<{type:string}>):boolean{
    return nodes.every(n=>SUPPORTED.has(n.type));
}

/** Separate conservative strategy. Unlike source LOD, roll-aware LOD must
 * evaluate the full-resolution path first and reduce at the mesh boundary.
 * At least one generator must have exactly one varying adaptive Transform.
 * Ordinary branches may use the legacy simple path operations, but their
 * subset is selected at the generator boundary, never on a shared source. Full-path Clip, Preserve Rings
 * and nonvarying Transform can run before or after it. A terminal chain
 * of authored Reduce Roll Rings is allowed only with limits no looser than
 * implicit defaults. Other path changes after a reducer, uniform
 * resampling and external geometry remain excluded. Keyed profiles are
 * allowed only on adaptive branches without authored reduction history.
 * Accept compiled nodes; dependency lookup does not depend on array order. */
export function supportsRollAwareGraphLod(nodes:ReadonlyArray<GeometryGraphNode>):boolean{
    const pathOps=new Set(['offset','width','reverse']);
    const generators=new Set(['ribbon','tube','extrude']);
    const map=new Map(nodes.map(n=>[n.id,n]));
    const varying=(n:GeometryGraphNode)=>n.type==='transform'&&
        (n.frameRollKeys?n.frameRollKeys.some(k=>k.degrees!==n.frameRollKeys![0].degrees):(n.frameTwist??0)!==0);
    const adaptive=(n:GeometryGraphNode)=>varying(n)&&n.frameRollSampling===1;
    const within=(v:number|undefined,max:number)=>v===undefined||Number.isFinite(v)&&v>=0&&v<=max;
    const authoredReducer=(n:GeometryGraphNode)=>n.type==='resample'&&n.resampleMode===2&&
        within(n.resamplePositionTolerance,.01)&&within(n.resampleDirectionTolerance,2)&&
        within(n.resampleMagnitudeTolerance,.01)&&within(n.resampleWidthTolerance,.005);
    const safePath=(n:GeometryGraphNode)=>pathOps.has(n.type)||n.type==='clip'||
        n.type==='resample'&&n.resampleMode===1||n.type==='transform'&&!varying(n);
    if(map.size!==nodes.length||!nodes.every(n=>n.type==='spline'||safePath(n)||adaptive(n)||authoredReducer(n)||
        generators.has(n.type)||n.type==='mergeMesh'||n.type==='output'))return false;
    const meshes=nodes.filter(n=>generators.has(n.type));
    if(!meshes.length)return false;
    let protectedGenerators=0;
    const eligible=meshes.every(n=>{
        const keyed=n.type==='extrude'&&n.profileKeys!==undefined;
        if(n.type==='extrude'&&!keyed&&(n.profileInterpolation??0)!==0)return false;
        let input=n.input,rolls=0,ordinary=!keyed,terminal=true;
        const visited=new Set<string>();
        while(input!==undefined){
            if(visited.has(input))return false;
            visited.add(input);
            const p=map.get(input);if(!p)return false;
            if(p.type==='spline'){
                if(rolls===1){protectedGenerators++;return true;}
                return ordinary;
            }
            if(authoredReducer(p)){
                // Walking backwards: only a contiguous suffix directly
                // upstream of the generator may have authored reductions.
                if(keyed||!terminal||rolls!==0)return false;
                ordinary=false;
            }else{
                terminal=false;
                if(adaptive(p)){if(++rolls>1)return false;}
                else if(!safePath(p))return false;
                else if(!pathOps.has(p.type))ordinary=false;
            }
            input=p.input;
        }
        return false;
    });
    return eligible&&protectedGenerators>0;
}
