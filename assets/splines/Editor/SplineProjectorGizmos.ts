import {Color,Vec3} from 'cc';
import type {SplineProjector} from '../Components/SplineProjector';
const finite=(p:Vec3|null|undefined):p is Vec3=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
/** Selected-only projection guide. Never calls projectNow (which can
 * update lastProjection, move a target or dispatch gameplay events). */
export class SplineProjectorGizmos{
    constructor(public readonly component:SplineProjector){}
    onDrawGizmosSelected():void{
        const c=this.component,g=(globalThis as any).Gizmos3D;
        if(!g?.drawLine||!g?.drawSphere||c.enabled===false||!c.node?.isValid||c.node.activeInHierarchy===false)return;
        try{
            const s=c.getSpline(),source=c.sourceNode||c.node;
            if(!s||s.enabled===false||!s.node?.isValid||s.node.activeInHierarchy===false||s.count<2||
               !source?.isValid||source.activeInHierarchy===false)return;
            const world=source.worldPosition;
            if(!finite(world)||!Number.isFinite(c.samples))return;
            const from=new Vec3(world.x,world.y,world.z);
            const hit=s.projectWorld(new Vec3(from.x,from.y,from.z),Math.min(1024,Math.max(16,Math.floor(c.samples))));
            if(!hit||!finite(hit.worldPosition))return;
            const to=new Vec3(hit.worldPosition.x,hit.worldPosition.y,hit.worldPosition.z);
            if(g.beginColor)g.beginColor(c.node,new Color(255,180,65,255));
            g.drawLine(c.node,from,to);
            g.drawSphere(c.node,to,.14,false,8,6);
        }catch{/* Stale/invalid geometry: skip diagnostics only. */}
    }
}
