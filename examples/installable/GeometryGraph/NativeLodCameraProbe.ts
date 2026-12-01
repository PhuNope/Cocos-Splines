import {_decorator,Component,Camera,LODGroup,MeshRenderer,Vec3,Quat,Node,director,Director} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {planLodProbe,inspectLodProbeSample,QA_LOD_RATIOS,type LodProbeStep} from './NativeLodProbeMath';
const {ccclass,property}=_decorator;
// Creator 3.8.8 engine-internal readback. Feature-detect rather than access
// private cache maps or force a level; other backends can report unsupported.
interface NativeCamera {scene:NativeScene|null;matProj:{m05:number};visibility:number}
interface NativeGroup {scene:NativeScene|null;enabled:boolean;getLockedLODLevels():readonly number[];getScreenUsagePercentage(c:NativeCamera):number;getVisibleLODLevel(c:NativeCamera):number}
interface NativeScene {cameras:readonly NativeCamera[];lodGroups:readonly NativeGroup[];isCulledByLod(c:NativeCamera,m:unknown):boolean}
type Sample=ReturnType<typeof inspectLodProbeSample>;
interface Run {label:string;buildSha:string;camera:Camera;group:LODGroup;parent:Node|null;position:Vec3;rotation:Quat;warmup:number;steps:LodProbeStep[];index:number;settle:number;sampleCount:number;settleCount:number;
    rows:{step:LodProbeStep;samples:Sample[]}[];center:Vec3|null;direction:Vec3|null;expectedPosition:Vec3|null;models:unknown[][]|null;}
/** Play-only probe. Assign a dedicated perspective camera with no controller. */
@ccclass('CocosSplinesNativeLodCameraProbe')
export class CocosSplinesNativeLodCameraProbe extends Component{
    @property({type:Camera}) camera:Camera|null=null;
    @property({type:LODGroup}) lodGroup:LODGroup|null=null;
    @property autoStart=true;
    @property({min:2,max:30,step:1}) settleFrames=4;
    @property({min:1,max:10,step:1}) samplesPerStep=3;
    @property runLabel='local';
    @property({tooltip:'Full commit SHA from PREVIEW_BUILD.txt for QA evidence.'}) buildSha='';
    private run:Run|null=null;
    private reportJson='';
    public get lastReportJson():string{return this.reportJson;}
    public start():void{if(this.autoStart)this.startProbe();}
    public startProbe():boolean{
        if(EDITOR_NOT_IN_PREVIEW||this.run)return false;
        this.reportJson='';
        const c=this.camera,g=this.lodGroup;
        if(!c||!g||c.node===g.node||!Number.isInteger(this.settleFrames)||this.settleFrames<2||this.settleFrames>30||
            !Number.isInteger(this.samplesPerStep)||this.samplesPerStep<1||this.samplesPerStep>10){
            this.emitReport('blocked','Assign separate camera and LODGroup; invalid frame settings.',[]);return false;
        }
        // A dedicated camera must not be inside the tested hierarchy.
        for(let n:Node|null=c.node;n;n=n.parent)if(n===g.node){this.emitReport('blocked','Camera is inside the tested LOD hierarchy.',[]);return false;}
        this.run={label:this.runLabel.slice(0,256),buildSha:this.buildSha.trim().toLowerCase().slice(0,64),camera:c,group:g,parent:c.node.parent,position:c.node.position.clone(),rotation:c.node.rotation.clone(),warmup:4,steps:[],index:-1,settle:0,
            sampleCount:this.samplesPerStep,settleCount:this.settleFrames,rows:[],center:null,direction:null,expectedPosition:null,models:null};
        director.on(Director.EVENT_AFTER_DRAW,this.afterDraw,this);return true;
    }
    private native(r:Run){
        const c=r.camera,g=r.group;
        if(!c.node.isValid||!g.node.isValid||!c.enabled||!g.enabled||!c.node.activeInHierarchy||!g.node.activeInHierarchy||c.node.parent!==r.parent||
           c.projection!==Camera.ProjectionType.PERSPECTIVE||g.LODs.length!==3||g.LODs.some((l,i)=>l.screenUsagePercentage!==QA_LOD_RATIOS[i]))
            throw Error('Camera/group inactive, changed, or not a generated three-level perspective setup.');
        const camera=c.camera as unknown as NativeCamera,group=g.lodGroup as unknown as NativeGroup,scene=camera?.scene;
        if(!scene||group?.scene!==scene||!Array.isArray(scene.cameras)||!scene.cameras.includes(camera)||!Array.isArray(scene.lodGroups)||!scene.lodGroups.includes(group)||
           typeof group.getLockedLODLevels!=='function'||typeof group.getScreenUsagePercentage!=='function'||typeof group.getVisibleLODLevel!=='function'||typeof scene.isCulledByLod!=='function')
            throw Error('Native LOD selection/cull readback is unavailable on this backend.');
        if(!group.enabled||group.getLockedLODLevels().length||(camera.visibility&g.node.layer)!==g.node.layer)throw Error('Group locked, disabled, or outside camera layer mask.');
        const seen=new Set<unknown>(),models=g.LODs.map(l=>{
            if(!l.renderers.length||l.renderers.length>128)throw Error('Invalid native renderer count.');
            return l.renderers.map(renderer=>{
                if(!(renderer instanceof MeshRenderer)||!renderer.enabled||!renderer.node.activeInHierarchy||!renderer.model||
                    (camera.visibility&renderer.node.layer)!==renderer.node.layer||seen.has(renderer.model))throw Error('Missing, duplicate or inactive native model.');
                seen.add(renderer.model);return renderer.model;
            });
        });
        if(r.models&&models.some((row,i)=>row.length!==r.models![i].length||row.some((m,j)=>m!==r.models![i][j])))throw Error('LOD renderer membership changed during probe.');
        return {camera,group,scene,models};
    }
    private afterDraw():void{
        const r=this.run;if(!r)return;
        try{
            if(r.warmup>0){r.warmup--;return;}
            const native=this.native(r);
            if(r.index<0){
                const g=r.group,c=r.camera;
                const center=Vec3.transformMat4(new Vec3(),g.localBoundaryCenter,g.node.worldMatrix);
                const direction=Vec3.subtract(new Vec3(),c.node.worldPosition,center);
                if(!Number.isFinite(direction.length())||direction.length()<1e-5)throw Error('Place camera away from LOD center.');
                Vec3.normalize(direction,direction);
                if(Math.abs(direction.y)>.98)throw Error('Avoid vertical camera direction for lookAt.');
                const scale=g.node.scale,size=g.objectSize*Math.max(Math.abs(scale.x),Math.abs(scale.y),Math.abs(scale.z));
                r.steps=planLodProbe(size,native.camera.matProj.m05,c.near,c.far);
                r.center=center;r.direction=direction;r.models=native.models;r.index=0;this.move(r);return;
            }
            if(!r.expectedPosition||Vec3.subtract(new Vec3(),r.camera.node.worldPosition,r.expectedPosition).length()>1e-4)
                throw Error('Dedicated camera was moved by another controller.');
            if(r.settle>0){r.settle--;return;}
            const step=r.steps[r.index],usage=native.group.getScreenUsagePercentage(native.camera),selected=native.group.getVisibleLODLevel(native.camera);
            const sample=inspectLodProbeSample(step,usage,selected,native.models.map(row=>row.map(m=>native.scene.isCulledByLod(native.camera,m))));
            r.rows[r.index].samples.push(sample);
            if(r.rows[r.index].samples.length>=r.sampleCount){
                r.index++;
                if(r.index>=r.steps.length){this.finish(r.rows.every(row=>row.samples.every(s=>s.matched))?'matched':'mismatch','');return;}
                this.move(r);
            }
        }catch(e){this.finish('blocked',String(e).slice(0,512));}
    }
    private move(r:Run):void{
        const step=r.steps[r.index],position=Vec3.add(new Vec3(),r.center!,Vec3.multiplyScalar(new Vec3(),r.direction!,step.distance));
        r.camera.node.setWorldPosition(position);r.camera.node.lookAt(r.center!);
        r.expectedPosition=position;r.settle=r.settleCount;r.rows.push({step,samples:[]});
    }
    private emitReport(status:string,reason:string,rows:Run['rows'],restored=false,run?:Run):void{
        const config=run?{samplesPerStep:run.sampleCount,settleFrames:run.settleCount}:null;
        this.reportJson=JSON.stringify({schema:'cocos-splines-native-lod-camera-probe-v2',runLabel:run?.label??this.runLabel.slice(0,256),
            buildSha:run?.buildSha??this.buildSha.trim().toLowerCase().slice(0,64),config,status,reason,restored,rows,nativeAcceptance:'NOT_CERTIFIED'});
        console.log('[CocosSplinesNativeLodProbe] '+this.reportJson);
    }
    private finish(status:string,reason:string):void{
        const r=this.run;if(!r)return;
        this.run=null;director.off(Director.EVENT_AFTER_DRAW,this.afterDraw,this);
        let restored=false;
        try{if(r.camera.node.isValid&&r.camera.node.parent===r.parent){
            r.camera.node.setPosition(r.position);r.camera.node.setRotation(r.rotation);restored=true;
        }}catch(_){/* Report restoration not confirmed. */}
        this.emitReport(status,reason,r.rows,restored,r);
    }
    public cancelProbe():void{this.finish('canceled','Probe canceled.');}
    public onDisable():void{this.cancelProbe();}
    public onDestroy():void{this.cancelProbe();}
}
