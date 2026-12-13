import {Vec3,Color} from 'cc';
import type {Node} from 'cc';
import type {ProjectionSearchWindow,TrackingDecision} from '../Core/SplineProjectionPolicy';
import type {SplineContainer} from '../Core/SplineContainer';

/** Editor-only guards. Missing backends and malformed geometry are
 * diagnostic omissions, never a reason to mutate a runtime component. */
export function finiteGizmoPoint(p:Vec3|null|undefined):p is Vec3{
    return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
}
export function copyGizmoPoint(p:Vec3):Vec3{return new Vec3(p.x,p.y,p.z);}
export function activeGizmoNode(n:Node|null|undefined):n is Node{
    return !!n?.isValid&&n.activeInHierarchy!==false;
}
export function activeGizmoSpline(s:SplineContainer|null|undefined):s is SplineContainer{
    return !!s&&s.enabled!==false&&activeGizmoNode(s.node)&&s.count>=2;
}
export function validGizmoProgress(p:number):boolean{return Number.isFinite(p)&&p>=0&&p<=1;}

interface GizmoMethods{
    beginColor(owner:Node,color:Color):void;
    drawLine(owner:Node,from:Vec3,to:Vec3):void;
    drawCircle(owner:Node,point:Vec3,radius:number):void;
    drawSphere(owner:Node,point:Vec3,radius:number,solid:boolean,segments:number,rings:number):void;
}
type Backend<K extends keyof GizmoMethods>=Pick<GizmoMethods,K>&Partial<GizmoMethods>;
/** Resolve per draw, not at import or construction: Editor can replace or
 * remove the backend during scene lifecycle. Required methods are checked
 * as callable, preserving the provider object as method receiver. */
export function getGizmoBackend<K extends keyof GizmoMethods>(
    dimension:'2D'|'3D',required:readonly K[]):Backend<K>|null{
    const g=(globalThis as unknown as {Gizmos2D?:Partial<GizmoMethods>;Gizmos3D?:Partial<GizmoMethods>})[
        dimension==='2D'?'Gizmos2D':'Gizmos3D'];
    if(!g||!required.every(k=>typeof g[k]==='function'))return null;
    return g as Backend<K>;
}

/** Stage bounded copied points before drawing; no connector across a seam. */
export function drawProjectionSearchWindow(owner:Node,spline:SplineContainer,w:ProjectionSearchWindow|null):void{
    const g=getGizmoBackend('3D',['drawLine','drawSphere']);
    if(!g||!w)return;
    try{
        const {startT:a,endT:b,anchorT}=w;
        if(![a,b].every(validGizmoProgress)||(a>b&&!spline.closed)||
            (anchorT!==null&&!validGizmoProgress(anchorT)))return;
        const pieces=a<=b?[[a,b]]:[[a,1],[0,b]];
        const sample=(t:number)=>{
            const p=spline.evaluateWorldPositionAtT(t);
            if(!finiteGizmoPoint(p))throw Error('Invalid projection guide sample.');
            return copyGizmoPoint(p);
        };
        const lines:Vec3[][]=[],endpoints:Vec3[]=[];
        for(const [start,end] of pieces){
            const n=start===end?0:32;
            const points=Array.from({length:n+1},(_,i)=>sample(i===n?end:start+(end-start)*i/n));
            lines.push(points);endpoints.push(points[0]);if(n)endpoints.push(points[n]);
        }
        const anchor=anchorT===null?null:sample(anchorT);
        g.beginColor?.(owner,new Color(70,210,130,255));
        for(const points of lines)for(let i=1;i<points.length;i++)g.drawLine(owner,points[i-1],points[i]);
        for(const p of endpoints)g.drawSphere(owner,p,.09,false,8,6);
        if(anchor){g.beginColor?.(owner,new Color(65,180,255,255));g.drawSphere(owner,anchor,.12,false,8,6);}
    }catch{/* Optional guide only. */}
}

/** Draw the current read-only decision, not a committed tracking event.
 * Red shows the rejected LOCAL candidate even if a global search also failed.
 * Violet shows an accepted full-range reacquisition. Invalid data draws nothing. */
export function drawProjectionCandidate(owner:Node,source:Vec3,decision:TrackingDecision,placement?:Vec3):void{
    const g=getGizmoBackend('3D',['drawLine','drawSphere']);
    if(!g||!finiteGizmoPoint(source)||decision.outcome==='invalid')return;
    const hit=decision.outcome==='lost'?decision.rejectedLocal:decision.hit;
    if(!finiteGizmoPoint(hit.worldPosition))return;
    const from=copyGizmoPoint(source),to=copyGizmoPoint(hit.worldPosition);
    const color=decision.outcome==='lost'?new Color(245,95,115,255):
        decision.outcome==='reacquired'?new Color(195,120,255,255):new Color(255,180,65,255);
    if(typeof g.beginColor==='function')g.beginColor(owner,color);
    g.drawLine(owner,from,to);g.drawSphere(owner,to,.14,false,8,6);
    if(decision.hit&&finiteGizmoPoint(placement)){
        const end=copyGizmoPoint(placement);
        if(end.x!==to.x||end.y!==to.y||end.z!==to.z){
            // Straight visual connector, not an arc-distance measurement.
            if(typeof g.beginColor==='function')g.beginColor(owner,new Color(87,235,190,255));
            g.drawLine(owner,copyGizmoPoint(to),end);
        }
    }
}
