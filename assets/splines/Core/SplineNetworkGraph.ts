import {worldArcDistanceAt,type WorldArcSample} from './SplineWorldArcLength';
import {getJunctionLaneTableMap,laneLateralOffset,type JunctionLaneLayout,type JunctionLaneTable,type JunctionLaneMap} from './SplineLaneLayout';

/** Deterministic, direction-aware shortest path over SplineJunction links.
 *
 * Pure route planner; never mutates Nodes, Components, serialized links, or
 * follower state. Default cost uses LOCAL arc units; opt-in world cost
 * integrates each spline's world-space arc sampling and handles scale.
 */
export type NetworkDirection=1|-1;
export interface NetworkSpline {
 id:string;length:number;closed?:boolean;
 /** Monotonic world arc samples (0..1 local progress); required for costSpace=world. */
 worldArc?:readonly WorldArcSample[];
}
export interface NetworkLink {
    splineId:string; progress:number;
    /** Serialized SplineJunctionLink index; do not renumber filtered links. */
    linkIndex:number;
    /** 0 = preserve incoming direction, 1 = forward, 2 = backward. */
    exitDirection?:0|1|2;
    world?:{x:number;y:number;z:number};
}
export interface NetworkLaneState extends JunctionLaneLayout {laneId:number;secondaryLaneId?:number}
/** Validate and detach the physical lane or adjacent reserved pair. */
export function normalizeNetworkLaneState(value:NetworkLaneState):NetworkLaneState{
    if(!value)throw Error('Invalid Network start lane.');
    const {laneId,laneCount,laneWidth,secondaryLaneId}=value;
    laneLateralOffset({enabled:true,laneId,laneCount,laneWidth});
    if(secondaryLaneId!==undefined){
        laneLateralOffset({enabled:true,laneId:secondaryLaneId,laneCount,laneWidth});
        if(Math.abs(secondaryLaneId-laneId)!==1)throw Error('Invalid Network adjacent lane pair.');
    }
    return {laneId,laneCount,laneWidth,...(secondaryLaneId!==undefined?{secondaryLaneId}:{})};
}
/** Layouts retain authored connection indices; graph links may be filtered. */
export type NetworkLaneTable=JunctionLaneTable;
export interface NetworkJunction {id:string;links:readonly NetworkLink[];laneTable?:NetworkLaneTable}
export interface NetworkAnchor {splineId:string;progress:number}
export interface NetworkRouteOptions {
    startDirection?:NetworkDirection;
    /** Opt-in lane search. Active pairs remain reserved throughout the plan.
     * Goal lane refers to primary ID; no implicit lateral changes. */
    startLane?:NetworkLaneState;
    goalLaneId?:number;
    /** Optional first-arrival direction constraint (preview/planning only). */
    goalDirection?:NetworkDirection;
    /** Default local preserves existing projects. World uses sampled true world arc. */
    costSpace?:'local'|'world';
    transferPenalty?:number;
    /** If set, reject transfers with no world coordinates or an excessive gap. */
    maxWorldGap?:number;
    /** Per-query temporarily closed destination exits, not persisted in graph. */
    excludedExits?:readonly {junctionId:string;exitIndex:number}[];
}
export interface NetworkTravel {
    kind:'travel';splineId:string;fromProgress:number;toProgress:number;
    direction:NetworkDirection;distance:number;
}
export interface NetworkSwitch {
    kind:'switch';junctionId:string;entryIndex:number;exitIndex:number;
    fromSplineId:string;toSplineId:string;
    fromProgress:number;toProgress:number;
    direction:NetworkDirection;distance:0;
    /** Present only for lane-aware search. */
    fromLane?:NetworkLaneState;toLane?:NetworkLaneState;
}
export type NetworkRouteStep=NetworkTravel|NetworkSwitch;
export interface NetworkRoute {
    steps:NetworkRouteStep[];distance:number;cost:number;switchCount:number;
    arrivalLane?:NetworkLaneState;
}
type Edge={to:number;cost:number;step:NetworkRouteStep};
type State={splineId:string;progress:number;direction:NetworkDirection};
type QueueItem={id:number;cost:number;switches:number};
const EPS=1e-9;
const finite=(n:number)=>Number.isFinite(n);
function key(id:string,p:number):string{return id+'@'+p.toFixed(10);}
function checkAnchor(a:NetworkAnchor,known:Map<string,NetworkSpline>):void{
    if(!a||!known.has(a.splineId)||!finite(a.progress)||a.progress<0||a.progress>1)
        throw Error('Network anchor must reference a known spline at progress 0..1.');
}
function compare(a:QueueItem,b:QueueItem):number{
    return a.cost-b.cost||a.switches-b.switches||a.id-b.id;
}
/** Binary heap for O((V+E)log V) Dijkstra; lexicographic stability by node ID. */
class Heap {
    private items:QueueItem[]=[];
    get length():number{return this.items.length;}
    push(v:QueueItem):void{
        const a=this.items;let i=a.length;a.push(v);
        while(i>0){const p=(i-1)>>1;if(compare(a[p],v)<=0)break;a[i]=a[p];i=p;}
        a[i]=v;
    }
    pop():QueueItem|undefined{
        const a=this.items;if(!a.length)return undefined;
        const top=a[0],last=a.pop()!;
        if(a.length){
            let i=0;
            while(true){
                const left=2*i+1;if(left>=a.length)break;
                const right=left+1;
                const child=right<a.length&&compare(a[right],a[left])<0?right:left;
                if(compare(a[child],last)>=0)break;
                a[i]=a[child];i=child;
            }
            a[i]=last;
        }
        return top;
    }
}
/** Validate options before either graph search or adapter cache lookup.
 * In particular, JSON would alias null/NaN/Infinity with omitted fields. */
export function validateNetworkRouteOptions(options:NetworkRouteOptions){
    const penalty=options.transferPenalty??0;
    const maxGap=options.maxWorldGap;
    if(!finite(penalty)||penalty<0||penalty>1e9||
       (options.costSpace!==undefined&&options.costSpace!=='local'&&options.costSpace!=='world')||
       (maxGap!==undefined&&(!finite(maxGap)||maxGap<0))||
       (options.startDirection!==undefined&&options.startDirection!==1&&options.startDirection!==-1)||
       (options.goalDirection!==undefined&&options.goalDirection!==1&&options.goalDirection!==-1))
        throw Error('Invalid Network route options.');
    const startLane=options.startLane===undefined?undefined:normalizeNetworkLaneState(options.startLane);
    if(options.goalLaneId!==undefined&&(!options.startLane||!Number.isInteger(options.goalLaneId)||
        options.goalLaneId<0||options.goalLaneId>31))throw Error('Invalid Network goal lane.');
    const excluded=new Set<string>();
    const excludedList=options.excludedExits??[];
    if(!Array.isArray(excludedList)||excludedList.length>2048)
        throw Error('Invalid Network excluded exits.');
    for(const exit of excludedList){
        if(!exit||typeof exit.junctionId!=='string'||!exit.junctionId||
           exit.junctionId.length>256||!Number.isInteger(exit.exitIndex)||
           exit.exitIndex<0)
            throw Error('Invalid Network excluded exit.');
        excluded.add(JSON.stringify([exit.junctionId,exit.exitIndex]));
    }
    return {penalty,maxGap,startLane,excluded};
}
/**
 * Link switches are bidirectional as in SplineJunction.pick(). Destination
 * exitDirection controls the direction of the resulting traversal state.
 * No arbitrary mid-spline U-turns; a follower can reverse only where a
 * junction's selected exit explicitly permits it.
 */
export function findNetworkRoute(
    splines:readonly NetworkSpline[],junctions:readonly NetworkJunction[],
    start:NetworkAnchor,goal:NetworkAnchor,options:NetworkRouteOptions={},
):NetworkRoute|null {
    if(!Array.isArray(splines)||!Array.isArray(junctions)||
       splines.length>512||junctions.length>512)
        throw Error('Network exceeds 512 splines/junctions.');
    const {penalty,maxGap,startLane,excluded}=validateNetworkRouteOptions(options);
    const worldMode=options.costSpace==='world';
    const bySpline=new Map<string,NetworkSpline>();
    for(const s of splines){
        if(!s||!s.id||typeof s.id!=='string'||s.id.length>256||
           !finite(s.length)||s.length<=EPS||typeof s.closed!=='boolean'&&s.closed!==undefined||
           bySpline.has(s.id))throw Error('Invalid or duplicate Network spline.');
        if(worldMode){
            const arc=s.worldArc;
            if(!Array.isArray(arc)||arc.length<2||arc.length>4097||
               Math.abs(arc[0].progress)>1e-9||
               Math.abs(arc[0].distance)>1e-9||
               Math.abs(arc[arc.length-1].progress-1)>1e-9||
               arc[arc.length-1].distance<=EPS)
                throw Error('Invalid world arc samples for '+s.id+'.');
            for(let i=0;i<arc.length;i++){
                const p=arc[i];
                if(!p||!finite(p.progress)||!finite(p.distance)||
                   p.progress<0||p.progress>1||p.distance<0||
                   (i>0&&(p.progress<=arc[i-1].progress||
                       p.distance+EPS<arc[i-1].distance)))
                    throw Error('Invalid world arc samples for '+s.id+'.');
            }
        }
        bySpline.set(s.id,s);
    }
    checkAnchor(start,bySpline);checkAnchor(goal,bySpline);
    const points=new Map<string,Map<string,number>>();
    for(const s of bySpline.values())points.set(s.id,new Map([['0.0000000000',0],['1.0000000000',1]]));
    const insert=(a:NetworkAnchor):void=>{
        // Quantize only the waypoint identity; keep original value in the graph
        // and use a consistent key for marker-to-edge lookup.
        const p=Math.round(a.progress*1e10)/1e10;
        points.get(a.splineId)!.set(p.toFixed(10),p);
    };
    insert(start);insert(goal);
    const orderedJunctions=[...junctions].sort((a,b)=>String(a?.id).localeCompare(String(b?.id)));
    const junctionIDs=new Set<string>(),linkTotal=orderedJunctions.reduce((n,j)=>n+(j?.links?.length||0),0);
    if(linkTotal>2048)throw Error('Network exceeds 2048 links.');
    for(const j of orderedJunctions){
        if(!j||typeof j.id!=='string'||!j.id||j.id.length>256||
           junctionIDs.has(j.id)||!Array.isArray(j.links))
            throw Error('Invalid or duplicate Network junction.');
        junctionIDs.add(j.id);
        const used=new Set<number>();
        for(const l of j.links){
            if(!l||!bySpline.has(l.splineId)||!finite(l.progress)||
               l.progress<0||l.progress>1||!Number.isInteger(l.linkIndex)||
               l.linkIndex<0||used.has(l.linkIndex)||
               (l.exitDirection!==undefined&&![0,1,2].includes(l.exitDirection)))
                throw Error('Invalid Network junction link.');
            used.add(l.linkIndex);
            insert({splineId:l.splineId,progress:l.progress});
        }
    }
    // Fail before allocating millions of edges for highly connected junctions.
    // Every ordered pair of distinct links can transfer in both directions.
    const possibleTransfers=orderedJunctions.reduce(
        (total,j)=>total+2*j.links.length*(j.links.length-1),0);
    if(possibleTransfers>65536)
        throw Error('Network exceeds 65536 possible transfer edges.');
    const sortedSplines=[...bySpline.values()].sort((a,b)=>a.id.localeCompare(b.id));
    const state:State[]=[],index=new Map<string,number>(),adj:Edge[][]=[];
    const stateKey=(id:string,p:number,dir:NetworkDirection)=>key(id,p)+':'+dir;
    for(const s of sortedSplines){
        const values=[...points.get(s.id)!.values()].sort((a,b)=>a-b);
        for(const p of values)for(const dir of [1,-1] as const){
            const id=state.length;
            state.push({splineId:s.id,progress:p,direction:dir});
            index.set(stateKey(s.id,p,dir),id);adj.push([]);
        }
    }
    if(state.length>4096)throw Error('Network exceeds 4096 directional states.');
    const get=(id:string,p:number,dir:NetworkDirection):number=>{
        const found=index.get(stateKey(id,Math.round(p*1e10)/1e10,dir));
        if(found===undefined)throw Error('Network waypoint does not exist.');
        return found;
    };
    const edge=(from:number,to:number,step:NetworkRouteStep,cost:number):void=>{
        adj[from].push({to,step,cost});
    };
    for(const s of sortedSplines){
        const positions=[...points.get(s.id)!.values()].sort((a,b)=>a-b);
        for(let i=0;i<positions.length-1;i++){
            const a=positions[i],b=positions[i+1];
            const segmentDistance=worldMode?
                worldArcDistanceAt(s.worldArc!,b)-worldArcDistanceAt(s.worldArc!,a):
                (b-a)*s.length;
            if(segmentDistance<0||!finite(segmentDistance))
                throw Error('Invalid Network arc segment cost.');
            // Even coincident world points can be distinct progress waypoints;
            // keep zero-length edges so junction connectivity is preserved.
            const distance=segmentDistance;
            edge(get(s.id,a,1),get(s.id,b,1),{
                kind:'travel',splineId:s.id,fromProgress:a,toProgress:b,
                direction:1,distance},distance);
            edge(get(s.id,b,-1),get(s.id,a,-1),{
                kind:'travel',splineId:s.id,fromProgress:b,toProgress:a,
                direction:-1,distance},distance);
        }
        if(s.closed){
            // For a closed curve 0 and 1 are the same geometric seam.
            for(const [a,b,dir] of [[1,0,1],[0,1,-1]] as const){
                edge(get(s.id,a,dir),get(s.id,b,dir),{
                    kind:'travel',splineId:s.id,fromProgress:a,toProgress:b,
                    direction:dir,distance:0},0);
            }
        }
    }
    for(const j of orderedJunctions){
        for(const entry of j.links)for(const exit of j.links){
            if(entry.linkIndex===exit.linkIndex||
               excluded.has(JSON.stringify([j.id,exit.linkIndex])))continue;
            if(maxGap!==undefined){
                const a=entry.world,b=exit.world;
                if(!a||!b||![a.x,a.y,a.z,b.x,b.y,b.z].every(finite)||
                   Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>maxGap)continue;
            }
            for(const dir of [1,-1] as const){
                const destinationDirection:NetworkDirection=
                    exit.exitDirection===1?1:exit.exitDirection===2?-1:dir;
                edge(get(entry.splineId,entry.progress,dir),
                     get(exit.splineId,exit.progress,destinationDirection),{
                    kind:'switch',junctionId:j.id,entryIndex:entry.linkIndex,
                    exitIndex:exit.linkIndex,fromSplineId:entry.splineId,
                    toSplineId:exit.splineId,fromProgress:entry.progress,
                    toProgress:exit.progress,direction:destinationDirection,distance:0,
                },penalty);
            }
        }
    }
    const totalEdges=adj.reduce((n,a)=>n+a.length,0);
    if(totalEdges>65536)throw Error('Network exceeds 65536 directed edges.');
    // Stable ordering across equal-cost alternatives, independent of input arrays.
    const edgeKey=(e:Edge):string=>e.step.kind==='switch'
        ?'S:'+e.step.junctionId+':'+e.step.entryIndex+':'+e.step.exitIndex
        :'T:'+e.step.splineId+':'+e.step.toProgress;
    for(const edges of adj)edges.sort((a,b)=>a.cost-b.cost||
        edgeKey(a).localeCompare(edgeKey(b))||a.to-b.to);
    if(startLane){
        const tables=new Map<string,JunctionLaneMap>();
        for(const j of orderedJunctions){
            if(j.laneTable!==undefined){
                const {layouts}=j.laneTable;
                tables.set(j.id,getJunctionLaneTableMap(j.laneTable));
                if(j.links.some((l:NetworkLink)=>l.linkIndex>=layouts.length))throw Error('Invalid Network lane link index.');
            }
        }
        const starts=(options.startDirection?[options.startDirection]:[1,-1]) as NetworkDirection[];
        return findLaneRoute(adj,state,tables,starts.map(dir=>get(start.splineId,start.progress,dir)),
            new Set([get(goal.splineId,goal.progress,1),get(goal.splineId,goal.progress,-1)]),options,startLane);
    }
    const dist=new Array<number>(state.length).fill(Infinity),
          changes=new Array<number>(state.length).fill(Infinity),
          prev=new Array<{id:number;edge:Edge}|undefined>(state.length);
    const heap=new Heap();
    for(const dir of (options.startDirection?[options.startDirection]:[1,-1]) as NetworkDirection[]){
        const id=get(start.splineId,start.progress,dir);
        dist[id]=0;changes[id]=0;heap.push({id,cost:0,switches:0});
    }
    const destinations=new Set([get(goal.splineId,goal.progress,1),get(goal.splineId,goal.progress,-1)]);
    let finish=-1;
    while(heap.length){
        const item=heap.pop()!;
        if(item.cost>dist[item.id]+EPS||item.switches!==changes[item.id])continue;
        if(destinations.has(item.id)){
            if(options.goalDirection===undefined||state[item.id].direction===options.goalDirection){finish=item.id;break;}
            // Arrival at the wrong direction is terminal, not an opportunity
            // to pass the waypoint and return later with another direction.
            continue;
        }
        for(const e of adj[item.id]){
            const cost=item.cost+e.cost;
            const switches=item.switches+(e.step.kind==='switch'?1:0);
            if(cost<dist[e.to]-EPS||
               (Math.abs(cost-dist[e.to])<=EPS&&switches<changes[e.to])){
                dist[e.to]=cost;changes[e.to]=switches;
                prev[e.to]={id:item.id,edge:e};
                heap.push({id:e.to,cost,switches});
            }
        }
    }
    if(finish<0)return null;
    const reversed:NetworkRouteStep[]=[];
    let cursor=finish;
    for(let i=0;i<=state.length;i++){
        const p=prev[cursor];if(!p)break;
        reversed.push(p.edge.step);cursor=p.id;
        if(i===state.length)throw Error('Network route contains a cycle.');
    }
    const steps=reversed.reverse();
    return {steps,distance:steps.reduce((n,s)=>n+s.distance,0),
        cost:dist[finish],switchCount:changes[finish]};
}

/** Product-state Dijkstra over the bounded centerline graph and detached
 * lane layouts. Discover only reachable states; never allocate every possible
 * lane/width combination upfront. An invalid table cannot silently become legacy. */
function findLaneRoute(adj:readonly Edge[][],states:readonly State[],
    tables:ReadonlyMap<string,JunctionLaneMap>,starts:readonly number[],destinations:ReadonlySet<number>,
    options:NetworkRouteOptions,startLane:NetworkLaneState):NetworkRoute|null{
    type LaneNode={base:number;lane:NetworkLaneState;cost:number;switches:number;previous?:{id:number;step:NetworkRouteStep}};
    const nodes:LaneNode[]=[],ids=new Map<string,number>(),heap=new Heap();
    let examined=0;
    const copy=(l:NetworkLaneState):NetworkLaneState=>({...l});
    const locate=(base:number,lane:NetworkLaneState)=>{
        const key=JSON.stringify([base,lane.laneId,lane.laneCount,lane.laneWidth,lane.secondaryLaneId??null]);
        let id=ids.get(key);
        if(id===undefined){
            if(nodes.length>=32768)throw Error('Network exceeds 32768 reachable lane states.');
            id=nodes.length;ids.set(key,id);
            nodes.push({base,lane:copy(lane),cost:Infinity,switches:Infinity});
        }
        return id;
    };
    for(const base of starts){
        const id=locate(base,startLane),node=nodes[id];node.cost=0;node.switches=0;
        heap.push({id,cost:0,switches:0});
    }
    while(heap.length){
        const item=heap.pop()!,node=nodes[item.id];
        if(item.cost>node.cost+EPS||item.switches!==node.switches)continue;
        if(destinations.has(node.base)){
            if((options.goalDirection===undefined||states[node.base].direction===options.goalDirection)&&
                (options.goalLaneId===undefined||node.lane.laneId===options.goalLaneId)){
                const steps:NetworkRouteStep[]=[];
                let cursor=item.id;
                for(let i=0;i<=nodes.length;i++){
                    const prev=nodes[cursor].previous;if(!prev)break;
                    steps.push(prev.step);cursor=prev.id;
                    if(i===nodes.length)throw Error('Network lane route contains a cycle.');
                }
                steps.reverse();
                return {steps,distance:steps.reduce((n,s)=>n+s.distance,0),cost:node.cost,
                    switchCount:node.switches,arrivalLane:copy(node.lane)};
            }
            continue;
        }
        for(const e of adj[node.base]){
            if(++examined>262144)throw Error('Network exceeds 262144 lane edge checks.');
            let lane=node.lane,step=e.step;
            if(step.kind==='switch'){
                const table=tables.get(step.junctionId);
                if(table){
                    // A layout mismatch or an ID outside the authored source
                    // layout is not a traversable edge, even at a shared marker.
                    let transfer;
                    try{transfer=table.resolve(step.entryIndex,step.exitIndex,lane.laneId);}catch{continue;}
                    if(!transfer||transfer.sourceLayout.laneCount!==lane.laneCount||
                        transfer.sourceLayout.laneWidth!==lane.laneWidth)continue;
                    let secondaryLaneId:number|undefined;
                    if(lane.secondaryLaneId!==undefined){
                        let secondary;
                        try{secondary=table.resolve(step.entryIndex,step.exitIndex,lane.secondaryLaneId);}catch{continue;}
                        if(!secondary||Math.abs(secondary.toLane-transfer.toLane)!==1)continue;
                        secondaryLaneId=secondary.toLane;
                    }
                    lane={...transfer.destinationLayout,laneId:transfer.toLane,
                        ...(secondaryLaneId!==undefined?{secondaryLaneId}:{})};
                }
                step={...step,fromLane:copy(node.lane),toLane:copy(lane)};
            }
            const cost=node.cost+e.cost,switches=node.switches+(step.kind==='switch'?1:0);
            const id=locate(e.to,lane),next=nodes[id];
            if(cost<next.cost-EPS||(Math.abs(cost-next.cost)<=EPS&&switches<next.switches)){
                next.cost=cost;next.switches=switches;next.previous={id:item.id,step};
                heap.push({id,cost,switches});
            }
        }
    }
    return null;
}
