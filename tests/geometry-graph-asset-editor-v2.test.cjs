'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
const root=path.resolve(__dirname,'..'),work=fs.mkdtempSync(path.join(os.tmpdir(),'spline-graph-editor-assets-'));
async function run(){
 let oldEditor=globalThis.Editor;
 const original=Module._load;
 const sharedGraph={version:1,nodes:[
  {id:'source',type:'spline'},
  {id:'ribbon',type:'ribbon',input:'source',width:7},
  {id:'output',type:'output',input:'ribbon'}
 ],output:'output'};
 let localGraph=JSON.stringify({...sharedGraph,
  nodes:sharedGraph.nodes.map(n=>n.type==='ribbon'?{...n,width:3}:n)});
 const graph={
  kind:'Splines.SplineGeometryGraphRenderer',enabled:true,
  useGraphAsset:true,graphAsset:{name:'SharedPreset',json:sharedGraph},
  get graphJson(){return localGraph;},set graphJson(x){localGraph=x;},
  activeGraphJson(){return this.useGraphAsset?JSON.stringify(this.graphAsset.json):this.graphJson;}
 };
 const rootScene={uuid:'scene',components:[],children:[],isValid:true};
 const node={uuid:'graph-node',components:[graph],children:[],parent:rootScene,isValid:true};
 rootScene.children.push(node);
 const cc={director:{getScene:()=>rootScene},js:{getClassName:c=>c.kind}};
 Module._load=function(name,parent,isMain){
  if(name==='cc')return cc;
  if(name==='./SplineExampleScene'&&parent?.filename.endsWith('scene.js'))
   return {queryExampleGalleryScene:()=>({})};
  if(name==='./SplineJunctionScene'&&parent?.filename.endsWith('scene.js'))
   return {createJunctionScene:()=>({})};
  return original.apply(this,arguments);
 };
 try{
  const scene=require(root+'/dist/scene.js');
  const read=scene.methods.queryGeometryGraphAsset('graph-node');
  assert.equal(read.ok,true);
  assert.equal(read.componentIndex,0);
  assert.equal(read.assetMode,true);
  assert.equal(read.assetName,'SharedPreset');
  assert.equal(JSON.parse(read.graphJson).nodes[1].width,7);
  assert.equal(JSON.parse(read.localGraphJson).nodes[1].width,3);
  assert.equal(scene.methods.queryGeometryGraphAsset('missing').ok,false);
  graph.enabled=false;
  assert.equal(scene.methods.queryGeometryGraphAsset('graph-node').ok,false);
  graph.enabled=true;
  let selected='graph-node',failField='',rejectSnapshot=false;
  let pendingSave=null,pendingImport=null,dialogSave=0,dialogImport=0;
  const requests=[];
  globalThis.Editor={
   Project:{path:work},
   Selection:{getSelected:()=>selected?[selected]:[]},
   Dialog:{
    save:async()=>{dialogSave++;return pendingSave??{canceled:true};},
    select:async()=>{dialogImport++;return pendingImport??{canceled:true};}
   },
   Message:{request:async (...args)=>{
    requests.push(args);
    if(args[0]==='scene'&&args[1]==='execute-scene-script'){
     const payload=args[2];assert.equal(payload.name,'cocos-splines');
     return scene.methods[payload.method](...payload.args);
    }
    if(args[0]==='scene'&&args[1]==='set-property'){
     const data=args[2],key=data.path.split('.').at(-1);
     assert.equal(data.uuid,'graph-node');
     assert.equal(data.record,false,'Graph import uses one final native snapshot');
     if(key===failField)throw Error('Injected Cocos property failure');
     graph[key]=data.dump.value;return true;
    }
    if(args[0]==='scene'&&args[1]==='snapshot'){
     if(rejectSnapshot)return false;
     return true;
    }
    throw Error('Unexpected Scene mutation: '+args.join(':'));
   }}
  };
  const ext=require(root+'/dist/main.js');
  const active=await ext.methods.queryGeometryGraphAsset();
  assert.equal(active.ok,true);
  assert.equal(active.assetMode,true);
  assert.equal((await ext.methods.exportGeometryGraphAsset()).canceled,true);
  const saved=path.join(work,'SharedGraph.json');
  pendingSave={canceled:false,filePath:saved};
  const exportResult=await ext.methods.exportGeometryGraphAsset();
  assert.equal(exportResult.ok,true);
  assert.equal(JSON.parse(fs.readFileSync(saved,'utf8')).nodes[1].width,7);
  assert.equal(graph.useGraphAsset,true,'Export must never modify component');
  assert.equal(graph.graphAsset.json.nodes[1].width,7);
  const again=await ext.methods.exportGeometryGraphAsset();
  assert.equal(again.ok,false,'Export must not overwrite an existing asset');
  assert.equal(fs.readFileSync(saved,'utf8').includes('"width": 7'),true);
  const copy=await ext.methods.copyGeometryGraphAssetToLocal();
  assert.equal(copy.ok,true);
  assert.equal(graph.useGraphAsset,false);
  assert.equal(JSON.parse(graph.graphJson).nodes[1].width,7);
  assert.equal(graph.graphAsset.json.nodes[1].width,7);
  assert.equal(requests.filter(r=>r[1]==='snapshot').length,1);
  assert.equal((await ext.methods.copyGeometryGraphAssetToLocal()).changed,false);
  const importedFile=path.join(work,'DifferentGraph.json');
  const newData={...sharedGraph,nodes:sharedGraph.nodes.map(n=>
   n.type==='ribbon'?{...n,width:12}:n)};
  fs.writeFileSync(importedFile,JSON.stringify(newData));
  pendingImport={canceled:false,filePaths:[importedFile]};
  const imported=await ext.methods.importGeometryGraphAsset();
  assert.equal(imported.ok,true);
  assert.equal(JSON.parse(graph.graphJson).nodes[1].width,12);
  assert.equal(graph.graphAsset.json.nodes[1].width,7);
  assert.equal(requests.filter(r=>r[1]==='snapshot').length,2);
  const previous=graph.graphJson;
  graph.useGraphAsset=true;
  failField='useGraphAsset';
  const failed=await ext.methods.importGeometryGraphAsset();
  assert.equal(failed.ok,false);
  assert.equal(graph.graphJson,previous,'Failed import must rollback local JSON');
  assert.equal(graph.useGraphAsset,true,'Failed import retains shared mode');
  failField='';
  rejectSnapshot=true;
  assert.equal((await ext.methods.copyGeometryGraphAssetToLocal()).ok,false);
  assert.equal(graph.graphJson,previous,'Snapshot rejection rolls back JSON');
  assert.equal(graph.useGraphAsset,true);
  rejectSnapshot=false;
  fs.writeFileSync(importedFile,'{bad');
  assert.equal((await ext.methods.importGeometryGraphAsset()).ok,false);
  assert.equal(graph.graphJson,previous);
  assert.equal(graph.useGraphAsset,true);
  selected='';
  const beforeDialog=dialogImport;
  assert.equal((await ext.methods.importGeometryGraphAsset()).ok,false);
  assert.equal(dialogImport,beforeDialog,'No file selector without selected Graph node');
  selected='graph-node';
  const assets=path.join(work,'assets');fs.mkdirSync(assets);
  let evaluated=0,confirmResponse=0,refreshFails=false,changeSelection=false;
  graph.snapshotGeometryForBake=()=>{evaluated++;return {outputs:[{outputId:'output',geometry:{
   positions:[0,0,0,1,0,0,0,1,0],normals:[0,0,1,0,0,1,0,0,1],uvs:[0,0,1,0,0,1],indices:[0,1,2]
  }}]};};
  Editor.Dialog.info=async()=>{if(changeSelection)selected='other';return {response:confirmResponse};};
  const originalRequest=Editor.Message.request;
  Editor.Message.request=async(...args)=>{
   if(args[0]==='asset-db'&&args[1]==='refresh-asset'){requests.push(args);return !refreshFails;}
   return originalRequest(...args);
  };
  const opts={outputId:'output',mode:'materialId',resolution:64,gutterPixels:4};
  const bake=()=>ext.methods.bakeGeometryGraphTexture(opts,'graph-node');
  pendingSave=null;assert.equal((await bake()).canceled,true);assert.equal(evaluated,0);
  pendingSave={filePath:path.join(assets,'texture.png')};confirmResponse=1;
  assert.equal((await bake()).canceled,true);assert.equal(evaluated,0);
  confirmResponse=0;changeSelection=true;
  assert.equal((await bake()).ok,false);assert.equal(evaluated,0);
  changeSelection=false;selected='graph-node';
  const beforeBake=requests.length,texture=await bake();
  assert.equal(texture.ok,true);assert.equal(texture.created,true);
  assert.equal(texture.report.outputId,'output');
  assert(fs.existsSync(pendingSave.filePath));
  assert(!requests.slice(beforeBake).some(r=>r[1]==='set-property'||r[1]==='snapshot'));
  assert.equal((await bake()).ok,false);
  pendingSave={filePath:path.join(assets,'normal.png')};refreshFails=true;
  const refreshError=await ext.methods.bakeGeometryGraphTexture({...opts,mode:'localNormal'},'graph-node');
  assert.equal(refreshError.created,true);assert.equal(refreshError.refreshPending,true);
  assert(fs.existsSync(pendingSave.filePath));
  assert.equal((await ext.methods.bakeGeometryGraphTexture(opts,'other')).ok,false);
  refreshFails=false;
  pendingSave={filePath:path.join(assets,'albedo.png')};
  graph.snapshotGeometryAlbedoForBake=id=>{const s=graph.snapshotGeometryForBake();assert.equal(id,'output');
   s.outputs[0].albedoSlots=[{slot:0,rgba:[5,100,200,255]}];return s;};
  const albedo=await ext.methods.bakeGeometryGraphTexture({...opts,mode:'constantAlbedo'},'graph-node');
  assert.equal(albedo.ok,true);assert.equal(albedo.report.mode,'constantAlbedo');
  assert(fs.existsSync(pendingSave.filePath));
  assert(requests.some(r=>r[2]?.method==='snapshotGeometryGraphAlbedoForBake'));
  const imageFile=path.join(assets,'source.png');
  const sourceRaster={width:64,height:64,pixels:new Uint8Array(64*64*4)};
  for(let i=0;i<4096;i++)sourceRaster.pixels.set([255,0,0,255],i*4);
  fs.writeFileSync(imageFile,require(root+'/dist/SplineGeometryTexturePng').encodeBakedTexturePng(sourceRaster));
  const prevRequest=Editor.Message.request;
  Editor.Message.request=async(...args)=>{
   if(args[0]==='asset-db'&&args[1]==='query-url')return 'db://assets/source.png';
   if(args[0]==='asset-db'&&args[1]==='query-path')return imageFile;
   return prevRequest(...args);
  };
  graph.snapshotGeometryTexturedAlbedoForBake=id=>{const s=graph.snapshotGeometryForBake();assert.equal(id,'output');
   s.outputs[0].sourceDescriptors=[{slot:0,imageUuid:'source-image-001',width:64,height:64,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace:'srgb',uvTransform:[1,-1,0,1],linearTint:[.5,1,1],filterEncoded:true}];return s;};
  pendingSave={filePath:path.join(assets,'textured.png')};
  const textured=await ext.methods.bakeGeometryGraphTexture({...opts,mode:'texturedAlbedo'},'graph-node');
  assert.equal(textured.ok,true);assert.equal(textured.report.mode,'texturedAlbedo');
  assert(fs.existsSync(pendingSave.filePath));
  graph.snapshotGeometryTexturedAlbedoForBake=id=>{const s=graph.snapshotGeometryForBake();assert.equal(id,'output');
   s.outputs[0].sourceDescriptors=[];s.outputs[0].albedoSlots=[{slot:0,rgba:[20,30,40,255]}];return s;};
  const requestBeforeConstant=Editor.Message.request;
  Editor.Message.request=async(...args)=>{if(args[0]==='asset-db'&&['query-url','query-path'].includes(args[1]))throw Error('Constant-only must not resolve images');return requestBeforeConstant(...args);};
  pendingSave={filePath:path.join(assets,'all-constant.png')};
  const allConstant=await ext.methods.bakeGeometryGraphTexture({...opts,mode:'texturedAlbedo'},'graph-node');
  assert.equal(allConstant.ok,true);assert.equal(allConstant.report.constantSlots,1);assert.equal(allConstant.report.sourcePixels,0);
  assert(fs.existsSync(pendingSave.filePath));
  graph.snapshotGeometryConstantOrmForBake=id=>{const s=graph.snapshotGeometryForBake();assert.equal(id,'output');
   s.outputs[0].ormSlots=[{slot:0,occlusion:1,roughness:.5,metallic:.25}];return s;};
  pendingSave={filePath:path.join(assets,'constant-orm.png')};
  const orm=await ext.methods.bakeGeometryGraphTexture({...opts,mode:'constantOrm'},'graph-node');
  assert.equal(orm.ok,true);assert.equal(orm.report.mode,'constantOrm');assert.equal(orm.report.colorSpace,'linear');
  assert(fs.existsSync(pendingSave.filePath));
  assert(requests.some(r=>r[2]?.method==='snapshotGeometryGraphConstantOrmForBake'));
  Editor.Message.request=prevRequest;
  const ormRequest=Editor.Message.request;
  Editor.Message.request=async(...args)=>{
   if(args[0]==='asset-db'&&args[1]==='query-url')return 'db://assets/source.png';
   if(args[0]==='asset-db'&&args[1]==='query-path')return imageFile;
   return ormRequest(...args);
  };
  graph.snapshotGeometrySampledOrmForBake=id=>{const s=graph.snapshotGeometryForBake();assert.equal(id,'output');
   const map={slot:0,imageUuid:'source-image-001',width:64,height:64,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace:'linear',uvTransform:[1,-1,0,1]};
   s.outputs[0].ormSlots=[{slot:0,occlusionStrength:.5,roughness:.5,metallic:.25,pbrMap:map,occlusionMap:map}];return s;};
  pendingSave={filePath:path.join(assets,'sampled-orm.png')};
  const sampledOrm=await ext.methods.bakeGeometryGraphTexture({...opts,mode:'sampledOrm'},'graph-node');
  assert.equal(sampledOrm.ok,true);assert.equal(sampledOrm.report.pbrMaps,1);assert.equal(sampledOrm.report.occlusionMaps,1);
  assert.equal(sampledOrm.report.colorSpace,'linear');assert(fs.existsSync(pendingSave.filePath));
  graph.snapshotGeometryEmissiveForBake=id=>{const s=graph.snapshotGeometryForBake();assert.equal(id,'output');
   s.outputs[0].sourceDescriptors=[{slot:0,imageUuid:'source-image-001',width:64,height:64,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace:'srgb',uvTransform:[1,-1,0,1],linearTint:[.5,1,1],filterEncoded:true}];
   s.outputs[0].albedoSlots=[];return s;};
  pendingSave={filePath:path.join(assets,'emissive.png')};
  const emissive=await ext.methods.bakeGeometryGraphTexture({...opts,mode:'emissive'},'graph-node');
  assert.equal(emissive.ok,true);assert.equal(emissive.report.channels,'emissive');assert.equal(emissive.report.colorSpace,'srgb');
  assert(fs.existsSync(pendingSave.filePath));
  const pkg=require(root+'/package.json');
  for(const key of ['import','export']){
   assert.deepEqual(pkg.contributions.messages[key+'-geometry-graph-asset'].methods,
    [key+'GeometryGraphAsset']);
  }
  assert.deepEqual(pkg.contributions.messages['copy-geometry-graph-to-local'].methods,
    ['copyGeometryGraphAssetToLocal']);
  assert(pkg.scripts.test.includes('geometry-graph-asset-editor-v2.test.cjs'));
  console.log('GEOMETRY GRAPH ASSET EDITOR V2 PASS: shared read-only query, exclusive export, import local copy, rollback, snapshot and missing/invalid file safety.');
 }finally{
  globalThis.Editor=oldEditor;
  Module._load=original;
  fs.rmSync(work,{recursive:true,force:true});
 }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
