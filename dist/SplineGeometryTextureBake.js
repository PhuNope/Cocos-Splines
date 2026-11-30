'use strict';
/** CPU UV0 rasterizer for a single detached Geometry Graph output.
 * Pixel centers, half-open top-left edges, top-origin RGBA8 rows.
 * Reject sampled overlaps rather than silently overwriting another island.
 * No Scene, GPU, filesystem, source material or renderer mutation.
 */
const {sourceTextureSamplers}=require('./SplineGeometryTextureSampler');
const {ormTextureSamplers}=require('./SplineGeometryOrmSampler');
const {normalBakeSamplers}=require('./SplineGeometryNormalFrame');
const RESOLUTIONS=Object.freeze([64,128,256,512,1024,2048]);
const MAX_VERTICES=65536,MAX_INDICES=393216,MAX_WORK=32*1024*1024;
const DEFAULT_PALETTE=Object.freeze([[220,90,65,255],[66,155,225,255],[100,190,125,255],[220,185,80,255]].map(Object.freeze));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const edgeRaw=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
// Evaluate shared edges in canonical endpoint order to avoid asymmetric rounding.
const edge=(a,b,x,y)=>a[0]<b[0]||(a[0]===b[0]&&a[1]<=b[1])?edgeRaw(a,b,x,y):-edgeRaw(b,a,x,y);
// Opposite directions on a shared edge have complementary ownership.
const topLeft=(a,b)=>b[1]<a[1]||(b[1]===a[1]&&b[0]>a[0]);
const inside=(e,inclusive)=>e>0||(e===0&&inclusive);
function bakeGeometryTexture(geometry,{resolution=256,mode='materialId',palette=DEFAULT_PALETTE,albedoSlots,sourceTextureSlots,ormSlots,normalSlots,sourceTangents,destinationTangents}={}){
 if(!RESOLUTIONS.includes(resolution)||!['materialId','localNormal','constantAlbedo','sourceTexture','mixedAlbedo','sampledOrm','triangleNormal','vertexNormal'].includes(mode))
  throw Error('Invalid texture bake resolution or mode.');
 if(!Array.isArray(palette)||palette.length!==4||Array.from(palette).some(c=>!Array.isArray(c)||c.length!==4||Array.from(c).some(v=>!Number.isInteger(v)||v<0||v>255)||c[3]!==255))
  throw Error('Texture bake palette requires four opaque RGBA8 colors.');
 const g=geometry;
 if(!g||!['positions','normals','uvs','indices'].every(k=>Array.isArray(g[k])))
  throw Error('Missing texture bake geometry.');
 const n=g.positions.length/3,m=g.indices.length;
 if(!Number.isInteger(n)||n<3||n>MAX_VERTICES||g.normals.length!==3*n||g.uvs.length!==2*n||
    m<3||m>MAX_INDICES||m%3!==0)throw Error('Texture bake geometry exceeds limits or has mismatched streams.');
 if(!Array.from(g.positions).every(v=>finite(v)&&Math.abs(v)<=1e8)||
    !Array.from(g.normals).every(v=>finite(v)&&Math.abs(v)<=1e8)||
    !Array.from(g.uvs).every(v=>finite(v)&&v>=-1e-8&&v<=1+1e-8)||
    !Array.from(g.indices).every(i=>Number.isInteger(i)&&i>=0&&i<n))
  throw Error('Texture bake requires finite geometry and UV0 inside the unit atlas.');
 const slots=g.triangleMaterialSlots;
 if(slots!==undefined&&(!Array.isArray(slots)||slots.length!==m/3||Array.from(slots).some(s=>!Number.isInteger(s)||s<0||s>3)))
  throw Error('Invalid texture bake material slots.');
 const mixed=mode==='mixedAlbedo',used=new Set(slots??[0]);
 const albedo=new Map();
 if(mode==='constantAlbedo'||mixed){
  if(!Array.isArray(albedoSlots)||albedoSlots.length>used.size||(!mixed&&albedoSlots.length!==used.size))
   throw Error('Constant Albedo requires exact material slot colors.');
  for(const item of albedoSlots){
   if(!item||!used.has(item.slot)||albedo.has(item.slot)||!Array.isArray(item.rgba)||item.rgba.length!==4||
      Array.from(item.rgba).some(v=>!Number.isInteger(v)||v<0||v>255)||item.rgba[3]!==255)
    throw Error('Invalid constant albedo slot color.');
   albedo.set(item.slot,item.rgba.slice());
  }
 }
 const texturedSlots=new Set([...used].filter(slot=>!albedo.has(slot)));
 let texture=null,samplingUvs=null;
 if(mixed&&(!Array.isArray(sourceTextureSlots)||sourceTextureSlots.length!==texturedSlots.size||
    Array.from(sourceTextureSlots).some(s=>!s||s.colorSpace!=='srgb'||!texturedSlots.has(s.slot))))
  throw Error('Mixed Albedo requires exact disjoint sRGB material slot sources.');
 if(mode==='sourceTexture'||(mixed&&texturedSlots.size)||mode==='sampledOrm'){
  samplingUvs=g.sourceUvs===undefined?g.uvs:g.sourceUvs;
  if(!Array.isArray(samplingUvs)||samplingUvs.length!==n*2||Array.from(samplingUvs).some(v=>!finite(v)||Math.abs(v)>1e8))
   throw Error('Invalid Source UV stream for texture bake.');
  texture=mode==='sampledOrm'?ormTextureSamplers(ormSlots,used):sourceTextureSamplers(sourceTextureSlots,texturedSlots);
 }
 const normalBake=mode==='triangleNormal'||mode==='vertexNormal'?normalBakeSamplers(g,normalSlots,used,
  {perVertex:mode==='vertexNormal',sourceTangents,destinationTangents}):null;
 if(mode==='localNormal')for(let i=0;i<n;i++)
  if(Math.hypot(...g.normals.slice(i*3,i*3+3))<1e-10)throw Error('Degenerate texture bake vertex normal.');
 const size=resolution,clamp=v=>Math.max(0,Math.min(1,v)),uvs=[];
 for(let i=0;i<n;i++)uvs.push([clamp(g.uvs[i*2])*size,(1-clamp(g.uvs[i*2+1]))*size]);
 // Preflight total bounding-box work before allocating the pixel buffers.
 const triangles=[];let work=0;
 for(let t=0;t<m;t+=3){
  let ids=g.indices.slice(t,t+3),[a,b,c]=ids.map(i=>uvs[i]);
  let area=edge(a,b,c[0],c[1]);
  if(!finite(area)||Math.abs(area)<1e-10)throw Error('Degenerate UV triangle at index '+t/3+'.');
  if(area<0){ids=[ids[0],ids[2],ids[1]];[a,b,c]=ids.map(i=>uvs[i]);area=-area;}
  const x0=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])-.5)),x1=Math.min(size-1,Math.floor(Math.max(a[0],b[0],c[0])-.5));
  const y0=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])-.5)),y1=Math.min(size-1,Math.floor(Math.max(a[1],b[1],c[1])-.5));
  work+=Math.max(0,x1-x0+1)*Math.max(0,y1-y0+1);
  if(work>MAX_WORK)throw Error('Texture bake raster work budget exceeded.');
  const slot=slots?.[t/3]??0;
  triangles.push({ids,a,b,c,area,x0,x1,y0,y1,slot,...(normalBake?{normalWriter:normalBake.triangle(ids,slot)}:{})});
 }
 const pixels=new Uint8Array(size*size*4),coverage=new Uint8Array(size*size);
 const materialPixels=[0,0,0,0];let covered=0,emptyTriangles=0;
 for(let t=0;t<triangles.length;t++){
  const {ids,a,b,c,area,x0,x1,y0,y1,slot}=triangles[t],ab=topLeft(a,b),bc=topLeft(b,c),ca=topLeft(c,a);
  let written=0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const px=x+.5,py=y+.5,e0=edge(b,c,px,py),e1=edge(c,a,px,py),e2=edge(a,b,px,py);
   if(!inside(e0,bc)||!inside(e1,ca)||!inside(e2,ab))continue;
   const index=y*size+x;
   if(coverage[index])throw Error('Overlapping UV texel at '+x+','+y+' (triangle '+t+').');
   coverage[index]=1;covered++;written++;materialPixels[slot]++;
   const dst=index*4;
   if(mode==='materialId')pixels.set(palette[slot],dst);
   else if(albedo.has(slot))pixels.set(albedo.get(slot),dst);
   else if(normalBake)triangles[t].normalWriter(e0/area,e1/area,e2/area,pixels,dst);
   else if(texture){
    const w0=e0/area,w1=e1/area,w2=e2/area;
    const u=samplingUvs[ids[0]*2]*w0+samplingUvs[ids[1]*2]*w1+samplingUvs[ids[2]*2]*w2;
    const v=samplingUvs[ids[0]*2+1]*w0+samplingUvs[ids[1]*2+1]*w1+samplingUvs[ids[2]*2+1]*w2;
    texture.samplers.get(slot)(u,v,pixels,dst);
   }else{
    const weights=[e0/area,e1/area,e2/area],normal=[0,0,0];
    for(let j=0;j<3;j++)for(let k=0;k<3;k++)normal[k]+=g.normals[ids[j]*3+k]*weights[j];
    const length=Math.hypot(...normal);
    if(length<1e-10||!finite(length))throw Error('Degenerate interpolated texture normal.');
    for(let k=0;k<3;k++)pixels[dst+k]=Math.round(clamp(normal[k]/length*.5+.5)*255);
    pixels[dst+3]=255;
   }
  }
  if(!written)emptyTriangles++;
 }
 if(!covered)throw Error('Texture bake has no covered texels at this resolution.');
 return {width:size,height:size,pixels,coverage,report:{mode,resolution,triangles:triangles.length,
  coveredPixels:covered,uncoveredPixels:size*size-covered,emptyTriangles,materialPixels,rasterWork:work,
  ...(texture?{sourcePixels:texture.sourcePixels,colorSpace:texture.colorSpace,sourceUvStream:g.sourceUvs===undefined?'uv0':'sourceUvs'}:{}),
  ...(mixed?{constantSlots:albedo.size,texturedSlots:texturedSlots.size,colorSpace:'srgb',sourcePixels:texture?.sourcePixels??0}:{}),
  ...(mode==='sampledOrm'?{channels:'ORM',constantSlots:texture.constantSlots,texturedSlots:texture.texturedSlots,pbrMaps:texture.pbrMaps,occlusionMaps:texture.occlusionMaps}:{}),
  ...(normalBake?{channels:'normal',colorSpace:'linear',basis:mode==='vertexNormal'?'indexed-vertex':'triangle-local',sourcePixels:normalBake.sourcePixels,
    constantSlots:normalBake.constantSlots,texturedSlots:normalBake.texturedSlots,sourceUvStream:g.sourceUvs===undefined?'uv0':'sourceUvs'}:{})}};
}

/** Bounded multi-source breadth-first dilation. Four-connected Manhattan
 * distance, row-major seed order, fixed left/right/up/down tie order.
 * Original coverage is never expanded; a separate padding mask is returned.
 * Each texel is enqueued at most once, even for the largest gutter.
 */
const MAX_GUTTER=32;
function validateRaster(raster){
 if(!raster||!RESOLUTIONS.includes(raster.width)||raster.width!==raster.height||
    !(raster.pixels instanceof Uint8Array)||raster.pixels.length!==raster.width*raster.height*4)
  throw Error('Invalid texture bake RGBA raster.');
 return raster.width;
}
function dilateTextureGutter(raster,gutterPixels=4){
 const size=validateRaster(raster),count=size*size;
 if(!Number.isInteger(gutterPixels)||gutterPixels<0||gutterPixels>MAX_GUTTER)
  throw Error('Texture gutter must be 0–32 pixels.');
 if(!(raster.coverage instanceof Uint8Array)||raster.coverage.length!==count)
  throw Error('Invalid texture bake coverage.');
 const pixels=new Uint8Array(raster.pixels),coverage=new Uint8Array(raster.coverage);
 const padding=new Uint8Array(count);
 let covered=0;
 for(let i=0;i<count;i++){
  if(coverage[i]!==0&&coverage[i]!==1)throw Error('Invalid texture bake coverage value.');
  if(coverage[i]){
   if(pixels[i*4+3]!==255)throw Error('Covered texture texels must be opaque.');
   covered++;
  }else if(pixels[i*4]||pixels[i*4+1]||pixels[i*4+2]||pixels[i*4+3])
   throw Error('Dilation requires an undilated transparent background.');
 }
 if(!covered)throw Error('Texture gutter requires covered texels.');
 let padded=0;
 if(gutterPixels&&covered<count){
  const queue=new Uint32Array(count);
  let head=0,tail=0;
  for(let i=0;i<count;i++)if(coverage[i])queue[tail++]=i;
  const visit=(from,to,depth)=>{
   if(coverage[to]||padding[to])return;
   padding[to]=depth;
   const src=from*4,dst=to*4;
   pixels[dst]=pixels[src];pixels[dst+1]=pixels[src+1];
   pixels[dst+2]=pixels[src+2];pixels[dst+3]=pixels[src+3];
   queue[tail++]=to;padded++;
  };
  while(head<tail){
   const i=queue[head++],depth=padding[i]+1;
   if(depth>gutterPixels)continue;
   const x=i%size;
   if(x>0)visit(i,i-1,depth);
   if(x<size-1)visit(i,i+1,depth);
   if(i>=size)visit(i,i-size,depth);
   if(i<count-size)visit(i,i+size,depth);
  }
 }
 return {width:size,height:size,pixels,coverage,padding,report:{
  ...raster.report,coveredPixels:covered,uncoveredPixels:count-covered,
  gutterPixels,paddedPixels:padded,transparentPixels:count-covered-padded,
  ...(Array.isArray(raster.report?.materialPixels)?{materialPixels:raster.report.materialPixels.slice()}:{})
 }};
}
module.exports={bakeGeometryTexture,dilateTextureGutter,RESOLUTIONS,MAX_GUTTER};
