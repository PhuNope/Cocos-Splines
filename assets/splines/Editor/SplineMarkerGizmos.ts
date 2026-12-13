import {Color,Vec3,Quat} from 'cc';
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

/** Selected-only, bounded diagnostic drawing. Straight lane connectors
 * are authored relationships, not collision-free trajectories. */
function drawLaneMapping(c:SplineJunction):void{
    const backend=getGizmoBackend('3D',['beginColor','drawLine','drawSphere']);
    if(!backend||!c.enableLaneMapping)return;
    const report=c.inspectLaneMapping();
    if(report.status==='disabled')return;
    if(report.status==='invalid'){
        const origin=c.node.worldPosition;
        if(finiteGizmoPoint(origin)){
            backend.beginColor(c.node,new Color(245,80,90,255));
            backend.drawSphere(c.node,copyGizmoPoint(origin),.24,false,8,6);
        }
        return;
    }
    const sample=(index:number,offset:number):Vec3|null=>{
        const link=c.connections[index],s=link?.spline;
        if(!activeGizmoSpline(s))return null;
        const p=link.getProgress();
        if(!validGizmoProgress(p))return null;
        const center=s.evaluateWorldPosition(p);
        if(!finiteGizmoPoint(center))return null;
        const rotation=Quat.multiply(new Quat(),s.node.worldRotation,s.evaluateRotation(p));
        const delta=Vec3.transformQuat(new Vec3(),new Vec3(offset,0,0),rotation);
        const point=Vec3.add(new Vec3(),center,delta);
        return finiteGizmoPoint(point)?copyGizmoPoint(point):null;
    };
    // Budget applies only to drawing, not report validation/coverage.
    for(const row of report.rows.slice(0,256)){
        try{
            const from=sample(row.entryIndex,row.fromOffset),to=sample(row.exitIndex,row.toOffset);
            if(!from||!to)continue;
            backend.beginColor(c.node,row.merge?new Color(255,180,65,255):new Color(75,225,135,255));
            backend.drawLine(c.node,from,to);
            backend.drawSphere(c.node,to,.095,false,8,6);
        }catch{/* Stale frame: omit this connector. */}
    }
    for(const lane of report.uncovered.slice(0,256)){
        try{
            const p=sample(lane.entryIndex,lane.offset);if(!p)continue;
            backend.beginColor(c.node,new Color(245,95,115,255));
            backend.drawSphere(c.node,p,.12,false,8,6);
        }catch{/* Stale frame: omit this lane. */}
    }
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
        try{drawLaneMapping(c);}catch{/* Diagnostics never affect authoring. */}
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
