import { SplineEventCallbacks, type SplineEventCallback } from '../Core/SplineEventCallbacks';
import {splineTrafficGate} from '../Core/SplineTrafficGate';
import { _decorator, Component, Enum, EventHandler } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplineJunctionGizmos} from '../Editor/SplineMarkerGizmos';
import { SplineContainer } from '../Core/SplineContainer';
import { SplinePositionMode, toNormalizedDistance } from '../Core/SplinePosition';
import type { SplineAnimate } from './SplineAnimate';
import type { Direction } from '../Core/SplineTraversal';
import {JunctionLaneMapMemo,inspectJunctionLaneMap,getJunctionLaneTableMap} from '../Core/SplineLaneLayout';
import type {JunctionLaneMap,JunctionLaneTransfer,JunctionLaneReport,JunctionLaneMapCacheStats,JunctionLaneTable} from '../Core/SplineLaneLayout';
const {ccclass,property,menu}= _decorator;
// Weak ownership avoids serialized/cache lifetime coupling, including prototype adapters.
const laneMapMemos=new WeakMap<SplineJunction,JunctionLaneMapMemo>();

export enum JunctionExitDirection { Preserve=0, Forward=1, Backward=2 }
/** Manual, per-exit signal; Green is default for existing scenes. */
export enum JunctionTrafficSignal { Green=0, Red=1, Yellow=2 }
Enum(JunctionExitDirection);Enum(JunctionTrafficSignal);Enum(SplinePositionMode);

/** One logical connection into or out of a junction. These do NOT move the knots;
 * align knot positions manually when a physically continuous fork is required.
 */
@ccclass('Splines.SplineJunctionLink')
export class SplineJunctionLink {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:Enum(SplinePositionMode),tooltip:'Normalized Distance (legacy), Distance in spline-local units or geometric spline t.'})
    positionMode:SplinePositionMode=SplinePositionMode.NormalizedDistance;
    @property({range:[0,1,0.001],slide:true,tooltip:'0..1 coordinate for Normalized Distance or Spline t mode.'}) progress=0;
    @property({min:0,tooltip:'Absolute distance from beginning; applies only in Distance mode.'}) distance=0;
    /** Opt-in admission gate. 0 = unlimited (backward-compatible).
     * Counts followers admitted through this exit, not all objects on spline.
     */
    @property({min:0,step:1,tooltip:'Traffic capacity for this destination link.'})
    maxFollowers=0;
    @property({type:Enum(JunctionTrafficSignal),tooltip:'Green (default): admit opted-in followers.'})
    trafficSignal:JunctionTrafficSignal=JunctionTrafficSignal.Green;
    @property({min:1,max:32,step:1,tooltip:'Authored lane layout for Junction mapping only (not road mesh).'})
    laneCount=2;
    @property({min:.05,max:100,tooltip:'Lane spacing in spline frame X for Junction mapping.'})
    laneWidth=3.5;
    public getProgress():number{return this.spline?toNormalizedDistance(this.spline,this.positionMode,this.progress,this.distance):0;}
    @property({type:Enum(JunctionExitDirection),tooltip:'Applied when this link is chosen as destination.'}) exitDirection:JunctionExitDirection=JunctionExitDirection.Preserve;
}

/** Directed mapping: indices refer to the authored Connections array. */
@ccclass('Splines.SplineJunctionLaneMapping')
export class SplineJunctionLaneMapping {
    @property({min:0,max:31,step:1,tooltip:'Source connection index.'}) entryIndex=0;
    @property({min:0,max:31,step:1,tooltip:'Destination connection index.'}) exitIndex=1;
    @property({min:0,max:31,step:1,tooltip:'Source frame-X lane ID.'}) fromLane=0;
    @property({min:0,max:31,step:1,tooltip:'Destination frame-X lane ID.'}) toLane=0;
}
export type JunctionLaneMappingValidation=
    {status:'disabled'}|{status:'valid';connections:number;rows:number}|{status:'invalid';error:string};
export type JunctionLaneMappingQuery=
    {status:'disabled'}|{status:'unmapped'}|{status:'mapped';transfer:JunctionLaneTransfer}|{status:'invalid';error:string};

export type JunctionLaneMappingReport=
    {status:'disabled'}|{status:'invalid';error:string}|({status:'valid'}&JunctionLaneReport);

export interface JunctionEvent {
    junction:SplineJunction;follower:SplineAnimate;target:import('cc').Node;
    entryIndex:number;exitIndex:number;spline:SplineContainer;progress:number;direction:Direction;
    distance:number;t:number;
    nextSpline?:SplineContainer;nextProgress?:number;nextDistance?:number;nextT?:number;
}
/** Connect multiple splines through distance-parameterized links.
 * Route choice is on the follower (Off / First Other / Round Robin / Manual).
 * No global editor panel: edit `connections` in this component's Inspector.
 */
@ccclass('Splines.SplineJunction')
@menu('Splines/Spline Junction')
@registerGizmos(SplineJunctionGizmos)
export class SplineJunction extends Component {
    static readonly active=new Set<SplineJunction>();
    @property({type:[SplineJunctionLink],tooltip:'At least two links. Each link supports normalized arc Progress, Distance units or Spline t.'})
    connections:SplineJunctionLink[]=[];
    @property({tooltip:'Directed mapping for lane-placed followers; select Junction to inspect Gizmos.'})
    enableLaneMapping=false;
    @property({type:[SplineJunctionLaneMapping],tooltip:'Explicit directed mappings. Review indices after reordering Connections; no reverse fallback.'})
    laneMappings:SplineJunctionLaneMapping[]=[];
    private snapshotLaneMapping():JunctionLaneTable{
        // Keep authored indices, including incomplete links. Never filter
        // and accidentally shift a mapping to a different connection.
        if(!Array.isArray(this.connections)||this.connections.length<2||this.connections.length>32)
            throw Error('Lane mapping requires 2–32 authored connections.');
        for(const link of this.connections){
            if(!link?.spline||link.spline.node?.isValid===false||link.spline.count<2)
                throw Error('Lane mapping requires valid spline references on every connection.');
        }
        let memo=laneMapMemos.get(this);
        if(!memo){memo=new JunctionLaneMapMemo();laneMapMemos.set(this,memo);}
        return memo.readSnapshot(this.connections,this.laneMappings);
    }
    private compileLaneMapping():JunctionLaneMap{return getJunctionLaneTableMap(this.snapshotLaneMapping());}
    /** Immutable detached authoring witness for the Network adapter.
     * Revalidate live references/content every call; disabled tables are ignored. */
    public getLaneMappingSnapshot():JunctionLaneTable|null{
        return this.enableLaneMapping?this.snapshotLaneMapping():null;
    }
    /** Detached operation counters; no geometry or mapping evaluation. */
    public get laneMappingCacheStats():JunctionLaneMapCacheStats{
        return laneMapMemos.get(this)?.stats??{requests:0,hits:0,builds:0,failures:0,retained:false};
    }
    /** Read-only validation for authoring tools; disabled tables are not evaluated. */
    public validateLaneMapping():JunctionLaneMappingValidation{
        if(!this.enableLaneMapping)return {status:'disabled'};
        try{
            this.compileLaneMapping();
            return {status:'valid',connections:this.connections.length,rows:this.laneMappings.length};
        }catch(e){return {status:'invalid',error:e instanceof Error?e.message:String(e)};}
    }
    /** Fresh authoring report. No routing, admission, scene or follower writes. */
    public inspectLaneMapping():JunctionLaneMappingReport{
        if(!this.enableLaneMapping)return {status:'disabled'};
        try{
            const compiled=this.compileLaneMapping();
            return {status:'valid',...inspectJunctionLaneMap(this.connections,this.laneMappings,compiled)};
        }catch(e){return {status:'invalid',error:e instanceof Error?e.message:String(e)};}
    }
    /** Read-only fresh snapshot. No picking, traffic admission or follower writes. */
    public queryLaneMapping(entryIndex:number,exitIndex:number,fromLane:number):JunctionLaneMappingQuery{
        if(!this.enableLaneMapping)return {status:'disabled'};
        try{
            const transfer=this.compileLaneMapping().resolve(entryIndex,exitIndex,fromLane);
            return transfer?{status:'mapped',transfer}:{status:'unmapped'};
        }catch(e){return {status:'invalid',error:e instanceof Error?e.message:String(e)};}
    }
    @property({type:[EventHandler],tooltip:'Called when a follower arrives. Handler may call follower.requestJunctionExit(index).'})
    onReach:EventHandler[]=[];
    @property({type:[EventHandler],tooltip:'Called only after switching to another spline.'})
    onSwitch:EventHandler[]=[];
    private readonly _reachCallbacks=new SplineEventCallbacks<JunctionEvent>();
    private readonly _switchCallbacks=new SplineEventCallbacks<JunctionEvent>();
    private _lastExit=-1;
    /** Subscribe/unsubscribe to Reach without modifying serialized Inspector events. */
    public AddOnReachEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this._reachCallbacks.add(cb,target);}
    public RemoveOnReachEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this._reachCallbacks.remove(cb,target);}
    public addOnReachEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this.AddOnReachEvent(cb,target);}
    public removeOnReachEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this.RemoveOnReachEvent(cb,target);}
    /** Subscribe/unsubscribe to Switch without modifying serialized Inspector events. */
    public AddOnSwitchEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this._switchCallbacks.add(cb,target);}
    public RemoveOnSwitchEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this._switchCallbacks.remove(cb,target);}
    public addOnSwitchEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this.AddOnSwitchEvent(cb,target);}
    public removeOnSwitchEvent(cb:SplineEventCallback<JunctionEvent>,target?:object|null):void{this.RemoveOnSwitchEvent(cb,target);}
    onEnable():void{if(!EDITOR_NOT_IN_PREVIEW)SplineJunction.active.add(this);}
    /** Safe manual signal control. Does not modify a follower or force a
     * crossing; waiting followers observe Green at the next update.
     */
    public setTrafficSignal(exitIndex:number,state:JunctionTrafficSignal):boolean{
        if(!Number.isInteger(exitIndex)||exitIndex<0||exitIndex>=this.connections.length||
           (state!==JunctionTrafficSignal.Green&&state!==JunctionTrafficSignal.Red&&
            state!==JunctionTrafficSignal.Yellow))
            return false;
        const link=this.connections[exitIndex];
        if(!link||link.trafficSignal===state)return false;
        const previous=link.trafficSignal;
        link.trafficSignal=state;
        this.node.emit('spline-traffic-signal-changed',{
            junction:this,exitIndex,previous,state,
        });
        return true;
    }
    public getTrafficSignal(exitIndex:number):JunctionTrafficSignal|null{
        const link=this.connections[exitIndex];
        return link&&(link.trafficSignal===JunctionTrafficSignal.Green||
            link.trafficSignal===JunctionTrafficSignal.Red||
            link.trafficSignal===JunctionTrafficSignal.Yellow)?link.trafficSignal:null;
    }
    onDisable():void{laneMapMemos.get(this)?.clear();SplineJunction.active.delete(this);splineTrafficGate.releaseJunction(this);}
    onDestroy():void{laneMapMemos.delete(this);SplineJunction.active.delete(this);splineTrafficGate.releaseJunction(this);this._reachCallbacks.clear();this._switchCallbacks.clear();}
    /** Valid links for runtime; entries retain their serialized index. */
    public entries():Array<{index:number;link:SplineJunctionLink}> {
        return this.connections.map((link,index)=>({index,link})).filter(x=>!!x.link?.spline&&x.link.spline.count>1);
    }
    public reaches(follower:SplineAnimate,entryIndex:number,direction:Direction):void{
        const link=this.connections[entryIndex];if(!link?.spline)return;
        const payload:JunctionEvent={junction:this,follower,target:follower.target||follower.node,entryIndex,exitIndex:-1,
            spline:link.spline,progress:link.getProgress(),distance:link.getProgress()*link.spline.length,
            t:link.spline.tAtProgress(link.getProgress()),direction};
        EventHandler.emitEvents(this.onReach,payload);
        this._reachCallbacks.emit(payload);
        this.node.emit('spline-junction',payload);
        follower.node.emit('spline-junction',payload);
    }
    /** choice = 'first' | 'roundRobin' | index (manual); excludes entry index. */
    public pick(entryIndex:number,choice:'first'|'roundRobin'|number):{index:number;link:SplineJunctionLink}|null{
        const choices=this.entries().filter(e=>e.index!==entryIndex);
        if(!choices.length)return null;
        if(typeof choice==='number')return choices.find(e=>e.index===choice)||null;
        if(choice==='first')return choices[0];
        const at=choices.findIndex(x=>x.index>this._lastExit);
        const result=choices[at<0?0:at];this._lastExit=result.index;
        return result;
    }
    public switched(follower:SplineAnimate,entryIndex:number,exitIndex:number,direction:Direction):void{
        const from=this.connections[entryIndex],to=this.connections[exitIndex];
        if(!from?.spline||!to?.spline)return;
        const payload:JunctionEvent={junction:this,follower,target:follower.target||follower.node,
            entryIndex,exitIndex,spline:from.spline,progress:from.getProgress(),distance:from.getProgress()*from.spline.length,
            t:from.spline.tAtProgress(from.getProgress()),direction,
            nextSpline:to.spline,nextProgress:to.getProgress(),
            nextDistance:to.getProgress()*to.spline.length,nextT:to.spline.tAtProgress(to.getProgress())};
        EventHandler.emitEvents(this.onSwitch,payload);
        this._switchCallbacks.emit(payload);
        this.node.emit('spline-junction-switch',payload);
        follower.node.emit('spline-junction-switch',payload);
    }
}
