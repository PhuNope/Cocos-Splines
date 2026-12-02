'use strict';
/** Bounded, source-only package export. No importer, asset-db writes or scene mutation. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSplineAuthoringGroupJSON,serializeSplineAuthoringGroupJSON,collectPortableAssetReferences,createPortableAssetMapping}=require('./SplineJsonInterop');
const FORMAT='cocos-splines/asset-package',MAX_ASSETS=512,MAX_BYTES=128*1024*1024,MAX_FILE=64*1024*1024,MAX_SCAN=8*1024*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:@[0-9a-f]{1,32})?$/;
const EXT=new Set(['.prefab','.mtl','.json','.asset','.fbx','.gltf','.glb','.png','.jpg','.jpeg','.webp','.tga','.bmp','.hdr','.exr','.mesh','.ktx','.ktx2','.dds','.effect','.bin','.wav','.mp3','.ogg']);
const TEXT=new Set(['.prefab','.mtl','.json','.asset','.gltf']);
const MODEL=new Set(['.fbx','.gltf','.glb','.mesh']);
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const slash=p=>p.split(path.sep).join('/');
function normalizeReference(value){
    if(typeof value!=='string')return null;
    if(UUID.test(value))return value;
    // Creator compact UUID forms: 2 or 5 leading hex digits, then base64 pairs.
    const [head,suffix,...extra]=value.split('@');
    if(extra.length||(suffix!==undefined&&!/^[0-9a-f]{1,32}$/.test(suffix)))return null;
    const prefix=head.length===22?2:head.length===23?5:0;
    if(!prefix||!/^[0-9a-f]+$/.test(head.slice(0,prefix)))return null;
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let hex=head.slice(0,prefix);
    for(let k=prefix;k<head.length;k+=2){
        const a=alphabet.indexOf(head[k]),b=alphabet.indexOf(head[k+1]);
        if(a<0||b<0)return null;
        hex+=((a<<6)|b).toString(16).padStart(3,'0');
    }
    if(hex.length!==32)return null;
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')+(suffix===undefined?'':'@'+suffix);
}
function scanSerializedReferences(text){
    const root=JSON.parse(text),refs=new Set(),unknown=new Set(),stack=[root];let nodes=0;
    while(stack.length){
        const n=stack.pop();
        if(++nodes>200000)throw Error('Serialized dependency scan exceeds node budget.');
        if(!n||typeof n!=='object')continue;
        if(Object.hasOwn(n,'__uuid__')&&typeof n.__uuid__==='string'){
            const uuid=normalizeReference(n.__uuid__);
            if(uuid)refs.add(uuid);else unknown.add(n.__uuid__.slice(0,100));
        }
        for(const v of Object.values(n))if(v&&typeof v==='object')stack.push(v);
    }
    return {refs:[...refs],unknown:[...unknown]};
}
function within(root,file){
    const rel=path.relative(root,file);
    return !!rel&&rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);
}
function regularAsset(root,file){
    if(typeof file!=='string'||!path.isAbsolute(file)||!within(root,path.resolve(file)))throw Error('Asset source outside Project/assets.');
    const relative=path.relative(root,path.resolve(file));
    let cursor=root;
    const parts=relative.split(path.sep);
    for(const [k,part] of ['',...parts].entries()){
        cursor=path.join(cursor,part);
        const st=fs.lstatSync(cursor);
        if(st.isSymbolicLink()||(k===parts.length?!st.isFile():!st.isDirectory()))throw Error('Asset path contains a link or non-regular file.');
    }
    return path.resolve(file);
}
function readStable(root,file,remaining){
    const target=regularAsset(root,file),st=fs.lstatSync(target);
    if(st.size<1||st.size>MAX_FILE||st.size>remaining)throw Error('Asset package byte budget exceeded.');
    const fd=fs.openSync(target,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
    const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
    try{
        const a=fs.fstatSync(fd);
        if(!a.isFile()||!same(a,st))throw Error('Asset changed before read.');
        const bytes=Buffer.alloc(a.size);let offset=0;
        while(offset<bytes.length){
            const got=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);
            if(!got)throw Error('Asset changed during read.');
            offset+=got;
        }
        if(!same(a,fs.fstatSync(fd))||!same(a,fs.lstatSync(target)))throw Error('Asset changed during read.');
        return bytes;
    }finally{fs.closeSync(fd);}
}
function verifyMeta(meta,uuid){
    const expected=uuid.split('@')[0];
    let value;try{value=JSON.parse(meta.toString('utf8'));}catch{throw Error('Invalid source asset .meta JSON.');}
    if(value?.uuid!==expected)throw Error('Source asset .meta UUID mismatch.');
    return value;
}
async function collectAssetPackage(input,{project,request,guard=()=>{}}){
    if(typeof project!=='string'||!path.isAbsolute(project)||typeof request!=='function')throw Error('Project asset resolver unavailable.');
    const root=path.join(project,'assets'),model=parseSplineAuthoringGroupJSON(input);
    const direct=collectPortableAssetReferences(model),directByUuid=new Map(direct.map(r=>[r.uuid,r]));
    if(!direct.length)throw Error('Authoring group contains no portable asset references.');
    const queue=direct.map(r=>({uuid:r.uuid,from:null})),seen=new Set(),files=new Map(),entries=[],unresolved=[],warnings=new Set();
    let total=0;
    const addWarning=s=>{if(warnings.size<512)warnings.add(s);};
    const fetch=async(method,uuid)=>{guard();const value=await request('asset-db',method,uuid);guard();return value;};
    for(let cursor=0;cursor<queue.length;cursor++){
        const {uuid,from}=queue[cursor];
        if(seen.has(uuid))continue;
        seen.add(uuid);
        if(seen.size>MAX_ASSETS)throw Error('Asset package exceeds 512 dependency UUIDs.');
        const required=directByUuid.get(uuid),rootUuid=uuid.split('@')[0];
        let info=await fetch('query-asset-info',uuid);
        if(info?.uuid!==uuid||(required&&info.type!==required.type)){
            if(required)throw Error('Required asset missing or wrong type: '+uuid);
            unresolved.push({uuid,from,reason:'missing or unknown dependency'});continue;
        }
        // Imported subasset UUIDs resolve to the containing source model.
        const rootInfo=rootUuid===uuid?info:await fetch('query-asset-info',rootUuid);
        if(rootInfo?.uuid!==rootUuid){
            if(required)throw Error('Required asset source unavailable: '+uuid);
            unresolved.push({uuid,from,reason:'missing source asset'});continue;
        }
        const url=await fetch('query-url',rootUuid),file=await fetch('query-path',rootUuid);
        if(typeof url!=='string'||!url.startsWith('db://assets/')||typeof file!=='string'||!path.isAbsolute(file)){
            if(required)throw Error('Required asset is not a project source file: '+uuid);
            unresolved.push({uuid,from,reason:'external/built-in/non-project asset'});continue;
        }
        const rel=slash(path.relative(root,path.resolve(file))),ext=path.extname(file).toLowerCase();
        if(!within(root,path.resolve(file))||url!=='db://assets/'+rel||!EXT.has(ext)||/[\\?#\x00-\x1f]/.test(rel)){
            if(required)throw Error('Required asset source path or type unsupported: '+uuid);
            unresolved.push({uuid,from,reason:'unsupported source path or extension'});continue;
        }
        entries.push({uuid,type:info.type,sourceUuid:rootUuid,path:'assets/'+rel,required:!!required,from});
        if(files.has(rel))continue;
        const bytes=readStable(root,file,MAX_BYTES-total);total+=bytes.length;
        const meta=readStable(root,file+'.meta',Math.min(MAX_SCAN,MAX_BYTES-total));total+=meta.length;
        verifyMeta(meta,rootUuid);
        files.set(rel,{bytes,meta,source:file,uuid:rootUuid});
        if(MODEL.has(ext))addWarning('Model dependency coverage is incomplete: assets/'+rel);
        if(ext==='.prefab')addWarning('Prefab script/component classes must already exist in destination: assets/'+rel);
        if(ext==='.effect')addWarning('Effect include dependencies are not traversed: assets/'+rel);
        for(const [kind,data] of [[ext,bytes],['.meta',meta]]){
            if(kind!=='.meta'&&!TEXT.has(kind))continue;
            if(data.length>MAX_SCAN){addWarning('Skipped large serialized dependency scan: assets/'+rel+kind);continue;}
            let scan;
            try{scan=scanSerializedReferences(data.toString('utf8'));}
            catch{addWarning('Unparsed serialized dependency data: assets/'+rel+kind);continue;}
            for(const raw of scan.unknown)addWarning('Unsupported serialized UUID reference: '+raw);
            for(const dep of scan.refs){
                if(!seen.has(dep)&&!queue.some(q=>q.uuid===dep))queue.push({uuid:dep,from:uuid});
                if(queue.length>MAX_ASSETS)throw Error('Asset package exceeds 512 dependency UUIDs.');
            }
        }
    }
    guard();
    const authoring=serializeSplineAuthoringGroupJSON(model),mapping=JSON.stringify(createPortableAssetMapping(model),null,2)+'\n';
    const manifest={format:FORMAT,version:1,groupVersion:model.version,coverage:'explicit-serialized-uuid-references-only',
        complete:false,required:direct.length,entries,unresolved,warnings:[...warnings],
        authoringSha256:sha(Buffer.from(authoring)),mappingSha256:sha(Buffer.from(mapping)),
        files:[...files].map(([rel,x])=>({path:'assets/'+rel,sourceUuid:x.uuid,bytes:x.bytes.length,sha256:sha(x.bytes),metaBytes:x.meta.length,metaSha256:sha(x.meta)}))};
    return {manifest,authoring,mapping,files,total};
}
function writeAssetPackage(folder,plan,{project,guard=()=>{}}){
    if(typeof folder!=='string'||!path.isAbsolute(folder)||path.extname(folder)!=='.spline-package')throw Error('Choose a NEW .spline-package folder name.');
    const target=path.resolve(folder),root=path.resolve(project,'assets');
    const parent=path.dirname(target),realParent=fs.realpathSync(parent),realRoot=fs.realpathSync(root);
    if(parent!==realParent||target===realRoot||within(realRoot,target)||!fs.lstatSync(parent).isDirectory())
        throw Error('Package folder must be outside Project/assets in an existing real directory.');
    guard();
    // Verify the collected snapshot immediately before writing. No source files are modified.
    for(const x of plan.files.values()){
        if(sha(readStable(root,x.source,MAX_FILE))!==sha(x.bytes)||sha(readStable(root,x.source+'.meta',MAX_SCAN))!==sha(x.meta))
            throw Error('Asset source changed; prepare package again.');
    }
    guard();
    fs.mkdirSync(target); // exclusive: existing directory is never overwritten
    const createdFiles=[],createdDirs=[target];
    const ensure=dir=>{
        if(dir===target)return;
        ensure(path.dirname(dir));
        if(!createdDirs.includes(dir)){fs.mkdirSync(dir);createdDirs.push(dir);}
    };
    const write=(relative,bytes)=>{
        const file=path.join(target,relative);
        if(!within(target,file))throw Error('Invalid package output path.');
        ensure(path.dirname(file));
        // Track only files we actually opened, including a partially written file.
        const fd=fs.openSync(file,'wx',0o600);createdFiles.push(file);
        try{fs.writeFileSync(fd,bytes);}finally{fs.closeSync(fd);}
    };
    try{
        for(const [rel,x] of plan.files){guard();write('assets/'+rel,x.bytes);write('assets/'+rel+'.meta',x.meta);}
        write('authoring-group.json',plan.authoring);write('asset-mapping.json',plan.mapping);
        write('manifest.json',JSON.stringify(plan.manifest,null,2)+'\n');
        return {folder:target,files:plan.files.size,bytes:plan.total,unresolved:plan.manifest.unresolved.length,warnings:plan.manifest.warnings.length};
    }catch(error){
        const cleanup=[];
        for(const file of createdFiles.reverse())try{fs.unlinkSync(file);}catch(e){cleanup.push(String(e));}
        for(const dir of createdDirs.reverse())try{fs.rmdirSync(dir);}catch(e){cleanup.push(String(e));}
        if(cleanup.length)throw Error(String(error)+'; partial package cleanup failed: '+target);
        throw error;
    }
}
module.exports={FORMAT,normalizeReference,scanSerializedReferences,collectAssetPackage,writeAssetPackage};
