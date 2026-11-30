'use strict';
/** Exact CPU dry-run. The authoritative encoder and loader own validation
 * and budgets; this facade discards bytes and returns diagnostics only. */
const {validateTextureOptions,buildPbrTextureSet}=require('./SplineGeometryTexturePng');
const {buildPbrGlb,buildAllPbrGlb,buildPbrLodPackage}=require('./SplineGeometryMeshBake');
const {loadPbrOutputSlots}=require('./SplineGeometryTextureAssetSource');
const {createLodSourceProof}=require('./SplinePbrLodProvenance');
const MODES=Object.freeze(['pbrAtlas','pbrGltfAtlas','pbrAtlasMaterial','pbrAtlasAssign','pbrGlb','pbrGlbAll']);
function validatePbrOptions(options){
 const s=validateTextureOptions(options);
 if(!MODES.includes(s.mode))throw Error('Select a PBR export mode to validate.');
 return s;
}
function summarizeAtlas(a,resolution){
 return {outputId:a.outputId,coveredPixels:a.coveredPixels,paddedPixels:a.paddedPixels,
  transparentPixels:resolution*resolution-a.coveredPixels-a.paddedPixels,
  emptyTriangles:a.channels[0].emptyTriangles,triangles:a.channels[0].triangles,
  materialPixels:a.channels[0].materialPixels.slice(),rasterWork:a.channels[0].rasterWork,
  sourcePixels:a.channels.reduce((n,c)=>n+(c.sourcePixels??0),0),fileBytes:a.fileBytes,
  channels:a.channels.map(c=>({channel:c.channel,texturedSlots:c.texturedSlots??0,constantSlots:c.constantSlots??0,sourcePixels:c.sourcePixels??0,fileBytes:c.fileBytes}))};
}
function validateLoadedPbrExport(snapshot,options){
 const s=validatePbrOptions(options),embedded=s.mode==='pbrGlb'||s.mode==='pbrGlbAll';
 let raw;
 if(s.lodPack)raw=buildPbrLodPackage(snapshot,s).report;
 else if(s.mode==='pbrGlbAll')raw=buildAllPbrGlb(snapshot,s).report;
 else if(s.mode==='pbrGlb')raw=buildPbrGlb(snapshot,s).report;
 else raw=buildPbrTextureSet(snapshot,s).report;
 const levels=(s.lodPack?raw.levels:[raw]).map(r=>{
  const atlases=(embedded?(r.textureReports??[r.textureReport]):[r]).map(a=>summarizeAtlas(a,s.resolution));
  return {lodLevel:r.lodLevel??0,triangles:embedded?r.triangles:atlases.reduce((n,a)=>n+a.triangles,0),
   ...(embedded?{vertices:r.vertices,beforeVertices:r.beforeVertices,meshCount:r.meshCount,removedVertices:r.removedVertices,materialCount:r.materialCount,geometryBytes:r.geometryBytes}:{}),
   textureCount:atlases.length*4,fileBytes:r.fileBytes,atlases};
 });
 const warnings=[];
 for(const l of levels)for(const a of l.atlases){
  if(a.emptyTriangles)warnings.push('LOD'+l.lodLevel+' / '+a.outputId+': '+a.emptyTriangles+' triangle(s) cover no texel centers at selected resolution.');
 }
 warnings.push('CPU validation only: overlap detection is sampled at selected resolution; native importer/GPU shading is not certified.');
 if(s.mode==='pbrAtlasMaterial'||s.mode==='pbrAtlasAssign')warnings.push('Material creation/import and native Scene assignment cannot be certified by dry-run; PNG bytes only.');
 return {mode:s.mode,resolution:s.resolution,gutterPixels:s.gutterPixels,textureTarget:embedded||s.mode==='pbrGltfAtlas'?'gltf':'creator',
  fileBytes:raw.fileBytes,fileCount:s.lodPack?3:embedded?1:4,levels,warnings,validated:'cpu-encode',writes:0,
  ...(s.lodPack?{packageId:raw.packageId,payloadDigests:raw.payloadDigests,...(raw.source?{source:raw.source}:{})}:{})};
}
/** Capture once, decode once, run the exact selected encoder. Return stage
 * on first failure. Adapter supplies read-only Scene/AssetDB operations. */
async function validatePbrExport(options,adapter){
 let stage='options';
 try{
  const s=validatePbrOptions(options);
  const all=s.mode==='pbrGlbAll';
  adapter.assertCurrent();
  stage='capture';
  const assignment=s.mode==='pbrAtlasAssign'?await adapter.prepareAssignment(s.outputId):null;
  adapter.assertCurrent();
  const snapshot=await adapter.capture(s);
  adapter.assertCurrent();
  const base=s.lodPack?snapshot?.levels?.[0]?.outputs:snapshot?.outputs;
  if(!Array.isArray(base)||base.length<1||base.length>4||(!all&&(base.length!==1||base[0]?.outputId!==s.outputId)))
   throw Error('Invalid PBR output snapshot.');
  if(assignment&&adapter.geometryDigest(base[0].geometry)!==assignment.geometryDigest)throw Error('Geometry changed during assignment preflight.');
  stage='source-images';
  const outputs=await loadPbrOutputSlots(base,adapter.loader);
  adapter.assertCurrent();
  stage='cpu-encode';
  const loaded=s.lodPack?{levels:[{lodLevel:0,outputs},...snapshot.levels.slice(1)],
   ...(snapshot.sourceIdentity?{sourceProof:createLodSourceProof(snapshot,outputs,s)}:{})}:{outputs,lodLevel:snapshot.lodLevel};
  const report=validateLoadedPbrExport(loaded,s);
  adapter.assertCurrent();
  return {ok:true,report};
 }catch(error){return {ok:false,stage,error:String(error?.message||error)};}
}
module.exports={MODES,validatePbrOptions,validateLoadedPbrExport,validatePbrExport};
