'use strict';
/** Shared PNG CRC; processes views without allocating concatenated chunks. */
const table=new Uint32Array(256);
for(let i=0;i<256;i++){
 let c=i;
 for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);
 table[i]=c>>>0;
}
function pngCrc32(...parts){
 let c=0xffffffff;
 for(const part of parts)for(const byte of part)c=table[(c^byte)&255]^(c>>>8);
 return (c^0xffffffff)>>>0;
}
module.exports={pngCrc32};
