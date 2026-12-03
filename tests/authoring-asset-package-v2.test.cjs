'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {normalizeReference,scanSerializedReferences,collectAssetPackage,writeAssetPackage}=require('../src/SplineAuthoringAssetPackage');
const uuid='12345678-1234-4123-8123-123456789abc',dep='22222222-2222-4222-8222-222222222222',missing='33333333-3333-4333-8333-333333333333';
assert.equal(normalizeReference(uuid),uuid);
assert.equal(normalizeReference('00AAAAAAAAAAAAAAAAAAAA'),'00000000-0000-0000-0000-000000000000');
assert.equal(normalizeReference('00000AAAAAAAAAAAAAAAAAA'),'00000000-0000-0000-0000-000000000000');
assert.equal(normalizeReference('bad'),null);
const {scanTerrainReferences}=require('../src/SplineAuthoringAssetPackage'),terrainFixture=require('./fixtures/terrain-binary-fixture.cjs');
const compact='00AAAAAAAAAAAAAAAAAAAA';
for(let version=1;version<=8;version++){
 const bytes=terrainFixture(version,[{detail:uuid,normal:dep},{detail:compact,normal:dep}],32);
 const terrain=scanTerrainReferences(bytes);assert.equal(terrain.version,version);assert(terrain.supported);
 assert.deepEqual(terrain.refs,version<3?[]:version===3?[uuid,normalizeReference(compact)]:[uuid,dep,normalizeReference(compact)]);
}
assert.deepEqual(scanTerrainReferences(terrainFixture(0)).refs,[]);
assert.equal(scanTerrainReferences(terrainFixture(9)).supported,false);
assert.equal(scanTerrainReferences(Buffer.from([1,2])).supported,false);
assert.deepEqual(scanTerrainReferences(terrainFixture(8,[{detail:'bad'}])).unknown,['"bad"']);
const validTerrain=terrainFixture(8,[{detail:uuid,normal:dep}]);
assert.throws(()=>scanTerrainReferences(validTerrain.subarray(0,-1)),/Malformed Terrain/);
const negativeTerrain=Buffer.from(validTerrain);negativeTerrain.writeInt32LE(-1,24);assert.throws(()=>scanTerrainReferences(negativeTerrain),/height count/);
const hugeTerrain=Buffer.from(validTerrain);hugeTerrain.writeInt32LE(0x7fffffff,24);assert.throws(()=>scanTerrainReferences(hugeTerrain),/height count/);
assert.throws(()=>scanTerrainReferences(Buffer.concat([validTerrain,Buffer.from([1])])),/trailing data/);
const {scanGltfExternalResources}=require('../src/SplineAuthoringAssetPackage');
const gltf=(extra={})=>Buffer.from(JSON.stringify({asset:{version:'2.0'},...extra}));
const modelPath='assets/models/model.gltf';
assert.deepEqual(scanGltfExternalResources(gltf({buffers:[{uri:'mesh.bin',byteLength:4},{uri:'./mesh.bin',byteLength:8}],images:[{uri:'../textures/a%20b.png'},{uri:'data:image/png;base64,AA=='},{bufferView:0}]}),modelPath),[
 {path:'assets/models/mesh.bin',kind:'buffer',minBytes:8},{path:'assets/textures/a b.png',kind:'image',minBytes:1}
]);
for(const uri of ['https://example.org/a.png','//host/a.png','file:///a.png','/a.png','C:/a.png','../../outside.png','%2e%2e/a.png','a%2fb.png','a%5cb.png','a.png?x','a.png#x','a%00.png','a%2520b.png','bad%','CON.png','a.js']){
 assert.throws(()=>scanGltfExternalResources(gltf({images:[{uri}]}),modelPath),undefined,uri);
}
assert.throws(()=>scanGltfExternalResources(gltf({asset:{version:'1.0'}}),modelPath),/Unsupported glTF/);
assert.throws(()=>scanGltfExternalResources(gltf({buffers:[{uri:'mesh.bin',byteLength:-1}]}),modelPath),/byteLength/);
assert.throws(()=>scanGltfExternalResources(gltf({buffers:[{byteLength:4}]}),modelPath),/Missing glTF/);
assert.throws(()=>scanGltfExternalResources(gltf({images:Array(513).fill({uri:'a.png'})}),modelPath),/resource table/);
// GLB fixture uses independent chunk construction with JSON space padding.
const {scanGlbExternalResources}=require('../src/SplineAuthoringAssetPackage');
function glbChunk(type,data,pad=0){
 const length=(data.length+3)&~3,header=Buffer.alloc(8),body=Buffer.alloc(length,pad);
 header.writeUInt32LE(length,0);header.writeUInt32LE(type,4);data.copy(body);
 return Buffer.concat([header,body]);
}
function glbContainer(chunks){
 const header=Buffer.alloc(12);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);
 header.writeUInt32LE(12+chunks.reduce((sum,c)=>sum+c.length,0),8);
 return Buffer.concat([header,...chunks]);
}
const jsonChunk=doc=>glbChunk(0x4e4f534a,gltf(doc),0x20);
const binChunk=bytes=>glbChunk(0x004e4942,bytes);
const glb=(doc,bin=null)=>glbContainer([jsonChunk(doc),...(bin===null?[]:[binChunk(bin)])]);
const glbPath='assets/models/model.glb';
const glbDoc={buffers:[{byteLength:5},{uri:'mesh.bin',byteLength:8}],images:[{uri:'../textures/a%20b.png'},{bufferView:0}],extras:{fixture:true}};
assert.deepEqual(scanGlbExternalResources(glb(glbDoc,Buffer.alloc(5)),glbPath),[
 {path:'assets/models/mesh.bin',kind:'buffer',minBytes:8},{path:'assets/textures/a b.png',kind:'image',minBytes:1}
]);
assert.deepEqual(scanGlbExternalResources(glb({buffers:[{byteLength:4}]},Buffer.alloc(4)),glbPath),[]);
assert.deepEqual(scanGlbExternalResources(glb({images:[{uri:'data:image/png;base64,AA=='}]}),glbPath),[]);
assert.deepEqual(scanGlbExternalResources(glbContainer([jsonChunk({}),glbChunk(0x12345678,Buffer.alloc(4))]),glbPath),[]);
for(const doc of [{buffers:[{byteLength:5}]},{buffers:[{byteLength:0}]},{images:[{uri:'../../escape.png'}]},{images:[{uri:'https://example.org/a.png'}]}])assert.throws(()=>scanGlbExternalResources(glb(doc),glbPath));
assert.throws(()=>scanGlbExternalResources(glb({buffers:[{byteLength:9}]},Buffer.alloc(4)),glbPath),/BIN chunk/);
assert.throws(()=>scanGlbExternalResources(glb({buffers:[{byteLength:1}]},Buffer.alloc(8)),glbPath),/BIN chunk/);
assert.throws(()=>scanGlbExternalResources(glb({},Buffer.alloc(4)),glbPath),/no corresponding/);
assert.throws(()=>scanGlbExternalResources(glb({buffers:[{uri:'mesh.bin',byteLength:4},{byteLength:4}]},Buffer.alloc(4)),glbPath),/Missing glTF buffer/);
assert.throws(()=>scanGlbExternalResources(glbContainer([binChunk(Buffer.alloc(4)),jsonChunk({})]),glbPath),/JSON must be/);
assert.throws(()=>scanGlbExternalResources(glbContainer([jsonChunk({}),jsonChunk({})]),glbPath),/JSON chunk/);
assert.throws(()=>scanGlbExternalResources(glbContainer([jsonChunk({}),binChunk(Buffer.alloc(4)),binChunk(Buffer.alloc(4))]),glbPath),/BIN chunk/);
const validGlb=glb(glbDoc,Buffer.alloc(5));
for(const [offset,value] of [[0,0],[4,1],[8,validGlb.length+4],[12,3],[12,0xfffffffc]]){
 const bad=Buffer.from(validGlb);bad.writeUInt32LE(value,offset);assert.throws(()=>scanGlbExternalResources(bad,glbPath),/GLB/);
}
assert.throws(()=>scanGlbExternalResources(validGlb.subarray(0,-1),glbPath),/GLB/);
const {scanFbxAsciiResources}=require('../src/SplineAuthoringAssetPackage');
const fbx=body=>Buffer.from('; FBX 7.4.0 project file\n'+body);
const fbxPath='assets/models/model.fbx';
const fbxBody=[
 'Objects: {',
 '  ; Texture: 99, "fake" { RelativeFilename: "bad.png" }',
 '  Texture: 1, "Texture::A", "" {',
 '    FileName: "C:\\source\\a b.png"',
 '    RelativeFilename: "..\\textures\\a b.png"',
 '    Properties70: { P: "RelativeFilename", "KString", "", "", "ignored.png" }',
 '  }',
 '  Video: 2, "Video::A", "Clip" { RelativeFileName: "../textures/a b.png" }',
 '  Geometry: 3, "Geometry::A", "Mesh" { FileName: "ignored.png" Vertices: *3 { a: 0,1,2 } }',
 '}',
 'Other: { Texture: 4, "ignore" { RelativeFilename: "ignored.png" } }'
].join('\n');
assert.deepEqual(scanFbxAsciiResources(fbx(fbxBody),fbxPath),{supported:true,resources:[{path:'assets/textures/a b.png',kind:'fbx-media',minBytes:1}],embedded:false});
assert.deepEqual(scanFbxAsciiResources(Buffer.from('opaque'),fbxPath),{supported:false,resources:[],embedded:false});
assert.equal(scanFbxAsciiResources(fbx('Objects: { Video: 1 { Content: , "AA==" } }'),fbxPath).embedded,true);
for(const value of ['C:\\a.png','\\\\server\\a.png','/a.png','../../escape.png','a.png?x','a.png#x','CON.png','a.exe','http://example.org/a.png']){
 assert.throws(()=>scanFbxAsciiResources(fbx('Objects: { Texture: 1 { FileName: "'+value+'" } }'),fbxPath));
}
assert.throws(()=>scanFbxAsciiResources(fbx('Objects: { Video: 1 { RelativeFilename: "a.png" RelativeFilename: "b.png" } }'),fbxPath),/Conflicting/);
assert.throws(()=>scanFbxAsciiResources(fbx('Objects: { Texture: 1 { FileName: "a.png" }'),fbxPath),/unclosed/);
assert.throws(()=>scanFbxAsciiResources(fbx('Objects: { Texture: 1 { FileName: 123 } }'),fbxPath),/Invalid FBX media filename/);
assert.throws(()=>scanFbxAsciiResources(fbx('Objects: { Texture: 1 { FileName: "unterminated } }'),fbxPath),/Malformed/);
const {scanFbxBinaryResources,scanFbxResources}=require('../src/SplineAuthoringAssetPackage');
const {binaryFbx,str:fbxString,raw:fbxRaw}=require('./fixtures/fbx-binary-fixture.cjs');
const fbField=(name,value)=>({name,props:[fbxString(value)]});
const binaryRoots=[
 {name:'Objects',children:[
  {name:'Texture',children:[fbField('FileName','C:\\export\\a b.png'),fbField('RelativeFilename','..\\textures\\a b.png'),{name:'Properties70',children:[fbField('RelativeFilename','ignored.png')]}]},
  {name:'Video',children:[fbField('RelativeFileName','../textures/a b.png'),{name:'Content',props:[fbxRaw(Buffer.from([1,2,3]))]}]},
  {name:'Geometry',children:[fbField('FileName','ignored.png')]}
 ]},
 {name:'Other',children:[{name:'Texture',children:[fbField('Filename','ignored.png')]}]}
];
const expectedBinary={supported:true,resources:[{path:'assets/textures/a b.png',kind:'fbx-media',minBytes:1}],embedded:true};
for(const version of [7100,7400,7500,7700]){
 const bytes=binaryFbx(version,binaryRoots);
 assert.deepEqual(scanFbxBinaryResources(bytes,fbxPath),expectedBinary);
 assert.deepEqual(scanFbxResources(bytes,fbxPath),expectedBinary);
 const bad=Buffer.from(bytes);
 if(version>=7500)bad.writeBigUInt64LE(2n**63n,27);else bad.writeUInt32LE(bytes.length+1,27);
 assert.throws(()=>scanFbxBinaryResources(bad,fbxPath),/FBX binary/);
 const short=bytes.subarray(0,bytes.length-30);assert.throws(()=>scanFbxBinaryResources(short,fbxPath),/FBX binary/);
}
assert.equal(scanFbxBinaryResources(binaryFbx(7800,binaryRoots),fbxPath).supported,false);
assert.equal(scanFbxBinaryResources(Buffer.from('opaque'),fbxPath).supported,false);
assert.throws(()=>scanFbxBinaryResources(binaryFbx(7400,[{name:'Objects',children:[{name:'Video',children:[fbField('FileName','../../outside.png')]}]}]),fbxPath),/path/i);
assert.throws(()=>scanFbxBinaryResources(binaryFbx(7500,[{name:'Objects',children:[{name:'Texture',children:[{name:'FileName',props:[fbxRaw(Buffer.from('a.png'))]}]}]}]),fbxPath),/filename property/);
assert.throws(()=>scanFbxBinaryResources(binaryFbx(7400,[{name:'Objects',children:[{name:'Texture',children:[fbField('RelativeFilename','a.png'),fbField('RelativeFilename','b.png')]}]}]),fbxPath),/Conflicting/);
assert.deepEqual(scanFbxResources(fbx(fbxBody),fbxPath),scanFbxAsciiResources(fbx(fbxBody),fbxPath));
const {id:fbxId}=require('./fixtures/fbx-binary-fixture.cjs');
const embeddedPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const textureId=9007199254740993n,videoId=9007199254740995n;
const embeddedPath='../textures/a b.png';
function linkedFbx(version,{payload=embeddedPng,videoPath=embeddedPath,edge=true,duplicate=false,extra=false,secondEdge=false}={}){
 const texture={name:'Texture',props:[fbxId(textureId),fbxString('Texture::A'),fbxString('')],children:[fbField('RelativeFilename',embeddedPath)]};
 const video={name:'Video',props:[fbxId(videoId),fbxString('Video::A'),fbxString('Clip')],children:[fbField('RelativeFilename',videoPath),{name:'Content',props:[fbxRaw(payload)]}]};
 const objects=[texture,video];
 if(duplicate)objects.push({name:'Geometry',props:[fbxId(videoId)]});
 if(extra)objects.push({name:'Texture',props:[fbxId(99)],children:[fbField('FileName',embeddedPath)]});
 const links=edge?[{name:'C',props:[fbxString('OO'),fbxId(videoId),fbxId(textureId)]}]:[];
 if(secondEdge)links.push({name:'C',props:[fbxString('OO'),fbxId(99),fbxId(textureId)]});
 return binaryFbx(version,[{name:'Connections',children:links},{name:'Objects',children:objects}]);
}
for(const version of [7400,7500]){
 assert.deepEqual(scanFbxResources(linkedFbx(version),fbxPath),{supported:true,resources:[],embedded:true,resolvedEmbedded:1});
 for(const options of [{payload:Buffer.alloc(0)},{payload:Buffer.from([1,2,3])},{edge:false},{duplicate:true},{extra:true},{secondEdge:true},{videoPath:'../textures/other.png'}]){
   const scan=scanFbxResources(linkedFbx(version,options),fbxPath);
   assert(scan.resources.some(r=>r.path==='assets/textures/a b.png'));assert.equal(scan.resolvedEmbedded,undefined);
 }
}
function linkedAsciiFbx({payload=embeddedPng.toString('base64'),videoPath=embeddedPath,edge=true,duplicate=false,extra=false,secondEdge=false,split=false,duplicateContent=false,unknownEdge=false}={}){
 const p=split?'"'+payload.slice(0,32)+'",\n "'+payload.slice(32)+'"':'"'+payload+'"';
 const links=edge?' C: "OO",'+videoId+','+textureId+'\n':'';
 return fbx('Connections: {\n'+links+(secondEdge?' C: "OO",99,'+textureId+'\n':'')+(unknownEdge?' C: "OP",99,'+textureId+',"x"\n':'')+'}\nObjects: {\n Texture: '+textureId+', "Texture::A", "" {\n RelativeFilename: "'+embeddedPath+'"\n }\n Video: '+videoId+', "Video::A", "Clip" {\n RelativeFilename: "'+videoPath+'"\n Content: , '+p+'\n'+(duplicateContent?' Content: , '+p+'\n':'')+' }\n'+(duplicate?' Geometry: '+videoId+', "Geometry::X", "Mesh" {}\n':'')+(extra?' Texture: 99, "Texture::B", "" { FileName: "'+embeddedPath+'" }\n':'')+'}\n');
}
for(const options of [{},{split:true}]){
 assert.deepEqual(scanFbxResources(linkedAsciiFbx(options),fbxPath),{supported:true,resources:[],embedded:true,resolvedEmbedded:1});
}
for(const options of [{payload:''},{payload:'!!!!'},{payload:embeddedPng.toString('base64').replace(/=$/,'')},{payload:Buffer.from([1,2,3]).toString('base64')},{edge:false},{duplicate:true},{extra:true},{secondEdge:true},{unknownEdge:true},{duplicateContent:true},{videoPath:'../textures/other.png'}]){
 const scan=scanFbxResources(linkedAsciiFbx(options),fbxPath);
 assert(scan.resources.some(r=>r.path==='assets/textures/a b.png'));assert.equal(scan.resolvedEmbedded,undefined);
}
const {compareAssetMetadata}=require('../src/SplineAuthoringAssetPackage');
const metaBytes=value=>Buffer.from(JSON.stringify(value));
const metaBase={uuid,ver:'1.0',importer:'texture',userData:{filter:'linear',secret:'do-not-echo'},subMetas:{abc:{uuid:dep}},dependencies:[dep]};
const sameMeta=metaBytes(metaBase);
assert.equal(compareAssetMetadata(sameMeta,sameMeta).classification,'unchanged');
const formatted=compareAssetMetadata(sameMeta,Buffer.from(JSON.stringify(metaBase,null,2)));
assert.equal(formatted.classification,'parsed-json-equivalent');assert.equal(formatted.automaticAcceptance,false);assert.equal(formatted.lexicalWhitespaceOnly,true);
assert.deepEqual(formatted.keyReview,{before:'unique-keys',after:'unique-keys'});
const dup=Buffer.from('{"uuid":"'+uuid+'","userData":{"secret":1,"secr\\u0065t":2}}');
const dupFormatted=Buffer.from(dup.toString().replace(',"userData"',', "userData"'));
const dupDiagnostic=compareAssetMetadata(dup,dupFormatted);
assert.equal(dupDiagnostic.lexicalWhitespaceOnly,true);
assert.deepEqual(dupDiagnostic.keyReview,{before:'duplicate-key',after:'duplicate-key'});
assert(!JSON.stringify(dupDiagnostic).includes('secret'));
const repeatedAcrossObjects=metaBytes({uuid,rows:[{key:1},{key:2}],nested:{key:3},text:'"key": 4'});
assert.equal(compareAssetMetadata(repeatedAcrossObjects,Buffer.from(repeatedAcrossObjects.toString()+' ')).keyReview.after,'unique-keys');
const wide=metaBytes({uuid,rows:Array.from({length:40000},()=>({k:1}))});
assert.equal(compareAssetMetadata(wide,Buffer.from(wide.toString()+' ')).keyReview.after,'limit-exceeded');
const wrappedRefs=compareAssetMetadata(metaBytes({uuid}),metaBytes({uuid,userData:{wrapper:{dependencies:[dep,{__uuid__:missing}]}}}));
assert.equal(wrappedRefs.referenceReview.changed,true);
assert.equal(wrappedRefs.referenceReview.added,2);
assert.deepEqual(wrappedRefs.referenceReview.samples,[{uuid:dep,before:0,after:1},{uuid:missing,before:0,after:1}]);
assert.deepEqual(wrappedRefs.categories,['settings-or-other']);
const removedRefs=compareAssetMetadata(metaBytes({uuid,userData:{wrapper:{assetUuid:dep}}}),metaBytes({uuid}));
assert.equal(removedRefs.referenceReview.removed,1);
const compactRefs=compareAssetMetadata(metaBytes({uuid,dependencies:[compact]}),metaBytes({uuid,dependencies:[normalizeReference(compact)]}));
assert.equal(compactRefs.referenceReview.changed,false);
const repeatedRefs=compareAssetMetadata(metaBytes({uuid,deps:[dep]}),metaBytes({uuid,deps:[dep,dep]}));
assert.equal(repeatedRefs.referenceReview.occurrenceChanges,1);
const ignoredRefs=compareAssetMetadata(metaBytes({uuid,label:dep}),metaBytes({uuid,label:missing}));
assert.equal(ignoredRefs.referenceReview.changed,false);
const opaqueRefs=compareAssetMetadata(metaBytes({uuid,dependencies:['opaque-private-value']}),metaBytes({uuid,dependencies:['opaque-private-value'],ver:'2'}));
assert.equal(opaqueRefs.referenceReview.beforeStatus,'partial');
assert.equal(opaqueRefs.referenceReview.beforeUnknown,1);
assert(!JSON.stringify(opaqueRefs).includes('opaque-private-value'));
const tableRefs=compareAssetMetadata(metaBytes({uuid,deps:{}}),metaBytes({uuid,deps:{[dep]:null}}));
assert.equal(tableRefs.referenceReview.added,1);
const manyRefs=Array.from({length:30},(_,i)=>'12345678-1234-4123-8123-'+i.toString(16).padStart(12,'0'));
const limitedRefs=compareAssetMetadata(metaBytes({uuid}),metaBytes({uuid,dependencies:manyRefs}));
assert.equal(limitedRefs.referenceReview.added,30);
assert.equal(limitedRefs.referenceReview.samples.length,24);
assert(limitedRefs.referenceReview.truncated);
assert.equal(dupDiagnostic.referenceReview.changed,null);
const meshId=uuid+'@abc',materialId=uuid+'@def';
const subMetaBefore={uuid,subMetas:{abc:{uuid:meshId,importer:'gltf-mesh'},def:{uuid:materialId,importer:'gltf-material'}}};
const swapped=compareAssetMetadata(metaBytes(subMetaBefore),metaBytes({uuid,subMetas:{abc:subMetaBefore.subMetas.def,def:subMetaBefore.subMetas.abc}}));
assert.equal(swapped.referenceReview.changed,false);
assert.equal(swapped.subassetReview.changed,true);
assert.equal(swapped.subassetReview.rebound,2);
assert.equal(swapped.subassetReview.samples[0].keySha256.length,64);
assert.equal(swapped.subassetReview.samples[0].before.uuid,meshId);
const renamed=compareAssetMetadata(metaBytes(subMetaBefore),metaBytes({uuid,subMetas:{newKey:subMetaBefore.subMetas.abc,def:subMetaBefore.subMetas.def}}));
assert.equal(renamed.subassetReview.added,1);assert.equal(renamed.subassetReview.removed,1);
const hintChanged=compareAssetMetadata(metaBytes(subMetaBefore),metaBytes({uuid,subMetas:{...subMetaBefore.subMetas,abc:{uuid:meshId,importer:'other',type:'cc.Mesh'}}}));
assert.equal(hintChanged.subassetReview.hintChanges,1);
const duplicateSubasset={uuid,subMetas:{abc:{uuid:meshId},def:{uuid:meshId}}};
const duplicateMapping=compareAssetMetadata(metaBytes(duplicateSubasset),Buffer.from(JSON.stringify(duplicateSubasset,null,2)));
assert.equal(duplicateMapping.subassetReview.afterStatus,'partial');assert.equal(duplicateMapping.subassetReview.afterDuplicates,1);
const malformed=compareAssetMetadata(metaBytes({uuid}),metaBytes({uuid,subMetas:[]}));
assert.equal(malformed.subassetReview.afterStatus,'invalid-table');
const malformedRow=compareAssetMetadata(metaBytes({uuid}),metaBytes({uuid,subMetas:{bad:{uuid:'opaque-private'},self:{uuid}}}));
assert.equal(malformedRow.subassetReview.afterInvalid,2);
assert(!JSON.stringify(malformedRow).includes('opaque-private'));
const subLimit=compareAssetMetadata(metaBytes({uuid}),metaBytes({uuid,subMetas:Object.fromEntries(Array.from({length:2049},(_,i)=>[String(i),{uuid:uuid+'@'+i.toString(16)}]))}));
assert.equal(subLimit.subassetReview.afterStatus,'limit-exceeded');
const subReorder=compareAssetMetadata(metaBytes(subMetaBefore),metaBytes({uuid,subMetas:{def:subMetaBefore.subMetas.def,abc:subMetaBefore.subMetas.abc}}));
assert.equal(subReorder.subassetReview.changed,false);
assert.equal(formatted.subassetReview.beforeStatus,'scanned');
assert.equal(dupDiagnostic.subassetReview.changed,null);
const slotBefore={uuid,userData:{old:{materials:[{__uuid__:dep},{__uuid__:missing}]}}};
const slotAfter={uuid,userData:{old:{materials:[{__uuid__:missing},{__uuid__:dep}]}}};
const slotSwap=compareAssetMetadata(metaBytes(slotBefore),metaBytes(slotAfter));
assert.equal(slotSwap.referenceReview.changed,false);
assert.equal(slotSwap.referenceReview.slotReview.rebound,2);
assert.equal(slotSwap.referenceReview.slotReview.changed,true);
assert(slotSwap.referenceReview.slotReview.samples.every(row=>/^[0-9a-f]{64}$/.test(row.pathSha256)));
const relocated=compareAssetMetadata(metaBytes({uuid,userData:{old:{assetUuid:dep}}}),metaBytes({uuid,userData:{new:{assetUuid:dep}}}));
assert.equal(relocated.referenceReview.changed,false);
assert.equal(relocated.referenceReview.slotReview.added,1);
assert.equal(relocated.referenceReview.slotReview.removed,1);
assert.deepEqual(relocated.categories,['settings-or-other']);
const objectOrder=compareAssetMetadata(metaBytes({uuid,userData:{a:{uuid:dep},b:{uuid:missing}}}),metaBytes({uuid,userData:{b:{uuid:missing},a:{uuid:dep}}}));
assert.equal(objectOrder.referenceReview.slotReview.changed,false);
assert.equal(compactRefs.referenceReview.slotReview.changed,false);
const arrayToObject=compareAssetMetadata(metaBytes({uuid,deps:[dep]}),metaBytes({uuid,deps:{0:dep}}));
assert.equal(arrayToObject.referenceReview.slotReview.added,1);
assert.equal(arrayToObject.referenceReview.slotReview.removed,1);
const mapAndValue=compareAssetMetadata(metaBytes({uuid,deps:{}}),metaBytes({uuid,deps:{[dep]:missing}}));
assert.equal(mapAndValue.referenceReview.slotReview.added,2);
assert.equal(mapAndValue.referenceReview.slotReview.afterCount,2);
const escapedPaths=compareAssetMetadata(metaBytes({uuid,userData:{'a/b':{uuid:dep},a:{b:{uuid:missing}}}}),metaBytes({uuid,userData:{'a/b':{uuid:missing},a:{b:{uuid:dep}}}}));
assert.equal(escapedPaths.referenceReview.slotReview.rebound,2);
assert.equal(limitedRefs.referenceReview.slotReview.added,30);
assert.equal(limitedRefs.referenceReview.slotReview.samples.length,24);
assert(limitedRefs.referenceReview.slotReview.truncated);
assert.equal(dupDiagnostic.referenceReview.slotReview.changed,null);
assert.equal(opaqueRefs.referenceReview.slotReview.beforeStatus,'partial');
const reordered=compareAssetMetadata(sameMeta,metaBytes({ver:metaBase.ver,uuid,...Object.fromEntries(Object.entries(metaBase).filter(([k])=>k!=='ver'&&k!=='uuid'))}));
assert.equal(reordered.classification,'parsed-json-equivalent');assert.equal(reordered.lexicalWhitespaceOnly,false);
const escapedBefore=Buffer.from(JSON.stringify({uuid,userData:{value:'a b\\"c'}}));
assert.equal(compareAssetMetadata(escapedBefore,Buffer.from(JSON.stringify(JSON.parse(escapedBefore),null,2))).lexicalWhitespaceOnly,true);
const numericBefore=Buffer.from('{"uuid":"'+uuid+'","value":1}');
const numericAfter=Buffer.from('{"uuid":"'+uuid+'","value":1.0}');
assert.equal(compareAssetMetadata(numericBefore,numericAfter).lexicalWhitespaceOnly,false);
assert.equal(compareAssetMetadata(sameMeta,metaBytes({...metaBase,uuid:missing})).classification,'root-uuid-changed');
const changedMeta=compareAssetMetadata(sameMeta,metaBytes({...metaBase,ver:'2.0',subMetas:{abc:{uuid:missing}},dependencies:[missing],userData:{filter:'nearest',secret:'changed-secret'}}));
assert.deepEqual(changedMeta.categories,['importer','reference','settings-or-other','subasset']);
assert(!JSON.stringify(changedMeta).includes('changed-secret')&&!JSON.stringify(changedMeta).includes('do-not-echo'));
assert.equal(compareAssetMetadata(null,sameMeta).classification,'generated-metadata');
assert.equal(compareAssetMetadata(sameMeta,null).classification,'missing-metadata');
assert.equal(compareAssetMetadata(sameMeta,Buffer.from('invalid')).classification,'invalid-metadata');
const many=compareAssetMetadata(sameMeta,metaBytes({...metaBase,userData:Object.fromEntries(Array.from({length:100},(_,i)=>['k'+i,i]))}));
assert(many.truncated);assert.equal(many.changes.length,24);
let deep={leaf:1};for(let i=0;i<70;i++)deep={child:deep};
let deep2={leaf:2};for(let i=0;i<70;i++)deep2={child:deep2};
assert.equal(compareAssetMetadata(metaBytes({...metaBase,userData:deep}),metaBytes({...metaBase,userData:deep2})).classification,'comparison-incomplete');
const scan=scanSerializedReferences(JSON.stringify([{__uuid__:uuid},{nested:{__uuid__:dep}},{__uuid__:uuid},{__uuid__:'bad'},{text:missing}]));
assert.deepEqual(scan.refs.sort(),[uuid,dep].sort());assert.deepEqual(scan.unknown,['bad']);

(async()=>{
 const Module=require('node:module'),original=Module._load;
 const modulePath=require.resolve('../src/SplineAuthoringAssetPackage');
 const interopPath=require.resolve('../src/SplineJsonInterop');
 const fixture={version:12,roots:[]};
 const stub={parseSplineAuthoringGroupJSON:()=>fixture,serializeSplineAuthoringGroupJSON:()=>JSON.stringify(fixture)+'\n',
 collectPortableAssetReferences:()=>[{uuid,type:'cc.Prefab',label:'Prefab'}],createPortableAssetMapping:()=>({format:'cocos-splines/asset-mapping',version:1,entries:[{sourceUuid:uuid,targetUuid:uuid,type:'cc.Prefab'}]}),parsePortableAssetMapping:input=>JSON.parse(input)};
 delete require.cache[modulePath];
 Module._load=function(id,parent,...args){if(parent?.filename===modulePath&&id==='./SplineJsonInterop')return stub;return original.call(this,id,parent,...args);};
 let workflow;try{workflow=require(modulePath);}finally{Module._load=original;}
 const project=fs.mkdtempSync(path.join(os.tmpdir(),'spl-package-')),root=path.join(project,'assets');
 try{
   fs.mkdirSync(root);
   const prefab=path.join(root,'A.prefab'),material=path.join(root,'B.mtl');
   fs.writeFileSync(prefab,JSON.stringify([{__uuid__:dep},{__uuid__:missing}]));
   fs.writeFileSync(prefab+'.meta',JSON.stringify({uuid}));
   fs.writeFileSync(material,JSON.stringify({__uuid__:uuid}));
   fs.writeFileSync(material+'.meta',JSON.stringify({uuid:dep}));
   const entries=new Map([[uuid,{type:'cc.Prefab',file:prefab}],[dep,{type:'cc.Material',file:material}]]);
   const request=async(_channel,method,id)=>{
     const x=entries.get(id);if(!x)return null;
     if(method==='query-asset-info')return {uuid:id,type:x.type};
     if(method==='query-url')return 'db://assets/'+path.basename(x.file);
     if(method==='query-path')return x.file;
     throw Error('Unexpected request '+method);
   };
   const plan=await workflow.collectAssetPackage('{}',{project,request});
   assert.equal(plan.files.size,2);assert.equal(plan.manifest.entries.length,2);
   assert.equal(plan.manifest.complete,false);assert.equal(plan.manifest.unresolved[0].uuid,missing);
   assert.equal(plan.manifest.files[0].sha256.length,64);
   const target=path.join(project,'bundle.spline-package');
   const result=workflow.writeAssetPackage(target,plan,{project});
   assert.equal(result.files,2);assert.equal(fs.readFileSync(path.join(target,'assets/A.prefab'),'utf8'),fs.readFileSync(prefab,'utf8'));
   assert.equal(JSON.parse(fs.readFileSync(path.join(target,'manifest.json'),'utf8')).format,'cocos-splines/asset-package');
   const verified=workflow.readVerifiedAssetPackage(path.join(target,'manifest.json'));
   assert.equal(verified.files.size,2);
   const dest=path.join(project,'destination'),destRoot=path.join(dest,'assets');fs.mkdirSync(destRoot,{recursive:true});
   const noAssets=async()=>null;
   let review=await workflow.planAssetPackageImport(verified,{project:dest,request:noAssets});
   assert.deepEqual(review.counts,{new:2,reuse:0,conflict:0});assert.equal(review.canPrepareInstall,false);
   assert.equal(fs.readdirSync(destRoot).length,0);
   const info=async(_ch,method,id)=>{
     if(id===missing&&method==='query-asset-info')return {uuid:missing,type:'cc.Texture2D'};
     return null;
   };
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:info});
   assert.equal(review.canPrepareInstall,true);
   fs.copyFileSync(prefab,path.join(destRoot,'A.prefab'));fs.copyFileSync(prefab+'.meta',path.join(destRoot,'A.prefab.meta'));
   const indexed=async(_ch,method,id)=>{
     if(method==='query-uuid'&&id==='db://assets/A.prefab')return uuid;
     if(method==='query-asset-info'&&id===uuid)return {uuid,type:'cc.Prefab'};
     if(method==='query-url'&&id===uuid)return 'db://assets/A.prefab';
     return info(_ch,method,id);
   };
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   assert.deepEqual(review.counts,{new:1,reuse:1,conflict:0});
   const destMeta=path.join(destRoot,'A.prefab.meta'),originalMeta=fs.readFileSync(destMeta);
   fs.writeFileSync(destMeta,JSON.stringify(JSON.parse(originalMeta),null,2));
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   assert.equal(review.canPrepareInstall,false);
   const whitespaceReview=review.items.find(x=>x.path==='assets/A.prefab');
   assert.equal(whitespaceReview.metadataDiagnostic.classification,'parsed-json-equivalent');
   assert.equal(whitespaceReview.metadataReview.decision,'whitespace-only-review-candidate');
   assert.equal(whitespaceReview.metadataReview.automaticAcceptance,false);
   assert.equal(whitespaceReview.metadataReview.nativeAcceptance,'NOT RUN');
   assert(whitespaceReview.metadataReview.sourceMatches&&whitespaceReview.metadataReview.identityMatches);
   assert.equal(whitespaceReview.metadataReview.expected.sourceSha256,whitespaceReview.metadataReview.observed.sourceSha256);
   assert.equal(whitespaceReview.metadataReview.observed.entries[0].observedType,'cc.Prefab');
   fs.writeFileSync(destMeta,'{"uuid":"'+uuid+'","uuid":"'+uuid+'"}');
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   assert.equal(review.canPrepareInstall,false);
   const ambiguous=review.items.find(x=>x.path==='assets/A.prefab');
   assert.equal(ambiguous.metadataReview.decision,'blocked-ambiguous-metadata');
   assert.equal(ambiguous.metadataDiagnostic.keyReview.after,'duplicate-key');
   assert.equal(ambiguous.metadataReview.automaticAcceptance,false);
   fs.writeFileSync(destMeta,JSON.stringify(JSON.parse(originalMeta),null,2));
   fs.writeFileSync(destMeta,JSON.stringify({uuid,userData:{wrapper:{dependencies:[dep]}}}));
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   const dependencyReview=review.items.find(x=>x.path==='assets/A.prefab');
   assert.equal(review.canPrepareInstall,false);
   assert.equal(dependencyReview.metadataReview.decision,'blocked-identity-or-registration');
   assert.equal(dependencyReview.metadataDiagnostic.referenceReview.added,1);
   assert.equal(dependencyReview.metadataReview.automaticAcceptance,false);
   fs.writeFileSync(destMeta,JSON.stringify({uuid,userData:{wrapper:{dependencies:['opaque']}}}));
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   assert.equal(review.items.find(x=>x.path==='assets/A.prefab').metadataReview.decision,'blocked-incomplete-evidence');
   fs.writeFileSync(destMeta,JSON.stringify(JSON.parse(originalMeta),null,2));
   fs.writeFileSync(destMeta,JSON.stringify({uuid,subMetas:{abc:{uuid:uuid+'@abc',importer:'gltf-mesh'}}}));
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   const subassetEvidence=review.items.find(x=>x.path==='assets/A.prefab');
   assert.equal(review.canPrepareInstall,false);
   assert.equal(subassetEvidence.metadataReview.decision,'blocked-identity-or-registration');
   assert.equal(subassetEvidence.metadataDiagnostic.subassetReview.added,1);
   assert.equal(subassetEvidence.metadataReview.automaticAcceptance,false);
   fs.writeFileSync(destMeta,JSON.stringify(JSON.parse(originalMeta),null,2));
   const originalVerifiedFile=verified.files.get('assets/A.prefab');
   const referenceSourceMeta=Buffer.from(JSON.stringify({uuid,userData:{old:{assetUuid:dep}}}));
   const referenceVerified={...verified,files:new Map(verified.files)};
   referenceVerified.files.set('assets/A.prefab',{...originalVerifiedFile,metaData:referenceSourceMeta,metaSha256:require('node:crypto').createHash('sha256').update(referenceSourceMeta).digest('hex')});
   fs.writeFileSync(destMeta,JSON.stringify({uuid,userData:{new:{assetUuid:dep}}}));
   const slotPlan=await workflow.planAssetPackageImport(referenceVerified,{project:dest,request:indexed});
   const slotEvidence=slotPlan.items.find(x=>x.path==='assets/A.prefab');
   assert.equal(slotPlan.canPrepareInstall,false);
   assert.equal(slotEvidence.metadataDiagnostic.referenceReview.changed,false);
   assert.equal(slotEvidence.metadataDiagnostic.referenceReview.slotReview.changed,true);
   assert.equal(slotEvidence.metadataReview.decision,'blocked-identity-or-registration');
   fs.writeFileSync(destMeta,JSON.stringify(JSON.parse(originalMeta),null,2));
   const destinationSource=path.join(destRoot,'A.prefab');
   const originalSource=fs.readFileSync(destinationSource);
   fs.appendFileSync(destinationSource,' ');
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   assert.equal(review.items.find(x=>x.path==='assets/A.prefab').metadataReview.decision,'blocked-incomplete-evidence');
   fs.writeFileSync(destinationSource,originalSource);
   fs.writeFileSync(destMeta,JSON.stringify({uuid:missing}));
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});
   assert.equal(review.items.find(x=>x.path==='assets/A.prefab').metadataDiagnostic.classification,'root-uuid-changed');
   assert.equal(review.items.find(x=>x.path==='assets/A.prefab').metadataReview.decision,'blocked-identity-or-registration');
   fs.writeFileSync(destMeta,originalMeta);
   fs.appendFileSync(path.join(destRoot,'A.prefab'),' ');
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});assert.equal(review.counts.conflict,1);
   fs.writeFileSync(path.join(destRoot,'b.MTL'),'case alias');
   review=await workflow.planAssetPackageImport(verified,{project:dest,request:indexed});assert.equal(review.counts.conflict,2);
   const manifestFile=path.join(target,'manifest.json'),manifestRaw=fs.readFileSync(manifestFile);
   // Simulate AssetDB indexing only after refresh. Existing files are never rewritten.
   const installDest=path.join(project,'install-destination'),installRoot=path.join(installDest,'assets');
   fs.mkdirSync(installRoot,{recursive:true});
   let indexedAfterRefresh=false,refreshes=0,failRefresh=false,wrongType=false;
   const installRequest=async(_channel,method,id)=>{
     if(method==='refresh-asset'){
       refreshes++;indexedAfterRefresh=true;
       if(failRefresh){failRefresh=false;throw Error('simulated refresh failure');}
       return true;
     }
     if(id===missing&&method==='query-asset-info')return {uuid:missing,type:'cc.Texture2D'};
     const rows=[[uuid,'A.prefab','cc.Prefab'],[dep,'B.mtl','cc.Material']];
     for(const [asset,name,type] of rows){
       if(!indexedAfterRefresh||!fs.existsSync(path.join(installRoot,name)))continue;
       if(method==='query-uuid'&&id==='db://assets/'+name)return asset;
       if(method==='query-url'&&id===asset)return 'db://assets/'+name;
       if(method==='query-asset-info'&&id===asset)return {uuid:asset,type:wrongType?'cc.Wrong':type};
     }
     return null;
   };
   const installOptions={project:installDest,request:installRequest};
   const approval=await workflow.planAssetPackageImport(verified,installOptions);
   assert.equal(approval.canPrepareInstall,true);
   fs.writeFileSync(path.join(installRoot,'A.prefab'),'collision after approval');
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions),/conflicts|changed/);
   assert.equal(fs.readFileSync(path.join(installRoot,'A.prefab'),'utf8'),'collision after approval');
   fs.unlinkSync(path.join(installRoot,'A.prefab'));
   failRefresh=true;
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions),/rolled back/);
   assert.deepEqual(fs.readdirSync(installRoot),[]);
   wrongType=true;
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions),/readback failed/);
   assert.deepEqual(fs.readdirSync(installRoot),[]);wrongType=false;
   const installed=await workflow.installVerifiedAssetPackage(manifestFile,approval,installOptions);
   assert.equal(installed.installed,2);assert.equal(installed.reused,0);
   assert.deepEqual(installed.plan.counts,{new:0,reuse:2,conflict:0});
   assert.equal(fs.readFileSync(path.join(installRoot,'A.prefab'),'utf8'),fs.readFileSync(prefab,'utf8'));
   const oldRefreshes=refreshes,reuseApproval=await workflow.planAssetPackageImport(verified,installOptions);
   const reused=await workflow.installVerifiedAssetPackage(manifestFile,reuseApproval,installOptions);
   assert.equal(reused.installed,0);assert.equal(reused.reused,2);assert.equal(refreshes,oldRefreshes);
   // One pre-existing asset remains untouched when the other asset fails install.
   fs.unlinkSync(path.join(installRoot,'B.mtl'));fs.unlinkSync(path.join(installRoot,'B.mtl.meta'));
   const partialApproval=await workflow.planAssetPackageImport(verified,installOptions);
   assert.deepEqual(partialApproval.counts,{new:1,reuse:1,conflict:0});
   failRefresh=true;
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,partialApproval,installOptions),error=>{
     assert.match(error.message,/rolled back/);
     const recovery=error.packageDiagnostic.recovery;
     assert.equal(recovery.items.length,1);
     assert.equal(recovery.items[0].source.status,'absent');
     assert.equal(recovery.items[0].metadata.status,'absent');
     assert.equal(recovery.items[0].action,'replan-before-retry');
     assert.equal(recovery.cleanupCount,0);
     return true;
   });
   assert.deepEqual(fs.readdirSync(installRoot).sort(),['A.prefab','A.prefab.meta']);
   // Simulate another writer changing a newly installed file while refreshing.
   const changedRequest=async(...args)=>{
     if(args[1]==='refresh-asset'&&fs.existsSync(path.join(installRoot,'B.mtl'))){
       fs.appendFileSync(path.join(installRoot,'B.mtl'),' external edit');throw Error('refresh interrupted');
     }
     return installRequest(...args);
   };
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifestFile,partialApproval,{...installOptions,request:changedRequest}),error=>{
     assert.match(error.message,/rollback incomplete/);
     const diagnostic=error.packageDiagnostic,recovery=diagnostic.recovery;
     assert.equal(diagnostic.stage,'install-failure-before-plan');
     assert.equal(diagnostic.plan,undefined);
     assert.equal(recovery.readOnly,true);assert.equal(recovery.automaticRecovery,false);
     assert.equal(recovery.manifestSha256,verified.manifestSha256);
     assert.equal(recovery.items.length,1);
     const row=recovery.items[0];
     assert.equal(row.path,'assets/B.mtl');
     assert.equal(row.source.status,'content-changed');
     assert.equal(row.source.transactionStatMatches,false);
     assert.equal(row.metadata.status,'matches-package');
     assert.equal(row.metadata.transactionStatMatches,true);
     assert.equal(row.action,'preserve-and-review');
     assert.equal(recovery.assetDbRefreshRequired,true);
     assert(!JSON.stringify(recovery).includes('external edit'));
     return true;
   });
   assert(fs.readFileSync(path.join(installRoot,'B.mtl'),'utf8').endsWith(' external edit'));
   assert(fs.existsSync(path.join(installRoot,'B.mtl.meta')));
   const corrupt=JSON.parse(manifestRaw);corrupt.files[0].path='assets/../outside.prefab';
   fs.writeFileSync(manifestFile,JSON.stringify(corrupt));assert.throws(()=>workflow.readVerifiedAssetPackage(manifestFile),/path/i);
   fs.writeFileSync(manifestFile,manifestRaw);
   fs.writeFileSync(path.join(target,'unexpected.txt'),'extra');assert.throws(()=>workflow.readVerifiedAssetPackage(manifestFile),/Unexpected package/);fs.unlinkSync(path.join(target,'unexpected.txt'));
   fs.appendFileSync(path.join(target,'assets/A.prefab'),' ');assert.throws(()=>workflow.readVerifiedAssetPackage(manifestFile),/budget|checksum/);
   fs.copyFileSync(prefab,path.join(target,'assets/A.prefab'));
   assert.throws(()=>workflow.writeAssetPackage(target,plan,{project}));
   assert.throws(()=>workflow.writeAssetPackage(path.join(root,'bad.spline-package'),plan,{project}));
   fs.appendFileSync(prefab,' ');assert.throws(()=>workflow.writeAssetPackage(path.join(project,'changed.spline-package'),plan,{project}),/changed/);
   fs.writeFileSync(prefab,JSON.stringify([{__uuid__:dep},{__uuid__:missing}]));
   const fresh=await workflow.collectAssetPackage('{}',{project,request});
   let guards=0;
   assert.throws(()=>workflow.writeAssetPackage(path.join(project,'failed.spline-package'),fresh,{project,guard(){if(++guards===4)throw Error('test abort');}}),/test abort/);
   assert.equal(fs.existsSync(path.join(project,'failed.spline-package')),false);
   fs.writeFileSync(prefab+'.meta',JSON.stringify({uuid:dep}));
   await assert.rejects(()=>workflow.collectAssetPackage('{}',{project,request}),/UUID mismatch/);
   entries.delete(uuid);await assert.rejects(()=>workflow.collectAssetPackage('{}',{project,request}),/Required asset/);
   // glTF path-based resources are real source/meta pairs, resolved via AssetDB.
   const modelId='a1111111-1111-4111-8111-111111111111',binId='a2222222-2222-4222-8222-222222222222',imageId='a3333333-3333-4333-8333-333333333333';
   const modelDoc={buffers:[{uri:'mesh.bin',byteLength:8}],images:[{uri:'../textures/a%20b.png'},{uri:'../textures/a%20b.png'}]};
   fs.mkdirSync(path.join(root,'models'));fs.mkdirSync(path.join(root,'textures'));
   const rows=[[uuid,'A.prefab','cc.Prefab',Buffer.from(JSON.stringify({__uuid__:modelId}))],[modelId,'models/model.gltf','cc.Asset',gltf(modelDoc)],[binId,'models/mesh.bin','cc.Asset',Buffer.alloc(8)],[imageId,'textures/a b.png','cc.ImageAsset',Buffer.from([137,80,78,71])]];
   for(const [id,name,type,bytes] of rows){fs.writeFileSync(path.join(root,name),bytes);fs.writeFileSync(path.join(root,name+'.meta'),JSON.stringify({uuid:id}));}
   let missingSidecar=false,wrongUrl=false;
   const gltfRequest=async(_ch,method,id)=>{
     const row=rows.find(r=>method==='query-uuid'?'db://assets/'+r[1]===id:r[0]===id);
     if(!row||missingSidecar&&row[0]===binId)return null;
     if(method==='query-uuid')return row[0];
     if(method==='query-asset-info')return {uuid:row[0],type:row[2]};
     if(method==='query-url')return 'db://assets/'+(wrongUrl&&row[0]===binId?'wrong.bin':row[1]);
     if(method==='query-path')return path.join(root,row[1]);
     throw Error('Unexpected request '+method);
   };
   const opts={project,request:gltfRequest};
   missingSidecar=true;await assert.rejects(()=>workflow.collectAssetPackage('{}',opts),/missing or not indexed/);missingSidecar=false;
   wrongUrl=true;await assert.rejects(()=>workflow.collectAssetPackage('{}',opts),/missing or not indexed/);wrongUrl=false;
   fs.writeFileSync(path.join(root,'models/mesh.bin'),Buffer.alloc(4));await assert.rejects(()=>workflow.collectAssetPackage('{}',opts),/shorter than declared/);fs.writeFileSync(path.join(root,'models/mesh.bin'),Buffer.alloc(8));
   const gltfPlan=await workflow.collectAssetPackage('{}',opts);
   assert.equal(gltfPlan.manifest.version,9);assert.equal(gltfPlan.manifest.complete,false);assert.equal(gltfPlan.files.size,4);
   assert.deepEqual(gltfPlan.manifest.entries.filter(e=>e.from===modelId).map(e=>e.uuid).sort(),[binId,imageId].sort());
   const gltfFolder=path.join(project,'model.spline-package'),gltfManifest=path.join(gltfFolder,'manifest.json');
   workflow.writeAssetPackage(gltfFolder,gltfPlan,{project});
   const gltfVerified=workflow.readVerifiedAssetPackage(gltfManifest);assert.equal(gltfVerified.files.size,4);
   const manifestCopy=fs.readFileSync(gltfManifest),omitted=JSON.parse(manifestCopy);
   omitted.entries=omitted.entries.filter(e=>e.uuid!==binId);omitted.files=omitted.files.filter(e=>e.sourceUuid!==binId);
   fs.writeFileSync(gltfManifest,JSON.stringify(omitted));assert.throws(()=>workflow.readVerifiedAssetPackage(gltfManifest),/Missing glTF external dependency/);
   fs.writeFileSync(gltfManifest,manifestCopy);
   const legacy=JSON.parse(manifestCopy);legacy.version=1;legacy.coverage='explicit-serialized-uuid-references-only';
   fs.writeFileSync(gltfManifest,JSON.stringify(legacy));assert.equal(workflow.readVerifiedAssetPackage(gltfManifest).files.size,4);
   fs.writeFileSync(gltfManifest,manifestCopy);
   const gltfDest=path.join(project,'gltf-destination'),gltfRoot=path.join(gltfDest,'assets');fs.mkdirSync(gltfRoot,{recursive:true});
   let indexedGltf=false;
   const destinationRequest=async(ch,method,id)=>{
     if(method==='refresh-asset'){indexedGltf=true;return true;}
     if(!indexedGltf)return null;
     const row=rows.find(r=>method==='query-uuid'?'db://assets/'+r[1]===id:r[0]===id);
     if(!row||!fs.existsSync(path.join(gltfRoot,row[1])))return null;
     return gltfRequest(ch,method,id);
   };
   const gltfOpts={project:gltfDest,request:destinationRequest},gltfApproval=await workflow.planAssetPackageImport(gltfVerified,gltfOpts);
   assert.equal(gltfApproval.canPrepareInstall,true);
   const gltfInstalled=await workflow.installVerifiedAssetPackage(gltfManifest,gltfApproval,gltfOpts);
   assert.equal(gltfInstalled.installed,4);
   for(const [,name,,bytes] of rows)assert.deepEqual(fs.readFileSync(path.join(gltfRoot,name)),bytes);
   assert.equal((await workflow.installVerifiedAssetPackage(gltfManifest,gltfInstalled.plan,gltfOpts)).reused,4);
   // Unindexed BIN sidecar: no fake UUID or .meta, only exact path and bytes.
   const rawBin=path.join(root,'models/mesh.bin');
   fs.unlinkSync(rawBin+'.meta');missingSidecar=true;
   const rawPlan=await workflow.collectAssetPackage('{}',opts);
   assert.equal(rawPlan.manifest.version,9);assert.equal(rawPlan.files.size,4);
   assert.deepEqual(rawPlan.manifest.files.find(f=>f.sourceUuid===null),{path:'assets/models/mesh.bin',sourceUuid:null,bytes:8,sha256:require('node:crypto').createHash('sha256').update(Buffer.alloc(8)).digest('hex'),metaBytes:0,metaSha256:null});
   assert(!rawPlan.manifest.entries.some(e=>e.uuid===binId));
   const rawFolder=path.join(project,'raw-bin.spline-package'),rawManifest=path.join(rawFolder,'manifest.json');
   fs.writeFileSync(rawBin+'.meta',JSON.stringify({uuid:binId}));
   assert.throws(()=>workflow.writeAssetPackage(rawFolder,rawPlan,{project}),/metadata appeared/);
   fs.unlinkSync(rawBin+'.meta');workflow.writeAssetPackage(rawFolder,rawPlan,{project});
   assert(!fs.existsSync(path.join(rawFolder,'assets/models/mesh.bin.meta')));
   const rawVerified=workflow.readVerifiedAssetPackage(rawManifest);
   const originalRaw=fs.readFileSync(rawManifest),orphan=JSON.parse(originalRaw);
   const rawExtra=path.join(rawFolder,'assets/models/orphan.bin');fs.writeFileSync(rawExtra,Buffer.alloc(8));
   orphan.files.push({...orphan.files.find(f=>f.sourceUuid===null),path:'assets/models/orphan.bin'});
   fs.writeFileSync(rawManifest,JSON.stringify(orphan));assert.throws(()=>workflow.readVerifiedAssetPackage(rawManifest),/Unreferenced unindexed/);
   fs.unlinkSync(rawExtra);fs.writeFileSync(rawManifest,originalRaw);
   const rawDest=path.join(project,'raw-destination'),rawRoot=path.join(rawDest,'assets');fs.mkdirSync(rawRoot,{recursive:true});
   let rawIndexed=false,rawRefreshFail=false,rawGenerateMeta=false;
   const rawRequest=async(ch,method,id)=>{
      if(method==='refresh-asset'){
          rawIndexed=true;
          if(rawGenerateMeta&&fs.existsSync(path.join(rawRoot,'models/mesh.bin')))fs.writeFileSync(path.join(rawRoot,'models/mesh.bin.meta'),JSON.stringify({uuid:binId}));
          if(rawRefreshFail){rawRefreshFail=false;return false;}return true;
      }
      if(!rawIndexed)return null;
      const row=rows.find(r=>method==='query-uuid'?'db://assets/'+r[1]===id:r[0]===id);
      if(!row||!fs.existsSync(path.join(rawRoot,row[1])))return null;
      return gltfRequest(ch,method,id);
   };
   const rawOpts={project:rawDest,request:rawRequest};
   const rawApproval=await workflow.planAssetPackageImport(rawVerified,rawOpts);assert(rawApproval.canPrepareInstall);
   rawRefreshFail=true;await assert.rejects(()=>workflow.installVerifiedAssetPackage(rawManifest,rawApproval,rawOpts),/rolled back/);assert.deepEqual(fs.readdirSync(rawRoot),[]);
   rawIndexed=false;
   const rawInstalled=await workflow.installVerifiedAssetPackage(rawManifest,rawApproval,rawOpts);assert.equal(rawInstalled.installed,4);
   assert.deepEqual(fs.readFileSync(path.join(rawRoot,'models/mesh.bin')),Buffer.alloc(8));
   assert(!fs.existsSync(path.join(rawRoot,'models/mesh.bin.meta')));
   assert.equal((await workflow.installVerifiedAssetPackage(rawManifest,rawInstalled.plan,rawOpts)).reused,4);
   fs.writeFileSync(path.join(rawRoot,'models/mesh.bin'),Buffer.alloc(8,1));
   assert.equal((await workflow.planAssetPackageImport(rawVerified,rawOpts)).canPrepareInstall,false);
   fs.rmSync(rawRoot,{recursive:true});fs.mkdirSync(rawRoot);rawIndexed=false;rawGenerateMeta=true;
   await assert.rejects(()=>workflow.installVerifiedAssetPackage(rawManifest,rawApproval,rawOpts),error=>{
      assert.match(error.message,/rollback incomplete/);
      assert.equal(error.packageDiagnostic.stage,'post-refresh-before-rollback');
      const rawEvidence=error.packageDiagnostic.plan.items.find(x=>x.path==='assets/models/mesh.bin');
      assert.equal(rawEvidence.metadataDiagnostic.classification,'generated-metadata');
      assert.equal(rawEvidence.metadataReview.decision,'blocked-identity-or-registration');
      assert.equal(rawEvidence.metadataReview.sourceMatches,true);
      assert.equal(rawEvidence.metadataReview.identityMatches,false);
      const recovery=error.packageDiagnostic.recovery;
      const rawRow=recovery.items.find(x=>x.path==='assets/models/mesh.bin');
      assert.equal(rawRow.source.status,'matches-package');
      assert.equal(rawRow.metadata.status,'unexpected-file');
      assert.equal(rawRow.metadata.expectedSha256,null);
      assert.equal(rawRow.metadata.transactionStatMatches,null);
      assert.equal(rawRow.action,'preserve-and-review');
      assert(error.packageDiagnostic.rollbackIncomplete);return true;
   });
   assert(fs.existsSync(path.join(rawRoot,'models/mesh.bin'))&&fs.existsSync(path.join(rawRoot,'models/mesh.bin.meta')));
   rawGenerateMeta=false;missingSidecar=false;fs.writeFileSync(rawBin+'.meta',JSON.stringify({uuid:binId}));
   // Same indexed sources, now with a GLB JSON chunk and embedded BIN.
   const oldModel=rows[1][1];rows[1][1]='models/model.glb';rows[1][3]=glb(glbDoc,Buffer.alloc(5));
   fs.unlinkSync(path.join(root,oldModel));fs.unlinkSync(path.join(root,oldModel+'.meta'));
   fs.writeFileSync(path.join(root,rows[1][1]),rows[1][3]);fs.writeFileSync(path.join(root,rows[1][1]+'.meta'),JSON.stringify({uuid:modelId}));
   missingSidecar=true;await assert.rejects(()=>workflow.collectAssetPackage('{}',opts),/missing or not indexed/);missingSidecar=false;
   const glbPlan=await workflow.collectAssetPackage('{}',opts);
   assert.equal(glbPlan.manifest.version,9);assert.equal(glbPlan.files.size,4);
   assert.deepEqual(glbPlan.manifest.entries.filter(e=>e.from===modelId).map(e=>e.uuid).sort(),[binId,imageId].sort());
   const glbFolder=path.join(project,'binary-model.spline-package'),glbManifest=path.join(glbFolder,'manifest.json');
   workflow.writeAssetPackage(glbFolder,glbPlan,{project});
   const glbVerified=workflow.readVerifiedAssetPackage(glbManifest);assert.equal(glbVerified.files.size,4);
   const originalGlbManifest=fs.readFileSync(glbManifest),missingImage=JSON.parse(originalGlbManifest);
   missingImage.entries=missingImage.entries.filter(e=>e.uuid!==imageId);missingImage.files=missingImage.files.filter(e=>e.sourceUuid!==imageId);
   fs.writeFileSync(glbManifest,JSON.stringify(missingImage));assert.throws(()=>workflow.readVerifiedAssetPackage(glbManifest),/Missing glTF external dependency/);
   for(const [version,coverage] of [[1,'explicit-serialized-uuid-references-only'],[2,'explicit-uuid-and-local-gltf-resources']]){
      const old=JSON.parse(originalGlbManifest);old.version=version;old.coverage=coverage;
      fs.writeFileSync(glbManifest,JSON.stringify(old));assert.equal(workflow.readVerifiedAssetPackage(glbManifest).files.size,4);
   }
   fs.writeFileSync(glbManifest,originalGlbManifest);
   const glbDest=path.join(project,'glb-destination'),glbRoot=path.join(glbDest,'assets');fs.mkdirSync(glbRoot,{recursive:true});
   let glbIndexed=false;
   const glbRequest=async(ch,method,id)=>{
      if(method==='refresh-asset'){glbIndexed=true;return true;}
      if(!glbIndexed)return null;
      const row=rows.find(r=>method==='query-uuid'?'db://assets/'+r[1]===id:r[0]===id);
      if(!row||!fs.existsSync(path.join(glbRoot,row[1])))return null;
      return gltfRequest(ch,method,id);
   };
   const glbOpts={project:glbDest,request:glbRequest};
   const glbApproval=await workflow.planAssetPackageImport(glbVerified,glbOpts);assert.equal(glbApproval.canPrepareInstall,true);
   const glbInstalled=await workflow.installVerifiedAssetPackage(glbManifest,glbApproval,glbOpts);assert.equal(glbInstalled.installed,4);
   for(const [,name,,bytes] of rows)assert.deepEqual(fs.readFileSync(path.join(glbRoot,name)),bytes);
   assert.equal((await workflow.installVerifiedAssetPackage(glbManifest,glbInstalled.plan,glbOpts)).reused,4);
   // FBX ASCII uses indexed media paths and never imports the absolute fallback.
   const oldGlb=rows[1][1];rows[1][1]='models/model.fbx';rows[1][3]=fbx(fbxBody);
   fs.unlinkSync(path.join(root,oldGlb));fs.unlinkSync(path.join(root,oldGlb+'.meta'));
   fs.writeFileSync(path.join(root,rows[1][1]),rows[1][3]);fs.writeFileSync(path.join(root,rows[1][1]+'.meta'),JSON.stringify({uuid:modelId}));
   const fbxRequest=async(ch,method,id)=>method==='query-uuid'&&id==='db://assets/textures/a b.png'?null:gltfRequest(ch,method,id);
   await assert.rejects(()=>workflow.collectAssetPackage('{}',{project,request:fbxRequest}),/FBX media dependency is missing or not indexed/);
   const fbxPlan=await workflow.collectAssetPackage('{}',opts);
   assert.equal(fbxPlan.manifest.version,9);assert.equal(fbxPlan.files.size,3);
   assert.deepEqual(fbxPlan.manifest.entries.filter(e=>e.from===modelId).map(e=>e.uuid),[imageId]);
   const fbxFolder=path.join(project,'fbx-model.spline-package'),fbxManifest=path.join(fbxFolder,'manifest.json');
   workflow.writeAssetPackage(fbxFolder,fbxPlan,{project});
   const fbxVerified=workflow.readVerifiedAssetPackage(fbxManifest);assert.equal(fbxVerified.files.size,3);
   const originalFbxManifest=fs.readFileSync(fbxManifest),missingFbx=JSON.parse(originalFbxManifest);
   missingFbx.entries=missingFbx.entries.filter(e=>e.uuid!==imageId);missingFbx.files=missingFbx.files.filter(e=>e.sourceUuid!==imageId);
   fs.writeFileSync(fbxManifest,JSON.stringify(missingFbx));assert.throws(()=>workflow.readVerifiedAssetPackage(fbxManifest),/Missing FBX media dependency/);
   fs.writeFileSync(fbxManifest,originalFbxManifest);
   const fbxDest=path.join(project,'fbx-destination'),fbxRoot=path.join(fbxDest,'assets');fs.mkdirSync(fbxRoot,{recursive:true});
   let fbxIndexed=false;
   const fbxDestRequest=async(ch,method,id)=>{
      if(method==='refresh-asset'){fbxIndexed=true;return true;}
      if(!fbxIndexed)return null;
      const row=rows.find(r=>method==='query-uuid'?'db://assets/'+r[1]===id:r[0]===id);
      if(!row||!fs.existsSync(path.join(fbxRoot,row[1])))return null;
      return gltfRequest(ch,method,id);
   };
   const fbxOpts={project:fbxDest,request:fbxDestRequest};
   const fbxApproval=await workflow.planAssetPackageImport(fbxVerified,fbxOpts);assert.equal(fbxApproval.canPrepareInstall,true);
   const fbxInstalled=await workflow.installVerifiedAssetPackage(fbxManifest,fbxApproval,fbxOpts);assert.equal(fbxInstalled.installed,3);
   for(const [id,name,,bytes] of rows.filter(r=>r[0]!==binId))assert.deepEqual(fs.readFileSync(path.join(fbxRoot,name)),bytes);
   assert.equal((await workflow.installVerifiedAssetPackage(fbxManifest,fbxInstalled.plan,fbxOpts)).reused,3);
   for(const version of [7400,7500]){
      rows[1][3]=binaryFbx(version,binaryRoots);fs.writeFileSync(path.join(root,rows[1][1]),rows[1][3]);
      await assert.rejects(()=>workflow.collectAssetPackage('{}',{project,request:fbxRequest}),/FBX media dependency is missing or not indexed/);
      const plan=await workflow.collectAssetPackage('{}',opts);
      assert.equal(plan.manifest.version,9);assert.equal(plan.files.size,3);
      assert(plan.manifest.warnings.some(w=>w.includes('embedded media')));
      const folder=path.join(project,'fbx-binary-'+version+'.spline-package'),manifest=path.join(folder,'manifest.json');
      workflow.writeAssetPackage(folder,plan,{project});
      const verified=workflow.readVerifiedAssetPackage(manifest);assert.equal(verified.files.size,3);
      const original=fs.readFileSync(manifest),missing=JSON.parse(original);
      missing.entries=missing.entries.filter(e=>e.uuid!==imageId);missing.files=missing.files.filter(e=>e.sourceUuid!==imageId);
      fs.writeFileSync(manifest,JSON.stringify(missing));assert.throws(()=>workflow.readVerifiedAssetPackage(manifest),/Missing FBX media dependency/);
      fs.writeFileSync(manifest,original);
      const old=JSON.parse(original);old.version=4;old.coverage='explicit-uuid-and-local-model-resources';
      fs.writeFileSync(manifest,JSON.stringify(old));assert.equal(workflow.readVerifiedAssetPackage(manifest).files.size,3);
      fs.writeFileSync(manifest,original);
      // Reset simulated destination to exercise the real installer for both widths.
      fs.rmSync(fbxRoot,{recursive:true});fs.mkdirSync(fbxRoot);fbxIndexed=false;
      const approval=await workflow.planAssetPackageImport(verified,fbxOpts);assert(approval.canPrepareInstall);
      const installed=await workflow.installVerifiedAssetPackage(manifest,approval,fbxOpts);assert.equal(installed.installed,3);
      for(const [id,name,,bytes] of rows.filter(r=>r[0]!==binId))assert.deepEqual(fs.readFileSync(path.join(fbxRoot,name)),bytes);
      assert.equal((await workflow.installVerifiedAssetPackage(manifest,installed.plan,fbxOpts)).reused,3);
   }
   // Proven linked embedded media needs no external source or invented UUID.
   rows[1][3]=linkedFbx(7500);fs.writeFileSync(path.join(root,rows[1][1]),rows[1][3]);
   const embeddedPlan=await workflow.collectAssetPackage('{}',{project,request:fbxRequest});
   assert.equal(embeddedPlan.manifest.version,9);assert.equal(embeddedPlan.files.size,2);
   assert(embeddedPlan.manifest.warnings.some(w=>w.includes('embedded media paths recognized')));
   const embeddedFolder=path.join(project,'embedded.spline-package'),embeddedManifest=path.join(embeddedFolder,'manifest.json');
   workflow.writeAssetPackage(embeddedFolder,embeddedPlan,{project});
   const embeddedVerified=workflow.readVerifiedAssetPackage(embeddedManifest);assert.equal(embeddedVerified.files.size,2);
   fs.rmSync(fbxRoot,{recursive:true});fs.mkdirSync(fbxRoot);fbxIndexed=false;
   const embeddedApproval=await workflow.planAssetPackageImport(embeddedVerified,fbxOpts);assert(embeddedApproval.canPrepareInstall);
   const embeddedInstalled=await workflow.installVerifiedAssetPackage(embeddedManifest,embeddedApproval,fbxOpts);assert.equal(embeddedInstalled.installed,2);
   assert.deepEqual(fs.readFileSync(path.join(fbxRoot,rows[1][1])),rows[1][3]);assert(!fs.existsSync(path.join(fbxRoot,rows[3][1])));
   // A changed source losing the OO relationship must not pass current verification,
   // even if its manifest source hash and length are updated.
   const altered=linkedFbx(7500,{edge:false}),manifestEdit=JSON.parse(fs.readFileSync(embeddedManifest)),fileEdit=manifestEdit.files.find(f=>f.sourceUuid===modelId);
   fs.writeFileSync(path.join(embeddedFolder,fileEdit.path),altered);fileEdit.bytes=altered.length;fileEdit.sha256=require('node:crypto').createHash('sha256').update(altered).digest('hex');
   fs.writeFileSync(embeddedManifest,JSON.stringify(manifestEdit));assert.throws(()=>workflow.readVerifiedAssetPackage(embeddedManifest),/Missing FBX media dependency/);
   rows[1][3]=linkedAsciiFbx({split:true});fs.writeFileSync(path.join(root,rows[1][1]),rows[1][3]);
   const asciiEmbeddedPlan=await workflow.collectAssetPackage('{}',{project,request:fbxRequest});
   assert.equal(asciiEmbeddedPlan.manifest.version,9);assert.equal(asciiEmbeddedPlan.files.size,2);
   const asciiFolder=path.join(project,'ascii-embedded.spline-package'),asciiManifest=path.join(asciiFolder,'manifest.json');
   workflow.writeAssetPackage(asciiFolder,asciiEmbeddedPlan,{project});
   const asciiVerified=workflow.readVerifiedAssetPackage(asciiManifest);assert.equal(asciiVerified.files.size,2);
   fs.rmSync(fbxRoot,{recursive:true});fs.mkdirSync(fbxRoot);fbxIndexed=false;
   const asciiApproval=await workflow.planAssetPackageImport(asciiVerified,fbxOpts);assert(asciiApproval.canPrepareInstall);
   const asciiInstalled=await workflow.installVerifiedAssetPackage(asciiManifest,asciiApproval,fbxOpts);assert.equal(asciiInstalled.installed,2);
   assert.deepEqual(fs.readFileSync(path.join(fbxRoot,rows[1][1])),rows[1][3]);
   assert(!fs.existsSync(path.join(fbxRoot,rows[3][1])));
   // V9 path-only images and FBX media: no UUID, no metadata, exact reference coverage.
   const mediaImage=path.join(root,rows[3][1]),mediaAudio=path.join(root,'models/clip.wav');
   const mediaImageBytes=fs.readFileSync(mediaImage);
   const noMediaRequest=async(ch,method,id)=>{
      if(id===imageId||method==='query-uuid'&&id==='db://assets/'+rows[3][1])return null;
      return gltfRequest(ch,method,id);
   };
   const mediaOpts={project,request:noMediaRequest};
   rows[1][3]=fbx(fbxBody);fs.writeFileSync(path.join(root,rows[1][1]),rows[1][3]);
   await assert.rejects(()=>workflow.collectAssetPackage('{}',mediaOpts),/missing or not indexed/);
   fs.unlinkSync(mediaImage+'.meta');fs.unlinkSync(mediaImage);
   await assert.rejects(()=>workflow.collectAssetPackage('{}',mediaOpts),/missing or not indexed/);
   fs.writeFileSync(mediaImage,mediaImageBytes);fs.writeFileSync(mediaAudio,Buffer.from('RIFF fixture WAV sidecar'));
   for(const [label,ext,modelBytes,audio] of [
       ['gltf','.gltf',gltf(modelDoc),false],
       ['glb','.glb',glb(glbDoc,Buffer.alloc(5)),false],
       ['ascii','.fbx',fbx(fbxBody+'\nObjects: { Video: 1234 { FileName: "clip.wav" } }'),true],
       ['binary','.fbx',binaryFbx(7500,[...binaryRoots,{name:'Objects',children:[{name:'Video',children:[fbField('FileName','clip.wav')]}]}]),true]
   ]){
      const previous=rows[1][1];fs.unlinkSync(path.join(root,previous));fs.unlinkSync(path.join(root,previous+'.meta'));
      rows[1][1]='models/model'+ext;rows[1][3]=modelBytes;
      fs.writeFileSync(path.join(root,rows[1][1]),modelBytes);fs.writeFileSync(path.join(root,rows[1][1]+'.meta'),JSON.stringify({uuid:modelId}));
      const plan=await workflow.collectAssetPackage('{}',mediaOpts);
      assert.equal(plan.manifest.version,9);assert.equal(plan.files.size,4);
      assert.deepEqual(plan.manifest.files.filter(f=>f.sourceUuid===null).map(f=>f.path).sort(),['assets/'+rows[3][1],...(audio?['assets/models/clip.wav']:[])].sort());
      assert(!plan.manifest.entries.some(e=>e.uuid===imageId));
      const folder=path.join(project,'raw-media-'+label+'.spline-package'),manifest=path.join(folder,'manifest.json');
      workflow.writeAssetPackage(folder,plan,{project});
      const verified=workflow.readVerifiedAssetPackage(manifest);assert.equal(verified.files.size,4);
      assert(!fs.existsSync(path.join(folder,'assets',rows[3][1]+'.meta')));
      const original=fs.readFileSync(manifest),old=JSON.parse(original);
      old.version=8;old.coverage='explicit-uuid-local-model-media-and-unindexed-bin';
      fs.writeFileSync(manifest,JSON.stringify(old));assert.throws(()=>workflow.readVerifiedAssetPackage(manifest),/Invalid package file metadata/);
      fs.writeFileSync(manifest,original);
      const orphan=JSON.parse(original),extra='assets/textures/orphan.png';
      fs.writeFileSync(path.join(folder,extra),mediaImageBytes);
      orphan.files.push({...orphan.files.find(f=>f.path==='assets/'+rows[3][1]),path:extra});
      fs.writeFileSync(manifest,JSON.stringify(orphan));assert.throws(()=>workflow.readVerifiedAssetPackage(manifest),/Unreferenced unindexed/);
      fs.unlinkSync(path.join(folder,extra));fs.writeFileSync(manifest,original);
      const dest=path.join(project,'raw-media-dest-'+label),destRoot=path.join(dest,'assets');fs.mkdirSync(destRoot,{recursive:true});
      let indexed=false,generateMeta=false;
      const destination=async(ch,method,id)=>{
         if(method==='refresh-asset'){
             indexed=true;
             if(generateMeta&&fs.existsSync(path.join(destRoot,rows[3][1])))fs.writeFileSync(path.join(destRoot,rows[3][1]+'.meta'),JSON.stringify({uuid:imageId}));
             return true;
         }
         if(!indexed)return null;
         const row=rows.find(r=>method==='query-uuid'?'db://assets/'+r[1]===id:r[0]===id);
         if(!row||!fs.existsSync(path.join(destRoot,row[1])))return null;
         return noMediaRequest(ch,method,id);
      };
      const installOpts={project:dest,request:destination},approval=await workflow.planAssetPackageImport(verified,installOpts);assert(approval.canPrepareInstall);
      const installed=await workflow.installVerifiedAssetPackage(manifest,approval,installOpts);assert.equal(installed.installed,4);
      assert.deepEqual(fs.readFileSync(path.join(destRoot,rows[3][1])),mediaImageBytes);
      if(audio)assert.deepEqual(fs.readFileSync(path.join(destRoot,'models/clip.wav')),fs.readFileSync(mediaAudio));
      assert.equal((await workflow.installVerifiedAssetPackage(manifest,installed.plan,installOpts)).reused,4);
      if(label==='gltf'){
          fs.rmSync(destRoot,{recursive:true});fs.mkdirSync(destRoot);indexed=false;generateMeta=true;
          await assert.rejects(()=>workflow.installVerifiedAssetPackage(manifest,approval,installOpts),/rollback incomplete/);
          assert(fs.existsSync(path.join(destRoot,rows[3][1]))&&fs.existsSync(path.join(destRoot,rows[3][1]+'.meta')));
      }
   }
   rows[1][3]=linkedAsciiFbx({split:true});fs.writeFileSync(path.join(root,rows[1][1]),rows[1][3]);
   assert.equal((await workflow.collectAssetPackage('{}',mediaOpts)).files.size,2);
   fs.writeFileSync(mediaImage+'.meta',JSON.stringify({uuid:imageId}));
   const asciiAltered=linkedAsciiFbx({duplicateContent:true}),asciiEdit=JSON.parse(fs.readFileSync(asciiManifest)),asciiFile=asciiEdit.files.find(f=>f.sourceUuid===modelId);
   fs.writeFileSync(path.join(asciiFolder,asciiFile.path),asciiAltered);asciiFile.bytes=asciiAltered.length;asciiFile.sha256=require('node:crypto').createHash('sha256').update(asciiAltered).digest('hex');
   fs.writeFileSync(asciiManifest,JSON.stringify(asciiEdit));assert.throws(()=>workflow.readVerifiedAssetPackage(asciiManifest),/Missing FBX media dependency/);
 }finally{fs.rmSync(project,{recursive:true,force:true});delete require.cache[modulePath];}
 console.log('AUTHORING ASSET PACKAGE V2 PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
