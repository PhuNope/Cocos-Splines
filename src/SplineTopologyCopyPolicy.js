'use strict';
/**
 * Strict serialization policy for topology-copy metadata.
 * Only whitelisted value fields are allowed. Never copy opaque Editor dumps,
 * arbitrary components, script UUIDs, nodes, assets, or serialized references.
 */
const BOOLEAN_FIELDS=['showGizmos','showGizmosAlways','showTangentGizmos'];
const SETTINGS=['showGizmos','showGizmosAlways','showTangentGizmos','gizmoSteps','gizmoColor'];
const finite=n=>typeof n==='number'&&Number.isFinite(n);
function copyColor(color){
    if(!color||typeof color!=='object'||Array.isArray(color))
        throw Error('Invalid SplineContainer gizmo color.');
    const out={};
    for(const key of ['r','g','b','a']){
        const value=color[key];
        if(!Number.isInteger(value)||value<0||value>255)
            throw Error('Invalid SplineContainer gizmo color channel '+key+'.');
        out[key]=value;
    }
    return out;
}
function validateContainerAppearance(appearance){
    if(!appearance||typeof appearance!=='object'||Array.isArray(appearance))
        throw Error('Invalid SplineContainer appearance payload.');
    if(Object.keys(appearance).some(k=>!SETTINGS.includes(k)))
        throw Error('Unknown SplineContainer appearance field.');
    const safe={};
    for(const key of BOOLEAN_FIELDS){
        if(appearance[key]===undefined)continue;
        if(typeof appearance[key]!=='boolean')
            throw Error('Invalid SplineContainer appearance flag: '+key);
        safe[key]=appearance[key];
    }
    if(appearance.gizmoSteps!==undefined){
        if(!Number.isInteger(appearance.gizmoSteps)||
           appearance.gizmoSteps<2||appearance.gizmoSteps>64)
            throw Error('Invalid SplineContainer gizmoSteps.');
        safe.gizmoSteps=appearance.gizmoSteps;
    }
    if(appearance.gizmoColor!==undefined)
        safe.gizmoColor=copyColor(appearance.gizmoColor);
    return safe;
}
function captureContainerAppearance(component){
    if(!component||typeof component!=='object')
        throw Error('Invalid SplineContainer for metadata copy.');
    const raw={};
    for(const key of SETTINGS)if(component[key]!==undefined)raw[key]=component[key];
    return validateContainerAppearance(raw);
}
function appearanceWrites(appearance){
    const safe=validateContainerAppearance(appearance);
    return SETTINGS.filter(key=>safe[key]!==undefined).map(key=>({
        key,type:BOOLEAN_FIELDS.includes(key)?'Boolean':key==='gizmoSteps'?'Integer':'cc.Color',
        value:safe[key],
    }));
}
function omittedDataSummary(root,retained){
    if(!root||!Array.isArray(root.components)||!Array.isArray(root.children)||
       !Array.isArray(retained))
        throw Error('Invalid topology source for copy report.');
    // Counts only: no component properties, Node references or scripts escape.
    const extraRootComponents=Math.max(0,root.components.length-1);
    let extraKnotComponents=0,extraKnotChildren=0;
    for(const knot of retained){
        const node=knot?.node;
        if(!node||!Array.isArray(node.components)||!Array.isArray(node.children))
            throw Error('Invalid retained Knot for copy report.');
        extraKnotComponents+=Math.max(0,node.components.length-1);
        const linked=new Set([knot.tangentInHandle,knot.tangentOutHandle].filter(Boolean));
        extraKnotChildren+=node.children.filter(child=>!linked.has(child)).length;
    }
    return {extraRootComponents,extraKnotComponents,extraKnotChildren};
}
// A plan proof is not a serialized Scene readback attestation.
function validateContinuousCopyProof(proof,tolerance){
    if(!proof||proof.status!=='within'||proof.reason!=='proved'||proof.witnessPiece!==null||
        !finite(tolerance)||tolerance<=0||!finite(proof.upperSquared)||proof.upperSquared<0||
        proof.upperSquared>tolerance*tolerance||!finite(proof.lowerSquared)||proof.lowerSquared<0||
        proof.lowerSquared>proof.upperSquared||!Number.isInteger(proof.pieces)||proof.pieces<1||proof.pieces>65536||
        proof.examinedPieces!==proof.pieces||!Number.isInteger(proof.visited)||proof.visited<proof.pieces||proof.visited>65535)
        throw Error('Missing or invalid continuous topology plan proof.');
    return {status:'within',reason:'proved',upperSquared:proof.upperSquared,lowerSquared:proof.lowerSquared,
        visited:proof.visited,pieces:proof.pieces,examinedPieces:proof.examinedPieces,witnessPiece:null};
}
function captureCopyWorldLinear(matrix){
    // Cocos column-major Mat4 -> row-major Core 3x3; reject projective matrices.
    if(!Array.isArray(matrix)||matrix.length!==16||!matrix.every(finite)||
        matrix[3]!==0||matrix[7]!==0||matrix[11]!==0||matrix[15]!==1)
        throw Error('Continuous topology copy requires a finite affine world matrix.');
    return [matrix[0],matrix[4],matrix[8],matrix[1],matrix[5],matrix[9],matrix[2],matrix[6],matrix[10]];
}
// Transport the exact nonuniform distance mapping; do not reconstruct
// adaptive boundaries from average spacing or rounded status text.
function validateAdaptiveCopyBoundaries(value,count,closed,sourceLength){
    if(typeof closed!=='boolean'||!Number.isInteger(count)||count<(closed?3:2)||count>128||
        !Array.isArray(value)||value.length!==count+(closed?1:0)||value[0]!==0||
        !finite(value[value.length-1])||value[value.length-1]<=0||
        (sourceLength!==undefined&&(!finite(sourceLength)||sourceLength!==value[value.length-1]))||
        Array.from(value).some((d,i)=>!finite(d)||(i>0&&d<=value[i-1])))
        throw Error('Invalid adaptive topology copy boundaries.');
    return value.slice();
}
function validateAdaptiveCopyWork(work){
    const limits={attempts:128,fits:256,proofWork:262144,proofNodes:262144,knotBoundarySplits:127,
        refinementAttempts:32,removedKnots:32,witnessPositionSplits:127,protectedCorners:128};
    if(!work||Object.keys(limits).some(k=>!Number.isInteger(work[k])||work[k]<0||work[k]>limits[k])||
       work.attempts<1||work.fits<1||work.proofNodes<1||work.proofNodes>work.proofWork||
       work.knotBoundarySplits+work.witnessPositionSplits>=work.attempts||work.removedKnots>work.refinementAttempts||
       work.removedKnots>=work.attempts||typeof work.refinementLimited!=='boolean')
        throw Error('Invalid adaptive topology work evidence.');
    return {...Object.fromEntries(Object.keys(limits).map(k=>[k,work[k]])),refinementLimited:work.refinementLimited};
}
function validateAdaptiveCornerAngle(value=45){
    if(!finite(value)||value<0||value>180)throw Error('Adaptive Corner Angle must be 0–180 degrees (0 disables).');
    return value;
}
module.exports={validateAdaptiveCornerAngle,validateAdaptiveCopyBoundaries,validateAdaptiveCopyWork,captureContainerAppearance,validateContainerAppearance,appearanceWrites,omittedDataSummary,validateContinuousCopyProof,captureCopyWorldLinear};
