import {_decorator,Component} from 'cc';
import {SplineAnimate,JunctionMode} from 'db://cocos-splines/splines/Components/SplineAnimate';
import {SplineLaneChanger} from 'db://cocos-splines/splines/Components/SplineLaneChanger';
const {ccclass,property}=_decorator;
@ccclass('CocosSplinesLaneChangerExampleV2')
export class CocosSplinesLaneChangerExampleV2 extends Component{
    @property({type:SplineAnimate}) follower:SplineAnimate|null=null;
    @property({type:SplineLaneChanger}) changer:SplineLaneChanger|null=null;
    /** Call before playback/restart. Explicitly configures the same-spline demo. */
    public applyDemo():boolean{
        const f=this.follower,c=this.changer;if(!f||!c||f.isChangingLane)return false;
        f.enableLanePlacement=true;f.enableHeadway=true;f.enableProximityAvoidance=true;f.enableLaneChange=true;
        f.constantSpeedWithOffset=false;f.proximityUseColliderBounds=false;f.junctionMode=JunctionMode.Off;
        f.laneCount=2;f.laneWidth=3.5;f.headwayLaneId=0;
        c.follower=f;c.changeDuration=1.5;c.maxRetries=20;c.retryDelay=.25;return true;
    }
    public changeRight():boolean{return this.changer?.request(1)??false;}
    public changeLeft():boolean{return this.changer?.request(0)??false;}
    public cancel():boolean{return this.changer?.cancel()??false;}
    public returnToPrevious():boolean{return this.changer?.returnToPreviousLane()??false;}
}
