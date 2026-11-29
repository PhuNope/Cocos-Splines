import {_decorator,Component,Enum,EventHandler} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineContainer} from '../Core/SplineContainer';
import {SplinePositionMode,toNormalizedDistance} from '../Core/SplinePosition';
import {SplineEventCallbacks,type SplineEventCallback} from '../Core/SplineEventCallbacks';
import {crosses,type Direction} from '../Core/SplineTraversal';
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
    @property({type:[EventHandler]}) onCross:EventHandler[]=[];
}
export interface SplineTrackEvent{
    track:SplineEventTrack;marker:SplineEventMarker;id:string;follower:SplineAnimate;
    target:import('cc').Node;spline:SplineContainer;progress:number;distance:number;t:number;
    direction:Direction;reason:'traversal'|'seek';
}
export interface TrackCrossing {marker:SplineEventMarker;progress:number;id:string}
interface MarkerHistory{worked:boolean;seen:WeakSet<SplineAnimate>}

/** Authored marker array; traversal stays in SplineAnimate. No update polling,
 * transform writes, or strong references to followers in repeat history. */
@ccclass('Splines.SplineEventTrack')
@menu('Splines/Spline Event Track')
export class SplineEventTrack extends Component{
    static readonly active=new Set<SplineEventTrack>();
    @property({type:SplineContainer,tooltip:'Explicit source spline for every marker.'}) spline:SplineContainer|null=null;
    @property({type:[SplineEventMarker]}) markers:SplineEventMarker[]=[];
    @property({type:[EventHandler],tooltip:'Receives every accepted event from this track.'}) onCross:EventHandler[]=[];
    private history=new WeakMap<SplineEventMarker,MarkerHistory>();
    private readonly callbacks=new SplineEventCallbacks<SplineTrackEvent>();
    public addOnCrossEvent(cb:SplineEventCallback<SplineTrackEvent>,target?:object|null):void{this.callbacks.add(cb,target);}
    public removeOnCrossEvent(cb:SplineEventCallback<SplineTrackEvent>,target?:object|null):void{this.callbacks.remove(cb,target);}
    onEnable():void{if(!EDITOR_NOT_IN_PREVIEW)SplineEventTrack.active.add(this);}
    onDisable():void{SplineEventTrack.active.delete(this);}
    onDestroy():void{this.onDisable();this.callbacks.clear();this.resetEvents();}
    public resetEvents():void{this.history=new WeakMap();}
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
           !this.directionMatches(m,direction))return false;
        let h=this.history.get(m);
        if(m.repeat===EventTrackRepeat.OnceGlobally&&h?.worked||
           m.repeat===EventTrackRepeat.OncePerFollower&&h?.seen.has(follower))return false;
        if(!h){h={worked:false,seen:new WeakSet()};this.history.set(m,h);}
        h.worked=true;h.seen.add(follower);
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
