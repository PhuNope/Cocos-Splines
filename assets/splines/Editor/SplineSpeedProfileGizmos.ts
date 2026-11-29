import {Color,Vec3} from 'cc';
import type {SplineSpeedProfile} from '../Components/SplineSpeedProfile';
import {compileSpeedProfile,sampleSpeedProfile,lookaheadSpeedZoneLimit,type CompiledSpeedProfile} from '../Core/SplineSpeedProfileMath';
import {headwayWorldArc} from '../Core/SplineHeadwayWorldArc';
import {worldArcDistanceAt,type WorldArcSample} from '../Core/SplineWorldArcLength';

export type SpeedGuideKind='slow'|'normal'|'fast'|'zone'|'approach';
export interface SpeedGuideSegment {from:number;to:number;kind:SpeedGuideKind}
export interface SpeedGuideMarker {progress:number;kind:SpeedGuideKind;key:boolean}
const rateKind=(rate:number):SpeedGuideKind=>rate<.995?'slow':rate>1.005?'fast':'normal';
const finite=(p:Vec3)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
function progressAtDistance(arc:readonly WorldArcSample[],distance:number):number{
    if(distance<=0)return 0;
    if(distance>=arc[arc.length-1].distance)return 1;
    let lo=0,hi=arc.length-1;
    while(lo+1<hi){const mid=(lo+hi)>>>1;if(arc[mid].distance<distance)lo=mid;else hi=mid;}
    const a=arc[lo],b=arc[hi],span=b.distance-a.distance;
    return span>0?a.progress+(b.progress-a.progress)*(distance-a.distance)/span:b.progress;
}
/** Bounded, engine-independent diagnostic plan. Split at authored boundaries
 * before midpoint classification, so a zone shorter than one sample is visible.
 * Assumes base playback rate 1 and Loop wrapping on closed sources. */
export function buildSpeedGuide(profile:CompiledSpeedProfile,closed:boolean,direction:1|-1,
    samples:number,lookahead:number,arc:readonly WorldArcSample[]|null):
    {segments:SpeedGuideSegment[];markers:SpeedGuideMarker[]}{
    sampleSpeedProfile(profile,0,closed); // validate wrapped zones before planning
    if(!Number.isFinite(lookahead)||lookahead<0||lookahead>100000)throw Error('Invalid speed guide lookahead.');
    const n=Math.min(96,Math.max(8,Math.floor(samples)||48));
    const boundaries=new Set<number>();
    for(let i=0;i<=n;i++)boundaries.add(i/n);
    const markers:SpeedGuideMarker[]=[];
    for(const key of profile.keys){
        boundaries.add(key.progress);
        markers.push({progress:key.progress,kind:rateKind(key.multiplier),key:true});
    }
    const length=arc?.[arc.length-1]?.distance??0;
    if(lookahead>0&&profile.zones.length&&(!arc||!Number.isFinite(length)||length<=0))
        throw Error('Speed guide requires a valid World arc.');
    for(const zone of profile.zones){
        boundaries.add(zone.start);boundaries.add(zone.end);
        markers.push({progress:zone.start,kind:'zone',key:false},{progress:zone.end,kind:'zone',key:false});
        if(arc&&lookahead>0&&!(zone.start===1&&zone.end===0)){
            const entry=direction===1?zone.start:zone.end;
            let d=worldArcDistanceAt(arc,entry)-direction*lookahead;
            if(closed&&lookahead<length)d=((d%length)+length)%length;
            if(d>0&&d<length)boundaries.add(progressAtDistance(arc,d));
        }
    }
    const points=Array.from(boundaries).sort((a,b)=>a-b),segments:SpeedGuideSegment[]=[];
    for(let i=1;i<points.length;i++){
        const from=points[i-1],to=points[i],p=from+(to-from)*.5;
        const sample=sampleSpeedProfile(profile,p,closed);
        const approach=arc&&lookahead>0?lookaheadSpeedZoneLimit(profile.zones,p,direction,closed,
            lookahead,sample.multiplier,length,x=>worldArcDistanceAt(arc,x)):Infinity;
        const kind=Number.isFinite(sample.limit)?'zone':approach<sample.multiplier?'approach':rateKind(sample.multiplier);
        segments.push({from,to,kind});
    }
    return {segments,markers};
}
const colors:Record<SpeedGuideKind,readonly [number,number,number]>={
    slow:[70,140,255],normal:[85,224,130],fast:[202,131,255],zone:[242,78,85],approach:[255,190,65],
};
/** Selected-only Cocos-Gizmos v3 drawer. Never moves nodes, writes assets,
 * evaluates a follower, or makes Scene history. */
export class SplineSpeedProfileGizmos{
    constructor(public readonly component:SplineSpeedProfile){}
    onDrawGizmosSelected():void{
        const c=this.component,s=c.spline;
        const g=(globalThis as any).Gizmos3D;
        if(!c.showGizmos||c.enabled===false||!c.node?.isValid||c.node.activeInHierarchy===false||
           !s||!s.node?.isValid||s.count<2||!g?.beginColor||!g?.drawLine)return;
        const size=Math.min(2,Math.max(.02,Number.isFinite(c.gizmoMarkerSize)?c.gizmoMarkerSize:.12));
        try{
            const compiled=compileSpeedProfile(c.keys,c.zones,c.interpolation);
            const arc=c.zoneLookaheadDistance>0&&compiled.zones.length?headwayWorldArc(s):null;
            const plan=buildSpeedGuide(compiled,!!s.closed,c.gizmoReverse?-1:1,c.gizmoSamples,c.zoneLookaheadDistance,arc);
            // Stage every required point before emitting anything: invalid
            // geometry must not leave a half-rendered or misleading guide.
            const positions=new Map<number,Vec3>();
            const position=(p:number)=>{
                let v=positions.get(p);
                if(!v){v=s.evaluateWorldPosition(p);if(!finite(v))throw Error('Invalid speed guide position.');
                    v=new Vec3(v.x,v.y,v.z);positions.set(p,v);}
                return v;
            };
            for(const segment of plan.segments){position(segment.from);position(segment.to);}
            for(const marker of plan.markers)position(marker.progress);
            const color=(kind:SpeedGuideKind)=>{const [r,gc,b]=colors[kind];g.beginColor(c.node,new Color(r,gc,b,255));};
            for(const segment of plan.segments){
                color(segment.kind);g.drawLine(c.node,position(segment.from),position(segment.to));
            }
            for(const marker of plan.markers){
                const p=position(marker.progress);
                color(marker.kind);
                if(marker.key&&g.drawSphere)g.drawSphere(c.node,p,size,false,8,6);
                else{
                    // Distinct boundary cross / key fallback. World units,
                    // independent of the owner Node's scale or orientation.
                    g.drawLine(c.node,new Vec3(p.x-size,p.y,p.z),new Vec3(p.x+size,p.y,p.z));
                    g.drawLine(c.node,new Vec3(p.x,p.y-size,p.z),new Vec3(p.x,p.y+size,p.z));
                    g.drawLine(c.node,new Vec3(p.x,p.y,p.z-size),new Vec3(p.x,p.y,p.z+size));
                }
            }
        }catch{ /* Invalid authored profiles or geometry draw nothing. */ }
    }
}
