import {Color,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import type {SplineLaneChanger} from '../Components/SplineLaneChanger';
import {laneLateralOffset,laneChangeOffset} from '../Core/SplineLaneLayout';
import {headwayWorldArc} from '../Core/SplineHeadwayWorldArc';
import {worldArcDistanceAt,type WorldArcSample} from '../Core/SplineWorldArcLength';

export type LaneGuideKind='source'|'target'|'reserved'|'candidate'|'blocked'|'clearance';
export interface LaneGuidePoint {progress:number;offset:number}
export interface LaneGuideLine {kind:LaneGuideKind;points:LaneGuidePoint[]}
export interface LaneGuideInput{
    progress:number;direction:1|-1;closed:boolean;currentLane:number;targetLane:number;
    reservedLane:number|null;laneCount:number;laneWidth:number;currentOffset:number;
    distance:number;gap:number;samples:number;blocked:boolean;
}
const unit=(x:number)=>Number.isFinite(x)&&x>=0&&x<=1;
function progressAtDistance(arc:readonly WorldArcSample[],d:number):number{
    if(d<=0)return 0;
    if(d>=arc[arc.length-1].distance)return 1;
    let lo=0,hi=arc.length-1;
    while(lo+1<hi){const mid=(lo+hi)>>>1;if(arc[mid].distance<d)lo=mid;else hi=mid;}
    const a=arc[lo],b=arc[hi],span=b.distance-a.distance;
    return span>0?a.progress+(b.progress-a.progress)*(d-a.distance)/span:b.progress;
}
/** Bounded diagnostic plan, not an admission test or a predicted trajectory.
 * Centerline World distance is the shared Headway metric. Closed previews
 * cover at most one turn on either side of the anchor. */
export function buildLaneGuide(input:LaneGuideInput,arc:readonly WorldArcSample[]):LaneGuideLine[]{
    const i=input,length=arc[arc.length-1]?.distance;
    if(!unit(i.progress)||(i.direction!==1&&i.direction!==-1)||
       !Number.isFinite(length)||length<=0||!Number.isFinite(i.currentOffset)||
       !Number.isFinite(i.distance)||i.distance<=0||i.distance>1000||
       !Number.isFinite(i.gap)||i.gap<0)throw Error('Invalid lane guide.');
    const lane=(id:number)=>laneLateralOffset({enabled:true,laneId:id,laneCount:i.laneCount,laneWidth:i.laneWidth});
    const source=lane(i.currentLane),target=lane(i.targetLane);
    if(i.reservedLane!==null)lane(i.reservedLane);
    const n=Math.min(64,Math.max(8,Number.isFinite(i.samples)?Math.floor(i.samples):24));
    const origin=worldArcDistanceAt(arc,i.progress);
    const forward=Math.min(i.distance,i.closed?length: i.direction===1?length-origin:origin);
    const gap=Math.min(i.gap,i.closed?length*.5:length);
    const p=(d:number)=>{
        const x=origin+i.direction*d;
        return progressAtDistance(arc,i.closed?((x%length)+length)%length:Math.max(0,Math.min(length,x)));
    };
    const line=(kind:LaneGuideKind,from:number,to:number,offset:(t:number)=>number):LaneGuideLine=>({
        kind,points:Array.from({length:n+1},(_,j)=>({progress:p(from+(to-from)*j/n),offset:offset(j/n)}))
    });
    const lines:LaneGuideLine[]=[
        line('source',-gap,forward,()=>source),
        line('target',-gap,forward,()=>target),
        line(i.blocked?'blocked':'candidate',0,forward,t=>laneChangeOffset(i.currentOffset,target,t,1)),
    ];
    if(i.reservedLane!==null&&i.reservedLane!==i.targetLane&&i.reservedLane!==i.currentLane){
        const reservedOffset=lane(i.reservedLane);
        lines.push(line('reserved',-gap,forward,()=>reservedOffset));
    }
    // During a return, the target is the source lane; the other occupied
    // lane is still shown as reserved even though the target overlaps source.
    const clearanceLanes=new Set([i.targetLane,...(i.reservedLane===null?[]:[i.currentLane,i.reservedLane])]);
    for(const id of clearanceLanes){
        const x=lane(id);
        lines.push(line('clearance',-gap,gap,()=>x));
        for(const d of [-gap,gap])lines.push({kind:'clearance',points:[
            {progress:p(d),offset:x-i.laneWidth*.35},{progress:p(d),offset:x+i.laneWidth*.35}]});
    }
    return lines;
}
const colors:Record<LaneGuideKind,readonly [number,number,number]>={
    source:[70,140,255],target:[85,224,130],reserved:[202,131,255],
    candidate:[95,220,230],blocked:[242,78,85],clearance:[255,190,65],
};
const finite=(v:Vec3)=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
/** Selected-only V3 drawer. No transforms, commands, traffic queries or history writes. */
export class SplineLaneChangerGizmos{
    constructor(public readonly component:SplineLaneChanger){}
    onDrawGizmosSelected():void{
        const c=this.component,f=c.follower,g=(globalThis as any).Gizmos3D;
        if(!c.showGizmos||c.enabled===false||!c.node?.isValid||c.node.activeInHierarchy===false||
           !f||f.enabled===false||!f.node?.isValid||f.node.activeInHierarchy===false||
           !f.enableLanePlacement||!g?.beginColor||!g?.drawLine)return;
        try{
            const s=f.currentSpline;if(!s||s.enabled===false||!s.node?.isValid||s.node.activeInHierarchy===false||s.count<2)return;
            const editor=EDITOR_NOT_IN_PREVIEW;
            const current=editor?f.headwayLaneId:f.currentLaneId;
            const active=editor?null:f.targetLaneId;
            const pending=editor?null:c.pendingLaneId;
            const target=active??pending??c.gizmoTargetLane;
            if(active===null&&Math.abs(target-current)!==1)return;
            const offset=editor?laneLateralOffset({enabled:true,laneId:current,laneCount:f.laneCount,laneWidth:f.laneWidth}):f.currentLateralOffset;
            const progress=editor?c.gizmoPreviewProgress:f.currentProgress;
            const blocked=!editor&&(c.isBlocked||f.isLaneChangeBlocked||f.isWaitingForTraffic);
            const plan=buildLaneGuide({progress,direction:editor?(c.gizmoReverse?-1:1):f.travelDirection,
                closed:!!s.closed,currentLane:current,targetLane:target,
                reservedLane:editor?null:f.reservedSecondaryLaneId,laneCount:editor?f.laneCount:f.currentLaneCount,laneWidth:editor?f.laneWidth:f.currentLaneWidth,
                currentOffset:offset,distance:c.gizmoPreviewDistance,gap:f.headwayWorldGap,
                samples:c.gizmoSamples,blocked},headwayWorldArc(s));
            // Stage geometry first so invalid points never leave partial guides.
            const position=(p:LaneGuidePoint)=>{const v=f.sampleLaneWorldPosition(p.progress,p.offset);
                if(!finite(v))throw Error('Invalid lane guide position.');
                return new Vec3(v.x,v.y,v.z);};
            const staged=plan.map(line=>({kind:line.kind,points:line.points.map(position)}));
            const anchor=editor?position({progress,offset}):(f.target||f.node).worldPosition;
            if(!finite(anchor))throw Error('Invalid lane guide anchor.');
            const center=new Vec3(anchor.x,anchor.y,anchor.z);
            const radius=f.proximityRadius;
            const color=(kind:LaneGuideKind)=>{const [r,gg,b]=colors[kind];g.beginColor(c.node,new Color(r,gg,b,255));};
            for(const line of staged){
                color(line.kind);
                for(let j=1;j<line.points.length;j++)g.drawLine(c.node,line.points[j-1],line.points[j]);
            }
            color(blocked?'blocked':'candidate');
            if(!f.proximityUseColliderBounds&&Number.isFinite(radius)&&radius>0&&radius<=100&&g.drawSphere)
                g.drawSphere(c.node,center,radius,false,12,8);
        }catch{ /* Invalid authored geometry/settings draw nothing. */ }
    }
}
