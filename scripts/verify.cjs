'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const pkg=require(path.join(root,'package.json'));
assert.equal(pkg.name,'cocos-splines');assert.equal(pkg.editor,'>=3.8.2');
function checkRel(p){assert(fs.existsSync(path.join(root,p)),`Missing ${p}`);}
checkRel(pkg.main);checkRel(pkg.contributions.scene.script);
checkRel('dist/SplineExampleInstaller.js');
checkRel('dist/SplineGeometryGraphVisualModel.js');
checkRel('dist/SplinePopulationGraphVisualModel.js');
checkRel('dist/SplineDensityMapImporter.js');
checkRel('dist/SplineGeometryProfileLibrary.js');
checkRel('dist/SplineGeometryProfileExport.js');
checkRel('dist/SplineGeometryMeshBake.js');
checkRel('dist/SplineGeometryMeshChunk.js');
checkRel('dist/SplineGeometryMeshOptimize.js');
checkRel('dist/SplineGeometryTextureBake.js');
checkRel('dist/SplineGeometryTextureSampler.js');
checkRel('dist/SplineGeometryOrmSampler.js');
checkRel('dist/SplineGeometryNormalFrame.js');
checkRel('dist/SplineGeometryTexturePng.js');
checkRel('dist/SplineGeometryTexturePngDecode.js');
checkRel('dist/SplineGeometryTextureAssetSource.js');
checkRel('dist/SplinePngCrc.js');
checkRel('dist/SplineGeometryGraphAssetWorkflow.js');
for(const [name,method] of Object.entries({
    'query-geometry-graph-asset':'queryGeometryGraphAsset',
    'import-geometry-graph-asset':'importGeometryGraphAsset',
    'export-geometry-graph-asset':'exportGeometryGraphAsset',
    'copy-geometry-graph-to-local':'copyGeometryGraphAssetToLocal',
})){
    assert.deepEqual(pkg.contributions.messages[name]?.methods,[method]);
}
checkRel('dist/contributions/inspector/GeometryGraph.js');
checkRel('assets/splines/Core/SplineGeometryGraph.ts');
checkRel('assets/splines/Core/SplineGeometryGraph.ts.meta');
checkRel('assets/splines/Components/SplineGeometryGraphRenderer.ts');
checkRel('assets/splines/Components/SplineGeometryGraphRenderer.ts.meta');
checkRel('assets/splines/Components/SplinePbrLodBaseline.ts');
checkRel('assets/splines/Components/SplinePbrLodBaseline.ts.meta');
assert.deepEqual(pkg.contributions.messages['rebuild-geometry-graph']?.methods,['rebuildGeometryGraph']);
checkRel('dist/SplineSvgConverter.js');
checkRel('dist/SplineJsonInterop.js');
checkRel('dist/SplineBenderAuthoringStaging.js');
checkRel('dist/SplineAuthoringAssetPackage.js');
checkRel('dist/contributions/inspector/Noise.js');
checkRel('assets/splines/Core/SplineNoiseMath.ts');
checkRel('assets/splines/Core/SplinePopulationMath.ts');
checkRel('assets/splines/Core/SplinePopulationMath.ts.meta');
checkRel('assets/splines/Core/SplineSpatialDensityMath.ts');
checkRel('assets/splines/Core/SplineSpatialDensityMath.ts.meta');
checkRel('assets/splines/Core/SplineTextureDensityMath.ts');
checkRel('assets/splines/Core/SplineTextureDensityMath.ts.meta');
checkRel('assets/splines/Core/SplineTerrainDensityMath.ts');
checkRel('assets/splines/Core/SplineTerrainDensityMath.ts.meta');
checkRel('assets/splines/Core/SplineTerrainDensityAdapter.ts');
checkRel('assets/splines/Core/SplineTerrainDensityAdapter.ts.meta');
checkRel('assets/splines/Core/SplineMaterialDensityMath.ts');
checkRel('assets/splines/Core/SplineMaterialDensityMath.ts.meta');
checkRel('assets/splines/Core/SplineMaterialDensityAdapter.ts');
checkRel('assets/splines/Core/SplineMaterialDensityAdapter.ts.meta');
checkRel('assets/splines/Core/SplinePopulationPlacementMath.ts');
checkRel('assets/splines/Core/SplinePopulationPlacementMath.ts.meta');
checkRel('assets/splines/Core/SplinePopulationSurfaceMath.ts');
checkRel('assets/splines/Core/SplinePopulationSurfaceMath.ts.meta');
checkRel('assets/splines/Core/SplinePopulationPreciseMath.ts');
checkRel('assets/splines/Core/SplinePopulationPreciseMath.ts.meta');
checkRel('assets/splines/Core/SplinePrefabFootprintMath.ts');
checkRel('assets/splines/Core/SplinePrefabFootprintMath.ts.meta');
checkRel('assets/splines/Core/SplineSharedOccupancyMath.ts');
checkRel('assets/splines/Core/SplineSharedOccupancyMath.ts.meta');
checkRel('assets/splines/Components/SplinePopulationBatchController.ts');
checkRel('assets/splines/Components/SplinePopulationBatchController.ts.meta');
assert.deepEqual(pkg.contributions.messages['query-population-batch-summary']?.methods,['queryPopulationBatchSummary']);
assert.deepEqual(pkg.contributions.messages['respawn-population-batch']?.methods,['respawnPopulationBatch']);
assert.equal(pkg.contributions.inspector.section.node['Splines.SplinePopulationBatchController'],'./dist/contributions/inspector/PopulationBatchController.js');
checkRel('assets/splines/Core/SplinePlacementDiagnostics.ts');
checkRel('assets/splines/Core/SplinePlacementDiagnostics.ts.meta');
assert.deepEqual(pkg.contributions.messages['query-placement-summary']?.methods,['queryPlacementSummary']);
checkRel('assets/splines/Editor/SplinePlacementGizmos.ts');
checkRel('assets/splines/Editor/SplinePlacementGizmos.ts.meta');
checkRel('assets/splines/Editor/SplineSpeedProfileGizmos.ts');
checkRel('assets/splines/Editor/SplineSpeedProfileGizmos.ts.meta');
checkRel('assets/splines/Editor/SplineLaneChangerGizmos.ts');
checkRel('assets/splines/Editor/SplineLaneChangerGizmos.ts.meta');
checkRel('assets/splines/Components/SplineEventTrack.ts');
checkRel('assets/splines/Components/SplineEventTrack.ts.meta');
checkRel('assets/splines/Editor/SplineEventTrackGizmos.ts');
checkRel('assets/splines/Editor/SplineEventTrackGizmos.ts.meta');
checkRel('assets/splines/Core/SplinePrefabPool.ts');
checkRel('assets/splines/Core/SplinePrefabPool.ts.meta');
checkRel('assets/splines/Core/SplinePoolLifecycle.ts');
checkRel('assets/splines/Core/SplinePoolLifecycle.ts.meta');
checkRel('assets/splines/Core/SplineOffsetArcFrames.ts');
checkRel('assets/splines/Core/SplineOffsetArcFrames.ts.meta');
checkRel('assets/splines/Core/SplineOwnerMaximum.ts');
checkRel('assets/splines/Core/SplineOwnerMaximum.ts.meta');
checkRel('assets/splines/Core/SplinePopulationStaging.ts');
checkRel('assets/splines/Core/SplinePopulationStaging.ts.meta');
checkRel('assets/splines/Core/SplineMeshColliderAdapter.ts');
checkRel('assets/splines/Core/SplineProximityMesh.ts');
checkRel('assets/splines/Components/SplineNoise.ts');
assert.deepEqual(pkg.contributions.messages['create-noise-layers']?.methods,['createNoiseLayers']);
assert(pkg.contributions.menu.some(m=>m.message==='create-noise-layers'));
assert.equal(pkg.contributions.inspector.section.node['Splines.SplineNoise'],'./dist/contributions/inspector/Noise.js');
assert.deepEqual(pkg.contributions.messages['import-spline-json']?.methods,['importSplineJSON']);
assert.deepEqual(pkg.contributions.messages['export-spline-json']?.methods,['exportSplineJSON']);
assert.deepEqual(pkg.contributions.messages['import-svg']?.methods,['importSVG']);
assert.deepEqual(pkg.contributions.messages['export-svg']?.methods,['exportSVG']);
checkRel('dist/SplineJunctionJoinMath.js');
checkRel('dist/SplineJunctionSeamMath.js');
checkRel('dist/SplineJunctionFanoutMath.js');
checkRel('dist/SplineJunctionFanoutEditor.js');
checkRel('dist/SplineJunctionRouteMath.js');
checkRel('dist/SplineJunctionRouteCost.js');
checkRel('dist/SplineRouteAdmission.js');
checkRel('dist/SplineRouteSliceMath.js');
checkRel('dist/SplineJunctionRouteEditor.js');
assert.deepEqual(pkg.contributions.messages['join-multi-junction-route']?.methods,['joinMultiJunctionRoute']);
assert.deepEqual(pkg.contributions.messages['join-junction-fanout']?.methods,['joinJunctionFanout']);
assert.deepEqual(pkg.contributions.messages['join-junction-links']?.methods,['joinJunctionLinks']);
checkRel('examples/installable/ExampleGallery.ts');
checkRel('examples/installable/README.md');
checkRel('examples/installable/CREATE_GALLERY_IN_SCENE.md');
checkRel('examples/installable/Performance/NativeFrameWindow.ts');
checkRel('examples/installable/Performance/NativeProfilingSetup.ts');
checkRel('examples/installable/Performance/NATIVE_QA.md');
checkRel('docs/native-qa/compare-native-profiles.cjs');
checkRel('docs/native-qa/review-native-performance.cjs');
checkRel('docs/native-qa/review-native-geometry.cjs');
checkRel('docs/native-qa/geometry-review-template.json');
checkRel('examples/installable/Performance/NativeGeometryRebuildProbe.ts');
checkRel('examples/installable/Performance/NativeLodChunkProbe.ts');
checkRel('examples/installable/Performance/NativeLodChunkProbeMath.ts');
checkRel('examples/installable/Performance/NativeGeometryProbeMath.ts');
checkRel('examples/installable/Performance/NativePopulationProbe.ts');
checkRel('examples/installable/Performance/NativePopulationProbeMath.ts');
checkRel('examples/installable/Performance/PopulationBenchmarkEmpty.prefab');
checkRel('examples/installable/Performance/PopulationBenchmarkSetup.md');
checkRel('docs/native-qa/performance-review-template.json');
checkRel('docs/native-qa/compare-lod-health.cjs');
checkRel('docs/native-qa/lod-qa-acceptance.cjs');
checkRel('docs/native-qa/validate-lod-camera-probe.cjs');
checkRel('docs/native-qa/compare-lod-textures.cjs');
checkRel('docs/native-qa/compare-lod-serialization.cjs');
checkRel('docs/native-qa/validate-lod-serialization-sequence.cjs');
checkRel('docs/native-qa/validate-lod-creation-lifecycle.cjs');
checkRel('docs/native-qa/lod-qa-cases.json');
checkRel('dist/SplineLodHealthReport.js');
checkRel('dist/SplineLodQaFixture.js');
checkRel('dist/SplineLodTextureInspection.js');
checkRel('examples/installable/GeometryGraph/NativeLodQaFixture.md');
checkRel('docs/native-qa/comparison-template.json');
checkRel('docs/native-qa/README.md');
checkRel('docs/native-qa/review-frozen-frame.cjs');
checkRel('docs/native-qa/review-frozen-frame-matrix.cjs');
checkRel('docs/native-qa/FROZEN_FRAME_ACCEPTANCE.md');
checkRel('examples/installable/Performance/NativeFrozenFrameProbe.ts');
checkRel('examples/installable/Performance/NativeFrozenFrameFixture.ts');
checkRel('examples/installable/Performance/NativeFrozenFrameFixtureMath.ts');
checkRel('docs/native-qa/population-qa-acceptance.cjs');
checkRel('docs/native-qa/placement-snapshot-diff.cjs');
checkRel('docs/native-qa/compare-population-profiles.cjs');
checkRel('docs/native-qa/review-native-population.cjs');
checkRel('docs/native-qa/gate-native-population.cjs');
checkRel('docs/native-qa/review-population-acceptance.cjs');
checkRel('docs/native-qa/POPULATION_ACCEPTANCE.md');
checkRel('docs/native-qa/POPULATION_PERFORMANCE.md');
checkRel('docs/native-qa/POPULATION_QA_REVIEW.md');
checkRel('dist/SplineExampleScene.js');
checkRel('dist/SplineExampleSceneWorkflow.js');
assert.deepEqual(pkg.contributions.messages['create-example-gallery']?.methods,
    ['createExampleGallery']);
assert(pkg.contributions.menu.some(m=>m.message==='create-example-gallery'&&
    m.label==='Create Example Gallery in Scene'),'Missing Example Gallery menu');
assert.deepEqual(pkg.contributions.messages['install-examples']?.methods,['installExamples']);
assert(pkg.contributions.menu.some(m=>m.message==='install-examples'&&
    m.label==='Install Examples'),'Missing Install Examples menu item');if(pkg.panels)throw new Error('No standalone spline panel should ship');
checkRel(pkg.contributions['asset-db'].mount.path);
for(const p of Object.values(pkg.contributions.inspector.section.node))checkRel(p);
for(const file of pkg.contributions.messages ? Object.keys(pkg.contributions.messages) : []) {
 assert.match(file,/^[a-z0-9-]+$/);
}
for(const dir of ['Core','Components']){
 const base=path.join(root,'assets/splines',dir);
 for(const name of fs.readdirSync(base).filter(n=>n.endsWith('.ts'))){
  checkRel(`assets/splines/${dir}/${name}.meta`);
  const meta=JSON.parse(fs.readFileSync(path.join(base,name+'.meta'),'utf8'));
  assert.equal(meta.importer,'typescript');assert.match(meta.uuid,/^[\da-f]{8}-/);
 }
}
for(const dir of ['assets','assets/splines','assets/splines/Core','assets/splines/Components'])checkRel(dir+'.meta');
// All catalog sources and actual distribution paths are checked by the
// shared dry-run contract; do not write a ZIP as part of verification.
for(const [,source] of require('../dist/SplineExampleInstaller.js').EXAMPLE_FILES)checkRel(source);
checkRel('docs/V2_RELEASE_READINESS_VI.md');
console.log('VERIFY PASS: Editor manifest, scripts, asset DB and UUID metadata.');
