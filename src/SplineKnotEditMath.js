'use strict';
/**
 * Phase 2 knot placement operations. Pure calculations produce container-local
 * positions for persistence through the Cocos Scene API, even for world alignment.
 */
const AXES=Object.freeze(['x','y','z']);
function dimensionAxes(dimension){
    return dimension===1?['x','y']:dimension===2?['x','z']:AXES;
}
function validPoint(point){
    return !!point&&AXES.every(axis=>typeof point[axis]==='number'&&Number.isFinite(point[axis]));
}
function gridStep(step){
    if(typeof step!=='number'||!Number.isFinite(step)||step<=0||step>1e6)
        throw new Error('Grid step must be a finite number greater than zero and at most 1,000,000.');
    return step;
}
function validatedKnots(knots,ids){
    if(!Array.isArray(knots)||!Array.isArray(ids)||ids.length<1||ids.length>512)
        throw new Error('Select 1 to 512 knots in the same spline.');
    if(ids.some(id=>typeof id!=='string'||!id))throw new Error('Invalid Knot UUID.');
    const unique=new Set(ids);
    if(unique.size!==ids.length)throw new Error('Duplicate Knot UUID.');
    const byId=new Map(knots.map(k=>[k.uuid,k]));
    if(unique.size>byId.size)throw new Error('Selection exceeds knot count.');
    for(const id of unique)if(!byId.has(id))throw new Error('Knot selection must belong to the active spline.');
    const ordered=knots.filter(k=>unique.has(k.uuid));
    if(ordered.some(k=>!validPoint(k.position)))throw new Error('Knot position must be finite.');
    return ordered;
}
function rounded(value,step){
    const result=Math.round(value/step)*step;
    if(!Number.isFinite(result))throw new Error('Snap result is not finite.');
    return Math.abs(result)<1e-10?0:result;
}
const dot=(a,b)=>AXES.reduce((s,k)=>s+a[k]*b[k],0);
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const scale=(a,n)=>({x:a.x*n,y:a.y*n,z:a.z*n});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
function unit(v){
    const length=Math.hypot(v.x,v.y,v.z);
    if(!Number.isFinite(length)||length===0)throw new Error('Invalid world transform.');
    return {vector:scale(v,1/length),length};
}
/** Basis columns map a local displacement to world displacement. Translation
 * cancels because alignment is relative to the anchor. In 2D, move along
 * the world axis projected onto the active spline plane (minimum world
 * displacement subject to matching the anchor coordinate). */
function worldAlignment(basis,axis,axes){
    if(!basis||!AXES.every(k=>validPoint(basis[k])))throw new Error('World transform is unavailable.');
    const normalized=AXES.map(k=>unit(basis[k]));
    const [a,b,c]=normalized.map(v=>v.vector);
    const cofactors=[cross(b,c),cross(c,a),cross(a,b)];
    const det=dot(a,cofactors[0]);
    if(!Number.isFinite(det)||Math.abs(det)<1e-10)throw new Error('World transform is singular or ill-conditioned.');
    const target={x:0,y:0,z:0};target[axis]=1;
    let direction=target;
    if(axes.length===2){
        const normal=unit(cross(normalized[AXES.indexOf(axes[0])].vector,normalized[AXES.indexOf(axes[1])].vector)).vector;
        direction=sub(target,scale(normal,normal[axis]));
        const projection=dot(direction,direction);
        if(projection<1e-12)throw new Error('World alignment axis is perpendicular to the spline plane.');
        direction=scale(direction,1/projection);
    }
    return (old,anchor)=>{
        const offset=sub(anchor,old);
        const delta=AXES.reduce((s,k)=>s+basis[k][axis]*offset[k],0);
        const next={...old};
        for(const k of axes){
            const i=AXES.indexOf(k);
            next[k]+=delta*(dot(direction,cofactors[i])/det/normalized[i].length);
        }
        if(!validPoint(next))throw new Error('World alignment result is not finite.');
        return next;
    };
}
function planKnotPositions(knots,ids,operation,options={},dimension=0){
    const selected=validatedKnots(knots,ids);
    const axes=dimensionAxes(dimension);
    if(operation==='move')return planGroupMove(selected,axes,options);
    if(operation!=='snap'&&operation!=='align')throw new Error('Unknown knot operation.');
    if(operation==='snap')gridStep(options.step);
    const space=options.space===undefined?'local':options.space;
    if(space!=='local'&&space!=='world')throw new Error('Unknown alignment space.');
    if(operation==='snap'&&space!=='local')throw new Error('Grid snap uses local space.');
    if(operation==='align'&&(!AXES.includes(options.axis)||(space==='local'&&!axes.includes(options.axis))))
        throw new Error('Alignment axis is not active in this spline dimension.');
    const alignWorld=operation==='align'&&space==='world'?worldAlignment(options.worldBasis,options.axis,axes):null;
    const anchor=selected[0].position;
    return selected.map(knot=>{
        const old={x:knot.position.x,y:knot.position.y,z:knot.position.z};
        const next=alignWorld?alignWorld(old,anchor):{...old};
        if(operation==='snap')for(const axis of axes)next[axis]=rounded(old[axis],options.step);
        else if(!alignWorld)next[options.axis]=anchor[options.axis];
        const changed=AXES.some(axis=>Math.abs(next[axis]-old[axis])>1e-10);
        return {uuid:knot.uuid,before:old,after:next,changed};
    }).filter(item=>item.changed);
}
function planGroupMove(knots,axes,{starts,delta}){
    if(knots.length<2||!validPoint(delta))throw new Error('Select at least two knots and provide a finite displacement.');
    const originals=new Map(starts.map(start=>[start.uuid,start.position]));
    return knots.flatMap(({uuid,position:before})=>{
        const original=originals.get(uuid);
        if(!validPoint(original)||AXES.some(axis=>original[axis]!==before[axis]))
            throw new Error('Knot positions changed before the move could be saved.');
        const after={...before};
        for(const axis of axes)after[axis]+=delta[axis];
        if(!validPoint(after))throw new Error('The knot move produces invalid positions.');
        return AXES.some(axis=>after[axis]!==before[axis])?[{uuid,before,after}]:[];
    });
}
module.exports={dimensionAxes,gridStep,validatedKnots,planKnotPositions};
