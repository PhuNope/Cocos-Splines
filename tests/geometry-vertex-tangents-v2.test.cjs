'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'vertex-tangents-'));
try{
 cp.execFileSync('tsc',['-p',root+'/tsconfig.runtime.json','--noEmit','false','--outDir',temp],{stdio:'pipe'});
 const {generateGraphTangents,validateGraphTangents,captureGraphNormalFrames}=require(temp+'/Core/SplineGeometryTangents.js');
 const {partitionGraphGeometry}=require(temp+'/Core/SplineGraphChunkMath.js');
 const {unwrapProfileUvTriangles}=require(temp+'/Core/SplineUvAtlas.js');
 const g={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),
  uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2],bands:0,ringCount:0};
 const near=(a,b)=>{assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert(Math.abs(a[i]-b[i])<1e-9,JSON.stringify([a,b]));};
 const repeated=(v,n=4)=>Array(n).fill(v).flat();
 near(generateGraphTangents(g),repeated([1,0,0,1]));
 near(generateGraphTangents({...g,uvs:[0,1,0,0,1,1,1,0]}),repeated([0,1,0,1]));
 near(generateGraphTangents({...g,uvs:[1,0,0,0,1,1,0,1]}),repeated([-1,0,0,-1]));
 near(generateGraphTangents({...g,indices:[2,1,0,2,3,1]}),generateGraphTangents(g));
 const skew={...g,uvs:[0,0,1,0,0,1,2,2]};
 const original=generateGraphTangents(skew),copy=JSON.parse(JSON.stringify(skew));
 unwrapProfileUvTriangles(copy);
 const source=generateGraphTangents(copy,'source'),dest=generateGraphTangents(copy);
 near(source,skew.indices.flatMap(i=>original.slice(i*4,i*4+4)));
 assert.notDeepEqual(source,dest,'Per-face destination tangents must not replace shared source tangents.');
 assert.deepEqual(copy.sourceVertexIds,[0,1,2,1,3,2]);
 const frames=captureGraphNormalFrames(copy);
 assert.deepEqual(frames.sourceTangents,source.map(Math.fround));
 assert.deepEqual(frames.tangents,dest.map(Math.fround));
 const identityFrames=captureGraphNormalFrames(g);
 assert.deepEqual(identityFrames.sourceTangents,identityFrames.tangents);
 assert.notEqual(identityFrames.sourceTangents,identityFrames.tangents);
 const repeatedUnwrap=JSON.parse(JSON.stringify(copy));
 unwrapProfileUvTriangles(repeatedUnwrap);near(generateGraphTangents(repeatedUnwrap,'source'),source);
 const before=JSON.stringify(copy);generateGraphTangents(copy,'source');assert.equal(JSON.stringify(copy),before);
 assert.throws(()=>generateGraphTangents({...copy,sourceVertexIds:[0,0,2,1,3,2]},'source'),/mismatched/);
 assert.throws(()=>generateGraphTangents({...copy,sourceVertexIds:Array(6)},'source'),/adjacency/);
 assert.throws(()=>generateGraphTangents({...g,uvs:[0,0,1,0,0,1,0,0]}),/Mixed tangent handedness/);
 assert.throws(()=>generateGraphTangents({...g,positions:Array(12).fill(0)}),/position triangle/);
 assert.throws(()=>generateGraphTangents({...g,uvs:Array(8).fill(0)}),/UV triangle/);
 assert.throws(()=>generateGraphTangents({...g,normals:Array(12).fill(0)}),/vertex normal/);
 assert.throws(()=>generateGraphTangents({...g,indices:[0,1,2]}),/Unreferenced/);
 // A skewed indexed strip straddles a spatial partition; shared border
 // tangent is the full-output average, not the per-leaf average.
 const strip={positions:[],normals:[],uvs:[],indices:[],bands:0,ringCount:0};
 for(let i=0;i<=300;i++){
  strip.positions.push(i,0,0,i,1,0);strip.normals.push(0,0,1,0,0,1);
  // V oscillation changes the U derivative on adjacent spans.
  strip.uvs.push(i,(i%2)*.2,i+(i%2)*.35,1+(i%2)*.2);
  if(i){const a=2*(i-1),b=2*i;strip.indices.push(a,b,a+1,b,b+1,a+1);}
 }
 const complete=generateGraphTangents(strip);
 const prepared={...strip,tangents:complete},serialized=JSON.stringify(prepared);
 const leaves=partitionGraphGeometry(prepared,256);
 assert.equal(leaves.length,3);
 let shared=0,different=0;const seen=new Map();
 for(const leaf of leaves){
  assert.equal(validateGraphTangents(leaf),leaf.tangents);
  const recomputed=generateGraphTangents(leaf);
  for(let i=0;i<leaf.positions.length/3;i++){
   const original=leaf.positions[i*3]*2+leaf.positions[i*3+1];
   near(leaf.tangents.slice(i*4,i*4+4),complete.slice(original*4,original*4+4));
   const key=original,tuple=leaf.tangents.slice(i*4,i*4+4);
   if(seen.has(key)){shared++;near(seen.get(key),tuple);}else seen.set(key,tuple);
   if(tuple.some((v,k)=>Math.abs(v-recomputed[i*4+k])>1e-6))different++;
  }
 }
 assert(shared>0);assert(different>0);
 assert.equal(JSON.stringify(prepared),serialized);
 assert.throws(()=>partitionGraphGeometry({...prepared,tangents:complete.slice(4)},256),/tangent stream/);
 assert.throws(()=>validateGraphTangents({...prepared,tangents:complete.map((v,i)=>i===3?0:v)}),/signed XYZW/);
 assert(partitionGraphGeometry(strip,256).every(g=>g.tangents===undefined));
 // Evaluate the real installable normal bake recipe.
 {
 const recipe=root+'/examples/installable/GeometryGraph/';
 const readJson=name=>JSON.parse(fs.readFileSync(recipe+name,'utf8'));
 const {compileGeometryGraph,GeometryGraphRunner}=require(temp+'/Core/SplineGeometryGraph.js');
 const {parseGraphProfileAsset}=require(temp+'/Core/SplineProfileExtrudeMath.js');
 const {buildBakedTexture}=require(root+'/dist/SplineGeometryTexturePng.js');
 const {decodeSourcePng}=require(root+'/dist/SplineGeometryTexturePngDecode.js');
 const rawProfile=parseGraphProfileAsset(readJson('Profiles/NormalBakeSourceProfile.json'));
 const atlasProfile=parseGraphProfileAsset(readJson('Profiles/NormalBakeAtlasProfile.json'));
 const plan=compileGeometryGraph(readJson('NormalBakeGraph.json'));
 const v=(x,y,z)=>({x,y,z});
 const frames=Array.from({length:9},(_,i)=>({position:v(0,0,3*i/8),forward:v(0,0,1),right:v(1,0,0),up:v(0,1,0),distance:3*i/8,widthFactor:1}));
 const context=p=>({frames,closed:false,revision:'normal-fixture',profileSources:[p.points],profileUVs:[p.uv],profileRevisions:[JSON.stringify(p)]});
 const runner=new GeometryGraphRunner(),rawMesh=runner.evaluate(plan,context(rawProfile)),packedMesh=runner.evaluate(plan,context(atlasProfile));
 assert.deepEqual(rawMesh.positions,packedMesh.positions);assert.deepEqual(rawMesh.normals,packedMesh.normals);
 assert.deepEqual(rawMesh.indices,packedMesh.indices);assert.deepEqual(rawMesh.triangleMaterialSlots,packedMesh.triangleMaterialSlots);
 assert.deepEqual(packedMesh.sourceUvs,rawMesh.sourceUvs??rawMesh.uvs);
 assert.notDeepEqual(rawMesh.uvs,packedMesh.uvs);
 const pair=captureGraphNormalFrames(packedMesh);
 const image=decodeSourcePng(fs.readFileSync(recipe+'Textures/NormalBakeAsymmetric.png'));
 const map=slot=>({slot,width:image.width,height:image.height,pixels:image.pixels,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace:'linear',uvTransform:[1,-1,0,1]});
 const output={outputId:'output',geometry:packedMesh,sourceTangents:pair.sourceTangents,destinationTangents:pair.tangents,
  normalSlots:[{slot:0,normalStrength:.5,normalMap:map(0)},{slot:1,normalStrength:2,normalMap:map(1)},{slot:2}]};
 const beforeBake=JSON.stringify(packedMesh);
 const baked=buildBakedTexture({outputs:[output]},{outputId:'output',resolution:1024,mode:'vertexNormal',gutterPixels:4});
 assert.equal(baked.report.basis,'indexed-vertex');assert.equal(baked.report.sourcePixels,8192);
 assert.equal(baked.report.texturedSlots,2);assert.equal(baked.report.constantSlots,1);
 assert(baked.report.coveredPixels>0&&baked.report.paddedPixels>0);
 assert.equal(JSON.stringify(packedMesh),beforeBake);
 const decoded=decodeSourcePng(baked.content);assert.equal(decoded.width,1024);assert.equal(decoded.height,1024);
 // PBR example reuses exactly the evaluated geometry and installed PNGs.
 const {buildPbrTextureSet}=require(root+'/dist/SplineGeometryTexturePng.js');
 const {buildPbrGlb}=require(root+'/dist/SplineGeometryMeshBake.js');
 const readMap=(filename,slot,colorSpace)=>{const img=decodeSourcePng(fs.readFileSync(recipe+'Textures/'+filename));
  return {slot,width:img.width,height:img.height,pixels:img.pixels,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace,uvTransform:[1,-1,0,1]};};
 const srgb=n=>Math.round(255*(n<=.0031308?12.92*n:1.055*Math.pow(n,1/2.4)-.055));
 const colorSlot=(slot,rgb)=>({slot,rgba:[...rgb.map(srgb),255]});
 const pbr={...output,
  albedo:{albedoSlots:[colorSlot(1,[.25,.5,.75]),colorSlot(2,[.15,.3,.6])],
   sourceTextureSlots:[{...readMap('PbrBakeAlbedo.png',0,'srgb'),linearTint:[.8,.7,.9]}]},
  emissive:{albedoSlots:[colorSlot(1,[0,0,0]),colorSlot(2,[0,0,0])],
   sourceTextureSlots:[{...readMap('PbrBakeEmissive.png',0,'srgb'),linearTint:[.5,.75,1],filterEncoded:true}]},
  ormSlots:[{slot:0,occlusionStrength:.6,roughness:.7,metallic:.8,pbrMap:readMap('PbrBakeOrm.png',0,'linear')},
   {slot:1,occlusionStrength:.8,roughness:.4,metallic:.25,pbrMap:readMap('PbrBakeOrm.png',1,'linear')},
   {slot:2,occlusionStrength:1,roughness:.9,metallic:.1}]};
 const snap={outputs:[pbr]},beforePbr=JSON.stringify(snap);
 const opts={outputId:'output',resolution:1024,gutterPixels:4};
 const creator=buildPbrTextureSet(snap,{...opts,mode:'pbrAtlas'});
 const material=buildPbrTextureSet(snap,{...opts,mode:'pbrAtlasMaterial'});
 const gltf=buildPbrTextureSet(snap,{...opts,mode:'pbrGltfAtlas'});
 const embedded=buildPbrGlb(snap,{...opts,mode:'pbrGlb'});
 assert.deepEqual(creator.files.map(f=>f.report.sourcePixels),[4096,8192,8192,4096]);
 assert.deepEqual(creator.files.map(f=>f.report.texturedSlots),[1,2,2,1]);
 assert.deepEqual(creator.files.map(f=>f.report.constantSlots),[2,1,1,2]);
 assert.deepEqual(creator.files.map(f=>f.content),material.files.map(f=>f.content));
 assert.deepEqual(creator.files[1].content,baked.content);
 for(const set of [creator,gltf]){
  const pixels=set.files.map(f=>decodeSourcePng(f.content).pixels);
  for(let i=3;i<pixels[0].length;i+=4)for(let k=1;k<4;k++)assert.equal(pixels[k][i],pixels[0][i]);
 }
 const bytes=embedded.content,at=20+bytes.readUInt32LE(12),model=JSON.parse(bytes.subarray(20,at).toString('utf8')),bin=bytes.subarray(at+8);
 assert.equal(model.materials.length,3);assert.equal(model.images.length,4);assert.equal(model.textures.length,4);
 for(let i=0;i<4;i++){
  const view=model.bufferViews[model.images[i].bufferView];
  assert.deepEqual(bin.subarray(view.byteOffset,view.byteOffset+view.byteLength),gltf.files[i].content);
 }
 assert.equal(embedded.report.tangentVertices,packedMesh.positions.length/3);
 assert.equal(JSON.stringify(snap),beforePbr);
 // Real profile graph LODs: each geometry has independently packed UVs,
 // and captures fresh normal frames before baking its own four PNGs.
 const {reduceGraphLodSource,supportsGraphLod}=require(temp+'/Core/SplineGraphLodMath.js');
 const {buildAllPbrGlb}=require(root+'/dist/SplineGeometryMeshBake.js');
 assert(supportsGraphLod(plan.nodes));assert(!supportsGraphLod([{type:'conform'}]));
 const source={frames,closed:false,revision:'normal-fixture'};
 let previous=packedMesh.indices.length;
 const hashes=new Set(),packageLevels=[{lodLevel:0,outputs:[pbr]}],individual=[];
 for(const level of [1,2]){
  const reduced=reduceGraphLodSource(source,level);
  assert.equal(reduced.frames.length,level===1?5:3);
  assert.equal(reduced.frames[0],frames[0]);assert.equal(reduced.frames.at(-1),frames.at(-1));
  const mesh=new GeometryGraphRunner().evaluate(plan,{...context(atlasProfile),...reduced});
  assert(mesh.indices.length<previous);previous=mesh.indices.length;
  assert.deepEqual([...new Set(mesh.triangleMaterialSlots)].sort(),[0,1,2]);
  const tangentPair=captureGraphNormalFrames(mesh);
  const o={...pbr,geometry:mesh,sourceTangents:tangentPair.sourceTangents,destinationTangents:tangentPair.tangents};
  packageLevels.push({lodLevel:level,outputs:[{outputId:o.outputId,geometry:mesh,sourceTangents:o.sourceTangents,destinationTangents:o.destinationTangents}]});
  const lodSnap={outputs:[o],lodLevel:level},lodBefore=JSON.stringify(lodSnap);
  const lodOpts={...opts,resolution:512,mode:'pbrGlb',lodLevel:level,optimize:true};
  const result=buildPbrGlb(lodSnap,lodOpts);individual.push(result.content);
  const separate=buildPbrTextureSet(lodSnap,{...opts,resolution:512,mode:'pbrGltfAtlas'});
  const data=result.content,end=20+data.readUInt32LE(12),m=JSON.parse(data.subarray(20,end).toString('utf8')),b=data.subarray(end+8);
  assert.equal(result.report.lodLevel,level);assert.equal(result.report.atlasPolicy,'per-lod');
  assert.equal(m.extras.cocosSplinesBake.lodLevel,level);
  assert.equal(result.report.triangles,mesh.indices.length/3);
  for(let i=0;i<4;i++){const v=m.bufferViews[m.images[i].bufferView];assert.deepEqual(b.subarray(v.byteOffset,v.byteOffset+v.byteLength),separate.files[i].content);}
  hashes.add(separate.files[1].content.toString('base64'));
  assert.deepEqual(buildAllPbrGlb(lodSnap,{...lodOpts,mode:'pbrGlbAll'}).content,result.content);
  assert.equal(JSON.stringify(lodSnap),lodBefore);
 }
 const {buildPbrLodPackage}=require(root+'/dist/SplineGeometryMeshBake.js');
 const packageSnapshot={levels:packageLevels},packageBefore=JSON.stringify(packageSnapshot);
 const packageOpts={...opts,resolution:512,mode:'pbrGlb',lodPack:true,optimize:true};
 const pack=buildPbrLodPackage(packageSnapshot,packageOpts);
 assert.deepEqual(pack.files.map(f=>f.lodLevel),[0,1,2]);
 const {unsealLodGlb}=require(root+'/dist/SplinePbrLodProvenance.js');
 assert.deepEqual(pack.files.slice(1).map(f=>unsealLodGlb(f.content,f.lodLevel)),individual);
 assert.deepEqual(unsealLodGlb(pack.files[0].content,0),buildPbrGlb(snap,{...opts,resolution:512,mode:'pbrGlb',optimize:true}).content);
 assert.equal(pack.report.fileBytes,pack.files.reduce((n,f)=>n+f.content.length,0));
 assert.deepEqual(pack.report.levels.map(l=>l.lodLevel),[0,1,2]);
 assert.equal(JSON.stringify(packageSnapshot),packageBefore);
 assert.equal(hashes.size,2,'Different packed LODs must have independent normal maps.');
 assert.equal(JSON.stringify(snap),beforePbr);
 // Advanced installed graph: two separate sampled spline slots, two
 // material groups each, independent atlases and actual spatial chunks.
 const advanced=compileGeometryGraph(readJson('AdvancedPbrLodGraph.json'));
 assert(supportsGraphLod(advanced.nodes));
 const longSource=x=>({frames:Array.from({length:33},(_,i)=>({position:v(x,0,12*i/32),forward:v(0,0,1),right:v(1,0,0),up:v(0,1,0),distance:12*i/32,widthFactor:1})),closed:false,revision:'advanced:'+x});
 const sources=[longSource(0),longSource(4)],outputIds=['outputRoad','outputPipe'];
 const advLevels=[0,1,2].map(lodLevel=>{
  const reduced=sources.map(s=>reduceGraphLodSource(s,lodLevel));
  const meshes=new GeometryGraphRunner().evaluateOutputs(advanced,{...context(atlasProfile),...reduced[0],splineSources:reduced});
  const outputs=outputIds.map(outputId=>{
   const geometry=meshes[outputId],t=captureGraphNormalFrames(geometry);
   assert.deepEqual([...new Set(geometry.triangleMaterialSlots)].sort(),[0,1]);
   assert.equal(geometry.indices.length/3,[260,132,68][lodLevel]);
   return {outputId,geometry,sourceTangents:t.sourceTangents,destinationTangents:t.tangents};
  });
  return {lodLevel,outputs};
 });
 const road={...advLevels[0].outputs[0],
  albedo:{albedoSlots:pbr.albedo.albedoSlots.filter(s=>s.slot===1),sourceTextureSlots:pbr.albedo.sourceTextureSlots},
  emissive:{albedoSlots:pbr.emissive.albedoSlots.filter(s=>s.slot===1),sourceTextureSlots:pbr.emissive.sourceTextureSlots},
  ormSlots:pbr.ormSlots.slice(0,2),normalSlots:pbr.normalSlots.slice(0,2)};
 const pipe={...advLevels[0].outputs[1],
  albedo:{albedoSlots:[colorSlot(0,[.15,.3,.6]),colorSlot(1,[.8,.2,.1])],sourceTextureSlots:[]},
  emissive:{albedoSlots:[colorSlot(0,[0,0,0]),colorSlot(1,[0,0,0])],sourceTextureSlots:[]},
  ormSlots:[{slot:0,occlusionStrength:1,roughness:.9,metallic:.1},{slot:1,occlusionStrength:1,roughness:.2,metallic:.9}],normalSlots:[{slot:0},{slot:1}]};
 advLevels[0].outputs=[road,pipe];
 const advSnap={levels:advLevels},advBefore=JSON.stringify(advSnap);
 const advOpts={outputId:'outputRoad',resolution:1024,gutterPixels:4,mode:'pbrGlbAll',chunkTriangles:256,optimize:true,lodPack:true};
 const advPack=buildPbrLodPackage(advSnap,advOpts);
 const {writeNewPbrLodPackage}=require(root+'/dist/SplineGeometryMeshBake.js');
 const {readLodPackage}=require(root+'/dist/SplinePbrLodGroup.js');
 const {lodPack,chunkTriangles,...single}=advOpts;
 const full=buildAllPbrGlb({outputs:[road,pipe]},{...single,optimize:false});
 assert.deepEqual(advPack.report.levels.map(l=>l.triangles),[520,264,136]);
 assert(advPack.report.levels[0].meshCount>=4);
 assert.deepEqual(advPack.report.levels.slice(1).map(l=>l.meshCount),[2,2]);
 const parse=b=>{const end=20+b.readUInt32LE(12);return {model:JSON.parse(b.subarray(20,end).toString('utf8')),bin:b.subarray(end+8)};};
 const imageBytes=(p,i)=>{const v=p.model.bufferViews[p.model.images[i].bufferView];return p.bin.subarray(v.byteOffset,v.byteOffset+v.byteLength);};
 const fullModel=parse(full.content);
 for(const f of advPack.files){
  const data=parse(f.content);
  assert.equal(f.report.textureCount,8);assert.equal(data.model.materials.length,4);
  assert.deepEqual(data.model.materials.map(m=>m.normalTexture.index),[1,1,5,5]);
  assert.deepEqual(data.model.materials.map(m=>m.occlusionTexture.index),[2,2,6,6]);
  assert.notDeepEqual(imageBytes(data,0),imageBytes(data,4));
  if(f.lodLevel===0)for(let i=0;i<8;i++)assert.deepEqual(imageBytes(data,i),imageBytes(fullModel,i));
 }
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'advanced-pbr-'));
 try{
  const file=path.join(folder,'Advanced_LOD0.glb');
  writeNewPbrLodPackage(file,folder,advPack.files);
  const read=readLodPackage(file,folder);
  assert.deepEqual(read.files.map(f=>f.triangles),[520,264,136]);
  assert.deepEqual(read.files.map(f=>f.outputIds),Array(3).fill(outputIds));
 }finally{fs.rmSync(folder,{recursive:true,force:true});}
 assert.equal(JSON.stringify(advSnap),advBefore);
 console.log('ADVANCED PBR LOD EXAMPLE: actual two-slot graph, four groups, 520/264/136 triangles, chunk/atlas parity and native package reader.');
 console.log('PBR LOD: real profile geometry, reduced samples, independent tangent/PNG and embedded GLB parity.');
 console.log('PBR BAKE EXAMPLE: real packed graph, four source maps, Creator/material/glTF atlas parity and embedded GLB.');
 console.log('NORMAL BAKE EXAMPLE: actual profile graph, tangent frames and PNG bake.');
 }
 console.log('VERTEX TANGENTS V2 PASS: indexed averaging, mirrored seam, source adjacency and degenerate guards.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
