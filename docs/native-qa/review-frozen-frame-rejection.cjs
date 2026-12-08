'use strict';
// Independent replay of negative fixture evidence. No native certification.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const SCHEMA='cocos-splines/frozen-frame-rejection-review/v1';
const CASES=['source-nonuniform','source-negative','source-uniform','source-shear','target-nonuniform','target-negative','parent-nonuniform'];
const ENV=['creator','gizmos','target','physicsBackend','os','device','scene','operator'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const vec=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e7);
const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const near=(a,b,t=1e-5)=>Math.abs(a-b)<=t;
const same=(a,b,t=1e-5)=>a.length===b.length&&a.every((x,i)=>near(x,b[i],t));
const diag=(x=1,y=1,z=1,position=[0,0,0])=>[x,0,0,0,y,0,0,0,z,...position];
function matrixFacts(m){
 check(vec(m,12),'Invalid world matrix.');
 const a=m.slice(0,3),b=m.slice(3,6),c=m.slice(6,9);
 const lengths=[a,b,c].map(v=>Math.hypot(...v));
 const shear=Math.max(Math.abs(dot(a,b)),Math.abs(dot(a,c)),Math.abs(dot(b,c)));
 const determinant=dot(cross(a,b),c);
 return {lengths,shear,determinant,rigid:lengths.every(x=>near(x,1))&&shear<=1e-5&&near(determinant,1)};
}
const cell=(id,capsule,dir)=>id+'/'+(capsule?'capsule':'box')+'/'+(dir===1?'forward':'reverse');
const CELLS=CASES.flatMap(id=>[false,true].flatMap(c=>[1,-1].map(dir=>cell(id,c,dir))));
function template(){return {schema:SCHEMA,buildSha:'',environment:Object.fromEntries(ENV.map(k=>[k,''])),repeats:3,runs:[]};}
function parse(raw){
 const prefix='[CocosSplinesFrozenFrameRejection]',s=raw.trim();
 if(s.startsWith('{'))return JSON.parse(s);
 const lines=s.split(/\r?\n/).filter(x=>x.includes(prefix));
 check(lines.length===1,'Expected exactly one rejection record.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(prefix)+prefix.length).trim());
}
function inspect(r,buildSha){
 check(r&&r.schema==='cocos-splines/frozen-frame-rejection/v1'&&sha(r.buildSha)&&r.buildSha===buildSha&&
  CASES.includes(r.caseId)&&str(r.runLabel,100)&&typeof r.capsule==='boolean'&&[1,-1].includes(r.direction)&&
  ['matched-rejection','blocked','canceled'].includes(r.status)&&typeof r.reason==='string'&&r.reason.length<=4096&&
  r.nativeCertified===false&&r.runtimeAuthority==='orbit-sphere'&&typeof r.ownedOccupantRemoved==='boolean',
  'Invalid rejection identity.');
 const issues=[],expect=(ok,msg)=>{if(!ok)issues.push(msg);},id=r.caseId,dir=r.direction,p=dir===1?.2:.8;
 const baseTarget=diag(dir,1,dir,[0,0,p*10]),base=diag();
 // Match the actual baseline cubic LUT, not an assumed linear parameter.
 const steps=32,z=u=>10*u*u*(3-2*u),distance=p*10;
 let i=1;while(i<steps&&z(i/steps)<distance)i++;
 const u=(i-1+(distance-z((i-1)/steps))/(z(i/steps)-z((i-1)/steps)))/steps;
 baseTarget[11]=z(u);
 expect(r.ownedOccupantRemoved,'Owned registry cleanup not observed.');
 if(r.status!=='matched-rejection'){check(str(r.reason,4096),'Missing failure reason.');issues.push(r.status+': '+r.reason);}
 else expect(r.reason==='','Matched rejection has failure reason.');
 const b=r.baseline,e=r.evidence;
 if(b===null)issues.push('Missing eligible rigid baseline.');
 else{
  check(b&&typeof b.status==='string','Invalid baseline.');
  const facts=[b.sourceMatrix,b.targetMatrix,b.parentMatrix].map(matrixFacts);
  expect(b.status==='eligible'&&facts.every(x=>x.rigid),'Baseline not rigid and eligible.');
  expect(same(b.sourceMatrix,base)&&same(b.parentMatrix,base)&&same(b.targetMatrix,baseTarget),
    'Baseline matrix does not match fixture.');
 }
 let mutation=null;
 if(e===null)issues.push('Missing post-mutation evidence.');
 else{
  check(e&&vec(e.before,8)&&vec(e.after,8)&&typeof e.poseUnchanged==='boolean','Invalid post-mutation pose.');
  const source=matrixFacts(e.sourceMatrix),target=matrixFacts(e.targetMatrix),parent=matrixFacts(e.parentMatrix);
  let es=base,et=baseTarget,ep=base;
  switch(id){
  case 'source-nonuniform':es=diag(2,1,1);break;
  case 'source-negative':es=diag(-1,1,1);break;
  case 'source-uniform':es=diag(2,2,2);break;
  case 'source-shear':{const h=Math.SQRT1_2;es=[2*h,0,-h,0,1,0,2*h,0,h,0,0,0];break;}
  case 'target-nonuniform':et=diag(2*dir,1,dir,baseTarget.slice(9));break;
  case 'target-negative':et=diag(-dir,1,dir,baseTarget.slice(9));break;
  case 'parent-nonuniform':ep=diag(2,1,1);et=diag(2*dir,1,dir,baseTarget.slice(9));break;
  }
  expect(same(e.sourceMatrix,es)&&same(e.targetMatrix,et)&&same(e.parentMatrix,ep),
   'Mutation matrices do not match named fixture.');
  const sourceCase=id.startsWith('source-'),reason=sourceCase?'unsupported-transform':'target-transform';
  expect(sourceCase?!source.rigid&&target.rigid&&parent.rigid:
    source.rigid&&!target.rigid&&(id==='parent-nonuniform'?!parent.rigid:parent.rigid),'Wrong mutated transform scope.');
  if(id.endsWith('negative'))expect((sourceCase?source:target).determinant<0,'Reflection missing.');
  if(id==='source-shear')expect(source.shear>1,'Actual shear missing.');
  expect(e.poseUnchanged&&same(e.before,e.after,0)&&near(e.before[0],p,1e-8),'Diagnostic pose changed.');
  expect(same(e.before.slice(1,4),et.slice(9)),'Pose position does not match mutated target matrix.');
  expect(near(Math.hypot(...e.before.slice(4)),1),'Invalid pose quaternion norm.');
  expect(e.expectedReason===reason,'Incorrect expected rejection reason.');
  const matches=(x,status,why)=>x&&x.status===status&&x.reason===why;
  expect(matches(e.alignment,sourceCase?'unsupported':'eligible',sourceCase?reason:null),'Alignment outcome mismatch.');
  expect(matches(e.geometry,'unsupported',reason),'Geometry outcome mismatch.');
  for(const name of ['shadow','write','candidate','measurement'])
   expect(matches(e[name],'unavailable',reason),name+' outcome mismatch.');
  mutation={source,target,parent};
 }
 return {cell:cell(id,r.capsule,dir),runLabel:r.runLabel,reportedStatus:r.status,mutation,issues};
}
function review(m,read){
 check(m&&m.schema===SCHEMA&&sha(m.buildSha)&&m.environment&&ENV.every(k=>str(m.environment[k]))&&
  Number.isInteger(m.repeats)&&m.repeats>=1&&m.repeats<=5&&Array.isArray(m.runs)&&m.runs.length<=280&&
  typeof read==='function','Invalid rejection manifest.');
 const cells=new Map(CELLS.map(k=>[k,[]])),seen=new Set(),hashes=new Set(),labels=new Set();let bytes=0;
 for(const file of m.runs){
  check(str(file,512)&&!path.isAbsolute(file)&&!file.includes('\\')&&!file.includes(':')&&
   file.split('/').every(x=>x&&x!=='.'&&x!=='..')&&!seen.has(file),'Invalid or duplicate report path.');
  seen.add(file);const raw=read(file);
  check(typeof raw==='string'&&Buffer.byteLength(raw)>0&&Buffer.byteLength(raw)<=128*1024,'Invalid report size.');
  bytes+=Buffer.byteLength(raw);check(bytes<=16*1024*1024,'Evidence exceeds 16 MiB.');
  const digest=crypto.createHash('sha256').update(raw).digest('hex');
  check(!hashes.has(digest),'Duplicate report bytes.');hashes.add(digest);
  const row=inspect(parse(raw),m.buildSha),key=row.cell+'/'+row.runLabel;
  check(!labels.has(key),'Duplicate run label in cell.');labels.add(key);
  cells.get(row.cell).push({...row,file,sha256:digest});
 }
 const issues=[],summary=[];
 for(const [id,runs] of cells){
  if(runs.length<m.repeats)issues.push(id+': insufficient runs');
  for(const r of runs)for(const e of r.issues)issues.push(id+'/'+r.runLabel+': '+e);
  summary.push({id,runs:runs.length,matched:runs.filter(r=>!r.issues.length).length,reports:runs});
 }
 return {schema:'cocos-splines/frozen-frame-rejection-review-result/v1',buildSha:m.buildSha,environment:m.environment,
  requiredRuns:28*m.repeats,suppliedRuns:m.runs.length,status:issues.length?'incomplete-or-inconsistent':'ready-for-manual-review',
  nativeCertified:false,runtimeAuthority:'orbit-sphere',issues,cells:summary,
  limitations:'Reported matrix and diagnostic consistency only; independent native execution, fixture identity and deferred cleanup are not attested. No clearance authority.'};
}
function readBounded(file,max){
 const st=fs.lstatSync(file);check(st.isFile()&&st.size>0&&st.size<=max,'Expected bounded regular file.');
 const b=fs.readFileSync(file);check(b.length>0&&b.length<=max,'File size changed.');return b.toString('utf8');
}
module.exports={template,parse,inspect,review,matrixFacts,CELLS,ENV};
if(require.main===module){
 try{
  const [cmd,file]=process.argv.slice(2);
  if(cmd==='template')console.log(JSON.stringify(template(),null,2));
  else if(cmd==='review'&&file){
   const manifest=JSON.parse(readBounded(file,256*1024)),base=fs.realpathSync(path.dirname(path.resolve(file)));
   const result=review(manifest,relative=>{
    let p=base;for(const part of relative.split('/')){p=path.join(p,part);check(!fs.lstatSync(p).isSymbolicLink(),'Rejected evidence symlink.');}
    return readBounded(p,128*1024);
   });
   console.log(JSON.stringify(result,null,2));if(result.issues.length)process.exitCode=2;
  }else throw Error('Usage: node review-frozen-frame-rejection.cjs template | review manifest.json');
 }catch(e){console.error(String(e));process.exitCode=1;}
}
