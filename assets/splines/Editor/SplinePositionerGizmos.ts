import {Color} from 'cc';
import type {SplinePositioner} from '../Components/SplinePositioner';
import {activeGizmoNode,activeGizmoSpline,validGizmoProgress,finiteGizmoPoint,copyGizmoPoint,getGizmoBackend,drawProjectionSearchWindow} from './SplineGizmoUtils';
/** Selected-only centerline placement preview. No placement/preview commands. */
export class SplinePositionerGizmos{
    constructor(public readonly component:SplinePositioner){}
    onDrawGizmosSelected():void{
        const c=this.component;
        try{
            const g=getGizmoBackend('3D',['drawSphere']);
            if(!g||c.enabled===false||!activeGizmoNode(c.node))return;
            const s=c.getSpline();
            if(!activeGizmoSpline(s))return;
            if(c.showProjectionRangeGizmos)drawProjectionSearchWindow(c.node,s,c.getProjectionSearchWindow());
            const progress=c.getProgress();
            if(!validGizmoProgress(progress))return;
            const point=s.evaluateWorldPosition(progress);
            if(!finiteGizmoPoint(point))return;
            const center=copyGizmoPoint(point);
            if(typeof g.beginColor==='function')g.beginColor(c.node,new Color(87,235,190,255));
            g.drawSphere(c.node,center,.13,false,8,6);
        }catch{/* Stale/invalid geometry: skip diagnostics only. */}
    }
}
