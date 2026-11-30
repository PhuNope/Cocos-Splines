import {_decorator,Component} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {SplineObjectController,populationSceneRoot,type PopulationBatchResult,type PopulationBatchPlanEntry,type PopulationBatchPlacementPreview} from './SplineObjectController';
const {ccclass,property,menu}=_decorator;
export type PopulationBatchState='idle'|'running'|'completed'|'failed';

/** Runtime orchestration only. Member Object Controllers own all generated
 * nodes and pools; disabling this component never clears their populations. */
@ccclass('Splines.SplinePopulationBatchController')
@menu('Splines/Spline Population Batch Controller')
export class SplinePopulationBatchController extends Component{
    @property({type:[SplineObjectController],tooltip:'Explicit active members, sorted by priority; max 64.'})
    controllers:SplineObjectController[]=[];
    @property({tooltip:'Run once at start. Disable Spawn On Start on every member.'})
    runOnStart=false;
    private stateValue:PopulationBatchState='idle';
    private errorValue='';
    private reportValue:PopulationBatchResult|null=null;
    private startupAttempted=false;
    public get state():PopulationBatchState{return this.stateValue;}
    public get lastError():string{return this.errorValue;}
    /** Detached report containers; controller references intentionally retain identity. */
    public get lastReport():PopulationBatchResult|null{
        const r=this.reportValue;
        return r?{completed:r.completed.map(x=>({...x})),failed:r.failed,error:r.error,skipped:r.skipped.slice()}:null;
    }
    start():void{
        if(EDITOR_NOT_IN_PREVIEW||this.startupAttempted)return;
        this.startupAttempted=true;
        if(this.runOnStart)this.execute(true);
    }
    /** Explicit runtime request. Null means preflight failure; inspect lastError.
     * A partial execution returns its report and retains the successful members. */
    public runBatch():PopulationBatchResult|null{return this.execute(false);}
    /** Same preflight as runBatch, with optional startup conflict checks.
     * Throws on invalid input, without changing state or lastReport. */
    public previewBatch(startup=this.runOnStart):PopulationBatchPlanEntry[]{
        return SplineObjectController.previewBatch(this.readMembers(startup));
    }
    /** Read-only simulated placement; does not replace the last runtime report. */
    public previewBatchPlacement(startup=this.runOnStart):PopulationBatchPlacementPreview{
        return SplineObjectController.previewBatchPlacement(this.readMembers(startup));
    }
    /** Internal Editor transaction API; the native Undo bridge is separate. */
    public respawnEditorBatch(){
        return SplineObjectController.respawnEditorBatch(this.readMembers(false));
    }
    private readMembers(startup:boolean):SplineObjectController[]{
        if(this.isValid===false||this.enabled===false||!this.node||
           this.node.isValid===false||this.node.activeInHierarchy===false)
            throw Error('Population batch component must be active.');
        if(!Array.isArray(this.controllers)||this.controllers.length<1||this.controllers.length>64)
            throw Error('Population batch requires 1–64 controllers.');
        const scene=populationSceneRoot(this.node),members=Array.from(this.controllers);
        for(const member of members){
            if(!(member instanceof SplineObjectController)||!member.node||populationSceneRoot(member.node)!==scene)
                throw Error('Population batch member must belong to the same Scene.');
            if(startup&&member.spawnOnStart)
                throw Error('Disable Spawn On Start on every batch member before Play.');
        }
        return members;
    }
    private execute(startup:boolean):PopulationBatchResult|null{
        if(this.stateValue==='running')throw Error('Population batch component is already running.');
        this.stateValue='running';this.errorValue='';this.reportValue=null;
        try{
            if(EDITOR_NOT_IN_PREVIEW)throw Error('Population batch is runtime-only.');
            const members=this.readMembers(startup);
            const r=SplineObjectController.respawnBatch(members);
            this.reportValue=r;
            this.errorValue=r.error??'';
            this.stateValue=r.failed?'failed':'completed';
            return this.lastReport;
        }catch(error){
            this.stateValue='failed';this.errorValue=String(error);
            return null;
        }
    }
}
