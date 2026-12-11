import { _decorator, Component, Enum, EventHandler } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import { SplineContainer } from '../Core/SplineContainer';
import { SplineEventCallbacks, type SplineEventCallback } from '../Core/SplineEventCallbacks';
import {buildWorldArcLength} from '../Core/SplineWorldArcLength';
const {ccclass,property,menu,executeInEditMode}=_decorator;
export enum SplineLengthSpace { Local=0, World=1 }
Enum(SplineLengthSpace);
export interface SplineLengthEvent {monitor:SplineLengthMonitor;spline:SplineContainer;previous:number;current:number;delta:number;threshold:number;space:SplineLengthSpace}
/** Dreamteck LengthCalculator-inspired threshold monitor; local by default,
 * with opt-in sampled world length mode. */
@ccclass('Splines.SplineLengthMonitor')
@menu('Splines/Spline Length Monitor')
@executeInEditMode(true)
export class SplineLengthMonitor extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:Enum(SplineLengthSpace),tooltip:'Local (default) or sampled World length including parent transforms.'}) lengthSpace:SplineLengthSpace=SplineLengthSpace.Local;
    @property({min:0,tooltip:'Spline length in the active measurement space (Local by default).'}) threshold=10;
    @property({min:0.000001,tooltip:'Ignore smaller length changes.'}) tolerance=0.001;
    @property({tooltip:'Check length during gameplay; safe to call checkNow() manually.'}) autoCheck=true;
    @property({type:[EventHandler]}) onChanged:EventHandler[]=[];
    @property({type:[EventHandler]}) onGrowing:EventHandler[]=[];
    @property({type:[EventHandler]}) onShrinking:EventHandler[]=[];
    @property({type:[EventHandler]}) onCrossAbove:EventHandler[]=[];
    @property({type:[EventHandler]}) onCrossBelow:EventHandler[]=[];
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
    onDestroy():void{this._changedCallbacks.clear();this._growingCallbacks.clear();this._shrinkingCallbacks.clear();this._crossAboveCallbacks.clear();this._crossBelowCallbacks.clear();}
    public reset():void{
        this._worldCache=null;this._previousSpline=this.getSpline();this._previousSpace=this.lengthSpace;this._previous=this.measure(this._previousSpline);
    }
    onDisable():void{this._previous=null;this._previousSpline=null;this._previousSpace=null;this._worldCache=null;}
    /** Returns delta; no gameplay callbacks in Scene Editor. */
    public checkNow():number{
        const spline=this.getSpline(),length=this.measure(spline);
        if(!spline||length===null){this._previous=null;this._previousSpline=null;this._previousSpace=null;return 0;}
        if(this._previous===null||this._previousSpline!==spline||this._previousSpace!==this.lengthSpace){
            this._previousSpline=spline;this._previousSpace=this.lengthSpace;this._previous=length;return 0;
        }
        const previous=this._previous,delta=length-previous;
        if(!Number.isFinite(delta)||Math.abs(delta)<Math.max(1e-8,Number.isFinite(this.tolerance)?this.tolerance:.001))return 0;
        this._previous=length;
        if(EDITOR_NOT_IN_PREVIEW)return delta;
        const payload:SplineLengthEvent={monitor:this,spline,previous,current:length,delta,threshold:this.threshold,space:this.lengthSpace};
        EventHandler.emitEvents(this.onChanged,payload);this._changedCallbacks.emit(payload);this.node.emit('spline-length-change',payload);
        if(delta>0){EventHandler.emitEvents(this.onGrowing,payload);this._growingCallbacks.emit(payload);this.node.emit('spline-length-grow',payload);}
        else {EventHandler.emitEvents(this.onShrinking,payload);this._shrinkingCallbacks.emit(payload);this.node.emit('spline-length-shrink',payload);}
        if(previous<this.threshold&&length>=this.threshold){
            EventHandler.emitEvents(this.onCrossAbove,payload);this._crossAboveCallbacks.emit(payload);this.node.emit('spline-length-above',payload);
        }else if(previous>this.threshold&&length<=this.threshold){
            EventHandler.emitEvents(this.onCrossBelow,payload);this._crossBelowCallbacks.emit(payload);this.node.emit('spline-length-below',payload);
        }
        return delta;
    }
    update():void{if(this.autoCheck)this.checkNow();}
}
