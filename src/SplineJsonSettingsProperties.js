'use strict';
/** Structured editing over the original JSON document. Existing scalar
 * fields only; structural edits stay in JSON mode. No schema normalization
 * or default insertion. Full schema validation before replacing a draft. */
const {validateJsonSettings}=require('./SplineJsonSettings');
const {TYPES:population}=require('./SplinePopulationGraphVisualModel');
const {LIMITS:geometry}=require('./SplineGeometryGraphVisualModel');
const PAGE_SIZE=60,MAX_FIELDS=16000,MAX_DEPTH=48;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const safe=k=>!['__proto__','prototype','constructor'].includes(k);
const pointer=parts=>'/'+parts.map(k=>String(k).replace(/~/g,'~0').replace(/\//g,'~1')).join('/');
function metadata(mode,parts,parent,value){
 const key=parts.at(-1),root=parts.length===1;
 const m={kind:value===null?'null':typeof value,readOnly:value===null||!safe(key)};
 // Schema identities are not editable by this scalar tool.
 if(['format','version','space'].includes(key)||key==='type'||key==='kind'||key==='id')m.readOnly=true;
 if((mode==='geometry'||mode==='authoring'||mode==='authoring-group')&&key==='dimension'&&typeof value==='number')
  Object.assign(m,{kind:'enum',options:[{value:0,label:'3D'},{value:1,label:'XY 2D'},{value:2,label:'XZ 2D'}]});
 if((mode==='geometry'||mode==='authoring'||mode==='authoring-group')&&key==='samplesPerCurve')
  Object.assign(m,{min:4,max:256,integer:true});
 if(mode==='population-graph'&&parts.length===3&&parts[0]==='nodes'&&own(population,parent.type)){
  const f=population[parent.type].fields;
  if(own(f,key)){
   const d=f[key];
   if(d.kind==='enum')Object.assign(m,{kind:'enum',options:d.options.map(v=>({value:v,label:String(v)}))});
   if(d.kind==='number')Object.assign(m,{min:d.min,max:d.max,integer:d.integer});
  }
 }
 if(mode==='geometry-graph'&&parts.length===3&&parts[0]==='nodes'&&typeof value==='number'&&own(geometry,key)){
  const [min,max]=geometry[key];Object.assign(m,{min,max});
 }
 return m;
}
function walk(text,mode){
 const validation=validateJsonSettings(text,mode);
 if(!validation.ok)throw Error(validation.errors.join('\n'));
 const root=JSON.parse(text),fields=[];
 function visit(value,parts,parent){
  if(parts.length>MAX_DEPTH)throw Error('Structured editor depth limit; use JSON tab.');
  if(value!==null&&typeof value==='object'){
   for(const key of Object.keys(value)){
    if(!safe(key))throw Error('Unsupported property key; use JSON tab.');
    visit(value[key],parts.concat(key),value);
   }
  }else{
   if(fields.length>=MAX_FIELDS)throw Error('Structured editor field limit; use JSON tab.');
   fields.push({path:pointer(parts),parts,value,...metadata(validation.mode,parts,parent,value)});
  }
 }
 visit(root,[],null);return {root,fields,mode:validation.mode};
}
function listJsonProperties(text,mode='auto',filter='',page=0){
 if(typeof filter!=='string'||filter.length>200||!Number.isSafeInteger(page)||page<0)throw Error('Invalid property filter or page.');
 const w=walk(text,mode),query=filter.trim().toLowerCase();
 const rows=w.fields.filter(f=>!query||f.path.toLowerCase().includes(query));
 const pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE)),current=Math.min(page,pages-1);
 return {mode:w.mode,total:rows.length,all:w.fields.length,page:current,pages,
  fields:rows.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE).map(({parts,...f})=>f)};
}
function editJsonProperty(text,mode,fieldPath,value){
 if(typeof fieldPath!=='string'||fieldPath.length>2048)throw Error('Invalid property path.');
 const w=walk(text,mode),f=w.fields.find(x=>x.path===fieldPath);
 if(!f||f.readOnly)throw Error('Property is missing or read-only.');
 if(f.kind==='enum'){
  if(!f.options.some(o=>Object.is(o.value,value)))throw Error('Invalid enum value.');
 }else if(typeof value!==typeof f.value||value===null)throw Error('Property type must not change.');
 if(typeof value==='number'&&(!Number.isFinite(value)||(f.integer&&!Number.isInteger(value))||
   (f.min!==undefined&&value<f.min)||(f.max!==undefined&&value>f.max)))throw Error('Number outside allowed range.');
 if(Object.is(f.value,value))return {text,validation:validateJsonSettings(text,w.mode),changed:false};
 let target=w.root;
 for(const key of f.parts.slice(0,-1))target=target[key];
 target[f.parts.at(-1)]=value;
 const draft=JSON.stringify(w.root,null,2)+'\n',validation=validateJsonSettings(draft,w.mode);
 if(!validation.ok)throw Error(validation.errors.join('\n'));
 return {text:draft,validation,changed:true};
}
module.exports={listJsonProperties,editJsonProperty,PAGE_SIZE};
