import {_decorator,Component} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {registerGizmos} from 'db://cocos-gizmos/RegisterGizmos';
import {SplineLaneChangerGizmos} from '../Editor/SplineLaneChangerGizmos';
import {SplineAnimate} from './SplineAnimate';
import {laneControllerOwners as owners} from '../Core/SplineFollowerControlRegistry';
import type {SplineContainer} from '../Core/SplineContainer';
const {ccclass,property,menu}=_decorator;
export type LaneChangerState='idle'|'waiting'|'changing'|'returning'|'completed'|'cancelled'|'failed';
interface Command {
    follower:SplineAnimate;spline:SplineContainer;from:number;to:number;revision:number;
    duration:number;delay:number;remaining:number;maxRetries:number;retries:number;returning:boolean;
}
/** A lane-only lease; does not conflict with the playback rate controller. */
/** Orchestration only. SplineAnimate owns all transforms, reservations and sweeps. */
@ccclass('Splines.SplineLaneChanger')
@registerGizmos(SplineLaneChangerGizmos)
@menu('Splines/Spline Lane Changer')
@_decorator.executeInEditMode(true)
export class SplineLaneChanger extends Component{
    @property({type:SplineAnimate}) follower:SplineAnimate|null=null;
    @property({min:.1,max:60,tooltip:'Duration of one adjacent lane change or return.'}) changeDuration=1;
    @property({min:0,max:128,step:1,tooltip:'Additional admission attempts after initial rejection; 0 disables retries.'}) maxRetries=8;
    @property({min:.05,max:60,tooltip:'Playing seconds between admission attempts.'}) retryDelay=.25;
    @property({tooltip:'Draw selected-only lane guides. Edit Mode is a hypothetical preview.'}) showGizmos=false;
    @property({min:0,max:31,step:1,tooltip:'Hypothetical adjacent target lane in Edit Mode or when idle.'}) gizmoTargetLane=1;
    @property({range:[0,1,.001],slide:true,tooltip:'Normalized centerline progress for Edit Mode preview.'}) gizmoPreviewProgress=.25;
    @property({tooltip:'Reverse the Edit Mode preview direction.'}) gizmoReverse=false;
    @property({min:.1,max:1000,tooltip:'Illustrative longitudinal transition distance in World units.'}) gizmoPreviewDistance=6;
    @property({min:8,max:64,step:1}) gizmoSamples=24;
    private command:Command|null=null;
    private prior:{follower:SplineAnimate;spline:SplineContainer;lane:number;revision:number}|null=null;
    private stateValue:LaneChangerState='idle';
    private error='';
    private attempts=0;
    public get state():LaneChangerState{return this.stateValue;}
    public get lastError():string{return this.error;}
    public get retryCount():number{return this.attempts;}
    public get pendingLaneId():number|null{
        const c=this.command;if(!c)return null;
        if(this.stateValue==='waiting')return c.to;
        if(c.follower!==this.follower||owners.get(c.follower)!==this||
            c.follower.laneChangeRevision!==c.revision)return null;
        const pair=c.follower.laneCommandEndpoints;
        return pair?(c.returning?pair.from:pair.to):null;
    }
    /** Read-only Junction rejection observed by the controlled follower. */
    public get mappedJunctionWaitDiagnostic(){
        const c=this.command;
        return c&&c.follower===this.follower&&owners.get(c.follower)===this&&
            c.follower.laneChangeRevision===c.revision?c.follower.mappedJunctionWaitDiagnostic:null;
    }
    public get isBlocked():boolean{return this.stateValue==='waiting'||!!this.command?.follower.isLaneChangeBlocked||
        !!this.mappedJunctionWaitDiagnostic;}
    private live(f:SplineAnimate|null):f is SplineAnimate{
        return !!f&&f.enabled!==false&&f.node?.isValid!==false&&f.node?.activeInHierarchy!==false&&
            !!f.currentSpline&&f.currentSpline.enabled!==false&&f.currentSpline.node?.isValid!==false&&
            f.currentSpline.node?.activeInHierarchy!==false;
    }
    private finish(state:LaneChangerState,error=''):void{
        const c=this.command;if(c&&owners.get(c.follower)===this)owners.delete(c.follower);
        this.command=null;this.stateValue=state;this.error=error;
    }
    private attempt(c:Command):void{
        if(!c.follower.canRequestLaneChange(c.to,c.duration)){
            this.finish('failed','Lane request settings or source changed.');return;
        }
        if(!c.follower.isPlaying)return;
        if(c.follower.requestLaneChange(c.to,c.duration)){
            c.revision=c.follower.laneChangeRevision;this.stateValue='changing';return;
        }
        if(c.retries>=c.maxRetries){this.finish('failed','Lane admission retry budget exhausted.');return;}
        c.remaining=c.delay;this.stateValue='waiting';
    }
    /** Accept one adjacent-lane command, optionally queueing retries.
     * true means command accepted, not that admission or movement completed. */
    public request(laneId:number):boolean{
        const f=this.follower;
        if(EDITOR_NOT_IN_PREVIEW||this.enabled===false||this.command||!this.live(f)||!f.isPlaying||
           owners.has(f)||!Number.isInteger(this.maxRetries)||this.maxRetries<0||this.maxRetries>128||
           !Number.isFinite(this.retryDelay)||this.retryDelay<.05||this.retryDelay>60||
           !f.canRequestLaneChange(laneId,this.changeDuration))return false;
        const c:Command={follower:f,spline:f.currentSpline!,from:f.currentLaneId,to:laneId,
            revision:f.laneChangeRevision,duration:this.changeDuration,delay:this.retryDelay,
            remaining:0,maxRetries:this.maxRetries,retries:0,returning:false};
        this.command=c;owners.set(f,this);this.attempts=0;this.error='';this.prior=null;
        this.attempt(c);return true;
    }
    /** Read the follower's authoritative pair, never guess a remapped ID
     * from its current lane. Revision/lease checks remain at the call sites. */
    private syncCommandPair(c:Command):boolean{
        const pair=c.follower.laneCommandEndpoints;
        if(!pair)return false;
        c.from=pair.from;c.to=c.returning?pair.from:pair.to;
        c.spline=c.follower.currentSpline!;
        return true;
    }
    /** Cancel a waiting request, or smoothly return an active change to its source. */
    public cancel():boolean{
        const c=this.command;if(!c||EDITOR_NOT_IN_PREVIEW||this.stateValue==='returning')return false;
        if(this.stateValue==='waiting'){this.finish('cancelled');return true;}
        if(!this.live(c.follower)||c.follower!==this.follower||
           c.follower.laneChangeRevision!==c.revision||owners.get(c.follower)!==this||
           !this.syncCommandPair(c)||!c.follower.returnFromLaneChange(c.duration))return false;
        c.returning=true;c.to=c.from;c.revision=c.follower.laneChangeRevision;
        this.stateValue='returning';return true;
    }
    /** After successful completion, issue a fresh admission request to the previous lane. */
    public returnToPreviousLane():boolean{
        const p=this.prior,f=this.follower;
        if(!p||!this.live(f)||p.follower!==f||p.spline!==f.currentSpline||p.revision!==f.laneChangeRevision)return false;
        return this.request(p.lane);
    }
    lateUpdate(dt:number):void{
        if(EDITOR_NOT_IN_PREVIEW||!Number.isFinite(dt)||dt<=0)return;
        const c=this.command;if(!c)return;
        const f=c.follower;
        if(!this.live(f)||this.follower!==f||
           (this.stateValue==='waiting'&&f.currentSpline!==c.spline)||
           f.laneChangeRevision!==c.revision||owners.get(f)!==this){
            this.finish('failed','Follower, source or lane command changed.');return;
        }
        if(this.stateValue==='waiting'){
            if(!f.isPlaying)return;
            c.remaining-=dt;if(c.remaining>1e-9)return;
            c.retries++;this.attempts=c.retries;this.attempt(c);return;
        }
        // A valid runtime junction transfer preserves the command revision.
        // Explicit source changes/seek/restart still invalidate the command.
        if(!this.syncCommandPair(c)){
            this.finish('failed','Lane command endpoints unavailable.');return;
        }
        if(f.isChangingLane)return;
        if(f.currentLaneId!==c.to){this.finish('failed','Lane transition ended on an unexpected lane.');return;}
        if(!c.returning)this.prior={follower:f,spline:c.spline,lane:c.from,revision:c.revision};
        this.finish(c.returning?'cancelled':'completed');
    }
    /** Disabling orchestration never teleports or abandons follower reservations.
     * An admitted transition continues under SplineAnimate. */
    onDisable():void{this.finish('idle');this.prior=null;this.attempts=0;}
    onSplinePoolRelease():void{this.onDisable();}
    onDestroy():void{this.onDisable();}
}
