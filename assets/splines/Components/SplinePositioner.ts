import { _decorator, Component, Enum, Node, Quat, Vec3 } from 'cc';
import { EDITOR_NOT_IN_PREVIEW } from 'cc/env';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplinePositionerGizmos} from '../Editor/SplinePositionerGizmos';
import { SplineContainer } from '../Core/SplineContainer';
import { SplinePositionMode, toNormalizedDistance } from '../Core/SplinePosition';
import {queryBoundedProjection,resolveTrackingContext,decideTracking,describeProjectionSearchWindow} from '../Core/SplineProjectionPolicy';
import type {TrackingContext,SplineProjectionTrackingOutcome,TrackingHit,TrackingDecision} from '../Core/SplineProjectionPolicy';
const {ccclass,property,menu,executeInEditMode}=_decorator;
Enum(SplinePositionMode);
/** Dreamteck-inspired non-animated placement. No follower clock or junction switching.
 * In the editor, transforms only change with explicit previewInEditor enabled.
 */
@ccclass('Splines.SplinePositioner')
@menu('Splines/Spline Positioner')
@executeInEditMode(true)
@registerGizmos(SplinePositionerGizmos)
export class SplinePositioner extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:Node,tooltip:'Node moved along spline; defaults to this component node.'}) target:Node|null=null;
    @property({type:Enum(SplinePositionMode)}) positionMode:SplinePositionMode=SplinePositionMode.NormalizedDistance;
    @property({range:[0,1,0.001],slide:true,tooltip:'Normalized arc fraction, or Bezier t with SplineT mode.'}) progress=0;
    @property({min:0,tooltip:'Absolute spline-local distance; used only in Distance mode.'}) distance=0;
    @property({type:Node,tooltip:'Optional object whose nearest spline position is followed.'}) followTarget:Node|null=null;
    @property({min:16,max:1024,step:1,tooltip:'Coarse samples for opt-in follow projection.'}) projectionSamples=128;
    @property({tooltip:'Restrict Follow Target projection to an inclusive geometric T range.'}) useProjectionRange=false;
    @property({range:[0,1,.001],slide:true,tooltip:'Start geometric T; descending ranges require a closed spline.'}) rangeStartT=0;
    @property({range:[0,1,.001],slide:true,tooltip:'End geometric T; equal endpoints select one point.'}) rangeEndT=1;
    @property({tooltip:'Track Follow Target near the previous T. Overrides fixed projection range.'}) continuousTracking=false;
    @property({range:[0,1,.001],slide:true,tooltip:'Initial geometric T for tracking.'}) trackingSeedT=0;
    @property({range:[.001,.5,.001],slide:true,tooltip:'Search half-width in geometric T around the last accepted hit.'}) trackingHalfWidthT=.05;
    @property({min:0,tooltip:'Maximum accepted world separation. Zero disables loss detection.'}) trackingMaxSeparation=0;
    @property({tooltip:'Try one full-spline query when a valid local hit exceeds the tracking distance limit.'}) trackingAutoReacquire=false;
    @property({tooltip:'Offset in spline-local arc units from Follow Target projection (not world units).'}) followDistance=0;
    @property({tooltip:'Wrap followDistance at the end of closed splines.'}) wrapClosed=true;
    @property({tooltip:'Offset in spline frame (X right, Y up, Z forward), in world units.'}) splineOffset=new Vec3();
    @property alignToSpline=true;
    @property rotationOffset=new Vec3();
    @property({tooltip:'Update placement every frame in gameplay. Manual positioner uses applyPosition() instead.'}) followOnUpdate=true;
    @property({tooltip:'Preview placement in Editor. Turning off restores the original target transform.'}) previewInEditor=false;
    private _previewNode:Node|null=null;
    private _savedPosition:Vec3|null=null;
    private _savedRotation:Quat|null=null;
    private _lastKey='';
    @property({tooltip:'Draw the selected local projection search window and tracking anchor.'}) showProjectionRangeGizmos=false;
    private _tracking:TrackingContext|null=null;
    private _trackingOutcome:SplineProjectionTrackingOutcome='idle';
    public get lastTrackingOutcome():SplineProjectionTrackingOutcome{return this.continuousTracking?this._trackingOutcome:'idle';}
    public resetProjectionTracking():void{this._tracking=null;this._trackingOutcome='idle';this._lastKey='';}
    public getSpline():SplineContainer|null{return this.spline||this.node.parent?.getComponent(SplineContainer)||this.getComponent(SplineContainer)||null;}
    /** Read-only next local window; does not query or advance tracking. */
    public getProjectionSearchWindow(){
        const spline=this.getSpline(),source=this.followTarget;
        if(!spline||spline.count<2||spline.enabled===false||spline.node?.isValid===false||
           spline.node?.activeInHierarchy===false||!source?.isValid||source.activeInHierarchy===false||
           (!this.continuousTracking&&!this.useProjectionRange))return null;
        const context=this.continuousTracking?resolveTrackingContext(this._tracking,spline,source,this.trackingSeedT,this.trackingHalfWidthT,EDITOR_NOT_IN_PREVIEW):null;
        return describeProjectionSearchWindow(spline,context,this.rangeStartT,this.rangeEndT);
    }
    /** Read-only candidate arc progress; NaN means an opt-in follow query failed. */
    public getProgress():number{return this.resolveProgress(false);}
    private resolveProgress(commit:boolean):number{
        const spline=this.getSpline(),source=this.followTarget,tracking=this.continuousTracking;
        const bounded=tracking||this.useProjectionRange;
        if(commit&&(!tracking||!source))this.resetProjectionTrackingState();
        const reject=(outcome:'lost'|'invalid'='invalid')=>{
            if(commit&&tracking&&source)this._trackingOutcome=outcome;
            return NaN;
        };
        if(!spline||spline.count<2)return bounded&&source?reject():0;
        if(!source)return toNormalizedDistance(spline,this.positionMode,this.progress,this.distance);
        if(!source.isValid)return bounded?reject():toNormalizedDistance(spline,this.positionMode,this.progress,this.distance);
        let projected:TrackingHit|null,context:TrackingContext|null=null;
        let outcome:SplineProjectionTrackingOutcome='idle';
        if(bounded){
            if(source.activeInHierarchy===false)return reject();
            if(tracking){
                context=resolveTrackingContext(this._tracking,spline,source,this.trackingSeedT,this.trackingHalfWidthT,EDITOR_NOT_IN_PREVIEW);
                if(commit)this._tracking=context;
                const decision=decideTracking(context,source.worldPosition,this.projectionSamples,this.trackingMaxSeparation,this.trackingAutoReacquire);
                if(decision.hit===null)return reject(decision.outcome);
                projected=decision.hit;outcome=decision.outcome;
            }else projected=queryBoundedProjection(spline,source.worldPosition,this.rangeStartT,this.rangeEndT,this.projectionSamples);
            if(!projected)return reject();
        }else projected=spline.projectWorld(source.worldPosition);
        const result=this.followProgress(spline,projected,bounded);
        if(bounded&&!Number.isFinite(result))return reject();
        if(commit&&context){this._tracking={...context,anchor:projected.t};this._trackingOutcome=outcome;}
        return result;
    }
    private followProgress(spline:SplineContainer,projected:TrackingHit,bounded:boolean):number{
        const length=spline.length;
        if(bounded&&(!Number.isFinite(length)||length<0||!Number.isFinite(this.followDistance)))return NaN;
        if(length<=1e-8||!(length>1e-8))return 0;
        let d=projected.distance+this.followDistance;
        if(bounded&&!Number.isFinite(d))return NaN;
        if(this.wrapClosed&&spline.closed)d=((d%length)+length)%length;
        return Math.max(0,Math.min(1,d/length));
    }
    /** One read-only opt-in query for selected Gizmos; progress includes local
     * follow offset, but the decision's hit is the un-offset projection. */
    public queryFollowProjectionGuide():{decision:TrackingDecision;progress:number}{
        const invalid=():{decision:TrackingDecision;progress:number}=>({decision:{outcome:'invalid',hit:null},progress:NaN});
        try{
            const spline=this.getSpline(),source=this.followTarget;
            if(!spline||!source?.isValid||source.activeInHierarchy===false||
               (!this.continuousTracking&&!this.useProjectionRange))return invalid();
            let decision:TrackingDecision;
            if(this.continuousTracking){
                const context=resolveTrackingContext(this._tracking,spline,source,this.trackingSeedT,this.trackingHalfWidthT,EDITOR_NOT_IN_PREVIEW);
                decision=decideTracking(context,source.worldPosition,this.projectionSamples,this.trackingMaxSeparation,this.trackingAutoReacquire);
            }else{
                const hit=queryBoundedProjection(spline,source.worldPosition,this.rangeStartT,this.rangeEndT,this.projectionSamples);
                decision=hit?{outcome:'tracked',hit}:{outcome:'invalid',hit:null};
            }
            if(!decision.hit)return {decision,progress:NaN};
            const progress=this.followProgress(spline,decision.hit,true);
            return Number.isFinite(progress)?{decision,progress}:invalid();
        }catch{return invalid();}
    }
    private resetProjectionTrackingState():void{this._tracking=null;this._trackingOutcome='idle';}
    /** Updates Target transform; in Editor call only with preview enabled or explicitly from code. */
    public applyPosition():boolean {
        const spline=this.getSpline(),target=this.target||this.node;
        if(!spline||spline.count<2||!target.isValid||target===spline.node)return false;
        const progress=this.resolveProgress(true);
        if(!Number.isFinite(progress))return false;
        const frame=Quat.multiply(new Quat(),spline.node.worldRotation,spline.evaluateRotation(progress));
        const offset=Vec3.transformQuat(new Vec3(),this.splineOffset,frame);
        const point=spline.evaluateWorldPosition(progress);Vec3.add(point,point,offset);
        target.setWorldPosition(point);
        if(this.alignToSpline){
            const delta=Quat.fromEuler(new Quat(),this.rotationOffset.x,this.rotationOffset.y,this.rotationOffset.z);
            target.setWorldRotation(Quat.multiply(new Quat(),frame,delta));
        }
        return true;
    }
    onEnable():void {
        this.resetProjectionTracking();
        if(EDITOR_NOT_IN_PREVIEW){if(this.previewInEditor)this.preview();return;}
        this.applyPosition();
    }
    update():void {
        if(!EDITOR_NOT_IN_PREVIEW){if(this.followOnUpdate)this.applyPosition();return;}
        if(!this.previewInEditor){this.restore();this.resetProjectionTrackingState();return;}
        const spline=this.getSpline();
        const key=JSON.stringify([spline?.getRevision(),spline?.node.worldMatrix,this.target?.uuid,
            this.followTarget?.uuid,this.followTarget?.worldPosition,this.positionMode,this.progress,this.distance,this.followDistance,this.wrapClosed,
            this.useProjectionRange,this.rangeStartT,this.rangeEndT,this.continuousTracking,this.trackingSeedT,this.trackingHalfWidthT,
            this.projectionSamples,this.trackingMaxSeparation,this.trackingAutoReacquire,this.splineOffset,this.rotationOffset,this.alignToSpline]);
        if(key!==this._lastKey)this.preview();
    }
    public preview():boolean {
        if(!EDITOR_NOT_IN_PREVIEW)return this.applyPosition();
        const target=this.target||this.node;
        if(this._previewNode&&this._previewNode!==target)this.restore();
        if(!this._previewNode){
            this._previewNode=target;
            this._savedPosition=target.worldPosition.clone();
            this._savedRotation=target.worldRotation.clone();
        }
        const ok=this.applyPosition();
        const spline=this.getSpline();
        this._lastKey=JSON.stringify([spline?.getRevision(),spline?.node.worldMatrix,this.target?.uuid,
            this.followTarget?.uuid,this.followTarget?.worldPosition,this.positionMode,this.progress,this.distance,this.followDistance,this.wrapClosed,
            this.useProjectionRange,this.rangeStartT,this.rangeEndT,this.continuousTracking,this.trackingSeedT,this.trackingHalfWidthT,
            this.projectionSamples,this.trackingMaxSeparation,this.trackingAutoReacquire,this.splineOffset,this.rotationOffset,this.alignToSpline]);
        if(!ok)this.restore();
        return ok;
    }
    public restore():void {
        if(this._previewNode?.isValid){
            if(this._savedPosition)this._previewNode.setWorldPosition(this._savedPosition);
            if(this._savedRotation)this._previewNode.setWorldRotation(this._savedRotation);
        }
        this._previewNode=null;this._savedPosition=null;this._savedRotation=null;this._lastKey='';
    }
    onDisable():void {if(EDITOR_NOT_IN_PREVIEW)this.restore();this.resetProjectionTracking();}
    onDestroy():void {this.onDisable();}
}
