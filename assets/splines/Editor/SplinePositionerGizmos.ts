import {Color,Vec3} from 'cc';
import type {SplinePositioner} from '../Components/SplinePositioner';
const finite=(p:Vec3|null|undefined):p is Vec3=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
/** Selected-only centerline placement preview. No placement/preview commands. */
export class SplinePositionerGizmos{
    constructor(public readonly component:SplinePositioner){}
    onDrawGizmosSelected():void{
        const c=this.component,g=(globalThis as any).Gizmos3D;
        if(!g?.drawSphere||c.enabled===false||!c.node?.isValid||c.node.activeInHierarchy===false)return;
        try{
            const s=c.getSpline();
            if(!s||s.enabled===false||!s.node?.isValid||s.node.activeInHierarchy===false||s.count<2)return;
            const progress=c.getProgress();
            if(!Number.isFinite(progress)||progress<0||progress>1)return;
            const point=s.evaluateWorldPosition(progress);
            if(!finite(point))return;
            const center=new Vec3(point.x,point.y,point.z);
            if(g.beginColor)g.beginColor(c.node,new Color(87,235,190,255));
            g.drawSphere(c.node,center,.13,false,8,6);
        }catch{/* Stale/invalid geometry: skip diagnostics only. */}
    }
}
