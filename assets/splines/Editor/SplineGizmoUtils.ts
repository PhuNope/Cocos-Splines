import {Vec3} from 'cc';
import type {Color,Node} from 'cc';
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
