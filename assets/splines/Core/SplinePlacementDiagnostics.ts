/**
 * Pure, read-only diagnostic attribution for the exact population pipeline.
 * Every stage is a stable, ordered subset of its input. Positions on a rejected
 * marker are those at the latest completed stage (surface output if present).
 */
import type {PopulationCandidate,PopulationRejectReason,PopulationVector} from './SplinePopulationMath';
export type PlacementReason='accepted'|'surface'|'collider'|'peer'|PopulationRejectReason;
export interface PlacementDiagnostic {
    index:number;
    progress:number;
    position:PopulationVector;
    radius:number;
    reason:PlacementReason;
}
export interface PlacementDiagnosticStages {
    planned:ReadonlyArray<PopulationCandidate>;
    projected:ReadonlyArray<PopulationCandidate>;
    obstacle:ReadonlyArray<PopulationCandidate>;
    peers:ReadonlyArray<PopulationCandidate>;
    accepted:ReadonlyArray<number>;
    finalRejections:ReadonlyArray<{index:number;reason:PopulationRejectReason}>;
    radii?:ReadonlyMap<number,number>;
    defaultRadius:number;
}
const finite=(v:number)=>typeof v==='number'&&Number.isFinite(v);
const point=(p:PopulationVector)=>!!p&&[p.x,p.y,p.z].every(x=>finite(x)&&Math.abs(x)<=1e7);
/** Validate ordered subset relationships; malformed snapshots must not paint
 * misleading reasons in the Editor. Never change the input objects or arrays.
 */
export function attributePlacementDiagnostics(stages:PlacementDiagnosticStages):PlacementDiagnostic[]{
    if(!stages||!finite(stages.defaultRadius)||stages.defaultRadius<0||stages.defaultRadius>100)
        throw Error('Invalid Placement diagnostic radius.');
    const arrays=[stages.planned,stages.projected,stages.obstacle,stages.peers];
    if(arrays.some(list=>!Array.isArray(list)||list.length>2048)||
       !Array.isArray(stages.accepted)||stages.accepted.length>2048||
       !Array.isArray(stages.finalRejections)||stages.finalRejections.length>2048)
        throw Error('Invalid Placement diagnostic candidate bounds.');
    let previous=new Map<number,PopulationCandidate>();
    for(let k=0;k<arrays.length;k++){
        const current=new Map<number,PopulationCandidate>();
        let last=-1;
        for(const c of arrays[k]){
            if(!c||!Number.isInteger(c.index)||c.index<=last||c.index>2047||
                !finite(c.progress)||c.progress<0||c.progress>1||!point(c.position)||
                (k>0&&!previous.has(c.index)))
                throw Error('Invalid ordered diagnostic candidate stage.');
            current.set(c.index,c);last=c.index;
        }
        previous=current;
    }
    const peerKeys=new Set(stages.peers.map(c=>c.index));
    const accepted=new Set<number>();
    for(const i of stages.accepted){
        if(!Number.isInteger(i)||!peerKeys.has(i)||accepted.has(i))
            throw Error('Invalid accepted placement candidate.');
        accepted.add(i);
    }
    const finalReasons=new Map<number,PopulationRejectReason>();
    for(const item of stages.finalRejections){
        if(!item||!peerKeys.has(item.index)||accepted.has(item.index)||
            finalReasons.has(item.index)||
            !['exclusion','density','spacing'].includes(item.reason))
            throw Error('Invalid final rejection classification.');
        finalReasons.set(item.index,item.reason);
    }
    if(accepted.size+finalReasons.size!==peerKeys.size)
        throw Error('Final placement attribution is incomplete.');
    const projected=new Map(stages.projected.map(c=>[c.index,c]));
    const obstacle=new Set(stages.obstacle.map(c=>c.index));
    const peers=new Set(stages.peers.map(c=>c.index));
    const results:PlacementDiagnostic[]=[];
    for(const candidate of stages.planned){
        const proj=projected.get(candidate.index);
        const radius=stages.radii?.get(candidate.index)??stages.defaultRadius;
        if(!finite(radius)||radius<0||radius>100)
            throw Error('Invalid diagnostic candidate radius.');
        const reason:PlacementReason=!proj?'surface':
            !obstacle.has(candidate.index)?'collider':
            !peers.has(candidate.index)?'peer':
            accepted.has(candidate.index)?'accepted':
            finalReasons.get(candidate.index)!;
        if(!reason)throw Error('Unknown placement rejection.');
        const position=proj?.position??candidate.position;
        results.push({index:candidate.index,progress:candidate.progress,
            position:{x:position.x,y:position.y,z:position.z},radius,reason});
    }
    return results;
}
export const PLACEMENT_REASONS:ReadonlyArray<PlacementReason>=
    ['accepted','surface','collider','peer','exclusion','density','spacing'];

/** Candidate-flow counts. Source path is omitted; distribution input is 0. */
export interface PopulationGraphStageSummary {id:string;type:string;input:number;output:number;rejected:number;examples:number[]}
export interface PlacementSummary {
    total:number;
    accepted:number;
    rejected:number;
    byReason:Record<PlacementReason,number>;
    /** At most three original candidate indexes per rejection reason. */
    examples:Record<Exclude<PlacementReason,'accepted'>,number[]>;
    graphStages?:PopulationGraphStageSummary[];
    /** Accepted placements grouped by original authored zero-based Prefab slot. */
    prefabVariants?:PrefabVariantSummary[];
}
export interface PrefabVariantSummary {slot:number;accepted:number}
/** Sparse accepted-only histogram; never infer variants for rejected candidates.
 * The assignment list must describe exactly the accepted diagnostic indexes.
 */
export function summarizePrefabVariants(items:ReadonlyArray<PlacementDiagnostic>,
    assignments:ReadonlyArray<{index:number;prefabSlot:number}>):PrefabVariantSummary[]{
    return collectPrefabVariants(items,assignments);
}
/** Shared validation/histogram. Reports collect the row-slot lookup during
 * the same assignment pass; summary-only callers do not allocate that map. */
function collectPrefabVariants(items:ReadonlyArray<PlacementDiagnostic>,
    assignments:ReadonlyArray<{index:number;prefabSlot:number}>,
    slots?:Map<number,number>):PrefabVariantSummary[]{
    if(!Array.isArray(items)||items.length>2048||!Array.isArray(assignments)||assignments.length>2048)
        throw Error('Invalid Prefab variant summary bounds.');
    const accepted=new Set<number>();
    // Match Array.filter's sparse-array behavior for standalone callers.
    for(let i=0;i<items.length;i++)if(i in items&&items[i].reason==='accepted')accepted.add(items[i].index);
    const bySlot=new Map<number,number>();
    for(const item of assignments){
        if(!item||!accepted.delete(item.index)||!Number.isSafeInteger(item.prefabSlot)||item.prefabSlot<0)
            throw Error('Invalid accepted Prefab variant assignment.');
        bySlot.set(item.prefabSlot,(bySlot.get(item.prefabSlot)??0)+1);
        slots?.set(item.index,item.prefabSlot);
    }
    if(accepted.size)throw Error('Incomplete accepted Prefab variant assignments.');
    return Array.from(bySlot,([slot,accepted])=>({slot,accepted})).sort((a,b)=>a.slot-b.slot);
}
/** Exact totals for all preflight candidates, NOT the sampled Gizmo markers.
 * Validates reason/index contracts before returning a compact, serializable
 * read-only snapshot suitable for the Editor IPC bridge.
 */
export function summarizePlacementDiagnostics(
    items:ReadonlyArray<PlacementDiagnostic>
):PlacementSummary {
    if(!Array.isArray(items)||items.length>2048)
        throw Error('Placement summary supports up to 2048 candidates.');
    const counts:Record<PlacementReason,number>={
        accepted:0,surface:0,collider:0,peer:0,exclusion:0,density:0,spacing:0,
    };
    const examples:PlacementSummary['examples']={
        surface:[],collider:[],peer:[],exclusion:[],density:[],spacing:[],
    };
    let last=-1;
    for(const entry of items){
        const item:PlacementDiagnostic=entry;
        if(!item||!Number.isInteger(item.index)||item.index<=last||item.index>2047||
            !finite(item.progress)||item.progress<0||item.progress>1||
            !point(item.position)||!finite(item.radius)||item.radius<0||
            item.radius>100||!PLACEMENT_REASONS.includes(item.reason))
            throw Error('Invalid placement summary item or order.');
        last=item.index;
        counts[item.reason]++;
        if(item.reason!=='accepted'&&examples[item.reason].length<3)
            examples[item.reason].push(item.index);
    }
    const accepted=counts.accepted;
    return {total:items.length,accepted,rejected:items.length-accepted,
        byReason:counts,examples};
}
export interface PlacementReportRow extends PlacementDiagnostic {prefabSlot:number|null}
export interface PlacementReport {summary:PlacementSummary;rows:PlacementReportRow[]}
/** One validated, detached snapshot of the complete placement trace. */
export function createPlacementReport(items:ReadonlyArray<PlacementDiagnostic>,
    assignments:ReadonlyArray<{index:number;prefabSlot:number}>,graphStages?:PopulationGraphStageSummary[]):PlacementReport {
    const summary=summarizePlacementDiagnostics(items);
    const slots=new Map<number,number>();
    summary.prefabVariants=collectPrefabVariants(items,assignments,slots);
    if(graphStages!==undefined)summary.graphStages=graphStages.map(s=>({...s,examples:s.examples.slice()}));
    return {summary,rows:items.map(d=>({index:d.index,progress:d.progress,
        position:{x:d.position.x,y:d.position.y,z:d.position.z},radius:d.radius,reason:d.reason,
        prefabSlot:slots.get(d.index)??null}))};
}
/** Preview has at most N markers with representation across reason classes.
 * Never drops a complete reason class when N >= the number of present classes.
 */
export function samplePlacementMarkers(items:ReadonlyArray<PlacementDiagnostic>,limit:number):
    PlacementDiagnostic[] {
    if(!Array.isArray(items)||items.length>2048||
       !Number.isInteger(limit)||limit<1||limit>256)
        throw Error('Invalid Placement marker sample limit.');
    if(items.length<=limit)return items.slice();
    const chosen=new Set<number>(),covered=new Set<PlacementReason>();
    for(let i=0;i<items.length&&chosen.size<limit;i++){
        if(!covered.has(items[i].reason)){
            chosen.add(i);
            covered.add(items[i].reason);
        }
    }
    const remaining=limit-chosen.size,step=items.length/Math.max(1,remaining);
    for(let i=0;i<remaining;i++)chosen.add(Math.min(items.length-1,Math.floor((i+.5)*step)));
    for(let i=0;i<items.length&&chosen.size<limit;i++)chosen.add(i);
    return [...chosen].sort((a,b)=>a-b).slice(0,limit).map(i=>items[i]);
}
