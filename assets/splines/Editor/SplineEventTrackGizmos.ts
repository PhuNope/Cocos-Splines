import {Color,Vec3} from 'cc';
import type {SplineEventTrack} from '../Components/SplineEventTrack';
import {activeGizmoNode,activeGizmoSpline,finiteGizmoPoint,copyGizmoPoint,getGizmoBackend} from './SplineGizmoUtils';
/** Selected-only marker diagnostics. Color encodes repeat policy; direction
 * ticks and entry crossbars are illustrative, not event dispatch. */
export class SplineEventTrackGizmos{
    constructor(public readonly component:SplineEventTrack){}
    onDrawGizmosSelected():void{
        const c=this.component,s=c.spline;
        try{
            const g=getGizmoBackend('3D',['beginColor','drawLine']);
            if(!g||!c.showGizmos||c.enabled===false||!activeGizmoNode(c.node)||!activeGizmoSpline(s))return;
            const size=Math.min(2,Math.max(.02,Number.isFinite(c.gizmoMarkerSize)?c.gizmoMarkerSize:.18));
            const marks=c.resolvedMarkers().map(hit=>{
                const world=s.evaluateWorldPosition(hit.progress);
                if(!finiteGizmoPoint(world))throw Error('Invalid event marker geometry.');
                const p=copyGizmoPoint(world);
                const first=s.evaluateWorldPosition(Math.max(0,hit.progress-.001));
                if(!finiteGizmoPoint(first))throw Error('Invalid event marker geometry.');
                const a=copyGizmoPoint(first),b=s.evaluateWorldPosition(Math.min(1,hit.progress+.001));
                if(!finiteGizmoPoint(b))throw Error('Invalid event marker geometry.');
                const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,len=Math.hypot(dx,dy,dz);
                return {marker:hit.marker,p,d:len>1e-9?new Vec3(dx/len,dy/len,dz/len):null};
            });
            for(const {marker:m,p,d} of marks){
                const rgb=m.enabled===false?[128,128,128]:m.repeat===1?[255,190,65]:m.repeat===2?[202,131,255]:[70,140,255];
                g.beginColor(c.node,new Color(rgb[0],rgb[1],rgb[2],255));
                if(typeof g.drawSphere==='function')g.drawSphere(c.node,copyGizmoPoint(p),size,false,10,8);
                else{
                    g.drawLine(c.node,new Vec3(p.x-size,p.y,p.z),new Vec3(p.x+size,p.y,p.z));
                    g.drawLine(c.node,new Vec3(p.x,p.y-size,p.z),new Vec3(p.x,p.y+size,p.z));
                }
                if(d){
                    for(const sign of (m.direction===1?[1]:m.direction===2?[-1]:[1,-1])){
                        g.drawLine(c.node,p,new Vec3(p.x+d.x*size*2.5*sign,p.y+d.y*size*2.5*sign,p.z+d.z*size*2.5*sign));
                    }
                }
                if(m.enabled!==false&&(m.fireOnStart||m.fireOnLoopEntry||m.fireOnJunctionEntry)){
                    g.beginColor(c.node,new Color(85,224,130,255));
                    g.drawLine(c.node,new Vec3(p.x-size*1.5,p.y,p.z),new Vec3(p.x+size*1.5,p.y,p.z));
                    g.drawLine(c.node,new Vec3(p.x,p.y,p.z-size*1.5),new Vec3(p.x,p.y,p.z+size*1.5));
                }
            }
        }catch{ /* Invalid geometry or marker settings: no diagnostic output. */ }
    }
}
