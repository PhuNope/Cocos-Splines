import { _decorator, Component, Vec3, Enum } from 'cc';
import { registerGizmos } from 'db://cocos-gizmos/RegisterGizmos';
import { SplineModifierGizmos } from '../Editor/SplineModifierGizmos';
import { SplineContainer } from '../Core/SplineContainer';
import { ModifierValues, ModifierKeyOrderCache, evaluateOrderedModifier } from '../Core/SplineModifierMath';
const {ccclass,property,menu,executeInEditMode}=_decorator;
export enum ModifierInterpolation { Linear=0,SmoothStep=1 }
Enum(ModifierInterpolation);

/** Serialized keyframe on normalized arc length. Defaults to neutral modifiers. */
@ccclass('Splines.SplineModifierKey')
export class SplineModifierKey {
    @property({range:[0,1,0.001],slide:true}) progress=0;
    @property({tooltip:'Right, Up, Forward offsets in spline frame.'}) offset=new Vec3();
    @property scale=new Vec3(1,1,1);
    @property({min:0.01}) width=1;
    @property({min:0.01}) speed=1;
    @property({tooltip:'Extra roll around spline forward (degrees)'}) roll=0;
}

/** Unity/Dreamteck-style reusable modifiers. Consumers opt in explicitly. */
@ccclass('Splines.SplineModifiers')
@registerGizmos(SplineModifierGizmos)
@menu('Splines/Spline Modifiers')
@executeInEditMode(true)
export class SplineModifiers extends Component {
    @property({type:SplineContainer}) spline:SplineContainer|null=null;
    @property({type:Enum(ModifierInterpolation)}) interpolation:ModifierInterpolation=ModifierInterpolation.SmoothStep;
    @property({type:[SplineModifierKey]}) keys:SplineModifierKey[]=[];
    @property({tooltip:'Show selected-only key markers and modifier guides in Scene. Requires Cocos-Gizmos.'}) showGizmos=true;
    @property({min:8,max:96,step:1,tooltip:'Preview samples along normalized arc distance. Capped to avoid slowing the Editor.'}) gizmoSamples=32;
    @property({tooltip:'Draw cyan spline path AFTER applying Offset modifiers.'}) showOffsetGizmos=true;
    @property({tooltip:'Draw green width-multiplier guides (not the actual road mesh).'} ) showWidthGizmos=true;
    @property({min:0.1,max:100,tooltip:'Reference base width for gizmo guides only. Road Width is configured on SplineRoad.'}) gizmoBaseWidth=2;
    @property({tooltip:'Show key markers. Blue means Speed < 1; yellow = 1; orange means Speed > 1.'}) showKeyGizmos=true;
    @property({tooltip:'At each key, draw local X/Y/Z axes with Scale and Roll applied. Editor-only visualization.'}) showFrameGizmos=false;
    /** Selectable path used for modifier visualization; no spline knots are modified. */
    public getSpline():SplineContainer|null {
        return this.spline||this.node.getComponent(SplineContainer)||this.node.parent?.getComponent(SplineContainer)||null;
    }

    

    private readonly keyOrder=new ModifierKeyOrderCache();
    /** Independent result, safe for callers to retain or mutate. */
    public sample(progress:number):ModifierValues {
        return evaluateOrderedModifier(this.keyOrder.resolve(this.keys),progress,
            this.interpolation===ModifierInterpolation.Linear?'linear':'smooth');
    }
    /** Allocation-free result path for caller-owned scratch storage.
     * Never share the output between nested/reentrant evaluations. */
    public sampleInto(progress:number,out:ModifierValues):ModifierValues{
        return evaluateOrderedModifier(this.keyOrder.resolve(this.keys),progress,
            this.interpolation===ModifierInterpolation.Linear?'linear':'smooth',out);
    }
    /**
     * Resolve the key order once for a synchronous, read-only sampling batch.
     * Do not mutate authored keys/interpolation inside consume or retain the
     * sampler beyond this call. Each caller owns its result storage.
     */
    public withSamplingBatch<T>(consume:(sample:(progress:number,out:ModifierValues)=>ModifierValues)=>T):T{
        const order=this.keyOrder.resolve(this.keys);
        const mode=this.interpolation===ModifierInterpolation.Linear?'linear':'smooth';
        let active=true;
        try{
            return consume((progress,out)=>{
                if(!active)throw Error('Modifier sampling batch has ended.');
                return evaluateOrderedModifier(order,progress,mode,out);
            });
        }finally{active=false;}
    }
    /** Convert absolute spline-local distance to a modifier sample. */
    public sampleDistance(distance:number):ModifierValues {
        const spline=this.getSpline();
        return this.sample(spline&&spline.length>1e-8?distance/spline.length:0);
    }
    public getRevision():string {return JSON.stringify([this.interpolation,this.keys.map(k=>[k.progress,k.offset,k.scale,k.width,k.speed,k.roll])]);}
}
