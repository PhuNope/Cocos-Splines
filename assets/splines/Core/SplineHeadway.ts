/** Pure, opt-in same-spline world-arc headway planner.
 * Not a collision system: compares arc distances on the shared spline
 * centerline, optionally partitioned into explicit lane IDs. No vehicle bounds or crossing geometry.
 */
import {worldArcDistanceAt,type WorldArcSample} from './SplineWorldArcLength';
import {HEADWAY_BIN_COUNT,headwayProgressBin,headwayArcBinBounds} from './SplineHeadwayWorldArc';
export type TravelDirection=1|-1;
export interface HeadwayPosition {
    track:object;progress:number;direction:TravelDirection;
    /** Logical lane partition; not derived from geometry. Defaults to lane 0. */
    laneId?:number;
    /** During a lateral transition the follower occupies both lane partitions. */
    secondaryLaneId?:number;
}
export interface HeadwayPlan {
    progress:number;limited:boolean;stopped:boolean;
    nearestWorldGap:number|null;availableWorldDistance:number|null;
    leader:object|null;
}
const finite=(n:number)=>Number.isFinite(n);
function fromWorldDistance(arc:readonly WorldArcSample[],distance:number):number{
    const end=arc[arc.length-1].distance;
    if(distance<=0)return 0;
    if(distance>=end)return 1;
    let low=0,high=arc.length-1;
    while(low+1<high){
        const mid=(low+high)>>1;
        if(arc[mid].distance<distance)low=mid;else high=mid;
    }
    const a=arc[low],b=arc[high];
    const length=b.distance-a.distance;
    return length<=1e-12?b.progress:
        a.progress+(b.progress-a.progress)*(distance-a.distance)/length;
}
type PositionBucket=Map<object,HeadwayPosition>;
interface LaneBucket{entries:PositionBucket;bins:Map<number,PositionBucket>}
interface QueryStats{candidates:number;bins:number;indexed:boolean}
/** Arc table measures WORLD distance along the spline centerline.
 * The returned position is in LOCAL normalized-arc progress.
 */
export function planHeadway(
    own:object,track:object,from:number,to:number,direction:TravelDirection,
    vehicles:ReadonlyMap<object,HeadwayPosition>,arc:readonly WorldArcSample[],
    closed:boolean,minGap:number,brakeRange=0,laneId=0,
    registrationOrder?:ReadonlyMap<object,number>,
):HeadwayPlan{
    return planHeadwayInternal(own,track,from,to,direction,vehicles,arc,closed,minGap,brakeRange,laneId,registrationOrder);
}
function planHeadwayInternal(
    own:object,track:object,from:number,to:number,direction:TravelDirection,
    vehicles:ReadonlyMap<object,HeadwayPosition>,arc:readonly WorldArcSample[],
    closed:boolean,minGap:number,brakeRange:number,laneId:number,
    registrationOrder?:ReadonlyMap<object,number>,bins?:ReadonlyMap<number,PositionBucket>,stats?:QueryStats,
):HeadwayPlan{
    if(!own||!track||!Array.isArray(arc)||arc.length<2||!finite(from)||
       !finite(to)||from<0||from>1||to<0||to>1||
       ![1,-1].includes(direction)||direction*(to-from)<-1e-9||
       typeof closed!=='boolean'||!finite(minGap)||minGap<0||
       !finite(brakeRange)||brakeRange<0||
       !Number.isInteger(laneId)||laneId<0||laneId>31)
        throw Error('Invalid spline headway query.');
    const total=arc[arc.length-1].distance;
    if(!finite(total)||total<=1e-9)
        throw Error('Spline headway requires a positive world arc length.');
    const start=worldArcDistanceAt(arc,from),finish=worldArcDistanceAt(arc,to);
    const requested=Math.abs(finish-start);
    let gap=Infinity,leader:object|null=null;
    const scan=(entries:ReadonlyMap<object,HeadwayPosition>)=>{
    if(stats)stats.candidates+=entries.size;
    for(const [id,state] of entries){
        if(id===own||state.track!==track||((state.laneId??0)!==laneId&&state.secondaryLaneId!==laneId)||!finite(state.progress)||
           state.progress<0||state.progress>1)continue;
        const where=worldArcDistanceAt(arc,state.progress);
        let candidate=direction===1?where-start:start-where;
        if(closed&&candidate<0)candidate+=total;
        // Equal positions are overlapping; never treat 0 as one full loop.
        if(candidate<-1e-8)continue;
        if(candidate<gap||(candidate===gap&&leader!==null&&registrationOrder&&
           (registrationOrder.get(id)??Infinity)<(registrationOrder.get(leader)??Infinity))){gap=candidate;leader=id;}
    }
    };
    const endpoints=bins&&vehicles.size>=64?headwayArcBinBounds(arc):undefined;
    if(bins&&endpoints){
        if(stats)stats.indexed=true;
        // Conservative lower bounds on exact world gap, never on local
        // progress alone. Visit the query bin then in travel order, wrap
        // even for open tracks so the original -1e-8 tolerance is retained.
        const origin=headwayProgressBin(from);
        const pad=16*Number.EPSILON*Math.max(1,total,Math.abs(start));
        for(let j=0;j<HEADWAY_BIN_COUNT;j++){
            const index=(origin+direction*j+HEADWAY_BIN_COUNT)%HEADWAY_BIN_COUNT;
            const bin=bins.get(index);if(!bin?.size)continue;
            if(stats)stats.bins++;
            const lo=endpoints[index],hi=endpoints[index+1];
            const rawMin=direction===1?lo-start:start-hi;
            const rawMax=direction===1?hi-start:start-lo;
            const lower=rawMin-pad,upper=rawMax+pad;
            let bound:number;
            if(closed){
                // A bin straddling the wrap threshold may contain zero gap.
                bound=upper<0?lower+total-pad:lower>=0?lower:-pad;
            }else{
                if(upper<-1e-8)continue;
                bound=Math.max(-1e-8,lower);
            }
            // Strict inequality preserves original registration-order ties
            // across bins, plateaus and coincident endpoints.
            if(bound>gap)continue;
            scan(bin);
        }
    }else scan(vehicles);
    if(leader===null||requested<=1e-12)
        return {progress:to,limited:false,stopped:false,
            nearestWorldGap:leader===null?null:gap,
            availableWorldDistance:leader===null?null:Math.max(0,gap-minGap),
            leader};
    const clearance=Math.max(0,gap-minGap);
    let allowed=Math.min(requested,clearance);
    if(brakeRange>1e-9&&clearance<brakeRange)
        allowed=Math.min(allowed,requested*Math.max(0,clearance/brakeRange));
    const limited=allowed<requested-1e-8;
    if(!limited)return {progress:to,limited:false,stopped:false,
        nearestWorldGap:gap,availableWorldDistance:clearance,leader};
    const stopped=allowed<=1e-8;
    const targetDistance=start+direction*allowed;
    const progress=stopped?from:fromWorldDistance(arc,targetDistance);
    return {progress:Math.max(0,Math.min(1,progress)),limited:true,stopped,
        nearestWorldGap:gap,availableWorldDistance:clearance,leader};
}
const EMPTY_HEADWAY_BUCKET:ReadonlyMap<object,HeadwayPosition>=new Map();
/** Shared state for active, opt-in followers. Old positions stay registered when
 * a follower pauses (it remains an obstacle). Disabled/destroyed followers leave.
 */
export class SplineHeadwayRegistry {
    private readonly positions=new Map<object,HeadwayPosition>();
    private readonly partitions=new Map<object,Map<number,LaneBucket>>();
    private readonly registrationOrder=new Map<object,number>();
    private nextOrder=0;
    private queries=0;private lastCandidates=0;private totalCandidates=0;
    private lastBins=0;private indexedQueries=0;
    public getTelemetry(){return {occupants:this.positions.size,tracks:this.partitions.size,
        queries:this.queries,lastCandidates:this.lastCandidates,totalCandidates:this.totalCandidates,
        lastBins:this.lastBins,indexedQueries:this.indexedQueries};}
    private addPartition(owner:object,state:HeadwayPosition,lane:number):void{
        let lanes=this.partitions.get(state.track);
        if(!lanes){lanes=new Map();this.partitions.set(state.track,lanes);}
        let bucket=lanes.get(lane);
        if(!bucket){bucket={entries:new Map(),bins:new Map()};lanes.set(lane,bucket);}
        bucket.entries.set(owner,state);
        this.addBin(bucket,owner,state);
    }
    private addBin(bucket:LaneBucket,owner:object,state:HeadwayPosition):void{
        const index=headwayProgressBin(state.progress);
        let bin=bucket.bins.get(index);
        if(!bin){bin=new Map();bucket.bins.set(index,bin);}
        bin.set(owner,state);
    }
    private removeBin(bucket:LaneBucket,owner:object,progress:number):void{
        const index=headwayProgressBin(progress),bin=bucket.bins.get(index);
        if(!bin)return;
        bin.delete(owner);if(!bin.size)bucket.bins.delete(index);
    }
    private moveBin(owner:object,state:HeadwayPosition,progress:number,lane:number):void{
        const bucket=this.partitions.get(state.track)?.get(lane);
        if(!bucket)return;
        this.removeBin(bucket,owner,state.progress);
        const index=headwayProgressBin(progress);
        let bin=bucket.bins.get(index);
        if(!bin){bin=new Map();bucket.bins.set(index,bin);}
        bin.set(owner,state);
    }
    private removePartition(owner:object,state:HeadwayPosition,lane:number):void{
        const lanes=this.partitions.get(state.track),bucket=lanes?.get(lane);
        if(!lanes||!bucket)return;
        this.removeBin(bucket,owner,state.progress);
        bucket.entries.delete(owner);
        if(!bucket.entries.size)lanes.delete(lane);
        if(!lanes.size)this.partitions.delete(state.track);
    }
    private unlink(owner:object,state:HeadwayPosition):void{
        this.removePartition(owner,state,state.laneId??0);
        if(state.secondaryLaneId!==undefined)this.removePartition(owner,state,state.secondaryLaneId);
    }
    public set(owner:object,track:object,progress:number,direction:TravelDirection,laneId=0,secondaryLaneId?:number):void{
        if(!owner||!track||!finite(progress)||progress<0||progress>1||
           (direction!==1&&direction!==-1)||!Number.isInteger(laneId)||
           laneId<0||laneId>31||(secondaryLaneId!==undefined&&
           (!Number.isInteger(secondaryLaneId)||secondaryLaneId<0||secondaryLaneId>31||secondaryLaneId===laneId)))
            throw Error('Invalid spline headway position.');
        const prior=this.positions.get(owner);
        if(prior&&prior.track===track&&prior.laneId===laneId&&prior.secondaryLaneId===secondaryLaneId){
            if(headwayProgressBin(prior.progress)!==headwayProgressBin(progress)){
                this.moveBin(owner,prior,progress,laneId);
                if(secondaryLaneId!==undefined)this.moveBin(owner,prior,progress,secondaryLaneId);
            }
            prior.progress=progress;prior.direction=direction;return;
        }
        if(prior)this.unlink(owner,prior);
        else this.registrationOrder.set(owner,this.nextOrder++);
        const state:HeadwayPosition={track,progress,direction,laneId};
        if(secondaryLaneId!==undefined)state.secondaryLaneId=secondaryLaneId;
        this.positions.set(owner,state);this.addPartition(owner,state,laneId);
        if(secondaryLaneId!==undefined)this.addPartition(owner,state,secondaryLaneId);
    }
    public remove(owner:object):void{
        const state=this.positions.get(owner);if(!state)return;
        this.unlink(owner,state);this.positions.delete(owner);this.registrationOrder.delete(owner);
    }
    public get(owner:object):HeadwayPosition|null{
        const p=this.positions.get(owner);return p?{...p}:null;
    }
    public get size():number{return this.positions.size;}
    public limit(owner:object,track:object,from:number,to:number,
        direction:TravelDirection,arc:readonly WorldArcSample[],
        closed:boolean,minGap:number,brakeRange=0,laneId=0):HeadwayPlan{
        const bucket=this.partitions.get(track)?.get(laneId);
        const stats:QueryStats={candidates:0,bins:0,indexed:false};
        const result=planHeadwayInternal(owner,track,from,to,direction,bucket?.entries??EMPTY_HEADWAY_BUCKET,arc,
            closed,minGap,brakeRange,laneId,this.registrationOrder,bucket?.bins,stats);
        this.queries++;this.lastCandidates=stats.candidates;this.totalCandidates+=stats.candidates;
        this.lastBins=stats.bins;if(stats.indexed)this.indexedQueries++;
        return result;
    }
    /** Speculative lookahead: no registration, queue or telemetry mutation.
     * Uses the same indexed nearest-leader search as limit(). */
    public peek(owner:object,track:object,progress:number,direction:TravelDirection,
        arc:readonly WorldArcSample[],closed:boolean,minGap:number,laneId=0):HeadwayPlan{
        const bucket=this.partitions.get(track)?.get(laneId);
        return planHeadwayInternal(owner,track,progress,progress,direction,
            bucket?.entries??EMPTY_HEADWAY_BUCKET,arc,closed,minGap,0,laneId,
            this.registrationOrder,bucket?.bins);
    }
    /** Read-only admission against registered center positions in both directions. */
    public laneClear(owner:object,track:object,progress:number,arc:readonly WorldArcSample[],
        closed:boolean,laneId:number,gap:number):boolean{
        for(const dir of [1,-1] as const){
            const report=this.limit(owner,track,progress,progress,dir,arc,closed,gap,0,laneId);
            if(report.nearestWorldGap!==null&&report.nearestWorldGap<=Math.max(1e-8,gap))return false;
        }
        return true;
    }
    public clear():void{
        this.positions.clear();this.partitions.clear();this.registrationOrder.clear();this.nextOrder=0;
        this.queries=this.lastCandidates=this.totalCandidates=this.lastBins=this.indexedQueries=0;
    }
}
export const splineHeadwayRegistry=new SplineHeadwayRegistry();
