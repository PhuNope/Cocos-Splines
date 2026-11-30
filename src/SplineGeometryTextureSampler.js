'use strict';
/** Pure CPU base-level texture sampling. Source bytes are top-origin opaque
 * RGBA8; normalized UV v=1 is the top. No image decoder, GPU or native assets.
 */
const MAX_SOURCE_PIXELS=4194304,MAX_SOURCE_EDGE=4096,MAX_UV=1e8;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const clamp=n=>Math.max(0,Math.min(1,n));
const srgbToLinear=Float64Array.from({length:256},(_,i)=>{
 const n=i/255;return n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4);
});
const linearToSrgb=n=>Math.round(255*(n<=.0031308?12.92*n:1.055*Math.pow(n,1/2.4)-.055));
function sourceTextureSamplers(slots,used,{linearFloat=false}={}){
 if(typeof linearFloat!=='boolean')throw Error('Invalid Source Texture sampling precision.');
 if(!Array.isArray(slots)||slots.length!==used.size||slots.length<1||slots.length>4)
  throw Error('Source Texture requires exact material slot images.');
 const samplers=new Map();let sourcePixels=0,colorSpace;
 for(const item of slots){
  if(!item||typeof item!=='object'||!used.has(item.slot)||samplers.has(item.slot)||
     !Object.keys(item).every(k=>['slot','width','height','pixels','wrapU','wrapV','filter','colorSpace','uvTransform','linearTint','filterEncoded'].includes(k))||
     !Number.isInteger(item.width)||!Number.isInteger(item.height)||item.width<1||item.height<1||
     item.width>MAX_SOURCE_EDGE||item.height>MAX_SOURCE_EDGE||
     !(item.pixels instanceof Uint8Array)||item.pixels.length!==item.width*item.height*4||
     !['clamp','repeat'].includes(item.wrapU)||!['clamp','repeat'].includes(item.wrapV)||
     !['nearest','bilinear'].includes(item.filter)||!['srgb','linear'].includes(item.colorSpace))
   throw Error('Invalid Source Texture slot image or sampler settings.');
  if(linearFloat&&item.colorSpace!=='linear')throw Error('Float Source Texture sampling requires linear data.');
  if(colorSpace!==undefined&&colorSpace!==item.colorSpace)throw Error('Source Texture slots must share one color space.');
  colorSpace=item.colorSpace;
  sourcePixels+=item.width*item.height;
  if(sourcePixels>MAX_SOURCE_PIXELS)throw Error('Source Texture aggregate pixel budget exceeded.');
  const transform=item.uvTransform===undefined?[1,1,0,0]:item.uvTransform;
  if(!Array.isArray(transform)||transform.length!==4||Array.from(transform).some(n=>!finite(n)||Math.abs(n)>10000))
   throw Error('Invalid Source Texture UV transform.');
  // Validate entire decoded image, not only sampled texels. Keep the opaque
  // contract shared by the gutter raster; transparent source is unsupported.
  for(let i=3;i<item.pixels.length;i+=4)if(item.pixels[i]!==255)
   throw Error('Source Texture requires opaque RGBA8 pixels.');
  const tint=item.linearTint??[1,1,1];
  if(!Array.isArray(tint)||tint.length!==3||Array.from(tint).some(v=>!finite(v)||v<0||v>1)||
     (item.filterEncoded!==undefined&&typeof item.filterEncoded!=='boolean')||
     (item.colorSpace!=='srgb'&&(item.linearTint!==undefined||item.filterEncoded===true)))throw Error('Invalid Source Texture tint or encoded filtering.');
  const {width:w,height:h,pixels,wrapU,wrapV,filter}=item;
  const [su,sv,ou,ov]=transform;
  const coord=(v,wrap)=>wrap==='repeat'?v-Math.floor(v):clamp(v);
  const index=(i,n,wrap)=>wrap==='repeat'?((i%n)+n)%n:Math.max(0,Math.min(n-1,i));
  const srgb=colorSpace==='srgb',encoded=item.filterEncoded===true;
  const tinted=tint.some(n=>n!==1);
  const decode=n=>{n/=255;return n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4);};
  // Internal sampling is synchronous; no writes to source or shared state.
  const sample=(u,v,dst,offset)=>{
   if(!finite(u)||!finite(v)||Math.abs(u)>MAX_UV+1||Math.abs(v)>MAX_UV+1)
    throw Error('Invalid interpolated Source UV.');
   const x=coord(u*su+ou,wrapU)*w,y=(1-coord(v*sv+ov,wrapV))*h;
   if(filter==='nearest'){
    const ix=index(Math.floor(x),w,wrapU),iy=index(Math.floor(y),h,wrapV),p=(iy*w+ix)*4;
    for(let k=0;k<3;k++)dst[offset+k]=tinted?linearToSrgb(srgbToLinear[pixels[p+k]]*tint[k]):pixels[p+k];
   }else{
    const fx=x-.5,fy=y-.5,ix=Math.floor(fx),iy=Math.floor(fy),tx=fx-ix,ty=fy-iy;
    const left=index(ix,w,wrapU),right=index(ix+1,w,wrapU);
    const top=index(iy,h,wrapV),bottom=index(iy+1,h,wrapV);
    const a=(top*w+left)*4,b=(top*w+right)*4,c=(bottom*w+left)*4,d=(bottom*w+right)*4;
    for(let k=0;k<3;k++){
     const linear=srgb&&!encoded;
     const A=linear?srgbToLinear[pixels[a+k]]:pixels[a+k],B=linear?srgbToLinear[pixels[b+k]]:pixels[b+k];
     const C=linear?srgbToLinear[pixels[c+k]]:pixels[c+k],D=linear?srgbToLinear[pixels[d+k]]:pixels[d+k];
     const value=(A+(B-A)*tx)*(1-ty)+(C+(D-C)*tx)*ty;
     dst[offset+k]=srgb?linearToSrgb(clamp((encoded?decode(value):value)*tint[k])):linearFloat?Math.max(0,Math.min(255,value)):Math.round(Math.max(0,Math.min(255,value)));
    }
   }
   dst[offset+3]=255;
  };
  samplers.set(item.slot,sample);
 }
 return {samplers,sourcePixels,colorSpace};
}
module.exports={sourceTextureSamplers,MAX_SOURCE_PIXELS,MAX_SOURCE_EDGE};
