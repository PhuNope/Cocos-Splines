'use strict';
const assert=require('node:assert/strict');
const {template,parse,inspect,review,CELLS,ENV}=require('../docs/native-qa/review-frozen-frame-rejection.cjs');
const m=template();m.buildSha='a'.repeat(40);for(const k of ENV)m.environment[k]='synthetic';
function fixture(cell,i){
 const [caseId,shape,dir]=cell.split('/'),direction=dir==='forward'?1:-1,p=direction===1?.2:.8;
 const z=u=>10*u*u*(3-2*u),lengths=Array.from({length:33},(_,i)=>z(i/32));
 const k=lengths.findIndex(x=>x>=p*10),u=(k-1+(p*10-lengths[k-1])/(lengths[k]-lengths[k-1]))/32,pos=z(u);
 const source=[1,0,0,0,1,0,0,0,1,0,0,0],target=[direction,0,0,0,1,0,0,0,direction,0,0,pos];
 const baseline={status:'eligible',sourceMatrix:[...source],parentMatrix:[...source],targetMatrix:[...target]};
 const parent=[...source],h=Math.SQRT1_2;
 switch(caseId){
 case 'source-nonuniform':source[0]=2;break;
 case 'source-negative':source[0]=-1;break;
 case 'source-uniform':source[0]=source[4]=source[8]=2;break;
 case 'source-shear':source.splice(0,9,2*h,0,-h,0,1,0,2*h,0,h);break;
 case 'target-nonuniform':target[0]*=2;break;
 case 'target-negative':target[0]*=-1;break;
 case 'parent-nonuniform':parent[0]=2;target[0]*=2;break;
 }
 const sc=caseId.startsWith('source-'),reason=sc?'unsupported-transform':'target-transform',
  pose=[p,0,0,pos,0,direction===1?0:1,0,direction===1?1:0];
 const evidence={sourceMatrix:source,targetMatrix:target,parentMatrix:parent,before:pose,after:[...pose],poseUnchanged:true,
  expectedReason:reason,alignment:{status:sc?'unsupported':'eligible',reason:sc?reason:null},geometry:{status:'unsupported',reason}};
 for(const name of ['shadow','write','candidate','measurement'])evidence[name]={status:'unavailable',reason};
 return {schema:'cocos-splines/frozen-frame-rejection/v1',status:'matched-rejection',reason:'',buildSha:m.buildSha,
  runLabel:'r'+i,caseId,capsule:shape==='capsule',direction,baseline,evidence,ownedOccupantRemoved:true,
  nativeCertified:false,runtimeAuthority:'orbit-sphere'};
}
const files=new Map();
for(const cell of CELLS)for(let i=1;i<=3;i++){
 const name=cell.replaceAll('/','-')+'-'+i+'.json';m.runs.push(name);files.set(name,JSON.stringify(fixture(cell,i)));
}
const run=(manifest=m)=>review(manifest,file=>files.get(file));
assert.equal(run().status,'ready-for-manual-review');assert.equal(run().requiredRuns,84);assert.equal(run().nativeCertified,false);
assert.equal(run().cells.length,28);
const a=fixture('source-shear/box/forward',1);
assert.deepEqual(parse('[CocosSplinesFrozenFrameRejection] '+JSON.stringify(a)),JSON.parse(JSON.stringify(a)));
assert(inspect({...a,baseline:null},m.buildSha).issues.some(x=>x.includes('baseline')));
const fake=JSON.parse(JSON.stringify(a));fake.evidence.sourceMatrix=[...fake.baseline.sourceMatrix];
assert(inspect(fake,m.buildSha).issues.some(x=>x.includes('Actual shear')));
const b=JSON.parse(JSON.stringify(a));b.evidence.candidate.status='candidate-clear';
assert(inspect(b,m.buildSha).issues.some(x=>x.includes('candidate outcome')));
b.evidence.after[1]=.01;assert(inspect(b,m.buildSha).issues.some(x=>x.includes('pose changed')));
assert(inspect({...a,status:'blocked',reason:'timeout',evidence:null},m.buildSha).issues.some(x=>x.includes('timeout')));
assert(inspect({...a,ownedOccupantRemoved:false},m.buildSha).issues.some(x=>x.includes('cleanup')));
assert.equal(run({...m,runs:m.runs.slice(1)}).status,'incomplete-or-inconsistent');
assert.throws(()=>run({...m,runs:['../bad']}),/path/);
assert.throws(()=>run({...m,buildSha:'b'.repeat(40)}),/identity/);
const first=m.runs[0];assert.throws(()=>run({...m,runs:[first,first]}),/duplicate report path/);
console.log('FROZEN FRAME REJECTION REVIEW PASS: 84 synthetic reports; native NOT RUN.');
