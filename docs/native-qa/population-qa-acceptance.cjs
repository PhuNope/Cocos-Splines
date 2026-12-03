'use strict';
// Offline review of reported evidence; never native certification.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const HEADER='candidate_index,progress,world_x,world_y,world_z,footprint_radius,prefab_slot,status,reason';
const REASONS=['accepted','surface','collider','peer','exclusion','density','spacing'];
const IDS=Array.from({length:10},(_,i)=>'PD'+String(i+1).padStart(2,'0'));
const STATUS=['NOT RUN','PASS','FAIL','BLOCKED'],SCHEMA='cocos-splines/population-native-qa/v1',EPS=1e-5;
const check=(v,m)=>{if(!v)throw Error(m);};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const str=(v,max=256)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
function numeric(s,min,max,integer=false){
 check((integer?/^(0|[1-9]\d*)$/:/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i).test(s),'Invalid CSV number');
 const n=Number(s);check(Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isSafeInteger(n)),'CSV number out of bounds');return n;
}
function parseCsv(csv){
 check(typeof csv==='string'&&Buffer.byteLength(csv)<=512*1024,'CSV size limit');
 const lines=csv.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n');
 check(lines.shift()===HEADER&&lines.length<=2048,'Invalid CSV header or row count');
 let last=-1;
 return lines.map(line=>{
  const f=line.split(',');check(f.length===9,'Invalid CSV field count');
  const index=numeric(f[0],0,2047,true);check(index>last,'Duplicate or unordered candidate index');last=index;
  const reason=f[8],accepted=reason==='accepted';
  check(REASONS.includes(reason)&&f[7]===(accepted?'accepted':'rejected'),'Invalid CSV status/reason');
  check(accepted?f[6]!=='':f[6]==='','Invalid prefab slot');
  return {index,progress:numeric(f[1],0,1),x:numeric(f[2],-1e7,1e7),y:numeric(f[3],-1e7,1e7),z:numeric(f[4],-1e7,1e7),radius:numeric(f[5],0,100),slot:accepted?numeric(f[6],0,Number.MAX_SAFE_INTEGER,true):null,reason};
 });
}
function summarize(rows){
 const byReason=Object.fromEntries(REASONS.map(r=>[r,0])),slots=new Map();
 for(const r of rows){byReason[r.reason]++;if(r.slot!==null)slots.set(r.slot,(slots.get(r.slot)||0)+1);}
 return {total:rows.length,accepted:byReason.accepted,rejected:rows.length-byReason.accepted,byReason,prefabVariants:Array.from(slots,([slot,accepted])=>({slot,accepted})).sort((a,b)=>a.slot-b.slot)};
}
function compareRows(a,b,ignoreRadius=false){
 if(a.length!==b.length)return ['Expected '+b.length+' rows, got '+a.length];
 const issues=[];
 for(let i=0;i<b.length;i++){
  for(const k of ['index','slot','reason'])if(a[i][k]!==b[i][k])issues.push('Row '+i+' '+k+' mismatch');
  for(const k of ['progress','x','y','z',...(ignoreRadius?[]:['radius'])])if(Math.abs(a[i][k]-b[i][k])>EPS)issues.push('Row '+i+' '+k+' drift');
 }
 return issues;
}
const ordinary=(n,slot=1,rejected={})=>Array.from({length:n},(_,index)=>{
 const progress=index/(n-1),reason=rejected[index]||'accepted';
 return {index,progress,x:progress*10,y:0,z:0,radius:0,slot:reason==='accepted'?slot:null,reason};
});
const graph=ordinary(6,1,{0:'collider',2:'density',4:'spacing',5:'peer'}).map(r=>({...r,radius:r.index===0?0:.5}));
const stages=[['distribution',0,6,0],['obstacle',6,5,1],['peers',5,4,1],['mask',4,3,1],['spacing',3,2,1],['prefabs',2,2,0],['output',2,2,0]];
const ROLES={PD01:['report'],PD02:['report'],PD03:['report'],PD04:['report'],PD05:['report'],PD06:['report'],PD07:['first','repeat'],PD08:['graph','large'],PD09:['before','after','refreshed'],PD10:['before','reopened']};
function caseIssues(id,m,c){
 const issues=[];
 for(const role of ROLES[id])if(!m[role])issues.push('Missing CSV '+role);
 const cmp=(role,expected,ignoreRadius=false)=>{if(m[role]&&expected)for(const issue of compareRows(m[role],expected,ignoreRadius))issues.push(role+': '+issue);};
 const base=(role,n=6,slot=1,rejected={})=>cmp(role,ordinary(n,slot,rejected),true);
 const yes=(...keys)=>{for(const k of keys)if(c[k]!==true)issues.push('Missing reported check '+k);};
 const count=(k,n)=>{if(c[k]!==n)issues.push('Expected '+k+' '+n);};
 const same=k=>{if(!Number.isSafeInteger(c[k+'Before'])||c[k+'Before']<0||c[k+'Before']!==c[k+'After'])issues.push('Expected unchanged '+k);};
 const stage=k=>{const a=c[k];if(!Array.isArray(a)||a.length!==stages.length||a.some((r,i)=>!Array.isArray(r)||r.length!==4||r.some((v,j)=>v!==stages[i][j])))issues.push('Incorrect reported '+k);};
 switch(id){
  case 'PD01':base('report');count('spawnedCount',6);yes('onlyPrefabB');break;
  case 'PD02':base('report',6,2);yes('nullSlotRetained');break;
  case 'PD03':base('report',6,1,Object.fromEntries(Array.from({length:6},(_,i)=>[i,'density'])));count('spawnedCount',0);break;
  case 'PD04':base('report',6,1,{0:'collider'});break;
  case 'PD05':base('report',6,1,{1:'spacing',2:'collider',4:'spacing'});break;
  case 'PD06':cmp('report',graph);stage('stages');count('spawnedCount',2);yes('onlyPrefabB');break;
  case 'PD07':cmp('first',graph);cmp('repeat',graph);cmp('repeat',m.first);stage('firstStages');stage('repeatStages');same('nodes');break;
  case 'PD08':cmp('graph',graph);base('large',200);yes('focused4','focused1','cleared','focused199','whiteTicks','boundedDrawing');break;
  case 'PD09':base('before');base('after');cmp('after',m.before);base('refreshed',7);same('nodes');same('undo');yes('authoringUnchanged','missingIndexError','oldFocusInvalidated');break;
  case 'PD10':cmp('before',graph);cmp('reopened',graph);cmp('reopened',m.before);count('spawnedCount',2);yes('onlyPrefabB','labelSettingsPersisted','focusNotPersisted','peerRestored');break;
 }
 return issues;
}
function environment(e){
 check(obj(e)&&typeof e.buildSha==='string'&&/^[a-f0-9]{40}$/i.test(e.buildSha)&&['creator','gizmos','pluginVersion','os','scene'].every(k=>str(e[k])),'Invalid environment metadata');
}
function createManifest(e){environment(e);return {schema:SCHEMA,environment:{...e},cases:IDS.map(id=>({id,status:'NOT RUN',observations:'',evidence:[],csv:{},checks:{}}))};}
function read(file,max){
 const s=fs.lstatSync(file);check(s.isFile()&&s.size>0&&s.size<=max,'Expected bounded regular file: '+file);
 const bytes=fs.readFileSync(file);check(bytes.length>0&&bytes.length<=max,'Evidence size changed');return bytes;
}
function safePath(base,relative){
 check(str(relative,1024)&&!path.isAbsolute(relative)&&!relative.includes('\\')&&!relative.includes(':')&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..'),'Evidence path traversal rejected');
 let f=base;for(const p of relative.split('/')){f=path.join(f,p);check(!fs.lstatSync(f).isSymbolicLink(),'Evidence symlink rejected');}return f;
}
function review(m,folder){
 check(m?.schema===SCHEMA,'Invalid schema');environment(m.environment);
 check(Array.isArray(m.cases)&&m.cases.length===10,'Expected PD01–PD10');
 const base=fs.realpathSync(folder),seen=new Set(),files=new Map(),cases=[],totals=Object.fromEntries(STATUS.map(s=>[s,0]));let bytesTotal=0;
 for(const r of m.cases){
  check(obj(r)&&IDS.includes(r.id)&&!seen.has(r.id)&&STATUS.includes(r.status),'Invalid or duplicate case');seen.add(r.id);totals[r.status]++;
  check(typeof r.observations==='string'&&r.observations.length<=8192&&Array.isArray(r.evidence)&&r.evidence.length<=16&&new Set(r.evidence).size===r.evidence.length&&obj(r.csv)&&obj(r.checks),'Invalid case evidence');
  if(['PASS','FAIL'].includes(r.status))check(str(r.observations,8192)&&r.evidence.length,'PASS/FAIL needs evidence and observations');
  if(r.status==='BLOCKED')check(str(r.observations,8192),'BLOCKED needs reason');
  if(r.status==='NOT RUN')check(!r.evidence.length&&!Object.keys(r.csv).length&&!Object.keys(r.checks).length,'NOT RUN cannot contain captures/checks');
  const evidence=r.evidence.map(p=>{
   if(!files.has(p)){const b=read(safePath(base,p),16*1024*1024);bytesTotal+=b.length;check(bytesTotal<=128*1024*1024,'Total evidence limit');files.set(p,{b,sha256:crypto.createHash('sha256').update(b).digest('hex')});}
   const f=files.get(p);return {path:p,bytes:f.b.length,sha256:f.sha256};
  });
  const models={},summaries={};
  for(const [role,p] of Object.entries(r.csv)){
   check(ROLES[r.id].includes(role)&&typeof p==='string'&&p.endsWith('.csv')&&r.evidence.includes(p),'Invalid CSV role/path');
   const b=files.get(p).b;check(b.length<=512*1024,'CSV size limit');models[role]=parseCsv(b.toString('utf8'));summaries[role]=summarize(models[role]);
  }
  const issues=r.status==='PASS'?caseIssues(r.id,models,r.checks):[];
  if(r.status==='PASS'){
   if(new Set(Object.values(r.csv)).size!==Object.keys(r.csv).length)issues.push('Distinct captures require distinct paths');
   if(!r.evidence.some(p=>!p.toLowerCase().endsWith('.csv')))issues.push('Missing independent observation log/screenshot');
  }
  cases.push({id:r.id,reportedStatus:r.status,observations:r.observations,evidence,summaries,issues,status:issues.length?'review-required':r.status==='PASS'?'reported-pass-consistent':'not-verified'});
 }
 const issues=cases.reduce((n,r)=>n+r.issues.length,0);
 return {schema:'cocos-splines/population-native-qa-review/v1',environment:m.environment,totals,issues,status:totals.PASS===10&&!issues?'reported-pass-review-required':'incomplete-or-inconsistent',nativeAcceptance:'NOT_CERTIFIED',cases};
}
if(require.main===module){
 try{
  const [cmd,input,output]=process.argv.slice(2);check(['init','review'].includes(cmd)&&input&&output&&process.argv.length===5,'Usage: node population-qa-acceptance.cjs init environment.json manifest.json | review manifest.json report.json');
  const data=JSON.parse(read(input,2*1024*1024).toString('utf8'));
  const result=cmd==='init'?createManifest(data):review(data,path.dirname(path.resolve(input)));
  fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(cmd==='init'?'Manifest created; NOT RUN':result.status+'; '+result.nativeAcceptance);
  if(cmd==='review'&&result.status!=='reported-pass-review-required')process.exitCode=1;
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={parseCsv,summarize,compareRows,caseIssues,createManifest,review};
