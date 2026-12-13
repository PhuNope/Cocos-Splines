import type {Node,Vec3} from 'cc';
import type {SplineContainer} from './SplineContainer';
import {projectionTrackingWindow} from './SplineProjectionMath';

export type SplineProjectionTrackingOutcome='idle'|'tracked'|'lost'|'reacquired'|'invalid';
export type TrackingHit=ReturnType<SplineContainer['projectWorldInRange']>;
export type TrackingDecision=
    {outcome:'tracked';hit:TrackingHit}|{outcome:'reacquired';hit:TrackingHit}|
    {outcome:'lost';hit:null;rejectedLocal:TrackingHit}|{outcome:'invalid';hit:null};
export interface TrackingContext{
    spline:SplineContainer;source:Node;seed:number;halfWidth:number;closed:boolean;reversed:boolean;count:number;
    editor:boolean;anchor:number;
}
/** Shared checked query, independent of component state or target movement. */
export function queryBoundedProjection(spline:SplineContainer,worldPoint:Vec3,a:number,b:number,samples:number):TrackingHit|null{
    try{
        if(spline.count<2||spline.enabled===false||spline.node?.isValid===false||spline.node?.activeInHierarchy===false||
           !Number.isFinite(samples)||![worldPoint.x,worldPoint.y,worldPoint.z].every(Number.isFinite))return null;
        if(![a,b].every(t=>Number.isFinite(t)&&t>=0&&t<=1)||(a>b&&!spline.closed))return null;
        const hit=spline.projectWorldInRange(worldPoint,a,b,Math.min(1024,Math.max(16,Math.floor(samples))));
        if(!hit||!hit.worldPosition||![hit.t,hit.progress,hit.distance,hit.squaredDistance,
            hit.worldPosition.x,hit.worldPosition.y,hit.worldPosition.z].every(Number.isFinite)||
            hit.t<0||hit.t>1||hit.progress<0||hit.progress>1||hit.distance<0||hit.squaredDistance<0||
            !(a<=b?hit.t>=a&&hit.t<=b:hit.t>=a||hit.t<=b))return null;
        return hit;
    }catch{return null;}
}
export function resolveTrackingContext(old:TrackingContext|null,spline:SplineContainer,source:Node,
    seed:number,halfWidth:number,editor:boolean):TrackingContext{
    const closed=spline.closed,reversed=spline.reversed,count=spline.count;
    if(old&&old.spline===spline&&old.source===source&&old.seed===seed&&old.halfWidth===halfWidth&&
       old.closed===closed&&old.reversed===reversed&&old.count===count&&old.editor===editor)return old;
    return {spline,source,seed,halfWidth,closed,reversed,count,editor,anchor:seed};
}
/** Pure decision over supplied context and checked queries; caller owns commits. */
export function decideTracking(c:TrackingContext,worldPoint:Vec3,samples:number,limit:number,autoReacquire:boolean):TrackingDecision{
    try{
        if(!Number.isFinite(limit)||limit<0||typeof autoReacquire!=='boolean')return {outcome:'invalid',hit:null};
        const w=projectionTrackingWindow(c.anchor,c.halfWidth,c.closed);
        const local=queryBoundedProjection(c.spline,worldPoint,w.startT,w.endT,samples);
        if(!local)return {outcome:'invalid',hit:null};
        if(limit===0||Math.sqrt(local.squaredDistance)<=limit)return {outcome:'tracked',hit:local};
        if(!autoReacquire||(w.startT===0&&w.endT===1))return {outcome:'lost',hit:null,rejectedLocal:local};
        const global=queryBoundedProjection(c.spline,worldPoint,0,1,samples);
        if(!global)return {outcome:'invalid',hit:null};
        return Math.sqrt(global.squaredDistance)<=limit?
            {outcome:'reacquired',hit:global}:{outcome:'lost',hit:null,rejectedLocal:local};
    }catch{return {outcome:'invalid',hit:null};}
}

/** Detached next local search descriptor, not a measurement. */
export interface ProjectionSearchWindow{startT:number;endT:number;anchorT:number|null}
export function describeProjectionSearchWindow(spline:SplineContainer,context:TrackingContext|null,
    startT:number,endT:number):ProjectionSearchWindow|null{
    try{
        if(context)return {...projectionTrackingWindow(context.anchor,context.halfWidth,context.closed),anchorT:context.anchor};
        if(![startT,endT].every(t=>Number.isFinite(t)&&t>=0&&t<=1)||(startT>endT&&!spline.closed))return null;
        return {startT,endT,anchorT:null};
    }catch{return null;}
}
