'use strict';
/** Bounded source package export, verification and explicit source/meta installation. No scene mutation. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {parseSplineAuthoringGroupJSON,serializeSplineAuthoringGroupJSON,collectPortableAssetReferences,createPortableAssetMapping,parsePortableAssetMapping}=require('./SplineJsonInterop');
const FORMAT='cocos-splines/asset-package',MAX_ASSETS=512,MAX_BYTES=128*1024*1024,MAX_FILE=64*1024*1024,MAX_SCAN=8*1024*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:@[0-9a-f]{1,32})?$/;
const EXT=new Set(['.prefab','.mtl','.json','.asset','.fbx','.gltf','.glb','.png','.jpg','.jpeg','.webp','.tga','.bmp','.hdr','.exr','.mesh','.ktx','.ktx2','.dds','.effect','.bin','.terrain','.wav','.mp3','.ogg']);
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
// Creator 3.8.8 TerrainAsset native layout (terrain-asset.ts, versions 1–8).
// Read only declared texture IDs; skip numeric buffers without allocating arrays.
function scanTerrainReferences(bytes){
    if(!Buffer.isBuffer(bytes)||bytes.length>MAX_FILE)throw Error('Invalid Terrain binary scan input.');
    if(bytes.length<4)return {version:null,refs:[],unknown:[],supported:false};
    const tag=bytes.readUInt32LE(0),version=tag-0x01010000;
    if(tag===0x01010111)return {version:0,refs:[],unknown:[],supported:true};
    if(version<1||version>8)return {version:null,refs:[],unknown:[],supported:false};
    let offset=4;
    const refs=new Set(),unknown=new Set();
    const skip=n=>{
        if(!Number.isSafeInteger(n)||n<0||n>bytes.length-offset)throw Error('Malformed Terrain binary: truncated or invalid field.');
        const start=offset;offset+=n;return start;
    };
    const int=()=>bytes.readInt32LE(skip(4));
    const count=(limit,label)=>{
        const n=int();if(n<0||n>limit)throw Error('Malformed Terrain binary: invalid '+label+' count.');return n;
    };
    const scalar=()=>version>=7?bytes.readDoubleLE(skip(8)):bytes.readFloatLE(skip(4));
    const finite=()=>{if(!Number.isFinite(scalar()))throw Error('Malformed Terrain binary: nonfinite scalar.');};
    finite(); // terrain tile size
    skip(12); // block count and weight/light map sizes
    const array=(width,label)=>skip(count(Math.floor(MAX_FILE/width),label)*width);
    array(2,'height');
    if(version>=6)array(4,'normal');
    array(1,'weight');
    if(version>=2)array(2,'layer buffer');
    const readRef=()=>{
        const len=count(128,'texture ID byte'),start=skip(len);
        if(!len)return;
        const raw=bytes.toString('latin1',start,start+len),uuid=normalizeReference(raw);
        if(uuid)refs.add(uuid);else unknown.add(JSON.stringify(raw).slice(0,100));
    };
    if(version>=3){
        const layers=count(256,'layer info');
        for(let i=0;i<layers;i++){
            skip(4);finite();readRef();
            if(version>=4){readRef();finite();finite();}
        }
    }
    // Creator exports a capacity-sized buffer, not just the occupied prefix.
    // Do not interpret its zero padding as additional dependency records.
    for(let i=offset;i<bytes.length;i++)if(bytes[i]!==0)throw Error('Malformed Terrain binary: unexpected trailing data.');
    return {version,refs:[...refs],unknown:[...unknown],supported:true};
}
// glTF 2.0 core external resources: no networking or arbitrary file reads.
const GLTF_IMAGE_EXT=new Set(['.png','.jpg','.jpeg','.webp','.ktx','.ktx2','.dds','.bmp','.tga','.hdr','.exr']);
function scanGltfExternalResources(bytes,sourcePath){
    if(!Buffer.isBuffer(bytes)||bytes.length>MAX_SCAN)throw Error('glTF JSON exceeds scan budget.');
    packageAssetPath(sourcePath);
    if(path.posix.extname(sourcePath).toLowerCase()!=='.gltf')throw Error('Invalid glTF source path.');
    return scanGltfModelResources(parseGltfDocument(bytes),sourcePath,null);
}
function parseGltfDocument(bytes){
    let model;try{model=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw Error('Invalid glTF JSON.');}
    if(!model||typeof model!=='object'||Array.isArray(model)||model.asset?.version!=='2.0')throw Error('Unsupported glTF version; expected 2.0.');
    return model;
}
function scanGltfModelResources(model,sourcePath,embeddedBytes){
    let usesEmbedded=false;
    const resources=new Map();
    for(const [key,kind] of [['buffers','buffer'],['images','image']]){
        const entries=model[key]===undefined?[]:model[key];
        if(!Array.isArray(entries)||entries.length>MAX_ASSETS)throw Error('Invalid glTF resource table: '+key);
        for(const [index,entry] of entries.entries()){
            if(!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('Invalid glTF resource record.');
            if(kind==='buffer'&&(!Number.isSafeInteger(entry.byteLength)||entry.byteLength<1||entry.byteLength>MAX_FILE))throw Error('Invalid glTF buffer byteLength.');
            if(entry.uri===undefined){
                if(kind==='image'&&Number.isInteger(entry.bufferView)&&entry.bufferView>=0)continue;
                if(kind==='buffer'&&index===0&&embeddedBytes!==null){
                    if(entry.byteLength>embeddedBytes||embeddedBytes-entry.byteLength>3)throw Error('GLB BIN chunk does not match declared buffer byteLength.');
                    usesEmbedded=true;continue;
                }
                throw Error('Missing glTF '+kind+' URI.');
            }
            const uri=entry.uri;
            if(typeof uri!=='string'||!uri.length)throw Error('Invalid glTF resource URI.');
            if(/^data:/i.test(uri))continue; // Embedded bytes are already in the source file.
            if(uri.length>2048||/^[a-z][a-z0-9+.-]*:/i.test(uri)||/^[\/\\]|[\\?#\x00-\x1f\x7f]/.test(uri))throw Error('Unsafe or nonlocal glTF resource URI: '+uri.slice(0,120));
            const segments=uri.split('/').map(part=>{
                let decoded;try{decoded=decodeURIComponent(part);}catch{throw Error('Invalid percent encoding in glTF URI.');}
                if(!decoded||/[\/\\:#?%\x00-\x1f\x7f]/.test(decoded)||((decoded==='.'||decoded==='..')&&decoded!==part))throw Error('Unsafe glTF URI segment.');
                return decoded;
            });
            const relative=path.posix.normalize(path.posix.join(path.posix.dirname(sourcePath),segments.join('/')));
            packageAssetPath(relative);
            const ext=path.posix.extname(relative).toLowerCase();
            if(kind==='buffer'?ext!=='.bin':!GLTF_IMAGE_EXT.has(ext))throw Error('Unsupported glTF '+kind+' source: '+relative);
            const previous=resources.get(relative);
            resources.set(relative,{path:relative,kind,minBytes:Math.max(previous?.minBytes||0,kind==='buffer'?entry.byteLength:1)});
            if(resources.size>MAX_ASSETS)throw Error('glTF external resource budget exceeded.');
        }
    }
    if(embeddedBytes!==null&&!usesEmbedded)throw Error('GLB BIN chunk has no corresponding embedded buffer.');
    return [...resources.values()];
}
// GLB 2.0 container parser. Only decode the bounded JSON chunk; BIN stays a view.
function readGlbDocument(bytes){
    if(!Buffer.isBuffer(bytes)||bytes.length<20||bytes.length>MAX_FILE)throw Error('Invalid GLB binary size.');
    if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB 2.0 header or declared length.');
    let offset=12,json=null,bin=null,chunks=0,unknownChunks=0;
    while(offset<bytes.length){
        if(++chunks>512||bytes.length-offset<8)throw Error('Invalid GLB chunk header or count.');
        const length=bytes.readUInt32LE(offset),type=bytes.readUInt32LE(offset+4);
        offset+=8;
        if(length%4!==0||length>bytes.length-offset)throw Error('Invalid GLB chunk length or alignment.');
        if(chunks===1&&type!==0x4e4f534a)throw Error('GLB JSON must be the first chunk.');
        if(type===0x4e4f534a){
            if(json!==null||length<4||length>MAX_SCAN)throw Error('Invalid GLB JSON chunk or scan budget.');
            json=bytes.subarray(offset,offset+length);
        }else if(type===0x004e4942){
            if(bin!==null||chunks!==2)throw Error('GLB BIN chunk must occur once, directly after JSON.');
            bin=length;
        }else unknownChunks++;
        offset+=length;
    }
    if(json===null)throw Error('Missing GLB JSON chunk.');
    const model=parseGltfDocument(json);
    return {model,json,bin,unknownChunks};
}
function scanGlbExternalResources(bytes,sourcePath){
    packageAssetPath(sourcePath);
    if(path.posix.extname(sourcePath).toLowerCase()!=='.glb')throw Error('Invalid GLB source path.');
    const {model,bin}=readGlbDocument(bytes);
    return scanGltfModelResources(model,sourcePath,bin);
}
// FBX ASCII 7.x: inspect only immediate filename properties of Objects/Texture
// and Objects/Video. Geometry arrays, comments and quoted text are not paths.
function addFbxMediaResource(media,sourcePath,resources){
    const raw=media.relative||media.filename;
    if(!raw)return;
    const local=raw.replace(/\\/g,'/');
    if(local.length>2048||/^[a-z][a-z0-9+.-]*:|^\//i.test(local)||/[?#%\x00-\x1f\x7f]/.test(local))throw Error('Unsafe or nonlocal FBX media path: '+raw.slice(0,120));
    if(local.split('/').some(part=>!part))throw Error('Invalid FBX media path segment.');
    const relative=path.posix.normalize(path.posix.join(path.posix.dirname(sourcePath),local));
    packageAssetPath(relative);
    const ext=path.posix.extname(relative).toLowerCase();
    if(!GLTF_IMAGE_EXT.has(ext)&&!['.wav','.mp3','.ogg'].includes(ext))throw Error('Unsupported FBX media source: '+relative);
    resources.set(relative,{path:relative,kind:'fbx-media',minBytes:1});
    if(resources.size>MAX_ASSETS)throw Error('FBX media dependency budget exceeded.');
}
function fbxImageSignature(data){
    // Recognize only PNG/JPEG signatures with end markers. No decode or extraction.
    if(data.length>=45&&data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&data.toString('ascii',12,16)==='IHDR'&&data.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')))return 'png';
    if(data.length>=8&&data[0]===255&&data[1]===216&&data[2]===255&&data[data.length-2]===255&&data[data.length-1]===217)return 'jpeg';
    return null;
}
function resolveFbxMediaRecords(mediaRecords,connections,objectIds,sourcePath,embedded,allowEmbedded=true){
    const resources=new Map();
    // Establish normalized safe paths first, including for embedded media.
    // Never waive a path based solely on basename, Content presence, or an ID
    // that is duplicated anywhere in Objects.
    const byId=new Map(),byPath=new Map(),incoming=new Map(),covered=new Set();
    for(const media of mediaRecords){
        const one=new Map();addFbxMediaResource(media,sourcePath,one);
        media.resource=one.values().next().value;
        if(media.resource){
            const list=byPath.get(media.resource.path)||[];list.push(media);byPath.set(media.resource.path,list);
        }
        if(media.id!==null&&objectIds.get(media.id)===1)byId.set(media.id,media);
    }
    for(const edge of connections){
        const list=incoming.get(edge.to)||[];list.push(edge);incoming.set(edge.to,list);
    }
    for(const texture of mediaRecords){
        if(!allowEmbedded||texture.type!=='Texture'||!texture.resource||byId.get(texture.id)!==texture)continue;
        const edges=incoming.get(texture.id)||[];
        if(edges.length!==1)continue;
        const video=byId.get(edges[0].from);
        if(!video||video.type!=='Video'||video.contentCount!==1||!video.content||video.resource?.path!==texture.resource.path)continue;
        const ext=path.posix.extname(video.resource.path).toLowerCase();
        if(video.content==='png'?ext!=='.png':!['.jpg','.jpeg'].includes(ext))continue;
        covered.add(texture);covered.add(video);
    }
    // All records naming a path must be covered, not just one of them.
    for(const [key,records] of byPath)if(!records.every(m=>covered.has(m)))resources.set(key,records[0].resource);
    const resolved=[...byPath].filter(([,records])=>records.every(m=>covered.has(m))).length;
    return {supported:true,resources:[...resources.values()],embedded,...(resolved?{resolvedEmbedded:resolved}:{})};
}
// Parse exact signed int64 decimal IDs without Number rounding.
function fbxAsciiId(value){
    if(typeof value!=='string'||!/^[-+]?\d{1,19}$/.test(value))return null;
    const id=BigInt(value);
    return id<-(1n<<63n)||id>(1n<<63n)-1n?null:id.toString();
}
function fbxAsciiContent(values,overflow){
    if(overflow)return null;
    let start=values[0]===','?1:0;
    const chunks=[];
    for(let i=start;i<values.length;i++){
        const token=values[i];
        if((i-start)%2===1){if(token!==',')return null;continue;}
        if(!token.startsWith('"')||!token.endsWith('"'))return null;
        chunks.push(token.slice(1,-1));
    }
    if(!chunks.length||(values.length-start)%2!==1)return null;
    const encoded=chunks.join('');
    if(!encoded.length||encoded.length>MAX_SCAN||encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return null;
    const data=Buffer.from(encoded,'base64');
    if(data.toString('base64')!==encoded)return null;
    return fbxImageSignature(data);
}
function scanFbxAsciiResources(bytes,sourcePath){
    if(!Buffer.isBuffer(bytes)||bytes.length>MAX_FILE)throw Error('Invalid FBX source size.');
    packageAssetPath(sourcePath);
    if(path.posix.extname(sourcePath).toLowerCase()!=='.fbx')throw Error('Invalid FBX source path.');
    const prefix=bytes.subarray(0,512).toString('utf8');
    if(!/^\uFEFF?\s*;\s*FBX\s+7\.\d+(?:\.\d+)?\b/i.test(prefix))return {supported:false,resources:[],embedded:false};
    if(bytes.length>MAX_SCAN)throw Error('FBX ASCII exceeds scan budget.');
    let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('Invalid FBX ASCII encoding.');}
    const lex=/\s+|;[^\r\n]*|"[^"\r\n]*"|[{}:,]|[^\s;\"{}:,]+/y;
    let offset=0,count=0,pending=null,embedded=false,allowEmbedded=true;
    const stack=[],mediaRecords=[],connections=[],objectIds=new Map();
    const next=()=>{
        while(offset<text.length){
            if(++count>2000000)throw Error('FBX ASCII token budget exceeded.');
            lex.lastIndex=offset;const match=lex.exec(text);
            if(!match)throw Error('Malformed FBX ASCII token.');
            offset=lex.lastIndex;
            const value=match[0];
            if(/^\s|^;/.test(value))continue;
            return value;
        }
        return null;
    };
    const nameToken=value=>typeof value==='string'&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(value);
    const finish=()=>{
        if(!pending)return;
        const {name,values,overflow}=pending,scope=stack[stack.length-1],media=scope?.media,key=name.toLowerCase();
        if(media&&['relativefilename','filename'].includes(key)){
            if(overflow||values.length!==1||!values[0].startsWith('"'))throw Error('Invalid FBX media filename.');
            const field=key==='relativefilename'?'relative':'filename',raw=values[0].slice(1,-1);
            if(Object.hasOwn(media,field)&&media[field]!==raw)throw Error('Conflicting FBX media filename properties.');
            media[field]=raw;
        }else if(media&&key==='content'){
            embedded=true;media.contentCount++;media.content=fbxAsciiContent(values,overflow);
        }else if(stack.length===1&&scope.name==='Connections'&&name==='C'){
            const from=fbxAsciiId(values[2]),to=fbxAsciiId(values[4]);
            if(values[1]!==','||values[3]!==','||from===null||to===null){allowEmbedded=false;}
            else connections.push({from:!overflow&&values.length===5&&values[0]==='"OO"'?from:null,to});
            if(connections.length>200000)throw Error('FBX connection budget exceeded.');
        }else if(stack.length===1&&scope.name==='Objects'){
            // An object without a block could conceal an ambiguous ID.
            const id=fbxAsciiId(values[0]);
            if(id!==null)objectIds.set(id,(objectIds.get(id)||0)+1);
            allowEmbedded=false;
        }
        pending=null;
    };
    let token=next();
    while(token!==null){
        const following=next();
        if(nameToken(token)&&following===':'){
            finish();pending={name:token,values:[],overflow:false};
            token=next();continue;
        }
        if(token===':')throw Error('Malformed FBX ASCII property.');
        if(token==='{'){
            if(!pending||stack.length>=64)throw Error('FBX ASCII nesting or block error.');
            const {name,values,overflow}=pending;
            let media=null;
            if(stack.length===1&&stack[0].name==='Objects'){
                const id=fbxAsciiId(values[0]);
                if(id===null||overflow||(values.length>1&&values[1]!==','))allowEmbedded=false;
                else objectIds.set(id,(objectIds.get(id)||0)+1);
                if(['Texture','Video'].includes(name))media={id,type:name,content:null,contentCount:0};
            }else if(stack[stack.length-1]?.media){
                if(['filename','relativefilename'].includes(name.toLowerCase()))throw Error('Invalid FBX media filename block.');
                if(name.toLowerCase()==='content'){embedded=true;stack[stack.length-1].media.contentCount++;}
            }else if(stack.length===1&&stack[0].name==='Connections')allowEmbedded=false;
            stack.push({name,media});pending=null;
        }else if(token==='}'){
            finish();
            if(!stack.length)throw Error('Malformed FBX ASCII closing brace.');
            const record=stack.pop();
            if(record.media){mediaRecords.push(record.media);if(mediaRecords.length>MAX_ASSETS)throw Error('FBX media record budget exceeded.');}
        }else if(pending){
            // Bounded scratch space: large geometry arrays are not retained.
            if(pending.values.length<257)pending.values.push(token);else pending.overflow=true;
        }else throw Error('Malformed FBX ASCII token outside property.');
        token=following;
    }
    finish();
    if(stack.length)throw Error('Malformed FBX ASCII unclosed block.');
    return resolveFbxMediaRecords(mediaRecords,connections,objectIds,sourcePath,embedded,allowEmbedded);
}
// FBX binary 7.x node framing: 32-bit offsets before 7500, 64-bit after.
// Only Objects/Texture and Objects/Video immediate properties are visited.
// Other subtrees (including compressed geometry) are skipped by checked offsets.
const FBX_BINARY_MAGIC=Buffer.from('Kaydara FBX Binary  \0\x1a\0','latin1');
function scanFbxBinaryResources(bytes,sourcePath){
    if(!Buffer.isBuffer(bytes)||bytes.length>MAX_FILE)throw Error('Invalid FBX source size.');
    packageAssetPath(sourcePath);
    if(path.posix.extname(sourcePath).toLowerCase()!=='.fbx')throw Error('Invalid FBX source path.');
    const opaque={supported:false,resources:[],embedded:false};
    if(bytes.length<FBX_BINARY_MAGIC.length||!bytes.subarray(0,23).equals(FBX_BINARY_MAGIC))return opaque;
    if(bytes.length<27)throw Error('Truncated FBX binary header.');
    const version=bytes.readUInt32LE(23);
    if(version<7000||version>7700||version%100!==0)return opaque;
    const wide=version>=7500,width=wide?8:4,header=3*width+1;
    let count=0,embedded=false;
    const mediaRecords=[],connections=[],objectIds=new Map();
    const uint=offset=>{
        if(!wide)return bytes.readUInt32LE(offset);
        const value=bytes.readBigUInt64LE(offset);
        if(value>BigInt(Number.MAX_SAFE_INTEGER))throw Error('FBX binary offset exceeds safe integer range.');
        return Number(value);
    };
    function node(offset,limit){
        if(++count>200000)throw Error('FBX binary node budget exceeded.');
        if(offset<27||limit-offset<header)throw Error('Truncated FBX binary node header.');
        const end=uint(offset),props=uint(offset+width),propBytes=uint(offset+2*width),nameBytes=bytes[offset+3*width];
        if(end===0){
            if(props||propBytes||nameBytes)throw Error('Invalid FBX binary null record.');
            return null;
        }
        const nameStart=offset+header,propStart=nameStart+nameBytes;
        if(!nameBytes||end>limit||end<=offset||propStart>end||props>1000000||propBytes>end-propStart||props>propBytes)throw Error('Invalid FBX binary node bounds.');
        return {name:bytes.toString('latin1',nameStart,propStart),end,props,propStart,propEnd:propStart+propBytes};
    }
    function visit(start,limit,callback,root=false){
        let offset=start;
        while(offset<limit){
            const n=node(offset,limit);
            if(!n){
                if(!root&&offset+header!==limit)throw Error('Unexpected FBX binary null record.');
                return;
            }
            callback(n);offset=n.end;
        }
        if(root)throw Error('Missing FBX binary root terminator.');
    }
    function filename(n){
        const p=n.propStart;
        if(n.props!==1||n.propEnd-p<5||bytes[p]!==0x53)throw Error('Invalid FBX binary media filename property.');
        const length=bytes.readUInt32LE(p+1);
        if(length>2048||length!==n.propEnd-p-5)throw Error('Invalid FBX binary filename length.');
        try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(p+5,n.propEnd));}
        catch{throw Error('Invalid FBX binary filename encoding.');}
    }
    // IDs are signed int64 in FBX 7.x. Keep exact BigInt identity rather
    // than rounding IDs through Number. Unknown property layouts stay external.
    function objectId(n){
        if(n.props<1||n.propEnd-n.propStart<9||bytes[n.propStart]!==0x4c)return null;
        return bytes.readBigInt64LE(n.propStart+1).toString();
    }
    function connection(n){
        const p=n.propStart;
        if(n.props!==3||n.propEnd-p!==25||bytes[p]!==0x53||bytes.readUInt32LE(p+1)!==2||bytes.toString('ascii',p+5,p+7)!=='OO'||bytes[p+7]!==0x4c||bytes[p+16]!==0x4c)return null;
        return {from:bytes.readBigInt64LE(p+8).toString(),to:bytes.readBigInt64LE(p+17).toString()};
    }
    function contentType(n){
        const p=n.propStart;
        if(n.props!==1||n.propEnd-p<5||bytes[p]!==0x52)return null;
        const length=bytes.readUInt32LE(p+1);
        if(length!==n.propEnd-p-5)throw Error('Invalid FBX binary embedded Content length.');
        const data=bytes.subarray(p+5,n.propEnd);
        return fbxImageSignature(data);
    }
    visit(27,bytes.length,top=>{
        if(top.name==='Connections'){
            visit(top.propEnd,top.end,field=>{
                if(field.name!=='C')return;
                const edge=connection(field);if(edge)connections.push(edge);
                // Unrecognized incoming connections cannot prove exclusivity.
                else if(field.props>=3){
                    const p=field.propStart;
                    if(field.propEnd-p>=25&&bytes[p]===0x53&&bytes.readUInt32LE(p+1)===2&&bytes[p+7]===0x4c&&bytes[p+16]===0x4c)
                        connections.push({from:null,to:bytes.readBigInt64LE(p+17).toString()});
                }
                if(connections.length>200000)throw Error('FBX connection budget exceeded.');
            });return;
        }
        if(top.name!=='Objects')return;
        visit(top.propEnd,top.end,object=>{
            const id=objectId(object);
            if(id!==null)objectIds.set(id,(objectIds.get(id)||0)+1);
            if(!['Texture','Video'].includes(object.name))return;
            const media={id,type:object.name,content:null,contentCount:0};
            visit(object.propEnd,object.end,field=>{
                const key=field.name.toLowerCase();
                if(key==='content'){embedded=true;media.contentCount++;media.content=contentType(field);return;}
                if(key!=='filename'&&key!=='relativefilename')return;
                const name=key==='relativefilename'?'relative':'filename',raw=filename(field);
                if(Object.hasOwn(media,name)&&media[name]!==raw)throw Error('Conflicting FBX media filename properties.');
                media[name]=raw;
            });
            mediaRecords.push(media);
            if(mediaRecords.length>MAX_ASSETS)throw Error('FBX media record budget exceeded.');
        });
    },true);
    return resolveFbxMediaRecords(mediaRecords,connections,objectIds,sourcePath,embedded);
}
function scanFbxResources(bytes,sourcePath){
    if(Buffer.isBuffer(bytes)&&bytes.length>=23&&bytes.subarray(0,23).equals(FBX_BINARY_MAGIC))return scanFbxBinaryResources(bytes,sourcePath);
    return scanFbxAsciiResources(bytes,sourcePath);
}
// Raw model sidecars are path dependencies, not UUID references.
const FBX_AUDIO_EXT=new Set(['.wav','.mp3','.ogg']);
function isRawModelResource(ref){
    const ext=path.posix.extname(ref.path).toLowerCase();
    return ref.kind==='buffer'?ext==='.bin':ref.kind==='image'?GLTF_IMAGE_EXT.has(ext):ref.kind==='fbx-media'&&(GLTF_IMAGE_EXT.has(ext)||FBX_AUDIO_EXT.has(ext));
}
function isRawManifestExtension(name,version){
    const ext=path.posix.extname(name).toLowerCase();
    return version>=8&&ext==='.bin'||version>=9&&(GLTF_IMAGE_EXT.has(ext)||FBX_AUDIO_EXT.has(ext));
}
function verifyGltfResourceCoverage(resources,files){
    for(const ref of resources){
        const file=files.get(ref.path);
        if(!file||ref.uuid&&(file.uuid||file.sourceUuid)!==ref.uuid)throw Error('Missing '+(ref.kind==='fbx-media'?'FBX media':'glTF external')+' dependency: '+ref.path+'; re-export package with indexed source assets.');
        const size=Buffer.isBuffer(file.bytes)?file.bytes.length:file.bytes;
        if(size<ref.minBytes)throw Error('glTF external buffer shorter than declared byteLength: '+ref.path);
    }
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
// Compare exact JSON token bytes, ignoring only the four JSON whitespace
// bytes outside strings. No canonicalization, key sorting, or numeric coercion.
// This is a diagnostic candidate signal, not a duplicate-key validator.
function sameJsonTokenBytes(a,b){
    let i=0,j=0,quoted=false,escaped=false;
    const space=c=>c===32||c===9||c===10||c===13;
    while(i<a.length||j<b.length){
        if(!quoted){while(i<a.length&&space(a[i]))i++;while(j<b.length&&space(b[j]))j++;}
        if(i===a.length||j===b.length)return i===a.length&&j===b.length&&!quoted;
        const c=a[i++];if(c!==b[j++])return false;
        if(quoted){
            if(escaped)escaped=false;
            else if(c===92)escaped=true;
            else if(c===34)quoted=false;
        }else if(c===34)quoted=true;
    }
    return !quoted;
}
// Input has already passed strict UTF-8 decoding and JSON.parse. Scan the
// original tokens because JSON.parse silently collapses repeated object keys.
// Report status only: never expose duplicate key names or metadata values.
function reviewJsonKeys(text){
    const stack=[];let tokens=0;
    const space=c=>c===32||c===9||c===10||c===13;
    for(let i=0;i<text.length;){
        const c=text.charCodeAt(i++);
        if(space(c))continue;
        if(++tokens>100000)return 'limit-exceeded';
        if(c===123||c===91){
            if(stack.length>=64)return 'limit-exceeded';
            stack.push(c===123?new Set():null);
        }else if(c===125||c===93){
            stack.pop();
        }else if(c===34){
            const start=i-1;
            while(i<text.length){
                const next=text.charCodeAt(i++);
                if(next===92)i++;
                else if(next===34)break;
            }
            let j=i;while(j<text.length&&space(text.charCodeAt(j)))j++;
            if(text.charCodeAt(j)===58){
                const keys=stack[stack.length-1];
                if(!keys)return 'limit-exceeded';
                const key=JSON.parse(text.slice(start,i));
                if(keys.has(key))return 'duplicate-key';
                keys.add(key);
            }
        }else if(c===45||c>=48&&c<=57||c===116||c===102||c===110){
            // Validated primitive: consume to the next structural delimiter.
            while(i<text.length&&!space(text.charCodeAt(i))&&!',]}'.includes(text[i]))i++;
        }
    }
    return 'unique-keys';
}
// Inspect explicit UUID fields and dependency containers, not arbitrary strings.
// Root identity is compared separately. Normalized UUIDs are the only values
// exposed; unfamiliar reference shapes are counted without echoing their data.
function scanMetadataReferences(root){
    // Incremental typed path digests keep memory bounded even for long keys.
    // JSON.stringify preserves lone UTF-16 surrogates and delimiter boundaries.
    const rootPath=sha(Buffer.from('metadata-reference-path-v1'));
    const childPath=(parent,kind,key)=>sha(Buffer.from(JSON.stringify([parent,kind,key])));
    const counts=new Map(),slots=new Map(),stack=[{value:root,depth:0,mode:0,pathId:rootPath}];let visited=0,unknown=0;
    const add=(value,pathId,kind)=>{
        const id=normalizeReference(value);
        if(!id){unknown++;return;}
        counts.set(id,(counts.get(id)||0)+1);
        slots.set(childPath(pathId,kind,''),id);
    };
    while(stack.length){
        const {value,depth,mode,pathId}=stack.pop();
        if(++visited>20000||depth>64)return {status:'limit-exceeded'};
        if(value===null)continue;
        if(typeof value!=='object'){
            if(mode)add(value,pathId,'value');
            continue;
        }
        if(mode===1)unknown++; // A singular UUID field is not a container.
        const keys=Object.keys(value);
        if(keys.length+visited+stack.length>20000)return {status:'limit-exceeded'};
        for(const key of keys){
            if(depth===0&&key==='uuid')continue;
            const child=value[key];
            // Some dependency tables use UUIDs as map keys.
            const array=Array.isArray(value);
            const childId=childPath(pathId,array?'index':'property',key);
            if(mode===2&&!array&&normalizeReference(key))add(key,childId,'map-key');
            const next=/^(?:dependencies|deps)$/i.test(key)?2:
                /^(?:uuid|__uuid__|assetUuid)$/i.test(key)?1:mode===2?2:0;
            stack.push({value:child,depth:depth+1,mode:next,pathId:childId});
        }
    }
    return {status:unknown?'partial':'scanned',counts,slots,unknown};
}
// Compare recognized references at exact typed JSON locations. Array order
// matters; object enumeration order does not. Values and UUID-map keys have
// distinct role digests, so both can coexist at one property.
function compareReferenceSlots(a,b){
    const result={beforeStatus:a.status,afterStatus:b.status,completeCoverage:false,
        beforeCount:a.slots?.size??null,afterCount:b.slots?.size??null,
        changed:null,added:0,removed:0,rebound:0,samples:[],truncated:false};
    if(!a.slots||!b.slots)return result;
    for(const pathSha256 of [...new Set([...a.slots.keys(),...b.slots.keys()])].sort()){
        const previous=a.slots.get(pathSha256),current=b.slots.get(pathSha256);
        if(previous===current)continue;
        const kind=previous===undefined?'added':current===undefined?'removed':'rebound';
        result[kind]++;
        if(result.samples.length<24)result.samples.push({pathSha256,kind,before:previous??null,after:current??null});
        else result.truncated=true;
    }
    result.changed=result.added+result.removed+result.rebound>0;
    return result;
}
function compareMetadataReferences(before,after){
    const scan=parsed=>parsed?.keyReview==='unique-keys'?scanMetadataReferences(parsed.value):
        {status:parsed?'ambiguous-or-unreviewed':'invalid-or-absent'};
    const a=scan(before),b=scan(after);
    const result={beforeStatus:a.status,afterStatus:b.status,completeCoverage:false,
        beforeUnknown:a.unknown??null,afterUnknown:b.unknown??null,
        beforeDistinct:a.counts?.size??null,afterDistinct:b.counts?.size??null,
        changed:null,added:0,removed:0,occurrenceChanges:0,samples:[],truncated:false};
    result.slotReview=compareReferenceSlots(a,b);
    if(!a.counts||!b.counts)return result;
    for(const uuid of [...new Set([...a.counts.keys(),...b.counts.keys()])].sort()){
        const previous=a.counts.get(uuid)||0,current=b.counts.get(uuid)||0;
        if(previous===current)continue;
        if(!previous)result.added++;
        else if(!current)result.removed++;
        else result.occurrenceChanges++;
        if(result.samples.length<24)result.samples.push({uuid,before:previous,after:current});
        else result.truncated=true;
    }
    result.changed=result.added+result.removed+result.occurrenceChanges>0;
    return result;
}
// Compare top-level subMetas by original map key, not just UUID multiset.
// Importer/type strings are hints, not verified runtime asset types.
function scanSubassetMapping(parsed){
    if(parsed?.keyReview!=='unique-keys')return {status:'ambiguous-or-unreviewed'};
    const root=parsed.value,table=root.subMetas;
    const rows=new Map(),ids=new Set();
    if(!Object.hasOwn(root,'subMetas'))return {status:'scanned',rows,invalid:0,duplicates:0};
    if(!table||typeof table!=='object'||Array.isArray(table))return {status:'invalid-table'};
    const keys=Object.keys(table);
    if(keys.length>2048)return {status:'limit-exceeded'};
    let invalid=0,duplicates=0;
    const hint=(row,key)=>{
        if(!Object.hasOwn(row,key))return null;
        const value=row[key];
        return typeof value==='string'&&/^[A-Za-z0-9_.-]{1,100}$/.test(value)?value:undefined;
    };
    for(const key of keys){
        const row=table[key];
        if(!row||typeof row!=='object'||Array.isArray(row)||!key.length||key.length>256){invalid++;continue;}
        const uuid=normalizeReference(row.uuid),importer=hint(row,'importer'),type=hint(row,'type');
        if(!uuid||uuid===root.uuid||importer===undefined||type===undefined){invalid++;continue;}
        if(ids.has(uuid))duplicates++;
        ids.add(uuid);
        rows.set(key,{uuid,importer,type});
    }
    return {status:invalid||duplicates?'partial':'scanned',rows,invalid,duplicates};
}
function compareSubassetMapping(before,after){
    const a=scanSubassetMapping(before),b=scanSubassetMapping(after);
    const result={beforeStatus:a.status,afterStatus:b.status,completeCoverage:false,
        beforeCount:a.rows?.size??null,afterCount:b.rows?.size??null,
        beforeInvalid:a.invalid??null,afterInvalid:b.invalid??null,
        beforeDuplicates:a.duplicates??null,afterDuplicates:b.duplicates??null,
        changed:null,added:0,removed:0,rebound:0,hintChanges:0,samples:[],truncated:false};
    if(!a.rows||!b.rows)return result;
    for(const key of [...new Set([...a.rows.keys(),...b.rows.keys()])].sort()){
        const previous=a.rows.get(key),current=b.rows.get(key);
        let kind;
        if(!previous){kind='added';result.added++;}
        else if(!current){kind='removed';result.removed++;}
        else if(previous.uuid!==current.uuid){kind='rebound';result.rebound++;}
        else if(previous.importer!==current.importer||previous.type!==current.type){kind='hint-changed';result.hintChanges++;}
        else continue;
        // A digest permits correlation without exposing arbitrary authored names.
        if(result.samples.length<24)result.samples.push({keySha256:sha(Buffer.from(key,'utf8')),kind,before:previous??null,after:current??null});
        else result.truncated=true;
    }
    result.changed=result.added+result.removed+result.rebound+result.hintChanges>0;
    return result;
}
// Read-only diagnostics, not a metadata normalization allowlist.
function compareAssetMetadata(before,after){
    const result={beforeSha256:before===null?null:sha(before),afterSha256:after===null?null:sha(after),
        classification:'unchanged',categories:[],changes:[],truncated:false,automaticAcceptance:false};
    if(result.beforeSha256===result.afterSha256)return result;
    const parse=bytes=>{
        if(!Buffer.isBuffer(bytes)||bytes.length>MAX_SCAN)return null;
        try{
            const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
            const value=JSON.parse(text);
            return value&&typeof value==='object'&&!Array.isArray(value)&&isRootUuid(value.uuid)?{value,keyReview:reviewJsonKeys(text)}:null;
        }catch{return null;}
    };
    const beforeParsed=before===null?null:parse(before),afterParsed=after===null?null:parse(after);
    const a=beforeParsed?.value??null,b=afterParsed?.value??null;
    result.keyReview={before:beforeParsed?.keyReview??(before===null?'absent':'invalid'),after:afterParsed?.keyReview??(after===null?'absent':'invalid')};
    if(before!==null&&!a||after!==null&&!b){result.classification='invalid-metadata';result.categories=['invalid'];return result;}
    if(before===null||after===null){result.classification=before===null?'generated-metadata':'missing-metadata';result.categories=['identity'];return result;}
    result.referenceReview=compareMetadataReferences(beforeParsed,afterParsed);
    result.subassetReview=compareSubassetMapping(beforeParsed,afterParsed);
    const categories=new Set(),stack=[{a,b,p:[]}];let visited=0;
    const category=p=>{
        if(p[0]==='uuid')return 'root-identity';
        if(p[0]==='subMetas')return 'subasset';
        if(p.some(k=>/^(?:uuid|__uuid__|assetUuid|dependencies|deps)$/i.test(k)))return 'reference';
        if(['ver','importer','importerVersion','imported'].includes(p[0]))return 'importer';
        return 'settings-or-other';
    };
    const note=(p,kind)=>{
        const type=category(p);categories.add(type);
        if(result.changes.length<24)result.changes.push({path:('/'+p.map(k=>String(k).replace(/~/g,'~0').replace(/\//g,'~1')).join('/')).slice(0,256),kind,category:type});
        else result.truncated=true;
    };
    while(stack.length){
        const x=stack.pop();
        if(++visited>20000||x.p.length>64){result.truncated=true;categories.add('unexamined');break;}
        if(x.a===x.b)continue;
        const objects=x.a!==null&&x.b!==null&&typeof x.a==='object'&&typeof x.b==='object'&&Array.isArray(x.a)===Array.isArray(x.b);
        if(!objects){note(x.p,'changed');continue;}
        const keys=new Set([...Object.keys(x.a),...Object.keys(x.b)]);
        if(keys.size+stack.length+visited>20000){result.truncated=true;categories.add('unexamined');break;}
        for(const key of [...keys].sort().reverse()){
            const p=[...x.p,key];
            if(!Object.hasOwn(x.a,key))note(p,'added');
            else if(!Object.hasOwn(x.b,key))note(p,'removed');
            else stack.push({a:x.a[key],b:x.b[key],p});
        }
    }
    result.categories=[...categories].sort();
    result.classification=a.uuid!==b.uuid?'root-uuid-changed':categories.size===0?'parsed-json-equivalent':categories.has('unexamined')?'comparison-incomplete':'metadata-fields-changed';
    if(result.classification==='parsed-json-equivalent')result.lexicalWhitespaceOnly=sameJsonTokenBytes(before,after);
    return result;
}
// Evidence is an observation of a particular package/destination readback,
// never a native test attestation or a permission to accept changed metadata.
function buildMetadataReview(file,diagnostic,observed,reasons){
    const sourceMatches=observed.sourceSha256===file.sha256;
    const indexed=file.sourceUuid!==null;
    const identityMatches=indexed&&observed.pathUuid===file.sourceUuid&&observed.rootUuid===file.sourceUuid&&observed.rootUrlMatches===true&&observed.entries.every(e=>e.matches);
    let decision='blocked-incomplete-evidence';
    if(!indexed||diagnostic.classification==='root-uuid-changed'||diagnostic.categories.includes('subasset')||diagnostic.categories.includes('reference')||diagnostic.referenceReview?.changed===true||diagnostic.referenceReview?.slotReview?.changed===true||diagnostic.subassetReview?.changed===true)decision='blocked-identity-or-registration';
    else if(Object.values(diagnostic.keyReview??{}).includes('duplicate-key'))decision='blocked-ambiguous-metadata';
    else if(diagnostic.keyReview?.before==='unique-keys'&&diagnostic.keyReview?.after==='unique-keys'&&diagnostic.referenceReview?.beforeStatus==='scanned'&&diagnostic.referenceReview?.afterStatus==='scanned'&&diagnostic.subassetReview?.beforeStatus==='scanned'&&diagnostic.subassetReview?.afterStatus==='scanned'&&sourceMatches&&identityMatches&&reasons.every(r=>r==='existing metadata content differs; importer normalization is not automatically accepted')&&!diagnostic.truncated){
        if(diagnostic.classification==='parsed-json-equivalent'&&diagnostic.lexicalWhitespaceOnly===true)decision='whitespace-only-review-candidate';
        else if(['parsed-json-equivalent','metadata-fields-changed'].includes(diagnostic.classification))decision='structural-review-required';
    }
    return {decision,automaticAcceptance:false,nativeAcceptance:'NOT RUN',expected:{sourceUuid:file.sourceUuid,sourceSha256:file.sha256,metadataSha256:file.metaSha256},
        observed:{...observed,metadataSha256:diagnostic.afterSha256},sourceMatches,identityMatches};
}
async function collectAssetPackage(input,{project,request,guard=()=>{}}){
    if(typeof project!=='string'||!path.isAbsolute(project)||typeof request!=='function')throw Error('Project asset resolver unavailable.');
    const root=path.join(project,'assets'),model=parseSplineAuthoringGroupJSON(input);
    const direct=collectPortableAssetReferences(model),directByUuid=new Map(direct.map(r=>[r.uuid,r]));
    if(!direct.length)throw Error('Authoring group contains no portable asset references.');
    const queue=direct.map(r=>({uuid:r.uuid,from:null})),seen=new Set(),files=new Map(),entries=[],unresolved=[],warnings=new Set();
    let total=0;
    const modelResources=new Map();
    const addWarning=s=>{if(warnings.size<512)warnings.add(s);};
    if(model.version>=28)addWarning('Authoring group V28 packages source assets only; Object Bender Scene restoration is available separately; native mesh/material parity is not yet certified.');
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
        if(files.has(rel)){if(files.get(rel).uuid!==rootUuid)throw Error('Asset source identity changed: '+rel);continue;}
        const bytes=readStable(root,file,MAX_BYTES-total);total+=bytes.length;
        const meta=readStable(root,file+'.meta',Math.min(MAX_SCAN,MAX_BYTES-total));total+=meta.length;
        verifyMeta(meta,rootUuid);
        files.set(rel,{bytes,meta,source:file,uuid:rootUuid});
        if(MODEL.has(ext))addWarning('Model dependency coverage is incomplete: assets/'+rel);
        if(ext==='.terrain')addWarning('Terrain binary dependency coverage is partial; importer and nonserialized dependencies must be checked in Creator: assets/'+rel);
        if(ext==='.prefab')addWarning('Prefab script/component classes must already exist in destination: assets/'+rel);
        if(ext==='.effect')addWarning('Effect include dependencies are not traversed: assets/'+rel);
        if(['.gltf','.glb','.fbx'].includes(ext)){
            let resources;
            if(ext==='.fbx'){
                const scan=scanFbxResources(bytes,'assets/'+rel);
                resources=scan.resources;
                if(!scan.supported)addWarning('Unsupported FBX version or unrecognized format is opaque: assets/'+rel);
                if(scan.resolvedEmbedded)addWarning('FBX embedded media paths recognized: '+scan.resolvedEmbedded+'; native decoding/import remains unverified: assets/'+rel);
                if(scan.embedded&&!scan.resolvedEmbedded)addWarning('FBX embedded media relationships are not resolved: assets/'+rel);
                else if(scan.embedded&&scan.resources.length)addWarning('FBX embedded media coverage is partial: assets/'+rel);
            }else resources=ext==='.glb'?scanGlbExternalResources(bytes,'assets/'+rel):scanGltfExternalResources(bytes,'assets/'+rel);
            for(const ref of resources){
                const queried=await fetch('query-uuid','db://'+ref.path);
                const dep=queried==null||queried===''?null:queried;
                if(dep===null&&isRawModelResource(ref)){
                    const source=inspectDestinationPath(root,ref.path),meta=inspectDestinationPath(root,ref.path+'.meta');
                    if(source.conflict||meta.conflict||!source.exists||meta.exists)throw Error((ref.kind==='fbx-media'?'FBX media':'glTF external')+' dependency is missing or not indexed consistently: '+ref.path);
                    const rel=ref.path.slice(7),previous=files.get(rel);
                    if(previous&&previous.uuid!==null)throw Error('Model external dependency identity changed: '+ref.path);
                    if(!previous){
                        const data=readStable(root,source.file,MAX_BYTES-total);total+=data.length;
                        files.set(rel,{bytes:data,meta:null,source:source.file,uuid:null});
                        addWarning('Unindexed model sidecar ('+ref.kind+'); original path and bytes only, native importer behavior unverified: '+ref.path);
                    }
                    const prior=modelResources.get(ref.path);
                    if(prior&&prior.uuid!==null)throw Error('Model external dependency identity changed: '+ref.path);
                    modelResources.set(ref.path,{...ref,uuid:null,minBytes:Math.max(ref.minBytes,prior?.minBytes||0)});
                    if(modelResources.size>MAX_ASSETS||files.size>MAX_ASSETS)throw Error('Asset package file budget exceeded.');
                    continue;
                }
                if(typeof dep!=='string'||!UUID.test(dep)||dep.includes('@')||await fetch('query-url',dep)!=='db://'+ref.path)throw Error((ref.kind==='fbx-media'?'FBX media':'glTF external')+' dependency is missing or not indexed: '+ref.path);
                const prior=modelResources.get(ref.path);
                if(prior&&prior.uuid!==dep)throw Error('Model external dependency identity changed: '+ref.path);
                modelResources.set(ref.path,{...ref,uuid:dep,minBytes:Math.max(ref.minBytes,prior?.minBytes||0)});
                if(!seen.has(dep)&&!queue.some(q=>q.uuid===dep))queue.push({uuid:dep,from:uuid});
                if(queue.length>MAX_ASSETS||modelResources.size>MAX_ASSETS)throw Error('Asset package exceeds 512 dependency UUIDs.');
            }
        }
        if(ext==='.glb'){
            const doc=readGlbDocument(bytes);
            if(doc.unknownChunks)addWarning('GLB unknown chunks are opaque: assets/'+rel);
            const scan=scanSerializedReferences(doc.json.toString('utf8'));
            for(const raw of scan.unknown)addWarning('Unsupported serialized UUID reference: '+raw);
            for(const dep of scan.refs){
                if(!seen.has(dep)&&!queue.some(q=>q.uuid===dep))queue.push({uuid:dep,from:uuid});
                if(queue.length>MAX_ASSETS)throw Error('Asset package exceeds 512 dependency UUIDs.');
            }
        }
        if(ext==='.terrain'){
            const scan=scanTerrainReferences(bytes);
            if(!scan.supported)addWarning('Unsupported Terrain binary version: assets/'+rel);
            else if(scan.version>0&&scan.version<3)addWarning('Legacy Terrain binary has no embedded layer texture IDs: assets/'+rel);
            for(const raw of scan.unknown)addWarning('Unsupported Terrain texture UUID reference: '+raw);
            for(const dep of scan.refs){
                if(!seen.has(dep)&&!queue.some(q=>q.uuid===dep))queue.push({uuid:dep,from:uuid});
                if(queue.length>MAX_ASSETS)throw Error('Asset package exceeds 512 dependency UUIDs.');
            }
        }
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
    if(files.size>MAX_ASSETS)throw Error('Asset package file budget exceeded.');
    verifyGltfResourceCoverage(modelResources.values(),new Map([...files].map(([rel,file])=>['assets/'+rel,file])));
    for(const [rel,file] of files)if(file.uuid===null){
        const indexed=await fetch('query-uuid','db://assets/'+rel),meta=inspectDestinationPath(root,'assets/'+rel+'.meta');
        if(indexed!=null&&indexed!==''||meta.exists||meta.conflict)throw Error('Unindexed sidecar changed during collection: '+rel);
    }
    const authoring=serializeSplineAuthoringGroupJSON(model),mapping=JSON.stringify(createPortableAssetMapping(model),null,2)+'\n';
    const manifest={format:FORMAT,version:9,groupVersion:model.version,coverage:'explicit-uuid-local-model-media-and-unindexed-sidecars',
        complete:false,required:direct.length,entries,unresolved,warnings:[...warnings],
        authoringSha256:sha(Buffer.from(authoring)),mappingSha256:sha(Buffer.from(mapping)),
        files:[...files].map(([rel,x])=>({path:'assets/'+rel,sourceUuid:x.uuid,bytes:x.bytes.length,sha256:sha(x.bytes),metaBytes:x.meta?.length||0,metaSha256:x.meta===null?null:sha(x.meta)}))};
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
        if(sha(readStable(root,x.source,MAX_FILE))!==sha(x.bytes))throw Error('Asset source changed; prepare package again.');
        if(x.meta===null){
            const meta=inspectDestinationPath(root,'assets/'+slash(path.relative(root,x.source))+'.meta');
            if(meta.exists||meta.conflict)throw Error('Unindexed sidecar metadata appeared; prepare package again.');
        }else if(sha(readStable(root,x.source+'.meta',MAX_SCAN))!==sha(x.meta))throw Error('Asset source changed; prepare package again.');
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
        for(const [rel,x] of plan.files){guard();write('assets/'+rel,x.bytes);if(x.meta!==null)write('assets/'+rel+'.meta',x.meta);}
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
// Imported manifests are untrusted data. Validate paths on both POSIX and Windows,
// including case-insensitive path aliases and file/directory prefix collisions.
function packageAssetPath(value){
    if(typeof value!=='string'||value.length>512||!value.startsWith('assets/')||/[\\:*?"<>|\x00-\x1f]/.test(value))throw Error('Invalid package asset path.');
    const parts=value.split('/');
    if(parts.length>24||parts.some(part=>!part||part==='.'||part==='..'||/[. ]$/.test(part)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))
        throw Error('Unsafe package asset path.');
    if(!EXT.has(path.extname(value).toLowerCase()))throw Error('Unsupported package asset extension.');
    return value;
}
function exactRecord(v,keys,label){
    if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))
        throw Error('Invalid '+label+' fields.');
}
const isUuid=u=>typeof u==='string'&&UUID.test(u);
const isRootUuid=u=>isUuid(u)&&!u.includes('@');
const isHash=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h);
const boundedText=(s,n)=>typeof s==='string'&&s.length>0&&s.length<=n;
function validateAssetPackageManifest(value,model){
    exactRecord(value,['format','version','groupVersion','coverage','complete','required','entries','unresolved','warnings','authoringSha256','mappingSha256','files'],'package manifest');
    if(value.format!==FORMAT||!((value.version===1&&value.coverage==='explicit-serialized-uuid-references-only')||(value.version===2&&value.coverage==='explicit-uuid-and-local-gltf-resources')||(value.version===3&&value.coverage==='explicit-uuid-and-local-gltf-glb-resources')||(value.version===4&&value.coverage==='explicit-uuid-and-local-model-resources')||(value.version===5&&value.coverage==='explicit-uuid-and-local-model-media-resources')||(value.version===6&&value.coverage==='explicit-uuid-local-model-and-linked-embedded-media')||(value.version===7&&value.coverage==='explicit-uuid-local-model-and-linked-ascii-binary-media')||(value.version===8&&value.coverage==='explicit-uuid-local-model-media-and-unindexed-bin')||(value.version===9&&value.coverage==='explicit-uuid-local-model-media-and-unindexed-sidecars'))||value.groupVersion!==model.version||value.complete!==false||
       !isHash(value.authoringSha256)||!isHash(value.mappingSha256)||!Array.isArray(value.files)||!value.files.length||value.files.length>MAX_ASSETS||
       !Array.isArray(value.entries)||!Array.isArray(value.unresolved)||value.entries.length+value.unresolved.length>MAX_ASSETS||
       !Array.isArray(value.warnings)||value.warnings.length>512||!value.warnings.every(w=>boundedText(w,1024)))
        throw Error('Invalid or unsupported package manifest.');
    const direct=new Map(collectPortableAssetReferences(model).map(ref=>[ref.uuid,ref.type]));
    if(!direct.size||value.required!==direct.size)throw Error('Package direct asset count mismatch.');
    let total=0;
    const files=new Map(),rootIds=new Set(),paths=new Map();
    const addPath=(name,isFile)=>{
        const key=name.toLowerCase(),prior=paths.get(key);
        if(prior&&(prior.name!==name||prior.isFile||isFile))throw Error('Package path collision: '+name);
        paths.set(key,{name,isFile});
    };
    for(const item of value.files){
        exactRecord(item,['path','sourceUuid','bytes','sha256','metaBytes','metaSha256'],'package file');
        const name=packageAssetPath(item.path);
        const raw=item.sourceUuid===null&&isRawManifestExtension(name,value.version)&&item.metaBytes===0&&item.metaSha256===null;
        if(!Number.isInteger(item.bytes)||item.bytes<1||item.bytes>MAX_FILE||!isHash(item.sha256)||
            !raw&&(!isRootUuid(item.sourceUuid)||rootIds.has(item.sourceUuid)||!Number.isInteger(item.metaBytes)||item.metaBytes<1||item.metaBytes>MAX_SCAN||!isHash(item.metaSha256)))
            throw Error('Invalid package file metadata.');
        total+=item.bytes+item.metaBytes;if(total>MAX_BYTES)throw Error('Package byte budget exceeded.');
        for(const file of raw?[name]:[name,name+'.meta']){
            const parts=file.split('/');
            for(let k=1;k<parts.length;k++)addPath(parts.slice(0,k).join('/'),false);
            addPath(file,true);
        }
        files.set(name,item);if(!raw)rootIds.add(item.sourceUuid);
    }
    const entries=new Map(),linked=new Set();
    for(const entry of value.entries){
        exactRecord(entry,['uuid','type','sourceUuid','path','required','from'],'package asset entry');
        if(!isUuid(entry.uuid)||entries.has(entry.uuid)||!boundedText(entry.type,100)||entry.sourceUuid!==entry.uuid.split('@')[0]||
           !files.has(entry.path)||files.get(entry.path).sourceUuid!==entry.sourceUuid||entry.required!==direct.has(entry.uuid)||
           (entry.required?(entry.from!==null||direct.get(entry.uuid)!==entry.type):!isUuid(entry.from)))
            throw Error('Invalid package asset entry or file linkage.');
        entries.set(entry.uuid,entry);linked.add(entry.path);
    }
    for(const [uuid] of direct)if(!entries.has(uuid))throw Error('Required asset absent from package: '+uuid);
    if([...files.values()].some(f=>f.sourceUuid!==null&&!linked.has(f.path)))throw Error('Unreferenced package source file.');
    const unresolved=new Set();
    for(const entry of value.unresolved){
        exactRecord(entry,['uuid','from','reason'],'unresolved dependency');
        if(!isUuid(entry.uuid)||entries.has(entry.uuid)||unresolved.has(entry.uuid)||!entries.has(entry.from)||!boundedText(entry.reason,512))
            throw Error('Invalid unresolved package dependency.');
        unresolved.add(entry.uuid);
    }
    // Every resolved transitive entry must lead back to a direct entry, no disconnected cycles.
    for(const entry of entries.values()){
        const seen=new Set();let current=entry;
        while(!current.required){
            if(seen.has(current.uuid)||!entries.has(current.from))throw Error('Disconnected package dependency.');
            seen.add(current.uuid);current=entries.get(current.from);
        }
    }
    return {files,entries,total,paths};
}
function readVerifiedAssetPackage(manifestFile){
    if(typeof manifestFile!=='string'||!path.isAbsolute(manifestFile)||path.basename(manifestFile)!=='manifest.json')throw Error('Select package manifest.json.');
    const folder=path.dirname(path.resolve(manifestFile)),st=fs.lstatSync(folder);
    if(!st.isDirectory()||st.isSymbolicLink()||fs.realpathSync(folder)!==folder)throw Error('Package folder must be a real directory.');
    const manifestBytes=readStable(folder,manifestFile,2*1024*1024);
    let manifest;try{manifest=JSON.parse(manifestBytes.toString('utf8'));}catch{throw Error('Invalid package manifest JSON.');}
    const authoring=readStable(folder,path.join(folder,'authoring-group.json'),800000),mapping=readStable(folder,path.join(folder,'asset-mapping.json'),800000);
    const model=parseSplineAuthoringGroupJSON(authoring.toString('utf8'));
    const checked=validateAssetPackageManifest(manifest,model);
    if(sha(authoring)!==manifest.authoringSha256||sha(mapping)!==manifest.mappingSha256)throw Error('Package authoring or mapping checksum mismatch.');
    const map=parsePortableAssetMapping(mapping.toString('utf8'),model);
    if(map.entries.length!==manifest.required||map.entries.some(row=>row.sourceUuid!==row.targetUuid))throw Error('Source package mapping must be a complete identity mapping.');
    const files=new Map();
    for(const item of checked.files.values()){
        const file=path.join(folder,item.path),bytes=readStable(folder,file,item.bytes),meta=item.sourceUuid===null?null:readStable(folder,file+'.meta',item.metaBytes);
        if(bytes.length!==item.bytes||sha(bytes)!==item.sha256||meta!==null&&(meta.length!==item.metaBytes||sha(meta)!==item.metaSha256))throw Error('Package asset checksum mismatch: '+item.path);
        if(meta!==null)verifyMeta(meta,item.sourceUuid);
        files.set(item.path,{...item,bytesData:bytes,metaData:meta});
    }
    // Ensure declared coverage matches actual serialized references; never trust a
    // manifest that simply omits an observed dependency. Opaque sources stay partial.
    const observed=new Set([...checked.entries.keys(),...manifest.unresolved.map(x=>x.uuid)]),rawReferenced=new Set();
    const verifyModel=resources=>{
        verifyGltfResourceCoverage(resources,files);
        for(const ref of resources)if(isRawModelResource(ref)&&files.get(ref.path)?.sourceUuid===null)rawReferenced.add(ref.path);
    };
    for(const item of files.values()){
        const ext=path.extname(item.path).toLowerCase();
        if(ext==='.gltf')verifyModel(scanGltfExternalResources(item.bytesData,item.path));
        if(ext==='.fbx')verifyModel(scanFbxResources(item.bytesData,item.path).resources);
        if(ext==='.glb'){
            verifyModel(scanGlbExternalResources(item.bytesData,item.path));
            const scan=scanSerializedReferences(readGlbDocument(item.bytesData).json.toString('utf8'));
            for(const uuid of scan.refs)if(!observed.has(uuid))throw Error('Undeclared GLB serialized dependency: '+uuid);
        }
        if(ext==='.terrain'){
            const scan=scanTerrainReferences(item.bytesData);
            for(const uuid of scan.refs)if(!observed.has(uuid))throw Error('Undeclared Terrain texture dependency: '+uuid+'; re-export package.');
        }
        for(const [kind,data] of [[ext,item.bytesData],['.meta',item.metaData]]){
            if(!data||kind!=='.meta'&&!TEXT.has(kind)||data.length>MAX_SCAN)continue;
            let scan;try{scan=scanSerializedReferences(data.toString('utf8'));}catch{continue;}
            for(const uuid of scan.refs)if(!observed.has(uuid))throw Error('Undeclared serialized package dependency: '+uuid);
        }
    }
    for(const file of files.values())if(file.sourceUuid===null&&!rawReferenced.has(file.path))throw Error('Unreferenced unindexed model sidecar: '+file.path);
    // Reject unlisted files/links; only manifest-listed sources may ever be installed.
    const allowed=new Set(['manifest.json','authoring-group.json','asset-mapping.json',...Array.from(checked.paths.values(),x=>x.name)]);
    const stack=[folder];let visited=0;
    while(stack.length){
        const dir=stack.pop();
        for(const name of fs.readdirSync(dir)){
            if(++visited>MAX_ASSETS*26+3)throw Error('Package directory entry budget exceeded.');
            const file=path.join(dir,name),rel=slash(path.relative(folder,file)),stat=fs.lstatSync(file);
            if(!allowed.has(rel)||stat.isSymbolicLink()||(!stat.isDirectory()&&!stat.isFile()))throw Error('Unexpected package file or link: '+rel);
            if(stat.isDirectory())stack.push(file);
        }
    }
    return {folder,manifest,model,files,total:checked.total,manifestSha256:sha(manifestBytes)};
}
function inspectDestinationPath(root,relative){
    const parts=relative.split('/').slice(1);let cursor=root;
    // Check exact spelling and aliases on case-sensitive hosts too.
    for(let k=0;k<parts.length;k++){
        const part=parts[k],matches=fs.readdirSync(cursor).filter(n=>n.toLowerCase()===part.toLowerCase());
        if(!matches.length)return {exists:false};
        if(matches.length!==1||matches[0]!==part)return {conflict:'case-insensitive path collision'};
        cursor=path.join(cursor,part);
        const stat=fs.lstatSync(cursor);
        if(stat.isSymbolicLink()||(k===parts.length-1?!stat.isFile():!stat.isDirectory()))return {conflict:'linked or incompatible destination path'};
    }
    return {exists:true,file:cursor};
}
async function planAssetPackageImport(verified,{project,request,guard=()=>{}}){
    if(typeof project!=='string'||!path.isAbsolute(project)||typeof request!=='function')throw Error('Destination project resolver unavailable.');
    const root=path.resolve(project,'assets');
    if(!fs.lstatSync(root).isDirectory()||fs.realpathSync(root)!==root)throw Error('Destination assets must be a real directory.');
    if(verified.folder===root||within(root,verified.folder))throw Error('Move the package outside destination Project/assets.');
    const fetch=async(method,uuid)=>{guard();const result=await request('asset-db',method,uuid);guard();return result;};
    const items=[],byPath=new Map();
    for(const entry of verified.manifest.entries){
        if(!byPath.has(entry.path))byPath.set(entry.path,[]);
        byPath.get(entry.path).push(entry);
    }
    for(const file of verified.files.values()){
        const reasons=[],url='db://'+file.path;
        let metadataDiagnostic=null;
        const observed={sourceSha256:null,pathUuid:null,rootUuid:null,rootUrlMatches:null,entries:[]};
        const readbackUuid=value=>isUuid(value)?value:null;
        const source=inspectDestinationPath(root,file.path),meta=inspectDestinationPath(root,file.path+'.meta');
        if(source.conflict||meta.conflict)reasons.push(source.conflict||meta.conflict);
        if(file.sourceUuid===null){
            const indexed=await fetch('query-uuid',url);
            observed.pathUuid=readbackUuid(indexed);
            if(indexed!=null&&indexed!=='')reasons.push('unindexed sidecar path already has an AssetDB UUID');
            if(meta.exists){
                reasons.push('unindexed sidecar metadata exists');
                try{metadataDiagnostic=compareAssetMetadata(null,readStable(root,meta.file,MAX_SCAN));}catch{reasons.push('sidecar metadata cannot be verified');}
            }
            if(source.exists&&!source.conflict){
                try{observed.sourceSha256=sha(readStable(root,source.file,MAX_FILE));if(observed.sourceSha256!==file.sha256)reasons.push('existing sidecar content differs');}
                catch{reasons.push('existing sidecar cannot be verified');}
            }
            items.push({path:file.path,sourceUuid:null,status:reasons.length?'conflict':source.exists?'reuse':'new',reasons:[...new Set(reasons)],...(metadataDiagnostic?{metadataDiagnostic,metadataReview:buildMetadataReview(file,metadataDiagnostic,observed,reasons)}:{})});
            continue;
        }
        if(source.exists!==meta.exists)reasons.push('source/meta pair is incomplete');
        const existingUuid=await fetch('query-uuid',url),rootInfo=await fetch('query-asset-info',file.sourceUuid);
        observed.pathUuid=readbackUuid(existingUuid);observed.rootUuid=readbackUuid(rootInfo?.uuid);
        if(existingUuid!=null&&existingUuid!==''&&existingUuid!==file.sourceUuid)reasons.push('path UUID collision');
        if(rootInfo!=null){
            observed.rootUrlMatches=rootInfo.uuid===file.sourceUuid&&await fetch('query-url',file.sourceUuid)===url;
            if(!observed.rootUrlMatches)reasons.push('source UUID already used at another path');
        }
        const exists=source.exists&&meta.exists;
        if(meta.exists&&!meta.conflict){
            try{
                const currentMeta=readStable(root,meta.file,MAX_SCAN);
                if(sha(currentMeta)!==file.metaSha256){
                    metadataDiagnostic=compareAssetMetadata(file.metaData,currentMeta);
                    reasons.push('existing metadata content differs; importer normalization is not automatically accepted');
                }
            }catch{reasons.push('existing metadata cannot be verified');}
        }else if(source.exists&&!meta.exists&&!meta.conflict)metadataDiagnostic=compareAssetMetadata(file.metaData,null);
        if(exists&&!source.conflict&&!meta.conflict){
            try{
                observed.sourceSha256=sha(readStable(root,source.file,MAX_FILE));
                if(observed.sourceSha256!==file.sha256)reasons.push('existing source content differs');
            }catch{reasons.push('existing source cannot be verified');}
            if(existingUuid!==file.sourceUuid||rootInfo?.uuid!==file.sourceUuid)reasons.push('existing asset not indexed with expected UUID');
        }else if(!exists&&(rootInfo!=null||existingUuid!=null&&existingUuid!==''))reasons.push('AssetDB record exists without matching source/meta pair');
        for(const entry of byPath.get(file.path)||[]){
            const info=entry.uuid===file.sourceUuid?rootInfo:await fetch('query-asset-info',entry.uuid);
            const matches=info?.uuid===entry.uuid&&info.type===entry.type;
            observed.entries.push({expectedUuid:entry.uuid,expectedType:entry.type,observedUuid:readbackUuid(info?.uuid),
                observedType:typeof info?.type==='string'?info.type.slice(0,100):null,matches});
            if(exists&&!matches)reasons.push('existing asset/subasset has wrong UUID or type: '+entry.uuid);
            if(!exists&&info!=null)reasons.push('asset/subasset UUID already indexed: '+entry.uuid);
        }
        items.push({path:file.path,sourceUuid:file.sourceUuid,status:reasons.length?'conflict':exists?'reuse':'new',reasons:[...new Set(reasons)],...(metadataDiagnostic?{metadataDiagnostic,metadataReview:buildMetadataReview(file,metadataDiagnostic,observed,reasons)}:{})});
    }
    const dependencies=[];
    for(const item of verified.manifest.unresolved){
        const info=await fetch('query-asset-info',item.uuid);
        dependencies.push({...item,status:info?.uuid===item.uuid?'present-unverified':'missing'});
    }
    guard();
    const counts={new:0,reuse:0,conflict:0};for(const item of items)counts[item.status]++;
    return {format:'cocos-splines/asset-package-plan',version:1,manifestSha256:verified.manifestSha256,
        groupVersion:verified.manifest.groupVersion,complete:false,counts,items,dependencies,warnings:verified.manifest.warnings,
        canPrepareInstall:counts.conflict===0&&dependencies.every(d=>d.status!=='missing')};
}
function assertInstallPlanUnchanged(expected,current){
    if(!expected?.canPrepareInstall||!current?.canPrepareInstall)
        throw Error('Package installation requires no detected conflicts or missing dependencies.');
    if(JSON.stringify(expected)!==JSON.stringify(current))throw Error('Package or destination plan changed; review again.');
}
// Only paths created by this call are eligible for cleanup. Never remove a
// replaced/modified file, even if it is under the transaction's directory.
function sameInstalledStat(a,b){
    return a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;
}
// Read-only, point-in-time recovery inventory. Never authorize deletion or
// restoration from a hash match; even matching files may now have live users.
function buildPackageRecovery(verified,root,originalRoot,groups,cleanup,guard){
    let remaining=MAX_BYTES;
    const safe=()=>{
        guard();
        const st=fs.lstatSync(root);
        return st.isDirectory()&&!st.isSymbolicLink()&&fs.realpathSync(root)===root&&st.dev===originalRoot.dev&&st.ino===originalRoot.ino;
    };
    const inspect=(relative,expected,record,maxBytes)=>{
        const result={status:'unverified',expectedSha256:expected,observedSha256:null,transactionStatMatches:null};
        try{
            if(!safe())return {...result,status:'root-changed'};
            const found=inspectDestinationPath(root,relative);
            if(found.conflict)return {...result,status:'path-conflict'};
            if(!found.exists)return {...result,status:'absent'};
            const st=fs.lstatSync(found.file);
            if(st.size>remaining||st.size>maxBytes)return {...result,status:'budget-exceeded'};
            // Charge attempted reads even if the file changes mid-read.
            remaining-=st.size;
            const bytes=readStable(root,found.file,Math.min(maxBytes,st.size));
            const after=fs.lstatSync(found.file);
            if(!safe()||!sameInstalledStat(st,after))return result;
            result.observedSha256=sha(bytes);
            result.transactionStatMatches=record?.stat?sameInstalledStat(record.stat,after):null;
            result.status=expected===null?'unexpected-file':result.observedSha256===expected?'matches-package':'content-changed';
        }catch{/* Stale scene/root/path or inaccessible file: no claims. */}
        return result;
    };
    const items=[];
    for(const [relative,records] of [...groups].sort(([a],[b])=>a<b?-1:a>b?1:0)){
        const file=verified.files.get(relative);
        if(!file)continue;
        const source=inspect(relative,file.sha256,records.find(r=>r.relative===relative),MAX_FILE);
        const metadata=inspect(relative+'.meta',file.metaSha256??null,records.find(r=>r.relative===relative+'.meta'),MAX_SCAN);
        const bothAbsent=source.status==='absent'&&metadata.status==='absent';
        const action=bothAbsent?'replan-before-retry':'preserve-and-review';
        items.push({path:relative,sourceUuid:file.sourceUuid,source,metadata,action});
    }
    return {format:'cocos-splines/asset-package-recovery',version:1,stage:'after-rollback-refresh-attempt',
        manifestSha256:verified.manifestSha256,readOnly:true,automaticRecovery:false,nativeAcceptance:'NOT RUN',
        items,cleanupCount:cleanup.length,cleanupSample:cleanup.slice(0,16),cleanupTruncated:cleanup.length>16,
        assetDbRefreshRequired:cleanup.includes('AssetDB refresh required'),
        nextSteps:['Back up the destination project and preserve the original package.',
            'Review retained source/meta pairs and AssetDB identity in Creator; do not overwrite or delete from this report.',
            'Run Verify Package / Plan Import again after manual resolution; retry only with a fresh conflict-free plan.']};
}
async function installVerifiedAssetPackage(manifestFile,approvedPlan,{project,request,guard=()=>{}}){
    guard();
    const verified=readVerifiedAssetPackage(manifestFile);
    const fresh=await planAssetPackageImport(verified,{project,request,guard});
    assertInstallPlanUnchanged(approvedPlan,fresh);
    const root=path.resolve(project,'assets'),createdFiles=[],createdDirs=[];
    const newItems=fresh.items.filter(item=>item.status==='new');
    if(!newItems.length)return {installed:0,reused:fresh.counts.reuse,plan:fresh,complete:false,authoring:serializeSplineAuthoringGroupJSON(verified.model),mapping:JSON.stringify(createPortableAssetMapping(verified.model),null,2)};
    const assertRoot=()=>{
        guard();
        const stat=fs.lstatSync(root);
        if(!stat.isDirectory()||stat.isSymbolicLink()||fs.realpathSync(root)!==root)throw Error('Destination asset root changed.');
    };
    const originalRoot=fs.lstatSync(root);
    const assertRootIdentity=()=>{
        assertRoot();
        const stat=fs.lstatSync(root);
        if(stat.dev!==originalRoot.dev||stat.ino!==originalRoot.ino)throw Error('Destination asset root identity changed.');
    };
    const ensureParent=relative=>{
        assertRootIdentity();
        let cursor=root;
        for(const part of relative.split('/').slice(1,-1)){
            const matches=fs.readdirSync(cursor).filter(n=>n.toLowerCase()===part.toLowerCase());
            const next=path.join(cursor,part);
            if(matches.length){
                if(matches.length!==1||matches[0]!==part)throw Error('Destination directory alias collision: '+relative);
                const st=fs.lstatSync(next);
                if(!st.isDirectory()||st.isSymbolicLink())throw Error('Destination directory changed: '+relative);
            }else{
                fs.mkdirSync(next);
                const st=fs.lstatSync(next);
                createdDirs.push({file:next,dev:st.dev,ino:st.ino});
            }
            cursor=next;
        }
    };
    const write=(relative,bytes)=>{
        ensureParent(relative);
        const dest=inspectDestinationPath(root,relative);
        if(dest.exists||dest.conflict)throw Error('Destination appeared during install: '+relative);
        const file=path.join(root,...relative.split('/').slice(1));
        const fd=fs.openSync(file,'wx',0o644);
        const record={file,relative,stat:null};
        createdFiles.push(record);
        try{fs.writeFileSync(fd,bytes);}
        finally{
            try{record.stat=fs.fstatSync(fd);}finally{fs.closeSync(fd);}
        }
    };
    const refresh=async()=>{
        guard();
        const result=await request('asset-db','refresh-asset','db://assets');
        guard();
        if(result===false)throw Error('AssetDB refresh rejected.');
    };
    try{
        // Recheck the complete path pair before creating either file, write meta
        // first and source immediately after it without yielding to JS.
        for(const item of newItems.slice().sort((a,b)=>Number(a.sourceUuid!==null)-Number(b.sourceUuid!==null))){
            assertRootIdentity();
            const file=verified.files.get(item.path);
            if(!file||sha(file.bytesData)!==file.sha256||file.sourceUuid!==null&&sha(file.metaData)!==file.metaSha256)throw Error('Verified package snapshot changed.');
            for(const relative of [item.path,item.path+'.meta']){
                const dest=inspectDestinationPath(root,relative);
                if(dest.exists||dest.conflict)throw Error('Destination appeared during install: '+relative);
            }
            if(file.sourceUuid!==null)write(item.path+'.meta',file.metaData);
            write(item.path,file.bytesData);
        }
        await refresh();
        // Do not accept importers that changed UUIDs or rewrote source/meta bytes.
        const after=await planAssetPackageImport(verified,{project,request,guard});
        if(!after.canPrepareInstall||after.counts.new!==0||after.counts.reuse!==verified.files.size)
            throw Object.assign(Error('AssetDB post-install UUID/type/content readback failed.'),{packagePlan:after});
        return {installed:newItems.length,reused:fresh.counts.reuse,plan:after,complete:false,authoring:serializeSplineAuthoringGroupJSON(verified.model),mapping:JSON.stringify(createPortableAssetMapping(verified.model),null,2)};
    }catch(error){
        const cleanup=[];
        // Rollback only unchanged transaction-owned pairs. A changed member
        // preserves both files for manual recovery rather than orphaning an asset.
        let rootSafe=true;
        try{
            const st=fs.lstatSync(root);
            rootSafe=st.isDirectory()&&!st.isSymbolicLink()&&fs.realpathSync(root)===root&&st.dev===originalRoot.dev&&st.ino===originalRoot.ino;
        }catch{rootSafe=false;}
        const groups=new Map();
        for(const record of createdFiles){
            const key=record.relative.endsWith('.meta')?record.relative.slice(0,-5):record.relative;
            if(!groups.has(key))groups.set(key,[]);
            groups.get(key).push(record);
        }
        for(const [key,records] of [...groups].reverse()){
            try{
                if(!rootSafe)throw Error('Destination root changed.');
                for(const record of records){
                    const found=inspectDestinationPath(root,record.relative);
                    if(!found.exists||found.conflict||!record.stat||!sameInstalledStat(record.stat,fs.lstatSync(found.file)))throw Error('File changed or disappeared.');
                }
                if(verified.files.get(key)?.sourceUuid===null){
                    const meta=inspectDestinationPath(root,key+'.meta');
                    if(meta.exists||meta.conflict)throw Error('Native sidecar metadata appeared; preserve source for recovery.');
                }
                for(const record of records.slice().reverse())fs.unlinkSync(record.file);
            }catch{cleanup.push(key);}
        }
        // Creator may have generated directory metadata during refresh. Do not
        // delete it: it was not created by this call. Retain nonempty directories.
        for(const dir of createdDirs.slice().reverse()){
            try{
                if(!rootSafe)throw Error('Destination root changed.');
                const st=fs.lstatSync(dir.file);
                if(st.isSymbolicLink()||!st.isDirectory()||st.dev!==dir.dev||st.ino!==dir.ino||fs.realpathSync(dir.file)!==dir.file)
                    throw Error('Directory identity changed.');
                // A native directory .meta is an external write; preserve its directory too.
                if(fs.existsSync(dir.file+'.meta'))throw Error('Native directory metadata exists.');
                fs.rmdirSync(dir.file);
            }catch{cleanup.push(slash(path.relative(root,dir.file))+'/');}
        }
        if(createdFiles.length||createdDirs.length){
            try{await refresh();}catch{cleanup.push('AssetDB refresh required');}
        }
        const failure=Error(String(error?.message||error)+(cleanup.length?'; rollback incomplete; review: '+cleanup.slice(0,16).join(', ')+(cleanup.length>16?' …':''):createdFiles.length?' (new files rolled back)':''));
        if(error?.packagePlan||createdFiles.length||createdDirs.length){
            failure.packageDiagnostic={stage:error?.packagePlan?'post-refresh-before-rollback':'install-failure-before-plan',
                ...(error?.packagePlan?{plan:error.packagePlan}:{}),rollbackIncomplete:cleanup.length>0,retainedPaths:cleanup.slice(0,16),
                recovery:buildPackageRecovery(verified,root,originalRoot,groups,cleanup,guard)};
        }
        throw failure;
    }
}
module.exports={FORMAT,compareAssetMetadata,normalizeReference,scanFbxResources,scanFbxBinaryResources,scanFbxAsciiResources,scanGlbExternalResources,scanGltfExternalResources,scanTerrainReferences,scanSerializedReferences,collectAssetPackage,writeAssetPackage,packageAssetPath,validateAssetPackageManifest,readVerifiedAssetPackage,planAssetPackageImport,assertInstallPlanUnchanged,installVerifiedAssetPackage};


