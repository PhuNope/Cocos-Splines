'use strict';
/** Content-addressed LOD package metadata in standard glTF extras.
 * Hash the complete canonical JSON (except this field) and padded BIN.
 * Deterministic, not a signature or authenticated source identity. */
const crypto=require('node:crypto');
const {fingerprintPbrSource}=require('./SplineGeometryTextureAssetSource');
const SOURCE='cocosSplinesLodSource';
const KEY='cocosSplinesLodPackage',MAX_BYTES=24*1024*1024,MAX_TOTAL=48*1024*1024;
const HEX=/^[0-9a-f]{64}$/;
const hash=(...parts)=>{const h=crypto.createHash('sha256');for(const p of parts)h.update(p);return h.digest('hex');};
function parseGlb(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<28||bytes.length>MAX_BYTES||
    bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length||
    bytes.readUInt32LE(16)!==0x4e4f534a)throw Error('Invalid LOD GLB header.');
 const size=bytes.readUInt32LE(12),end=20+size;
 if(!size||size%4||end+8>bytes.length||bytes.readUInt32LE(end+4)!==0x004e4942||
    bytes.readUInt32LE(end)%4||end+8+bytes.readUInt32LE(end)!==bytes.length)throw Error('Invalid LOD GLB chunks.');
 const model=JSON.parse(bytes.subarray(20,end).toString('utf8'));
 if(!model||typeof model!=='object'||Array.isArray(model)||model.asset?.generator!=='Cocos Splines V2 Mesh Bake'||
    model.extras?.cocosSplinesBake?.embeddedPbr!==true)throw Error('Invalid embedded PBR GLB.');
 return {model,bin:bytes.subarray(end+8)};
}
function encodeGlb(model,bin){
 const json=Buffer.from(JSON.stringify(model),'utf8'),padding=(4-json.length%4)%4,total=28+json.length+padding+bin.length;
 if(total>MAX_BYTES)throw Error('Embedded PBR GLB exceeds 24 MiB file budget with provenance.');
 const h=Buffer.alloc(20),b=Buffer.alloc(8);
 h.writeUInt32LE(0x46546c67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(total,8);h.writeUInt32LE(json.length+padding,12);h.writeUInt32LE(0x4e4f534a,16);
 b.writeUInt32LE(bin.length,0);b.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([h,json,Buffer.alloc(padding,32),b,bin]);
}
function levelOf(model){return model.extras.cocosSplinesBake.lodLevel??0;}
function payloadDigest(model,bin){
 // The parsed model is local; shallow-copy extras, never mutate input.
 const extras={...model.extras};delete extras[KEY];
 const json=Buffer.from(JSON.stringify({...model,extras}),'utf8');
 return hash('CocosSplines/PBR-LOD-payload/v1\0',String(json.length),'\0',json,bin);
}
function packageId(digests){return hash('CocosSplines/PBR-LOD-package/v1\0',digests.join(':'));}
function validateOrdered(files){
 if(!Array.isArray(files)||files.length!==3||Array.from(files).some((f,i)=>f?.lodLevel!==i||!Buffer.isBuffer(f.content)))
  throw Error('Expected three ordered LOD GLBs.');
 let total=0;
 const parsed=files.map((f,i)=>{
  total+=f.content.length;if(total>MAX_TOTAL)throw Error('PBR LOD package exceeds 48 MiB combined file budget.');
  const p=parseGlb(f.content);if(levelOf(p.model)!==i)throw Error('LOD package level mismatch at LOD'+i+'.');return p;
 });
 return parsed;
}
const validIdentity=v=>!!v&&['sceneUuid','nodeUuid','componentUuid'].every(k=>typeof v[k]==='string'&&v[k].length>0&&v[k].length<=128);
const validId=v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(v);
function validateSourceProof(p){
 if(!p||p.version!==1||!validIdentity(p)||typeof p.all!=='boolean'||
    !Array.isArray(p.outputIds)||p.outputIds.length<1||p.outputIds.length>4||
    Array.from(p.outputIds).some(v=>!validId(v))||new Set(p.outputIds).size!==p.outputIds.length||
    (!p.all&&p.outputIds.length!==1)||!HEX.test(p.geometryDigest||'')||
    !Array.isArray(p.materials)||p.materials.length!==p.outputIds.length||
    Array.from(p.materials).some((m,i)=>m?.outputId!==p.outputIds[i]||m.version!==1||
      typeof m.settingsDigest!=='string'||!HEX.test(m.settingsDigest)||typeof m.pixelsDigest!=='string'||!HEX.test(m.pixelsDigest)))
  throw Error('Invalid LOD source renderer proof.');
 return {version:1,sceneUuid:p.sceneUuid,nodeUuid:p.nodeUuid,componentUuid:p.componentUuid,all:p.all,
  outputIds:p.outputIds.slice(),geometryDigest:p.geometryDigest,materials:p.materials.map(m=>({outputId:m.outputId,version:1,settingsDigest:m.settingsDigest,pixelsDigest:m.pixelsDigest}))};
}
/** Geometry/tangent streams at all three levels plus the actual material
 * descriptors and decoded pixel buffers used by the encoder. No transform
 * or project absolute path: world placement is independently checked. */
function createLodSourceProof(snapshot,loaded,settings){
 if(!validIdentity(snapshot?.sourceIdentity)||!Array.isArray(snapshot.levels)||snapshot.levels.length!==3||
    !Array.isArray(loaded)||!loaded.length||loaded.length>4)throw Error('LOD source capture identity unavailable.');
 const ids=loaded.map(o=>o.outputId);
 if(snapshot.levels.some((l,i)=>l.lodLevel!==i||!Array.isArray(l.outputs)||JSON.stringify(l.outputs.map(o=>o.outputId))!==JSON.stringify(ids)))
  throw Error('LOD source output order changed.');
 const geometryDigest=hash('CocosSplines/LOD-source-geometry/v1\0',JSON.stringify(snapshot.levels.map(l=>({lodLevel:l.lodLevel,
  outputs:l.outputs.map(o=>({outputId:o.outputId,geometry:o.geometry,sourceTangents:o.sourceTangents,destinationTangents:o.destinationTangents}))}))));
 return validateSourceProof({version:1,...snapshot.sourceIdentity,all:settings.mode==='pbrGlbAll',outputIds:ids,geometryDigest,
  materials:loaded.map((o,i)=>({outputId:o.outputId,...fingerprintPbrSource(snapshot.levels[0].outputs[i],o)}))});
}
function compareLodSourceProof(expected,current){
 const a=validateSourceProof(expected),b=validateSourceProof(current);
 if(a.sceneUuid!==b.sceneUuid||a.nodeUuid!==b.nodeUuid||a.componentUuid!==b.componentUuid)return {status:'identity-mismatch'};
 if(a.all!==b.all||JSON.stringify(a.outputIds)!==JSON.stringify(b.outputIds))return {status:'layout-mismatch'};
 if(a.geometryDigest!==b.geometryDigest)return {status:'geometry-stale'};
 if(JSON.stringify(a.materials)!==JSON.stringify(b.materials))return {status:'material-stale'};
 return {status:'matched'};
}
function sealLodPackage(files,sourceProof){
 const parsed=validateOrdered(files);
 if(parsed.some(p=>Object.hasOwn(p.model.extras,KEY)))throw Error('LOD package already has provenance.');
 const source=sourceProof===undefined?undefined:validateSourceProof(sourceProof);
 if(parsed.some(p=>Object.hasOwn(p.model.extras,SOURCE)))throw Error('LOD package already has source proof.');
 if(source)for(const p of parsed)p.model.extras[SOURCE]=source;
 const digests=parsed.map(p=>payloadDigest(p.model,p.bin)),id=packageId(digests);
 let fileBytes=0;
 const sealed=parsed.map((p,i)=>{
  const provenance={version:1,packageId:id,lodLevel:i,payloadDigests:digests.slice()};
  const content=encodeGlb({...p.model,extras:{...p.model.extras,[KEY]:provenance}},p.bin);
  fileBytes+=content.length;
  if(fileBytes>MAX_TOTAL)throw Error('PBR LOD package exceeds 48 MiB combined file budget with provenance.');
  return {...files[i],content,report:{...files[i].report,fileBytes:content.length,packageId:id,payloadDigest:digests[i]}};
 });
 return {files:sealed,packageId:id,payloadDigests:digests,fileBytes,...(source?{source}:{})};
}
function inspectLodProvenance(bytes,expectedLevel){
 const {model,bin}=parseGlb(bytes);
 if(levelOf(model)!==expectedLevel)throw Error('LOD package level mismatch at LOD'+expectedLevel+'.');
 if(!Object.hasOwn(model.extras,KEY)){
  if(Object.hasOwn(model.extras,SOURCE))throw Error('LOD source proof requires package provenance.');
  return {status:'legacy'};
 }
 const p=model.extras[KEY];
 if(!p||Object.keys(p).length!==4||p.version!==1||p.lodLevel!==expectedLevel||!HEX.test(p.packageId||'')||
    !Array.isArray(p.payloadDigests)||p.payloadDigests.length!==3||Array.from(p.payloadDigests).some(h=>typeof h!=='string'||!HEX.test(h))||
    packageId(p.payloadDigests)!==p.packageId)throw Error('Invalid LOD package provenance at LOD'+expectedLevel+'.');
 if(payloadDigest(model,bin)!==p.payloadDigests[expectedLevel])throw Error('LOD package payload integrity mismatch at LOD'+expectedLevel+'.');
 const source=Object.hasOwn(model.extras,SOURCE)?validateSourceProof(model.extras[SOURCE]):undefined;
 return {status:'verified',packageId:p.packageId,payloadDigests:p.payloadDigests.slice(),...(source?{source}:{})};
}
function verifyLodProvenance(records,{allowLegacy=false}={}){
 if(!Array.isArray(records)||records.length!==3)throw Error('Expected three LOD provenance records.');
 if(records.every(r=>r?.status==='legacy')){
  if(!allowLegacy)throw Error('LOD package has no provenance; export All LODs again.');
  return {status:'legacy'};
 }
 if(records.some(r=>r?.status!=='verified'))throw Error('Mixed legacy and verified LOD package files.');
 const first=records[0];
 if(records.some(r=>r.packageId!==first.packageId||JSON.stringify(r.payloadDigests)!==JSON.stringify(first.payloadDigests)||JSON.stringify(r.source)!==JSON.stringify(first.source)))
  throw Error('LOD package provenance mismatch: files belong to different content sets.');
 return {status:'verified',packageId:first.packageId,payloadDigests:first.payloadDigests.slice(),...(first.source?{source:first.source}:{})};
}
/** Comparison helper: original standalone bytes, without package metadata.
 * Also useful for deterministic parity tests. */
function unsealLodGlb(bytes,level){
 inspectLodProvenance(bytes,level);
 const {model,bin}=parseGlb(bytes);delete model.extras[KEY];delete model.extras[SOURCE];return encodeGlb(model,bin);
}
module.exports={sealLodPackage,inspectLodProvenance,verifyLodProvenance,unsealLodGlb,createLodSourceProof,compareLodSourceProof};
