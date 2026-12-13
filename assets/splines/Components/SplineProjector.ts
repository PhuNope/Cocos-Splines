import { _decorator, Component, Node, Vec3, Quat, EventHandler } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplineProjectorGizmos} from '../Editor/SplineProjectorGizmos';
import { SplineContainer } from '../Core/SplineContainer';
import {queryBoundedProjection,resolveTrackingContext,decideTracking,describeProjectionSearchWindow} from '../Core/SplineProjectionPolicy';
import type {TrackingContext,TrackingHit,TrackingDecision,SplineProjectionTrackingOutcome} from '../Core/SplineProjectionPolicy';
export type {SplineProjectionTrackingOutcome} from '../Core/SplineProjectionPolicy';
import { SplineEventCallbacks, type SplineEventCallback } from '../Core/SplineEventCallbacks';
const {ccclass,property,menu,executeInEditMode}=_decorator;
export interface SplineProjectionEvent {
    projector:SplineProjector;
    spline:SplineContainer;
    source:Node;
    worldPosition:Vec3;
    t:number;
    progress:number;
    distance:number;
    separation:number;
}
/** Closest-point projector inspired by Dreamteck SplineProjector.
 * Works with transformed, 2D and non-uniformly scaled curves; does not edit knots.
 */
@ccclass('Splines.SplineProjector')
@menu('Splines/Spline Projector')
@executeInEditMode(true)
@registerGizmos(SplineProjectorGizmos)
export class SplineProjector extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:Node,tooltip:'World position to project; default = this component node.'}) sourceNode:Node|null=null;
    @property({type:Node,tooltip:'Optional separate marker to snap to the nearest spline point.'}) projectedNode:Node|null=null;
    @property({min:16,max:1024,step:1,tooltip:'Coarse samples in WORLD space; refined near candidates. Increase for long looping curves.'}) samples=128;
    @property({tooltip:'Restrict projection to an inclusive geometric T range.'}) useProjectionRange=false;
    @property({range:[0,1,.001],slide:true,tooltip:'Start geometric T (not arc progress). Descending ranges require a closed spline.'}) rangeStartT=0;
    @property({range:[0,1,.001],slide:true,tooltip:'End geometric T. Equal endpoints select a single point.'}) rangeEndT=1;
    @property({tooltip:'Track near the previous geometric T. Overrides fixed projection range.'}) continuousTracking=false;
    @property({range:[0,1,.001],slide:true,tooltip:'Initial geometric T for tracking, not arc progress.'}) trackingSeedT=0;
    @property({range:[.001,.5,.001],slide:true,tooltip:'Search half-width in geometric T around the last accepted hit.'}) trackingHalfWidthT=.05;
    @property({min:0,tooltip:'Maximum accepted world separation in tracking mode. Zero disables loss detection.'}) trackingMaxSeparation=0;
    @property({tooltip:'Try one full-spline query when a valid local hit exceeds the tracking distance limit.'}) trackingAutoReacquire=false;
    @property({tooltip:'Continuously measure nearest point each frame. Call projectNow() manually otherwise.'}) autoProject=true;
    @property({tooltip:'Place Projected Node at closest point (or component node if Projected Node is empty).'}) snapToSpline=false;
    @property({tooltip:'Align the projected target along the nearest tangent.'}) alignToSpline=false;
    @property({tooltip:'Offset relative to spline frame X(right) Y(up) Z(forward).'}) splineOffset=new Vec3();
    @property({min:0,tooltip:'When > 0, On Enter/On Exit fires as source enters/leaves this world-space radius.'}) enterExitRadius=0;
    @property({tooltip:'Fire On Project and node.emit(\'spline-project\') for each gameplay evaluation. Off by default.'}) notifyOnProject=false;
    @property({type:[EventHandler]}) onProject:EventHandler[]=[];
    @property({type:[EventHandler]}) onEnter:EventHandler[]=[];
    @property({type:[EventHandler]}) onExit:EventHandler[]=[];
    @property({tooltip:'Opt-in Editor preview; restores target position/rotation when disabled.'}) previewInEditor=false;
    private readonly _projectCallbacks=new SplineEventCallbacks<SplineProjectionEvent>();
    private readonly _enterCallbacks=new SplineEventCallbacks<SplineProjectionEvent>();
    private readonly _exitCallbacks=new SplineEventCallbacks<SplineProjectionEvent>();
    public AddOnProjectEvent(cb:SplineEventCallback<SplineProjectionEvent>,target?:object|null):void{this._projectCallbacks.add(cb,target);}
    public RemoveOnProjectEvent(cb:SplineEventCallback<SplineProjectionEvent>,target?:object|null):void{this._projectCallbacks.remove(cb,target);}
    public AddOnEnterEvent(cb:SplineEventCallback<SplineProjectionEvent>,target?:object|null):void{this._enterCallbacks.add(cb,target);}
    public RemoveOnEnterEvent(cb:SplineEventCallback<SplineProjectionEvent>,target?:object|null):void{this._enterCallbacks.remove(cb,target);}
    public AddOnExitEvent(cb:SplineEventCallback<SplineProjectionEvent>,target?:object|null):void{this._exitCallbacks.add(cb,target);}
    public RemoveOnExitEvent(cb:SplineEventCallback<SplineProjectionEvent>,target?:object|null):void{this._exitCallbacks.remove(cb,target);}
    private _last:SplineProjectionEvent|null=null;
    private _inside=false;
    private _initialized=false;
    @property({tooltip:'Draw the selected local projection search window and tracking anchor.'}) showProjectionRangeGizmos=false;
    private _tracking:TrackingContext|null=null;
    private _trackingOutcome:SplineProjectionTrackingOutcome='idle';
    /** Outcome of the last tracking evaluation, not a fresh query. */
    public get lastTrackingOutcome():SplineProjectionTrackingOutcome{return this.continuousTracking?this._trackingOutcome:'idle';}
    private _rangeContext:{spline:SplineContainer;source:Node;start:number;end:number;closed:boolean}|null=null;
    private _savedNode:Node|null=null;
    private _savedPosition:Vec3|null=null;
    private _savedRotation:Quat|null=null;
    public get lastProjection():SplineProjectionEvent|null{return this._last;}
    public getSpline():SplineContainer|null{return this.spline||this.node.parent?.getComponent(SplineContainer)||this.getComponent(SplineContainer)||null;}
    private marker():Node{return this.projectedNode||this.node;}
    /** Read-only range query, also used by the selected Gizmos drawer.
     * No target movement, event, or proximity history mutation. */
    public queryRangeProjection(spline:SplineContainer,worldPoint:Vec3):ReturnType<SplineContainer['projectWorldInRange']>|null{
        return queryBoundedProjection(spline,worldPoint,this.rangeStartT,this.rangeEndT,this.samples);
    }
    /** Read-only next local window; does not query or advance tracking. */
    public getProjectionSearchWindow(){
        const spline=this.getSpline(),source=this.sourceNode||this.node;
        if(!spline||spline.count<2||spline.enabled===false||spline.node?.isValid===false||
           spline.node?.activeInHierarchy===false||!source?.isValid||source.activeInHierarchy===false||
           (!this.continuousTracking&&!this.useProjectionRange))return null;
        const context=this.continuousTracking?this.trackingContext(spline,source):null;
        return describeProjectionSearchWindow(spline,context,this.rangeStartT,this.rangeEndT);
    }
    private trackingContext(spline:SplineContainer,source:Node):TrackingContext{
        return resolveTrackingContext(this._tracking,spline,source,this.trackingSeedT,this.trackingHalfWidthT,EDITOR_NOT_IN_PREVIEW);
    }
    private decideTracking(c:TrackingContext,worldPoint:Vec3):TrackingDecision{
        return decideTracking(c,worldPoint,this.samples,this.trackingMaxSeparation,this.trackingAutoReacquire);
    }
    /** Read-only next candidate, including optional reacquisition. No anchor/outcome/event changes. */
    public queryTrackingProjection(spline:SplineContainer,source:Node,worldPoint:Vec3):TrackingHit|null{
        return this.queryTrackingDecision(spline,source,worldPoint).hit;
    }
    /** Candidate for diagnostics, not the last committed tracking outcome. */
    public queryTrackingDecision(spline:SplineContainer,source:Node,worldPoint:Vec3):TrackingDecision{
        try{return this.decideTracking(this.trackingContext(spline,source),worldPoint);}
        catch{return {outcome:'invalid',hit:null};}
    }
    /** Explicit reseed on next evaluation, without sampling, moving or dispatching. */
    public resetProjectionTracking():void{
        this._tracking=null;this._trackingOutcome='idle';this._rangeContext=null;this._initialized=false;this._last=null;
        if(EDITOR_NOT_IN_PREVIEW)this.restore();
    }
    private rejectRangeProjection(outcome:'lost'|'invalid'='invalid'):null{
        if(this.continuousTracking)this._trackingOutcome=outcome;
        this._last=null;this._initialized=false;this._rangeContext=null;
        if(EDITOR_NOT_IN_PREVIEW)this.restore();
        return null;
    }
    public projectNow():SplineProjectionEvent|null{
        const spline=this.getSpline(),source=this.sourceNode||this.node;
        if(!this.continuousTracking&&this._tracking){this._tracking=null;this._trackingOutcome='idle';this._initialized=false;}
        if(!this.useProjectionRange&&this._rangeContext){this._rangeContext=null;this._initialized=false;}
        if(!spline||spline.count<2||!source.isValid)
            return this.useProjectionRange||this.continuousTracking?this.rejectRangeProjection():null;
        let result:ReturnType<SplineContainer['projectWorld']>;
        if(this.continuousTracking){
            if(this._rangeContext){this._rangeContext=null;this._initialized=false;}
            if(source.activeInHierarchy===false)return this.rejectRangeProjection();
            const context=this.trackingContext(spline,source);
            // A changed context invalidates old history even if its first query fails.
            if(context!==this._tracking){this._tracking=context;this._initialized=false;}
            const decision=this.decideTracking(context,source.worldPosition);
            if(decision.hit===null)return this.rejectRangeProjection(decision.outcome);
            // Reacquisition can jump branches even in one tick. Proximity
            // must start a new baseline instead of fabricating a crossing.
            if(decision.outcome==='reacquired')this._initialized=false;
            this._tracking={...context,anchor:decision.hit.t};
            this._trackingOutcome=decision.outcome;
            result=decision.hit;
        }else if(this.useProjectionRange){
            if(source.activeInHierarchy===false)return this.rejectRangeProjection();
            const hit=this.queryRangeProjection(spline,source.worldPosition);
            if(!hit)return this.rejectRangeProjection();
            const old=this._rangeContext;
            if(!old||old.spline!==spline||old.source!==source||old.start!==this.rangeStartT||
               old.end!==this.rangeEndT||old.closed!==spline.closed)this._initialized=false;
            this._rangeContext={spline,source,start:this.rangeStartT,end:this.rangeEndT,closed:spline.closed};
            result=hit;
        }else result=spline.projectWorld(source.worldPosition,this.samples);
        const payload:SplineProjectionEvent={projector:this,spline,source,
            worldPosition:result.worldPosition,t:result.t,progress:result.progress,distance:result.distance,
            separation:Math.sqrt(Math.max(0,result.squaredDistance))};
        this._last=payload;
        if(this.snapToSpline && (!EDITOR_NOT_IN_PREVIEW || this.previewInEditor)){
            const target=this.marker();
            if(target.isValid&&target!==spline.node){
                if(EDITOR_NOT_IN_PREVIEW){
                    if(this._savedNode&&this._savedNode!==target)this.restore();
                    if(!this._savedNode){this._savedNode=target;this._savedPosition=target.worldPosition.clone();this._savedRotation=target.worldRotation.clone();}
                }
                const q=Quat.multiply(new Quat(),spline.node.worldRotation,spline.evaluateRotation(result.progress));
                const p=payload.worldPosition.clone();
                Vec3.add(p,p,Vec3.transformQuat(new Vec3(),this.splineOffset,q));
                target.setWorldPosition(p);
                if(this.alignToSpline)target.setWorldRotation(q);
            }
        }
        if(!EDITOR_NOT_IN_PREVIEW){
            if(this.enterExitRadius>0){
                const inside=payload.separation<=this.enterExitRadius;
                if(this._initialized&&inside!==this._inside){
                    const ev=inside?this.onEnter:this.onExit;
                    EventHandler.emitEvents(ev,payload);
                    (inside?this._enterCallbacks:this._exitCallbacks).emit(payload);
                    this.node.emit(inside?'spline-project-enter':'spline-project-exit',payload);
                }
                this._inside=inside;this._initialized=true;
            }else this._initialized=false;
            if(this.notifyOnProject){EventHandler.emitEvents(this.onProject,payload);this._projectCallbacks.emit(payload);this.node.emit('spline-project',payload);}
        }
        return payload;
    }
    onEnable():void{this._initialized=false;this._rangeContext=null;this._tracking=null;this._trackingOutcome='idle';if(EDITOR_NOT_IN_PREVIEW){if(this.previewInEditor)this.projectNow();}else this.projectNow();}
    update():void{
        if(EDITOR_NOT_IN_PREVIEW){if(this.previewInEditor)this.projectNow();else{this.restore();if(this._tracking)this.resetProjectionTracking();}}
        else if(this.autoProject)this.projectNow();
    }
    public restore():void{
        if(this._savedNode?.isValid){
            if(this._savedPosition)this._savedNode.setWorldPosition(this._savedPosition);
            if(this._savedRotation)this._savedNode.setWorldRotation(this._savedRotation);
        }
        this._savedNode=null;this._savedPosition=null;this._savedRotation=null;
    }
    onDisable():void{if(EDITOR_NOT_IN_PREVIEW)this.restore();this._initialized=false;this._rangeContext=null;this._tracking=null;this._trackingOutcome='idle';if(this.useProjectionRange||this.continuousTracking)this._last=null;}
    onDestroy():void{this.onDisable();this._projectCallbacks.clear();this._enterCallbacks.clear();this._exitCallbacks.clear();}
}
