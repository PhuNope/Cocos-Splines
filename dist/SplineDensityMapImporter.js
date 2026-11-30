'use strict';
// Editor-only PNG -> CPU density grid. No npm dependency, file writes or GPU readback.
const MAX_PIXELS=4194304,MAX_BYTES=16*1024*1024;
const CHANNELS=['luminance','red','green','blue','alpha'];
function dimensions(w,h){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096||w*h>MAX_PIXELS)
  throw Error('PNG dimensions exceed 4096 per edge or 4 Mi pixels.');
}
function pngDimensions(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<33||
    ![137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82].every((v,i)=>bytes[i]===v))
  throw Error('Choose a valid PNG image (IHDR missing).');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const width=view.getUint32(16),height=view.getUint32(20);dimensions(width,height);
 return {width,height};
}
/** Area-weighted downsample, preserving aspect ratio and never upsampling.
 * RGB channels are decoded 8-bit canvas values; no gamma linearization.
 * Alpha is independent; transparent RGB may be changed by canvas decoding.
 * Quantize to 0.01 to keep graph JSON compact. */
function rgbaDensityGrid(data,width,height,maxEdge=32,channel='luminance'){
 dimensions(width,height);
 if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==width*height*4)
  throw Error('Invalid decoded RGBA buffer.');
 if(!Number.isInteger(maxEdge)||maxEdge<1||maxEdge>64||!CHANNELS.includes(channel))
  throw Error('Invalid density import resolution/channel.');
 const scale=Math.min(1,maxEdge/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 const values=new Array(w*h);
 const component=CHANNELS.indexOf(channel)-1;
 for(let y=0;y<h;y++){
  const y0=y*height/h,y1=(y+1)*height/h;
  for(let x=0;x<w;x++){
   const x0=x*width/w,x1=(x+1)*width/w;let sum=0,area=0;
   for(let sy=Math.floor(y0);sy<Math.min(height,Math.ceil(y1));sy++){
    const wy=Math.min(sy+1,y1)-Math.max(sy,y0);
    for(let sx=Math.floor(x0);sx<Math.min(width,Math.ceil(x1));sx++){
     const weight=wy*(Math.min(sx+1,x1)-Math.max(sx,x0)),i=(sy*width+sx)*4;
     const sample=component>=0?data[i+component]:.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
     sum+=sample*weight;area+=weight;
    }
   }
   values[y*w+x]=Math.max(0,Math.min(1,Math.round(sum/(area*255)*100)/100));
  }
 }
 return {width:w,height:h,values};
}
async function importPng(file,maxEdge,channel,adapter={}){
 if(!file||!Number.isInteger(file.size)||file.size<33||file.size>MAX_BYTES||typeof file.slice!=='function')
  throw Error('Choose a PNG no larger than 16 MiB.');
 if(!Number.isInteger(maxEdge)||maxEdge<1||maxEdge>64||!CHANNELS.includes(channel))throw Error('Invalid density import settings.');
 const header=new Uint8Array(await file.slice(0,33).arrayBuffer()),size=pngDimensions(header);
 const decode=adapter.decode??(typeof createImageBitmap==='function'?f=>createImageBitmap(f):null);
 const canvasFactory=adapter.canvas??(typeof document!=='undefined'?()=>document.createElement('canvas'):null);
 if(!decode||!canvasFactory)throw Error('PNG decoding is unavailable in this Inspector environment.');
 let bitmap,canvas;
 try{
  bitmap=await decode(file);
  if(bitmap.width!==size.width||bitmap.height!==size.height)throw Error('Decoded PNG dimensions differ from IHDR.');
  canvas=canvasFactory();canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('Canvas 2D is unavailable.');
  ctx.drawImage(bitmap,0,0);
  return rgbaDensityGrid(ctx.getImageData(0,0,size.width,size.height).data,size.width,size.height,maxEdge,channel);
 }finally{
  try{bitmap?.close?.();}finally{if(canvas){canvas.width=0;canvas.height=0;}}
 }
}
module.exports={pngDimensions,rgbaDensityGrid,importPng};
