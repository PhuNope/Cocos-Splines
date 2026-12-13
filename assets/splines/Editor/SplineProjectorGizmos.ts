import {Color} from 'cc';
import type {SplineProjector} from '../Components/SplineProjector';
import {activeGizmoNode,activeGizmoSpline,finiteGizmoPoint,copyGizmoPoint,getGizmoBackend,drawProjectionSearchWindow,drawProjectionCandidate} from './SplineGizmoUtils';
/** Selected-only projection guide. Never calls projectNow (which can
 * update lastProjection, move a target or dispatch gameplay events). */
export class SplineProjectorGizmos{
    constructor(public readonly component:SplineProjector){}
    onDrawGizmosSelected():void{
        const c=this.component;
        try{
            const g=getGizmoBackend('3D',['drawLine','drawSphere']);
            if(!g||c.enabled===false||!activeGizmoNode(c.node))return;
            const s=c.getSpline(),source=c.sourceNode||c.node;
            if(!activeGizmoSpline(s)||!activeGizmoNode(source))return;
            if(c.showProjectionRangeGizmos)drawProjectionSearchWindow(c.node,s,c.getProjectionSearchWindow());
            const world=source.worldPosition;
            if(!finiteGizmoPoint(world)||!Number.isFinite(c.samples))return;
            const from=copyGizmoPoint(world);
            if(c.showProjectionRangeGizmos&&c.continuousTracking){
                drawProjectionCandidate(c.node,from,c.queryTrackingDecision(s,source,copyGizmoPoint(from)));
                return;
            }
            const hit=c.continuousTracking?c.queryTrackingProjection(s,source,copyGizmoPoint(from)):
                c.useProjectionRange?c.queryRangeProjection(s,copyGizmoPoint(from)):
                s.projectWorld(copyGizmoPoint(from),Math.min(1024,Math.max(16,Math.floor(c.samples))));
            if(!hit||!finiteGizmoPoint(hit.worldPosition))return;
            const to=copyGizmoPoint(hit.worldPosition);
            if(typeof g.beginColor==='function')g.beginColor(c.node,new Color(255,180,65,255));
            g.drawLine(c.node,from,to);
            g.drawSphere(c.node,to,.14,false,8,6);
        }catch{/* Stale/invalid geometry: skip diagnostics only. */}
    }
}
