/** Deterministic repeat-major schedule for one Play session.
 * Never equivalent to fresh independent Play sessions. */
export function frozenFrameMatrixSchedule(repeats:number){
    if(!Number.isInteger(repeats)||repeats<2||repeats>5)throw Error('Repeats must be 2–5.');
    const steps:{caseId:string;capsule:boolean;reverse:boolean;repeat:number;index:number}[]=[];
    for(let repeat=1;repeat<=repeats;repeat++)for(let i=1;i<=6;i++)
        for(const capsule of [false,true])for(const reverse of [false,true])
            steps.push(Object.freeze({caseId:'FF0'+i,capsule,reverse,repeat,index:steps.length}));
    return Object.freeze(steps);
}
