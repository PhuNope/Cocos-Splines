/** Deterministic isolated scheduler fixture. No Cocos or global registry. */
const p=(x:number,y=0,z=0)=>({x,y,z});
export const BROADPHASE_MODES=['sparse','dense','mixed-recovery'] as const;
export const BROADPHASE_POLICIES=['round-robin','age-priority','cohort-recovery'] as const;
export function validateBroadphaseConfig(mode:number,policy:number,owners:number,warmup:number,samples:number){
    if(!Number.isInteger(mode)||mode<0||mode>2||!Number.isInteger(policy)||policy<0||policy>2||
        ![64,256,1024].includes(owners)||!Number.isInteger(warmup)||warmup<0||warmup>120||
        !Number.isInteger(samples)||samples<16||samples>600||samples%2!==0)
        throw Error('Invalid broadphase probe configuration.');
    return {mode:BROADPHASE_MODES[mode],policy:BROADPHASE_POLICIES[policy],owners,warmup,samples};
}
export type BroadphaseConfig=ReturnType<typeof validateBroadphaseConfig>;
export function makeBroadphaseFixture(config:BroadphaseConfig){
    const owners=Array.from({length:config.owners},(_,i)=>({i})),dense=config.mode==='dense',mixed=config.mode==='mixed-recovery';
    const position=(i:number)=>p(dense?0:(i+1)*24);
    const obstacles=Array.from({length:dense?config.owners:0},()=>({owner:{},position:p(0)}));
    // Distinct far-apart corridors: long requests initially exceed the
    // cell cap. Keep their path away from all actual registered contacts.
    const contact=(i:number)=>dense||mixed&&i>=4&&i%3===0;
    if(mixed)for(const o of owners)if(contact(o.i))obstacles.push({owner:{},position:position(o.i)});
    const limits={maxDispatches:16,maxPairTests:256,maxRigidIntervals:256,
        maxBroadphaseCells:mixed?32:128,maxBroadphaseCandidates:dense?config.owners*2:128};
    const adaptive=config.policy==='round-robin'?undefined:config.policy==='age-priority'?
        {costLearning:'hysteresis' as const}:{costLearning:'hysteresis' as const,broadphasePacking:true,
            broadphaseRetryFrames:4,broadphaseRetryMaxFrames:16,broadphaseRetryProbePeriod:4};
    const recoveryFrame=config.samples/2;
    const requests=(tick:number)=>owners.map(owner=>{
        const changed=tick>=recoveryFrame,impossible=mixed&&owner.i<4&&!changed;
        // Long requests share the same origin, isolated from ordinary corridors.
        const start=impossible?p(-240):position(owner.i),length=impossible?80:2,
            shape={kind:'sphere' as const,center:start,radius:.2};
        const revision=mixed&&owner.i<4&&config.policy==='cohort-recovery'?{recoveryRevision:changed?1:0}:{};
        return owner.i%2===0?{owner,kind:'frozen' as const,pieces:[{start,end:p(start.x+length),shape,padding:0}],
            safetyGap:0,modelAllowance:0,...revision}:{owner,kind:'rigid' as const,shape,
            motion:{pivot:start,displacement:p(length),axis:p(0,1),angle:0},safetyGap:0,...revision};
    });
    return {owners,obstacles,limits,adaptive,recoveryFrame,requests,contact,
        impossible:(i:number,tick:number)=>mixed&&i<4&&tick<recoveryFrame};
}
type Fixture=ReturnType<typeof makeBroadphaseFixture>;
interface ResultRow{
    owner:object;kind:'frozen'|'rigid';status:string;reason:string;
    report:null|{clearedPieces?:number;fraction?:number;pairTests?:number;
        broadphaseBudgetExhausted?:true;rigidShapeSweep?:{intervals:number}};
}
interface FrameResult{
    stable:boolean;nativeCertified:boolean;runtimeAuthority:string;results:readonly ResultRow[];
    budget:{closed:boolean;dispatches:number;pairTests:number;rigidIntervals:number;failed:number;
        broadphase?:{cells:number;candidates:number;exhaustedQueries:number;remainingCells:number|null;remainingCandidates:number|null}};
    broadphaseRetryProbeSelected:number;broadphaseRecoveryWoken:number;
}
export function inspectBroadphaseFrame(fixture:Fixture,tick:number,frame:FrameResult,queryDelta:number){
    const b=frame.budget,g=b.broadphase,l=fixture.limits;
    if(!frame.stable||!b.closed||frame.nativeCertified||frame.runtimeAuthority!=='orbit-sphere'||b.failed!==0||!g||
        b.dispatches!==queryDelta||frame.results.length!==fixture.owners.length||
        g.remainingCells!==l.maxBroadphaseCells-g.cells||g.remainingCandidates!==l.maxBroadphaseCandidates-g.candidates)
        throw Error('Invalid broadphase frame accounting.');
    const work=[b.dispatches,b.pairTests,b.rigidIntervals,g.cells,g.candidates];
    const caps=[l.maxDispatches,l.maxPairTests,l.maxRigidIntervals,l.maxBroadphaseCells,l.maxBroadphaseCandidates];
    if(work.some((v,i)=>!Number.isInteger(v)||v<0||v>caps[i]))throw Error('Broadphase work cap exceeded.');
    const ids=new Map<object,number>(fixture.owners.map(o=>[o,o.i])),seen=new Set<object>();
    let clear=0,uncertain=0,held=0,exhaustions=0,recoveredOwners=0;
    const completedIds:number[]=[];
    for(const row of frame.results){
        const i=ids.get(row.owner);
        if(i===undefined||seen.has(row.owner)||row.kind!==(i%2===0?'frozen':'rigid')||!row.report)
            throw Error('Invalid broadphase result identity.');
        seen.add(row.owner);
        if(row.status==='clear'||row.status==='uncertain'){
            if(fixture.impossible(i,tick)||row.status!==(fixture.contact(i)?'uncertain':'clear')||
                row.report.broadphaseBudgetExhausted)throw Error('Broadphase contact oracle mismatch.');
            if(row.status==='clear')clear++;else uncertain++;
            if(i<4&&tick>=fixture.recoveryFrame)recoveredOwners++;
            completedIds.push(i);
        }else{
            if(row.status!=='budget'||(row.kind==='frozen'?row.report.clearedPieces!==0:row.report.fraction!==0))
                throw Error('Invalid broadphase hold.');
            held++;
            if(row.reason==='broadphase-budget'){
                if(!row.report.broadphaseBudgetExhausted||(row.kind==='frozen'?row.report.pairTests!==0:row.report.rigidShapeSweep?.intervals!==0))
                    throw Error('Incomplete broadphase reached narrowphase.');
                exhaustions++;
            }else if(row.report.broadphaseBudgetExhausted)throw Error('Missing exhaustion reason.');
        }
    }
    if(exhaustions!==g.exhaustedQueries||frame.broadphaseRetryProbeSelected>1)throw Error('Broadphase diagnostic mismatch.');
    return {tick,clear,uncertain,held,exhaustions,recoveredOwners,completedIds,dispatches:b.dispatches,
        pairTests:b.pairTests,rigidIntervals:b.rigidIntervals,cells:g.cells,candidates:g.candidates,
        probes:frame.broadphaseRetryProbeSelected,woken:frame.broadphaseRecoveryWoken};
}
