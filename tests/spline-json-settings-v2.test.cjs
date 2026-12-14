'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..');
const {validateJsonSettings:validate,readJsonSettings:read,saveJsonSettings:save}=require('../dist/SplineJsonSettings');
const {EXAMPLE_FILES,installSplineExamples}=require('../dist/SplineExampleInstaller');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'spl-json-settings-'));
try{
 let jsons=0;const modes=new Set(),invalid=[];
 for(const [target,source] of EXAMPLE_FILES){
  if(!target.endsWith('.json'))continue;
  jsons++;const text=fs.readFileSync(path.join(root,source),'utf8'),r=validate(text);
  if(!r.ok){invalid.push(source+': '+r.errors.join('; '));continue;}
  assert(validate(text,r.mode).ok);modes.add(r.mode);
 }
 // Record unsupported/invalid fixture schemas explicitly. They may be
 // negative QA fixtures; never allow the panel to save them unchecked.
 if(invalid.length)console.log('JSON SETTINGS REJECTED FIXTURES '+JSON.stringify(invalid));
 for(const mode of ['geometry','authoring-group','geometry-graph','population-graph','profile'])assert(modes.has(mode),mode);
 const geo=fs.readFileSync(path.join(root,'examples/installable/Topology/AdaptiveResample/Straight17.json'),'utf8');
 assert.equal(validate(geo).mode,'geometry');
 const bad=JSON.parse(geo);bad.samplesPerCurve=0;assert(!validate(JSON.stringify(bad)).ok);
 assert(!validate(geo,'population-graph').ok);assert(!validate('{').ok);
 assert(!validate('{"format":"__proto__"}').ok);assert(!validate(geo,'__proto__').ok);
 const project=path.join(temp,'project'),assets=path.join(project,'assets');fs.mkdirSync(assets,{recursive:true});
 installSplineExamples({projectPath:project,extensionRoot:root});
 const file='CocosSplinesExamples/Topology/AdaptiveResample/JSON/Straight17.json',absolute=path.join(assets,file);
 const first=read(project,file);assert(first.validation.ok);assert.equal(first.file,file);
 fs.writeFileSync(absolute+'.meta','{"uuid":"project-owned"}');
 const edited=JSON.parse(first.text);edited.samplesPerCurve=64;const draft=JSON.stringify(edited,null,2)+'\n';
 assert.throws(()=>save(project,file,first.revision,'{','geometry'));
 assert.equal(fs.readFileSync(absolute,'utf8'),first.text);
 const saved=save(project,file,first.revision,draft,'geometry');assert(saved.changed);assert.equal(saved.text,draft);
 assert.equal(fs.readFileSync(absolute+'.meta','utf8'),'{"uuid":"project-owned"}');
 assert.throws(()=>save(project,file,first.revision,first.text,'geometry'),/changed on disk/);
 assert(!save(project,file,saved.revision,draft,'geometry').changed);
 fs.writeFileSync(path.join(temp,'outside.json'),geo);
 assert.throws(()=>read(project,path.join(temp,'outside.json')),/inside project assets/);
 assert.throws(()=>read(project,'../../outside.json'),/inside project assets/);
 if(process.platform!=='win32'){
  fs.symlinkSync(path.join(temp,'outside.json'),path.join(assets,'link.json'));
  assert.throws(()=>read(project,'link.json'),/Unsafe/);
 }
 const invalidFile=path.join(assets,'invalid.json');fs.writeFileSync(invalidFile,'{');
 const unreadable=read(project,'invalid.json');assert(!unreadable.validation.ok);
 assert(save(project,'invalid.json',unreadable.revision,geo,'geometry').validation.ok);
 const pkg=require('../package.json');assert.equal(pkg.panels['json-settings'].main,'./dist/panels/json-settings.js');
 let definition;global.Editor={Panel:{define:d=>(definition=d)}};
 require('../dist/panels/json-settings');assert.equal(typeof definition.ready,'function');assert.equal(typeof definition.close,'function');
 delete global.Editor;
 console.log('SPLINE JSON SETTINGS PASS: '+jsons+' bundled JSON assets inspected, '+invalid.length+' rejected, '+modes.size+' modes, safe saves and panel registration.');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
