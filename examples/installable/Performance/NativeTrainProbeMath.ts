/** Engine-independent schedule and measured geometry predicates. */
export const TRAIN_PROBE_MODES=['geometric-loop','dynamic-shared-loop','dynamic-propagated-loop','dynamic-endpoint'] as const;
export type TrainProbeMode=typeof TRAIN_PROBE_MODES[number];
export const TRAIN_PROBE_DT=.05;
export const TRAIN_PROBE_TICKS=60;
export function validateTrainProbeConfig(mode:number,cars:number,warmup:number):TrainProbeMode{
    if(!Number.isInteger(mode)||mode<0||mode>=TRAIN_PROBE_MODES.length||![1,4,8,16].includes(cars)||
        !Number.isInteger(warmup)||warmup<1||warmup>30)throw Error('Invalid train probe mode, car count or warmup.');
    return TRAIN_PROBE_MODES[mode];
}
export function trainProbeCommand(mode:TrainProbeMode,tick:number):number{
    if(!TRAIN_PROBE_MODES.includes(mode)||!Number.isInteger(tick)||tick<0||tick>=TRAIN_PROBE_TICKS)throw Error('Invalid train probe tick.');
    return mode==='dynamic-endpoint'||tick<20||tick>=40?4:0;
}
export interface TrainProbeRow{
    tick:number;durationMs:number;head:number;speed:number;biases:readonly number[];locations:readonly number[];
    gaps:readonly number[];wheelbases:readonly number[];playing:boolean;
}
export function checkTrainProbeRow(mode:TrainProbeMode,cars:number,length:number,row:TrainProbeRow):boolean{
    if(!TRAIN_PROBE_MODES.includes(mode)||![1,4,8,16].includes(cars)||!Number.isFinite(length)||length<=0||
        !Number.isInteger(row.tick)||row.tick<0||row.tick>=TRAIN_PROBE_TICKS||
        ![row.durationMs,row.head,row.speed].every(Number.isFinite)||row.durationMs<0||row.head<0||row.head>length||
        row.speed<0||row.speed>4+1e-6||typeof row.playing!=='boolean')return false;
    const endpoint=mode==='dynamic-endpoint',dynamic=mode!=='geometric-loop',tol=.0002;
    if(row.locations.length!==cars||row.gaps.length!==cars-1||row.wheelbases.length!==Math.ceil(cars/4)||
        row.biases.length!==(dynamic?cars-1:0))return false;
    for(const x of row.biases)if(!Number.isFinite(x)||Math.abs(x)>1)return false;
    for(const x of row.gaps)if(!Number.isFinite(x)||x<.6-tol||x>1.4+tol)return false;
    for(const x of row.wheelbases)if(!Number.isFinite(x)||Math.abs(x-2)>tol)return false;
    let previous=-1;
    for(const location of row.locations){
        if(!Number.isFinite(location)||location<0||location>length)return false;
        const offset=endpoint?row.head-location:((row.head-location)%length+length)%length;
        if(previous===-1?Math.abs(offset)>tol:offset<=previous)return false;
        if(!endpoint&&offset>length-5+tol)return false;
        if(endpoint&&location<2-tol)return false;
        previous=offset;
    }
    if(endpoint){
        const left=length-2-row.head;
        if(left< -tol||row.speed*row.speed/12>left+tol)return false;
        if(!row.playing&&(Math.abs(left)>tol||row.speed!==0))return false;
    }else if(!row.playing)return false;
    return true;
}
