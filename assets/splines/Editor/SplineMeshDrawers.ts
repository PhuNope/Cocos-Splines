import { Color, Mat4, Node, Vec3 } from 'cc';
import {activeGizmoNode,finiteGizmoPoint,getGizmoBackend} from './SplineGizmoUtils';
import type { MeshGizmoLines } from '../Core/SplineMeshGizmos';
import type { SplineRoad } from '../Components/SplineRoad';
import type { SplineExtrude } from '../Components/SplineExtrude';
import type { SplineMeshDeform } from '../Components/SplineMeshDeform';
import type { SplineObjectBender } from '../Components/SplineObjectBender';
import type { SplineJunctionMesh } from '../Components/SplineJunctionMesh';
import type { SplineGeometryGraphRenderer } from '../Components/SplineGeometryGraphRenderer';

/** Draw selection wireframe if the separately installed Cocos-Gizmos is present. */
export function drawMeshGizmoLines(owner:Node, modelNode:Node, geometry:MeshGizmoLines|null, color:Color):void {
    try{
        const gizmos=getGizmoBackend('3D',['beginColor','drawLine']);
        if(!gizmos||!geometry||!activeGizmoNode(owner)||!activeGizmoNode(modelNode))return;
        const p=geometry.positions,edges=geometry.edgePairs;
        // The Core sampler emits at most 2400 edges and two vertices per
        // edge. Validate the entire compact cache before emitting any lines.
        if(!Array.isArray(p)||!Array.isArray(edges)||!edges.length||p.length%3||edges.length%2||
           p.length>14400||edges.length>4800)return;
        const count=p.length/3,world:Mat4=modelNode.worldMatrix;
        if(!p.every(Number.isFinite)||!edges.every(i=>Number.isInteger(i)&&i>=0&&i<count))return;
        const cache:Vec3[]=[];
        for(let i=0;i<p.length;i+=3){
            const point=Vec3.transformMat4(new Vec3(),new Vec3(p[i],p[i+1],p[i+2]),world);
            if(!finiteGizmoPoint(point))return;
            cache.push(point);
        }
        gizmos.beginColor(owner,color);
        for(let i=0;i<edges.length;i+=2)gizmos.drawLine(owner,cache[edges[i]],cache[edges[i+1]]);
    }catch{/* Invalid or stale preview geometry/backend; no runtime mutation. */}
}

interface MeshGizmoOwner {readonly enabled?:boolean;readonly node:Node;readonly showMeshGizmos:boolean;getMeshGizmoGeometry():MeshGizmoLines|null;}
abstract class SingleMeshDrawer<T extends MeshGizmoOwner> {
    constructor(public readonly component:T,private readonly color:Color){}
    onDrawGizmosSelected():void {
        const owner=this.component;
        if(owner.enabled===false||!owner.showMeshGizmos||!activeGizmoNode(owner.node))return;
        try{
            if(!getGizmoBackend('3D',['beginColor','drawLine']))return;
            drawMeshGizmoLines(owner.node,owner.node,owner.getMeshGizmoGeometry(),this.color);
        }catch{/* Stale component cache. */}
    }
}

export class SplineRoadGizmos extends SingleMeshDrawer<SplineRoad> {
    constructor(component:SplineRoad){super(component,new Color(68,190,255,255));}
}

export class SplineExtrudeGizmos extends SingleMeshDrawer<SplineExtrude> {
    constructor(component:SplineExtrude){super(component,new Color(255,163,75,255));}
}

export class SplineMeshDeformGizmos extends SingleMeshDrawer<SplineMeshDeform> {
    constructor(component:SplineMeshDeform){super(component,new Color(102,225,152,255));}
}

export class SplineJunctionMeshGizmos extends SingleMeshDrawer<SplineJunctionMesh> {
    constructor(component:SplineJunctionMesh){super(component,new Color(190,132,255,255));}
}

export class SplineGeometryGraphGizmos extends SingleMeshDrawer<SplineGeometryGraphRenderer> {
    constructor(component:SplineGeometryGraphRenderer){
        super(component,new Color(150,218,245,255));
    }
}

export class SplineObjectBenderGizmos {
    constructor(public readonly component:SplineObjectBender){}
    onDrawGizmosSelected():void {
        const owner=this.component;
        if(owner.enabled===false||!owner.showMeshGizmos||!activeGizmoNode(owner.node))return;
        try{
            if(!getGizmoBackend('3D',['beginColor','drawLine']))return;
            const color=new Color(255,137,213,255);
            for(const entry of owner.getMeshGizmoSamples())drawMeshGizmoLines(owner.node,entry.node,entry.geometry,color);
        }catch{/* Stale component cache. */}
    }
}
