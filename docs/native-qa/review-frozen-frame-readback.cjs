'use strict';
// Replay reported native readbacks independently of the engine. No native
// attestation, continuous error bound or runtime motion permission.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const SCHEMA='cocos-splines/frozen-frame-readback-review/v1';
const ENV=['creator','gizmos','target','physicsBackend','os','device','scene','operator'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const finite=(v,min=-1e7,max=1e7)=>Number.isFinite(v)&&v>=min&&v<=max;
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const vec=(v,n=3)=>Array.isArray(v)&&v.length===n&&v.every(x=>finite(x));
const point=v=>{check(v&&['x','y','z'].every(k=>finite(v[k])),'Invalid primitive point.');return [v.x,v.y,v.z];};
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,s)=>a.map(x=>x*s);
const mag=a=>Math.hypot(...a),dist=(a,b)=>mag(sub(a,b)),dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const near=(a,b,t=1e-10)=>Math.abs(a-b)<=t*Math.max(1,Math.abs(a),Math.abs(b));
const basisValid=(a,t=1e-6)=>Array.isArray(a)&&a.length===3&&a.every(v=>vec(v)&&Math.abs(dot(v,v)-1)<=t)&&
 Math.abs(dot(a[0],a[1]))<=t&&Math.abs(dot(a[0],a[2]))<=t&&Math.abs(dot(a[1],a[2]))<=t;
const rightHanded=a=>basisValid(a)&&Math.abs(dot(cross(a[0],a[1]),a[2])-1)<=1e-6;
const unit=[[1,0,0],[0,1,0],[0,0,1]];
/** Independent fixed-fixture reference, using De Casteljau rather than
 * runtime Bernstein evaluation. 32 chord intervals; not exact arc length. */
function fixtureIdealReference(curved,progress,direction,profile='identity'){
 check(typeof curved==='boolean'&&finite(progress,0,1)&&[1,-1].includes(direction),'Invalid ideal reference settings.');
 const controls=curved?[[0,0,0],[2,0,3],[2,0,7],[0,0,10]]:
  [[0,0,0],[0,0,0],[0,0,10],[0,0,10]];
 const lerp=(a,b,u)=>a.map((x,i)=>x+(b[i]-x)*u);
 const position=u=>{
  const a=lerp(controls[0],controls[1],u),b=lerp(controls[1],controls[2],u),c=lerp(controls[2],controls[3],u);
  return lerp(lerp(a,b,u),lerp(b,c,u),u);
 };
 const steps=32,lengths=[0];let prev=position(0);
 for(let i=1;i<=steps;i++){
  const next=position(i/steps);lengths.push(lengths[i-1]+dist(prev,next));prev=next;
 }
 const distance=progress*lengths[steps];let i=1;
 while(i<steps&&lengths[i]<distance)i++;
 const u=(i-1+(distance-lengths[i-1])/(lengths[i]-lengths[i-1]))/steps;
 const derivatives=controls.slice(1).map((p,j)=>mul(sub(p,controls[j]),3));
 let tangent=lerp(lerp(derivatives[0],derivatives[1],u),lerp(derivatives[1],derivatives[2],u),u);
 if(mag(tangent)<=1e-8)tangent=sub(controls[3],controls[0]);
 check(['identity','hierarchy'].includes(profile),'Invalid transform profile.');
 const rotate=v=>profile==='hierarchy'?[v[2],v[1],-v[0]]:v;
 const forward=rotate(mul(tangent,direction/mag(tangent))),raw=cross([0,1,0],forward);
 check(mag(raw)>.05,'Degenerate fixture frame.');
 const right=mul(raw,1/mag(raw)),up=cross(forward,right);
 return {position:add(rotate(position(u)),profile==='hierarchy'?[4,2,-3]:[0,0,0]),axes:[right,up,forward],u,chordLength:lengths[steps]};
}
function quatAxes(q){
 // Quaternion vector rotation; do not normalize away a reported norm error.
 const u=q.slice(0,3),w=q[3];
 return unit.map(v=>add(add(mul(v,w*w-dot(u,u)),mul(u,2*dot(u,v))),mul(cross(u,v),2*w)));
}
function primitive(s,capsule){
 check(s&&s.kind===(capsule?'capsule':'obb'),'Unexpected primitive kind.');
 if(capsule){
  const c=s.capsule;check(c&&finite(c.radius,Number.MIN_VALUE,100),'Invalid capsule.');
  const a=point(c.a),b=point(c.b),center=mul(add(a,b),.5),radius=dist(a,b)/2+c.radius;
  check(radius<=100,'Invalid capsule enclosure.');
  return {center,radius,a,b,capRadius:c.radius};
 }
 const b=s.box;check(b&&Array.isArray(b.axes)&&b.axes.length===3,'Invalid box.');
 const center=point(b.center),half=point(b.half),axes=b.axes.map(point),radius=mag(half);
 check(half.every(x=>x>=0)&&radius>0&&radius<=100&&basisValid(axes,1e-8),'Invalid box enclosure.');
 return {center,radius,half,axes};
}
function discrepancy(a,b,capsule){
 if(capsule)return Math.min(Math.max(dist(a.a,b.a),dist(a.b,b.b)),
   Math.max(dist(a.a,b.b),dist(a.b,b.a)))+Math.abs(a.capRadius-b.capRadius);
 return dist(a.center,b.center)+a.half.reduce((sum,h,i)=>{
   const x=mul(a.axes[i],h),y=mul(b.axes[i],b.half[i]);
   return sum+Math.min(dist(x,y),dist(x,mul(y,-1)));
 },0);
}
function nominal(capsule,profile){
 const center=profile==='hierarchy'?[.4,.225,-.3]:[.15,.1,.2],half=[.2,.2,2];
 if(capsule)return {center,a:add(center,[0,0,-1.8]),b:add(center,[0,0,1.8]),capRadius:.203};
 const pad=.001+.001*mag(half);
 return {center,half:half.map(x=>x+pad),axes:unit};
}
const cell=(curved,capsule,dir)=>(curved?'curved':'straight')+'/'+(capsule?'capsule':'box')+'/'+(dir===1?'forward':'reverse');
const CELLS=[false,true].flatMap(c=>[false,true].flatMap(s=>[1,-1].map(d=>cell(c,s,d))));
function template(){
 return {schema:SCHEMA,buildSha:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),repeats:3,
   profile:'identity',samples:17,settleFrames:8,timeoutFrames:120,modelAllowance:.001,runs:[]};
}
function parse(raw){
 const prefix='[CocosSplinesFrozenFrameReadback]',s=raw.trim();
 if(s.startsWith('{'))return JSON.parse(s);
 const lines=s.split(/\r?\n/).filter(x=>x.includes(prefix));
 check(lines.length===1,'Expected exactly one readback record.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length).trim());
}
function inspect(r,manifest){
 check(r&&['cocos-splines/frozen-frame-readback/v1','cocos-splines/frozen-frame-readback/v2'].includes(r.schema)&&sha(r.buildSha)&&r.buildSha===manifest.buildSha&&
  str(r.runLabel,100)&&typeof r.curved==='boolean'&&typeof r.capsule==='boolean'&&[1,-1].includes(r.direction)&&
  ['captured','blocked','canceled'].includes(r.status)&&typeof r.reason==='string'&&r.reason.length<=4096&&
  r.nativeCertified===false&&r.continuousBound===false&&typeof r.ownedOccupantRemoved==='boolean',
  'Invalid readback identity.');
 check(Array.isArray(r.schedule)&&r.schedule.length===manifest.samples&&r.settleFrames===manifest.settleFrames&&
  r.timeoutFrames===manifest.timeoutFrames&&r.modelAllowance===manifest.modelAllowance&&
  Array.isArray(r.rows)&&r.rows.length<=r.schedule.length,'Readback configuration mismatch.');
 const issues=[],expect=(ok,msg)=>{if(!ok)issues.push(msg);};
 const profile=r.schema.endsWith('/v1')?'identity':r.profile;
 check(['identity','hierarchy'].includes(profile)&&profile===(manifest.profile??'identity'),'Readback transform profile mismatch.');
 const from=r.direction===1?.2:.8,to=r.direction===1?.8:.2;
 r.schedule.forEach((p,i)=>{
  check(finite(p,0,1),'Invalid progress.');
  expect(near(p,i===0?from:i===r.schedule.length-1?to:from+(to-from)*i/(r.schedule.length-1)),
   'Schedule mismatch at '+i);
 });
 expect(r.ownedOccupantRemoved,'Owned registry cleanup not observed.');
 if(r.status==='captured')expect(r.rows.length===r.schedule.length&&r.reason==='','Incomplete capture.');
 else{check(str(r.reason,4096),'Missing blocked/canceled reason.');issues.push(r.status+': '+r.reason);}
 let max=null,poseMax=null,geometryMax=null;
 const expected=nominal(r.capsule,profile);
 let ref=null,radius=0;
 if(r.reference!==null){
  ref=primitive(r.reference,r.capsule);radius=(ref.radius+mag(ref.center))*(1+1e-7);
  check(finite(r.pivotRadius,Number.MIN_VALUE,100),'Invalid pivot radius.');
  expect(near(radius,r.pivotRadius),'Pivot radius mismatch.');
  expect(discrepancy(expected,ref,r.capsule)<=5e-5,'Reference differs from nominal inflated fixture geometry.');
 }else check(r.rows.length===0&&r.pivotRadius===0,'Missing reference geometry.');
 for(const [i,row] of r.rows.entries()){
  check(row&&finite(row.progress,0,1)&&integer(row.frames,r.settleFrames,r.timeoutFrames)&&
   vec(row.position)&&vec(row.quaternion,4)&&vec(row.idealPosition)&&rightHanded(row.idealAxes)&&
   rightHanded(row.observedAxes)&&vec(row.boundsCenter)&&vec(row.boundsHalf)&&row.boundsHalf.every(x=>x>=0)&&
   ['positionError','frameError','maxAxisError','pointErrorEstimate','geometryError','totalEstimate'].every(k=>finite(row[k],0,1e8)),
   'Invalid readback row '+i);
  expect(near(row.progress,r.schedule[i]),'Sample progress mismatch at '+i);
  expect(Math.abs(mag(row.quaternion)-1)<=1e-6,'Quaternion norm mismatch at '+i);
  const axes=quatAxes(row.quaternion);
  expect(axes.every((a,j)=>dist(a,row.observedAxes[j])<=1e-6),'Quaternion/axes mismatch at '+i);
  if(r.schema.endsWith('/v2')){
   const source=profile==='hierarchy'?[0,0,-1,0,1,0,1,0,0,4,2,-3]:[1,0,0,0,1,0,0,0,1,0,0,0];
   const parent=profile==='hierarchy'?[0,0,1,0,1,0,-1,0,0,-2,1,3]:[1,0,0,0,1,0,0,0,1,0,0,0];
   const childOrigin=profile==='hierarchy'?add(row.position,axes.reduce((sum,a,j)=>add(sum,mul(a,[.25,.125,-.5][j])),[0,0,0])):row.position;
   const collider=[...axes.flat(),...childOrigin];
   for(const [name,expected] of [['sourceMatrix',source],['parentMatrix',parent],['colliderMatrix',collider]]){
    check(vec(row[name],12),'Invalid '+name+' at '+i);
    expect(row[name].every((x,j)=>Math.abs(x-expected[j])<=1e-5),name+' mismatch at '+i);
   }
  }
  const actual=primitive(row.localShape,r.capsule);
  if(i===0)expect(discrepancy(ref,actual,r.capsule)<=1e-10,'First row/reference mismatch.');
  const positionError=dist(row.idealPosition,row.position),axisErrors=row.idealAxes.map((a,j)=>dist(a,row.observedAxes[j])),
    frameError=mag(axisErrors),pointErrorEstimate=positionError+radius*frameError,
    geometryError=discrepancy(ref,actual,r.capsule),totalEstimate=pointErrorEstimate+geometryError;
  for(const [k,value] of Object.entries({positionError,frameError,maxAxisError:Math.max(...axisErrors),pointErrorEstimate,geometryError,totalEstimate}))
   expect(near(row[k],value),'Recomputed '+k+' mismatch at '+i);
  // Native bounds are uninflated, while the local witness includes padding.
  // Recompute nominal AABB from actual target pose, not inflated extents.
  const center=add(row.position,axes.reduce((sum,a,j)=>add(sum,mul(a,expected.center[j])),[0,0,0]));
  const half=unit.map((_,j)=>r.capsule?Math.abs(axes[2][j])*1.8+.2:
   axes.reduce((sum,a,k)=>sum+Math.abs(a[j])*[.2,.2,2][k],0));
  expect(center.every((x,j)=>near(x,row.boundsCenter[j],1e-5))&&
   half.every((x,j)=>Math.abs(x-row.boundsHalf[j])<=1e-5+1e-4*Math.max(x,row.boundsHalf[j])),
   'Native AABB mismatch at '+i);
  const independent=fixtureIdealReference(r.curved,row.progress,r.direction,profile);
  const label=r.curved?'Curved':'Straight';
  expect(dist(row.idealPosition,independent.position)<=1e-8,label+' ideal position mismatch at '+i);
  expect(row.idealAxes.every((a,j)=>dist(a,independent.axes[j])<=1e-8),label+' ideal frame mismatch at '+i);
  const independentPose=dist(independent.position,row.position)+radius*
    mag(independent.axes.map((a,j)=>dist(a,row.observedAxes[j])));
  const independentTotal=independentPose+geometryError;
  expect(totalEstimate<=r.modelAllowance&&independentTotal<=r.modelAllowance,
    'Observed readback exceeds allowance at '+i);
  max=Math.max(max??0,independentTotal);poseMax=Math.max(poseMax??0,independentPose);
  geometryMax=Math.max(geometryMax??0,geometryError);
 }
 return {cell:cell(r.curved,r.capsule,r.direction),runLabel:r.runLabel,reportedStatus:r.status,
  samples:r.rows.length,observedMax:max,poseMax,geometryMax,issues};
}
function review(manifest,read){
 check(manifest&&manifest.schema===SCHEMA&&sha(manifest.buildSha)&&
  manifest.environment&&ENV.every(k=>str(manifest.environment[k]))&&integer(manifest.repeats,1,5)&&
  ['identity','hierarchy'].includes(manifest.profile??'identity')&&integer(manifest.samples,2,65)&&integer(manifest.settleFrames,2,120)&&
  integer(manifest.timeoutFrames,manifest.settleFrames+2,600)&&finite(manifest.modelAllowance,Number.MIN_VALUE,100)&&
  Array.isArray(manifest.runs)&&manifest.runs.length<=80&&typeof read==='function','Invalid readback manifest.');
 const cells=new Map(CELLS.map(k=>[k,[]])),seen=new Set(),hashes=new Set(),labels=new Set();let bytes=0;
 for(const file of manifest.runs){
  check(str(file,512)&&!path.isAbsolute(file)&&!file.includes('\\')&&!file.includes(':')&&
    file.split('/').every(x=>x&&x!=='.'&&x!=='..')&&!seen.has(file),'Invalid or duplicate report path.');
  seen.add(file);const raw=read(file);
  check(typeof raw==='string'&&Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=512*1024,'Invalid report size.');
  bytes+=Buffer.byteLength(raw);check(bytes<=32*1024*1024,'Evidence exceeds 32 MiB.');
  const digest=crypto.createHash('sha256').update(raw).digest('hex');
  check(!hashes.has(digest),'Duplicate report bytes.');hashes.add(digest);
  const row=inspect(parse(raw),manifest),key=row.cell+'/'+row.runLabel;
  check(!labels.has(key),'Duplicate run label in cell.');labels.add(key);
  cells.get(row.cell).push({...row,file,sha256:digest});
 }
 const issues=[],summary=[];
 const maximum=(runs,k)=>{const a=runs.map(r=>r[k]).filter(Number.isFinite);return a.length?Math.max(...a):null;};
 for(const [id,runs] of cells){
  if(runs.length<manifest.repeats)issues.push(id+': insufficient runs');
  for(const row of runs)for(const e of row.issues)issues.push(id+'/'+row.runLabel+': '+e);
  summary.push({id,runs:runs.length,matched:runs.filter(r=>!r.issues.length).length,
    samples:runs.reduce((n,r)=>n+r.samples,0),observedMax:maximum(runs,'observedMax'),
    poseMax:maximum(runs,'poseMax'),geometryMax:maximum(runs,'geometryMax'),reports:runs});
 }
 return {schema:'cocos-splines/frozen-frame-readback-review-result/v1',buildSha:manifest.buildSha,
  environment:manifest.environment,profile:manifest.profile??'identity',requiredRuns:8*manifest.repeats,suppliedRuns:manifest.runs.length,
  status:issues.length?'incomplete-or-inconsistent':'ready-for-manual-review',
  nativeCertified:false,continuousBound:false,issues,cells:summary,
  limitations:'Reported samples only; fixed 32-chord LUT references independently reconstruct both fixture curves, initial reference is checked against nominal fixture, deferred destruction and native execution are not attested. No clearance authority.'};
}
function readBounded(file,max){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=max,'Expected bounded regular file.');
 const b=fs.readFileSync(file);check(b.length>0&&b.length<=max,'File size changed.');return b.toString('utf8');
}
module.exports={template,inspect,review,parse,CELLS,ENV,fixtureIdealReference};
if(require.main===module){
 try{
  const [cmd,file]=process.argv.slice(2);
  if(cmd==='template')console.log(JSON.stringify(template(),null,2));
  else if(cmd==='review'&&file){
   const manifest=JSON.parse(readBounded(file,256*1024)),base=fs.realpathSync(path.dirname(path.resolve(file)));
   const result=review(manifest,relative=>{
    let p=base;for(const part of relative.split('/')){p=path.join(p,part);check(!fs.lstatSync(p).isSymbolicLink(),'Rejected evidence symlink.');}
    return readBounded(p,512*1024);
   });
   console.log(JSON.stringify(result,null,2));if(result.issues.length)process.exitCode=2;
  }else throw Error('Usage: node review-frozen-frame-readback.cjs template | review manifest.json');
 }catch(e){console.error(String(e));process.exitCode=1;}
}
