import {Color,Quat,Vec3} from 'cc';
import type {SplineNoise} from '../Components/SplineNoise';
import {activeGizmoNode,activeGizmoSpline,finiteGizmoPoint,copyGizmoPoint,getGizmoBackend} from './SplineGizmoUtils';

/** Selected-only, bounded, read-only visualization of the same noise field
 * consumed by ordinary SplineObjectController. No Node or asset writes.
 * No cached world samples: transform/geometry changes are reflected on the
 * next draw. Sampling is deliberately approximate, not a geometric bound. */
export class SplineNoiseGizmos{
    constructor(public readonly component:SplineNoise){}
    private lastError='';
    onDrawGizmosSelected():void{
        const c=this.component;
        try{
            const g=getGizmoBackend('3D',['beginColor','drawLine']);
            if(!c.enabled||!c.showGizmos||!activeGizmoNode(c.node)||!g)return;
            const spline=c.getSpline();
            if(!activeGizmoSpline(spline))return;
            const count=Math.min(128,Math.max(8,Math.floor(Number.isFinite(c.gizmoSamples)?c.gizmoSamples:64)));
            const samples:{source:Vec3;offset:Vec3}[]=[];
            // Complete preflight before emitting any draw commands. Invalid
            // enabled layers or nonfinite frames cannot yield a partial guide.
            for(let i=0;i<=count;i++){
                const progress=i/count;
                const point=spline.evaluateWorldPosition(progress);
                if(!finiteGizmoPoint(point))throw Error('Nonfinite noise preview sample.');
                const source=copyGizmoPoint(point);
                const frame=Quat.multiply(new Quat(),spline.node.worldRotation,spline.evaluateRotation(progress));
                const displacement=Vec3.transformQuat(new Vec3(),c.sample(progress),frame);
                const offset=Vec3.add(new Vec3(),source,displacement);
                if(!finiteGizmoPoint(offset))
                    throw Error('Nonfinite noise preview sample.');
                samples.push({source,offset});
            }
            this.lastError='';
            if(c.showSourceGizmos){
                g.beginColor(c.node,new Color(145,155,170,255));
                for(let i=1;i<samples.length;i++)g.drawLine(c.node,samples[i-1].source,samples[i].source);
            }
            g.beginColor(c.node,new Color(55,206,250,255));
            for(let i=1;i<samples.length;i++)g.drawLine(c.node,samples[i-1].offset,samples[i].offset);
            if(c.showDisplacementGizmos){
                g.beginColor(c.node,new Color(255,184,70,255));
                // At most 33 vectors (including both endpoints), even when
                // using the maximum 128-segment curve preview.
                const stride=Math.ceil(count/32);
                for(let i=0;i<samples.length;i++){
                    if(i%stride!==0&&i!==count)continue;
                    const {source,offset}=samples[i];
                    if(source.x!==offset.x||source.y!==offset.y||source.z!==offset.z)
                        g.drawLine(c.node,source,offset);
                }
            }
        }catch(error){
            const message=error instanceof Error?error.message:String(error);
            if(message!==this.lastError){this.lastError=message;console.warn('[cocos-splines] Noise preview:',message);}
        }
    }
}
