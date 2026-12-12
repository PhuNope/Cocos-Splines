'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const container=read('assets/splines/Core/SplineContainer.ts');
const knot=read('assets/splines/Core/SplineKnot.ts');
const containerDrawer=read('assets/splines/Editor/SplineContainerGizmos.ts');
const knotDrawer=read('assets/splines/Editor/SplineKnotGizmos.ts');
for(const text of [container,knot]){
    assert(text.includes("from 'db://cocos-gizmos/RegisterGizmos'"));
    assert.match(text, /@registerGizmos\(/);
    assert.doesNotMatch(text,/onDrawGizmos(?:Selected)?\s*\(/);
}
assert.doesNotMatch(container,/drawCurveGizmos|drawKnotGizmos|globalThis/);
assert.doesNotMatch(knot,/globalThis/);
assert.match(containerDrawer,/onDrawGizmosSelected\(\)/);
assert.match(knotDrawer,/onGizmoHandles\(\)/);
assert.match(knotDrawer,/editorTangentIn/);
assert.match(knotDrawer,/editorTangentOut/);
assert.match(knotDrawer,/editorWorldEuler/);
assert.match(knotDrawer,/editorGroupWorldPosition/);
assert.match(knotDrawer,/selectedGroup\(\)/);
assert.match(knotDrawer,/phase==='cancel'/);
for(const name of ['SplineContainerGizmos','SplineKnotGizmos','SplineNoiseGizmos','SplinePositionerGizmos','SplineProjectorGizmos','SplineMarkerGizmos','SplineGizmoUtils','SplineLengthMonitorGizmos']){
    const base='assets/splines/Editor/'+name+'.ts';
    assert(read(base).length>300);
    assert.match(JSON.parse(read(base+'.meta')).uuid,/^[a-f\d-]{36}$/);
}
for(const name of ['SplineRoad','SplineExtrude','SplineMeshDeform','SplineObjectBender','SplineJunctionMesh','SplineModifiers','SplineSpeedProfile','SplineLaneChanger','SplineEventTrack','SplineNoise','SplinePositioner','SplineProjector','SplineJunction','SplineTrigger','SplineGeometryGraphRenderer','SplineObjectController','SplineLengthMonitor']){
    const file=read('assets/splines/Components/'+name+'.ts');
    assert.match(file,/@registerGizmos\(/);
    assert.doesNotMatch(file,/onDrawGizmos(?:Selected)?\s*\(/);
}
// Recursively scan the mounted asset source, excluding only the Editor
// directory. Core math and future runtime subdirectories are covered.
function scan(dir){
    let count=0;
    for(const entry of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
        if(entry.name==='Editor'&&entry.isDirectory())continue;
        const rel=dir+'/'+entry.name;
        if(entry.isDirectory()){count+=scan(rel);continue;}
        if(!entry.isFile()||!entry.name.endsWith('.ts'))continue;
        const file=read(rel);count++;
        assert.doesNotMatch(file,/\bonDrawGizmos(?:Selected)?\s*\(|\bonGizmo(?:Settings|Handles|Changed)\s*\(/,rel+' contains legacy drawing hook');
        assert.doesNotMatch(file,/globalThis[^\n]*Gizmos[23]D/,rel+' accesses drawing backend');
    }
    return count;
}
const runtimeFiles=scan('assets/splines');assert(runtimeFiles>=100);
for(const name of ['SplinePositionerGizmos','SplineProjectorGizmos','SplineMarkerGizmos','SplineEventTrackGizmos','SplineMeshDrawers','SplineModifierGizmos','SplineNoiseGizmos','SplineLengthMonitorGizmos']){
    const file=read('assets/splines/Editor/'+name+'.ts');
    assert(file.includes("from './SplineGizmoUtils'"));
    assert.doesNotMatch(file,/globalThis/);
}
const coreMesh=read('assets/splines/Core/SplineMeshGizmos.ts');
assert.doesNotMatch(coreMesh,/globalThis|drawMeshGizmoLines/);
const meshDrawer=read('assets/splines/Editor/SplineMeshDrawers.ts');
const modifierDrawer=read('assets/splines/Editor/SplineModifierGizmos.ts');
assert(meshDrawer.includes('drawMeshGizmoLines'));
assert(modifierDrawer.includes('onDrawGizmosSelected'));
console.log('GIZMOS DRAWER V3 PASS: '+runtimeFiles+' runtime source files, registered drawers and shared marker guards.');
