'use strict';
const assert=require('node:assert/strict');
const {template,inspect,review,CELLS,ENV,parse,fixtureIdealReference}=require('../docs/native-qa/review-frozen-frame-readback.cjs');
const m=template();m.buildSha='a'.repeat(40);m.samples=3;
for(const k of ENV)m.environment[k]='synthetic';
const point=(x,y,z)=>({x,y,z}),center=point(.15,.1,.2),pad=.001+.001*Math.hypot(.2,.2,2);
function fixture(id,repeat){
 const [curve,shape,dir]=id.split('/'),capsule=shape==='capsule',direction=dir==='forward'?1:-1;
 const reference=capsule?{kind:'capsule',capsule:{a:point(.15,.1,-1.6),b:point(.15,.1,2),radius:.203}}:
  {kind:'obb',box:{center,half:point(.2+pad,.2+pad,2+pad),axes:[point(1,0,0),point(0,1,0),point(0,0,1)]}};
 const radius=((capsule?2.003:Math.hypot(.2+pad,.2+pad,2+pad))+Math.hypot(.15,.1,.2))*(1+1e-7);
 const schedule=direction===1?[.2,.5,.8]:[.8,.5,.2];
 // Separate polynomial evaluation + chord table, independent of reviewer.
 const curved=curve==='curved',position=u=>curved?[6*u*(1-u),0,9*u+3*u*u-2*u*u*u]:[0,0,10*u*u*(3-2*u)];
 const lengths=[0];for(let i=1;i<=32;i++){
  const a=position((i-1)/32),b=position(i/32);
  lengths.push(lengths[i-1]+Math.hypot(...b.map((x,j)=>x-a[j])));
 }
 const rows=schedule.map(progress=>{
  const distance=progress*lengths[32],i=lengths.findIndex(x=>x>=distance);
  const u=(i-1+(distance-lengths[i-1])/(lengths[i]-lengths[i-1]))/32;
  const pos=position(u),dx=curved?6-12*u:0,dz=curved?9+6*u-6*u*u:1;
  const yaw=Math.atan2(direction*dx,direction*dz),sin=Math.sin(yaw),cos=Math.cos(yaw);
  const axes=[[cos,0,-sin],[0,1,0],[sin,0,cos]];
  const boundsCenter=[pos[0]+cos*.15+sin*.2,.1,pos[2]-sin*.15+cos*.2];
  const boundsHalf=capsule?[Math.abs(sin)*1.8+.2,.2,Math.abs(cos)*1.8+.2]:
   [Math.abs(cos)*.2+Math.abs(sin)*2,.2,Math.abs(sin)*.2+Math.abs(cos)*2];
  return {progress,frames:8,position:pos,quaternion:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)],
   idealPosition:pos,idealAxes:axes,observedAxes:axes,boundsCenter,boundsHalf,localShape:reference,
   positionError:0,frameError:0,maxAxisError:0,pointErrorEstimate:0,geometryError:0,totalEstimate:0};
 });
 return {schema:'cocos-splines/frozen-frame-readback/v1',status:'captured',reason:'',buildSha:m.buildSha,
  runLabel:'r'+repeat,curved:curve==='curved',capsule,direction,schedule,settleFrames:8,timeoutFrames:120,
  modelAllowance:.001,reference,pivotRadius:radius,rows,ownedOccupantRemoved:true,nativeCertified:false,continuousBound:false};
}
const files=new Map();
for(const cell of CELLS)for(let i=1;i<=3;i++){const name=cell.replaceAll('/','-')+'-'+i+'.json';m.runs.push(name);files.set(name,JSON.stringify(fixture(cell,i)));}
const run=(manifest=m)=>review(manifest,file=>files.get(file));
assert.equal(run().status,'ready-for-manual-review');assert.equal(run().cells.length,8);
assert.equal(run().requiredRuns,24);assert.equal(run().nativeCertified,false);assert.equal(run().continuousBound,false);
assert.equal(run().cells[0].samples,9);assert(run().cells[0].observedMax<1e-10);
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
const midpoint=fixtureIdealReference(true,.5,1);
assert(Math.abs(midpoint.u-.5)<1e-12);assert(Math.abs(midpoint.position[0]-1.5)<1e-12);
assert(Math.abs(midpoint.position[2]-5)<1e-12);
assert(midpoint.chordLength>10);
const curved=fixture('curved/box/forward',1);
const forged=structuredClone(curved);
// Both reported ideal and actual are shifted together: scalar error
// remains zero, but the independent reference must reject it.
forged.rows[1].position[0]+=.01;forged.rows[1].idealPosition[0]+=.01;
forged.rows[1].boundsCenter[0]+=.01;
assert(inspect(forged,m).issues.some(x=>x.includes('Curved ideal position')));
assert(inspect(forged,m).issues.some(x=>x.includes('exceeds allowance')));
assert(inspect({...first,curved:true},m).issues.some(x=>x.includes('Curved ideal')));
console.log('FROZEN FRAME READBACK REVIEW PASS: 24 synthetic reports; native NOT RUN.');
