'use strict';
const assert=require('node:assert/strict');
const {ormTextureSamplers}=require('../dist/SplineGeometryOrmSampler');
const {bakeGeometryTexture,dilateTextureGutter}=require('../dist/SplineGeometryTextureBake');
const {encodeBakedTexturePng}=require('../dist/SplineGeometryTexturePng');
const {decodeSourcePng}=require('../dist/SplineGeometryTexturePngDecode');
const image=(slot,pixels,filter='nearest')=>({slot,width:pixels.length/4,height:1,pixels:new Uint8Array(pixels),wrapU:'clamp',wrapV:'clamp',filter,colorSpace:'linear'});
const pbr=image(0,[20,101,201,255,220,102,202,255],'bilinear');
const ao=image(0,[50,7,19,255,150,9,11,255],'bilinear');
const base={slot:0,occlusionStrength:.5,roughness:.5,metallic:.25};
const sample=(slot,u=.5,v=.5)=>{
 const {samplers}=ormTextureSamplers([slot],new Set([slot.slot])),out=new Uint8Array(4);
 samplers.get(slot.slot)(u,v,out,0);return [...out];
};
assert.deepEqual(sample(base),[255,128,64,255]);
assert.deepEqual(sample({...base,pbrMap:pbr}),[188,51,50,255]);
assert.deepEqual(sample({...base,pbrMap:pbr,occlusionMap:ao}),[178,51,50,255]);
assert.deepEqual(sample({...base,occlusionMap:ao}),[178,128,64,255]);
assert.deepEqual(sample({...base,pbrMap:pbr,occlusionStrength:0}),[255,51,50,255]);
assert.deepEqual(sample({...base,pbrMap:pbr,occlusionStrength:1}),[120,51,50,255]);
// Fractional linear filter result multiplied before rounding (101.5*.25=25.375).
assert.equal(sample({...base,pbrMap:pbr,roughness:.25})[1],25);
const repeat={...pbr,wrapU:'repeat',uvTransform:[1,1,.5,0]};
assert.deepEqual(sample({...base,pbrMap:repeat},.25),[238,51,51,255]);
const g={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),
 uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2],triangleMaterialSlots:[0,2],
 sourceUvs:[.5,.5,.5,.5,.5,.5,.5,.5]};
const slots=[{...base,pbrMap:pbr,occlusionMap:ao},{slot:2,occlusionStrength:0,roughness:1,metallic:0}];
const opts={resolution:64,mode:'sampledOrm',ormSlots:slots};
const before=JSON.stringify({g,slots}),r=bakeGeometryTexture(g,opts);
assert.equal(r.report.coveredPixels,4096);
assert.equal(r.report.sourcePixels,4);assert.equal(r.report.colorSpace,'linear');
assert.equal(r.report.channels,'ORM');assert.equal(r.report.pbrMaps,1);assert.equal(r.report.occlusionMaps,1);
assert.equal(r.report.constantSlots,1);assert.equal(r.report.texturedSlots,1);
assert.deepEqual([...r.pixels.slice(63*64*4,(63*64+1)*4)],[178,51,50,255]);
assert.deepEqual([...r.pixels.slice(63*4,64*4)],[255,255,0,255]);
assert.deepEqual(bakeGeometryTexture(g,opts),r);
assert.deepEqual(decodeSourcePng(encodeBakedTexturePng(dilateTextureGutter(r,4))).pixels,r.pixels);
assert.equal(JSON.stringify({g,slots}),before);
for(const bad of [[],[base],[base,base],[base,{...slots[1],metallic:Infinity}],
 [{...base,pbrMap:{...pbr,colorSpace:'srgb'}},slots[1]],
 [{...base,pbrMap:{...pbr,slot:2}},slots[1]],
 [{...base,occlusionMap:null},slots[1]]])
 assert.throws(()=>bakeGeometryTexture(g,{...opts,ormSlots:bad}),/ORM/);
const large={...pbr,width:2048,height:2048,pixels:new Uint8Array(0)};
assert.throws(()=>ormTextureSamplers([{...base,pbrMap:large,occlusionMap:ao}],new Set([0])),/aggregate/);
assert.throws(()=>sample({...base,pbrMap:{...pbr,pixels:new Uint8Array(8)}}),/opaque/);
console.log('ORM SAMPLER V2 PASS: linear precision, AO override, multipliers, slot isolation, budgets, PNG.');
