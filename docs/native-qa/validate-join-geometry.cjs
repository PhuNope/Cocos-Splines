'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const {reviewJoinGeometry}=require('../../dist/SplineJunctionRouteEditor');
const PREFIX='[CocosSplinesJoinGeometryParity] ',MAX=262144;
function parseReport(raw){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>MAX)throw Error('Join geometry evidence exceeds 256 KiB.');
 const s=raw.trim();if(s.startsWith('{'))return JSON.parse(s);
 const lines=s.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 if(lines.length!==1)throw Error('Expected one Join geometry Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
if(require.main===module)try{
 if(process.argv.length!==3)throw Error('Usage: validate-join-geometry.cjs report.json');
 const file=process.argv[2],st=fs.lstatSync(file);
 if(!st.isFile()||st.size<=0||st.size>MAX)throw Error('Expected bounded regular evidence file.');
 const bytes=fs.readFileSync(file);if(bytes.length!==st.size)throw Error('Evidence changed during read.');
 const report=parseReport(bytes.toString('utf8')),review=reviewJoinGeometry(report);
 console.log(JSON.stringify({...review,rootUuid:report.rootUuid,sha256:crypto.createHash('sha256').update(bytes).digest('hex')},null,2));
 process.exitCode=review.status==='matched-reported-geometry'?0:1;
}catch(error){console.error(error.message);process.exitCode=2;}
module.exports={parseReport};
