'use strict';
const assert=require('node:assert/strict');
const {template,inspect,review,CELLS,ENV,parse}=require('../docs/native-qa/review-frozen-frame-readback.cjs');
const m=template();m.buildSha='a'.repeat(40);m.samples=3;
for(const k of ENV)m.environment[k]='synthetic';
const point=(x,y,z)=>({x,y,z}),center=point(.15,.1,.2),pad=.001+.001*Math.hypot(.2,.2,2);
function fixture(id,repeat){
 const [curve,shape,dir]=id.split('/'),capsule=shape==='capsule',direction=dir==='forward'?1:-1;
 const reference=capsule?{kind:'capsule',capsule:{a:point(.15,.1,-1.6),b:point(.15,.1,2),radius:.203}}:
  {kind:'obb',box:{center,half:point(.2+pad,.2+pad,2+pad),axes:[point(1,0,0),point(0,1,0),point(0,0,1)]}};
 const radius=((capsule?2.003:Math.hypot(.2+pad,.2+pad,2+pad))+Math.hypot(.15,.1,.2))*(1+1e-7);
 const schedule=direction===1?[.2,.5,.8]:[.8,.5,.2],axes=[[direction,0,0],[0,1,0],[0,0,direction]];
 const rows=schedule.map(progress=>({progress,frames:8,position:[0,0,progress*10],quaternion:direction===1?[0,0,0,1]:[0,1,0,0],
  idealPosition:[0,0,progress*10],idealAxes:axes,observedAxes:axes,boundsCenter:[direction*.15,.1,progress*10+direction*.2],
  boundsHalf:[.2,.2,2],localShape:reference,positionError:0,frameError:0,maxAxisError:0,pointErrorEstimate:0,geometryError:0,totalEstimate:0}));
 return {schema:'cocos-splines/frozen-frame-readback/v1',status:'captured',reason:'',buildSha:m.buildSha,
  runLabel:'r'+repeat,curved:curve==='curved',capsule,direction,schedule,settleFrames:8,timeoutFrames:120,
  modelAllowance:.001,reference,pivotRadius:radius,rows,ownedOccupantRemoved:true,nativeCertified:false,continuousBound:false};
}
const files=new Map();
for(const cell of CELLS)for(let i=1;i<=3;i++){const name=cell.replaceAll('/','-')+'-'+i+'.json';m.runs.push(name);files.set(name,JSON.stringify(fixture(cell,i)));}
const run=(manifest=m)=>review(manifest,file=>files.get(file));
assert.equal(run().status,'ready-for-manual-review');assert.equal(run().cells.length,8);
assert.equal(run().requiredRuns,24);assert.equal(run().nativeCertified,false);assert.equal(run().continuousBound,false);
assert.equal(run().cells[0].samples,9);assert.equal(run().cells[0].observedMax,0);
const first=fixture(CELLS[0],1);
assert.deepEqual(parse('[CocosSplinesFrozenFrameReadback] '+JSON.stringify(first)),first);
assert(inspect({...first,pivotRadius:1},m).issues.some(x=>x.includes('radius mismatch')));
const changed=structuredClone(first);changed.rows[1].position[0]=.01;changed.rows[1].boundsCenter[0]+=.01;
assert(inspect(changed,m).issues.some(x=>x.includes('exceeds allowance')));
assert(inspect(changed,m).issues.some(x=>x.includes('Recomputed')));
const badAxes=structuredClone(first);badAxes.rows[1].quaternion=[0,1,0,0];
assert(inspect(badAxes,m).issues.some(x=>x.includes('Quaternion/axes')));
const badBounds=structuredClone(first);badBounds.rows[1].boundsHalf[2]=1;
assert(inspect(badBounds,m).issues.some(x=>x.includes('AABB')));
assert(inspect({...first,rows:[],reference:null,pivotRadius:0,status:'blocked',reason:'bounds timeout'},m).issues.some(x=>x.includes('bounds timeout')));
assert(inspect({...first,ownedOccupantRemoved:false},m).issues.some(x=>x.includes('cleanup')));
assert.equal(run({...m,runs:m.runs.slice(1)}).status,'incomplete-or-inconsistent');
assert.throws(()=>run({...m,runs:['../bad']}),/path/);
assert.throws(()=>run({...m,buildSha:'b'.repeat(40)}),/identity/);
console.log('FROZEN FRAME READBACK REVIEW PASS: 24 synthetic reports; native NOT RUN.');
