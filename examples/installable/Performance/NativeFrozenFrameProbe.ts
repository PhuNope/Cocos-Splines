import {_decorator,Component} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineAnimate} from 'db://cocos-splines/splines/Components/SplineAnimate';
const {ccclass,property}=_decorator;
/** Operator-owned isolated scene probe. Never starts/stops/seeks the
 * follower, creates obstacles, or changes admission. Capture one case
 * per fresh Play session after native collider bounds are synchronized. */
@ccclass('CocosSplinesNativeFrozenFrameProbe')
export class CocosSplinesNativeFrozenFrameProbe extends Component{
    @property({type:SplineAnimate}) follower:SplineAnimate|null=null;
    @property caseId='FF01';
    @property buildSha='';
    @property runLabel='local';
    @property({min:0,max:1}) toProgress=.2;
    @property({min:.0001,max:100}) tolerance=.05;
    @property({min:.0001,max:100}) modelAllowance=.001;
    @property({min:0,max:4096,step:1}) maxPairTests=4096;
    @property({min:0,max:256,step:1}) maxIntervals=256;
    @property({min:2,max:257,step:1}) errorSamples=17;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    /** Call from gameplay code or a Button click event, not edit mode. */
    public captureProbe():boolean{
        if(EDITOR_NOT_IN_PREVIEW)return false;
        this.reportJson='';
        const f=this.follower,sha=this.buildSha.trim().toLowerCase();
        if(!f||!f.enabled||f.isPlaying||!/^FF0[1-6]$/.test(this.caseId)||
            !/^[a-f0-9]{40}$/.test(sha)||!this.runLabel.trim()||this.runLabel.length>128)return false;
        const from=f.currentProgress,to=this.toProgress,dir=f.travelDirection,target=f.target||f.node;
        const pose=()=>{const p=target.worldPosition,q=target.worldRotation;
            return [f.currentProgress,p.x,p.y,p.z,q.x,q.y,q.z,q.w];};
        const before=pose();
        const options={tolerance:this.tolerance,modelAllowance:this.modelAllowance,maxPairTests:this.maxPairTests};
        try{
            const shadow=f.compareFrozenFrameLookahead(from,to,options,dir);
            const write=f.inspectFrozenFramePoseWrite(from,to,this.modelAllowance,this.maxIntervals,dir);
            // Strip object references: obstacle owners may contain cycles
            // and are not stable serialized IDs.
            const shadowData=shadow.status==='compared'?{
                status:shadow.status,comparison:shadow.comparison,pieceCount:shadow.pieceCount,
                visited:shadow.visited,maxPadding:shadow.maxPadding,
                baseline:{reason:shadow.baseline.reason,requestedDistance:shadow.baseline.requestedDistance,
                    coveredDistance:shadow.baseline.coveredDistance,availableDistance:shadow.baseline.availableDistance,
                    windows:shadow.baseline.windows,obstacle:shadow.baseline.obstacle!==null},
                frozen:{status:shadow.frozen.status,clearedPieces:shadow.frozen.clearedPieces,
                    pairTests:shadow.frozen.pairTests,fallbackTests:shadow.frozen.fallbackTests,
                    obstacle:shadow.frozen.possibleObstacle!==null}}:
                {status:shadow.status,reason:shadow.reason};
            const writeData=write.status==='compared'?{
                status:write.status,comparison:write.comparison,guardLimited:write.guardLimited,
                writeStatus:write.writeStatus,intervals:write.intervals,
                legs:write.legs.map(l=>({kind:l.kind,status:l.status,intervals:l.intervals,
                    pairTests:l.pairTests,obstacle:l.possibleObstacle!==null}))}:
                {status:write.status,reason:write.reason};
            const errorMeasurement=f.measureFrozenFrameNativeError(from,to,this.modelAllowance,this.errorSamples,dir);
            const after=pose();
            this.reportJson=JSON.stringify({schema:'cocos-splines/frozen-frame-native-probe/v2',
                buildSha:sha,caseId:this.caseId,runLabel:this.runLabel,from,to,dir,
                options:{...options,maxIntervals:this.maxIntervals,errorSamples:this.errorSamples},before,after,
                poseUnchanged:before.every((v,i)=>Number.isFinite(v)&&v===after[i]),
                shadow:shadowData,write:writeData,errorMeasurement,nativeAcceptance:'NOT_CERTIFIED'});
            console.log('[CocosSplinesNativeFrozenFrame] '+this.reportJson);
            return true;
        }catch(e){console.warn('[CocosSplinesNativeFrozenFrame] capture failed: '+String(e));return false;}
    }
}
