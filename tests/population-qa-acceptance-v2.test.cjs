'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const tool=path.join(__dirname,'../docs/native-qa/population-qa-acceptance.cjs');
const {parseCsv,parseEvidence,summarize,compareRows,caseIssues,createManifest,review}=require(tool);
const fixture=fs.readFileSync(path.join(__dirname,'../examples/installable/Population/Diagnostics/ExpectedGraphReport.csv'),'utf8');
const header=fixture.split(/\r?\n/)[0],graph=parseCsv(fixture);
const env={buildSha:'a'.repeat(40),creator:'3.8.8',gizmos:'3.0.3',pluginVersion:'0.9.12',os:'fixture',scene:'fixture.scene'};
const stages=[['distribution',0,6,0],['obstacle',6,5,1],['peers',5,4,1],['mask',4,3,1],['spacing',3,2,1],['prefabs',2,2,0],['output',2,2,0]];
const ordinary=(n,slot=1,rejected={})=>header+'\n'+Array.from({length:n},(_,i)=>{const t=i/(n-1),r=rejected[i]||'accepted';return [i,t,10*t,0,0,0,r==='accepted'?slot:'',r==='accepted'?'accepted':'rejected',r].join(',');}).join('\n')+'\n';
assert.deepEqual(caseIssues('PD06',{report:graph},{stages,spawnedCount:2,onlyPrefabB:true}),[]);
assert.deepEqual(summarize(graph).prefabVariants,[{slot:1,accepted:2}]);
assert.equal(summarize(graph).byReason.spacing,1);
assert.deepEqual(parseCsv('\uFEFF'+fixture.replace(/\r\n/g,'\n')),graph);
for(const [bad,pattern] of [
 [fixture.replace('1,0.2','0,0.2'),/index/],
 [fixture.replace('1,0.2','1,NaN'),/number/],
 [fixture.replace('1,0.2','1,  '),/number/],
 [fixture.replace('0,0,0,0,0,0,,rejected','0,0,0,0,0,0,0,rejected'),/slot/],
 [fixture.replace('accepted,accepted','rejected,accepted'),/status/],
 [fixture.replace('1,0.2,2','1,0.2,Infinity'),/number/],
 [fixture+'\n',/field/],['x'.repeat(512*1024+1),/limit/]
])assert.throws(()=>parseCsv(bad),pattern);
assert.deepEqual(compareRows(graph,graph.map(r=>({...r,x:r.x+1e-6}))),[]);
assert(compareRows(graph,graph.map(r=>({...r,x:r.x+.001}))).length>0);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'population-qa-'));
try{
 const m=createManifest(env);assert.equal(review(m,dir).totals['NOT RUN'],10);
 const write=(name,data)=>fs.writeFileSync(path.join(dir,name),data);
 const capture=(i,rows,checks)=>{
  const r=m.cases[i],csv={};
  for(const [role,data] of Object.entries(rows)){const p=r.id+'-'+role+'.csv';write(p,data);csv[role]=p;}
  const log=r.id+'.txt';write(log,'synthetic observation');
  Object.assign(r,{status:'PASS',observations:'synthetic only',csv,evidence:[...Object.values(csv),log],checks});
 };
 capture(0,{report:ordinary(6)},{spawnedCount:6,onlyPrefabB:true});
 capture(1,{report:ordinary(6,2)},{nullSlotRetained:true});
 capture(2,{report:ordinary(6,1,Object.fromEntries(Array.from({length:6},(_,i)=>[i,'density'])))},{spawnedCount:0});
 capture(3,{report:ordinary(6,1,{0:'collider'})},{});
 capture(4,{report:ordinary(6,1,{1:'spacing',2:'collider',4:'spacing'})},{});
 capture(5,{report:fixture},{stages,spawnedCount:2,onlyPrefabB:true});
 capture(6,{first:fixture,repeat:fixture},{firstStages:stages,repeatStages:stages,nodesBefore:4,nodesAfter:4});
 capture(7,{graph:fixture,large:ordinary(200)},{focused4:true,focused1:true,cleared:true,focused199:true,whiteTicks:true,boundedDrawing:true});
 capture(8,{before:ordinary(6),after:ordinary(6),refreshed:ordinary(7)},{nodesBefore:6,nodesAfter:6,undoBefore:2,undoAfter:2,authoringUnchanged:true,missingIndexError:true,oldFocusInvalidated:true});
 capture(9,{before:fixture,reopened:fixture},{spawnedCount:2,onlyPrefabB:true,labelSettingsPersisted:true,focusNotPersisted:true,peerRestored:true});
 const r=review(m,dir);assert.equal(r.issues,0);assert.equal(r.status,'reported-pass-review-required');assert.equal(r.nativeAcceptance,'NOT_CERTIFIED');assert.equal(r.cases[5].evidence[0].sha256.length,64);
 m.cases[5].checks.stages=[];assert(review(m,dir).cases[5].issues.some(i=>i.includes('stages')));m.cases[5].checks.stages=stages;
 m.cases[8].checks.undoAfter=3;assert(review(m,dir).cases[8].issues.some(i=>i.includes('undo')));m.cases[8].checks.undoAfter=2;
 const reopen=m.cases[9].csv.reopened;write(reopen,fixture.replace('rejected,spacing','rejected,peer'));assert(review(m,dir).cases[9].issues.some(i=>i.includes('reason')));write(reopen,fixture);
 m.cases[6].csv.repeat=m.cases[6].csv.first;assert(review(m,dir).cases[6].issues.some(i=>i.includes('distinct paths')));m.cases[6].csv.repeat='PD07-repeat.csv';
 m.cases[0].evidence.push('../outside');assert.throws(()=>review(m,dir),/traversal/);m.cases[0].evidence.pop();
 if(process.platform!=='win32'){fs.symlinkSync(path.join(dir,'PD01.txt'),path.join(dir,'linked'));m.cases[0].evidence.push('linked');assert.throws(()=>review(m,dir),/symlink/);m.cases[0].evidence.pop();}
 const run=(...args)=>cp.spawnSync(process.execPath,[tool,...args.map(p=>path.isAbsolute(p)?p:p)],{cwd:dir,encoding:'utf8'});
 write('env.json',JSON.stringify(env));assert.equal(run('init','env.json','manifest.json').status,0);
 assert.equal(run('init','env.json','manifest.json').status,1);
 assert.equal(run('review','manifest.json','incomplete.json').status,1);
 write('manifest.json',JSON.stringify(m));assert.equal(run('review','manifest.json','review.json').status,0);
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'review.json'),'utf8')).nativeAcceptance,'NOT_CERTIFIED');

 // Direct JSON ingestion, using the actual Inspector formatter.
 const {formatPlacementEvidence}=require('../dist/contributions/inspector/common.js');
 const evidence=(csv,stageList=null,meta={})=>{
  const rows=parseCsv(csv),summary=summarize(rows);
  const rejectedReasons=['surface','collider','peer','exclusion','density','spacing'];
  summary.examples=Object.fromEntries(rejectedReasons.map(reason=>[reason,rows.filter(r=>r.reason===reason).slice(0,3).map(r=>r.index)]));
  if(stageList){
   const types=['count','obstacle','sharedOccupancy','spatialDensity','density','prefab','output'];
   const examples=[[],[0],[5],[2],[4],[],[]];
   summary.graphStages=stageList.map(([id,input,output,rejected],i)=>({id,type:types[i],input,output,rejected,examples:examples[i]}));
  }
  return formatPlacementEvidence(summary,rows.map(r=>({index:r.index,progress:r.progress,position:{x:r.x,y:r.y,z:r.z},radius:r.radius,prefabSlot:r.slot,reason:r.reason})),
   {nodeUuid:'controller',pluginVersion:env.pluginVersion,buildSha:env.buildSha,capturedAt:'2026-12-03T00:00:00.000Z',...meta});
 };
 const jsonGraph=evidence(fixture,stages);
 assert.deepEqual(parseEvidence(jsonGraph,env).rows,graph);
 const tamper=fn=>{const v=JSON.parse(jsonGraph);fn(v);return JSON.stringify(v);};
 for(const [fn,pattern] of [
  [v=>v.capture.buildSha=null,/SHA/],[v=>v.capture.buildSha='b'.repeat(40),/SHA/],
  [v=>v.capture.pluginVersion='other',/version/],[v=>v.capture.capturedAt='2026-02-30T00:00:00.000Z',/metadata/],
  [v=>v.summary.byReason.spacing=2,/summary/],[v=>v.summary.prefabVariants[0].slot=2,/summary/],
  [v=>v.stages[2][1]=99,/flow/],[v=>v.mode='ordinary',/ordinary/i],
  [v=>v.csv=v.csv.replace('accepted,accepted','rejected,accepted'),/status/]
 ])assert.throws(()=>parseEvidence(tamper(fn),env),pattern);
 const j=JSON.parse(JSON.stringify(m));
 const setJson=(index,role,data)=>{
  const row=j.cases[index],name=row.id+'-'+role+'.json',old=row.csv[role];
  write(name,data);row.evidence=row.evidence.filter(p=>p!==old).concat(name);
  delete row.csv[role];row.json??={};row.json[role]=name;
 };
 setJson(5,'report',jsonGraph);delete j.cases[5].checks.stages;
 setJson(6,'first',jsonGraph);delete j.cases[6].checks.firstStages;
 setJson(6,'repeat',jsonGraph);delete j.cases[6].checks.repeatStages;
 setJson(7,'graph',jsonGraph);
 setJson(9,'before',jsonGraph);setJson(9,'reopened',jsonGraph);
 setJson(0,'report',evidence(ordinary(6)));
 let jr=review(j,dir);assert.equal(jr.issues,0);assert.equal(jr.nativeAcceptance,'NOT_CERTIFIED');
 assert.equal(jr.cases[5].captures.report.buildSha,env.buildSha);
 assert.deepEqual(jr.cases[5].captures.report.stages,stages);
 assert.equal(jr.cases[7].summaries.large.total,200);
 j.cases[5].checks.stages=[];assert(review(j,dir).cases[5].issues.some(i=>i.includes('conflicts')));delete j.cases[5].checks.stages;
 const jp=j.cases[6].json.repeat;write(jp,evidence(fixture,stages,{nodeUuid:'other'}));assert(review(j,dir).cases[6].issues.some(i=>i.includes('UUID')));
 write(jp,evidence(fixture,stages,{capturedAt:'2026-12-02T00:00:00.000Z'}));assert(review(j,dir).cases[6].issues.some(i=>i.includes('time order')));write(jp,jsonGraph);
 j.cases[5].evidence=j.cases[5].evidence.filter(p=>p!=='PD06.txt');assert(review(j,dir).cases[5].issues.some(i=>i.includes('independent')));j.cases[5].evidence.push('PD06.txt');
 j.cases[5].csv.report='PD06-report.csv';j.cases[5].evidence.push('PD06-report.csv');assert.throws(()=>review(j,dir),/duplicate JSON/);delete j.cases[5].csv.report;j.cases[5].evidence.pop();
 write('json-manifest.json',JSON.stringify(j));assert.equal(run('review','json-manifest.json','json-review.json').status,0);

 m.cases[1].status='BLOCKED';assert.equal(review(m,dir).status,'incomplete-or-inconsistent');
 m.cases[9].id='PD01';assert.throws(()=>review(m,dir),/duplicate/);
 assert.throws(()=>createManifest({...env,buildSha:'abc'}),/metadata/);
 console.log('POPULATION QA REVIEW PASS: CSV, case matrix, drift, stage/slot totals, CLI, evidence integrity; NOT_CERTIFIED.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
