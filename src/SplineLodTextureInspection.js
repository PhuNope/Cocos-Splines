'use strict';
const crypto=require('node:crypto');
const {auditExistingLodGroup}=require('./SplinePbrLodGroup');
const CHANNELS={albedo:'mainTexture',normal:'normalMap',orm:'pbrMap',emissive:'emissiveMap',occlusion:'occlusionMap'};
const LIMITS={slots:512,textures:128,pixels:16*1024*1024};
const label=v=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,160):null;
const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const boolean=v=>typeof v==='boolean'?v:null;
function inspectTexture(texture,cc,budget){
 const out={uuid:label(texture.uuid),name:label(texture.name),issues:[],format:null,image:null,sampler:null,mipmaps:null,bytes:{status:'unavailable'},strictReadiness:'unknown'};
 const get=(name,fn)=>{try{return fn();}catch(e){out.issues.push(name+': '+String(e?.message||e).slice(0,160));return null;}};
 out.width=get('width',()=>number(texture.width));out.height=get('height',()=>number(texture.height));
 out.format=get('pixel format',()=>number(texture.getPixelFormat?.()));
 const image=get('image',()=>texture.image);
 if(image){
  out.image={uuid:get('image UUID',()=>label(image.uuid)),name:get('image name',()=>label(image.name)),width:get('image width',()=>number(image.width)),height:get('image height',()=>number(image.height)),format:get('image format',()=>number(image.format)),compressed:get('compression',()=>boolean(image.isCompressed)),nativeImageAsset:!!cc.ImageAsset&&image instanceof cc.ImageAsset};
  const data=get('image data',()=>image.data);
  if(data!=null){
   const raw=data instanceof Uint8Array||data instanceof Uint8ClampedArray;
   out.bytes={status:raw?'byte-view':'unsupported-representation',representation:raw?(data instanceof Uint8ClampedArray?'Uint8ClampedArray':'Uint8Array'):'non-byte-view',byteLength:raw?data.byteLength:null};
   const {width:w,height:h}=out.image,format=cc.gfx?.Format?.RGBA8;
   if(raw&&format!==undefined&&out.format===format&&out.image.format===format&&out.image.compressed===false&&out.image.nativeImageAsset&&Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=4096&&h<=4096&&data.byteLength===w*h*4){
    if(budget.pixels+w*h<=LIMITS.pixels){
     budget.pixels+=w*h;
     const bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
     const digest=crypto.createHash('sha256').update('CocosSplines/LOD-rgba8/v1\0'+w+'x'+h+'\0').update(bytes).digest('hex');
     const samples=[[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([u,v])=>{const x=Math.floor(w*u),y=Math.floor(h*v),i=(y*w+x)*4;return {x,y,rgba:Array.from(bytes.subarray(i,i+4))};});
     out.bytes={...out.bytes,status:'rgba8-readable',digest,samples};
    }else out.bytes.status='budget-exceeded';
   }
  }
 }
 const s=get('sampler',()=>texture.getSamplerInfo?.());
 if(s)out.sampler=get('sampler fields',()=>Object.fromEntries(['minFilter','magFilter','mipFilter','addressU','addressV','maxAnisotropy'].map(k=>[k,number(s[k])])));
 out.mipmaps=get('mipmaps',()=>({level:number(texture.mipmapLevel),count:Array.isArray(texture.mipmaps)?texture.mipmaps.length:null,baseMatchesImage:Array.isArray(texture.mipmaps)?!!image&&texture.mipmaps[0]===image:null}));
 const filter=cc.gfx?.Filter,address=cc.gfx?.Address;
 const samplerOk=!!out.sampler&&filter?.LINEAR!==undefined&&filter?.NONE!==undefined&&address?.CLAMP!==undefined&&out.sampler.minFilter===filter.LINEAR&&out.sampler.magFilter===filter.LINEAR&&out.sampler.mipFilter===filter.NONE&&out.sampler.addressU===address.CLAMP&&out.sampler.addressV===address.CLAMP&&out.sampler.maxAnisotropy===0&&out.mipmaps?.level===1&&out.mipmaps.count===1&&out.mipmaps.baseMatchesImage===true;
 out.strictReadiness=out.bytes.status==='rgba8-readable'&&out.width===out.image.width&&out.height===out.image.height&&out.width<=1024&&out.height<=1024&&samplerOk&&!out.issues.length?'cpu-sampler-compatible':'unsupported-or-different';
 return out;
}
function inspectLodTextures(root,scene,cc){
 const audit=auditExistingLodGroup(root,scene,cc),report={version:1,mode:'native-lod-texture-inspection',status:'pending',sceneUuid:label(scene?.uuid),root:audit.root??null,structuralStatus:audit.status,baseline:audit.baseline??null,levels:[],textures:[],issues:[],limits:LIMITS,pixelsHashed:0,scope:'current-native-refs-and-cpu-bytes-only'};
 if(audit.status!=='structurally-valid')return {...report,status:'failed',failure:audit.failure};
 const budget={pixels:0},cache=new Map();let slots=0;
 try{
  const group=root.components.find(c=>c instanceof cc.LODGroup);
  for(const [i,lod] of group.LODs.entries()){
   const level={lodLevel:i,slots:[]};report.levels.push(level);
   for(const renderer of lod.renderers){
    for(let j=0;j<renderer.mesh.struct.primitives.length;j++){
     if(++slots>LIMITS.slots)throw Error('Material slot inspection limit reached.');
     const entry={renderer:label(renderer.uuid),node:label(renderer.node?.name),submesh:j,material:null,channels:[],issues:[]};level.slots.push(entry);
     let material;try{material=renderer.getSharedMaterial(j);}catch(e){entry.issues.push('Shared material unavailable: '+String(e?.message||e).slice(0,160));continue;}
     if(!material||typeof material.getProperty!=='function'){entry.issues.push('Material property API unavailable.');continue;}
     entry.material={uuid:label(material.uuid),name:label(material.name),effect:label(material.effectName)};
     for(const [channel,property] of Object.entries(CHANNELS)){
      const binding={channel,property,status:'missing',texture:null};entry.channels.push(binding);
      try{
       const t=material.getProperty(property);
       if(t==null)continue;
       if(!cc.Texture2D||!(t instanceof cc.Texture2D)){binding.status='unsupported-type';continue;}
       if(!cache.has(t)){
        if(cache.size>=LIMITS.textures){binding.status='limit-reached';continue;}
        const info=inspectTexture(t,cc,budget);cache.set(t,report.textures.length);report.textures.push(info);
       }
       binding.status='bound';binding.texture=cache.get(t);
      }catch(e){binding.status='read-error';binding.message=String(e?.message||e).slice(0,160);}
     }
     const orm=entry.channels.find(c=>c.channel==='orm'),ao=entry.channels.find(c=>c.channel==='occlusion');
     entry.occlusionBinding=ao.status==='missing'?'not-explicit':ao.status==='bound'&&orm.status==='bound'&&ao.texture===orm.texture?'shared-orm':'different-or-unavailable';
    }
   }
  }
  report.status=report.levels.some(l=>l.slots.some(s=>s.issues.length||s.channels.some(c=>c.channel!=='occlusion'&&c.status!=='bound'||c.channel==='occlusion'&&!['bound','missing'].includes(c.status))||s.occlusionBinding==='different-or-unavailable'))||report.textures.some(t=>t.strictReadiness!=='cpu-sampler-compatible')?'warning':'inspected';
  if(report.levels.some(l=>l.slots.some(s=>s.channels.some(c=>c.status==='limit-reached')))||report.textures.some(t=>t.bytes.status==='budget-exceeded'))report.status='incomplete';
 }catch(e){report.status='incomplete';report.issues.push(String(e?.message||e).slice(0,512));}
 report.pixelsHashed=budget.pixels;
 return report;
}
function formatTextureInspection(r){
 const counts={};for(const t of r.textures)counts[t.bytes.status]=(counts[t.bytes.status]||0)+1;
 return ['Native texture inspection: '+r.status,'Root: '+(r.root?.name??'unknown'),'Unique texture objects: '+r.textures.length+'; hashed pixels: '+r.pixelsHashed,
  'CPU byte availability: '+(Object.entries(counts).map(([k,n])=>k+'='+n).join(', ')||'none'),
  ...r.levels.map(l=>'LOD'+l.lodLevel+': '+l.slots.length+' inspected material slots'),
  ...(r.failure?['Structural failure: '+r.failure.message]:[]),...r.issues,
  'Full JSON in Console. Current native references only; no original package, shader, color-space or GPU parity proof.'].join('\n');
}
module.exports={inspectTexture,inspectLodTextures,formatTextureInspection};
