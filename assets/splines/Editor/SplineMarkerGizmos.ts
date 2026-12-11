import {Color} from 'cc';
import type {Node} from 'cc';
import type {SplineContainer} from '../Core/SplineContainer';
import type {SplineJunction} from '../Components/SplineJunction';
import type {SplineTrigger} from '../Components/SplineTrigger';

import {activeGizmoNode,activeGizmoSpline,validGizmoProgress,finiteGizmoPoint,copyGizmoPoint,getGizmoBackend} from './SplineGizmoUtils';
interface MarkerStyle{color:Color;radius:number;segments:number;rings:number}
/** Shared selected-only marker drawing. A missing/incomplete XY backend
 * may fall back to 3D. XZ and 3D always use the 3D backend. */
function drawMarker(owner:Node,s:SplineContainer|null,readProgress:()=>number,style:MarkerStyle):void{
    if(!activeGizmoNode(owner)||!activeGizmoSpline(s))return;
    const g2=s.dimension===1?getGizmoBackend('2D',['beginColor','drawCircle','drawLine']):null;
    const g3=g2?null:getGizmoBackend('3D',['beginColor','drawSphere','drawLine']);
    if(!g2&&!g3)return;
    const progress=readProgress(),origin=owner.worldPosition;
    if(!validGizmoProgress(progress)||!finiteGizmoPoint(origin))return;
    const from=copyGizmoPoint(origin),hit=s.evaluateWorldPosition(progress);
    if(!finiteGizmoPoint(hit))return;
    const to=copyGizmoPoint(hit);
    if(g2){g2.beginColor(owner,style.color);g2.drawCircle(owner,copyGizmoPoint(to),8);g2.drawLine(owner,from,to);}
    else if(g3){g3.beginColor(owner,style.color);g3.drawSphere(owner,copyGizmoPoint(to),style.radius,false,style.segments,style.rings);g3.drawLine(owner,from,to);}
}

export class SplineJunctionGizmos{
    constructor(public readonly component:SplineJunction){}
    onDrawGizmosSelected():void{
        const c=this.component;
        if(c.enabled===false||!activeGizmoNode(c.node)||!Array.isArray(c.connections))return;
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
        if(c.enabled===false||!activeGizmoNode(c.node))return;
        try{
            drawMarker(c.node,c.getSpline(),()=>c.getProgress(),
                {color:new Color(255,210,50,255),radius:.17,segments:10,rings:8});
        }catch{/* Stale geometry: no gameplay work. */}
    }
}
