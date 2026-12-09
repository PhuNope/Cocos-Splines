'use strict';
// Test-only frozen pre-sharing blossom restriction. Load an isolated copy
// of the compiled module with this one function replaced; all other
// arithmetic, validation and dependencies are identical. No runtime switch.
const fs=require('node:fs'),{createRequire}=require('node:module');
const original=String.raw`function restrict(c,from,to){
    const x=exactCubic(c);
    if(from===0&&to===1)return x;
    const blossom=(a,b,d)=>{
        const p=lerpPoint(x[0],x[1],a),q=lerpPoint(x[1],x[2],a),r=lerpPoint(x[2],x[3],a);
        return lerpPoint(lerpPoint(p,q,b),lerpPoint(q,r,b),d);
    };
    return [blossom(from,from,from),blossom(from,from,to),
        blossom(from,to,to),blossom(to,to,to)];
}
`;
function loadRestrictionPair(file){
 const source=fs.readFileSync(file,'utf8'),start=source.indexOf('function restrict('),end=source.indexOf('function intervalDifference(',start);
 if(start<0||end<=start||source.indexOf('function restrict(',start+1)>=0)throw Error('Restriction reference anchor changed.');
 function load(code){
  const m={exports:{}};
  new Function('require','module','exports',code+'\nmodule.exports.testRestrict=restrict;')(createRequire(file),m,m.exports);
  return m.exports;
 }
 return {optimized:load(source),reference:load(source.slice(0,start)+original+source.slice(end))};
}
module.exports={loadRestrictionPair};
