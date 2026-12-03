/** Pure schedule and sample contract for the native population probe. */
export const POPULATION_PROBE_MODES=['preview','respawn-off','respawn-on'] as const;
export type PopulationProbeMode=typeof POPULATION_PROBE_MODES[number];
export interface PoolCounters{active:number;idle:number;created:number;reused:number;destroyed:number}
export interface ProbeReading{
    valid:boolean;operation:'preview'|'respawn';mode:'ordinary'|'graph';
    accepted:number;totalCandidates:number|null;totalMs:number;
    poolBefore:PoolCounters;poolAfter:PoolCounters;
    phases:Record<string,{calls:number;elapsedMs:number}>;
}
export function populationProbeStep(index:number,warmup:number,samples:number){
    if(!Number.isInteger(warmup)||warmup<2||warmup>30||!Number.isInteger(samples)||samples<3||samples>120||
       !Number.isInteger(index)||index<0||index>=3*(warmup+samples))throw Error('Invalid population probe schedule.');
    const cycle=Math.floor(index/3),mode=POPULATION_PROBE_MODES[(index%3+cycle)%3];
    return {mode,cycle,record:cycle>=warmup,done:index+1===3*(warmup+samples)};
}
const counter=(v:number)=>Number.isSafeInteger(v)&&v>=0;
const poolKeys=['active','idle','created','reused','destroyed'] as const;
export const POPULATION_PHASES=['graphHost','graphEvaluate','ordinaryPrepare','physics','ordinaryDiagnostics','report','commit'] as const;
export function checkPopulationSample(mode:PopulationProbeMode,r:ProbeReading,count:number,graph:boolean,record:boolean):boolean{
    if(!r||!r.valid||!Number.isInteger(count)||count<1||count>2048||r.accepted!==count||
       r.mode!==(graph?'graph':'ordinary')||r.operation!==(mode==='preview'?'preview':'respawn')||
       r.totalCandidates!==(mode==='preview'?count:null)||!Number.isFinite(r.totalMs)||r.totalMs<0||
       !r.poolBefore||!r.poolAfter||!poolKeys.every(k=>counter(r.poolBefore[k])&&counter(r.poolAfter[k]))||
       !r.phases||!POPULATION_PHASES.every(k=>{const p=r.phases[k];return p&&counter(p.calls)&&Number.isFinite(p.elapsedMs)&&p.elapsedMs>=0;}))return false;
    const p=r.phases;
    if(p.physics.calls!==0||p.graphHost.calls!==(graph?1:0)||p.graphEvaluate.calls!==(graph?1:0)||
       p.ordinaryPrepare.calls!==(graph?0:1)||p.ordinaryDiagnostics.calls!==(!graph&&mode==='preview'?1:0)||
       p.report.calls!==(mode==='preview'?1:0)||p.commit.calls!==(mode==='preview'?0:1))return false;
    const a=r.poolBefore,b=r.poolAfter;
    if(mode==='preview'||mode==='respawn-off')return poolKeys.every(k=>a[k]===0&&b[k]===0);
    if(b.active!==count||b.idle>count||b.created<a.created||b.reused<a.reused||b.destroyed!==a.destroyed)return false;
    return !record||(a.active===count&&a.idle===count&&b.idle===count&&b.created===a.created&&b.reused-a.reused===count);
}
export function summarizePopulationSamples(values:readonly number[]){
    if(!values.length||values.length>120||values.some(v=>!Number.isFinite(v)||v<0))throw Error('Invalid operation timing window.');
    const sorted=values.slice().sort((a,b)=>a-b),samples=values.length;
    const percentile=(p:number)=>sorted[Math.ceil(samples*p)-1];
    const totalMs=values.reduce((a,b)=>a+b,0);
    if(!Number.isFinite(totalMs))throw Error('Timing overflow.');
    return {samples,totalMs,meanMs:totalMs/samples,minMs:sorted[0],p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),maxMs:sorted[samples-1]};
}
