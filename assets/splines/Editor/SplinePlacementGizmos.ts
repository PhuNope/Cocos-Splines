import {Color,Vec3} from 'cc';
import type {SplineObjectController} from '../Components/SplineObjectController';
import {samplePlacementMarkers,type PlacementDiagnostic,type PlacementReason} from '../Core/SplinePlacementDiagnostics';

// Seven-segment decimal glyphs using the already-supported line primitive.
const DIGITS=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
const SEGMENTS:Readonly<Record<string,readonly [number,number,number,number]>>={
    a:[0,2,1,2],b:[1,2,1,1],c:[1,1,1,0],d:[1,0,0,0],
    e:[0,0,0,1],f:[0,1,0,2],g:[0,1,1,1],
};
/** Selected-only world XY index strokes; no text API or additional Nodes. */
function drawIndex(g:any,node:SplineObjectController['node'],p:Vec3,index:number,size:number):void{
    if(!Number.isInteger(index)||index<0||index>2047)return;
    const digits=String(index),unit=size*.45,origin=p.x-(digits.length*1.35-.35)*unit*.5;
    const y=p.y+size*1.4;
    for(let i=0;i<digits.length;i++){
        const x=origin+i*unit*1.35;
        for(const segment of DIGITS[Number(digits[i])]){
            const [ax,ay,bx,by]=SEGMENTS[segment];
            g.drawLine(node,new Vec3(x+ax*unit,y+ay*unit,p.z),new Vec3(x+bx*unit,y+by*unit,p.z));
        }
    }
}
/** Cocos-Gizmos v3 drawer. Read-only: never runs Respawn, writes a Knot, creates
 * a Node or performs a Scene snapshot. Full candidate planning is cached by
 * the component's placement revision, then drawing is capped at 256 markers.
 */
export class SplinePlacementGizmos {
    constructor(public readonly component:SplineObjectController){}
    private cachedRevision='';
    private cachedPoints:PlacementDiagnostic[]=[];
    private lastError='';
    private colorOf(reason:PlacementReason):Color{
        switch(reason){
            case 'accepted': return new Color(80,220,130,255);  // green
            case 'surface': return new Color(255,152,68,255);  // orange
            case 'collider':return new Color(242,78,85,255);   // red
            case 'peer':    return new Color(189,117,241,255); // purple
            case 'exclusion':return new Color(152,159,171,255);// gray
            case 'density': return new Color(255,216,86,255);  // yellow
            case 'spacing': return new Color(80,158,246,255);  // blue
        }
    }
    onDrawGizmosSelected():void{
        const c=this.component;
        if(!c.showPlacementGizmos||!c.node?.isValid)return;
        const g=(globalThis as any).Gizmos3D;
        if(!g?.beginColor||!g?.drawLine)return;
        try{
            const revision=c.placementPreviewRevision();
            if(this.cachedRevision!==revision){
                this.cachedPoints=c.previewPlacement();
                this.cachedRevision=revision;
                this.lastError='';
            }
        }catch(error){
            this.cachedPoints=[];
            this.cachedRevision='';
            const message=error instanceof Error?error.message:String(error);
            if(message!==this.lastError){
                this.lastError=message;
                console.warn('[cocos-splines] Placement Debug Gizmos preview:',message);
            }
            return;
        }
        const limit=Math.min(256,Math.max(1,Math.floor(c.placementGizmoLimit)||96));
        const size=Math.min(2,Math.max(.02,c.placementGizmoSize||.12));
        const markers=samplePlacementMarkers(this.cachedPoints,limit);
        const focus=c.getPlacementInspection(this.cachedRevision);
        const focused=focus===null?undefined:this.cachedPoints.find(p=>p.index===focus);
        // Reserve a marker slot, never exceed the existing marker cap.
        if(focused&&!markers.some(p=>p.index===focused.index)){
            markers[markers.length-1]=focused;
            markers.sort((a,b)=>a.index-b.index);
        }
        // Label only already-drawn markers; cap independent from marker budget.
        const labelLimit=Math.min(64,Math.max(1,Math.floor(c.placementLabelLimit)||32));
        const labelled=new Set(c.showPlacementIndices?samplePlacementMarkers(markers,Math.min(labelLimit,limit)).map(p=>p.index):[]);
        if(focused&&!labelled.has(focused.index)){
            if(labelled.size>=Math.min(labelLimit,limit))labelled.delete(Array.from(labelled)[labelled.size-1]);
            labelled.add(focused.index);
        }
        for(const entry of markers){
            const p=new Vec3(entry.position.x,entry.position.y,entry.position.z);
            g.beginColor(c.node,this.colorOf(entry.reason));
            if(g.drawSphere)g.drawSphere(c.node,p,size,false,8,6);
            else{
                const x=size,y=size;
                g.drawLine(c.node,new Vec3(p.x-x,p.y,p.z),new Vec3(p.x+x,p.y,p.z));
                g.drawLine(c.node,new Vec3(p.x,p.y-y,p.z),new Vec3(p.x,p.y+y,p.z));
                g.drawLine(c.node,new Vec3(p.x,p.y,p.z-x),new Vec3(p.x,p.y,p.z+x));
            }
            if(c.showPlacementFootprints&&entry.radius>size&&g.drawSphere)
                g.drawSphere(c.node,p,entry.radius,false,12,8);
            if(labelled.has(entry.index))drawIndex(g,c.node,p,entry.index,size);
            if(entry.index===focus){
                g.beginColor(c.node,new Color(255,255,255,255));
                const r=size*1.8;
                // Six axis ticks, visible with or without drawSphere.
                for(const axis of ['x','y','z'] as const)for(const sign of [-1,1]){
                    const a=new Vec3(p.x,p.y,p.z),b=new Vec3(p.x,p.y,p.z);
                    a[axis]+=sign*r;b[axis]+=sign*(r+size*.6);
                    g.drawLine(c.node,a,b);
                }
            }
        }
    }
}
