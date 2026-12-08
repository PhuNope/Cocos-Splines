/** Deterministic isolated straight-line fixtures. Obstacle is a registered
 * stationary WORLD sphere, not a native collision response body. */
export function frozenFrameFixture(caseId:string,reverse:boolean,capsule:boolean){
    if(!/^FF0[1-6]$/.test(caseId)||typeof reverse!=='boolean'||typeof capsule!=='boolean')
        throw Error('Invalid frozen-frame fixture configuration.');
    const direction:1|-1=reverse?-1:1,from=reverse?.8:.2,
        to=caseId==='FF04'?from:from+direction*.2;
    const mid=(from+to)*5;
    const obstacle=caseId==='FF01'||caseId==='FF05'?null:Object.freeze({
        x:caseId==='FF02'||caseId==='FF06'?1.2:0,y:0,z:mid,radius:.2});
    return Object.freeze({caseId,direction,from,to,capsule,obstacle,
        length:10,boxHalf:Object.freeze({x:.2,y:.2,z:2}),capsuleRadius:.2,
        capsuleCylinderHeight:3.6,gap:.1,tolerance:.05,modelAllowance:.001,
        maxPairTests:caseId==='FF06'?0:4096,maxIntervals:caseId==='FF06'?0:256,
        unsupportedUp:caseId==='FF05'});
}
