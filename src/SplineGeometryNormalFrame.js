'use strict';
/** Triangle-local UV derivative basis. This is NOT MikkTSpace or native
 * per-vertex tangent generation; use only where this basis is the contract.
 */
const {sourceTextureSamplers}=require('./SplineGeometryTextureSampler');
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const length=a=>Math.hypot(...a);
function unit(a,label){
 const l=length(a);
 if(!Number.isFinite(l)||l<1e-12)throw Error('Degenerate '+label+' for normal bake.');
 return a.map(v=>v/l);
}
function triangleUvDerivatives(positions,uvs,ids){
 const p=ids.map(i=>positions.slice(3*i,3*i+3)),uv=ids.map(i=>uvs.slice(2*i,2*i+2));
 const e1=sub(p[1],p[0]),e2=sub(p[2],p[0]),d1=sub(uv[1],uv[0]),d2=sub(uv[2],uv[0]);
 const area=length(cross(e1,e2)),scale=length(e1)*length(e2);
 if(!Number.isFinite(area)||!Number.isFinite(scale)||scale<1e-24||area<=scale*1e-10)
  throw Error('Degenerate position triangle for normal bake.');
 const det=d1[0]*d2[1]-d1[1]*d2[0],uvScale=length(d1)*length(d2);
 if(!Number.isFinite(det)||!Number.isFinite(uvScale)||uvScale<1e-24||Math.abs(det)<=uvScale*1e-10)
  throw Error('Degenerate UV derivatives for normal bake.');
 // Normalize derivatives before projecting. Direction and sign matter, not length.
 const sign=Math.sign(det);
 const tangent=unit(e1.map((v,i)=>sign*(v*d2[1]-e2[i]*d1[1])),'UV tangent');
 const bitangent=unit(e2.map((v,i)=>sign*(v*d1[0]-e1[i]*d2[0])),'UV bitangent');
 return {tangent,bitangent};
}
function orthonormalFrame(derivatives,normal){
 const n=unit(normal,'interpolated normal');
 const d=dot(n,derivatives.tangent),t=unit(derivatives.tangent.map((v,i)=>v-d*n[i]),'projected tangent');
 const b=cross(n,t),h=dot(b,derivatives.bitangent);
 if(!Number.isFinite(h)||Math.abs(h)<1e-8)throw Error('Ambiguous tangent handedness for normal bake.');
 return {tangent:t,bitangent:b.map(v=>v*Math.sign(h)),normal:n,handedness:Math.sign(h)};
}
function reprojectNormal(source,destination,sample){
 const s=unit(sample,'source map normal');
 const local=source.tangent.map((v,i)=>v*s[0]+source.bitangent[i]*s[1]+source.normal[i]*s[2]);
 return unit([dot(local,destination.tangent),dot(local,destination.bitangent),dot(local,destination.normal)],'destination normal');
}
/** Validate detached XYZW and interpolate orthonormal per-vertex frames.
 * No tangent regeneration in raster space: UV reflection changes lookup only.
 */
function validateVertexTangents(g,stream,label){
 const count=g.positions.length/3;
 if(!Array.isArray(stream)||stream.length!==count*4||Array.from(stream).some(v=>!finite(v)))
  throw Error('Invalid '+label+' tangent stream for normal bake.');
 for(let i=0;i<count;i++){
  const n=unit(g.normals.slice(i*3,i*3+3),'vertex normal'),t=stream.slice(i*4,i*4+3),w=stream[i*4+3];
  if(Math.abs(length(t)-1)>1e-5||Math.abs(dot(n,t))>1e-5||(w!==1&&w!==-1))
   throw Error(label+' tangents must be unit, orthogonal and signed XYZW.');
 }
 return stream;
}
function interpolatedVertexFrame(normals,tangents,weights){
 const n=unit(normals[0].map((v,k)=>v*weights[0]+normals[1][k]*weights[1]+normals[2][k]*weights[2]),'interpolated normal');
 const raw=tangents[0].slice(0,3).map((v,k)=>v*weights[0]+tangents[1][k]*weights[1]+tangents[2][k]*weights[2]);
 const d=dot(n,raw),t=unit(raw.map((v,i)=>v-d*n[i]),'interpolated tangent');
 const h=tangents[0][3];
 return {tangent:t,bitangent:cross(n,t).map(v=>v*h),normal:n,handedness:h};
}
function normalBakeSamplers(g,slots,used,{perVertex=false,sourceTangents,destinationTangents}={}){
 const sourceStream=perVertex?validateVertexTangents(g,sourceTangents,'Source'):null;
 const destinationStream=perVertex?validateVertexTangents(g,destinationTangents,'Destination'):null;
 if(!Array.isArray(slots)||slots.length!==used.size||slots.length<1||slots.length>4)
  throw Error('Normal bake requires exact material slot descriptors.');
 const seen=new Set(),maps=[],strengths=new Map();
 for(const s of slots){
  if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).some(k=>!['slot','normalMap','normalStrength'].includes(k))||!used.has(s.slot)||seen.has(s.slot))
   throw Error('Invalid normal bake slot descriptor.');
  seen.add(s.slot);
  // Omitted strength preserves the existing detached CPU contract.
  const strength=s.normalStrength===undefined?1:s.normalStrength;
  if(!finite(strength)||strength<0||strength>5||s.normalMap===undefined&&s.normalStrength!==undefined)
   throw Error('Invalid normal strength: expected a mapped slot and finite value in [0,5].');
  strengths.set(s.slot,strength);
  if(s.normalMap!==undefined){
   if(!s.normalMap||s.normalMap.slot!==s.slot||s.normalMap.colorSpace!=='linear')
    throw Error('Normal bake requires linear source maps with matching slots.');
   maps.push(s.normalMap);
  }
 }
 const texture=maps.length?sourceTextureSamplers(maps,new Set(maps.map(m=>m.slot)),{linearFloat:true}):null;
 const sourceUvs=g.sourceUvs===undefined?g.uvs:g.sourceUvs;
 if(!Array.isArray(sourceUvs)||sourceUvs.length!==g.uvs.length||Array.from(sourceUvs).some(v=>!finite(v)||Math.abs(v)>1e8))
  throw Error('Invalid Source UV stream for normal bake.');
 const rgba=new Float64Array(4);
 // Preflight geometry and basis per triangle before raster allocation.
 function triangle(ids,slot){
  const dest=perVertex?null:triangleUvDerivatives(g.positions,g.uvs,ids);
  const srcSample=texture?.samplers.get(slot),strength=strengths.get(slot);
  const src=srcSample&&!perVertex?triangleUvDerivatives(g.positions,sourceUvs,ids):null;
  const normals=ids.map(i=>unit(g.normals.slice(i*3,i*3+3),'vertex normal'));
  // Reject invalid corner bases even if a tiny triangle gets no texel.
  let srcT,dstT;
  if(perVertex){
   // Source/destination basis must have a single handedness per triangle.
   srcT=ids.map(i=>sourceStream.slice(i*4,i*4+4));dstT=ids.map(i=>destinationStream.slice(i*4,i*4+4));
   if([srcT,dstT].some(a=>a.some(v=>v[3]!==a[0][3])))throw Error('Mixed tangent handedness within normal bake triangle.');
   for(const weights of [[1,0,0],[0,1,0],[0,0,1]]){interpolatedVertexFrame(normals,srcT,weights);interpolatedVertexFrame(normals,dstT,weights);}
  }else for(const n of normals){orthonormalFrame(dest,n);if(src)orthonormalFrame(src,n);}
  const uv=ids.map(i=>sourceUvs.slice(i*2,i*2+2));
  return (w0,w1,w2,dst,offset)=>{
   const normal=normals[0].map((v,k)=>v*w0+normals[1][k]*w1+normals[2][k]*w2);
   const weights=[w0,w1,w2];
   const destination=perVertex?interpolatedVertexFrame(normals,dstT,weights):orthonormalFrame(dest,normal);
   if(!srcSample){dst.set([128,128,255,255],offset);return;}
   const source=perVertex?interpolatedVertexFrame(normals,srcT,weights):orthonormalFrame(src,normal);
   const u=uv[0][0]*w0+uv[1][0]*w1+uv[2][0]*w2,v=uv[0][1]*w0+uv[1][1]*w1+uv[2][1]*w2;
   srcSample(u,v,rgba,0);
   // Creator 3.8.8 CalculateNormalFromTangentSpace scales decoded X/Y,
   // not Z, before the final normalization. Apply after float filtering,
   // before basis conversion; destination material uses unit strength.
   // Keep the existing canonical flat-texel convention.
   const sample=rgba[0]===128&&rgba[1]===128&&rgba[2]===255?[0,0,1]:
    [(rgba[0]/127.5-1)*strength,(rgba[1]/127.5-1)*strength,rgba[2]/127.5-1];
   const result=reprojectNormal(source,destination,sample);
   for(let k=0;k<3;k++)dst[offset+k]=Math.round(Math.max(0,Math.min(1,result[k]*.5+.5))*255);
   dst[offset+3]=255;
  };
 }
 return {triangle,sourcePixels:texture?.sourcePixels??0,texturedSlots:maps.length,constantSlots:slots.length-maps.length};
}
module.exports={triangleUvDerivatives,orthonormalFrame,reprojectNormal,normalBakeSamplers,interpolatedVertexFrame};
