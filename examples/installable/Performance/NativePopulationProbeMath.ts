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
/** Analytic straight-line fixture. Quarter blocks have half-step boundaries,
 * so neither OBB nor peer sphere contact is decided at a touching boundary. */
export function populationPhysicsFixture(count:number){
    if(!Number.isInteger(count)||count<8||count>2048)throw Error('Physics fixture requires 8–2048 candidates.');
    const step=16/(count-1),a=Math.floor(count/4),b=Math.floor(count/2),d=Math.floor(3*count/4);
    const block=(start:number,end:number)=>({center:(start+end-1)*step/2,half:(end-start)*step/2});
    const obstacle=block(a,b),peer=block(b,d);
    const reasons=Array.from({length:count},(_,i)=>i>=a&&i<b?'collider':i>=b&&i<d?'peer':'accepted');
    const acceptedIndices=reasons.flatMap((r,i)=>r==='accepted'?[i]:[]);
    return {step,obstacle,peer,reasons,acceptedIndices,accepted:acceptedIndices.length,collider:b-a,peerRejected:d-b};
}
export function checkPopulationSample(mode:PopulationProbeMode,r:ProbeReading,count:number,graph:boolean,record:boolean,expectedAccepted=count,raycasts=0):boolean{
    if(!r||!r.valid||!Number.isInteger(count)||count<1||count>2048||!Number.isInteger(expectedAccepted)||expectedAccepted<1||expectedAccepted>count||r.accepted!==expectedAccepted||
       r.mode!==(graph?'graph':'ordinary')||r.operation!==(mode==='preview'?'preview':'respawn')||
       r.totalCandidates!==(mode==='preview'?count:null)||!Number.isFinite(r.totalMs)||r.totalMs<0||
       !r.poolBefore||!r.poolAfter||!poolKeys.every(k=>counter(r.poolBefore[k])&&counter(r.poolAfter[k]))||
       !r.phases||!POPULATION_PHASES.every(k=>{const p=r.phases[k];return p&&counter(p.calls)&&Number.isFinite(p.elapsedMs)&&p.elapsedMs>=0;}))return false;
    const p=r.phases;
    if(!Number.isInteger(raycasts)||raycasts<0||p.physics.calls!==raycasts||p.graphHost.calls!==(graph?1:0)||p.graphEvaluate.calls!==(graph?1:0)||
       p.ordinaryPrepare.calls!==(graph?0:1)||p.ordinaryDiagnostics.calls!==(!graph&&mode==='preview'?1:0)||
       p.report.calls!==(mode==='preview'?1:0)||p.commit.calls!==(mode==='preview'?0:1))return false;
    const a=r.poolBefore,b=r.poolAfter;
    if(mode==='preview'||mode==='respawn-off')return poolKeys.every(k=>a[k]===0&&b[k]===0);
    if(b.active!==expectedAccepted||b.idle>expectedAccepted||b.created<a.created||b.reused<a.reused||b.destroyed!==a.destroyed)return false;
    return !record||(a.active===expectedAccepted&&a.idle===expectedAccepted&&b.idle===expectedAccepted&&b.created===a.created&&b.reused-a.reused===expectedAccepted);
}
export function summarizePopulationSamples(values:readonly number[]){
    if(!values.length||values.length>120||values.some(v=>!Number.isFinite(v)||v<0))throw Error('Invalid operation timing window.');
    const sorted=values.slice().sort((a,b)=>a-b),samples=values.length;
    const percentile=(p:number)=>sorted[Math.ceil(samples*p)-1];
    const totalMs=values.reduce((a,b)=>a+b,0);
    if(!Number.isFinite(totalMs))throw Error('Timing overflow.');
    return {samples,totalMs,meanMs:totalMs/samples,minMs:sorted[0],p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),maxMs:sorted[samples-1]};
}
