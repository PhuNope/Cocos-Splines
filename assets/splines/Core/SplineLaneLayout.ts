/** Explicit lane layout in the spline's rotated frame X-axis.
 * This shifts actual follower world positions, not the road mesh or lane ID.
 * No implicit lane setting is applied to existing scenes.
 */
export interface LaneLayout {
    enabled:boolean;
    laneId:number;
    laneCount:number;
    laneWidth:number;
}
export function laneLateralOffset(layout:LaneLayout):number{
    if(!layout.enabled)return 0;
    const {laneId,laneCount,laneWidth}=layout;
    if(!Number.isInteger(laneCount)||laneCount<1||laneCount>32||
       !Number.isInteger(laneId)||laneId<0||laneId>=laneCount||
       !Number.isFinite(laneWidth)||laneWidth<=0||laneWidth>100)
        throw Error('Invalid spline physical lane layout.');
    // Lane 0 is -frame-X; lane N-1 is +frame-X.
    return (laneId-(laneCount-1)/2)*laneWidth;
}

/** World lateral displacement between adjacent lane centers. SmootherStep
 * has zero first and second derivative at both endpoints. */
export function laneChangeOffset(from:number,to:number,elapsed:number,duration:number):number{
    if(![from,to,elapsed,duration].every(Number.isFinite)||duration<=0||elapsed<0)
        throw Error('Invalid spline lane change.');
    const t=Math.min(1,elapsed/duration),u=t*t*t*(t*(t*6-15)+10);
    return from+(to-from)*u;
}

/** Accepted longitudinal pieces, in real elapsed seconds. Never interpolate
 * directly across a closed seam or reversal; the caller samples each piece
 * in time order and holds the final progress during any unused frame time. */
export interface LaneSweepLeg {from:number;to:number;seconds:number}
export function buildLaneSweepSampler(legs:readonly LaneSweepLeg[],finalProgress:number,dt:number):
    (fraction:number)=>number{
    const unit=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;
    if(!unit(finalProgress)||!Number.isFinite(dt)||dt<=0||legs.length>512)
        throw Error('Invalid combined lane sweep.');
    let total=0;
    const ends=legs.map(leg=>{
        if(!unit(leg.from)||!unit(leg.to)||!Number.isFinite(leg.seconds)||leg.seconds<=0)
            throw Error('Invalid lane sweep leg.');
        total+=leg.seconds;return total;
    });
    if(total>dt+1e-7)throw Error('Lane sweep time budget exceeded.');
    return fraction=>{
        if(!unit(fraction))throw Error('Invalid lane sweep fraction.');
        const time=fraction*dt;
        if(!ends.length||time>=total)return finalProgress;
        let lo=0,hi=ends.length-1;
        while(lo<hi){const mid=(lo+hi)>>>1;if(time>=ends[mid])lo=mid+1;else hi=mid;}
        const leg=legs[lo],start=lo?ends[lo-1]:0;
        const t=Math.max(0,Math.min(1,(time-start)/leg.seconds));
        return leg.from+(leg.to-leg.from)*t;
    };
}

/** Lane IDs use the spline frame X axis, not the direction of travel.
 * Layouts are ordered by serialized Junction connection index. */
export interface JunctionLaneLayout {
    laneCount:number;
    laneWidth:number;
}
export interface JunctionLaneMapping {
    entryIndex:number;
    exitIndex:number;
    fromLane:number;
    toLane:number;
}
export interface JunctionLaneTransfer extends JunctionLaneMapping {
    sourceLayout:JunctionLaneLayout;
    destinationLayout:JunctionLaneLayout;
    fromOffset:number;
    toOffset:number;
}
export interface JunctionLaneMap {
    /** Missing explicit mapping returns null. Invalid query throws.
     * No implicit reverse, nearest-lane or identity fallback. */
    resolve(entryIndex:number,exitIndex:number,fromLane:number):JunctionLaneTransfer|null;
}
/** Validate and snapshot one directed junction mapping table.
 * Multiple incoming lanes may merge into one destination lane. Admission
 * and clearance remain the caller's responsibility. Offsets are scalar
 * frame-X values in each spline, not a world-space displacement vector.
 * No engine, serialized state, traffic registry or follower mutation. */
export function compileJunctionLaneMap(layouts:readonly JunctionLaneLayout[],
    rows:readonly JunctionLaneMapping[]):JunctionLaneMap{
    if(!Array.isArray(layouts)||layouts.length<2||layouts.length>32||
        !Array.isArray(rows)||rows.length>1024)
        throw Error('Invalid junction lane map size.');
    const snapshot:JunctionLaneLayout[]=Array.from(layouts,layout=>{
        if(!layout)throw Error('Invalid junction lane layout.');
        const {laneCount,laneWidth}=layout;
        laneLateralOffset({enabled:true,laneId:0,laneCount,laneWidth});
        return {laneCount,laneWidth};
    });
    const connection=(index:number)=>{
        if(!Number.isInteger(index)||index<0||index>=snapshot.length)
            throw Error('Invalid junction lane connection index.');
        return snapshot[index];
    };
    const key=(entryIndex:number,exitIndex:number,fromLane:number)=>entryIndex+':'+exitIndex+':'+fromLane;
    const table=new Map<string,JunctionLaneTransfer>();
    for(const row of rows){
        if(!row)throw Error('Invalid junction lane mapping row.');
        const {entryIndex,exitIndex,fromLane,toLane}=row;
        const sourceLayout=connection(entryIndex),destinationLayout=connection(exitIndex);
        if(entryIndex===exitIndex)throw Error('Junction lane mapping requires distinct connections.');
        const fromOffset=laneLateralOffset({enabled:true,laneId:fromLane,...sourceLayout});
        const toOffset=laneLateralOffset({enabled:true,laneId:toLane,...destinationLayout});
        const id=key(entryIndex,exitIndex,fromLane);
        if(table.has(id))throw Error('Duplicate junction lane mapping.');
        table.set(id,{entryIndex,exitIndex,fromLane,toLane,sourceLayout,destinationLayout,fromOffset,toOffset});
    }
    return {
        resolve(entryIndex:number,exitIndex:number,fromLane:number):JunctionLaneTransfer|null{
            const source=connection(entryIndex);connection(exitIndex);
            if(entryIndex===exitIndex)throw Error('Junction lane mapping requires distinct connections.');
            laneLateralOffset({enabled:true,laneId:fromLane,...source});
            const hit=table.get(key(entryIndex,exitIndex,fromLane));
            // Detached result: consumers cannot mutate the compiled table.
            return hit?{...hit,sourceLayout:{...hit.sourceLayout},destinationLayout:{...hit.destinationLayout}}:null;
        }
    };
}

/** A detached table can be passed to the pure Network planner. Only tables
 * registered in the private WeakMap below are eligible for compiler reuse.
 * Freezing the nested rows/layouts prevents callers from changing a witness. */
export interface JunctionLaneTable {
    readonly layouts:readonly Readonly<JunctionLaneLayout>[];
    readonly rows:readonly Readonly<JunctionLaneMapping>[];
}
const preparedLaneTables=new WeakMap<JunctionLaneTable,JunctionLaneMap>();
export function isPreparedJunctionLaneTable(table:JunctionLaneTable):boolean{
    return preparedLaneTables.has(table);
}
/** Plain/untrusted tables always take the original validation path. */
export function getJunctionLaneTableMap(table:JunctionLaneTable):JunctionLaneMap{
    return preparedLaneTables.get(table)??compileJunctionLaneMap(table.layouts,table.rows);
}
export interface JunctionLaneMapCacheStats {
    requests:number;hits:number;builds:number;failures:number;retained:boolean;
}
/** One bounded compiled table per owner. Compare authored scalar content
 * directly on each request, including in-place array/row edits. A hit
 * allocates no layout/row snapshots or Map; resolution remains detached.
 * Invalid inputs never use the previous compiled table. */
export class JunctionLaneMapMemo {
    private cached:JunctionLaneTable|null=null;
    private requests=0;private hits=0;private builds=0;private failures=0;
    public get stats():JunctionLaneMapCacheStats{
        return {requests:this.requests,hits:this.hits,builds:this.builds,failures:this.failures,retained:this.cached!==null};
    }
    public clear():void{this.cached=null;}
    public read(layouts:readonly JunctionLaneLayout[],rows:readonly JunctionLaneMapping[]):JunctionLaneMap{
        return getJunctionLaneTableMap(this.readSnapshot(layouts,rows));
    }
    public readSnapshot(layouts:readonly JunctionLaneLayout[],rows:readonly JunctionLaneMapping[]):JunctionLaneTable{
        this.requests++;
        const old=this.cached;
        try{
            if(!Array.isArray(layouts)||layouts.length<2||layouts.length>32||
                !Array.isArray(rows)||rows.length>1024)throw Error('Invalid junction lane map size.');
            if(old&&layouts.length===old.layouts.length&&rows.length===old.rows.length){
                let equal=true;
                for(let i=0;i<layouts.length;i++){
                    const a=layouts[i],b=old.layouts[i];
                    if(!a||a.laneCount!==b.laneCount||a.laneWidth!==b.laneWidth){equal=false;break;}
                }
                if(equal){
                    for(let i=0;i<rows.length;i++){
                        const a=rows[i],b=old.rows[i];
                        if(!a||a.entryIndex!==b.entryIndex||a.exitIndex!==b.exitIndex||
                            a.fromLane!==b.fromLane||a.toLane!==b.toLane){equal=false;break;}
                    }
                }
                if(equal){this.hits++;return old;}
            }
            this.cached=null;
            // Snapshot once so the witness and compiled result use the
            // same values, even when supplied by accessor-based adapters.
            const savedLayouts=Array.from(layouts,(a:JunctionLaneLayout)=>{
                if(!a)throw Error('Invalid junction lane layout.');
                return {laneCount:a.laneCount,laneWidth:a.laneWidth};
            });
            const savedRows=Array.from(rows,(a:JunctionLaneMapping)=>{
                if(!a)throw Error('Invalid junction lane mapping row.');
                return {entryIndex:a.entryIndex,exitIndex:a.exitIndex,fromLane:a.fromLane,toLane:a.toLane};
            });
            const map=Object.freeze(compileJunctionLaneMap(savedLayouts,savedRows));
            const table:JunctionLaneTable=Object.freeze({
                layouts:Object.freeze(savedLayouts.map(a=>Object.freeze(a))),
                rows:Object.freeze(savedRows.map(a=>Object.freeze(a)))
            });
            preparedLaneTables.set(table,map);
            this.cached=table;this.builds++;
            return table;
        }catch(e){this.cached=null;this.failures++;throw e;}
    }
}

/** Detached lateral time/offset plan for an active transfer. Both explicitly
 * mapped destination lanes must be distinct and adjacent. Lane IDs may shift
 * or reverse; the normalized lateral phase is independent of their ordering. */
export interface ActiveJunctionLanePlan {
    from:number;to:number;start:number;end:number;offset:number;
}
export function planActiveLaneTransfer(primary:JunctionLaneTransfer,secondary:JunctionLaneTransfer,
    change:{from:number;to:number;start:number;end:number;elapsed:number;duration:number;returning:boolean}):
    ActiveJunctionLanePlan|null{
    const same=(a:JunctionLaneLayout,b:JunctionLaneLayout)=>a.laneCount===b.laneCount&&a.laneWidth===b.laneWidth;
    if(primary.entryIndex!==secondary.entryIndex||primary.exitIndex!==secondary.exitIndex||
        primary.fromLane!==change.from||secondary.fromLane!==change.to||
        Math.abs(primary.toLane-secondary.toLane)!==1||
        Math.abs(change.from-change.to)!==1||
        !same(primary.sourceLayout,secondary.sourceLayout)||!same(primary.destinationLayout,secondary.destinationLayout)||
        ![change.start,change.end,change.elapsed,change.duration].every(Number.isFinite)||
        change.duration<=0||change.elapsed<0||change.elapsed>change.duration)return null;
    try{
        const from=laneLateralOffset({enabled:true,laneId:change.from,...primary.sourceLayout});
        const to=laneLateralOffset({enabled:true,laneId:change.to,...primary.sourceLayout});
        const nextFrom=laneLateralOffset({enabled:true,laneId:primary.toLane,...primary.destinationLayout});
        const nextTo=laneLateralOffset({enabled:true,laneId:secondary.toLane,...primary.destinationLayout});
        if(primary.fromOffset!==from||secondary.fromOffset!==to||
            primary.toOffset!==nextFrom||secondary.toOffset!==nextTo)return null;
        const expectedEnd=change.returning?from:to;
        if(Math.abs(change.end-expectedEnd)>1e-8)return null;
        const fraction=(change.start-from)/(to-from);
        if(!Number.isFinite(fraction)||fraction< -1e-8||fraction>1+1e-8||
            (!change.returning&&Math.abs(fraction)>1e-8))return null;
        const start=nextFrom+(nextTo-nextFrom)*Math.max(0,Math.min(1,fraction));
        const end=change.returning?nextFrom:nextTo;
        return {from:primary.toLane,to:secondary.toLane,start,end,offset:laneChangeOffset(start,end,change.elapsed,change.duration)};
    }catch{return null;}
}

/** Authoring-only snapshot: merge means multiple source lanes on the same
 * directed connection pair share a destination. An uncovered lane has no
 * outgoing row to ANY exit; sparse tables are allowed, not invalid. */
export interface JunctionLaneDiagnosticRow extends JunctionLaneTransfer {merge:boolean}
export interface JunctionLaneCoverage {entryIndex:number;fromLane:number;offset:number}
export interface JunctionLaneReport {
    rows:JunctionLaneDiagnosticRow[];
    uncovered:JunctionLaneCoverage[];
}
export function inspectJunctionLaneMap(layouts:readonly JunctionLaneLayout[],
    rows:readonly JunctionLaneMapping[],compiled=compileJunctionLaneMap(layouts,rows)):JunctionLaneReport{
    const incoming=new Map<string,number>(),outgoing=new Set<string>();
    const mergeKey=(r:JunctionLaneMapping)=>r.entryIndex+':'+r.exitIndex+':'+r.toLane;
    for(const row of rows){
        const k=mergeKey(row);
        incoming.set(k,(incoming.get(k)??0)+1);
        outgoing.add(row.entryIndex+':'+row.fromLane);
    }
    const mapped=rows.map(row=>{
        const transfer=compiled.resolve(row.entryIndex,row.exitIndex,row.fromLane);
        if(!transfer)throw Error('Invalid lane diagnostic row.');
        return {...transfer,merge:(incoming.get(mergeKey(row))??0)>1};
    });
    const uncovered:JunctionLaneCoverage[]=[];
    for(let entryIndex=0;entryIndex<layouts.length;entryIndex++){
        const layout=layouts[entryIndex];
        for(let fromLane=0;fromLane<layout.laneCount;fromLane++){
            if(!outgoing.has(entryIndex+':'+fromLane))
                uncovered.push({entryIndex,fromLane,offset:laneLateralOffset({enabled:true,laneId:fromLane,...layout})});
        }
    }
    return {rows:mapped,uncovered};
}
