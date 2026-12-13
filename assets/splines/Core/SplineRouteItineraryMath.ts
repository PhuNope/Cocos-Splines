import {normalizeNetworkLaneState,type NetworkDirection,type NetworkRoute,type NetworkLaneState} from './SplineNetworkGraph';
/** Pure, bounded sequential itinerary preview. Each leg uses the actual
 * direction of the chosen preceding route (empty path preserves direction).
 * This is a greedy preview, not a global multi-waypoint optimization. */
export interface ItineraryAnchor<T>{spline:T;progress:number;lane?:NetworkLaneState}
const laneKey=(lane?:NetworkLaneState)=>lane?JSON.stringify([lane.laneId,lane.laneCount,lane.laneWidth,lane.secondaryLaneId??null]):'';
const copyAnchor=<T>(anchor:ItineraryAnchor<T>):ItineraryAnchor<T>=>({...anchor,...(anchor.lane?{lane:{...anchor.lane}}:{})});
export function copyItineraryRoute<R extends NetworkRoute>(r:R):R{
    return {...r,...(r.arrivalLane?{arrivalLane:{...r.arrivalLane}}:{}),steps:r.steps.map(s=>s.kind==='switch'?{...s,...(s.fromLane?{fromLane:{...s.fromLane}}:{}),...(s.toLane?{toLane:{...s.toLane}}:{})}:{...s})};
}
function arrivalLane(route:NetworkRoute,start?:NetworkLaneState):NetworkLaneState|undefined{
    if(start&&!route.arrivalLane)throw Error('Lane-aware itinerary planner omitted arrival lane.');
    return route.arrivalLane===undefined?undefined:normalizeNetworkLaneState(route.arrivalLane);
}
export interface ItineraryWaypoint<T> extends ItineraryAnchor<T>{dwellSeconds:number}
export interface ItineraryDiagnosis{status:'reachable'|'unreachable'|'invalid';message:string;route:NetworkRoute|null}
export interface ItineraryLeg<T>{
    waypointIndex:number;repeatReturn:boolean;from:ItineraryAnchor<T>|null;to:ItineraryAnchor<T>;
    startDirection:NetworkDirection|null;arrivalDirection:NetworkDirection|null;
    status:'reachable'|'unreachable'|'invalid'|'unchecked';message:string;route:NetworkRoute|null;
}
export interface ItineraryPreview<T>{
    status:'reachable'|'unreachable'|'invalid';message:string;costSpace:'local'|'world';
    distance:number;cost:number;switchCount:number;dwellSeconds:number;legs:ItineraryLeg<T>[];
}
export function previewSplineItinerary<T>(
    start:ItineraryAnchor<T>,direction:NetworkDirection,waypoints:ReadonlyArray<ItineraryWaypoint<T>>,
    startIndex:number,repeat:boolean,costSpace:'local'|'world',
    inspect:(from:ItineraryAnchor<T>,direction:NetworkDirection,to:ItineraryAnchor<T>)=>ItineraryDiagnosis
):ItineraryPreview<T>{
    const validAnchor=(a:ItineraryAnchor<T>)=>!!a&&!!a.spline&&Number.isFinite(a.progress)&&a.progress>=0&&a.progress<=1;
    if(!validAnchor(start)||![1,-1].includes(direction)||!Array.isArray(waypoints)||waypoints.length<1||waypoints.length>128||
       !Number.isInteger(startIndex)||startIndex<0||startIndex>=waypoints.length||typeof repeat!=='boolean'||
       !['local','world'].includes(costSpace)||Array.from(waypoints).some(w=>!validAnchor(w)||!Number.isFinite(w.dwellSeconds)||w.dwellSeconds<0||w.dwellSeconds>3600))
        throw Error('Invalid itinerary preview inputs.');
    const indexes=waypoints.map((_,i)=>i).slice(startIndex);if(repeat)indexes.push(0);
    const report:ItineraryPreview<T>={status:'reachable',message:'All preview legs reachable.',costSpace,distance:0,cost:0,switchCount:0,dwellSeconds:0,legs:[]};
    let from=copyAnchor(start),dir=direction;
    if(from.lane)from.lane=normalizeNetworkLaneState(from.lane);
    for(let i=0;i<indexes.length;i++){
        const index=indexes[i],w=waypoints[index],to={spline:w.spline,progress:w.progress},repeatReturn=repeat&&i===indexes.length-1;
        if(report.status!=='reachable'){
            report.legs.push({waypointIndex:index,repeatReturn,from:null,to,startDirection:null,arrivalDirection:null,status:'unchecked',message:'Previous leg failed.',route:null});continue;
        }
        let d:ItineraryDiagnosis;
        try{d=inspect(copyAnchor(from),dir,{...to});}catch(error){d={status:'invalid',message:String(error),route:null};}
        const route=d.route;
        if(d.status==='reachable'&&(!route||!Array.isArray(route.steps)||![route.distance,route.cost,route.switchCount].every(n=>Number.isFinite(n)&&n>=0)))
            d={status:'invalid',message:'Invalid planner result.',route:null};
        const end=d.status==='reachable'?(d.route!.steps[d.route!.steps.length-1]?.direction??dir):null;
        if(end!==null&&end!==1&&end!==-1)throw Error('Invalid itinerary arrival direction.');
        let copy:NetworkRoute|null=null,lane:NetworkLaneState|undefined;
        try{if(d.status==='reachable'){lane=arrivalLane(d.route!,from.lane);copy=copyItineraryRoute(d.route!);}}
        catch(error){d={status:'invalid',message:String(error),route:null};}
        report.legs.push({waypointIndex:index,repeatReturn,from:copyAnchor(from),to,startDirection:dir,arrivalDirection:copy?end:null,status:d.status,message:d.message,route:copy});
        if(!copy||end===null){report.status=d.status==='unreachable'?'unreachable':'invalid';report.message=d.message;continue;}
        report.distance+=copy.distance;report.cost+=copy.cost;report.switchCount+=copy.switchCount;
        // Return segment only tests closure; do not count its dwell twice.
        if(!repeatReturn)report.dwellSeconds+=w.dwellSeconds;
        from={...to,...(lane?{lane}:{})};dir=end;
    }
    return report;
}

export const MAX_OPTIMIZED_ITINERARY_WAYPOINTS=8;
export const MAX_FIXED_ORDER_ITINERARY_WAYPOINTS=128;
export interface OptimizedItineraryPreview<T>{
    status:'reachable'|'unreachable'|'invalid';message:string;
    order:number[];preview:ItineraryPreview<T>|null;
    plannerQueries:number;visitedStates:number;
    /** Repeat preview pins authored first waypoint; no perpetual-loop proof. */
    fixedFirst:boolean;
    /** Whether both first-arrival directions were explicitly queried. */
    alternativeArrivalDirections:boolean;
    /** Require the return leg to arrive with the same direction as the first visit. */
    requiresCycleClosure:boolean;
    /** Present for directional optimization of the authored suffix only. */
    preservesAuthoredOrder?:true;
}
type OptimizationLeg={route:NetworkRoute;direction:NetworkDirection;message:string};
type OptimizationState={mask:number;last:number;direction:NetworkDirection;order:number[];arrivals:NetworkDirection[];
    distance:number;cost:number;switchCount:number;lane?:NetworkLaneState;firstLane?:NetworkLaneState};
/** Exact subset DP over deterministic single-leg planner results.
 * Optional directional queries retain both feasible first-arrival states.
 * Repeat pins waypoint 0 and scores entry plus one return cycle. Optional
 * cycle closure requires matching first/return directions in a static graph.
 * Fixed-order mode uses a prefix length instead of a subset bitmask and
 * keeps the same arrival/closure state. It never permutes authored rows.
 * No arbitrary alternate paths within a direction or live traffic guarantee.
 */
export function previewOptimizedSplineItinerary<T>(
    start:ItineraryAnchor<T>,direction:NetworkDirection,waypoints:ReadonlyArray<ItineraryWaypoint<T>>,
    startIndex:number,repeat:boolean,costSpace:'local'|'world',
    inspect:(from:ItineraryAnchor<T>,direction:NetworkDirection,to:ItineraryAnchor<T>)=>ItineraryDiagnosis,
    inspectArrival?:(from:ItineraryAnchor<T>,direction:NetworkDirection,to:ItineraryAnchor<T>,arrival:NetworkDirection)=>ItineraryDiagnosis,
    requireCycleClosure=false,preserveAuthoredOrder=false
):OptimizedItineraryPreview<T>{
    const validAnchor=(a:ItineraryAnchor<T>)=>!!a&&!!a.spline&&Number.isFinite(a.progress)&&a.progress>=0&&a.progress<=1;
    if(!validAnchor(start)||![1,-1].includes(direction)||!Array.isArray(waypoints)||waypoints.length<1||waypoints.length>128||
       !Number.isInteger(startIndex)||startIndex<0||startIndex>=waypoints.length||typeof repeat!=='boolean'||
       !['local','world'].includes(costSpace)||Array.from(waypoints).some(w=>!validAnchor(w)||!Number.isFinite(w.dwellSeconds)||w.dwellSeconds<0||w.dwellSeconds>3600))
        throw Error('Invalid optimized itinerary inputs.');
    if(repeat&&startIndex!==0)throw Error('Optimized repeat preview requires start index 0.');
    if(typeof requireCycleClosure!=='boolean'||requireCycleClosure&&(!repeat||!inspectArrival))
        throw Error('Cycle closure requires repeat and directional leg queries.');
    if(typeof preserveAuthoredOrder!=='boolean'||preserveAuthoredOrder&&!inspectArrival)
        throw Error('Fixed-order optimization requires directional leg queries.');
    const points=waypoints.slice(startIndex).map(w=>({...w})),n=points.length;
    if(n>(preserveAuthoredOrder?MAX_FIXED_ORDER_ITINERARY_WAYPOINTS:MAX_OPTIMIZED_ITINERARY_WAYPOINTS))
        throw Error('Optimized itinerary supports at most 8 waypoints when reordering.');
    // In fixed-order mode mask is a prefix length; no 32-bit bitset
    // arithmetic on a 128-waypoint itinerary.
    const origin=copyAnchor(start),full=preserveAuthoredOrder?n:(1<<n)-1;
    if(origin.lane)origin.lane=normalizeNetworkLaneState(origin.lane);
    const cache=new Map<string,OptimizationLeg|null>(),states=new Map<number,Map<string,OptimizationState>>();
    let plannerQueries=0,visitedStates=0,stateCount=0;
    const output=(status:OptimizedItineraryPreview<T>['status'],message:string,order:number[]=[],preview:ItineraryPreview<T>|null=null):
        OptimizedItineraryPreview<T>=>({status,message,order,preview,plannerQueries,visitedStates,fixedFirst:repeat,alternativeArrivalDirections:!!inspectArrival,requiresCycleClosure:requireCycleClosure,...(preserveAuthoredOrder?{preservesAuthoredOrder:true as const}:{})});
    const anchor=(index:number,lane?:NetworkLaneState):ItineraryAnchor<T>=>index<0?copyAnchor(origin):{spline:points[index].spline,progress:points[index].progress,...(lane?{lane:{...lane}}:{})};
    const leg=(from:number,dir:NetworkDirection,to:number,arrival?:NetworkDirection,lane?:NetworkLaneState):OptimizationLeg|null=>{
        const key=from+':'+dir+':'+to+':'+(arrival??0)+':'+laneKey(lane);
        if(cache.has(key))return cache.get(key)!;
        if(++plannerQueries>65536)throw Error('Itinerary exceeds 65536 planner queries.');
        const d=arrival===undefined?inspect(anchor(from,lane),dir,anchor(to)):inspectArrival!(anchor(from,lane),dir,anchor(to),arrival);
        if(!d||!['reachable','unreachable','invalid'].includes(d.status)||typeof d.message!=='string')
            throw Error('Invalid itinerary planner diagnosis.');
        if(d.status==='invalid')throw Error(d.message||'Invalid itinerary planner result.');
        if(d.status==='unreachable'){if(d.route!==null)throw Error('Invalid unreachable planner result.');cache.set(key,null);return null;}
        const r=d.route;
        if(!r||!Array.isArray(r.steps)||![r.cost,r.distance,r.switchCount].every(v=>Number.isFinite(v)&&v>=0)||
           !Number.isSafeInteger(r.switchCount)||r.steps.some(s=>!s||!['travel','switch'].includes(s.kind)||![1,-1].includes(s.direction)))
            throw Error('Invalid itinerary planner route.');
        const end=r.steps[r.steps.length-1]?.direction??dir;
        if(arrival!==undefined&&end!==arrival)throw Error('Planner returned wrong itinerary arrival direction.');
        arrivalLane(r,from<0?origin.lane:lane);
        const result={route:copyItineraryRoute(r),direction:end,message:d.message};
        cache.set(key,result);return result;
    };
    const alternatives=(from:number,dir:NetworkDirection,to:number,lane?:NetworkLaneState):OptimizationLeg[]=>{
        const result:OptimizationLeg[]=[];
        for(const arrival of (inspectArrival?[1,-1]:[undefined]) as (NetworkDirection|undefined)[]){
            const l=leg(from,dir,to,arrival,lane);if(l)result.push(l);
        }
        return result;
    };
    const compare=(a:OptimizationState,b:OptimizationState):number=>{
        const primary=a.cost-b.cost||a.switchCount-b.switchCount||a.distance-b.distance;
        if(primary)return primary;
        for(let i=0;i<a.order.length;i++)if(a.order[i]!==b.order[i])return a.order[i]-b.order[i];
        for(let i=0;i<a.arrivals.length;i++)if(a.arrivals[i]!==b.arrivals[i])return b.arrivals[i]-a.arrivals[i];
        return 0;
    };
    const extend=(state:OptimizationState,to:number,l:OptimizationLeg,append=true):OptimizationState=>{
        const next={mask:preserveAuthoredOrder?state.mask+Number(append):(state.mask|(1<<to)),last:to,direction:l.direction,order:append?[...state.order,to]:state.order,
            arrivals:[...state.arrivals,l.direction],cost:state.cost+l.route.cost,distance:state.distance+l.route.distance,switchCount:state.switchCount+l.route.switchCount,
            lane:l.route.arrivalLane,firstLane:state.order.length?state.firstLane:l.route.arrivalLane};
        if(!Number.isFinite(next.cost)||!Number.isFinite(next.distance)||!Number.isSafeInteger(next.switchCount))
            throw Error('Optimized itinerary totals overflow.');
        return next;
    };
    // For closed directional cycles, different initial arrival directions
    // cannot dominate each other: they have different terminal constraints.
    const key=(mask:number,last:number,dir:NetworkDirection,first:NetworkDirection|0)=>((mask*n+last)*2+Number(dir===1))*3+(first+1);
    const add=(state:OptimizationState)=>{
        const k=key(state.mask,state.last,state.direction,requireCycleClosure?state.arrivals[0]:0);
        let bucket=states.get(k);if(!bucket){bucket=new Map();states.set(k,bucket);}
        const lane=JSON.stringify([laneKey(state.lane),requireCycleClosure?laneKey(state.firstLane):'']),prior=bucket.get(lane);
        if(!prior&&++stateCount>32768)throw Error('Itinerary exceeds 32768 states.');
        if(!prior||compare(state,prior)<0)bucket.set(lane,state);
    };
    const seed:OptimizationState={mask:0,last:-1,direction,order:[],arrivals:[],cost:0,distance:0,switchCount:0,lane:origin.lane};
    try{
        for(let i=0;i<(repeat||preserveAuthoredOrder?1:n);i++)for(const l of alternatives(-1,direction,i,origin.lane))add(extend(seed,i,l));
        let best:OptimizationState|null=null;
        const firstDirections:readonly (NetworkDirection|0)[]=requireCycleClosure?[1,-1]:[0];
        for(let mask=1;mask<=full;mask++)for(let last=preserveAuthoredOrder?mask-1:0;last<(preserveAuthoredOrder?mask:n);last++)for(const dir of [-1,1] as const)for(const first of firstDirections){
            const bucket=states.get(key(mask,last,dir,first));if(!bucket)continue;
            for(const state of bucket.values()){
            visitedStates++;
            if(mask===full){
                const candidates=repeat?alternatives(last,dir,0,state.lane)
                    .filter(l=>!requireCycleClosure||(l.direction===first&&laneKey(l.route.arrivalLane)===laneKey(state.firstLane)))
                    .map(l=>extend(state,0,l,false)):[state];
                for(const candidate of candidates)if(!best||compare(candidate,best)<0)best=candidate;
                continue;
            }
            for(let to=preserveAuthoredOrder?mask:0;to<(preserveAuthoredOrder?mask+1:n);to++)if(preserveAuthoredOrder||!(mask&(1<<to))){
                for(const l of alternatives(last,dir,to,state.lane))add(extend(state,to,l));
            }
            }
        }
        if(!best)return output('unreachable',requireCycleClosure?'No direction-closed repeat itinerary reachable.':preserveAuthoredOrder?'No complete authored itinerary reachable under the directional leg planner.':'No complete waypoint order reachable under the single-leg planner.');
        const order=best.order.map(i=>i+startIndex);
        const preview:ItineraryPreview<T>={status:'reachable',message:'All optimized preview legs reachable.',costSpace,
            distance:best.distance,cost:best.cost,switchCount:best.switchCount,dwellSeconds:0,legs:[]};
        let last=-1,dir=direction,lane=origin.lane;
        const sequence=repeat?[...best.order,0]:best.order;
        for(let i=0;i<sequence.length;i++){
            const to=sequence[i],l=leg(last,dir,to,inspectArrival?best.arrivals[i]:undefined,lane)!;
            const repeatReturn=repeat&&i===sequence.length-1;
            preview.legs.push({waypointIndex:to+startIndex,repeatReturn,from:anchor(last,lane),to:anchor(to),startDirection:dir,
                arrivalDirection:l.direction,status:'reachable',message:l.message,route:copyItineraryRoute(l.route)});
            if(!repeatReturn)preview.dwellSeconds+=points[to].dwellSeconds;
            last=to;dir=l.direction;lane=l.route.arrivalLane;
        }
        return output('reachable',preserveAuthoredOrder?(requireCycleClosure?'Best direction-closed authored itinerary under constrained leg planner.':'Best arrival directions in authored order under constrained leg planner.'):requireCycleClosure?'Best direction-closed repeat order under constrained leg planner.':inspectArrival?'Best order and first-arrival directions under constrained leg planner.':'Best order under deterministic single-leg planner.',order,preview);
    }catch(error){return output('invalid',String(error));}
}
