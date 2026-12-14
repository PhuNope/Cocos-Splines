'use strict';
// Review reported native evidence only; never certify Creator or approve release.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const interop=require('../../src/SplineJsonInterop');
const SCHEMA='cocos-splines-lane-mapping-acceptance-v1';
const CASES=Object.freeze(Array.from({length:10},(_,i)=>'LM'+String(i+1).padStart(2,'0')));
const STATUS=['NOT RUN','PASS','FAIL','BLOCKED'];
const check=(ok,message)=>{if(!ok)throw Error(message);};
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function exact(value,keys,label){
 check(obj(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)),'Invalid '+label+'.');
}
function template(build){
 check(sha(build),'Expected full lowercase 40-character build SHA.');
 return {schema:SCHEMA,buildSha:build,environment:{creator:'3.8.8',gizmos:'',os:'',device:'',operator:''},
  roundTrip:{before:null,after:null},cases:CASES.map(id=>({id,status:'NOT RUN',notes:'',evidence:[]}))};
}
function review(manifest,folder){
 exact(manifest,['schema','buildSha','environment','roundTrip','cases'],'Lane Mapping manifest');
 check(manifest.schema===SCHEMA&&sha(manifest.buildSha),'Invalid Lane Mapping build/schema.');
 const env=manifest.environment;
 exact(env,['creator','gizmos','os','device','operator'],'environment');
 check(Object.values(env).every(v=>typeof v==='string'&&v.length<=256),'Invalid environment values.');
 exact(manifest.roundTrip,['before','after'],'roundTrip');
 check(Array.isArray(manifest.cases)&&manifest.cases.length===CASES.length,'Expected LM01–LM10 exactly once.');
 const base=fs.realpathSync(folder),inputs=[],issues=[],used=new Set(),hashes=new Set();let total=0;
 for(const k of Object.keys(env))if(!str(env[k],256))issues.push('Missing environment: '+k);
 if(env.creator!=='3.8.8')issues.push('Expected Creator 3.8.8 for this acceptance scope.');
 const read=(relative,max)=>{
  check(str(relative,512)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&
      relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Unsafe evidence path.');
  check(!used.has(relative),'Evidence path reused: '+relative);used.add(relative);
  let f=base;
  for(const part of relative.split('/')){f=path.join(f,part);check(!fs.lstatSync(f).isSymbolicLink(),'Evidence symlink rejected.');}
  const stat=fs.lstatSync(f);check(stat.isFile()&&stat.size>0&&stat.size<=max,'Invalid evidence size: '+relative);
  const bytes=fs.readFileSync(f);check(bytes.length===stat.size,'Evidence changed during read.');
  total+=bytes.length;check(total<=64*1024*1024,'Evidence exceeds 64 MiB.');
  const hash=digest(bytes),entry={path:relative,sha256:hash,bytes:bytes.length};
  if(hashes.has(hash))issues.push('Duplicate evidence bytes: '+relative);hashes.add(hash);inputs.push(entry);
  return {bytes,entry};
 };
 const seen=new Set(),rows=[];
 for(const row of manifest.cases){
  exact(row,['id','status','notes','evidence'],'case');
  check(CASES.includes(row.id)&&!seen.has(row.id)&&STATUS.includes(row.status)&&typeof row.notes==='string'&&
    row.notes.length<=8192&&Array.isArray(row.evidence)&&row.evidence.length<=8,'Invalid or duplicate Lane Mapping case.');
  seen.add(row.id);
  if(row.status==='NOT RUN')check(!row.notes.trim()&&row.evidence.length===0,'NOT RUN cannot contain observations.');
  else check(str(row.notes,8192),'Executed or blocked case needs notes.');
  if(row.status==='PASS'||row.status==='FAIL')check(row.evidence.length>0,'PASS/FAIL requires evidence.');
  const evidence=row.evidence.map(file=>{
   check(typeof file==='string'&&/\.(txt|log|md|png|jpg|jpeg|webp)$/i.test(file),'Expected log, notes or image evidence.');
   return read(file,16*1024*1024).entry;
  });
  if(row.status!=='PASS')issues.push(row.id+': '+row.status);
  rows.push({id:row.id,reportedStatus:row.status,notes:row.notes,evidence});
 }
 rows.sort((a,b)=>CASES.indexOf(a.id)-CASES.indexOf(b.id));
 // JSON captures are deliberately separate from operator notes/screenshots.
 // Byte-identical JSON is expected on some successful round-trips, so the
 // two capture files may share a hash ONLY with each other, not case evidence.
 let roundTrip={status:'NOT_RUN',before:null,after:null};
 const {before,after}=manifest.roundTrip;
 check((before===null||str(before,512))&&(after===null||str(after,512)),'Invalid roundTrip paths.');
 if(before===null||after===null)issues.push('LM09: missing before/after V32 captures.');
 else{
  check(/\.json$/i.test(before)&&/\.json$/i.test(after),'Round-trip captures must be JSON.');
  const hashesBefore=new Set(hashes),b=read(before,200000);
  const issueCount=issues.length;
  const a=read(after,200000);
  if(a.entry.sha256===b.entry.sha256&&!hashesBefore.has(b.entry.sha256)&&
      issues.length===issueCount+1&&issues.at(-1)==='Duplicate evidence bytes: '+after)issues.pop();
  roundTrip={status:'REPORTED_MISMATCH',before:b.entry,after:a.entry};
  try{
   const baseline=interop.parseSplineAuthoringGroupJSON(b.bytes.toString('utf8'));
   const restored=interop.parseSplineAuthoringGroupJSON(a.bytes.toString('utf8'));
   const fixture=interop.parseSplineAuthoringGroupJSON(fs.readFileSync(path.join(__dirname,'../../examples/installable/Traffic/PortableLaneMappingV32.json'),'utf8'));
   check(baseline.version===32&&restored.version===32,'Both captures must use V32.');
   interop.assertAuthoringGroupParity(fixture,baseline);
   interop.assertAuthoringGroupParity(baseline,restored);
   roundTrip.status='MATCHED_REPORTED_V32';
  }catch(e){issues.push('LM09: '+String(e.message??e));}
 }
 return {schema:'cocos-splines-lane-mapping-acceptance-result-v1',buildSha:manifest.buildSha,environment:{...env},
  nativeAcceptance:'NOT_CERTIFIED',releaseApproval:'NOT_GRANTED',
  status:issues.length?'INCOMPLETE_OR_INCONSISTENT':'REPORTED_READY_FOR_MANUAL_REVIEW',
  cases:rows,roundTrip,issues,inputs,
  limitations:['Operator reports and native origin are not independently verified.','Hashes identify bytes, not the truth of observations.','V32 parity is limited to the authored fixture; it does not prove Undo/Redo, runtime traffic or collision safety.','No native execution, global deadlock guarantee or release approval.']};
}
if(require.main===module){
 try{
  const args=process.argv.slice(2);let result,out,code=0;
  if(args.length===3&&args[0]==='init'){result=template(args[1]);out=args[2];}
  else{
   check(args.length===3&&args[0]==='review','Usage: review-lane-mapping.cjs init BUILD_SHA manifest.json | review manifest.json result.json');
   const file=path.resolve(args[1]),stat=fs.lstatSync(file);
   check(stat.isFile()&&!stat.isSymbolicLink()&&stat.size>0&&stat.size<=1024*1024,'Invalid manifest file.');
   const bytes=fs.readFileSync(file);check(bytes.length===stat.size,'Manifest changed during read.');
   result=review(JSON.parse(bytes.toString('utf8')),path.dirname(file));result.manifestSha256=digest(bytes);
   out=args[2];code=result.issues.length?1:0;
  }
  fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(result.status??'Lane Mapping template created; NOT RUN.');process.exitCode=code;
 }catch(e){console.error(e.message);process.exitCode=2;}
}
module.exports={CASES,template,review};
