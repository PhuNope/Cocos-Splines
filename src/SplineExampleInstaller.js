'use strict';
/** Installs project-owned examples only on explicit menu action.
 * Existing user edits and Cocos .meta UUIDs are preserved. Only known,
 * byte-identical older example scripts may be safely upgraded in place.
 */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const PRISTINE_GALLERY_BLOBS=new Set([
 '21bd4df046b33c5e99389e699062fe4464826e10', // Pristine 27-mode Roll LOD Gallery
 '1e95fc702a963d8fb387d24bfc22cfba9bd3eacb', // Pristine 24-mode Roll QA (typecheck fix)
 '4de53ac0c4c88cf212a0adec5994b2ea3d240637', // Roll QA initial 24-mode
 'b72ccfe89dd82b6033c8121c167c06a1346cdd98', // Roll Curve 23-mode
 '695802586d6a1928e9821e2ec32b3c9c78e86d62', // Atlas Priority 20-mode
 '8409dfab478a7cb3f4be983b9dcc4b4990b87d75', // Multi Hollow 19-mode
 'fb7636bf1b0f5f4abf41a5a732465dd61df169a8', // Multi Contour 18-mode
 'c0d728b91ba6454c4b2a69f207ecfc9fd1074892', // Profile Holes 17-mode
 '13e6464755a622979bab70363166b934e8a1964d', // Advanced Atlas 16-mode
 '4ba2fcd4ddb91f49da9a577708547bbd891e06f9', // original 13-mode
 'b9cfb9cd36a5c9ebaa5d60f708a26e93fb37b02b', // UV Atlas 14-mode
 '99870b8af9ffc9899f21f6c84e3026e4bb0b5dcf', // Triangle UV 15-mode
]);
const PRISTINE_SCRIPT_BLOBS=new Map([
 ['ExampleGallery.ts',PRISTINE_GALLERY_BLOBS],
 ['Performance/NativePopulationProbe.ts',new Set(['986997b9eeb03183ecc4605e43581811b53a82ee'])],
 ['Performance/NativePopulationProbeMath.ts',new Set(['99b9df7b51f73535973f4cd7dbe5e6221702f568'])],
 ['GeometryGraph/NativeLodCameraProbe.ts',new Set(['00dd10479e1cc5ebbb829a1c3671a3e526faca2b'])],
 ['Train/TrainSingleSpline.ts',new Set(['edd3be59b98d47141cdb32c49d5f80a8b75eea97'])],
 ['Train/TrainRouteConsist.ts',new Set(['f7cb7685267cc507857ee05f9d0eee23f06c9cf2'])],
 ['Traffic/LaneMappingExample.ts',new Set(['3a8f3bb3e406d0a525b007e9acc95e0be7dae4bb'])],
 ['Traffic/LaneMappingSetup.md',new Set(['77415534bcf4978395e4b080db0644e2a219dd48'])],
]);
/** Hash the exact bytes of previously bundled scripts; user-edited files
 * must never be rewritten, and the existing Creator .meta UUID is preserved.
 */
function gitBlobSha(buffer){
 const bytes=Buffer.isBuffer(buffer)?buffer:Buffer.from(buffer);
 return crypto.createHash('sha1').update('blob '+bytes.length+String.fromCharCode(0)).update(bytes).digest('hex');
}
function upgradePristineScript(filesystem,target,source,knownBlobs){
 if(!knownBlobs)return false;
 const old=filesystem.readFileSync(target);
 if(!knownBlobs.has(gitBlobSha(old)))return false;
 const data=filesystem.readFileSync(source);
 if(data.equals(old))return false;
 // Atomic replacement of ONLY the known pristine script, never its .meta.
 const temp=target+'.cocos-splines-update-'+process.pid;
 let fd,ownsTemp=false;
 try{
  fd=filesystem.openSync(temp,'wx',0o644);ownsTemp=true;
  filesystem.writeFileSync(fd,data);
  filesystem.closeSync(fd);fd=undefined;
  // Do not overwrite an edit made after the first read.
  if(!filesystem.readFileSync(target).equals(old))
   return false;
  filesystem.renameSync(temp,target);
  return true;
 }finally{
  if(fd!==undefined)filesystem.closeSync(fd);
  if(ownsTemp&&filesystem.existsSync(temp))filesystem.unlinkSync(temp);
 }
}
const FOLDER='CocosSplinesExamples';
// Keep package source fixtures stable; group installed JSON by example.
function groupedExamplePath(relative){
 const parts=relative.split('/');
 if(!relative.endsWith('.json')||parts[parts.length-2]==='JSON')return relative;
 parts.splice(parts.length-1,0,'JSON');
 return parts.join('/');
}
const FILES=Object.freeze([
 ['README.md','examples/installable/README.md'],
 ['CREATE_GALLERY_IN_SCENE.md','examples/installable/CREATE_GALLERY_IN_SCENE.md'],
 ['ExampleGallery.ts','examples/installable/ExampleGallery.ts'],
 ['Train/TrainSingleSpline.ts','docs/examples/TrainSingleSpline.ts'],
 ['Train/TrainRouteConsist.ts','docs/examples/TrainRouteConsist.ts'],
 ['Train/TrainControllerSetup.ts','examples/installable/Train/TrainControllerSetup.ts'],
 ['Train/DynamicTrainExample.ts','examples/installable/Train/DynamicTrainExample.ts'],
 ['Train/DynamicTrainExample.md','examples/installable/Train/DynamicTrainExample.md'],
 ['Noise/NoiseRendererExample.ts','examples/installable/Noise/NoiseRendererExample.ts'],
 ['Noise/NoiseRendererExample.md','examples/installable/Noise/NoiseRendererExample.md'],
 ['LengthMonitor/LengthMonitorExample.ts','examples/installable/LengthMonitor/LengthMonitorExample.ts'],
 ['LengthMonitor/PortableLengthMonitorV30.json','examples/installable/LengthMonitor/PortableLengthMonitorV30.json'],
 ['LengthMonitor/LengthMonitorSetup.md','examples/installable/LengthMonitor/LengthMonitorSetup.md'],
 ['Projection/ProjectionTrackingExample.ts','examples/installable/Projection/ProjectionTrackingExample.ts'],
 ['Projection/PortableProjectionV31.json','examples/installable/Projection/PortableProjectionV31.json'],
 ['Projection/ProjectionTrackingSetup.md','examples/installable/Projection/ProjectionTrackingSetup.md'],
 ['ObjectBender/PortableBenderV28.json','examples/installable/ObjectBender/PortableBenderV28.json'],
 ['ObjectBender/PortableBenderV28Setup.md','examples/installable/ObjectBender/PortableBenderV28Setup.md'],
 ['Route/RouteControllerSetup.ts','examples/installable/Route/RouteControllerSetup.ts'],
 ['Group/GroupControllerSetup.ts','examples/installable/Group/GroupControllerSetup.ts'],
 ['Speed/SpeedProfileSetup.ts','examples/installable/Speed/SpeedProfileSetup.ts'],
 ['Topology/AdaptiveResample/Straight17.json','examples/installable/Topology/AdaptiveResample/Straight17.json'],
 ['Topology/AdaptiveResample/CornerXY.json','examples/installable/Topology/AdaptiveResample/CornerXY.json'],
 ['Topology/AdaptiveResample/ClosedRectangleXZ.json','examples/installable/Topology/AdaptiveResample/ClosedRectangleXZ.json'],
 ['Topology/AdaptiveResample/DenseCurve3D.json','examples/installable/Topology/AdaptiveResample/DenseCurve3D.json'],
 ['Topology/AdaptiveResample/WorldCornerXY.json','examples/installable/Topology/AdaptiveResample/WorldCornerXY.json'],
 ['Topology/AdaptiveResample/AdaptiveResampleSetup.md','examples/installable/Topology/AdaptiveResample/AdaptiveResampleSetup.md'],
 ['Traffic/LaneChangerSetup.ts','examples/installable/Traffic/LaneChangerSetup.ts'],
 ['Traffic/LaneMappingExample.ts','examples/installable/Traffic/LaneMappingExample.ts'],
 ['Traffic/PortableLaneMappingV32.json','examples/installable/Traffic/PortableLaneMappingV32.json'],
 ['Traffic/LaneMappingSetup.md','examples/installable/Traffic/LaneMappingSetup.md'],
 ['Traffic/RotatingProximityExample.ts','examples/installable/Traffic/RotatingProximityExample.ts'],
 ['Traffic/RotatingProximitySetup.md','examples/installable/Traffic/RotatingProximitySetup.md'],
 ['Events/EventTrackSetup.ts','examples/installable/Events/EventTrackSetup.ts'],
 ['Population/PoolLifecycleSetup.ts','examples/installable/Population/PoolLifecycleSetup.ts'],
 ['Population/BatchControllerSetup.md','examples/installable/Population/BatchControllerSetup.md'],
 ['Population/Diagnostics/DiagnosticsLine10.json','examples/installable/Population/Diagnostics/DiagnosticsLine10.json'],
 ['Population/Diagnostics/DiagnosticsPopulationGraph.json','examples/installable/Population/Diagnostics/DiagnosticsPopulationGraph.json'],
 ['Population/Diagnostics/ExpectedGraphReport.csv','examples/installable/Population/Diagnostics/ExpectedGraphReport.csv'],
 ['Population/Diagnostics/PopulationDiagnosticsSetup.md','examples/installable/Population/Diagnostics/PopulationDiagnosticsSetup.md'],
 ['Performance/NativeFrameWindow.ts','examples/installable/Performance/NativeFrameWindow.ts'],
 ['Performance/NativeBroadphaseProbeMath.ts','examples/installable/Performance/NativeBroadphaseProbeMath.ts'],
 ['Performance/NativeBroadphaseProbe.ts','examples/installable/Performance/NativeBroadphaseProbe.ts'],
 ['Performance/NativeTrainProbeMath.ts','examples/installable/Performance/NativeTrainProbeMath.ts'],
 ['Performance/NativeTrainProbe.ts','examples/installable/Performance/NativeTrainProbe.ts'],
 ['Performance/TrainBenchmarkSetup.md','examples/installable/Performance/TrainBenchmarkSetup.md'],
 ['Performance/NativeGeometryProbeMath.ts','examples/installable/Performance/NativeGeometryProbeMath.ts'],
 ['Performance/NativeGeometryRebuildProbe.ts','examples/installable/Performance/NativeGeometryRebuildProbe.ts'],
 ['Performance/NativeLodChunkProbeMath.ts','examples/installable/Performance/NativeLodChunkProbeMath.ts'],
 ['Performance/NativeLodChunkProbe.ts','examples/installable/Performance/NativeLodChunkProbe.ts'],
 ['Performance/NativePopulationProbeMath.ts','examples/installable/Performance/NativePopulationProbeMath.ts'],
 ['Performance/NativePopulationProbe.ts','examples/installable/Performance/NativePopulationProbe.ts'],
 ['Performance/PopulationBenchmarkEmpty.prefab','examples/installable/Performance/PopulationBenchmarkEmpty.prefab'],
 ['Performance/PopulationBenchmarkSetup.md','examples/installable/Performance/PopulationBenchmarkSetup.md'],
 ['Performance/NativeProfilingSetup.ts','examples/installable/Performance/NativeProfilingSetup.ts'],
 ['Performance/NATIVE_QA.md','examples/installable/Performance/NATIVE_QA.md'],
 ['Road/RoadUvSetup.ts','docs/examples/RoadUvSetup.ts'],
 ['Extrude/ExtrudeTubeSetup.ts','docs/examples/ExtrudeTubeSetup.ts'],
 ['Junction/JunctionRoadPatchSetup.ts','docs/examples/JunctionRoadPatchSetup.ts'],
 ['MeshDeform/MeshDeformSetup.ts','examples/installable/MeshDeform/MeshDeformSetup.ts'],
 ['Traffic/TrafficSignalsSetup.ts','examples/installable/Traffic/TrafficSignalsSetup.ts'],
 ['Population/PrefabSpawningSetup.ts','examples/installable/Population/PrefabSpawningSetup.ts'],
 ['Population/PopulationGraphSetup.ts','examples/installable/Population/PopulationGraphSetup.ts'],
 ['Population/BasicPopulationGraph.json','examples/installable/Population/BasicPopulationGraph.json'],
 ['Population/SpacingPopulationGraph.json','examples/installable/Population/SpacingPopulationGraph.json'],
 ['Population/RandomPopulationGraph.json','examples/installable/Population/RandomPopulationGraph.json'],
 ['Population/JitterPopulationGraph.json','examples/installable/Population/JitterPopulationGraph.json'],
 ['Population/TransformPopulationGraph.json','examples/installable/Population/TransformPopulationGraph.json'],
 ['Population/SurfacePopulationGraph.json','examples/installable/Population/SurfacePopulationGraph.json'],
 ['Population/SurfaceDensityPopulationGraph.json','examples/installable/Population/SurfaceDensityPopulationGraph.json'],
 ['Population/SpatialDensityPopulationGraph.json','examples/installable/Population/SpatialDensityPopulationGraph.json'],
 ['Population/TextureDensityPopulationGraph.json','examples/installable/Population/TextureDensityPopulationGraph.json'],
 ['Population/TerrainDensityPopulationGraph.json','examples/installable/Population/TerrainDensityPopulationGraph.json'],
 ['Population/MaterialDensityPopulationGraph.json','examples/installable/Population/MaterialDensityPopulationGraph.json'],
 ['Population/SharedOccupancyPopulationGraph.json','examples/installable/Population/SharedOccupancyPopulationGraph.json'],
 ['Population/AutoFootprintPopulationGraph.json','examples/installable/Population/AutoFootprintPopulationGraph.json'],
 ['Population/SharedOccupancyGraphSetup.md','examples/installable/Population/SharedOccupancyGraphSetup.md'],
 ['GeometryGraph/BasicRibbonGraph.json','examples/installable/GeometryGraph/BasicRibbonGraph.json'],
 ['GeometryGraph/BasicTubeGraph.json','examples/installable/GeometryGraph/BasicTubeGraph.json'],
 ['GeometryGraph/BankingRoadGraph.json','examples/installable/GeometryGraph/BankingRoadGraph.json'],
 ['GeometryGraph/TwistedExtrudeGraph.json','examples/installable/GeometryGraph/TwistedExtrudeGraph.json'],
 ['GeometryGraph/ClosedLoopTwistGraph.json','examples/installable/GeometryGraph/ClosedLoopTwistGraph.json'],
 ['GeometryGraph/RollCurveSetup.md','examples/installable/GeometryGraph/RollCurveSetup.md'],
 ['GeometryGraph/RollLOD/RollLodBankingRoad.json','examples/installable/GeometryGraph/RollLOD/RollLodBankingRoad.json'],
 ['GeometryGraph/RollLOD/RollLodTwistedExtrude.json','examples/installable/GeometryGraph/RollLOD/RollLodTwistedExtrude.json'],
 ['GeometryGraph/RollLOD/RollLodClosedLoop.json','examples/installable/GeometryGraph/RollLOD/RollLodClosedLoop.json'],
 ['GeometryGraph/RollLOD/RollLodSetup.md','examples/installable/GeometryGraph/RollLOD/RollLodSetup.md'],
 ['GeometryGraph/RollLOD/NativeRollLodProbe.ts','examples/installable/GeometryGraph/RollLOD/NativeRollLodProbe.ts'],
 ['GeometryGraph/RollLOD/NativeRollLodProbeMath.ts','examples/installable/GeometryGraph/RollLOD/NativeRollLodProbeMath.ts'],
 ['GeometryGraph/RollLOD/NativeRollLodQA.md','examples/installable/GeometryGraph/RollLOD/NativeRollLodQA.md'],
 ['GeometryGraph/RollLOD/Compatibility/MixedBranch.json','examples/installable/GeometryGraph/RollLOD/Compatibility/MixedBranch.json'],
 ['GeometryGraph/RollLOD/Compatibility/AuthoredReduction.json','examples/installable/GeometryGraph/RollLOD/Compatibility/AuthoredReduction.json'],
 ['GeometryGraph/RollLOD/Compatibility/LinearProfile.json','examples/installable/GeometryGraph/RollLOD/Compatibility/LinearProfile.json'],
 ['GeometryGraph/RollLOD/Compatibility/SmoothstepProfile.json','examples/installable/GeometryGraph/RollLOD/Compatibility/SmoothstepProfile.json'],
 ['GeometryGraph/RollLOD/Compatibility/StepProfile.json','examples/installable/GeometryGraph/RollLOD/Compatibility/StepProfile.json'],
 ['GeometryGraph/RollLOD/Compatibility/ConcaveProfile.json','examples/installable/GeometryGraph/RollLOD/Compatibility/ConcaveProfile.json'],
 ['GeometryGraph/RollLOD/Compatibility/QuadUvProfile.json','examples/installable/GeometryGraph/RollLOD/Compatibility/QuadUvProfile.json'],
 ['GeometryGraph/RollLOD/Compatibility/ConvexA.json','examples/installable/GeometryGraph/RollLOD/Compatibility/ConvexA.json'],
 ['GeometryGraph/RollLOD/Compatibility/ConvexB.json','examples/installable/GeometryGraph/RollLOD/Compatibility/ConvexB.json'],
 ['GeometryGraph/RollLOD/Compatibility/ConcaveA.json','examples/installable/GeometryGraph/RollLOD/Compatibility/ConcaveA.json'],
 ['GeometryGraph/RollLOD/Compatibility/ConcaveB.json','examples/installable/GeometryGraph/RollLOD/Compatibility/ConcaveB.json'],
 ['GeometryGraph/RollLOD/Compatibility/QuadA.json','examples/installable/GeometryGraph/RollLOD/Compatibility/QuadA.json'],
 ['GeometryGraph/RollLOD/Compatibility/QuadB.json','examples/installable/GeometryGraph/RollLOD/Compatibility/QuadB.json'],
 ['GeometryGraph/RollLOD/Compatibility/CompatibilitySetup.md','examples/installable/GeometryGraph/RollLOD/Compatibility/CompatibilitySetup.md'],
 ['GeometryGraph/RollQA/RollQaCoarseRibbon.json','examples/installable/GeometryGraph/RollQA/RollQaCoarseRibbon.json'],
 ['GeometryGraph/RollQA/RollQaAdaptiveRibbon.json','examples/installable/GeometryGraph/RollQA/RollQaAdaptiveRibbon.json'],
 ['GeometryGraph/RollQA/RollQaFrameExtrude.json','examples/installable/GeometryGraph/RollQA/RollQaFrameExtrude.json'],
 ['GeometryGraph/RollQA/RollQaDifferentialExtrude.json','examples/installable/GeometryGraph/RollQA/RollQaDifferentialExtrude.json'],
 ['GeometryGraph/RollQA/RollQaClosedExtrude.json','examples/installable/GeometryGraph/RollQA/RollQaClosedExtrude.json'],
 ['GeometryGraph/RollQA/RollQaMirroredRibbon.json','examples/installable/GeometryGraph/RollQA/RollQaMirroredRibbon.json'],
 ['GeometryGraph/RollQA/NativeRollQA.md','examples/installable/GeometryGraph/RollQA/NativeRollQA.md'],
 ['GeometryGraph/TransformPathGraph.json','examples/installable/GeometryGraph/TransformPathGraph.json'],
 ['GeometryGraph/NoisePathGraph.json','examples/installable/GeometryGraph/NoisePathGraph.json'],
 ['GeometryGraph/PathProcessingGraph.json','examples/installable/GeometryGraph/PathProcessingGraph.json'],
 ['GeometryGraph/ConformPathGraph.json','examples/installable/GeometryGraph/ConformPathGraph.json'],
 ['GeometryGraph/MultiSplineGraph.json','examples/installable/GeometryGraph/MultiSplineGraph.json'],
 ['GeometryGraph/MergePathGraph.json','examples/installable/GeometryGraph/MergePathGraph.json'],
 ['GeometryGraph/MergeMeshGraph.json','examples/installable/GeometryGraph/MergeMeshGraph.json'],
 ['GeometryGraph/ProfileKeysGraph.json','examples/installable/GeometryGraph/ProfileKeysGraph.json'],
 ['GeometryGraph/ProfileMorphGraph.json','examples/installable/GeometryGraph/ProfileMorphGraph.json'],
 ['GeometryGraph/ContourMorphGraph.json','examples/installable/GeometryGraph/ContourMorphGraph.json'],
 ['GeometryGraph/ProfileUVMorphGraph.json','examples/installable/GeometryGraph/ProfileUVMorphGraph.json'],
 ['GeometryGraph/ProfileMaterialsGraph.json','examples/installable/GeometryGraph/ProfileMaterialsGraph.json'],
 ['GeometryGraph/MixedAlbedoGraph.json','examples/installable/GeometryGraph/MixedAlbedoGraph.json'],
 ['GeometryGraph/TextureBakeSetup.md','examples/installable/GeometryGraph/TextureBakeSetup.md'],
 ['GeometryGraph/NormalBakeGraph.json','examples/installable/GeometryGraph/NormalBakeGraph.json'],
 ['GeometryGraph/Profiles/NormalBakeSourceProfile.json','examples/installable/GeometryGraph/Profiles/NormalBakeSourceProfile.json'],
 ['GeometryGraph/Profiles/NormalBakeAtlasProfile.json','examples/installable/GeometryGraph/Profiles/NormalBakeAtlasProfile.json'],
 ['GeometryGraph/Textures/NormalBakeAsymmetric.png','examples/installable/GeometryGraph/Textures/NormalBakeAsymmetric.png'],
 ['GeometryGraph/NormalBakeSetup.md','examples/installable/GeometryGraph/NormalBakeSetup.md'],
 ['GeometryGraph/Textures/PbrBakeAlbedo.png','examples/installable/GeometryGraph/Textures/PbrBakeAlbedo.png'],
 ['GeometryGraph/Textures/PbrBakeOrm.png','examples/installable/GeometryGraph/Textures/PbrBakeOrm.png'],
 ['GeometryGraph/Textures/PbrBakeEmissive.png','examples/installable/GeometryGraph/Textures/PbrBakeEmissive.png'],
 ['GeometryGraph/PbrBakeSetup.md','examples/installable/GeometryGraph/PbrBakeSetup.md'],
 ['GeometryGraph/AdvancedPbrLodGraph.json','examples/installable/GeometryGraph/AdvancedPbrLodGraph.json'],
 ['GeometryGraph/AdvancedPbrLodSetup.md','examples/installable/GeometryGraph/AdvancedPbrLodSetup.md'],
 ['GeometryGraph/NativeLodQaFixture.md','examples/installable/GeometryGraph/NativeLodQaFixture.md'],
 ['GeometryGraph/NativePbrTextureQaFixture.md','examples/installable/GeometryGraph/NativePbrTextureQaFixture.md'],
 ['GeometryGraph/NativeLodProbeMath.ts','examples/installable/GeometryGraph/NativeLodProbeMath.ts'],
 ['GeometryGraph/NativeLodCameraProbe.ts','examples/installable/GeometryGraph/NativeLodCameraProbe.ts'],
 ['GeometryGraph/Profiles/UVMorphA.json','examples/installable/GeometryGraph/Profiles/UVMorphA.json'],
 ['GeometryGraph/Profiles/UVMorphB.json','examples/installable/GeometryGraph/Profiles/UVMorphB.json'],
 ['GeometryGraph/Profiles/ContourMorphA.json','examples/installable/GeometryGraph/Profiles/ContourMorphA.json'],
 ['GeometryGraph/Profiles/ContourMorphB.json','examples/installable/GeometryGraph/Profiles/ContourMorphB.json'],
 ['GeometryGraph/Profiles/KeySquareProfile.json','examples/installable/GeometryGraph/Profiles/KeySquareProfile.json'],
 ['GeometryGraph/Profiles/KeyWideProfile.json','examples/installable/GeometryGraph/Profiles/KeyWideProfile.json'],
 ['GeometryGraph/BasicProfileExtrudeGraph.json','examples/installable/GeometryGraph/BasicProfileExtrudeGraph.json'],
 ['GeometryGraph/TaperWidthExtrudeGraph.json','examples/installable/GeometryGraph/TaperWidthExtrudeGraph.json'],
 ['GeometryGraph/AuthoredProfileExtrudeGraph.json','examples/installable/GeometryGraph/AuthoredProfileExtrudeGraph.json'],
 ['GeometryGraph/Profiles/LProfile.json','examples/installable/GeometryGraph/Profiles/LProfile.json'],
 ['GeometryGraph/Profiles/OctagonProfile.json','examples/installable/GeometryGraph/Profiles/OctagonProfile.json'],
 ['GeometryGraph/Profiles/UVSeamProfile.json','examples/installable/GeometryGraph/Profiles/UVSeamProfile.json'],
 ['GeometryGraph/UVIslandExtrudeGraph.json','examples/installable/GeometryGraph/UVIslandExtrudeGraph.json'],
 ['GeometryGraph/Profiles/UVEdgeIslandProfile.json','examples/installable/GeometryGraph/Profiles/UVEdgeIslandProfile.json'],
 ['GeometryGraph/Profiles/UVQuadIslandProfile.json','examples/installable/GeometryGraph/Profiles/UVQuadIslandProfile.json'],
 ['GeometryGraph/Profiles/UVWorldSpaceProfile.json','examples/installable/GeometryGraph/Profiles/UVWorldSpaceProfile.json'],
 ['GeometryGraph/Profiles/UVAtlasProfile.json','examples/installable/GeometryGraph/Profiles/UVAtlasProfile.json'],
 ['GeometryGraph/Profiles/UVTriangleUnwrapProfile.json','examples/installable/GeometryGraph/Profiles/UVTriangleUnwrapProfile.json'],
 ['GeometryGraph/Profiles/UVAdvancedAtlasProfile.json','examples/installable/GeometryGraph/Profiles/UVAdvancedAtlasProfile.json'],
 ['GeometryGraph/Profiles/HollowProfile.json','examples/installable/GeometryGraph/Profiles/HollowProfile.json'],
 ['GeometryGraph/Profiles/MultiContourProfile.json','examples/installable/GeometryGraph/Profiles/MultiContourProfile.json'],
 ['GeometryGraph/Profiles/MultiHollowProfile.json','examples/installable/GeometryGraph/Profiles/MultiHollowProfile.json'],
 ['GeometryGraph/Profiles/UVAtlasPriorityProfile.json','examples/installable/GeometryGraph/Profiles/UVAtlasPriorityProfile.json'],
 ['GeometryGraph/Profiles/UVMetricProfile.json','examples/installable/GeometryGraph/Profiles/UVMetricProfile.json'],
 ['GeometryGraph/Profiles/UVTaperProfile.json','examples/installable/GeometryGraph/Profiles/UVTaperProfile.json'],
 ['GeometryGraph/BasicMeshDeformGraph.json','examples/installable/GeometryGraph/BasicMeshDeformGraph.json'],
 ['GeometryGraph/MultiOutputRoadTubeGraph.json','examples/installable/GeometryGraph/MultiOutputRoadTubeGraph.json'],
 ['GeometryGraph/ImportedMeshDeformGraph.json','examples/installable/GeometryGraph/ImportedMeshDeformGraph.json'],
 ['GeometryGraph/DualMeshAxisGraph.json','examples/installable/GeometryGraph/DualMeshAxisGraph.json'],
 ['GeometryGraph/SourceLengthTrimGraph.json','examples/installable/GeometryGraph/SourceLengthTrimGraph.json'],
 ['GeometryGraph/SubMeshSelectionGraph.json','examples/installable/GeometryGraph/SubMeshSelectionGraph.json'],
 ['GeometryGraph/MultiMaterialOutputsGraph.json','examples/installable/GeometryGraph/MultiMaterialOutputsGraph.json'],
].map(([target,source])=>Object.freeze([groupedExamplePath(target),source])));
function directory(fsApi,location,create=false){
 if(create&&!fsApi.existsSync(location))fsApi.mkdirSync(location);
 const st=fsApi.lstatSync(location);
 if(!st.isDirectory()||st.isSymbolicLink())
   throw Error('Example installation requires a real directory: '+location);
}
function installSplineExamples({projectPath,extensionRoot=path.resolve(__dirname,'..'),
 filesystem=fs}={}){
 if(typeof projectPath!=='string'||!path.isAbsolute(projectPath))
   throw Error('No active Cocos Creator project path.');
 if(typeof extensionRoot!=='string'||!path.isAbsolute(extensionRoot))
   throw Error('Invalid extension example source path.');
 const root=path.resolve(projectPath),packageRoot=path.resolve(extensionRoot);
 directory(filesystem,root);
 const assets=path.join(root,'assets');
 directory(filesystem,assets); // must already be the active project asset directory
 const base=path.join(assets,FOLDER);
 // Preflight ALL inputs before changing the destination.
 const sourceFiles=FILES.map(([relative,source])=>{
   if(relative.startsWith('/')||relative.split('/').some(x=>x==='..'||x==='.'||!x)||
      source.split('/').some(x=>x==='..'||x==='.'||!x))
     throw Error('Unsafe bundled example path.');
   const absolute=path.resolve(packageRoot,source);
   if(!absolute.startsWith(packageRoot+path.sep))
     throw Error('Bundled example escapes the extension.');
   let dir=packageRoot;
   directory(filesystem,dir);
   for(const part of source.split('/').slice(0,-1)){
     dir=path.join(dir,part);directory(filesystem,dir);
   }
   const st=filesystem.lstatSync(absolute);
   if(!st.isFile()||st.isSymbolicLink()||st.size>256*1024)
     throw Error('Invalid bundled example asset: '+source);
   return {relative,absolute};
 });
 directory(filesystem,base,true);
 const installed=[],skipped=[],updated=[];
 for(const {relative,absolute} of sourceFiles){
   const parts=relative.split('/');
   let dir=base;
   for(const part of parts.slice(0,-1)){
     dir=path.join(dir,part);directory(filesystem,dir,true);
   }
   const target=path.join(dir,parts[parts.length-1]);
   if(filesystem.existsSync(target)){
     // A symlink or directory in the destination is NOT a valid installed file.
     const st=filesystem.lstatSync(target);
     if(!st.isFile()||st.isSymbolicLink())
       throw Error('Unsafe example destination path: '+target);
     if(upgradePristineScript(filesystem,target,absolute,PRISTINE_SCRIPT_BLOBS.get(relative))){
       updated.push(relative);continue;
     }
     skipped.push(relative);continue;
   }
   const data=filesystem.readFileSync(absolute);
   let fd;
   try{
     fd=filesystem.openSync(target,'wx',0o644);
     filesystem.writeFileSync(fd,data);
     installed.push(relative);
   }catch(error){
     if(error?.code==='EEXIST'){
       const st=filesystem.lstatSync(target);
       if(!st.isFile()||st.isSymbolicLink())throw error;
       skipped.push(relative);continue;
     }
     // Remove a partially written new file while preserving old files.
     if(fd!==undefined){try{filesystem.unlinkSync(target);}catch{}}
     throw error;
   }finally{if(fd!==undefined)filesystem.closeSync(fd);}
 }
 return {folder:base,assetUrl:'db://assets/'+FOLDER,
   installed:installed.length,skipped:skipped.length,updated:updated.length,
   files:installed,updatedFiles:updated,total:FILES.length};
}
module.exports={installSplineExamples,EXAMPLE_FILES:FILES,EXAMPLE_FOLDER:FOLDER,groupedExamplePath};
