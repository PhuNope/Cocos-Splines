/** Native adapter for Population Graph. Uses the shared stable world-frame
 * sampler and Object Controller's generated-root ownership convention.
 */
import {Node,Prefab,Vec3,Quat} from 'cc';
import type {SplinePrefabPool} from './SplinePrefabPool';
import {stagePopulationPlacements,type PopulationPlacement} from './SplinePopulationStaging';
import {SplineContainer} from './SplineContainer';
import {createWorldFrameField} from './SplineWorldFrames';
import type {PopulationGraphSource,PopulationGraphInstance} from './SplinePopulationGraph';
export function samplePopulationGraphSource(source:SplineContainer,samples:number):PopulationGraphSource{
    if(!Number.isInteger(samples)||samples<2||samples>64||!Number.isInteger(source.segmentCount)||source.segmentCount<1)
        throw Error('Population Graph requires 2–64 samples per curve and a valid spline.');
    const steps=Math.min(1024,Math.max(2,source.segmentCount*samples));
    const field=createWorldFrameField(source,0,1,steps);
    let previous:typeof field.frames[number]|null=null,distance=0;
    const frames=field.frames.map(f=>{
        if(previous)distance+=Math.hypot(f.position.x-previous.position.x,f.position.y-previous.position.y,f.position.z-previous.position.z);
        previous=f;
        return {position:{...f.position},forward:{...f.tangent},up:{...f.up},distance};
    });
    // Controller runs a fresh evaluator for each explicit snapshot.
    return {frames,closed:source.closed,revision:'fresh-source'};
}
export function stagePopulationGraphInstances(previous:Node|null,parent:Node,prefabs:ReadonlyArray<Prefab>,
    instances:ReadonlyArray<PopulationGraphInstance>,pool?:SplinePrefabPool,retirePool=pool):{root:Node;nodes:Node[]}{
    return stagePopulationPlacements(previous,parent,graphPopulationPlacements(prefabs,instances),pool,retirePool);
}
export function graphPopulationPlacements(prefabs:ReadonlyArray<Prefab>,
    instances:ReadonlyArray<PopulationGraphInstance>):PopulationPlacement[]{
    return instances.map(p=>({
        prefab:prefabs[p.prefabSlot],
        configure:(node:Node)=>{
            node.name='Spline Object '+String(p.index).padStart(3,'0');
            node.setWorldPosition(new Vec3(p.position.x,p.position.y,p.position.z));
            const forward=new Vec3(p.forward.x,p.forward.y,p.forward.z),up=new Vec3(p.up.x,p.up.y,p.up.z);
            const right=new Vec3(p.up.y*p.forward.z-p.up.z*p.forward.y,p.up.z*p.forward.x-p.up.x*p.forward.z,p.up.x*p.forward.y-p.up.y*p.forward.x);
            const q=Quat.fromAxes(new Quat(),right,up,forward);
            node.setWorldRotation(q);
            const s=node.scale.clone(),factor=p.scale??1;
            s.x*=factor;s.y*=factor;s.z*=factor;
            if(![s.x,s.y,s.z].every(v=>Number.isFinite(v)))throw Error('Population Graph produced invalid prefab scale.');
            node.setScale(s);
        }
    }));
}
