import {_decorator,Component} from 'cc';
import {SplineEventTrack,SplineEventMarker,EventTrackRepeat} from 'db://cocos-splines/splines/Components/SplineEventTrack';
import {SplineContainer} from 'db://cocos-splines/splines/Core/SplineContainer';
const {ccclass,property}=_decorator;
@ccclass('CocosSplinesEventTrackExampleV2')
export class CocosSplinesEventTrackExampleV2 extends Component{
    @property({type:SplineEventTrack}) track:SplineEventTrack|null=null;
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    /** Explicitly replaces demo marker settings; never called on install. */
    public applyDemo():boolean{
        if(!this.track||!this.spline)return false;
        const marker=(id:string,progress:number,repeat:EventTrackRepeat)=>{
            const m=new SplineEventMarker();m.id=id;m.progress=progress;m.repeat=repeat;return m;
        };
        this.track.spline=this.spline;
        this.track.markers=[marker('checkpoint',.25,EventTrackRepeat.EveryCrossing),
            marker('pickup',.5,EventTrackRepeat.OncePerFollower),marker('finish',.9,EventTrackRepeat.OnceGlobally)];
        this.track.resetEvents();return true;
    }
}
