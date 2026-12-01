/** Pure deterministic traffic-cycle scheduling. No engine, clocks or Scene IO.
 * A configured conflict pair can NEVER be green together in one phase.
 * A mandatory all-red clearance separates sequential phase groups.
 */
export interface TrafficPhaseSpec {
    greenExits:readonly number[];
    greenSeconds:number;
    yellowSeconds:number;
}
export interface TrafficConflictPair {firstExit:number;secondExit:number}
export type TrafficCycleStage='all-red'|'green'|'yellow';
export interface TrafficCycleSample {
    stage:TrafficCycleStage;
    phaseIndex:number;
    greenExits:readonly number[];
    remainingSeconds:number;
}
export interface TrafficCycleProgram {
    readonly phases:readonly TrafficPhaseSpec[];
    readonly clearanceSeconds:number;
    readonly initialAllRedSeconds:number;
    readonly loopSeconds:number;
    readonly maxElapsedSeconds:number;
}
const finite=(n:number)=>Number.isFinite(n);
export function compileTrafficCycle(phases:readonly TrafficPhaseSpec[],
    conflicts:readonly TrafficConflictPair[],linkCount:number,
    clearanceSeconds:number):TrafficCycleProgram{
    if(!Number.isInteger(linkCount)||linkCount<2||linkCount>1024||
       !Array.isArray(phases)||phases.length<1||phases.length>32||
       !Array.isArray(conflicts)||conflicts.length>2048||
       !finite(clearanceSeconds)||clearanceSeconds<.05||clearanceSeconds>300)
        throw Error('Invalid traffic cycle or all-red clearance.');
    const pairs=new Set<string>();
    for(const conflict of conflicts){
        const a=conflict?.firstExit,b=conflict?.secondExit;
        if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||
           a>=linkCount||b>=linkCount||a===b)
            throw Error('Invalid traffic conflict pair.');
        pairs.add([Math.min(a,b),Math.max(a,b)].join(':'));
    }
    let loop=0;
    const compiled:TrafficPhaseSpec[]=[];
    for(const phase of phases){
        if(!phase||!Array.isArray(phase.greenExits)||
           phase.greenExits.length<1||phase.greenExits.length>128||
           !finite(phase.greenSeconds)||phase.greenSeconds<.05||
           phase.greenSeconds>3600||
           !finite(phase.yellowSeconds)||phase.yellowSeconds<0||
           phase.yellowSeconds>300)
            throw Error('Invalid traffic phase definition.');
        const members=new Set<number>();
        for(const index of phase.greenExits){
            if(!Number.isInteger(index)||index<0||index>=linkCount||
               members.has(index))throw Error('Invalid/duplicate traffic phase exit index.');
            members.add(index);
        }
        for(const pair of pairs){
            const [a,b]=pair.split(':').map(Number);
            if(members.has(a)&&members.has(b))
                throw Error('Conflicting traffic exits cannot be Green in the same phase.');
        }
        const exits=[...members].sort((a,b)=>a-b);
        compiled.push({greenExits:exits,
            greenSeconds:phase.greenSeconds,yellowSeconds:phase.yellowSeconds});
        loop+=phase.greenSeconds+phase.yellowSeconds+clearanceSeconds;
    }
    if(!finite(loop)||loop<=0||loop>120000)
        throw Error('Traffic cycle duration exceeds safe limit.');
    return {phases:compiled,clearanceSeconds,
        initialAllRedSeconds:clearanceSeconds,
        loopSeconds:loop,maxElapsedSeconds:clearanceSeconds+loop};
}
/** The initial clearance is always all-red, even if there is one phase.
 * For elapsed >= initial clearance, the program cycles in O(phaseCount).
 * Skipped time never opens a skipped Green stage in the Scene.
 */
export function sampleTrafficCycle(program:TrafficCycleProgram,elapsed:number):TrafficCycleSample{
    if(!program||!finite(elapsed)||elapsed<0)
        throw Error('Invalid traffic cycle elapsed time.');
    if(elapsed<program.initialAllRedSeconds)
        return {stage:'all-red',phaseIndex:-1,greenExits:[],
            remainingSeconds:program.initialAllRedSeconds-elapsed};
    let offset=(elapsed-program.initialAllRedSeconds)%program.loopSeconds;
    for(let i=0;i<program.phases.length;i++){
        const phase=program.phases[i];
        if(offset<phase.greenSeconds)
            return {stage:'green',phaseIndex:i,
                greenExits:phase.greenExits,remainingSeconds:phase.greenSeconds-offset};
        offset-=phase.greenSeconds;
        if(offset<phase.yellowSeconds)
            return {stage:'yellow',phaseIndex:i,
                greenExits:phase.greenExits,remainingSeconds:phase.yellowSeconds-offset};
        offset-=phase.yellowSeconds;
        if(offset<program.clearanceSeconds||i===program.phases.length-1)
            return {stage:'all-red',phaseIndex:i,
                greenExits:[],remainingSeconds:Math.max(0,program.clearanceSeconds-offset)};
        offset-=program.clearanceSeconds;
    }
    throw Error('Traffic cycle sampler could not resolve a phase.');
}

/** Next scheduled Green opportunity, not an admission or queue-clear ETA.
 * Null means the exit is not scheduled. O(phases); no simulated time steps.
 */
export function nextTrafficGreenSeconds(program:TrafficCycleProgram,elapsed:number,
    exitIndex:number):number|null{
    if(!Number.isInteger(exitIndex)||exitIndex<0)throw Error('Invalid traffic exit index.');
    const current=sampleTrafficCycle(program,elapsed);
    if(current.stage==='green'&&current.greenExits.includes(exitIndex))return 0;
    const initial=program.initialAllRedSeconds;
    const offset=elapsed<initial?0:(elapsed-initial)%program.loopSeconds;
    const initialWait=Math.max(0,initial-elapsed);
    let start=0,best=Infinity;
    for(const phase of program.phases){
        if(phase.greenExits.includes(exitIndex)){
            const wait=start>=offset?start-offset:program.loopSeconds-offset+start;
            best=Math.min(best,initialWait+wait);
        }
        start+=phase.greenSeconds+phase.yellowSeconds+program.clearanceSeconds;
    }
    return Number.isFinite(best)?best:null;
}

export interface TrafficQueueForecastOptions {
    /** Green seconds of service per follower, not wall-clock headway. */
    serviceSeconds:number;
    horizonSeconds:number;
    /** Replenished assumes capacity never limits service; does not predict releases. */
    capacityPolicy:'current-free-slots'|'assume-replenished';
}
export interface TrafficQueueForecast {
    status:'empty'|'cleared-within-horizon'|'capacity-limited'|'beyond-horizon'|'unscheduled';
    exitIndex:number;waiting:number;occupied:number;capacity:number;
    options:TrafficQueueForecastOptions;
    availableGreenSeconds:number;estimatedServed:number;estimatedRemaining:number;
    estimatedClearanceSeconds:number|null;
}
export function validateTrafficQueueForecastOptions(o:TrafficQueueForecastOptions):void{
    if(!o||!finite(o.serviceSeconds)||o.serviceSeconds<.01||o.serviceSeconds>3600||
       !finite(o.horizonSeconds)||o.horizonSeconds<=0||o.horizonSeconds>86400||
       (o.capacityPolicy!=='current-free-slots'&&o.capacityPolicy!=='assume-replenished'))
        throw Error('Invalid traffic queue forecast options.');
}
/** Conditional estimate for a compiled fixed program. No arrivals, priority
 * changes or eligibility blocking. Service work pauses across Red/Yellow;
 * no initial burst. Completion at a Green boundary is not admission.
 * O(phases * 48), independent of cycle count. No scene or gate writes.
 */
export function forecastTrafficQueue(program:TrafficCycleProgram,elapsed:number,
    exitIndex:number,waiting:number,occupied:number,capacity:number,
    options:TrafficQueueForecastOptions):TrafficQueueForecast{
    validateTrafficQueueForecastOptions(options);
    if(!Number.isInteger(exitIndex)||exitIndex<0||exitIndex>=1024||
       !Number.isSafeInteger(waiting)||waiting<0||waiting>1000000||
       !Number.isSafeInteger(occupied)||occupied<0||occupied>1000000||
       !Number.isInteger(capacity)||capacity<0||capacity>4096)
        throw Error('Invalid traffic queue forecast inputs.');
    sampleTrafficCycle(program,elapsed);
    const windows:{start:number;end:number}[]=[];
    let cursor=0,greenPerLoop=0;
    for(const p of program.phases){
        if(p.greenExits.includes(exitIndex)){
            windows.push({start:cursor,end:cursor+p.greenSeconds});
            greenPerLoop+=p.greenSeconds;
        }
        cursor+=p.greenSeconds+p.yellowSeconds+program.clearanceSeconds;
    }
    const initialWait=Math.max(0,program.initialAllRedSeconds-elapsed);
    const offset=elapsed<program.initialAllRedSeconds?0:
        (elapsed-program.initialAllRedSeconds)%program.loopSeconds;
    const prefix=(end:number)=>windows.reduce((sum,w)=>
        sum+Math.max(0,Math.min(end,w.end)-w.start),0);
    const greenTime=(duration:number):number=>{
        const active=Math.max(0,duration-initialWait);
        const first=Math.min(active,program.loopSeconds-offset);
        const remainder=active-first,loops=Math.floor(remainder/program.loopSeconds);
        return Math.max(0,prefix(offset+first)-prefix(offset)+
            loops*greenPerLoop+prefix(remainder-loops*program.loopSeconds));
    };
    const availableGreenSeconds=greenTime(options.horizonSeconds);
    const limit=capacity===0||options.capacityPolicy==='assume-replenished'?
        waiting:Math.min(waiting,Math.max(0,capacity-occupied));
    const serviceCount=(seconds:number)=>Math.floor(seconds/options.serviceSeconds+1e-9);
    const estimatedServed=Math.min(limit,serviceCount(availableGreenSeconds));
    let status:TrafficQueueForecast['status'],estimatedClearanceSeconds:number|null=null;
    if(waiting===0){status='empty';estimatedClearanceSeconds=0;}
    else if(!windows.length)status='unscheduled';
    else if(limit<waiting)status='capacity-limited';
    else if(estimatedServed<waiting)status='beyond-horizon';
    else{
        status='cleared-within-horizon';
        let low=0,high=options.horizonSeconds;
        for(let i=0;i<48;i++){
            const mid=(low+high)/2;
            if(serviceCount(greenTime(mid))>=waiting)high=mid;else low=mid;
        }
        estimatedClearanceSeconds=high;
    }
    return {status,exitIndex,waiting,occupied,capacity,options:{...options},
        availableGreenSeconds,estimatedServed,estimatedRemaining:waiting-estimatedServed,
        estimatedClearanceSeconds};
}
