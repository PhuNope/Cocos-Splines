/** Owned QA fixture schedule; no engine dependencies. */
export function frozenFrameReadbackSchedule(samples:number,reverse:boolean){
    if(!Number.isInteger(samples)||samples<2||samples>65||typeof reverse!=='boolean')
        throw Error('Invalid readback schedule.');
    const from=reverse?.8:.2,to=reverse?.2:.8;
    return Object.freeze(Array.from({length:samples},(_,i)=>i===0?from:i===samples-1?to:from+(to-from)*i/(samples-1)));
}
