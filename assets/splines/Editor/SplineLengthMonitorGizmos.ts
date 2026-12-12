import {Color,Vec3} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import type {SplineLengthMonitor,SplineLengthThreshold,SplineLengthDiagnostics,SplineLengthThresholdDiagnostics} from '../Components/SplineLengthMonitor';
import {activeGizmoNode,activeGizmoSpline,finiteGizmoPoint,copyGizmoPoint,getGizmoBackend} from './SplineGizmoUtils';

type Band={id:string|null;threshold:number;lower:number;upper:number};
export interface LengthGuideRow{ id:string|null; threshold:number;lower:number;upper:number; }
export interface LengthGuide{extent:number;current:number;rows:LengthGuideRow[]}
function band(id:string|null,threshold:number,hysteresis:number):Band|null{
    const upper=threshold+hysteresis;
    if(!Number.isFinite(threshold)||threshold<0||!Number.isFinite(hysteresis)||hysteresis<0||!Number.isFinite(upper))return null;
    return {id,threshold,lower:Math.max(0,threshold-hysteresis),upper};
}
/** Pure normalized ruler, not a follower-position guide or a crossing latch.
 * All distances use the same metric as the monitor's current measurement.
 * An unreachable threshold extends the ruler rather than clamping to length. */
export function buildLengthGuide(length:number,threshold:number,hysteresis:number,additional:readonly SplineLengthThreshold[]):LengthGuide{
    if(!Number.isFinite(length)||length<0)throw Error('Invalid measured length.');
    const primary=band(null,threshold,hysteresis),rows:Band[]=primary?[primary]:[];
    const ids=new Set<string>(),extra:Band[]=[];
    let valid=Array.isArray(additional)&&additional.length<=64;
    if(valid)for(const row of additional){
        if(!row||typeof row.id!=='string'||!row.id.trim()||row.id.length>64||/[\u0000-\u001f\u007f]/.test(row.id)||
           ids.has(row.id)||typeof row.enabled!=='boolean'||!Array.isArray(row.onCrossAbove)||!Array.isArray(row.onCrossBelow)){
            valid=false;break;
        }
        const b=band(row.id,row.threshold,row.hysteresis);
        if(!b){valid=false;break;}
        ids.add(row.id);if(row.enabled)extra.push(b);
    }
    if(valid)rows.push(...extra);
    const extent=Math.max(length,...rows.map(r=>r.upper))||1;
    return {extent,current:length/extent,rows:rows.map(r=>({id:r.id,threshold:r.threshold/extent,lower:r.lower/extent,upper:r.upper/extent}))};
}
export interface LengthStateMarker{row:number;baseline:number;side:'above'|'below'|null}
export interface LengthStateGuide{guide:LengthGuide;baseline:number|null;markers:LengthStateMarker[]}
function validBaseline(n:number|null):n is number{return n!==null&&Number.isFinite(n)&&n>=0;}
/** Recorded baselines share the ruler's metric and extend its extent instead
 * of clamping an older, larger value. Only ready rows are projected. */
export function buildLengthStateGuide(length:number,threshold:number,hysteresis:number,
    additional:readonly SplineLengthThreshold[],diagnostics:SplineLengthDiagnostics|null):LengthStateGuide{
    const guide=buildLengthGuide(length,threshold,hysteresis,additional);
    if(!diagnostics||diagnostics.baselineStatus!=='ready'||!validBaseline(diagnostics.lengthBaseline))
        return {guide,baseline:null,markers:[]};
    const eligible=new Map<string|null,SplineLengthThresholdDiagnostics>();
    const add=(r:SplineLengthThresholdDiagnostics)=>{
        if(r.status==='ready'&&validBaseline(r.baselineLength)&&
            (r.latchedSide==='above'||r.latchedSide==='below'||r.latchedSide===null))eligible.set(r.id,r);
    };
    add(diagnostics.primary);
    if(diagnostics.additionalStatus==='valid'&&diagnostics.thresholds.length<=64)
        for(const r of diagnostics.thresholds)add(r);
    let extent=Math.max(length,diagnostics.lengthBaseline);
    const markers:LengthStateMarker[]=[];
    // Match the authored row IDs and current band, not the compact display
    // index (disabled rows can sit between two visible rows).
    const configs=new Map<string|null,Band>();
    const p=band(null,threshold,hysteresis);if(p)configs.set(null,p);
    if(Array.isArray(additional)&&additional.length<=64)for(const r of additional){
        if(!r||!r.enabled)continue;
        const b=band(r.id,r.threshold,r.hysteresis);if(b)configs.set(r.id,b);
    }
    for(let i=0;i<guide.rows.length;i++){
        const r=guide.rows[i],d=eligible.get(r.id),b=configs.get(r.id);
        if(!d||!b||!validBaseline(d.baselineLength)||d.threshold!==b.threshold||
            d.lowerThreshold!==b.lower||d.upperThreshold!==b.upper)continue;
        extent=Math.max(extent,d.baselineLength);
        markers.push({row:i,baseline:d.baselineLength,side:d.latchedSide});
    }
    // Rebuild using the extended extent, then restore the actual current
    // measurement on the ruler rather than displaying the extent as current.
    const expanded=buildLengthGuide(extent,threshold,hysteresis,additional);
    expanded.current=length/expanded.extent;
    return {guide:expanded,baseline:diagnostics.lengthBaseline/expanded.extent,
        markers:markers.map(m=>({...m,baseline:m.baseline/expanded.extent}))};
}
type GuideColor='axis'|'current'|'primary'|'additional'|'band'|'baseline'|'latchedAbove'|'latchedBelow'|'sample';
const colors:Record<GuideColor,readonly [number,number,number]>={
    axis:[120,135,150],current:[85,224,130],primary:[70,140,255],additional:[202,131,255],band:[255,190,65],
    baseline:[70,220,235],latchedAbove:[70,220,235],latchedBelow:[245,120,145],sample:[215,220,230]
};
/** Fixed World-unit display size, parallel to World XY, anchored at monitor
 * Node. Scale is visual only. Numeric lengths remain in monitor API; no
 * assumptions about an optional text-label backend. */
export class SplineLengthMonitorGizmos{
    constructor(public readonly component:SplineLengthMonitor){}
    onDrawGizmosSelected():void{
        const c=this.component;
        try{
            const g=getGizmoBackend('3D',['beginColor','drawLine']);
            if(!g||!c.showGizmos||c.enabled===false||!activeGizmoNode(c.node)||!activeGizmoSpline(c.getSpline()))return;
            const length=c.measureLength(),origin=c.node.worldPosition;
            if(length===null||!finiteGizmoPoint(origin))return;
            const diagnostics=c.showHysteresisState===true&&EDITOR_NOT_IN_PREVIEW===false?c.getLengthDiagnostics():null;
            const state=buildLengthStateGuide(length,c.threshold,c.hysteresis,c.thresholds,diagnostics);
            const anchor=copyGizmoPoint(origin),guide=state.guide;
            const point=(x:number,y:number)=>new Vec3(anchor.x+x*4,anchor.y+y,anchor.z);
            const lines:{kind:GuideColor;a:Vec3;b:Vec3}[]=[];
            const line=(kind:GuideColor,x1:number,y1:number,x2:number,y2:number)=>{
                const a=point(x1,y1),b=point(x2,y2);
                if(!finiteGizmoPoint(a)||!finiteGizmoPoint(b))throw Error('Invalid ruler position.');
                lines.push({kind,a,b});
            };
            // Top ruler: full extent and measured portion (including zero).
            line('axis',0,.3,1,.3);
            line('current',0,.36,guide.current,.36);
            line('current',guide.current,.24,guide.current,.44);
            guide.rows.forEach((r,i)=>{
                const y=.1-i*.24,kind=r.id===null?'primary':'additional';
                line('axis',0,y,1,y);
                if(r.upper>r.lower){
                    line('band',r.lower,y+.035,r.upper,y+.035);
                    line('band',r.lower,y-.055,r.lower,y+.08);
                    line('band',r.upper,y-.055,r.upper,y+.08);
                }
                line(kind,r.threshold,y-.09,r.threshold,y+.09);
            });
            // Recorded ordinary baseline is a separate cyan tick above the
            // live measured ruler. Per-row recorded baseline markers are
            // chevrons: up/down for positive-band latch, dash for zero band.
            if(state.baseline!==null)line('baseline',state.baseline,.47,state.baseline,.59);
            for(const marker of state.markers){
                const y=.1-marker.row*.24,x=marker.baseline;
                const left=Math.max(0,x-.016),right=Math.min(1,x+.016);
                if(marker.side===null){
                    line('sample',left,y-.13,right,y-.13);
                }else{
                    const above=marker.side==='above',kind=above?'latchedAbove':'latchedBelow';
                    const tip=above?y-.105:y-.17,edge=above?y-.17:y-.105;
                    line(kind,left,edge,x,tip);line(kind,x,tip,right,edge);
                }
            }
            // Current measurement reference spans every threshold row.
            if(guide.rows.length)line('current',guide.current,.24,guide.current,.01-(guide.rows.length-1)*.24);
            for(const {kind,a,b} of lines){
                const [r,gc,bc]=colors[kind];g.beginColor(c.node,new Color(r,gc,bc,255));g.drawLine(c.node,a,b);
            }
        }catch{/* Invalid geometry/backend: skip preview, never change event history. */}
    }
}
