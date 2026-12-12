import { _decorator, Component, Enum, EventHandler } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplineLengthMonitorGizmos} from '../Editor/SplineLengthMonitorGizmos';
import { SplineContainer } from '../Core/SplineContainer';
import { SplineEventCallbacks, type SplineEventCallback } from '../Core/SplineEventCallbacks';
import {buildWorldArcLength} from '../Core/SplineWorldArcLength';
const {ccclass,property,menu,executeInEditMode}=_decorator;
export enum SplineLengthSpace { Local=0, World=1 }
Enum(SplineLengthSpace);
export interface SplineLengthEvent {monitor:SplineLengthMonitor;spline:SplineContainer;previous:number;current:number;delta:number;threshold:number;space:SplineLengthSpace;hysteresis:number;lowerThreshold:number|null;upperThreshold:number|null}
export const MAX_LENGTH_THRESHOLDS=64;
@ccclass('Splines.SplineLengthThreshold')
export class SplineLengthThreshold{
    @property({tooltip:'Unique non-empty ID within this monitor.'}) id='threshold';
    @property enabled=true;
    @property({min:0}) threshold=10;
    @property({min:0}) hysteresis=0;
    @property({type:[EventHandler]}) onCrossAbove:EventHandler[]=[];
    @property({type:[EventHandler]}) onCrossBelow:EventHandler[]=[];
}
export interface SplineLengthThresholdEvent extends SplineLengthEvent{
    id:string;index:number;direction:'above'|'below';
}
interface ThresholdConfig{threshold:number;hysteresis:number;lower:number;upper:number}
interface RowState{config:ThresholdConfig;id:string;above:boolean;previous:number}
interface RowDispatch{payload:SplineLengthThresholdEvent;handlers:EventHandler[]}
function lengthThresholdConfig(threshold:number,hysteresis:number):ThresholdConfig|null{
    const upper=threshold+hysteresis;
    if(!Number.isFinite(threshold)||threshold<0||!Number.isFinite(hysteresis)||hysteresis<0||!Number.isFinite(upper))return null;
    return {threshold,hysteresis,lower:Math.max(0,threshold-hysteresis),upper};
}
function thresholdDirection(config:ThresholdConfig,above:boolean,previous:number,length:number):'above'|'below'|null{
    if(config.hysteresis===0){
        if(previous<config.threshold&&length>=config.threshold)return 'above';
        if(previous>config.threshold&&length<=config.threshold)return 'below';
    }else{
        if(!above&&length>=config.upper)return 'above';
        if(above&&length<=config.lower)return 'below';
    }
    return null;
}
/** Dreamteck LengthCalculator-inspired threshold monitor; local by default,
 * with opt-in sampled world length mode. */
@ccclass('Splines.SplineLengthMonitor')
@menu('Splines/Spline Length Monitor')
@executeInEditMode(true)
@registerGizmos(SplineLengthMonitorGizmos)
export class SplineLengthMonitor extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:Enum(SplineLengthSpace),tooltip:'Local (default) or sampled World length including parent transforms.'}) lengthSpace:SplineLengthSpace=SplineLengthSpace.Local;
    @property({min:0,tooltip:'Spline length in the active measurement space (Local by default).'}) threshold=10;
    @property({min:0,tooltip:'Threshold deadband half-width. Zero preserves legacy crossings.'}) hysteresis=0;
    @property({min:0.000001,tooltip:'Ignore smaller length changes.'}) tolerance=0.001;
    @property({tooltip:'Check length during gameplay; safe to call checkNow() manually.'}) autoCheck=true;
    @property({type:[EventHandler]}) onChanged:EventHandler[]=[];
    @property({type:[EventHandler]}) onGrowing:EventHandler[]=[];
    @property({type:[EventHandler]}) onShrinking:EventHandler[]=[];
    @property({type:[EventHandler]}) onCrossAbove:EventHandler[]=[];
    @property({type:[EventHandler]}) onCrossBelow:EventHandler[]=[];
    @property({type:[SplineLengthThreshold],tooltip:'Additional independent thresholds; unique IDs, up to 64 rows.'}) thresholds:SplineLengthThreshold[]=[];
    @property({tooltip:'Draw a selected-only length and threshold ruler in the Scene.'}) showGizmos=false;
    private readonly _thresholdCallbacks=new SplineEventCallbacks<SplineLengthThresholdEvent>();
    public AddOnThresholdCrossEvent(cb:SplineEventCallback<SplineLengthThresholdEvent>,target?:object|null):void{this._thresholdCallbacks.add(cb,target);}
    public RemoveOnThresholdCrossEvent(cb:SplineEventCallback<SplineLengthThresholdEvent>,target?:object|null):void{this._thresholdCallbacks.remove(cb,target);}
    private readonly _rowStates=new Map<SplineLengthThreshold,RowState>();
    private _checking=false;
    /** Validate all rows before updating any latch; malformed arrays fail
     * closed only for additional thresholds, not the primary monitor. */
    private sampleThresholdRows(spline:SplineContainer|null,length:number|null,accepted:boolean,reset=false):RowDispatch[]{
        if(reset)this._rowStates.clear();
        if(!spline||length===null||!Array.isArray(this.thresholds)||this.thresholds.length>MAX_LENGTH_THRESHOLDS){
            this._rowStates.clear();return [];
        }
        const rows=this.thresholds,ids=new Set<string>(),prepared:{row:SplineLengthThreshold;config:ThresholdConfig;index:number}[]=[];
        for(let index=0;index<rows.length;index++){
            const row=rows[index];
            if(!row||typeof row.id!=='string'||!row.id.trim()||row.id.length>64||/[\u0000-\u001f\u007f]/.test(row.id)||
                ids.has(row.id)||typeof row.enabled!=='boolean'||!Array.isArray(row.onCrossAbove)||!Array.isArray(row.onCrossBelow)){
                this._rowStates.clear();return [];
            }
            const config=lengthThresholdConfig(row.threshold,row.hysteresis);
            if(!config){this._rowStates.clear();return [];}
            ids.add(row.id);if(row.enabled)prepared.push({row,config,index});
        }
        const next=new Map<SplineLengthThreshold,RowState>(),dispatch:RowDispatch[]=[];
        for(const {row,config,index} of prepared){
            const state=this._rowStates.get(row);
            if(!state||state.id!==row.id||state.config.threshold!==config.threshold||state.config.hysteresis!==config.hysteresis){
                next.set(row,{id:row.id,config,above:length>=config.threshold,previous:length});continue;
            }
            if(accepted){
                const previous=state.previous,delta=length-previous;
                const direction=delta===0?null:thresholdDirection(config,state.above,previous,length);
                state.previous=length;
                if(direction){
                    state.above=direction==='above';
                    dispatch.push({payload:{monitor:this,spline,previous,current:length,delta,space:this.lengthSpace,
                        threshold:config.threshold,hysteresis:config.hysteresis,lowerThreshold:config.lower,upperThreshold:config.upper,
                        id:row.id,index,direction},handlers:(direction==='above'?row.onCrossAbove:row.onCrossBelow).slice()});
                }
            }
            next.set(row,state);
        }
        this._rowStates.clear();for(const [row,state] of next)this._rowStates.set(row,state);
        return dispatch;
    }
    private readonly _changedCallbacks=new SplineEventCallbacks<SplineLengthEvent>();
    private readonly _growingCallbacks=new SplineEventCallbacks<SplineLengthEvent>();
    private readonly _shrinkingCallbacks=new SplineEventCallbacks<SplineLengthEvent>();
    private readonly _crossAboveCallbacks=new SplineEventCallbacks<SplineLengthEvent>();
    private readonly _crossBelowCallbacks=new SplineEventCallbacks<SplineLengthEvent>();
    public AddOnChangedEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._changedCallbacks.add(cb,target);}
    public RemoveOnChangedEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._changedCallbacks.remove(cb,target);}
    public AddOnGrowingEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._growingCallbacks.add(cb,target);}
    public RemoveOnGrowingEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._growingCallbacks.remove(cb,target);}
    public AddOnShrinkingEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._shrinkingCallbacks.add(cb,target);}
    public RemoveOnShrinkingEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._shrinkingCallbacks.remove(cb,target);}
    public AddOnCrossAboveEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._crossAboveCallbacks.add(cb,target);}
    public RemoveOnCrossAboveEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._crossAboveCallbacks.remove(cb,target);}
    public AddOnCrossBelowEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._crossBelowCallbacks.add(cb,target);}
    public RemoveOnCrossBelowEvent(cb:SplineEventCallback<SplineLengthEvent>,target?:object|null):void{this._crossBelowCallbacks.remove(cb,target);}
    private _previous:number|null=null;
    private _previousSpline:SplineContainer|null=null;
    private _previousSpace:SplineLengthSpace|null=null;
    private _thresholdConfig:ThresholdConfig|null=null;
    private _thresholdAbove=false;
    private _thresholdPrevious:number|null=null;
    private thresholdConfig():ThresholdConfig|null{return lengthThresholdConfig(this.threshold,this.hysteresis);}
    private baselineThreshold(length:number|null):void{
        this._thresholdConfig=this.thresholdConfig();
        this._thresholdPrevious=this._thresholdConfig===null?null:length;
        this._thresholdAbove=length!==null&&this._thresholdConfig!==null&&length>=this._thresholdConfig.threshold;
    }
    /** Decide once before any callbacks. Invalid settings suppress crossings,
     * not ordinary change/grow/shrink events. Positive deadband retains its
     * latched side even while the accepted length is inside the band. */
    private thresholdCrossing(length:number,accepted:boolean):{direction:'above'|'below';previous:number}|null{
        const config=this.thresholdConfig(),old=this._thresholdConfig,previous=this._thresholdPrevious;
        if(!config||!old||previous===null||config.threshold!==old.threshold||config.hysteresis!==old.hysteresis){
            this.baselineThreshold(length);return null;
        }
        if(!accepted)return null;
        // A config edit can rebaseline even on a tolerance-rejected sample.
        // Keep this baseline independent of ordinary length-change reporting,
        // just as additional threshold rows do.
        this._thresholdPrevious=length;
        const direction=length===previous?null:thresholdDirection(config,this._thresholdAbove,previous,length);
        if(direction)this._thresholdAbove=direction==='above';
        return direction?{direction,previous}:null;
    }
    private _worldCache:{spline:SplineContainer;revision:string;matrix:number[];segments:number;samples:number;length:number}|null=null;
    /** Explicit script API; reset baseline instead of comparing unlike units.
     * Inspector/serialized field writes are detected on the next check. */
    public setLengthSpace(space:SplineLengthSpace):void{
        if(space!==SplineLengthSpace.Local&&space!==SplineLengthSpace.World)throw Error('Invalid length space.');
        if(space===this.lengthSpace)return;
        this.lengthSpace=space;this.reset();
    }
    public get currentLength():number{return this.measure(this.getSpline())??0;}
    /** null means unavailable; unlike currentLength, distinguishes invalid from zero. */
    public measureLength():number|null{return this.measure(this.getSpline());}
    private measure(spline:SplineContainer|null):number|null{
        if((this.lengthSpace!==SplineLengthSpace.Local&&this.lengthSpace!==SplineLengthSpace.World)||!spline||spline.enabled===false||spline.node?.isValid===false||spline.node?.activeInHierarchy===false){
            this._worldCache=null;return null;
        }
        try{
            const local=spline.length;
            if(!Number.isFinite(local)||local<0)throw Error('Invalid local length.');
            if(this.lengthSpace===SplineLengthSpace.Local)return local;
            const revision=spline.getRevision(),segments=spline.segmentCount,samples=spline.samplesPerCurve;
            const w=spline.node.worldMatrix;
            const matrix=[w.m00,w.m01,w.m02,w.m03,w.m04,w.m05,w.m06,w.m07,w.m08,w.m09,w.m10,w.m11,w.m12,w.m13,w.m14,w.m15];
            if(!matrix.every(Number.isFinite))throw Error('Invalid world matrix.');
            const cached=this._worldCache;
            if(cached&&cached.spline===spline&&cached.revision===revision&&cached.segments===segments&&
               cached.samples===samples&&matrix.every((x,i)=>x===cached.matrix[i]))return cached.length;
            let length=0;
            if(segments>0){
                const arc=buildWorldArcLength(p=>spline.evaluateWorldPosition(p),segments,samples,true);
                length=arc[arc.length-1].distance;
            }else if(local!==0||segments!==0)throw Error('Invalid spline segments.');
            this._worldCache={spline,revision,matrix,segments,samples,length};return length;
        }catch{this._worldCache=null;return null;}
    }
    public getSpline():SplineContainer|null{return this.spline||this.node.parent?.getComponent(SplineContainer)||this.getComponent(SplineContainer)||null;}
    onEnable():void{this.reset();}
    onDestroy():void{this._changedCallbacks.clear();this._growingCallbacks.clear();this._shrinkingCallbacks.clear();this._crossAboveCallbacks.clear();this._crossBelowCallbacks.clear();this._thresholdCallbacks.clear();this._rowStates.clear();}
    public reset():void{
        this._worldCache=null;this._previousSpline=this.getSpline();this._previousSpace=this.lengthSpace;this._previous=this.measure(this._previousSpline);this.baselineThreshold(this._previous);this.sampleThresholdRows(this._previousSpline,this._previous,false,true);
    }
    onDisable():void{this._previous=null;this._previousSpline=null;this._previousSpace=null;this._worldCache=null;this.baselineThreshold(null);this._rowStates.clear();}
    /** Returns delta; no gameplay callbacks in Scene Editor. */
    public checkNow():number{
        if(this._checking)return 0;
        this._checking=true;try{return this.checkLength();}finally{this._checking=false;}
    }
    private checkLength():number{
        const spline=this.getSpline(),length=this.measure(spline);
        if(!spline||length===null){this._previous=null;this._previousSpline=null;this._previousSpace=null;this.baselineThreshold(null);this._rowStates.clear();return 0;}
        if(this._previous===null||this._previousSpline!==spline||this._previousSpace!==this.lengthSpace){
            this._previousSpline=spline;this._previousSpace=this.lengthSpace;this._previous=length;this.baselineThreshold(length);this.sampleThresholdRows(spline,length,false,true);return 0;
        }
        const previous=this._previous,delta=length-previous;
        const accepted=Number.isFinite(delta)&&Math.abs(delta)>=Math.max(1e-8,Number.isFinite(this.tolerance)?this.tolerance:.001);
        const crossing=this.thresholdCrossing(length,accepted);
        const rowDispatch=this.sampleThresholdRows(spline,length,accepted);
        if(!accepted)return 0;
        this._previous=length;
        if(EDITOR_NOT_IN_PREVIEW)return delta;
        const config=this._thresholdConfig;
        const payload:SplineLengthEvent={monitor:this,spline,previous,current:length,delta,threshold:this.threshold,space:this.lengthSpace,
            hysteresis:this.hysteresis,lowerThreshold:config?.lower??null,upperThreshold:config?.upper??null};
        // Capture the crossing's own previous length before ordinary callbacks.
        const crossingPayload=crossing?{...payload,previous:crossing.previous,delta:length-crossing.previous}:null;
        EventHandler.emitEvents(this.onChanged,payload);this._changedCallbacks.emit(payload);this.node.emit('spline-length-change',payload);
        if(delta>0){EventHandler.emitEvents(this.onGrowing,payload);this._growingCallbacks.emit(payload);this.node.emit('spline-length-grow',payload);}
        else {EventHandler.emitEvents(this.onShrinking,payload);this._shrinkingCallbacks.emit(payload);this.node.emit('spline-length-shrink',payload);}
        if(crossing?.direction==='above'&&crossingPayload){
            EventHandler.emitEvents(this.onCrossAbove,crossingPayload);this._crossAboveCallbacks.emit(crossingPayload);this.node.emit('spline-length-above',crossingPayload);
        }else if(crossing?.direction==='below'&&crossingPayload){
            EventHandler.emitEvents(this.onCrossBelow,crossingPayload);this._crossBelowCallbacks.emit(crossingPayload);this.node.emit('spline-length-below',crossingPayload);
        }
        for(const {payload:event,handlers} of rowDispatch){
            EventHandler.emitEvents(handlers,{...event});this._thresholdCallbacks.emit({...event});this.node.emit('spline-length-threshold-cross',{...event});
        }
        return delta;
    }
    update():void{if(this.autoCheck)this.checkNow();}
}
