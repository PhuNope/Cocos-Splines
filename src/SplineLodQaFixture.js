'use strict';
// Synthetic, deterministic package for actual Creator import exercises.
// No project/scene dependencies and no source-renderer provenance.
const {buildPbrLodPackage,writeNewPbrLodPackage}=require('./SplineGeometryMeshBake');
function fixtureOutput(segments,variant){
 const positions=[],normals=[],uvs=[],indices=[],triangleMaterialSlots=[],t=[];
 for(let i=0;i<=segments;i++){
  const x=4*i/segments,y=variant==='alternate'?.125:0;
  for(let side=0;side<2;side++){
   positions.push(x,side+y,0);normals.push(0,0,1);uvs.push(i/segments,side);t.push(1,0,0,1);
  }
 }
 for(let i=0;i<segments;i++){
  const a=i*2,b=a+2;indices.push(a,b,a+1,b,b+1,a+1);triangleMaterialSlots.push(0,0);
 }
 return {outputId:'qaStrip',geometry:{positions,normals,uvs,indices,triangleMaterialSlots},sourceTangents:t,destinationTangents:t};
}
// Top-origin 2x2 source pixels, ordered TL, TR, BL, BR.
// Nearest source sampling isolates quadrant identity; exported sampler is
// still the encoder's linear/clamp/no-mip contract.
function quadrantMap(colors,colorSpace){
 return {slot:0,width:2,height:2,pixels:new Uint8Array(colors.flatMap(rgb=>[...rgb,255])),
  wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace};
}
function texturedDescriptors(alternate){
 const albedo=[[192,80,40],[50,160,80],[40,80,200],[220,185,75]];
 if(alternate)albedo[0]=[193,80,40];
 const normal=[[204,153,230],[128,179,244],[64,128,238],[128,38,218]];
 const orm=[[64,32,224],[160,224,32],[224,96,160],[96,176,96]];
 const emissive=[[180,20,10],[10,120,30],[20,40,160],[0,0,0]];
 return {albedo:{albedoSlots:[],sourceTextureSlots:[quadrantMap(albedo,'srgb')]},
  emissive:{albedoSlots:[],sourceTextureSlots:[quadrantMap(emissive,'srgb')]},
  ormSlots:[{slot:0,occlusionStrength:1,roughness:1,metallic:1,pbrMap:quadrantMap(orm,'linear')}],
  normalSlots:[{slot:0,normalStrength:1,normalMap:quadrantMap(normal,'linear')}]};
}
function buildLodQaFixture(variant='reference'){
 if(!['reference','alternate','texture-reference','texture-alternate'].includes(variant))throw Error('Unknown LOD QA fixture variant.');
 const levels=[4,2,1].map((segments,lodLevel)=>({lodLevel,outputs:[fixtureOutput(segments,variant)]}));
 levels[0].outputs[0]={...levels[0].outputs[0],
  albedo:{albedoSlots:[{slot:0,rgba:[192,80,40,255]}],sourceTextureSlots:[]},
  emissive:{albedoSlots:[{slot:0,rgba:[16,32,64,255]}],sourceTextureSlots:[]},
  ormSlots:[{slot:0,occlusionStrength:1,roughness:.5,metallic:.25}],normalSlots:[{slot:0}]};
 if(variant.startsWith('texture-'))Object.assign(levels[0].outputs[0],texturedDescriptors(variant==='texture-alternate'));
 const result=buildPbrLodPackage({levels},{mode:'pbrGlb',outputId:'qaStrip',resolution:64,gutterPixels:0,lodPack:true});
 return {...result,variant};
}
function writeLodQaFixture(lod0Path,assetsRoot,variant,options){
 const fixture=buildLodQaFixture(variant);
 const files=writeNewPbrLodPackage(lod0Path,assetsRoot,fixture.files,options);
 return {variant:fixture.variant,files,report:fixture.report};
}
module.exports={buildLodQaFixture,writeLodQaFixture};
