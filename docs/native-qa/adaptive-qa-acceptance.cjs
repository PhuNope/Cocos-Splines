'use strict';
// Offline review of reported evidence, never a native certification.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSplineJSON}=require('../../dist/SplineJsonInterop');
const SCHEMA='cocos-splines/adaptive-native-qa/v1',EPS=1e-7;
const ids=Array.from({length:10},(_,i)=>'AR'+String(i+1).padStart(2,'0'));
const statuses=['NOT RUN','PASS','FAIL','BLOCKED'];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const count=v=>Number.isInteger(v)&&v>=0&&v<=100000;
const read=(file,max)=>{const s=fs.lstatSync(file);check(s.isFile()&&s.size>0&&s.size<=max,'Expected nonempty bounded regular file: '+file);const b=fs.readFileSync(file);check(b.length>0&&b.length<=max,'Evidence size changed: '+file);return b;};
function validateEnvironment(e){
 check(e&&typeof e.buildSha==='string'&&/^[a-f0-9]{40}$/i.test(e.buildSha)&&['creator','gizmos','pluginVersion','os','scene'].every(k=>str(e[k])),'Missing full build SHA or environment metadata.');
}
function createManifest(environment){
 validateEnvironment(environment);
 return {schema:SCHEMA,environment:{...environment},cases:ids.map(id=>({id,status:'NOT RUN',observations:'',evidence:[],geometry:{},checks:{}}))};
}
function safePath(base,relative){
 check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(s=>s&&s!=='.'&&s!=='..'),'Evidence path must be relative without traversal.');
 let file=base;
 for(const part of relative.split('/')){file=path.join(file,part);check(!fs.lstatSync(file).isSymbolicLink(),'Evidence symlink rejected: '+relative);}
 return file;
}
function compareGeometry(a,b,options={}){
 const issues=[];
 const near=(x,y)=>Math.abs(x-y)<=EPS;
 const vector=(x,y)=>x.length===y.length&&x.every((v,i)=>near(v,y[i]));
 for(const key of ['dimension','closed','reversed','samplesPerCurve'])
  if(a[key]!==b[key]&&!(options.copy&&key==='reversed'&&!b.reversed))issues.push(key);
 for(const key of ['position','scale'])if(!vector(a.localTransform[key],b.localTransform[key]))issues.push('localTransform.'+key);
 const q=a.localTransform.rotation,r=b.localTransform.rotation;
 if(!vector(q,r)&&!vector(q,r.map(x=>-x)))issues.push('localTransform.rotation');
 if(!options.copy){
  if(a.knots.length!==b.knots.length)issues.push('knot count');
  else for(let i=0;i<a.knots.length;i++)for(const key of ['position','tangentIn','tangentOut'])
   if(!vector(a.knots[i][key],b.knots[i][key]))issues.push('knots['+i+'].'+key);
 }
 return issues;
}
const geometryRoles={
 AR01:['sourceBefore','sourceAfter','copyAfter'],AR02:['sourceBefore','sourceAfter','copyAfter'],
 AR03:['sourceBefore','sourceAfter','copyAfter'],AR04:['sourceBefore','sourceAfter','copyAfter'],
 AR05:['sourceBefore','sourceAfter','copyLocal','copyWorld'],AR06:['sourceBefore','sourceAfter','copyAfter'],
 AR07:['sourceBefore','sourceAfter'],AR08:[],
 AR09:['sourceBefore','sourceAfter','copyAfter','copyRedo','copyReopened'],
 AR10:['sourceBefore','sourceAfter']
};
function review(manifest,folder){
 check(manifest?.schema===SCHEMA,'Invalid manifest schema.');validateEnvironment(manifest.environment);
 check(Array.isArray(manifest.cases)&&manifest.cases.length===ids.length,'Expected exactly AR01–AR10.');
 const base=fs.realpathSync(folder),seen=new Set(),files=new Map();let total=0;
 const totals=Object.fromEntries(statuses.map(s=>[s,0]));
 const cases=[];
 for(const row of manifest.cases){
  check(row&&ids.includes(row.id)&&!seen.has(row.id)&&statuses.includes(row.status),'Invalid or duplicate case.');
  seen.add(row.id);totals[row.status]++;
  check(typeof row.observations==='string'&&row.observations.length<=8192&&Array.isArray(row.evidence)&&row.evidence.length<=16&&new Set(row.evidence).size===row.evidence.length,'Invalid observations/evidence: '+row.id);
  check(row.geometry&&typeof row.geometry==='object'&&!Array.isArray(row.geometry)&&row.checks&&typeof row.checks==='object'&&!Array.isArray(row.checks),'Missing geometry/checks object: '+row.id);
  if(row.status==='PASS'||row.status==='FAIL')check(str(row.observations,8192)&&row.evidence.length>0,'PASS/FAIL requires observations and evidence: '+row.id);
  if(row.status==='BLOCKED')check(str(row.observations,8192),'BLOCKED requires reason: '+row.id);
  if(row.status==='NOT RUN')check(row.evidence.length===0&&Object.keys(row.geometry).length===0&&Object.keys(row.checks).length===0,'NOT RUN must not contain evidence.');
  const evidence=row.evidence.map(relative=>{
   if(!files.has(relative)){
    const bytes=read(safePath(base,relative),16*1024*1024);
    total+=bytes.length;check(total<=128*1024*1024,'Evidence total exceeds limit.');
    files.set(relative,{bytes,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
   }
   const f=files.get(relative);return {path:relative,bytes:f.bytes.length,sha256:f.sha256};
  });
  const models={},issues=[],c=row.checks;
  const allowed=[...geometryRoles[row.id],...(row.id==='AR10'?['copyAfter','sourceEdited','copyAfterSourceEdit']:[])];
  for(const [role,file] of Object.entries(row.geometry)){
   check(allowed.includes(role)&&row.evidence.includes(file)&&typeof file==='string'&&file.endsWith('.json'),'Invalid geometry evidence role/path: '+row.id+' '+role);
   models[role]=parseSplineJSON(files.get(file).bytes.toString('utf8'));
  }
  if(row.status==='PASS'){
   const needed=[...geometryRoles[row.id]];
   if(row.id==='AR10'&&c.outcome==='success')needed.push('copyAfter','sourceEdited','copyAfterSourceEdit');
   for(const role of needed)if(!models[role])issues.push('Missing geometry: '+role);
   if(new Set(Object.values(row.geometry)).size!==Object.keys(row.geometry).length)issues.push('Distinct captures require distinct file paths.');
   const a=models.sourceBefore,b=models.sourceAfter;
   if(a&&b)for(const i of compareGeometry(a,b))issues.push('Source changed: '+i);
   const compare=(x,y,copy=false)=>{if(models[x]&&models[y])for(const i of compareGeometry(models[x],models[y],{copy}))issues.push(x+' vs '+y+': '+i);};
   for(const role of ['copyAfter','copyLocal','copyWorld'])if(models[role]){
    compare('sourceBefore',role,true);
    if(models[role].reversed)issues.push(role+' reversed flag must be false');
   }
   const expect=(role,n)=>{if(models[role]&&models[role].knots.length!==n)issues.push(role+' expected '+n+' knots');};
   const expectSource=(n,dimension,closed)=>{if(a&&(a.knots.length!==n||a.dimension!==dimension||a.closed!==closed))issues.push('Unexpected source topology for '+row.id);};
   const corners=n=>{if(c.protectedCorners!==n)issues.push('Expected reported protectedCorners '+n);};
   const proof=()=>{if(c.continuous!=='within')issues.push('Missing reported continuous within');};
   const delta=(before,after,expected,label)=>{if(!count(before)||!count(after)||after-before!==expected)issues.push('Invalid '+label+' delta; expected '+expected);};
   switch(row.id){
    case 'AR01':expectSource(17,0,false);expect('copyAfter',2);corners(0);proof();break;
    case 'AR02':expectSource(3,1,false);expect('copyAfter',3);corners(1);proof();break;
    case 'AR03':expectSource(4,2,true);expect('copyAfter',4);corners(4);proof();break;
    case 'AR04':expectSource(17,0,false);if(models.copyAfter&&(models.copyAfter.knots.length>=17||!models.copyAfter.knots.some(k=>['position','tangentIn','tangentOut'].some(key=>Math.abs(k[key][2])>EPS))))issues.push('Expected reduction with nonzero Z');corners(0);proof();break;
    case 'AR05':expectSource(3,1,false);expect('copyLocal',2);expect('copyWorld',3);if(!a||a.localTransform.scale.some((v,i)=>Math.abs(v-[1,4,1][i])>EPS))issues.push('Expected fixture scale (1,4,1)');if(c.localProtectedCorners!==0||c.worldProtectedCorners!==1||c.localContinuous!=='within'||c.worldContinuous!=='within')issues.push('Missing Local/World reported proof and corner evidence');break;
    case 'AR06':expectSource(3,1,false);expect('copyAfter',2);corners(0);proof();break;
    case 'AR07':expectSource(3,1,false);if(c.outcome!=='rejected'||!str(c.error,8192))issues.push('Expected rejection and error');delta(c.siblingsBefore,c.siblingsAfter,0,'siblings');delta(c.undoBefore,c.undoAfter,0,'undo');break;
    case 'AR08':for(const key of ['cornerVisibility','continuousLocked','previousModeRestored'])if(c[key]!==true)issues.push('Missing observation: '+key);break;
    case 'AR09':proof();compare('copyAfter','copyRedo');compare('copyAfter','copyReopened');if(c.undoRemoved!==true||c.redoRestored!==true||c.saveReopened!==true)issues.push('Missing undo/redo/reopen observations');delta(c.undoBefore,c.undoAfter,1,'undo');break;
    case 'AR10':
     if(c.outcome==='success'){proof();compare('copyAfter','copyAfterSourceEdit');if(a&&models.sourceEdited&&!compareGeometry(a,models.sourceEdited).length)issues.push('Source edit not evidenced');}
     else if(c.outcome==='rejected'){if(!str(c.error,8192))issues.push('Missing rejection reason');delta(c.siblingsBefore,c.siblingsAfter,0,'siblings');delta(c.undoBefore,c.undoAfter,0,'undo');}
     else issues.push('Missing outcome');
     if(!Array.isArray(c.worldLinear)||c.worldLinear.length!==9||!c.worldLinear.every(Number.isFinite))issues.push('Missing finite World linear matrix');
     break;
   }
   // At least one non-geometry log/screenshot is required for manual evidence.
   if(!row.evidence.some(p=>!Object.values(row.geometry).includes(p)))issues.push('Missing independent observation evidence file');
  }
  cases.push({id:row.id,reportedStatus:row.status,observations:row.observations,evidence,issues,status:issues.length?'review-required':row.status==='PASS'?'reported-pass-consistent':'not-verified'});
 }
 const issues=cases.reduce((n,r)=>n+r.issues.length,0);
 return {schema:'cocos-splines/adaptive-native-qa-review/v1',environment:manifest.environment,totals,issues,uniqueEvidenceFiles:files.size,
  status:totals.PASS===ids.length&&!issues?'reported-pass-review-required':'incomplete-or-inconsistent',nativeAcceptance:'NOT_CERTIFIED',cases};
}
if(require.main===module){
 try{
  const [cmd,input,output]=process.argv.slice(2);
  check((cmd==='init'||cmd==='review')&&input&&output&&process.argv.length===5,'Usage: node adaptive-qa-acceptance.cjs init environment.json manifest.json | review manifest.json report.json');
  const data=JSON.parse(read(input,2*1024*1024).toString('utf8'));
  const result=cmd==='init'?createManifest(data):review(data,path.dirname(path.resolve(input)));
  fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(cmd==='init'?'Manifest created; all cases NOT RUN.':result.status+'; native acceptance '+result.nativeAcceptance);
  if(cmd==='review'&&result.status!=='reported-pass-review-required')process.exitCode=1;
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={createManifest,compareGeometry,review};
