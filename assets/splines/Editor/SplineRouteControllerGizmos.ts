import {Color,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import type {SplineRouteController} from '../Components/SplineRouteController';
import type {SplineContainer} from '../Core/SplineContainer';
import type {ItineraryPreview} from '../Core/SplineRouteItineraryMath';
import type {SplineRoute} from '../Core/SplineNetwork';

export type ItineraryGuideKind='forward'|'backward'|'transfer'|'return'|'waypoint'|'unreachable'|'unchecked'|'start';
export interface GuidePoint{x:number;y:number;z:number}
export interface ItineraryGuideLine{kind:ItineraryGuideKind;from:GuidePoint;to:GuidePoint}
export interface ItineraryGuideMarker{kind:ItineraryGuideKind;point:GuidePoint;ordinal:number}
export interface ItineraryGuide{lines:ItineraryGuideLine[];markers:ItineraryGuideMarker[]}
const finite=(p:GuidePoint)=>!!p&&[p.x,p.y,p.z].every(Number.isFinite);
const unit=(p:number)=>Number.isFinite(p)&&p>=0&&p<=1;
const copy=(p:GuidePoint):GuidePoint=>({x:p.x,y:p.y,z:p.z});
const add=(p:GuidePoint,v:GuidePoint,k:number):GuidePoint=>({x:p.x+v.x*k,y:p.y+v.y*k,z:p.z+v.z*k});
const difference=(a:GuidePoint,b:GuidePoint):GuidePoint=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const normal=(v:GuidePoint):GuidePoint|null=>{const n=Math.hypot(v.x,v.y,v.z);return n>1e-9&&Number.isFinite(n)?{x:v.x/n,y:v.y/n,z:v.z/n}:null;};
const cross=(a:GuidePoint,b:GuidePoint):GuidePoint=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
/** Stage a bounded diagnostic centerline plan. A transfer is a connector,
 * not a traversed curve. Preserve route step order, including reverse
 * travel and closed seam transitions; never draw a shortcut over a seam.
 * Accepts sequential or explicitly computed optimized preview reports.
 */
export function buildItineraryGuide(report:ItineraryPreview<SplineContainer>,samples:number,size:number):ItineraryGuide{
    if(!report||!Array.isArray(report.legs)||report.legs.length<1||report.legs.length>9||
       !Number.isInteger(samples)||samples<4||samples>32||!Number.isFinite(size)||size<.02||size>2)
        throw Error('Invalid itinerary guide settings.');
    const lines:ItineraryGuideLine[]=[],markers:ItineraryGuideMarker[]=[];
    let steps=0,evaluations=0,ordinal=0;
    const point=(s:SplineContainer,p:number):GuidePoint=>{
        if(++evaluations>2048||!s||s.enabled===false||!s.node?.isValid||s.node.activeInHierarchy===false||s.count<2||!unit(p))
            throw Error('Invalid or excessive itinerary guide geometry.');
        const v=s.evaluateWorldPosition(p);
        if(!finite(v))throw Error('Invalid itinerary guide point.');
        return copy(v);
    };
    const line=(kind:ItineraryGuideKind,from:GuidePoint,to:GuidePoint)=>{
        if(lines.length>=4096||!finite(from)||!finite(to))throw Error('Itinerary guide line budget exceeded.');
        lines.push({kind,from:copy(from),to:copy(to)});
    };
    const arrow=(kind:ItineraryGuideKind,a:GuidePoint,b:GuidePoint)=>{
        const d=normal(difference(b,a));if(!d)return;
        const side=normal(cross(d,Math.abs(d.y)>.9?{x:1,y:0,z:0}:{x:0,y:1,z:0}));
        if(!side)return;
        const length=Math.min(size*2,Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)*.8);
        const base=add(b,d,-length);
        line(kind,b,add(base,side,length*.45));line(kind,b,add(base,side,-length*.45));
    };
    const first=report.legs[0].from;
    if(first)markers.push({kind:'start',point:point(first.spline,first.progress),ordinal:0});
    for(const leg of report.legs){
        const kind:ItineraryGuideKind=leg.status==='reachable'?(leg.repeatReturn?'return':'waypoint'):
            leg.status==='unchecked'?'unchecked':'unreachable';
        if(!leg.repeatReturn)ordinal++;
        const end=point(leg.to.spline,leg.to.progress);
        markers.push({kind,point:end,ordinal:leg.repeatReturn?1:ordinal});
        if(leg.status!=='reachable')continue;
        const route=leg.route as SplineRoute|null;
        if(!route||!Array.isArray(route.steps)||!route.splines?.get)throw Error('Guide requires runtime route geometry references.');
        for(const step of route.steps){
            if(++steps>256||!unit(step.fromProgress)||!unit(step.toProgress)||![1,-1].includes(step.direction))
                throw Error('Invalid or excessive itinerary route steps.');
            if(step.kind==='switch'){
                const a=point(route.splines.get(step.fromSplineId)!,step.fromProgress);
                const b=point(route.splines.get(step.toSplineId)!,step.toProgress);
                line('transfer',a,b);arrow('transfer',a,b);
                // Coincident endpoints still have a visible transfer marker.
                line('transfer',add(a,{x:0,y:1,z:0},-size),add(a,{x:0,y:1,z:0},size));
                continue;
            }
            if(step.kind!=='travel')throw Error('Unknown itinerary route step.');
            const s=route.splines.get(step.splineId);
            if(!s)throw Error('Missing itinerary spline.');
            const delta=step.toProgress-step.fromProgress;
            if(delta*step.direction<0){
                if(!s.closed||step.distance!==0||!(step.direction===1?step.fromProgress===1&&step.toProgress===0:step.fromProgress===0&&step.toProgress===1))
                    throw Error('Invalid itinerary travel direction.');
                continue; // zero-length closed seam
            }
            if(delta===0)continue;
            const travelKind:ItineraryGuideKind=leg.repeatReturn?'return':step.direction===1?'forward':'backward';
            const n=Math.max(1,Math.ceil(Math.abs(delta)*samples));
            let previous=point(s,step.fromProgress);
            for(let i=1;i<=n;i++){
                const p=point(s,i===n?step.toProgress:step.fromProgress+delta*i/n);
                line(travelKind,previous,p);
                if(i===Math.ceil(n/2))arrow(travelKind,previous,p);
                previous=p;
            }
        }
    }
    return {lines,markers};
}
const colors:Record<ItineraryGuideKind,readonly [number,number,number]>={forward:[85,224,130],
    backward:[202,131,255],transfer:[255,190,65],return:[70,140,255],waypoint:[95,220,230],
    unreachable:[242,78,85],unchecked:[128,128,128],start:[255,255,255]};
/** Selected-only Gizmos v3 drawer; no Scene/history writes, movement or
 * admission. Ordinal ticks use world coordinates, not unsupported text APIs. */
export class SplineRouteControllerGizmos{
    constructor(public readonly component:SplineRouteController){}
    onDrawGizmosSelected():void{
        const c=this.component,g=(globalThis as any).Gizmos3D;
        if(!EDITOR_NOT_IN_PREVIEW||!c.showGizmos||c.enabled===false||!c.node?.isValid||
           c.node.activeInHierarchy===false||!g?.beginColor||!g?.drawLine)return;
        try{
            const size=c.gizmoMarkerSize,plan=buildItineraryGuide(c.previewAuthoredItineraryGuide(),c.gizmoSamples,size);
            const v=(p:GuidePoint)=>new Vec3(p.x,p.y,p.z);
            const color=(kind:ItineraryGuideKind)=>{const [r,bg,b]=colors[kind];g.beginColor(c.node,new Color(r,bg,b,255));};
            const draw=(a:GuidePoint,b:GuidePoint)=>g.drawLine(c.node,v(a),v(b));
            for(const l of plan.lines){color(l.kind);draw(l.from,l.to);}
            for(const m of plan.markers){
                color(m.kind);
                const p=m.point;
                if(g.drawSphere)g.drawSphere(c.node,v(p),size,false,10,8);
                else for(const axis of [{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}])
                    draw(add(p,axis,-size),add(p,axis,size));
                // 1–8 ticks indicate visit ordinal; start has none.
                for(let i=0;i<m.ordinal;i++){
                    const x=(i-(m.ordinal-1)*.5)*size*.45;
                    const a=add(p,{x:1,y:0,z:0},x);
                    draw(add(a,{x:0,y:1,z:0},size*1.3),add(a,{x:0,y:1,z:0},size*2));
                }
            }
        }catch{ /* Invalid or over-budget authored geometry emits no guide. */ }
    }
}
