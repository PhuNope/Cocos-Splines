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
interface CachedMarker extends TrackCrossing {mode:SplinePositionMode;authoredProgress:number;distance:number;direction:TriggerDirection;repeat:EventTrackRepeat}
interface MarkerCache {spline:SplineContainer;revision:string;length:number;markers:CachedMarker[]}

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
    private markerCache:MarkerCache|null=null;
    private readonly callbacks=new SplineEventCallbacks<SplineTrackEvent>();
    public addOnCrossEvent(cb:SplineEventCallback<SplineTrackEvent>,target?:object|null):void{this.callbacks.add(cb,target);}
    public removeOnCrossEvent(cb:SplineEventCallback<SplineTrackEvent>,target?:object|null):void{this.callbacks.remove(cb,target);}
    onEnable():void{if(!EDITOR_NOT_IN_PREVIEW)SplineEventTrack.active.add(this);}
    onDisable():void{SplineEventTrack.active.delete(this);this.markerCache=null;}
    onDestroy():void{this.onDisable();this.callbacks.clear();this.resetEvents();}
    public resetEvents():void{this.history=new WeakMap();}
    public onSplinePoolRelease():void{this.resetEvents();this.callbacks.clear();}
    private live(spline:SplineContainer):boolean{
        return !EDITOR_NOT_IN_PREVIEW&&SplineEventTrack.active.has(this)&&this.enabled!==false&&
            this.node?.isValid!==false&&this.node?.activeInHierarchy!==false&&this.spline===spline&&
            spline.enabled!==false&&spline.node?.isValid!==false&&spline.node?.activeInHierarchy!==false;
    }
    /** Cache only coordinate resolution and validation, never gameplay state.
     * Public marker arrays remain directly mutable; compare the authored
     * values on every lookup instead of relying on an Inspector-only revision. */
    private resolve():CachedMarker[]|null{
        const s=this.spline,markers=this.markers;
        if(!s||!Array.isArray(markers)||markers.length>MAX_EVENT_TRACK_MARKERS){this.markerCache=null;return null;}
        const revision=s.getRevision(),length=s.length;
        if(!Number.isFinite(length)||length<=0){this.markerCache=null;return null;}
        const cache=this.markerCache;
        if(cache&&cache.spline===s&&cache.revision===revision&&cache.length===length&&cache.markers.length===markers.length){
            let same=true;
            for(let i=0;i<markers.length;i++){
                const m=markers[i],c=cache.markers[i];
                if(!m||m!==c.marker||m.id!==c.id||m.positionMode!==c.mode||m.progress!==c.authoredProgress||
                   m.distance!==c.distance||m.direction!==c.direction||m.repeat!==c.repeat){same=false;break;}
            }
            if(same)return cache.markers;
        }
        this.markerCache=null;
        const ids=new Set<string>(),resolved:CachedMarker[]=[];
        // One length snapshot for all conversions: avoid repeated
        // SplineContainer.ensure() calls for normalized/local-distance markers.
        const coordinate={length,distanceAtT:(t:number)=>s.distanceAtT(t)};
        for(const m of markers){
            if(!m||typeof m.id!=='string'||!m.id.trim()||m.id.length>128||ids.has(m.id)||
               !Number.isInteger(m.positionMode)||m.positionMode<0||m.positionMode>2||
               !Number.isInteger(m.direction)||m.direction<0||m.direction>2||
               !Number.isInteger(m.repeat)||m.repeat<0||m.repeat>2||
               !Number.isFinite(m.progress)||m.progress<0||m.progress>1||
               !Number.isFinite(m.distance)||m.distance<0||
               (m.positionMode===SplinePositionMode.Distance&&m.distance>length))return null;
            ids.add(m.id);
            resolved.push({marker:m,id:m.id,mode:m.positionMode,authoredProgress:m.progress,distance:m.distance,
                direction:m.direction,repeat:m.repeat,progress:toNormalizedDistance(coordinate,m.positionMode,m.progress,m.distance)});
        }
        this.markerCache={spline:s,revision,length,markers:resolved};return resolved;
    }
    public get configurationValid():boolean{return this.resolve()!==null;}
    public collect(spline:SplineContainer,from:number,to:number,dir:Direction):TrackCrossing[]{
        if(!this.live(spline))return [];
        const result:TrackCrossing[]=[];
        for(const hit of this.resolve()??[]){
            if(hit.marker.enabled===false||!this.directionMatches(hit.marker,dir))continue;
            if(crosses(from,to,hit.progress,dir))result.push({marker:hit.marker,progress:hit.progress,id:hit.id});
        }
        return result;
    }
    /** Return fresh crossing records, never expose cache entries to callers. */
    public resolvedMarkers():TrackCrossing[]{
        return (this.resolve()??[]).map(hit=>({marker:hit.marker,id:hit.id,progress:hit.progress}));
    }
    public collectEntry(spline:SplineContainer,progress:number,dir:Direction,reason:TrackEntryReason):TrackCrossing[]{
        if(!this.live(spline))return [];
        const result:TrackCrossing[]=[];
        for(const hit of this.resolve()??[]){
            if(hit.marker.enabled!==false&&this.directionMatches(hit.marker,dir)&&this.entryEnabled(hit.marker,reason)&&
               Math.abs(hit.progress-progress)<=EPSILON)result.push({marker:hit.marker,id:hit.id,progress:hit.progress});
        }
        return result;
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
