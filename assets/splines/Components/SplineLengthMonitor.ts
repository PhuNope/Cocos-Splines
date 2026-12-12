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
export type SplineLengthBaselineStatus='inactive'|'unavailable'|'pending'|'ready';
export type SplineLengthThresholdStatus='invalid'|'disabled'|'pending'|'ready';
export interface SplineLengthThresholdDiagnostics{
    id:string|null;index:number|null;status:SplineLengthThresholdStatus;
    threshold:number|null;hysteresis:number|null;lowerThreshold:number|null;upperThreshold:number|null;
    baselineLength:number|null;
    /** Zero hysteresis uses legacy strict previous-sample comparisons, not a latch. */
    latchedSide:'above'|'below'|null;
    sampleSide:'above'|'equal'|'below'|null;
}
export interface SplineLengthDiagnostics{
    space:SplineLengthSpace|null;baselineStatus:SplineLengthBaselineStatus;
    /** Last ordinary change/reset baseline, not a fresh measurement. */
    lengthBaseline:number|null;
    effectiveTolerance:number;autoCheck:boolean;
    primary:SplineLengthThresholdDiagnostics;
    additionalStatus:'valid'|'invalid';
    thresholds:SplineLengthThresholdDiagnostics[];
}
interface ThresholdConfig{threshold:number;hysteresis:number;lower:number;upper:number}
interface PreparedThresholdRow{row:SplineLengthThreshold;config:ThresholdConfig;index:number}
function sameThresholdConfig(a:ThresholdConfig|null,b:ThresholdConfig):boolean{
    return a!==null&&a.threshold===b.threshold&&a.hysteresis===b.hysteresis;
}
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
    @property({tooltip:'Show recorded runtime threshold baselines and latch markers on the selected ruler.'}) showHysteresisState=false;
    private readonly _thresholdCallbacks=new SplineEventCallbacks<SplineLengthThresholdEvent>();
    public AddOnThresholdCrossEvent(cb:SplineEventCallback<SplineLengthThresholdEvent>,target?:object|null):void{this._thresholdCallbacks.add(cb,target);}
    public RemoveOnThresholdCrossEvent(cb:SplineEventCallback<SplineLengthThresholdEvent>,target?:object|null):void{this._thresholdCallbacks.remove(cb,target);}
    private readonly _rowStates=new Map<SplineLengthThreshold,RowState>();
    private _checking=false;
    private effectiveTolerance():number{
        return Math.max(1e-8,Number.isFinite(this.tolerance)?this.tolerance:.001);
    }
    /** Shared validation; does not read or change event history. */
    private prepareThresholdRows():PreparedThresholdRow[]|null{
        if(!Array.isArray(this.thresholds)||this.thresholds.length>MAX_LENGTH_THRESHOLDS)return null;
        const rows=this.thresholds,ids=new Set<string>(),prepared:PreparedThresholdRow[]=[];
        for(let index=0;index<rows.length;index++){
            const row=rows[index];
            if(!row||typeof row.id!=='string'||!row.id.trim()||row.id.length>64||/[\u0000-\u001f\u007f]/.test(row.id)||
                ids.has(row.id)||typeof row.enabled!=='boolean'||!Array.isArray(row.onCrossAbove)||!Array.isArray(row.onCrossBelow)){
                return null;
            }
            const config=lengthThresholdConfig(row.threshold,row.hysteresis);
            if(!config){return null;}
            ids.add(row.id);prepared.push({row,config,index});
        }
        return prepared;
    }
    /** Validate all rows before updating any latch; malformed arrays fail
     * closed only for additional thresholds, not the primary monitor. */
    private sampleThresholdRows(spline:SplineContainer|null,length:number|null,accepted:boolean,reset=false):RowDispatch[]{
        if(reset)this._rowStates.clear();
        if(!spline||length===null){
            this._rowStates.clear();return [];
        }
        const prepared=this.prepareThresholdRows();
        if(!prepared){this._rowStates.clear();return [];}
        const next=new Map<SplineLengthThreshold,RowState>(),dispatch:RowDispatch[]=[];
        for(const {row,config,index} of prepared){
            if(!row.enabled)continue;
            const state=this._rowStates.get(row);
            if(!state||state.id!==row.id||!sameThresholdConfig(state.config,config)){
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
        if(!config||!old||previous===null||!sameThresholdConfig(old,config)){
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
    /** Detached read-only view of recorded baselines, not live geometry.
     * A ready baseline may be older than the current pose/length. No sampling,
     * rebaseline, crossing prediction, event dispatch or Scene writes. */
    public getLengthDiagnostics():SplineLengthDiagnostics{
        const space=this.lengthSpace===SplineLengthSpace.Local||this.lengthSpace===SplineLengthSpace.World?this.lengthSpace:null;
        let baselineStatus:SplineLengthBaselineStatus='pending';
        if(this.enabled===false||this.node?.isValid===false||this.node?.activeInHierarchy===false)baselineStatus='inactive';
        else if(space===null)baselineStatus='unavailable';
        else{
            const spline=this.getSpline();
            if(!spline||spline.enabled===false||spline.node?.isValid===false||spline.node?.activeInHierarchy===false)
                baselineStatus='unavailable';
            else if(this._previous!==null&&this._previousSpline===spline&&this._previousSpace===space)
                baselineStatus='ready';
        }
        const ready=baselineStatus==='ready';
        const describe=(id:string|null,index:number|null,config:ThresholdConfig|null,enabled:boolean,
            previous:number|null,above:boolean):SplineLengthThresholdDiagnostics=>{
            const status:SplineLengthThresholdStatus=!config?'invalid':!enabled?'disabled':
                ready&&previous!==null?'ready':'pending';
            const baselineLength=status==='ready'?previous:null;
            return {id,index,status,threshold:config?.threshold??null,hysteresis:config?.hysteresis??null,
                lowerThreshold:config?.lower??null,upperThreshold:config?.upper??null,baselineLength,
                latchedSide:baselineLength!==null&&config&&config.hysteresis>0?(above?'above':'below'):null,
                sampleSide:baselineLength===null||!config?null:baselineLength===config.threshold?'equal':
                    baselineLength>config.threshold?'above':'below'};
        };
        const config=this.thresholdConfig();
        const primary=describe(null,null,config,true,config&&sameThresholdConfig(this._thresholdConfig,config)?
            this._thresholdPrevious:null,this._thresholdAbove);
        const prepared=this.prepareThresholdRows();
        const thresholds=(prepared??[]).map(({row,config,index})=>{
            const state=this._rowStates.get(row),matches=state&&state.id===row.id&&sameThresholdConfig(state.config,config);
            return describe(row.id,index,config,row.enabled,matches?state.previous:null,matches?state.above:false);
        });
        return {space,baselineStatus,lengthBaseline:ready?this._previous:null,effectiveTolerance:this.effectiveTolerance(),
            autoCheck:this.autoCheck===true,primary,additionalStatus:prepared?'valid':'invalid',thresholds};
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
    onDestroy():void{this.onDisable();this._changedCallbacks.clear();this._growingCallbacks.clear();this._shrinkingCallbacks.clear();this._crossAboveCallbacks.clear();this._crossBelowCallbacks.clear();this._thresholdCallbacks.clear();this._rowStates.clear();}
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
        const accepted=Number.isFinite(delta)&&Math.abs(delta)>=this.effectiveTolerance();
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
