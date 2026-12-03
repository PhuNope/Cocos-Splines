/** Explicit per-operation synchronous wall-time measurement. Inclusive phases
 * can overlap; no global hooks, retained samples or automatic timers. */
export type PopulationProfileOperation='preview'|'respawn';
export type PopulationProfilePhase='graphHost'|'graphEvaluate'|'ordinaryPrepare'|'physics'|'ordinaryDiagnostics'|'report'|'commit';
export interface PopulationProfilePhaseReading {calls:number;elapsedMs:number}
export interface PopulationProfileReading {
    clock:'performance.now'|'Date.now'|'injected';
    valid:boolean;
    totalMs:number;
    phases:Record<PopulationProfilePhase,PopulationProfilePhaseReading>;
}
export class SplinePopulationProfile {
    private readonly phases:PopulationProfileReading['phases']={
        graphHost:{calls:0,elapsedMs:0},graphEvaluate:{calls:0,elapsedMs:0},
        ordinaryPrepare:{calls:0,elapsedMs:0},physics:{calls:0,elapsedMs:0},
        ordinaryDiagnostics:{calls:0,elapsedMs:0},report:{calls:0,elapsedMs:0},commit:{calls:0,elapsedMs:0},
    };
    private valid=true;
    private readonly now:()=>number;
    private readonly clock:PopulationProfileReading['clock'];
    private readonly started:number;
    constructor(clock?:()=>number){
        const high=typeof performance!=='undefined'&&typeof performance.now==='function';
        this.now=clock??(high?()=>performance.now():()=>Date.now());
        this.clock=clock?'injected':high?'performance.now':'Date.now';
        this.started=this.begin();
    }
    public begin():number{
        try{const t=this.now();if(Number.isFinite(t))return t;}catch(_){/* measurement must not break placement */}
        this.valid=false;return NaN;
    }
    private elapsed(start:number):number{
        const elapsed=this.begin()-start;
        if(!Number.isFinite(elapsed)||elapsed<0){this.valid=false;return 0;}
        return elapsed;
    }
    public end(phase:PopulationProfilePhase,start:number|undefined):void{
        if(start===undefined)return;
        const r=this.phases[phase];r.calls++;r.elapsedMs+=this.elapsed(start);
        if(!Number.isFinite(r.elapsedMs)){this.valid=false;r.elapsedMs=0;}
    }
    public finish():PopulationProfileReading{
        const totalMs=this.elapsed(this.started),phases={...this.phases};
        for(const key of Object.keys(phases) as PopulationProfilePhase[])phases[key]={...phases[key]};
        return {clock:this.clock,valid:this.valid,totalMs,phases};
    }
}
