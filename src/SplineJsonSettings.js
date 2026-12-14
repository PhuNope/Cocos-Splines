'use strict';
// Schema dispatch and project-local, optimistic JSON asset editing.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSplineJSON,parseSplineAuthoringJSON,parseSplineAuthoringGroupJSON}=require('./SplineJsonInterop');
const {parseGraph}=require('./SplineGeometryGraphVisualModel');
const {parse:parsePopulation}=require('./SplinePopulationGraphVisualModel');
const {parseProfile}=require('./SplineGeometryProfileEditor');
const MAX_BYTES=800000,MAX_CHARS=200000;
const validators=Object.freeze({geometry:parseSplineJSON,authoring:parseSplineAuthoringJSON,
 'authoring-group':parseSplineAuthoringGroupJSON,'geometry-graph':parseGraph,'population-graph':parsePopulation,profile:parseProfile});
const formats=Object.freeze({'cocos-splines/geometry':'geometry','cocos-splines/authoring':'authoring',
 'cocos-splines/authoring-group':'authoring-group','cocos-splines/profile':'profile'});
const err=e=>String(e?.message||e).slice(0,2000);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function validateJsonSettings(text,requested='auto'){
 if(typeof text!=='string'||text.length<2||text.length>MAX_CHARS)
  return {ok:false,mode:null,errors:['JSON text must contain 2–200,000 characters.']};
 if(requested!=='auto'&&!own(validators,requested))return {ok:false,mode:null,errors:['Unsupported settings mode.']};
 let model;
 try{model=JSON.parse(text);}catch(e){return {ok:false,mode:null,errors:[err(e)]};}
 if(!model||typeof model!=='object'||Array.isArray(model))return {ok:false,mode:null,errors:['Expected a JSON object.']};
 let modes;
 if(requested!=='auto')modes=[requested];
 else if(own(model,'format')){
  if(!own(formats,model.format))return {ok:false,mode:null,errors:['Unsupported settings format: '+String(model.format).slice(0,120)]};
  modes=[formats[model.format]];
 }else if(Array.isArray(model.nodes))modes=['geometry-graph','population-graph'];
 else return {ok:false,mode:null,errors:['Unknown settings schema. Select a supported mode.']};
 const matches=[],errors=[];
 for(const mode of modes){
  try{validators[mode](text);matches.push(mode);}catch(e){errors.push(mode+': '+err(e));}
 }
 if(matches.length!==1)return {ok:false,mode:modes.length===1?modes[0]:null,
  errors:matches.length>1?['Ambiguous graph schema; select its mode explicitly.']:errors};
 // Preserve original text, including fields not returned by normalizers.
 return {ok:true,mode:matches[0],errors:[]};
}
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function resolveJson(projectPath,file){
 if(typeof projectPath!=='string'||!path.isAbsolute(projectPath)||typeof file!=='string'||!file)
  throw Error('Open a Cocos project and choose a JSON asset.');
 const base=path.resolve(projectPath,'assets'),absolute=path.resolve(base,file),relative=path.relative(base,absolute);
 if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)||
    path.extname(relative).toLowerCase()!=='.json')throw Error('Choose a JSON file inside project assets.');
 let current=base;const parts=relative.split(path.sep),root=fs.lstatSync(base);
 if(!root.isDirectory()||root.isSymbolicLink())throw Error('Unsafe project assets directory.');
 for(let i=0;i<parts.length;i++){
  current=path.join(current,parts[i]);const st=fs.lstatSync(current);
  if(st.isSymbolicLink()||(i===parts.length-1?!st.isFile():!st.isDirectory()))throw Error('Unsafe JSON asset path.');
  if(i===parts.length-1&&st.size>MAX_BYTES)throw Error('JSON asset exceeds size limit.');
 }
 const realBase=fs.realpathSync(base),real=fs.realpathSync(absolute);
 if(!real.startsWith(realBase+path.sep))throw Error('JSON asset escapes project assets.');
 return {absolute,relative:relative.split(path.sep).join('/')};
}
function readJsonSettings(projectPath,file){
 const p=resolveJson(projectPath,file),bytes=fs.readFileSync(p.absolute),text=bytes.toString('utf8');
 if(bytes.length>MAX_BYTES||!Buffer.from(text,'utf8').equals(bytes)||text.length>MAX_CHARS)
  throw Error('JSON asset must be bounded UTF-8.');
 return {file:p.relative,text,revision:hash(bytes),validation:validateJsonSettings(text)};
}
function saveJsonSettings(projectPath,file,revision,text,mode){
 if(typeof revision!=='string'||!/^[a-f0-9]{64}$/.test(revision))throw Error('Reload the asset before saving.');
 const validation=validateJsonSettings(text,mode);
 if(!validation.ok)throw Error(validation.errors.join('\n'));
 const p=resolveJson(projectPath,file),before=fs.readFileSync(p.absolute);
 if(hash(before)!==revision)throw Error('Asset changed on disk. Reload before saving.');
 const data=Buffer.from(text,'utf8');
 if(data.length>MAX_BYTES)throw Error('JSON asset exceeds size limit.');
 if(data.equals(before))return {...readJsonSettings(projectPath,file),changed:false,validation};
 const temp=p.absolute+'.splines-'+crypto.randomBytes(8).toString('hex')+'.tmp';
 let fd,created=false;
 try{
  fd=fs.openSync(temp,'wx',fs.statSync(p.absolute).mode&0o777);created=true;
  fs.writeFileSync(fd,data);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  const checked=resolveJson(projectPath,file);
  if(checked.absolute!==p.absolute||hash(fs.readFileSync(checked.absolute))!==revision)
   throw Error('Asset changed on disk. Reload before saving.');
  fs.renameSync(temp,p.absolute);created=false;
  return {...readJsonSettings(projectPath,file),changed:true,validation};
 }finally{
  if(fd!==undefined)fs.closeSync(fd);
  if(created)fs.unlinkSync(temp);
 }
}
module.exports={validateJsonSettings,readJsonSettings,saveJsonSettings};
