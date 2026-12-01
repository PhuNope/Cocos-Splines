'use strict';
const fs=require('node:fs'),path=require('node:path');
const {readLodPackage}=require('../../dist/SplinePbrLodGroup');
const PREFIX='[CocosSplinesNativeLodTextures] ',MAX_BYTES=4*1024*1024;
const CHANNELS={albedo:'mainTexture',normal:'normalMap',orm:'pbrMap',emissive:'emissiveMap',occlusion:'occlusionMap'};
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const str=v=>typeof v==='string'&&v.length>0&&v.length<=160;
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
function parseInspection(text){
 check(typeof text==='string'&&Buffer.byteLength(text)<=MAX_BYTES,'Inspection report exceeds 4 MiB.');
 const raw=text.trim();if(raw.startsWith('{'))return JSON.parse(raw);
 const lines=raw.split(/\r?\n/).filter(l=>l.includes(PREFIX));
 check(lines.length===1,'Expected exactly one texture inspection Console line.');
 return JSON.parse(lines[0].slice(lines[0].indexOf(PREFIX)+PREFIX.length));
}
function validateInspection(r){
 check(r?.version===1&&r.mode==='native-lod-texture-inspection'&&r.scope==='current-native-refs-and-cpu-bytes-only'&&['inspected','warning','incomplete','failed'].includes(r.status)&&Array.isArray(r.levels)&&r.levels.length<=3&&Array.isArray(r.textures)&&r.textures.length<=128&&Array.isArray(r.issues)&&integer(r.pixelsHashed,0,16*1024*1024),'Invalid texture inspection report.');
 let pixels=0,slots=0;
 for(const t of r.textures){
  check(t&&Array.isArray(t.issues)&&['rgba8-readable','byte-view','unsupported-representation','unavailable','budget-exceeded'].includes(t.bytes?.status),'Invalid native texture record.');
  if(t.bytes.status==='rgba8-readable'){
   const im=t.image;
   check(im&&integer(im.width,1,4096)&&integer(im.height,1,4096)&&im.nativeImageAsset===true&&im.compressed===false&&hex(t.bytes.digest)&&t.bytes.byteLength===im.width*im.height*4,'Invalid readable pixel proof.');
   pixels+=im.width*im.height;
  }
 }
 check(pixels===r.pixelsHashed,'Hashed pixel count disagrees with records.');
 for(const [i,l] of r.levels.entries()){
  check(l?.lodLevel===i&&Array.isArray(l.slots),'Invalid LOD inspection level.');
  const seen=new Set();
  for(const s of l.slots){
   check(++slots<=512&&str(s?.renderer)&&integer(s.submesh,0,127)&&Array.isArray(s.issues)&&Array.isArray(s.channels),'Invalid material slot.');
   const key=JSON.stringify([s.renderer,s.submesh]);check(!seen.has(key),'Duplicate material slot.');seen.add(key);
   if(s.material===null){check(s.channels.length===0&&s.issues.length>0,'Invalid missing material record.');continue;}
   check(s.material&&s.channels.length===5,'Incomplete channel list.');
   const channels=new Set();
   for(const b of s.channels){
    check(b&&Object.hasOwn(CHANNELS,b.channel)&&b.property===CHANNELS[b.channel]&&!channels.has(b.channel)&&['bound','missing','unsupported-type','read-error','limit-reached'].includes(b.status),'Invalid channel binding.');
    channels.add(b.channel);
    check(b.status==='bound'?integer(b.texture,0,r.textures.length-1):b.texture===null,'Invalid texture reference index.');
   }
  }
 }
 if(['inspected','warning'].includes(r.status))check(r.structuralStatus==='structurally-valid'&&r.levels.length===3&&r.levels.every(l=>l.slots.length>0),'Incomplete structural report.');
 return r;
}
function compareInspection(report,pack){
 const r=validateInspection(report);
 check(Array.isArray(pack?.files)&&pack.files.length===3&&pack.files.every((f,i)=>f.lodLevel===i&&Array.isArray(f.materialProof)&&Array.isArray(f.textureProof)),'Expected strict GLB texture proofs.');
 const association=r.baseline?.packageStatus==='verified'&&hex(r.baseline.packageId)&&pack.provenance?.status==='verified'?(r.baseline.packageId===pack.provenance.packageId?'recorded-package-id-matched':'different-package-id'):'unrecorded-or-legacy';
 const issues=[],checks=[];
 const add=(kind,context)=>issues.push({kind,...context});
 if(association!=='recorded-package-id-matched')add('package-association',{status:association});
 if(!['inspected','warning'].includes(r.status))add('incomplete-inspection',{status:r.status});
 if(r.issues.length)add('inspection-read-issue',{count:r.issues.length});
 for(const [i,expected] of pack.files.entries()){
  const materials=new Map(expected.materialProof.map(m=>[m.name,m])),textures=new Map(expected.textureProof.map(t=>[t.name,t])),seen=new Set(),materialIds=new Map(),textureIds=new Map(),textureNamesById=new Map();
  const level=r.levels[i];
  if(!level){add('missing-level',{lodLevel:i});continue;}
  for(const slot of level.slots){
   const m=slot.material,context={lodLevel:i,renderer:slot.renderer,submesh:slot.submesh,material:m?.name??null};
   if(slot.issues.length)add('material-read-issue',context);
   const wanted=materials.get(m?.name);
   if(!wanted){add('material-name-or-binding',context);continue;}
   seen.add(m.name);
   if(!str(m.uuid)||materialIds.has(m.name)&&materialIds.get(m.name)!==m.uuid)add('material-reference-inconsistent',context);
   materialIds.set(m.name,m.uuid);
   const bound=new Map(slot.channels.map(b=>[b.channel,b])),orm=bound.get('orm'),ao=bound.get('occlusion');
   if(ao.status!=='missing'&&(ao.status!=='bound'||orm.status!=='bound'||ao.texture!==orm.texture))add('occlusion-binding',context);
   const used=new Set();
   for(const channel of ['albedo','normal','orm','emissive']){
    const b=bound.get(channel),name=wanted.channels[channel],e=textures.get(name),ctx={...context,channel,expectedTexture:name};
    check(e&&hex(e.digest),'Missing expected GLB texture proof.');
    if(b.status!=='bound'){add('binding-unavailable',{...ctx,status:b.status});continue;}
    const t=r.textures[b.texture],before=issues.length;
    if(t.name!==name||!str(t.uuid)||used.has(b.texture)||textureIds.has(name)&&textureIds.get(name)!==t.uuid||textureNamesById.has(t.uuid)&&textureNamesById.get(t.uuid)!==name)add('texture-reference',ctx);
    used.add(b.texture);textureIds.set(name,t.uuid);textureNamesById.set(t.uuid,name);
    if(t.width!==e.width||t.height!==e.height||t.image?.width!==e.width||t.image?.height!==e.height)add('dimensions',ctx);
    // Creator 3.8.8 gfx Filter.NONE=0, LINEAR=2; Address.CLAMP=2.
    const s=t.sampler,mip=t.mipmaps;
    if(!s||!mip||Object.values(s).some(v=>v===null)||[mip.level,mip.count,mip.baseMatchesImage].some(v=>v==null))add('sampler-unavailable',ctx);
    else if(s.minFilter!==2||s.magFilter!==2||s.mipFilter!==0||s.addressU!==2||s.addressV!==2||s.maxAnisotropy!==0||mip.level!==1||mip.count!==1||mip.baseMatchesImage!==true)add('sampler-or-mipmap',ctx);
    if(t.issues.length)add('native-read-issue',ctx);
    if(t.bytes.status!=='rgba8-readable')add('cpu-pixels-unavailable',{...ctx,status:t.bytes.status});
    else if(t.bytes.digest!==e.digest){
     const candidates=Object.entries(e.orientationDigests||{}).filter(([,digest])=>digest===t.bytes.digest).map(([key])=>key);
     add(candidates.length?'pixel-orientation-difference':'pixel-content-difference',{...ctx,candidates});
    }
    checks.push({...ctx,status:issues.length===before?'matched-reported-fields':'review-required'});
   }
  }
  for(const name of materials.keys())if(!seen.has(name))add('missing-expected-material',{lodLevel:i,material:name});
 }
 return {schema:'cocos-splines-lod-texture-comparison-v1',status:issues.length?'review-required':'matched-reported-fields',association,packageId:pack.provenance?.packageId??null,sceneUuid:r.sceneUuid??null,root:r.root??null,checks,issues,nativeAcceptance:'NOT_CERTIFIED',
 scope:'reported texture bindings by name, CPU bytes and Creator 3.8.8 sampler fields; no AssetDB ownership, material-to-triangle assignment, shader, color space or GPU proof'};
}
function main(args){
 check(args.length===3,'Usage: compare-lod-textures.cjs inspection.json /absolute/original_LOD0.glb /absolute/assets-root');
 const st=fs.lstatSync(args[0]);check(st.isFile()&&st.size<=MAX_BYTES,'Expected bounded regular inspection file.');
 const report=parseInspection(fs.readFileSync(args[0],'utf8'));
 const pack=readLodPackage(path.resolve(args[1]),path.resolve(args[2]),{verifyTextures:true,diagnoseOrientation:true});
 const result=compareInspection(report,pack);
 console.log(JSON.stringify(result,null,2));return result.status==='matched-reported-fields'?0:1;
}
if(require.main===module)try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(String(e?.message||e));process.exitCode=2;}
module.exports={parseInspection,validateInspection,compareInspection};
