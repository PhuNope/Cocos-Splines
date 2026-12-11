import {Color,Vec3} from 'cc';
import type {Node} from 'cc';
import type {SplineContainer} from '../Core/SplineContainer';
import type {SplineJunction} from '../Components/SplineJunction';
import type {SplineTrigger} from '../Components/SplineTrigger';

const finite=(p:Vec3|null|undefined):p is Vec3=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
const copy=(p:Vec3)=>new Vec3(p.x,p.y,p.z);
const active=(n:Node|null|undefined)=>!!n?.isValid&&n.activeInHierarchy!==false;
interface MarkerStyle{color:Color;radius:number;segments:number;rings:number}
/** Shared selected-only marker drawing. A missing/incomplete XY backend
 * may fall back to 3D. XZ and 3D always use the 3D backend. */
function drawMarker(owner:Node,s:SplineContainer|null,readProgress:()=>number,style:MarkerStyle):void{
    if(!active(owner)||!s||s.enabled===false||!active(s.node)||s.count<2)return;
    const g2=(globalThis as any).Gizmos2D,g3=(globalThis as any).Gizmos3D;
    const use2D=s.dimension===1&&!!(g2?.beginColor&&g2?.drawCircle&&g2?.drawLine);
    const g=use2D?g2:g3;
    if(!g?.beginColor||!g?.drawLine||(!use2D&&!g?.drawSphere))return;
    const progress=readProgress(),origin=owner.worldPosition;
    if(!Number.isFinite(progress)||progress<0||progress>1||!finite(origin))return;
    const from=copy(origin),hit=s.evaluateWorldPosition(progress);
    if(!finite(hit))return;
    const to=copy(hit);
    g.beginColor(owner,style.color);
    if(use2D)g.drawCircle(owner,copy(to),8);
    else g.drawSphere(owner,copy(to),style.radius,false,style.segments,style.rings);
    g.drawLine(owner,from,to);
}

export class SplineJunctionGizmos{
    constructor(public readonly component:SplineJunction){}
    onDrawGizmosSelected():void{
        const c=this.component;
        if(c.enabled===false||!active(c.node)||!Array.isArray(c.connections))return;
        // Bound editor work, without truncating or modifying runtime links.
        const style={color:new Color(250,80,204,255),radius:.16,segments:8,rings:6};
        for(let i=0;i<Math.min(c.connections.length,256);i++){
            try{
                const link=c.connections[i];
                if(link)drawMarker(c.node,link.spline,()=>link.getProgress(),style);
            }catch{/* One stale link must not suppress other valid markers. */}
        }
    }
}

export class SplineTriggerGizmos{
    constructor(public readonly component:SplineTrigger){}
    onDrawGizmosSelected():void{
        const c=this.component;
        if(c.enabled===false||!active(c.node))return;
        try{
            drawMarker(c.node,c.getSpline(),()=>c.getProgress(),
                {color:new Color(255,210,50,255),radius:.17,segments:10,rings:8});
        }catch{/* Stale geometry: no gameplay work. */}
    }
}
