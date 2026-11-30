'use strict';
const assert=require('node:assert/strict');
const importer=require('../dist/SplineDensityMapImporter');
const {pngDimensions,rgbaDensityGrid,importPng}=importer;
function header(w,h){
 const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]).copy(b);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b;
}
const rgba=new Uint8ClampedArray([255,0,0,255,0,255,0,128,0,0,255,0,255,255,255,255]);
async function main(){
 assert.deepEqual(pngDimensions(header(2,2)),{width:2,height:2});
 assert.throws(()=>pngDimensions(header(4096,4096)),/dimensions/);
 assert.throws(()=>pngDimensions(Buffer.alloc(33)),/PNG/);
 assert.deepEqual(rgbaDensityGrid(rgba,2,2,2,'luminance').values,[.21,.72,.07,1]);
 assert.deepEqual(rgbaDensityGrid(rgba,2,2,2,'red').values,[1,0,0,1]);
 assert.deepEqual(rgbaDensityGrid(rgba,2,2,2,'green').values,[0,1,0,1]);
 assert.deepEqual(rgbaDensityGrid(rgba,2,2,2,'blue').values,[0,0,1,1]);
 assert.deepEqual(rgbaDensityGrid(rgba,2,2,2,'alpha').values,[1,.5,0,1]);
 assert.deepEqual(rgbaDensityGrid(rgba,2,2,1,'red'),{width:1,height:1,values:[.5]});
 const stripe=new Uint8ClampedArray(3*4);stripe[4]=255;
 assert.deepEqual(rgbaDensityGrid(stripe,3,1,2,'red'),{width:2,height:1,values:[.33,.33]});
 assert.throws(()=>rgbaDensityGrid(rgba,2,2,0));assert.throws(()=>rgbaDensityGrid(rgba,2,2,2,'bad'));
 let closed=0;
 const canvas={width:0,height:0,getContext(){return {drawImage(){},getImageData(){return {data:rgba};}}}};
 const file=new Blob([header(2,2)]);
 const adapter={decode:async()=>({width:2,height:2,close(){closed++;}}),canvas:()=>canvas};
 assert.deepEqual(await importPng(file,1,'red',adapter),{width:1,height:1,values:[.5]});
 assert.equal(closed,1);assert.equal(canvas.width,0);assert.equal(canvas.height,0);
 await assert.rejects(importPng(file,1,'red',{...adapter,decode:async()=>({width:3,height:2,close(){closed++;}})}),/dimensions differ/);assert.equal(closed,2);
 await assert.rejects(importPng(new Blob([header(4096,4096)]),1,'red',adapter),/dimensions/);
 await assert.rejects(importPng({size:16*1024*1024+1},1,'red',adapter),/16 MiB/);
 // Real Inspector event wiring with a controllable asynchronous image decoder.
 const panel=require('../dist/contributions/inspector/ObjectController'),model=require('../dist/SplinePopulationGraphVisualModel');
 const el=()=>({events:{},value:'',innerHTML:'',textContent:'',disabled:false,hidden:false,addEventListener(k,fn){this.events[k]=fn;},render(){},querySelectorAll(){return this.widgets||[];}});
 const inspector={$:{}},commits=[];
 for(const k of Object.keys(panel.$))inspector.$[k]=el();
 const graph=JSON.stringify({version:1,output:'o',nodes:[{id:'s',type:'spline'},{id:'c',input:'s',type:'count',count:4},{id:'t',input:'c',type:'textureDensity',texture:{width:1,height:1,values:[1],minU:-2,maxU:8,minV:3,maxV:9,flipV:true}},{id:'p',input:'t',type:'prefab',weights:[1]},{id:'o',input:'p',type:'output'}]});
 const dump={value:{usePopulationGraph:{value:true},populationGraphAsset:{value:null},populationGraphJson:{value:graph}}};
 inspector.$.p_populationGraphJson.dispatch=function(){commits.push(this.dump.value);};
 panel.ready.call(inspector);panel.update.call(inspector,dump);
 const select=id=>inspector.$.pgChain.events.click({target:{closest:()=>({dataset:{pgNode:id}})}});
 select('t');assert.equal(inspector.$.pgImport.disabled,false);
 const texture=model.parse(graph).nodes.find(n=>n.id==='t').texture;
 const field={dataset:{pgParam:'texture'},value:JSON.stringify(texture)},seed={dataset:{pgParam:'seed'},value:'91'};
 inspector.$.pgFields.widgets=[field,seed];
 inspector.$.pgPng.files=[file];inspector.$.pgResolution.value='2';inspector.$.pgChannel.value='red';
 const original=importer.importPng;
 try{
  importer.importPng=()=>Promise.resolve({width:2,height:2,values:[1,0,0,1]});
  await inspector.$.pgImport.events.click();
  assert.equal(commits.length,0);assert.deepEqual(JSON.parse(field.value),{...texture,width:2,height:2,values:[1,0,0,1]});
  let resolve;
  importer.importPng=()=>new Promise(r=>{resolve=r;});
  const pending=inspector.$.pgImport.events.click();const saved=field.value;select('c');resolve({width:1,height:1,values:[0]});await pending;
  assert.equal(field.value,saved);assert.equal(commits.length,0);assert.equal(inspector.$.pgImport.disabled,true);
  select('t');inspector.$.pgFields.widgets=[field,seed];inspector.$.pgPng.files=[file];
  const pending2=inspector.$.pgImport.events.click();field.value=JSON.stringify(texture);resolve({width:1,height:1,values:[0]});await pending2;
  assert.deepEqual(JSON.parse(field.value),texture);assert.match(inspector.$.pgMessage.textContent,/draft changed/);
  importer.importPng=()=>Promise.resolve({width:2,height:2,values:[1,0,0,1]});
  await inspector.$.pgImport.events.click();inspector.$.pgApply.events.click();
  assert.equal(commits.length,1);const n=model.parse(commits[0]).nodes.find(n=>n.id==='t');assert.equal(n.seed,91);assert.equal(n.texture.minU,-2);assert.equal(n.texture.flipV,true);
  dump.value.populationGraphAsset.value={uuid:'shared'};panel.update.call(inspector,dump);
  assert.equal(inspector.$.pgImport.disabled,true);await inspector.$.pgImport.events.click();assert.equal(commits.length,1);
 }finally{importer.importPng=original;panel.close.call(inspector);}
 console.log('DENSITY PNG IMPORT PASS: channel/area parity, bounds, decoder cleanup, draft-only commit and stale selection guard (offline adapter).');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
