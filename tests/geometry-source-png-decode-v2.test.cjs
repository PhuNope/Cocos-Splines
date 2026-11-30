'use strict';
const assert=require('node:assert/strict');
const {deflateSync}=require('node:zlib');
const {decodeSourcePng,MAX_SOURCE_PNG_BYTES}=require('../dist/SplineGeometryTexturePngDecode');
const {encodeBakedTexturePng}=require('../dist/SplineGeometryTexturePng');
const {bakeGeometryTexture}=require('../dist/SplineGeometryTextureBake');
// Fixture CRC is deliberately independent of the shared production helper.
function crc32(data){
 let c=0xffffffff;
 for(const byte of data){c^=byte;for(let k=0;k<8;k++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;}
 return (c^0xffffffff)>>>0;
}
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
function chunk(name,data=Buffer.alloc(0)){
 const b=Buffer.alloc(12+data.length);b.writeUInt32BE(data.length);b.write(name,4);b.set(data,8);
 b.writeUInt32BE(crc32(b.subarray(4,8+data.length)),8+data.length);return b;
}
function header(w,h,type,depth=8,interlace=0){
 const b=Buffer.alloc(13);b.writeUInt32BE(w);b.writeUInt32BE(h,4);b[8]=depth;b[9]=type;b[12]=interlace;return chunk('IHDR',b);
}
const png=(head,...chunks)=>Buffer.concat([signature,head,...chunks,chunk('IEND')]);
const idat=raw=>chunk('IDAT',deflateSync(Buffer.from(raw)));
const decode=(type,row,extra=[],w=2,h=1)=>decodeSourcePng(png(header(w,h,type),...extra,idat(row)));
assert.deepEqual([...decode(0,[0,7,255]).pixels],[7,7,7,255,255,255,255,255]);
assert.deepEqual([...decode(0,[0,7,255],[chunk('tRNS',Buffer.from([0,7]))]).pixels],[7,7,7,0,255,255,255,255]);
assert.deepEqual([...decode(2,[0,1,2,3,4,5,6],[chunk('tRNS',Buffer.from([0,1,0,2,0,3]))]).pixels],[1,2,3,0,4,5,6,255]);
assert.deepEqual([...decode(4,[0,30,0,40,128]).pixels],[30,30,30,0,40,40,40,128]);
assert.deepEqual([...decode(6,[0,10,20,30,40,50,60,70,80]).pixels],[10,20,30,40,50,60,70,80]);
const palette=chunk('PLTE',Buffer.from([255,0,0,0,255,0,0,0,255]));
assert.deepEqual([...decode(3,[0,1,2],[palette,chunk('tRNS',Buffer.from([0,128]))]).pixels],[0,255,0,128,0,0,255,255]);
assert.throws(()=>decode(3,[0,1,2]),/palette/);
assert.throws(()=>decode(3,[0,3,0],[palette]),/palette index/);
// Exercise all 5 PNG filters, including first-row/left-edge zeros.
const w=3,h=5,bpp=3,stride=w*bpp;
const rows=Array.from({length:h},(_,y)=>Array.from({length:stride},(_,i)=>(y*79+i*61+31)%256));
const raw=[];
for(let y=0;y<h;y++){
 raw.push(y);
 for(let x=0;x<stride;x++){
  const a=x>=bpp?rows[y][x-bpp]:0,b=y?rows[y-1][x]:0,c=y&&x>=bpp?rows[y-1][x-bpp]:0;
  const q=a+b-c,ds=[a,b,c].map(n=>Math.abs(q-n));
  const pred=[0,a,b,Math.floor((a+b)/2),[a,b,c][ds.indexOf(Math.min(...ds))]][y];
  raw.push((rows[y][x]-pred+256)&255);
 }
}
const zipped=deflateSync(Buffer.from(raw));
const gamma=Buffer.alloc(4);gamma.writeUInt32BE(45455);
const source=png(header(w,h,2),chunk('sRGB',Buffer.from([0])),chunk('gAMA',gamma),
 chunk('IDAT',zipped.subarray(0,3)),chunk('IDAT',zipped.subarray(3)));
const before=Buffer.from(source),image=decodeSourcePng(source);
assert.equal(image.width,w);assert.equal(image.height,h);
assert.deepEqual(image.metadata,{srgbIntent:0,gamma:.45455,hasICC:false,hasChromaticities:false});
const expected=rows.flatMap(row=>Array.from({length:w},(_,x)=>[...row.slice(x*3,x*3+3),255]).flat());
assert.deepEqual([...image.pixels],expected);assert.deepEqual(source,before);
assert.deepEqual(decodeSourcePng(new Uint8Array(source)),image);
assert.throws(()=>decodeSourcePng(source,{maxPixels:14}),/pixel budget/);
assert.throws(()=>decodeSourcePng(source,{maxPixels:0}),/budget/);
const corrupt=Buffer.from(source);corrupt[29]^=1;
assert.throws(()=>decodeSourcePng(corrupt),/CRC mismatch/);
assert.throws(()=>decodeSourcePng(Buffer.concat([source,Buffer.from([0])])),/trailing/);
assert.throws(()=>decodeSourcePng(source.subarray(0,-12)),/IEND/);
assert.throws(()=>decodeSourcePng(source.subarray(0,-1)),/truncated|Truncated/);
assert.throws(()=>decodeSourcePng(png(header(4097,1,2),idat([0]))),/dimensions/);
assert.throws(()=>decodeSourcePng(png(header(4096,4096,2),idat([0]))),/dimensions/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2,16),idat([0]))),/noninterlaced/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2,8,1),idat([0]))),/noninterlaced/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),chunk('ABCD'),idat([0]))),/critical/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),chunk('acTL',Buffer.alloc(8)),idat([0]))),/Animated/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),idat([0,1,2,3,4,5,6]),chunk('tEXt'),idat([0]))),/IDAT order/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),idat([0,1,2,3,4,5,6,7]))),/inflate failed/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),idat([0,1,2,3,4,5]))),/inflate failed/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),chunk('IDAT',Buffer.concat([deflateSync(Buffer.alloc(7)),Buffer.from([1])])))),/inflate failed/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),idat([5,1,2,3,4,5,6]))),/row filter/);
assert.throws(()=>decodeSourcePng(new Uint8Array(MAX_SOURCE_PNG_BYTES+1)),/size/);
assert.throws(()=>decodeSourcePng(png(header(2,1,2),...Array(4096).fill(chunk('tEXt')),idat([0,1,2,3,4,5,6]))),/chunk limit/);
// Round-trip existing encoder and integrate actual decoded pixels with sampler.
const raster={width:64,height:64,pixels:new Uint8Array(64*64*4)};
for(let i=0;i<raster.pixels.length;i++)raster.pixels[i]=i%251;
assert.deepEqual(decodeSourcePng(encodeBakedTexturePng(raster)).pixels,raster.pixels);
const g={positions:[0,0,0,1,0,0,0,1,0,1,1,0],normals:Array(4).fill([0,0,1]).flat(),uvs:[0,0,1,0,0,1,1,1],indices:[0,1,2,1,3,2]};
const {metadata,...decoded}=image;
const tex=bakeGeometryTexture(g,{resolution:64,mode:'sourceTexture',sourceTextureSlots:[{...decoded,slot:0,wrapU:'clamp',wrapV:'clamp',filter:'nearest',colorSpace:'srgb'}]});
assert.deepEqual([...tex.pixels.slice(0,4)],expected.slice(0,4));
assert.deepEqual([...tex.pixels.slice(-4)],expected.slice(-4));
console.log('SOURCE PNG DECODE V2 PASS: 8-bit formats, filters, CRC, bounded inflate, metadata and sampler integration.');
