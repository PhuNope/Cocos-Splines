'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {installSplineExamples,EXAMPLE_FILES,EXAMPLE_FOLDER,groupedExamplePath}=
    require('../dist/SplineExampleInstaller');
const root=path.resolve(__dirname,'..');
const installedPath=(base,...parts)=>path.join(base,groupedExamplePath(parts.join('/')));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-examples-install-'));
try {
 const project=path.join(temp,'My Cocos Project'),assets=path.join(project,'assets');
 fs.mkdirSync(assets,{recursive:true});
 const first=installSplineExamples({projectPath:project,extensionRoot:root});
 assert.equal(first.installed,EXAMPLE_FILES.length);
 assert.equal(first.skipped,0);
 assert.equal(first.assetUrl,'db://assets/CocosSplinesExamples');
 assert.equal(first.folder,path.join(assets,EXAMPLE_FOLDER));
 assert(fs.existsSync(path.join(first.folder,'GeometryGraph/JSON/BasicRibbonGraph.json')));
 assert(!fs.existsSync(path.join(first.folder,'GeometryGraph/BasicRibbonGraph.json')));
 assert(fs.existsSync(path.join(first.folder,'GeometryGraph/Profiles/JSON/LProfile.json')));
 assert(fs.existsSync(path.join(first.folder,'Population/Diagnostics/JSON/DiagnosticsLine10.json')));
 assert(EXAMPLE_FILES.filter(([rel])=>rel.endsWith('.json')).every(([rel])=>rel.split('/').at(-2)==='JSON'));
 const priorJson=path.join(first.folder,'GeometryGraph/BasicRibbonGraph.json');
 fs.writeFileSync(priorJson,'{"projectOwned":true}');fs.writeFileSync(priorJson+'.meta','{"uuid":"old-json"}');
 installSplineExamples({projectPath:project,extensionRoot:root});
 assert.equal(fs.readFileSync(priorJson,'utf8'),'{"projectOwned":true}');
 assert.equal(fs.readFileSync(priorJson+'.meta','utf8'),'{"uuid":"old-json"}');
 assert(fs.existsSync(installedPath(first.folder,'ExampleGallery.ts')));
 assert(fs.readFileSync(installedPath(first.folder,'README.md'),'utf8')
     .includes('CocosSplinesExampleGalleryV2'));
 for(const [relative] of EXAMPLE_FILES){
     const target=installedPath(first.folder,...relative.split('/'));
     assert(fs.statSync(target).isFile(),relative);
     assert(!fs.existsSync(target+'.meta'), 'No extension UUIDs should be copied');
 }
 assert(fs.readFileSync(installedPath(first.folder,'Train/TrainControllerSetup.ts'),'utf8').includes('SplineTrainController'));
 for(const file of ['DynamicTrainExample.ts','DynamicTrainExample.md']){
  const rel='Train/'+file;
  assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 assert(JSON.parse(fs.readFileSync(path.join(root,'tests/tsconfig.docs-examples.json'),'utf8')).include.includes('../examples/installable/Train/DynamicTrainExample.ts'));
 assert(fs.readFileSync(installedPath(first.folder,'Train/DynamicTrainExample.md'),'utf8').includes('DT01–DT08 (NOT RUN)'));
 const dynamicPath=installedPath(first.folder,'Train/DynamicTrainExample.ts');
 const customDynamic=fs.readFileSync(dynamicPath,'utf8')+'\n// project-owned edit\n';
 fs.writeFileSync(dynamicPath,customDynamic);fs.writeFileSync(dynamicPath+'.meta','{"uuid":"dynamic-project-owned"}');
 assert.equal(installSplineExamples({projectPath:project,extensionRoot:root}).updated,0);
 assert.equal(fs.readFileSync(dynamicPath,'utf8'),customDynamic);
 assert.equal(fs.readFileSync(dynamicPath+'.meta','utf8'),'{"uuid":"dynamic-project-owned"}');
 require('./dynamic-train-example-v2.test.cjs');
 for(const file of ['NoiseRendererExample.ts','NoiseRendererExample.md']){
  const rel='Noise/'+file;
  assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 const noiseExample=installedPath(first.folder,'Noise/NoiseRendererExample.ts');
 const editedNoise=fs.readFileSync(noiseExample,'utf8')+'\n// project-owned noise edit\n';
 fs.writeFileSync(noiseExample,editedNoise);fs.writeFileSync(noiseExample+'.meta','{"uuid":"noise-project-owned"}');
 assert.equal(installSplineExamples({projectPath:project,extensionRoot:root}).updated,0);
 assert.equal(fs.readFileSync(noiseExample,'utf8'),editedNoise);
 assert.equal(fs.readFileSync(noiseExample+'.meta','utf8'),'{"uuid":"noise-project-owned"}');
 assert(JSON.parse(fs.readFileSync(path.join(root,'tests/tsconfig.docs-examples.json'),'utf8')).include.includes('../examples/installable/Noise/NoiseRendererExample.ts'));
 assert(fs.readFileSync(installedPath(first.folder,'Noise/NoiseRendererExample.md'),'utf8').includes('NR01–NR10 (NOT RUN)'));
 require('./noise-renderer-example-v2.test.cjs');
 for(const name of ['LengthMonitorExample.ts','PortableLengthMonitorV30.json','LengthMonitorSetup.md']){
  const rel='LengthMonitor/'+name;
  assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 const lengthExample=installedPath(first.folder,'LengthMonitor/LengthMonitorExample.ts');
 const editedLength=fs.readFileSync(lengthExample,'utf8')+'\n// project-owned length edit\n';
 fs.writeFileSync(lengthExample,editedLength);fs.writeFileSync(lengthExample+'.meta','{"uuid":"length-project-owned"}');
 assert.equal(installSplineExamples({projectPath:project,extensionRoot:root}).updated,0);
 assert.equal(fs.readFileSync(lengthExample,'utf8'),editedLength);
 assert.equal(fs.readFileSync(lengthExample+'.meta','utf8'),'{"uuid":"length-project-owned"}');
 assert(JSON.parse(fs.readFileSync(path.join(root,'tests/tsconfig.docs-examples.json'),'utf8')).include.includes('../examples/installable/LengthMonitor/LengthMonitorExample.ts'));
 require('./length-monitor-example-v2.test.cjs');
 for(const name of ["ProjectionTrackingExample.ts","PortableProjectionV31.json","ProjectionTrackingSetup.md"]){
  const rel='Projection/'+name;
  assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 const projectionExample=installedPath(first.folder,'Projection/ProjectionTrackingExample.ts');
 const editedProjection=fs.readFileSync(projectionExample,'utf8')+'\n// project-owned projection edit\n';
 fs.writeFileSync(projectionExample,editedProjection);fs.writeFileSync(projectionExample+'.meta','{"uuid":"projection-project-owned"}');
 assert.equal(installSplineExamples({projectPath:project,extensionRoot:root}).updated,0);
 assert.equal(fs.readFileSync(projectionExample,'utf8'),editedProjection);
 assert.equal(fs.readFileSync(projectionExample+'.meta','utf8'),'{"uuid":"projection-project-owned"}');
 assert(JSON.parse(fs.readFileSync(path.join(root,'tests/tsconfig.docs-examples.json'),'utf8')).include.includes('../examples/installable/Projection/ProjectionTrackingExample.ts'));
 require('./projection-tracking-example-v2.test.cjs');
 for(const name of ["LaneMappingExample.ts","PortableLaneMappingV32.json","LaneMappingSetup.md"]){
   const rel='Traffic/'+name;
   assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
   assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 assert(JSON.parse(fs.readFileSync(path.join(root,'tests/tsconfig.docs-examples.json'),'utf8')).include.includes('../examples/installable/Traffic/LaneMappingExample.ts'));
 const mappingPath=installedPath(first.folder,'Traffic/LaneMappingExample.ts'),editedMapping=fs.readFileSync(mappingPath,'utf8')+'\n// project-owned mapping edit\n';
 fs.writeFileSync(mappingPath,editedMapping);fs.writeFileSync(mappingPath+'.meta','{"uuid":"lane-project-owned"}');
 assert.equal(installSplineExamples({projectPath:project,extensionRoot:root}).updated,0);
 assert.equal(fs.readFileSync(mappingPath,'utf8'),editedMapping);
 assert.equal(fs.readFileSync(mappingPath+'.meta','utf8'),'{"uuid":"lane-project-owned"}');
 require('./lane-mapping-example-v2.test.cjs');
 assert(fs.readFileSync(installedPath(first.folder,'Route/RouteControllerSetup.ts'),'utf8').includes('SplineRouteController'));
 assert(fs.readFileSync(installedPath(first.folder,'Group/GroupControllerSetup.ts'),'utf8').includes('SplineGroupController'));
 assert(fs.readFileSync(installedPath(first.folder,'Speed/SpeedProfileSetup.ts'),'utf8').includes('SplineSpeedProfile'));
 assert(fs.readFileSync(installedPath(first.folder,'Traffic/LaneChangerSetup.ts'),'utf8').includes('SplineLaneChanger'));
 for(const name of ['RotatingProximityExample.ts','RotatingProximitySetup.md']){
   const rel='Traffic/'+name;
   assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
   assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 assert(fs.readFileSync(installedPath(first.folder,'Traffic/RotatingProximitySetup.md'),'utf8').includes('RC01–RC08 (NOT RUN)'));
 assert(fs.readFileSync(installedPath(first.folder,'Events/EventTrackSetup.ts'),'utf8').includes('SplineEventTrack'));
 assert(fs.readFileSync(installedPath(first.folder,'Population/PoolLifecycleSetup.ts'),'utf8').includes('onSplinePoolAcquire'));
 assert(fs.readFileSync(installedPath(first.folder,'Population/BatchControllerSetup.md'),'utf8').includes('SplinePopulationBatchController'));
 assert(fs.readFileSync(installedPath(first.folder,'Performance/NativeProfilingSetup.ts'),'utf8').includes('CocosSplinesNativeProfilingV2'));
 assert(fs.existsSync(installedPath(first.folder,'Performance/NativeFrameWindow.ts')));
 for(const name of ['NativeBroadphaseProbeMath.ts','NativeBroadphaseProbe.ts']){
  const rel='Performance/'+name;
  assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
  assert(JSON.parse(fs.readFileSync(path.join(root,'tests/tsconfig.docs-examples.json'),'utf8')).include.includes('../examples/installable/'+rel));
 }
 for(const file of ['NativeTrainProbeMath.ts','NativeTrainProbe.ts','TrainBenchmarkSetup.md']){
  const rel='Performance/'+file;
  assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 assert(fs.existsSync(installedPath(first.folder,'Performance/NativeGeometryProbeMath.ts')));
 assert(fs.existsSync(installedPath(first.folder,'Performance/NativeGeometryRebuildProbe.ts')));
 assert(fs.existsSync(installedPath(first.folder,'Performance/NativeLodChunkProbeMath.ts')));
 assert(fs.existsSync(installedPath(first.folder,'Performance/NativeLodChunkProbe.ts')));
 assert(fs.existsSync(installedPath(first.folder,'Performance/NATIVE_QA.md')));

 for(const file of ['NativePopulationProbeMath.ts','NativePopulationProbe.ts','PopulationBenchmarkEmpty.prefab','PopulationBenchmarkSetup.md']){
  const rel='Performance/'+file;
  assert(EXAMPLE_FILES.some(([target,source])=>target===groupedExamplePath(rel)&&source==='examples/installable/'+rel));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 const fixture=JSON.parse(fs.readFileSync(installedPath(first.folder,'Performance/PopulationBenchmarkEmpty.prefab'),'utf8'));
 assert.equal(fixture.length,3);
 assert.equal(fixture[0].__type__,'cc.Prefab');assert.deepEqual(fixture[0].data,{__id__:1});
 assert.equal(fixture[1].__type__,'cc.Node');assert.equal(fixture[1]._active,true);
 assert.deepEqual(fixture[1]._children,[]);assert.deepEqual(fixture[1]._components,[]);
 assert.deepEqual(fixture[1]._prefab,{__id__:2});
 assert.equal(fixture[2].__type__,'cc.PrefabInfo');assert.deepEqual(fixture[2].root,{__id__:1});assert.deepEqual(fixture[2].asset,{__id__:0});
 assert(!JSON.stringify(fixture).includes('__uuid__'));
 const installedProbe=fs.readFileSync(installedPath(first.folder,'Performance/NativePopulationProbe.ts'),'utf8');
 assert(installedProbe.includes('withPhysics=false')&&installedProbe.includes('populationPhysicsFixture'));
 const exConfig=JSON.parse(fs.readFileSync(path.join(root,'tests/tsconfig.docs-examples.json'),'utf8'));
 for(const f of ['NativePopulationProbe.ts','NativePopulationProbeMath.ts'])assert(exConfig.include.includes('../examples/installable/Performance/'+f));
 const prefabPath=installedPath(first.folder,'Performance/PopulationBenchmarkEmpty.prefab'),originalPrefab=fs.readFileSync(prefabPath,'utf8');
 fs.writeFileSync(prefabPath,originalPrefab+'\n ');
 fs.writeFileSync(prefabPath+'.meta','{"uuid":"project-owned-fixture"}');
 const repeatPopulation=installSplineExamples({projectPath:project,extensionRoot:root});
 assert.equal(repeatPopulation.installed,0);assert.equal(repeatPopulation.updated,0);
 assert.equal(fs.readFileSync(prefabPath,'utf8'),originalPrefab+'\n ');
 assert.equal(fs.readFileSync(prefabPath+'.meta','utf8'),'{"uuid":"project-owned-fixture"}');

 const adaptiveFolder='Topology/AdaptiveResample';
 for(const file of ["Straight17.json","CornerXY.json","ClosedRectangleXZ.json","DenseCurve3D.json","WorldCornerXY.json","AdaptiveResampleSetup.md"]){
  const rel=adaptiveFolder+'/'+file;
  assert(EXAMPLE_FILES.some(([target])=>target===groupedExamplePath(rel)));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 const adaptiveGuide=fs.readFileSync(installedPath(first.folder,adaptiveFolder,'AdaptiveResampleSetup.md'),'utf8');
 assert(adaptiveGuide.includes('AR01–AR10')&&adaptiveGuide.includes('NOT RUN'));
 const {parseSplineJSON}=require('../src/SplineJsonInterop');
 for(const file of ["Straight17.json","CornerXY.json","ClosedRectangleXZ.json","DenseCurve3D.json","WorldCornerXY.json"])assert(parseSplineJSON(fs.readFileSync(installedPath(first.folder,adaptiveFolder,file),'utf8')).knots.length>=2);
 for(const file of ["DiagnosticsLine10.json","DiagnosticsPopulationGraph.json","ExpectedGraphReport.csv","PopulationDiagnosticsSetup.md"]){
  const rel='Population/Diagnostics/'+file;
  assert(EXAMPLE_FILES.some(([target])=>target===groupedExamplePath(rel)));
  assert.deepEqual(fs.readFileSync(installedPath(first.folder,rel)),fs.readFileSync(path.join(root,'examples/installable',rel)));
 }
 const diagnosticLine=parseSplineJSON(fs.readFileSync(installedPath(first.folder,'Population/Diagnostics/DiagnosticsLine10.json'),'utf8'));
 assert.deepEqual(diagnosticLine.knots.map(k=>k.position),[[0,0,0],[10,0,0]]);
 const diagnosticGuide=fs.readFileSync(installedPath(first.folder,'Population/Diagnostics/PopulationDiagnosticsSetup.md'),'utf8');
 assert(diagnosticGuide.includes('PD01–PD10')&&diagnosticGuide.includes('NOT RUN'));
 assert(fs.existsSync(installedPath(first.folder,'GeometryGraph/NativeLodQaFixture.md')));
 assert(fs.existsSync(installedPath(first.folder,'GeometryGraph/NativePbrTextureQaFixture.md')));
 assert(fs.existsSync(installedPath(first.folder,'GeometryGraph/NativeLodCameraProbe.ts')));
 assert(fs.existsSync(installedPath(first.folder,'GeometryGraph/NativeLodProbeMath.ts')));
 const {parseGraph}=require('../dist/SplineGeometryGraphVisualModel');
 for(const file of ["BankingRoadGraph.json","TwistedExtrudeGraph.json","ClosedLoopTwistGraph.json"]){
  const rel='GeometryGraph/'+file;
  assert(EXAMPLE_FILES.some(([target])=>target===groupedExamplePath(rel)));
  const data=fs.readFileSync(installedPath(first.folder,rel),'utf8');
  assert.equal(data,fs.readFileSync(path.join(root,'examples/installable',rel),'utf8'));
  const transform=parseGraph(data).map.get('transform');
  assert(transform.frameRollKeys.length>=2);
 }
 assert(fs.existsSync(installedPath(first.folder,'GeometryGraph/RollCurveSetup.md')));
 for(const file of ["RollQaCoarseRibbon.json","RollQaAdaptiveRibbon.json","RollQaFrameExtrude.json","RollQaDifferentialExtrude.json","RollQaClosedExtrude.json","RollQaMirroredRibbon.json"]){
  const rel='GeometryGraph/RollQA/'+file;
  assert(EXAMPLE_FILES.some(([target])=>target===groupedExamplePath(rel)));
  assert.equal(fs.readFileSync(installedPath(first.folder,rel),'utf8'),fs.readFileSync(path.join(root,'examples/installable',rel),'utf8'));
  parseGraph(fs.readFileSync(installedPath(first.folder,rel),'utf8'));
 }
 assert(fs.existsSync(installedPath(first.folder,'GeometryGraph/RollQA/NativeRollQA.md')));
  for(const file of ["RollLodBankingRoad.json","RollLodTwistedExtrude.json","RollLodClosedLoop.json"]){
   const rel='GeometryGraph/RollLOD/'+file;
   assert(EXAMPLE_FILES.some(([target])=>target===groupedExamplePath(rel)));
   const data=fs.readFileSync(installedPath(first.folder,rel),'utf8');
   assert.equal(data,fs.readFileSync(path.join(root,'examples/installable',rel),'utf8'));
   assert.equal(parseGraph(data).map.get('transform').frameRollSampling,1);
  }
  assert(fs.existsSync(installedPath(first.folder,'GeometryGraph/RollLOD/RollLodSetup.md')));
  for(const f of ['NativeRollLodProbe.ts','NativeRollLodProbeMath.ts','NativeRollLodQA.md']){
   const rel='GeometryGraph/RollLOD/'+f;
   assert(EXAMPLE_FILES.some(([target])=>target===groupedExamplePath(rel)));
   assert.equal(fs.readFileSync(installedPath(first.folder,rel),'utf8'),fs.readFileSync(path.join(root,'examples/installable',rel),'utf8'));
  }
 for(const f of ["MixedBranch.json","AuthoredReduction.json","LinearProfile.json","SmoothstepProfile.json","StepProfile.json","ConcaveProfile.json","QuadUvProfile.json","ConvexA.json","ConvexB.json","ConcaveA.json","ConcaveB.json","QuadA.json","QuadB.json","CompatibilitySetup.md"]){
   const rel='GeometryGraph/RollLOD/Compatibility/'+f;
   assert(EXAMPLE_FILES.some(([target])=>target===groupedExamplePath(rel)));
   const bytes=fs.readFileSync(installedPath(first.folder,rel),'utf8');
   assert.equal(bytes,fs.readFileSync(path.join(root,'examples/installable',rel),'utf8'));
   if(f.endsWith('.json')&&JSON.parse(bytes).nodes)parseGraph(bytes);
  }
  const demo=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/BasicRibbonGraph.json'),'utf8'));
 assert.equal(demo.version,1);
 assert.equal(demo.output,'output');
 assert.deepEqual(demo.nodes.map(n=>n.type),
   ['spline','offset','width','ribbon','output']);
 for(const [file,type] of [['SpacingPopulationGraph','spacing'],['RandomPopulationGraph','random'],['JitterPopulationGraph','jitter'],['TransformPopulationGraph','rotation'],['SurfacePopulationGraph','surface'],['SurfaceDensityPopulationGraph','surface'],['SpatialDensityPopulationGraph','spatialDensity'],['TextureDensityPopulationGraph','textureDensity'],['TerrainDensityPopulationGraph','terrainDensity'],['MaterialDensityPopulationGraph','materialDensity'],['SharedOccupancyPopulationGraph','sharedOccupancy'],['AutoFootprintPopulationGraph','sharedOccupancy']]){
  const g=JSON.parse(fs.readFileSync(installedPath(first.folder,'Population/'+file+'.json'),'utf8'));
  assert(g.nodes.some(n=>n.type===type));
 }
 const readPreset=file=>JSON.parse(fs.readFileSync(installedPath(first.folder,'Population/'+file+'.json'),'utf8'));
 const fixedPreset=readPreset('SharedOccupancyPopulationGraph'),autoPreset=readPreset('AutoFootprintPopulationGraph');
 assert.deepEqual(fixedPreset.nodes.find(n=>n.type==='prefab').weights,[1]);
 assert.equal(fixedPreset.nodes.find(n=>n.type==='sharedOccupancy').autoFootprint,undefined);
 assert.deepEqual(autoPreset.nodes.find(n=>n.type==='prefab').weights,[1,3]);
 assert.equal(autoPreset.nodes.find(n=>n.type==='sharedOccupancy').autoFootprint,true);
 assert(fs.readFileSync(installedPath(first.folder,'Population/SharedOccupancyGraphSetup.md'),'utf8').includes('G01–G09'));
 assert(fs.readFileSync(installedPath(first.folder,'Population/PopulationGraphSetup.ts'),'utf8').includes('populationGraphAsset'));
 const populationGraph=JSON.parse(fs.readFileSync(installedPath(first.folder,'Population/BasicPopulationGraph.json'),'utf8'));
 assert.equal(populationGraph.version,1);assert.equal(populationGraph.nodes.find(n=>n.type==='prefab').weights.length,2);
 {
 const normalExample=installedPath(first.folder,'GeometryGraph');
 const normalGraph=JSON.parse(fs.readFileSync(installedPath(normalExample,'NormalBakeGraph.json'),'utf8'));
 assert.deepEqual(normalGraph.nodes.find(n=>n.type==='extrude').profileMaterials,{outer:0,startCap:1,endCap:2});
 const raw=JSON.parse(fs.readFileSync(installedPath(normalExample,'Profiles/NormalBakeSourceProfile.json'),'utf8'));
 const atlas=JSON.parse(fs.readFileSync(installedPath(normalExample,'Profiles/NormalBakeAtlasProfile.json'),'utf8'));
 assert.deepEqual(raw.points,atlas.points);assert.equal(raw.uv.atlasPacking,undefined);assert.equal(atlas.uv.atlasRotate,true);
 const pngBytes=fs.readFileSync(installedPath(normalExample,'Textures/NormalBakeAsymmetric.png'));
 assert(pngBytes.equals(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph/Textures/NormalBakeAsymmetric.png'))));
 const image=require('../dist/SplineGeometryTexturePngDecode').decodeSourcePng(pngBytes);
 assert.equal(image.width,64);assert.equal(image.height,64);
 assert.deepEqual([...image.pixels.slice(0,4)],[204,128,230,255]);
 assert.deepEqual([...image.pixels.slice(63*4,64*4)],[128,179,244,255]);
 assert.deepEqual([...image.pixels.slice(63*64*4,(63*64+1)*4)],[64,128,238,255]);
 assert.deepEqual([...image.pixels.slice(-4)],[128,38,218,255]);
 assert(fs.readFileSync(installedPath(normalExample,'NormalBakeSetup.md'),'utf8').includes('NB01–NB08'));
 }
 {
 const fixtures={"Textures/PbrBakeAlbedo.png":[[192,80,40,255],[50,160,80,255],[40,80,200,255],[220,185,75,255]],"Textures/PbrBakeOrm.png":[[64,32,224,255],[160,224,32,255],[224,96,160,255],[96,176,96,255]],"Textures/PbrBakeEmissive.png":[[180,20,10,255],[10,120,30,255],[20,40,160,255],[0,0,0,255]]};
 const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
 for(const [name,expected] of Object.entries(fixtures)){
  const bytes=fs.readFileSync(installedPath(first.folder,'GeometryGraph',name));
  assert(bytes.equals(fs.readFileSync(path.join(root,'examples/installable/GeometryGraph',name))));
  const image=decodeSourcePng(bytes);assert.equal(image.width,64);assert.equal(image.height,64);
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
   const i=(y*64+x)*4;assert.deepEqual([...image.pixels.slice(i,i+4)],expected[(y>=32?2:0)+(x>=32?1:0)]);
  }
 }
 assert(fs.readFileSync(installedPath(first.folder,'GeometryGraph/PbrBakeSetup.md'),'utf8').includes('PB01–PB06'));
 }
 {
 const folder=installedPath(first.folder,'GeometryGraph'),graph=JSON.parse(fs.readFileSync(installedPath(folder,'AdvancedPbrLodGraph.json'),'utf8'));
 assert.equal(graph.version,2);
 assert.deepEqual(graph.nodes.filter(n=>n.type==='spline').map(n=>n.slot),[0,1]);
 assert.deepEqual(graph.nodes.filter(n=>n.type==='output').map(n=>n.id),['outputRoad','outputPipe']);
 for(const n of graph.nodes.filter(n=>n.type==='extrude'))assert.deepEqual(n.profileMaterials,{outer:0,startCap:1,endCap:1});
 assert(fs.readFileSync(installedPath(folder,'AdvancedPbrLodSetup.md'),'utf8').includes('AP01–AP08'));
 for(const file of ['AdvancedPbrLodGraph.json','AdvancedPbrLodSetup.md'])
  assert.deepEqual(fs.readFileSync(installedPath(folder,file)),fs.readFileSync(path.join(root,'examples/installable/GeometryGraph',file)));
 }
 const mixed=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/MixedAlbedoGraph.json'),'utf8'));
 assert.deepEqual(mixed.nodes.find(n=>n.type==='extrude').profileMaterials,{outer:0,startCap:1,endCap:2});
 assert(fs.readFileSync(installedPath(first.folder,'GeometryGraph/TextureBakeSetup.md'),'utf8').includes('T01–T08'));
 const tube=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/BasicTubeGraph.json'),'utf8'));
 assert.equal(tube.version,1);
 assert.deepEqual(tube.nodes.map(n=>n.type),['spline','offset','width','tube','output']);
 assert.equal(tube.nodes.find(n=>n.type==='tube').radialSegments,16);
 for(const [file,type] of [['TransformPathGraph','transform'],['NoisePathGraph','noise']]){
  const graph=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/'+file+'.json'),'utf8'));
  assert(graph.nodes.some(n=>n.type===type));
 }
 const processing=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/PathProcessingGraph.json'),'utf8'));
 assert.deepEqual(processing.nodes.map(n=>n.type),['spline','reverse','clip','resample','tube','output']);
 const conform=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/ConformPathGraph.json'),'utf8'));
 assert(conform.nodes.some(n=>n.type==='conform'));
 const multiSpline=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/MultiSplineGraph.json'),'utf8'));
 assert.equal(multiSpline.version,2);
 assert.deepEqual(multiSpline.nodes.filter(n=>n.type==='spline').map(n=>n.slot??0),[0,1]);
 const mergePath=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/MergePathGraph.json'),'utf8'));
 assert.equal(mergePath.nodes.find(n=>n.type==='mergePath').pathInputB,'sourceB');
 const mergeMesh=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/MergeMeshGraph.json'),'utf8'));
 assert.equal(mergeMesh.nodes.find(n=>n.type==='mergeMesh').meshInputB,'tube');
 const keyedGraph=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/ProfileKeysGraph.json'),'utf8'));
 assert.equal(keyedGraph.nodes.find(n=>n.type==='extrude').profileKeys.length,3);
 const morphGraph=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/ProfileMorphGraph.json'),'utf8'));
 assert.equal(morphGraph.nodes.find(n=>n.type==='extrude').profileInterpolation,2);
 const contourMorph=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/ContourMorphGraph.json'),'utf8'));
 assert.equal(contourMorph.nodes.find(n=>n.type==='extrude').profileInterpolation,2);
 const materialGraph=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/ProfileMaterialsGraph.json'),'utf8'));
 assert.equal(materialGraph.nodes.find(n=>n.type==='extrude').profileMaterials.inner,1);
 const uvMorph=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/ProfileUVMorphGraph.json'),'utf8'));
 assert.equal(uvMorph.nodes.find(n=>n.type==='extrude').profileInterpolation,2);
 const uvProfiles=['UVMorphA','UVMorphB'].map(file=>JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/Profiles/'+file+'.json'),'utf8')));
 assert.deepEqual(uvProfiles[0].uv,uvProfiles[1].uv);
 for(const file of ['ContourMorphA','ContourMorphB']){
  const p=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/Profiles/'+file+'.json'),'utf8'));
  assert.equal(p.holes.length,1);assert.equal(p.outerContours.length,1);assert.equal(p.outerHoles[0].length,1);
 }
 for(const file of ['KeySquareProfile','KeyWideProfile']){
  const p=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/Profiles/'+file+'.json'),'utf8'));
  assert.equal(p.points.length,4);
 }
 const extrude=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/BasicProfileExtrudeGraph.json'),'utf8'));
 assert.equal(extrude.version,1);
 assert.deepEqual(extrude.nodes.map(n=>n.type),
   ['spline','offset','width','extrude','output']);
 assert.equal(extrude.nodes.find(n=>n.type==='extrude').profileShape,2);
 const taperGraph=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/TaperWidthExtrudeGraph.json'),'utf8'));
 assert.equal(taperGraph.version,1);
 assert.deepEqual(taperGraph.nodes.map(n=>n.type),
  ['spline','width','extrude','output']);
 const taperWidth=taperGraph.nodes.find(n=>n.type==='width');
 assert.equal(taperWidth.midMultiplier,.35);
 assert.equal(taperWidth.endMultiplier,1);
 assert.equal(taperWidth.taperMode,1);
 assert.equal(taperGraph.nodes.find(n=>n.type==='extrude').profileSlot,0);
 const authored=JSON.parse(fs.readFileSync(
  installedPath(first.folder,'GeometryGraph/AuthoredProfileExtrudeGraph.json'),'utf8'));
 assert.equal(authored.version,2);
 assert.deepEqual(authored.nodes.filter(n=>n.type==='extrude').map(n=>n.profileSlot),
  [0,1]);
 const islandsGraph=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/UVIslandExtrudeGraph.json'),'utf8'));
 assert.equal(islandsGraph.version,1);
 assert.equal(islandsGraph.nodes.find(n=>n.type==='extrude').profileSlot,0);
 for(const [filename,mode] of [
  ['UVEdgeIslandProfile',1],['UVQuadIslandProfile',2],['UVWorldSpaceProfile',1],
 ]){
  const asset=JSON.parse(fs.readFileSync(installedPath(first.folder,
   'GeometryGraph/Profiles/'+filename+'.json'),'utf8'));
  assert.equal(asset.version,1);
  assert.equal(asset.uv.sideIslandMode,mode);
  assert.equal(asset.points.length,4);
  if(filename==='UVWorldSpaceProfile'){
   assert.equal(asset.uv.uWorldSpace,true);
   assert.equal(asset.uv.uMetersPerRepeat,1.5);
  }
 }
 const atlasProfile=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/UVAtlasProfile.json'),'utf8'));
 assert.equal(atlasProfile.version,1);
 assert.equal(atlasProfile.uv.sideIslandMode,2);
 assert.equal(atlasProfile.uv.atlasPacking,true);
 assert.equal(atlasProfile.uv.atlasPadding,.06);
 const triangles=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/UVTriangleUnwrapProfile.json'),'utf8'));
 assert.equal(triangles.format,'cocos-splines/profile');
 assert.equal(triangles.uv.sideIslandMode,2);
 assert.equal(triangles.uv.triangleUnwrap,true);
 assert.equal(triangles.uv.atlasPacking,true);
 assert.equal(triangles.uv.atlasPadding,.06);
 const advancedAtlas=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/UVAdvancedAtlasProfile.json'),'utf8'));
 assert.equal(advancedAtlas.uv.atlasRotate,true);
 assert.deepEqual(advancedAtlas.uv.atlasPixelPadding,{resolution:1024,pixels:4});
 const hollowProfile=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/HollowProfile.json'),'utf8'));
 assert.equal(hollowProfile.holes.length,2);
 assert.equal(hollowProfile.points.length,4);
 const multiProfile=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/MultiContourProfile.json'),'utf8'));
 assert.equal(multiProfile.outerContours.length,2);
 const multiHollow=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/MultiHollowProfile.json'),'utf8'));
 assert.equal(multiHollow.holes.length,1);
 assert.deepEqual(multiHollow.outerHoles.map(list=>list.length),[1,1]);
 const priority=JSON.parse(fs.readFileSync(installedPath(first.folder,'GeometryGraph/Profiles/UVAtlasPriorityProfile.json'),'utf8'));
 assert.deepEqual(priority.uv.atlasPriority,{outer:2,inner:.5,cap:1});
 const uvExample=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/UVSeamProfile.json'),'utf8'));
 assert.equal(uvExample.format,'cocos-splines/profile');
 assert.equal(uvExample.uv.seamEdge,2);
 assert.deepEqual(uvExample.uv.edgeWeights,[1,2,1,1]);
 assert.equal(uvExample.uv.edgeWeights.length,uvExample.points.length);
 const metricExample=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/UVMetricProfile.json'),'utf8'));
 assert.equal(metricExample.format,'cocos-splines/profile');
 assert.equal(metricExample.version,1);
 assert.equal(metricExample.uv.seamEdge,2);
 assert.deepEqual(metricExample.uv.edgeWeights,[1,2,1,1]);
 assert.equal(metricExample.uv.uMetersPerRepeat,1.5);
 assert.equal(metricExample.uv.edgeWeights.length,metricExample.points.length);
 const taperExample=JSON.parse(fs.readFileSync(installedPath(first.folder,
  'GeometryGraph/Profiles/UVTaperProfile.json'),'utf8'));
 assert.equal(taperExample.uv.uFollowFrameScale,true);
 assert.equal(taperExample.uv.uMetersPerRepeat,1.5);
 assert.equal(taperExample.uv.edgeWeights.length,taperExample.points.length);
 for(const file of ['LProfile','OctagonProfile']){
  const source=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/Profiles/'+file+'.json'),'utf8'));
  assert.equal(source.format,'cocos-splines/profile');
  assert.equal(source.version,1);
  assert(source.points.length>=3&&source.points.length<=16);
 }
 const deform=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/BasicMeshDeformGraph.json'),'utf8'));
 assert.equal(deform.version,1);
 assert.deepEqual(deform.nodes.map(n=>n.type),
   ['spline','offset','width','meshDeform','output']);
 assert.equal(deform.nodes.find(n=>n.type==='meshDeform').repeats,4);
 const multi=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/MultiOutputRoadTubeGraph.json'),'utf8'));
 assert.equal(multi.version,2);
 assert.equal(multi.output,'outputRoad');
 assert.deepEqual(multi.nodes.filter(n=>n.type==='output').map(n=>n.id),
   ['outputRoad','outputPipe']);
 assert.deepEqual(multi.nodes.filter(n=>['ribbon','tube'].includes(n.type)).map(n=>n.type),
   ['ribbon','tube']);
 const imported=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/ImportedMeshDeformGraph.json'),'utf8'));
 assert.equal(imported.version,1);
 assert.equal(imported.nodes.find(n=>n.type==='meshDeform').meshInput,'meshAsset');
 assert.equal(imported.nodes.find(n=>n.type==='meshAsset').id,'meshAsset');
 const dual=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/DualMeshAxisGraph.json'),'utf8'));
 assert.equal(dual.version,2);
 assert.deepEqual(dual.nodes.filter(n=>n.type==='meshAsset').map(n=>n.slot),[0,1]);
 assert.deepEqual(dual.nodes.filter(n=>n.type==='meshDeform').map(n=>n.axis),[0,1]);
 assert.deepEqual(dual.nodes.filter(n=>n.type==='output').map(n=>n.id),
   ['outputA','outputB']);
 const trim=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/SourceLengthTrimGraph.json'),'utf8'));
 assert.equal(trim.version,1);
 const trimNode=trim.nodes.find(n=>n.type==='meshDeform');
 assert.equal(trimNode.repeatLayout,1);
 assert.equal(trimNode.tileLength,0);
 assert.equal(trimNode.uvMode,0);
 assert.equal(trimNode.meshInput,'meshAsset');
 const submeshGraph=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/SubMeshSelectionGraph.json'),'utf8'));
 assert.equal(submeshGraph.version,2);
 assert.deepEqual(submeshGraph.nodes.filter(n=>n.type==='meshAsset').map(n=>n.slot),[0,1]);
 assert.deepEqual(submeshGraph.nodes.filter(n=>n.type==='output').map(n=>n.id),
   ['outputA','outputB']);
 const allOutputs=JSON.parse(fs.readFileSync(
   installedPath(first.folder,'GeometryGraph/MultiMaterialOutputsGraph.json'),'utf8'));
 assert.equal(allOutputs.version,2);
 assert.equal(allOutputs.output,'outputRoad');
 assert.deepEqual(allOutputs.nodes.filter(n=>n.type==='output')
   .map(n=>n.id).sort(),['outputExtrude','outputRoad','outputTube']);
 assert.deepEqual(allOutputs.nodes.filter(n=>
   ['ribbon','tube','extrude'].includes(n.type)).map(n=>n.type),
   ['ribbon','tube','extrude']);
 const custom=installedPath(first.folder,'ExampleGallery.ts');
 fs.appendFileSync(custom,'\n// USER MODIFICATION PRESERVED\n');
 const userPbr=installedPath(first.folder,'GeometryGraph/Textures/PbrBakeAlbedo.png');
 fs.appendFileSync(userPbr,'user edit');const userBytes=fs.readFileSync(userPbr);
 fs.writeFileSync(userPbr+'.meta','user UUID');
 const second=installSplineExamples({projectPath:project,extensionRoot:root});
 assert.deepEqual(fs.readFileSync(userPbr),userBytes);assert.equal(fs.readFileSync(userPbr+'.meta','utf8'),'user UUID');
 assert.equal(second.installed,0);
 assert.equal(second.skipped,EXAMPLE_FILES.length);
 assert(fs.readFileSync(custom,'utf8').includes('USER MODIFICATION PRESERVED'));
 // Partial re-install only restores missing files, never rewrites user changes.
 fs.unlinkSync(installedPath(first.folder,'Road/RoadUvSetup.ts'));
 const third=installSplineExamples({projectPath:project,extensionRoot:root});
 assert.equal(third.installed,1);
 assert.equal(third.skipped,EXAMPLE_FILES.length-1);
 assert(fs.readFileSync(custom,'utf8').includes('USER MODIFICATION PRESERVED'));
 // Upgrade ONLY an unchanged legacy gallery, retaining Creator's .meta
 // UUID for serialized Scene components. Never replace a user-edited file.
 const galleryProject=path.join(temp,'Pristine Gallery Project');
 const galleryAssets=path.join(galleryProject,'assets');
 const galleryFolder=path.join(galleryAssets,EXAMPLE_FOLDER);
 fs.mkdirSync(galleryFolder,{recursive:true});
 const legacy=fs.readFileSync(path.join(root,
  'tests/fixtures/ExampleGallery-v2-legacy.ts'));
 const legacyPath=path.join(galleryFolder,'ExampleGallery.ts');
 fs.writeFileSync(legacyPath,legacy);
 const galleryMeta='{"ver":"4.0.24","uuid":"existing-scene-script-uuid"}';
 fs.writeFileSync(legacyPath+'.meta',galleryMeta);
 const upgraded=installSplineExamples({projectPath:galleryProject,extensionRoot:root});
 assert.equal(upgraded.updated,1,'Pristine legacy gallery should be upgraded');
 assert.deepEqual(upgraded.updatedFiles,['ExampleGallery.ts']);
 assert.equal(upgraded.installed,EXAMPLE_FILES.length-1);
 assert.equal(upgraded.skipped,0);
 assert.equal(fs.readFileSync(legacyPath+'.meta','utf8'),galleryMeta);
 const upgradedSource=fs.readFileSync(legacyPath,'utf8');
 assert(upgradedSource.includes('GeometryGraphUVAtlas=13'));
 assert(upgradedSource.includes('GeometryGraphTriangleUV=14'));
 const idempotent=installSplineExamples({projectPath:galleryProject,extensionRoot:root});
 assert.equal(idempotent.updated,0);
 assert.equal(idempotent.installed,0);
 assert.equal(idempotent.skipped,EXAMPLE_FILES.length);
 fs.writeFileSync(legacyPath,Buffer.concat([legacy,Buffer.from('\n// USER CODE\n')]));
 const customized=installSplineExamples({projectPath:galleryProject,extensionRoot:root});
 assert.equal(customized.updated,0);
 assert.equal(customized.skipped,EXAMPLE_FILES.length);
 assert(fs.readFileSync(legacyPath,'utf8').includes('// USER CODE'));
 assert.equal(fs.readFileSync(legacyPath+'.meta','utf8'),galleryMeta);
 // A clean 14-mode Gallery from the immediately preceding build is also
 // eligible for safe upgrade without losing the component's existing UUID.
 const rollLodProject=path.join(temp,'Previous Roll QA Gallery Project');
 const rollLodFolder=path.join(rollLodProject,'assets',EXAMPLE_FOLDER);
 fs.mkdirSync(rollLodFolder,{recursive:true});
 const rollLodPath=path.join(rollLodFolder,'ExampleGallery.ts');
 const oldRollQa=fs.readFileSync(path.join(root,'tests/fixtures/ExampleGallery-v2-roll-qa.ts'));
 fs.writeFileSync(rollLodPath,oldRollQa);fs.writeFileSync(rollLodPath+'.meta',galleryMeta);
 assert.equal(installSplineExamples({projectPath:rollLodProject,extensionRoot:root}).updated,1);
 assert(fs.readFileSync(rollLodPath,'utf8').includes('GeometryGraphLodClosedLoop=26'));
 assert.equal(fs.readFileSync(rollLodPath+'.meta','utf8'),galleryMeta);
 assert.equal(installSplineExamples({projectPath:rollLodProject,extensionRoot:root}).updated,0);
 fs.writeFileSync(rollLodPath,Buffer.concat([oldRollQa,Buffer.from('\n// user customized\n')]));
 assert.equal(installSplineExamples({projectPath:rollLodProject,extensionRoot:root}).updated,0);
 assert(fs.readFileSync(rollLodPath,'utf8').includes('// user customized'));
 const compatibilityProject=path.join(temp,'Previous 27-mode Roll LOD Gallery');
 const compatibilityFolder=path.join(compatibilityProject,'assets',EXAMPLE_FOLDER);
 fs.mkdirSync(compatibilityFolder,{recursive:true});
 const compatibilityPath=path.join(compatibilityFolder,'ExampleGallery.ts');
 const oldRollLod=fs.readFileSync(path.join(root,'tests/fixtures/ExampleGallery-v2-roll-lod.ts'));
 fs.writeFileSync(compatibilityPath,oldRollLod);fs.writeFileSync(compatibilityPath+'.meta',galleryMeta);
 assert.equal(installSplineExamples({projectPath:compatibilityProject,extensionRoot:root}).updated,1);
 assert(fs.readFileSync(compatibilityPath,'utf8').includes('GeometryGraphLodQuadUv=33'));
 assert.equal(fs.readFileSync(compatibilityPath+'.meta','utf8'),galleryMeta);
 assert.equal(installSplineExamples({projectPath:compatibilityProject,extensionRoot:root}).updated,0);
 fs.writeFileSync(compatibilityPath,Buffer.concat([oldRollLod,Buffer.from('\n// user customized\n')]));
 assert.equal(installSplineExamples({projectPath:compatibilityProject,extensionRoot:root}).updated,0);
 assert(fs.readFileSync(compatibilityPath,'utf8').includes('// user customized'));
 const priorProject=path.join(temp,'Previous UV Atlas Gallery Project');
 const priorFolder=path.join(priorProject,'assets',EXAMPLE_FOLDER);
 fs.mkdirSync(priorFolder,{recursive:true});
 const previousPath=path.join(priorFolder,'ExampleGallery.ts');
 const previous=fs.readFileSync(path.join(root,
  'tests/fixtures/ExampleGallery-v2-uv-atlas.ts'));
 fs.writeFileSync(previousPath,previous);
 fs.writeFileSync(previousPath+'.meta',galleryMeta);
 const previousResult=installSplineExamples({projectPath:priorProject,extensionRoot:root});
 assert.equal(previousResult.updated,1);
 assert.equal(fs.readFileSync(previousPath+'.meta','utf8'),galleryMeta);
 assert(fs.readFileSync(previousPath,'utf8').includes('GeometryGraphTriangleUV=14'));
 assert.equal(installSplineExamples({projectPath:priorProject,extensionRoot:root}).updated,0);
 fs.writeFileSync(previousPath,Buffer.concat([previous,Buffer.from('\n// project edit\n')]));
 const untouched=installSplineExamples({projectPath:priorProject,extensionRoot:root});
 assert.equal(untouched.updated,0);
 assert(fs.readFileSync(previousPath,'utf8').includes('project edit'));
 // Cocos 3.8.8 reported undefined type metadata for the four Boolean
 // fields in the original Train scripts. Upgrade only exact legacy bytes.
 const trainProject=path.join(temp,'Legacy Train Project');
 const trainFolder=path.join(trainProject,'assets',EXAMPLE_FOLDER,'Train');
 fs.mkdirSync(trainFolder,{recursive:true});
 const scripts={
  'TrainSingleSpline.ts':['wrapClosed'],
  'TrainRouteConsist.ts':['backwards','loopRoute','playOnStart'],
 };
 const originalTrains={};
 for(const [name,fields] of Object.entries(scripts)){
  const current=fs.readFileSync(path.join(root,'docs/examples',name),'utf8');
  assert.match(current,/import \{ _decorator, CCBoolean,/);
  assert(!current.includes('@property()'));
  for(const field of fields)
   assert(current.includes('@property({ type: CCBoolean }) '+field+': boolean = '));
  const old=current.replace(' _decorator, CCBoolean,',' _decorator,')
   .replace(/@property\(\{ type: CCBoolean \}\) (\w+): boolean = /g,'@property() $1 = ');
  originalTrains[name]=old;
  fs.writeFileSync(path.join(trainFolder,name),old);
  fs.writeFileSync(path.join(trainFolder,name+'.meta'),galleryMeta);
 }
 const trainUpgrade=installSplineExamples({projectPath:trainProject,extensionRoot:root});
 assert.equal(trainUpgrade.updated,2);
 assert.deepEqual(trainUpgrade.updatedFiles,['Train/TrainSingleSpline.ts','Train/TrainRouteConsist.ts']);
 for(const name of Object.keys(scripts)){
  assert.equal(fs.readFileSync(path.join(trainFolder,name),'utf8'),
   fs.readFileSync(path.join(root,'docs/examples',name),'utf8'));
  assert.equal(fs.readFileSync(path.join(trainFolder,name+'.meta'),'utf8'),galleryMeta);
 }
 assert.equal(installSplineExamples({projectPath:trainProject,extensionRoot:root}).updated,0);
 // Modified scripts must never be overwritten, even if their decorators are old.
 for(const name of Object.keys(scripts))
  fs.writeFileSync(path.join(trainFolder,name),originalTrains[name]+'\n// user customization\n');
 assert.equal(installSplineExamples({projectPath:trainProject,extensionRoot:root}).updated,0);
 for(const name of Object.keys(scripts)){
  assert(fs.readFileSync(path.join(trainFolder,name),'utf8').includes('// user customization'));
  assert.equal(fs.readFileSync(path.join(trainFolder,name+'.meta'),'utf8'),galleryMeta);
 }
 // Directories must never be allowed to escape via symlinks.
 fs.rmSync(installedPath(first.folder,'Train'),{recursive:true,force:true});
 const outside=path.join(temp,'outside');fs.mkdirSync(outside);
 fs.symlinkSync(outside,installedPath(first.folder,'Train'),'dir');
 assert.throws(()=>installSplineExamples({projectPath:project,extensionRoot:root}),
   /real directory|Unsafe/);
 assert.equal(fs.readdirSync(outside).length,0);
 fs.unlinkSync(installedPath(first.folder,'Train'));
 fs.symlinkSync(outside,installedPath(first.folder,'README.md')+'.evil');
 // Even the Assets root must be a normal project directory.
 const unsafe=path.join(temp,'Unsafe Project');
 fs.mkdirSync(unsafe);
 fs.symlinkSync(assets,path.join(unsafe,'assets'),'dir');
 assert.throws(()=>installSplineExamples({projectPath:unsafe,extensionRoot:root}),
   /real directory/);
 assert.throws(()=>installSplineExamples({projectPath:'relative-path',extensionRoot:root}),
   /project path/);
 const empty=path.join(temp,'Empty Project');fs.mkdirSync(empty);
 assert.throws(()=>installSplineExamples({projectPath:empty,extensionRoot:root}),
   /ENOENT/);
 assert.equal(fs.existsSync(path.join(empty,'assets')),false);
 // Main-menu dispatch must install into the ACTIVE Editor.Project.path only.
 const other=path.join(temp,'Another Project');
 fs.mkdirSync(path.join(other,'assets'),{recursive:true});
 const messages=[];
 global.Editor={
   Project:{path:other},
   Selection:{getSelected:()=>[]},
   Message:{
     send(...args){messages.push(args);},
     request:async()=>{throw Error('Unexpected scene mutation during installation');},
   },
 };
 const {methods}=require('../dist/main.js');
 (async()=>{
   const result=await methods.installExamples();
   assert(result.ok,result.message);
   assert.equal(result.installed,EXAMPLE_FILES.length);
   assert.equal(result.updated,0);
   assert.deepEqual(messages,[['asset-db','refresh-asset','db://assets']]);
   const again=await methods.installExamples();
   assert(again.ok&&!again.installed);
   assert.equal(messages.length,2);
   assert(fs.existsSync(path.join(other,'assets',EXAMPLE_FOLDER,'ExampleGallery.ts')));
   const manifest=require('../package.json').contributions;
   assert.deepEqual(manifest.messages['install-examples'].methods,['installExamples']);
   assert(manifest.menu.some(m=>m.label==='Install Examples'&&m.message==='install-examples'));
   console.log('INSTALL EXAMPLES PASS: menu, content, safe copy, re-install, non-overwrite, symlink/path checks, asset refresh.');
 })().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
}catch(error){fs.rmSync(temp,{recursive:true,force:true});throw error;}
