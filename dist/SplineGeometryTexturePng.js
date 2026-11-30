'use strict';
/** Editor main-process PNG encoder. Only RGBA8, filter 0, no color-space
 * metadata: importers must explicitly choose color/data texture semantics.
 * No third-party dependency, disk write, or GPU readback.
 */
const {deflateSync}=require('node:zlib');
const {RESOLUTIONS}=require('./SplineGeometryTextureBake');
const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const MAX_PNG_BYTES=17*1024*1024;
const crcTable=new Uint32Array(256);
for(let i=0;i<256;i++){
 let c=i;
 for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);
 crcTable[i]=c>>>0;
}
function chunk(type,data){
 const header=Buffer.alloc(8),footer=Buffer.alloc(4);
 header.writeUInt32BE(data.length,0);header.write(type,4,4,'ascii');
 let crc=0xffffffff;
 for(let i=4;i<8;i++)crc=crcTable[(crc^header[i])&255]^(crc>>>8);
 for(const byte of data)crc=crcTable[(crc^byte)&255]^(crc>>>8);
 footer.writeUInt32BE((crc^0xffffffff)>>>0,0);
 return [header,data,footer];
}
function encodeBakedTexturePng(raster){
 if(!raster||!RESOLUTIONS.includes(raster.width)||raster.height!==raster.width||
    !(raster.pixels instanceof Uint8Array)||raster.pixels.length!==raster.width*raster.height*4)
  throw Error('Invalid PNG texture raster.');
 const {width,height,pixels}=raster,stride=width*4;
 const raw=Buffer.alloc((stride+1)*height);
 for(let y=0;y<height;y++)raw.set(pixels.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
 const ihdr=Buffer.alloc(13);
 ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;
 const compressed=deflateSync(raw,{level:6});
 const output=Buffer.concat([SIGNATURE,...chunk('IHDR',ihdr),...chunk('IDAT',compressed),...chunk('IEND',Buffer.alloc(0))]);
 if(output.length>MAX_PNG_BYTES)throw Error('Encoded texture exceeds PNG byte budget.');
 return output;
}
module.exports={encodeBakedTexturePng,MAX_PNG_BYTES};
