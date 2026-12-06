import {_decorator,Component} from 'cc';
import {SplineProximityRegistry} from 'db://cocos-splines/splines/Core/SplineProximity';
const {ccclass}=_decorator;
const p=(x=0,y=0,z=0)=>({x,y,z});
/** Isolated deterministic comparison. Does not register with live followers,
 * move nodes, create physics colliders or modify authored scene assets. */
@ccclass('CocosSplinesRotatingProximityExampleV2')
export class CocosSplinesRotatingProximityExampleV2 extends Component{
    start():void{this.runComparison();}
    public runComparison(){
        const registry=new SplineProximityRegistry(),obstacle={},query={};
        registry.setObb(obstacle,{center:p(),half:p(3,.1,.1),axes:[p(1),p(0,1),p(0,0,1)]});
        registry.setVelocity(obstacle,p());
        const path=()=>p(0,2);
        registry.setAngularVelocity(obstacle,p(0,0,Math.PI/2),p());
        const envelope=registry.limit(query,path,.2,0,16,1,{rotationEnvelope:true});
        const toward=registry.limit(query,path,.2,0,16,1,{rotatingNarrowphase:true});
        const towardMetrics=registry.getTelemetry().lastRotating;
        registry.setAngularVelocity(obstacle,p(0,0,-Math.PI/2),p());
        const away=registry.limit(query,()=>p(2,2),.1,0,16,1,{rotatingNarrowphase:true});
        const awayMetrics=registry.getTelemetry().lastRotating;
        registry.setMesh(obstacle,[p(20,-1,-1),p(20,1,-1),p(20,0,1)],[0,1,2]);
        registry.setVelocity(obstacle,p());registry.setAngularVelocity(obstacle,p(0,0,Math.PI),p());
        const mesh=registry.limit(query,()=>p(-20),.2,0,16,1,{rotatingNarrowphase:true});
        const telemetry=registry.getTelemetry();
        const report={envelope:envelope.fraction,toward:toward.fraction,away:away.fraction,
            mesh:mesh.fraction,towardMetrics,awayMetrics,meshMetrics:telemetry.lastRotating,
            meshBvhNodes:telemetry.lastBvhNodes,meshTriangleTests:telemetry.lastTriangleTests};
        registry.clear();
        console.log('[Rotating Proximity Example]',JSON.stringify(report));
        return report;
    }
}
