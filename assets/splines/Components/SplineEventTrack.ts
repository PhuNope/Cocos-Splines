import {_decorator,Component,Enum,EventHandler} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplineEventTrackGizmos} from '../Editor/SplineEventTrackGizmos';
import {SplineContainer} from '../Core/SplineContainer';
import {SplinePositionMode,toNormalizedDistance} from '../Core/SplinePosition';
import {splinePoolEpoch} from '../Core/SplinePoolLifecycle';
import {SplineEventCallbacks,type SplineEventCallback} from '../Core/SplineEventCallbacks';
import {crosses,EPSILON,type Direction} from '../Core/SplineTraversal';
import {TriggerDirection} from './SplineTrigger';
import type {SplineAnimate} from './SplineAnimate';
const {ccclass,property,menu}=_decorator;
export enum EventTrackRepeat { EveryCrossing=0,OncePerFollower=1,OnceGlobally=2 }
Enum(EventTrackRepeat);
export const MAX_EVENT_TRACK_MARKERS=256;

@ccclass('Splines.SplineEventMarker')
export class SplineEventMarker{
    @property({tooltip:'Unique non-empty event ID within this track.'}) id='event';
    @property enabled=true;
    @property({type:Enum(SplinePositionMode)}) positionMode=SplinePositionMode.NormalizedDistance;
    @property({range:[0,1,.001],slide:true}) progress=.5;
    @property({min:0,tooltip:'Spline-local distance, not World distance.'}) distance=0;
    @property({type:Enum(TriggerDirection)}) direction=TriggerDirection.Both;
    @property({type:Enum(EventTrackRepeat)}) repeat=EventTrackRepeat.EveryCrossing;
    @property({tooltip:'Also fire at the first playing update after enable/restart, if exactly on this marker.'}) fireOnStart=false;
    @property({tooltip:'Also fire on entering the opposite endpoint after Loop wrap.'}) fireOnLoopEntry=false;
    @property({tooltip:'Also fire on an admitted junction destination at this marker.'}) fireOnJunctionEntry=false;
    @property({type:[EventHandler]}) onCross:EventHandler[]=[];
}
export type TrackEntryReason='start'|'loop-entry'|'junction-entry';
export interface SplineTrackEvent{
    track:SplineEventTrack;marker:SplineEventMarker;id:string;follower:SplineAnimate;
    target:import('cc').Node;spline:SplineContainer;progress:number;distance:number;t:number;
    direction:Direction;reason:'traversal'|'seek'|TrackEntryReason;
}
export interface TrackCrossing {marker:SplineEventMarker;progress:number;id:string}
interface MarkerHistory{worked:boolean;seen:WeakMap<SplineAnimate,number>}

/** Authored marker array; traversal stays in SplineAnimate. No update polling,
 * transform writes, or strong references to followers in repeat history. */
@ccclass('Splines.SplineEventTrack')
@registerGizmos(SplineEventTrackGizmos)
@menu('Splines/Spline Event Track')
@_decorator.executeInEditMode(true)
export class SplineEventTrack extends Component{
    static readonly active=new Set<SplineEventTrack>();
    @property({type:SplineContainer,tooltip:'Explicit source spline for every marker.'}) spline:SplineContainer|null=null;
    @property({type:[SplineEventMarker]}) markers:SplineEventMarker[]=[];
    @property({type:[EventHandler],tooltip:'Receives every accepted event from this track.'}) onCross:EventHandler[]=[];
    @property({tooltip:'Draw selected-only event markers on the assigned spline.'}) showGizmos=false;
    @property({min:.02,max:2,tooltip:'Marker size in World units.'}) gizmoMarkerSize=.18;
    private history=new WeakMap<SplineEventMarker,MarkerHistory>();
    private readonly callbacks=new SplineEventCallbacks<SplineTrackEvent>();
    public addOnCrossEvent(cb:SplineEventCallback<SplineTrackEvent>,target?:object|null):void{this.callbacks.add(cb,target);}
    public removeOnCrossEvent(cb:SplineEventCallback<SplineTrackEvent>,target?:object|null):void{this.callbacks.remove(cb,target);}
    onEnable():void{if(!EDITOR_NOT_IN_PREVIEW)SplineEventTrack.active.add(this);}
    onDisable():void{SplineEventTrack.active.delete(this);}
    onDestroy():void{this.onDisable();this.callbacks.clear();this.resetEvents();}
    public resetEvents():void{this.history=new WeakMap();}
    public onSplinePoolRelease():void{this.resetEvents();this.callbacks.clear();}
    private live(spline:SplineContainer):boolean{
        return !EDITOR_NOT_IN_PREVIEW&&SplineEventTrack.active.has(this)&&this.enabled!==false&&
            this.node?.isValid!==false&&this.node?.activeInHierarchy!==false&&this.spline===spline&&
            spline.enabled!==false&&spline.node?.isValid!==false&&spline.node?.activeInHierarchy!==false;
    }
    /** Validation is side-effect-free; invalid tracks fail closed rather than
     * accidentally firing a clamped distance or ambiguous marker ID. */
    public get configurationValid():boolean{
        const s=this.spline;
        if(!s||!Number.isFinite(s.length)||s.length<=0||!Array.isArray(this.markers)||this.markers.length>MAX_EVENT_TRACK_MARKERS)return false;
        const ids=new Set<string>();
        for(const m of this.markers){
            if(!m||typeof m.id!=='string'||!m.id.trim()||m.id.length>128||ids.has(m.id)||
               ![0,1,2].includes(m.positionMode)||![0,1,2].includes(m.direction)||![0,1,2].includes(m.repeat)||
               !Number.isFinite(m.progress)||m.progress<0||m.progress>1||
               !Number.isFinite(m.distance)||m.distance<0||
               (m.positionMode===SplinePositionMode.Distance&&m.distance>s.length))return false;
            ids.add(m.id);
        }
        return true;
    }
    public collect(spline:SplineContainer,from:number,to:number,dir:Direction):TrackCrossing[]{
        if(!this.live(spline)||!this.configurationValid)return [];
        const result:TrackCrossing[]=[];
        for(const marker of this.markers){
            if(marker.enabled===false||!this.directionMatches(marker,dir))continue;
            const progress=toNormalizedDistance(spline,marker.positionMode,marker.progress,marker.distance);
            if(crosses(from,to,progress,dir))result.push({marker,progress,id:marker.id});
        }
        return result;
    }
    /** Read-only resolved marker snapshot; also usable by selected-only Gizmos. */
    public resolvedMarkers():TrackCrossing[]{
        const s=this.spline;if(!s||!this.configurationValid)return [];
        return this.markers.map(marker=>({marker,id:marker.id,
            progress:toNormalizedDistance(s,marker.positionMode,marker.progress,marker.distance)}));
    }
    public collectEntry(spline:SplineContainer,progress:number,dir:Direction,reason:TrackEntryReason):TrackCrossing[]{
        if(!this.live(spline))return [];
        return this.resolvedMarkers().filter(hit=>hit.marker.enabled!==false&&
            this.directionMatches(hit.marker,dir)&&this.entryEnabled(hit.marker,reason)&&
            Math.abs(hit.progress-progress)<=EPSILON);
    }
    private entryEnabled(m:SplineEventMarker,reason:TrackEntryReason):boolean{
        return reason==='start'?m.fireOnStart===true:reason==='loop-entry'?m.fireOnLoopEntry===true:m.fireOnJunctionEntry===true;
    }
    private directionMatches(m:SplineEventMarker,d:Direction):boolean{
        return m.direction===TriggerDirection.Both||m.direction===TriggerDirection.Forward&&d===1||
            m.direction===TriggerDirection.Backward&&d===-1;
    }
    /** Dispatch a snapshot of an accepted traversal crossing. Removing or
     * disabling a marker in an earlier callback suppresses its pending event. */
    public dispatchCrossing(hit:TrackCrossing,follower:SplineAnimate,spline:SplineContainer,
        direction:Direction,reason:SplineTrackEvent['reason']):boolean{
        const m=hit.marker;
        if(!this.live(spline)||!this.markers.includes(m)||m.enabled===false||m.id!==hit.id||
           !this.directionMatches(m,direction)||
           (reason!=='traversal'&&reason!=='seek'&&!this.entryEnabled(m,reason)))return false;
        let h=this.history.get(m);
        if(m.repeat===EventTrackRepeat.OnceGlobally&&h?.worked||
           m.repeat===EventTrackRepeat.OncePerFollower&&h?.seen.get(follower)===splinePoolEpoch(follower))return false;
        if(!h){h={worked:false,seen:new WeakMap()};this.history.set(m,h);}
        h.worked=true;h.seen.set(follower,splinePoolEpoch(follower));
        const progress=hit.progress;
        const payload:SplineTrackEvent={track:this,marker:m,id:hit.id,follower,target:follower.target||follower.node,
            spline,progress,distance:progress*spline.length,t:spline.tAtProgress(progress),direction,reason};
        EventHandler.emitEvents(m.onCross,payload);
        EventHandler.emitEvents(this.onCross,payload);
        this.callbacks.emit(payload);
        this.node.emit('spline-track-event',payload);
        if(follower.node!==this.node)follower.node.emit('spline-track-event',payload);
        return true;
    }
}
