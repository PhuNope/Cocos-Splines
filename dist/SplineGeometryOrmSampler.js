'use strict';
/** CPU-only linear ORM composition for builtin-standard v3.8.8.
 * Maps use the same detached RGBA8 sampler contract as sourceTexture.
 * No GPU, native material reads, file IO or specular intensity bake.
 */
const {sourceTextureSamplers,MAX_SOURCE_PIXELS,MAX_SOURCE_EDGE}=require('./SplineGeometryTextureSampler');
const unit=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
function ormTextureSamplers(slots,used){
 if(!Array.isArray(slots)||slots.length!==used.size||slots.length<1||slots.length>4)
  throw Error('ORM requires exact material slot descriptors.');
 const seen=new Set(),pbr=[],ao=[];let total=0;
 const params=Array.from(slots,s=>{
  if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).some(k=>!['slot','occlusionStrength','roughness','metallic','pbrMap','occlusionMap'].includes(k))||
     !used.has(s.slot)||seen.has(s.slot)||![s.occlusionStrength,s.roughness,s.metallic].every(unit))
   throw Error('Invalid ORM slot descriptor.');
  seen.add(s.slot);
  for(const [key,group] of [['pbrMap',pbr],['occlusionMap',ao]]){
   const image=s[key];
   if(image===undefined)continue;
   if(!image||typeof image!=='object'||Array.isArray(image)||image.slot!==s.slot||
      image.colorSpace!=='linear'||!Number.isInteger(image.width)||!Number.isInteger(image.height)||
      image.width<1||image.height<1||image.width>MAX_SOURCE_EDGE||image.height>MAX_SOURCE_EDGE)
    throw Error('ORM requires linear source map descriptors with matching slots.');
   total+=image.width*image.height;
   if(total>MAX_SOURCE_PIXELS)throw Error('ORM aggregate source pixel budget exceeded.');
   group.push(image);
  }
  return {slot:s.slot,occlusionStrength:s.occlusionStrength,roughness:s.roughness,metallic:s.metallic};
 });
 const make=maps=>maps.length?sourceTextureSamplers(maps,new Set(maps.map(m=>m.slot)),{linearFloat:true}).samplers:new Map();
 const pbrSamplers=make(pbr),aoSamplers=make(ao),samplers=new Map();
 const p=new Float64Array(4),a=new Float64Array(4);
 let constantSlots=0,texturedSlots=0;
 for(const s of params){
  const samplePbr=pbrSamplers.get(s.slot),sampleAo=aoSamplers.get(s.slot);
  if(samplePbr||sampleAo)texturedSlots++;else constantSlots++;
  samplers.set(s.slot,(u,v,dst,offset)=>{
   if(samplePbr)samplePbr(u,v,p,0);
   if(sampleAo)sampleAo(u,v,a,0);
   const sourceAo=sampleAo?a[0]:samplePbr?p[0]:255;
   dst[offset]=Math.round(255+(sourceAo-255)*s.occlusionStrength);
   dst[offset+1]=Math.round((samplePbr?p[1]:255)*s.roughness);
   dst[offset+2]=Math.round((samplePbr?p[2]:255)*s.metallic);
   dst[offset+3]=255;
  });
 }
 return {samplers,sourcePixels:total,colorSpace:'linear',constantSlots,texturedSlots,pbrMaps:pbr.length,occlusionMaps:ao.length};
}
module.exports={ormTextureSamplers};
