'use strict';
/** Bounded static PNG decoder for material source images, no DOM/GPU/files.
 * 8-bit noninterlaced grayscale, RGB, indexed, gray-alpha and RGBA only.
 * Output is original encoded bytes, top-origin RGBA8, not color-managed.
 */
const {inflateSync}=require('node:zlib');
const {MAX_SOURCE_PIXELS,MAX_SOURCE_EDGE}=require('./SplineGeometryTextureSampler');
const {pngCrc32}=require('./SplinePngCrc');
const MAX_SOURCE_PNG_BYTES=17*1024*1024,MAX_CHUNKS=4096;
const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const CHANNELS={0:1,2:3,3:1,4:2,6:4};
function paeth(a,b,c){
 const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
 return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}
function decodeSourcePng(bytes,{maxPixels=MAX_SOURCE_PIXELS}={}){
 if(!Number.isInteger(maxPixels)||maxPixels<1||maxPixels>MAX_SOURCE_PIXELS)
  throw Error('Invalid source PNG pixel budget.');
 if(!(bytes instanceof Uint8Array)||bytes.length<45||bytes.length>MAX_SOURCE_PNG_BYTES)
  throw Error('Invalid source PNG size.');
 const input=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(!input.subarray(0,8).equals(SIGNATURE))throw Error('Invalid source PNG signature.');
 let width,height,type,channels,offset=8,chunkCount=0,phase=0,palette=null,transparency=null;
 const dataParts=[];let compressedBytes=0,ended=false;
 // Report color-related metadata without applying it. Host must explicitly
 // select supported color semantics (in particular ICC profiles are not used).
 const metadata={srgbIntent:null,gamma:null,hasICC:false,hasChromaticities:false};
 const seen=new Set();
 while(offset<input.length){
  if(++chunkCount>MAX_CHUNKS||input.length-offset<12)throw Error('Source PNG chunk limit or truncated chunk.');
  const size=input.readUInt32BE(offset),end=offset+12+size;
  if(end>input.length)throw Error('Truncated source PNG chunk.');
  const name=input.toString('latin1',offset+4,offset+8);
  if(!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(name))throw Error('Invalid source PNG chunk type.');
  const payload=input.subarray(offset+8,offset+8+size);
  if(pngCrc32(input.subarray(offset+4,offset+8),payload)!==input.readUInt32BE(offset+8+size))
   throw Error('Source PNG CRC mismatch: '+name+'.');
  offset=end;
  if(chunkCount===1&&name!=='IHDR')throw Error('Source PNG requires IHDR first.');
  if(phase===1&&name!=='IDAT')phase=2;
  if(name==='IHDR'){
   if(chunkCount!==1||size!==13)throw Error('Invalid source PNG IHDR.');
   width=payload.readUInt32BE(0);height=payload.readUInt32BE(4);type=payload[9];channels=CHANNELS[type];
   if(!width||!height||width>MAX_SOURCE_EDGE||height>MAX_SOURCE_EDGE||width*height>maxPixels)
    throw Error('Source PNG dimensions exceed pixel budget.');
   if(payload[8]!==8||!channels||payload[10]!==0||payload[11]!==0||payload[12]!==0)
    throw Error('Source PNG requires supported 8-bit noninterlaced format.');
  }else if(name==='PLTE'){
   if(phase!==0||palette||transparency||type===0||type===4||size<3||size>768||size%3)
    throw Error('Invalid source PNG palette.');
   palette=payload;
  }else if(name==='tRNS'){
   if(phase!==0||transparency||type===4||type===6||
      (type===0&&(size!==2||payload.readUInt16BE(0)>255))||
      (type===2&&(size!==6||[0,2,4].some(i=>payload.readUInt16BE(i)>255)))||
      (type===3&&(!palette||size<1||size>palette.length/3)))
    throw Error('Invalid source PNG transparency.');
   transparency=payload;
  }else if(name==='IDAT'){
   if(phase===2||type===3&&!palette)throw Error('Invalid source PNG IDAT order or missing palette.');
   phase=1;dataParts.push(payload);compressedBytes+=size;
  }else if(name==='IEND'){
   if(size!==0||!compressedBytes||offset!==input.length)throw Error('Invalid source PNG end or trailing bytes.');
   ended=true;break;
  }else if(['acTL','fcTL','fdAT'].includes(name)){
   throw Error('Animated source PNG is unsupported.');
  }else if(['sRGB','gAMA','iCCP','cHRM'].includes(name)){
   if(phase!==0||palette||seen.has(name))throw Error('Invalid source PNG color metadata order.');
   seen.add(name);
   if(name==='sRGB'){
    if(size!==1||payload[0]>3||metadata.hasICC)throw Error('Invalid source PNG sRGB metadata.');
    metadata.srgbIntent=payload[0];
   }else if(name==='gAMA'){
    if(size!==4||payload.readUInt32BE(0)===0)throw Error('Invalid source PNG gamma metadata.');
    metadata.gamma=payload.readUInt32BE(0)/100000;
   }else if(name==='cHRM'){
    if(size!==32)throw Error('Invalid source PNG chromaticity metadata.');
    metadata.hasChromaticities=true;
   }else{
    // ICC data is never inflated or interpreted here.
    const zero=payload.indexOf(0);
    if(zero<1||zero>79||zero+2>=size||payload[zero+1]!==0||metadata.srgbIntent!==null)
     throw Error('Invalid source PNG ICC metadata.');
    metadata.hasICC=true;
   }
  }else if(name[0]===name[0].toUpperCase()){
   throw Error('Unsupported critical source PNG chunk: '+name+'.');
  }
 }
 if(!ended)throw Error('Source PNG IEND missing.');
 const stride=width*channels,expected=(stride+1)*height;
 const compressed=Buffer.concat(dataParts,compressedBytes);
 let raw;
 try{
  const result=inflateSync(compressed,{maxOutputLength:expected,info:true});
  if(result.buffer.length!==expected||result.engine.bytesWritten!==compressed.length)
   throw Error('size or compressed trailing data mismatch');
  raw=result.buffer;
 }catch(error){throw Error('Source PNG inflate failed: '+String(error?.message||error));}
 const pixels=new Uint8Array(width*height*4);
 const previous=new Uint8Array(stride),row=new Uint8Array(stride);
 let p=0;
 for(let y=0;y<height;y++){
  const filter=raw[p++];
  if(filter>4)throw Error('Invalid source PNG row filter.');
  for(let x=0;x<stride;x++){
   const a=x>=channels?row[x-channels]:0,b=previous[x],c=x>=channels?previous[x-channels]:0;
   const predict=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);
   row[x]=(raw[p++]+predict)&255;
  }
  for(let x=0;x<width;x++){
   const s=x*channels,d=(y*width+x)*4;let r,g,b,a=255;
   if(type===0||type===4){
    r=g=b=row[s];a=type===4?row[s+1]:transparency&&r===transparency.readUInt16BE(0)?0:255;
   }else if(type===3){
    const i=row[s],k=i*3;
    if(k+2>=palette.length)throw Error('Source PNG palette index out of range.');
    r=palette[k];g=palette[k+1];b=palette[k+2];a=transparency?.[i]??255;
   }else{
    r=row[s];g=row[s+1];b=row[s+2];
    a=type===6?row[s+3]:transparency&&r===transparency.readUInt16BE(0)&&g===transparency.readUInt16BE(2)&&b===transparency.readUInt16BE(4)?0:255;
   }
   pixels[d]=r;pixels[d+1]=g;pixels[d+2]=b;pixels[d+3]=a;
  }
  previous.set(row);
 }
 return {width,height,pixels,metadata};
}
module.exports={decodeSourcePng,MAX_SOURCE_PNG_BYTES};
