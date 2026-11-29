import {_decorator,Component} from 'cc';
import type {SplinePoolContext,SplinePoolLifecycle} from 'db://cocos-splines/splines/Core/SplinePoolLifecycle';
const {ccclass}= _decorator;
@ccclass('CocosSplinesPoolLifecycleExampleV2')
export class CocosSplinesPoolLifecycleExampleV2 extends Component implements SplinePoolLifecycle{
    public runtimeHits=0;
    public wasReused=false;
    public onSplinePoolAcquire(context:SplinePoolContext):void{
        this.runtimeHits=0;this.wasReused=context.reused;
    }
    public onSplinePoolRelease():void{this.runtimeHits=0;}
    public registerHit():void{this.runtimeHits++;}
}
