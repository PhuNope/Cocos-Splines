'use strict';
/**
 * Editor-independent, strict SVG path <-> spline cubic geometry adapter.
 * Never renders SVG or executes XML. Elliptical arcs become bounded cubic approximations.
 * SVG has Y-down; Cocos XY2D has Y-up. All units are container-local.
 */
const MAX_SOURCE=200000, MAX_SEGMENTS=256, MAX_COORD=1e7;
function finite(n){return typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=MAX_COORD;}
function point(x,y){if(!finite(x)||!finite(y))throw Error('SVG coordinate out of range (±1e7).');return {x,y};}
function add(a,b){return point(a.x+b.x,a.y+b.y);}
function sub(a,b){return point(a.x-b.x,a.y-b.y);}
function mul(a,t){return point(a.x*t,a.y*t);}
function lerp(a,b,t){return add(a,mul(sub(b,a),t));}
function equal(a,b){return Math.hypot(a.x-b.x,a.y-b.y)<1e-8;}
const IDENTITY=Object.freeze([1,0,0,1,0,0]);
const MAX_TRANSFORMS=32;
function checkedMatrix(m){
    if(!Array.isArray(m)||m.length!==6||!m.every(finite))
        throw Error('SVG transform matrix exceeds finite coordinate limits.');
    const norm=Math.max(Math.abs(m[0]),Math.abs(m[1]),Math.abs(m[2]),Math.abs(m[3]));
    if(norm===0||Math.abs((m[0]/norm)*(m[3]/norm)-(m[1]/norm)*(m[2]/norm))<=1e-12)
        throw Error('Singular or ill-conditioned SVG transform.');
    return m;
}
// Column vectors: parent * local, and transform list M = M * next.
function multiplySvgMatrix(a,b){
    return checkedMatrix([a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],
        a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],
        a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]]);
}
function parseSvgTransform(text){
    if(typeof text!=='string'||!text.trim()||text.length>4096)throw Error('Invalid SVG transform list.');
    const fn=/([A-Za-z]+)\s*\(([^()]*)\)/y;
    const number=/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
    const args=raw=>{
        const values=[];let i=0;
        while(i<raw.length&&/\s/.test(raw[i]))i++;
        if(i===raw.length)return values;
        while(i<raw.length){
            number.lastIndex=i;const n=number.exec(raw);
            if(!n||!finite(Number(n[0])))throw Error('Invalid SVG transform number.');
            values.push(Number(n[0]));if(values.length>6)throw Error('Too many SVG transform arguments.');
            i=number.lastIndex;const before=i;
            while(i<raw.length&&/\s/.test(raw[i]))i++;
            if(i===raw.length)break;
            if(raw[i]===','){
                i++;while(i<raw.length&&/\s/.test(raw[i]))i++;
                if(i===raw.length)throw Error('Trailing SVG transform comma.');
            }else if(i===before)throw Error('SVG transform arguments require separators.');
        }
        return values;
    };
    let matrix=IDENTITY.slice(),i=0,count=0;
    while(i<text.length&&/\s/.test(text[i]))i++;
    while(i<text.length){
        fn.lastIndex=i;const match=fn.exec(text);
        if(!match||++count>MAX_TRANSFORMS)throw Error('Malformed SVG transform or more than 32 operations.');
        const name=match[1],v=args(match[2]);let next;
        const rad=x=>(x%360)*Math.PI/180;
        if(name==='matrix'&&v.length===6)next=v;
        else if(name==='translate'&&(v.length===1||v.length===2))next=[1,0,0,1,v[0],v[1]??0];
        else if(name==='scale'&&(v.length===1||v.length===2))next=[v[0],0,0,v[1]??v[0],0,0];
        else if(name==='rotate'&&(v.length===1||v.length===3)){
            const c=Math.cos(rad(v[0])),s=Math.sin(rad(v[0])),x=v[1]??0,y=v[2]??0;
            next=[c,s,-s,c,x-c*x+s*y,y-s*x-c*y];
        }else if((name==='skewX'||name==='skewY')&&v.length===1){
            const angle=rad(v[0]);
            if(Math.abs(Math.cos(angle))<=1e-12)throw Error('Unbounded SVG skew angle.');
            const k=Math.tan(angle);
            next=name==='skewX'?[1,0,k,1,0,0]:[1,k,0,1,0,0];
        }else throw Error('Unsupported SVG transform or wrong argument count: '+name+'.');
        matrix=multiplySvgMatrix(matrix,checkedMatrix(next));
        i=fn.lastIndex;while(i<text.length&&/\s/.test(text[i]))i++;
        if(text[i]===','){
            i++;while(i<text.length&&/\s/.test(text[i]))i++;
            if(i===text.length)throw Error('Trailing SVG transform comma.');
        }
    }
    return matrix;
}
function transformSvgPoint(p,m){
    return point(m[0]*p.x+m[2]*p.y+m[4],m[1]*p.x+m[3]*p.y+m[5]);
}
function extractPath(input){
    const records=extractSvgPathRecords(input);
    if(records.length!==1)throw Error('SVG must contain exactly one drawable path or shape.');
    if(records[0].matrix.some((v,i)=>v!==IDENTITY[i]))
        throw Error('Raw path extraction cannot discard SVG transforms; use parseSvg.');
    return records[0].d;
}
const MAX_PATHS=32,MAX_BATCH_KNOTS=256,MAX_XML_ELEMENTS=4096,MAX_EXPANSION_DEPTH=32;
const LOCAL_ID=/^[A-Za-z_][A-Za-z0-9_.:-]{0,127}$/;
const SHAPE_ATTRS=Object.freeze({
    path:['d'],rect:['x','y','width','height','rx','ry'],
    circle:['cx','cy','r'],ellipse:['cx','cy','rx','ry'],
    line:['x1','y1','x2','y2'],polyline:['points'],polygon:['points']
});
// Absolute CSS lengths use 96 px per inch. Convert to a numeric length
// in the current SVG user space before applying affine/viewBox mapping.
// No CSS layout, font metrics, percentages, or units in path-number lists.
const SVG_LENGTH_FACTORS=Object.freeze({px:1,mm:96/25.4,cm:96/2.54,in:96,pt:96/72,pc:16,q:96/101.6});
function parseSvgLength(text,label='SVG length'){
    const match=typeof text==='string'&&/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(px|mm|cm|in|pt|pc|q)?$/i.exec(text.trim());
    if(!match)throw Error(label+' requires a finite absolute length (user units, px, mm, cm, in, pt, pc, Q).');
    const n=Number(match[1]),result=n*(match[2]?SVG_LENGTH_FACTORS[match[2].toLowerCase()]:1);
    if(!finite(n)||!finite(result)||n!==0&&result===0)
        throw Error(label+' exceeds finite SVG coordinate limits.');
    return result;
}
function parseShapePoints(text){
    if(typeof text!=='string'||!text.trim())throw Error('SVG points must be nonempty.');
    const values=[],re=/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
    let i=0;
    while(i<text.length&&/\s/.test(text[i]))i++;
    while(i<text.length){
        re.lastIndex=i;const match=re.exec(text);
        if(!match||!finite(Number(match[0])))throw Error('Invalid SVG points coordinate.');
        values.push(Number(match[0]));
        if(values.length>2*(MAX_SEGMENTS+1))throw Error('SVG points exceed the segment budget.');
        i=re.lastIndex;const before=i;
        while(i<text.length&&/\s/.test(text[i]))i++;
        if(i===text.length)break;
        if(text[i]===','){
            i++;while(i<text.length&&/\s/.test(text[i]))i++;
            if(i===text.length)throw Error('Trailing SVG points comma.');
        }else if(i===before)throw Error('SVG points require separators.');
    }
    if(values.length%2)throw Error('SVG points require coordinate pairs.');
    const points=[];
    for(let j=0;j<values.length;j+=2)points.push(point(values[j],values[j+1]));
    return points;
}
/** Canonical path data, using the same bounded cubic pipeline as authored d.
 * Geometry lengths accept explicit absolute CSS units, not relative layout units.
 */
function svgShapeToPath(name,values){
    if(name==='path'){
        const d=values.get('d');
        if(!d?.trim())throw Error('SVG path requires a nonempty d attribute.');
        return d;
    }
    const n=(key,fallback)=>{
        if(!values.has(key)){
            if(fallback!==undefined)return fallback;
            throw Error('SVG '+name+' requires '+key+'.');
        }
        return parseSvgLength(values.get(key),'SVG '+name+'.'+key);
    };
    const xy=(x,y)=>{const p=point(x,y);return p.x+' '+p.y;};
    if(name==='line'){
        const a=point(n('x1',0),n('y1',0)),b=point(n('x2',0),n('y2',0));
        if(a.x===b.x&&a.y===b.y)throw Error('SVG line must have distinct endpoints.');
        return 'M '+xy(a.x,a.y)+' L '+xy(b.x,b.y);
    }
    if(name==='polyline'||name==='polygon'){
        const closed=name==='polygon',points=parseShapePoints(values.get('points'));
        if(closed&&points.length>1&&points[0].x===points.at(-1).x&&points[0].y===points.at(-1).y)points.pop();
        const minimum=closed?3:2;
        if(points.length<minimum||new Set(points.map(p=>p.x+','+p.y)).size<minimum)
            throw Error('SVG '+name+' requires '+minimum+' distinct points.');
        return points.map((p,i)=>(i?'L ':'M ')+xy(p.x,p.y)).join(' ')+(closed?' Z':'');
    }
    if(name==='circle'||name==='ellipse'){
        const cx=n('cx',0),cy=n('cy',0),rx=n(name==='circle'?'r':'rx'),ry=name==='circle'?rx:n('ry');
        if(rx<=0||ry<=0)throw Error('SVG '+name+' requires positive radii.');
        if(cx+rx===cx-rx||cy+ry===cy-ry)throw Error('SVG ellipse is numerically unresolved.');
        return 'M '+xy(cx+rx,cy)+' A '+rx+' '+ry+' 0 0 1 '+xy(cx-rx,cy)+
            ' A '+rx+' '+ry+' 0 0 1 '+xy(cx+rx,cy)+' Z';
    }
    if(name==='rect'){
        const x=n('x',0),y=n('y',0),w=n('width'),h=n('height');
        if(w<=0||h<=0||x+w===x||y+h===y)throw Error('SVG rect requires positive resolved dimensions.');
        let rx=values.has('rx')?n('rx'):values.has('ry')?n('ry'):0;
        let ry=values.has('ry')?n('ry'):rx;
        if(rx<0||ry<0)throw Error('SVG rect corner radii cannot be negative.');
        rx=Math.min(rx,w/2);ry=Math.min(ry,h/2);
        const right=x+w,bottom=y+h;
        if(rx===0||ry===0)return 'M '+xy(x,y)+' L '+xy(right,y)+' L '+xy(right,bottom)+' L '+xy(x,bottom)+' Z';
        // Omit zero-length sides when a radius is clamped to half the size.
        const a=' A '+rx+' '+ry+' 0 0 1 ';
        let d='M '+xy(x+rx,y);
        if(w>2*rx)d+=' L '+xy(right-rx,y);
        d+=a+xy(right,y+ry);
        if(h>2*ry)d+=' L '+xy(right,bottom-ry);
        d+=a+xy(right-rx,bottom);
        if(w>2*rx)d+=' L '+xy(x+rx,bottom);
        d+=a+xy(x,bottom-ry);
        if(h>2*ry)d+=' L '+xy(x,y+ry);
        return d+a+xy(x+rx,y)+' Z';
    }
    throw Error('Unsupported SVG shape '+name+'.');
}
// Deliberately restricted XML grammar; no DOM, entities, DTD, CSS or URI
// resolution. Parse quoted attributes before interpreting tag boundaries.
// Only a leading XML 1.0 declaration and lexical comments are ignored.
/** Opt-in viewport mapping; absent root sizes use the viewBox dimensions. */
function svgViewportMatrix(values){
    const length=(key,fallback)=>{
        if(!values.has(key))return fallback;
        const n=parseSvgLength(values.get(key),'SVG viewport '+key);
        if(n<=0)throw Error('SVG viewport '+key+' requires positive length.');
        return n;
    };
    const aspect=(values.get('preserveAspectRatio')??'xMidYMid meet').trim().split(/\s+/);
    if(aspect.length>2||!(/^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max))$/.test(aspect[0]))||
       (aspect.length===2&&!['meet','slice'].includes(aspect[1])))
        throw Error('Invalid SVG preserveAspectRatio.');
    if(!values.has('viewBox')){
        length('width',undefined);length('height',undefined);
        return IDENTITY.slice();
    }
    const pairs=parseShapePoints(values.get('viewBox'));
    if(pairs.length!==2||pairs[1].x<=0||pairs[1].y<=0)
        throw Error('SVG viewBox requires four numbers and positive width/height.');
    const minX=pairs[0].x,minY=pairs[0].y,w=pairs[1].x,h=pairs[1].y;
    const vw=length('width',w),vh=length('height',h);
    let sx=vw/w,sy=vh/h,dx=0,dy=0;
    if(aspect[0]!=='none'){
        sx=sy=aspect[1]==='slice'?Math.max(sx,sy):Math.min(sx,sy);
        const fraction={Min:0,Mid:.5,Max:1};
        dx=(vw-w*sx)*fraction[aspect[0].slice(1,4)];
        dy=(vh-h*sy)*fraction[aspect[0].slice(5,8)];
    }
    return checkedMatrix([sx,0,0,sy,dx-minX*sx,dy-minY*sy]);
}
/** A nested viewport requires explicit positive user-unit/px dimensions.
 * Percentage/default sizing requires document layout, which is unsupported.
 * Map its own user space into its parent user space, without clipping. */
function nestedSvgViewportMatrix(values){
    const offset=key=>{
        if(!values.has(key))return 0;
        return parseSvgLength(values.get(key),'Nested SVG viewport '+key);
    };
    if(!values.has('width')||!values.has('height'))
        throw Error('Nested SVG viewport requires explicit width and height.');
    return multiplySvgMatrix([1,0,0,1,offset('x'),offset('y')],svgViewportMatrix(values));
}
// Restricted descriptive content. No DOM, namespace resolution outside
// these exact declarations, URI dereference, or generic foreign XML.
const META_NS=Object.freeze({rdf:'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
    dc:'http://purl.org/dc/elements/1.1/',cc:'http://creativecommons.org/ns#'});
const META_ELEMENTS=new Set([
    'rdf:RDF','rdf:Description','rdf:Bag','rdf:Seq','rdf:Alt','rdf:li',
    'dc:title','dc:description','dc:creator','dc:contributor','dc:date','dc:format',
    'dc:type','dc:identifier','dc:source','dc:language','dc:subject','dc:publisher',
    'dc:relation','dc:coverage','dc:rights','cc:Work','cc:Agent','cc:License',
    'cc:license','cc:attributionName','cc:attributionURL','cc:permits','cc:requires','cc:prohibits'
]);
function validateMetadataText(text){
    if(text.includes(']]>'))throw Error('CDATA terminator in SVG metadata.');
    // Recognize XML predefined and numeric references as inert text only.
    // Never expand a custom entity, nor feed decoded content to geometry.
    const ref=/&(?:amp|lt|gt|quot|apos|#([0-9]{1,7})|#x([0-9a-fA-F]{1,6}));/y;
    for(let i=text.indexOf('&');i>=0;i=text.indexOf('&',ref.lastIndex)){
        ref.lastIndex=i;const m=ref.exec(text);
        if(!m)throw Error('Unsupported SVG metadata entity reference.');
        if(m[1]!==undefined||m[2]!==undefined){
            const n=m[1]!==undefined?Number(m[1]):parseInt(m[2],16);
            if(!(n===9||n===10||n===13||n>=32&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff))
                throw Error('Invalid XML metadata character reference.');
        }
    }
}
function readSvgDescription(raw,start,parentDepth,rootNamespaces,ids,remaining){
    const tag=/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
    const attr=/\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/gy;
    const stack=[];let i=start,count=0,kind=null;
    while(i<raw.length){
        if(raw[i]!=='<'){
            if(!stack.length)throw Error('Invalid SVG descriptive content.');
            const next=raw.indexOf('<',i);
            if(next<0)throw Error('Unclosed SVG descriptive content.');
            validateMetadataText(raw.slice(i,next));i=next;continue;
        }
        if(raw.startsWith('<!--',i)){
            const end=raw.indexOf('-->',i+4);
            if(end<0)throw Error('Unterminated SVG XML comment.');
            const body=raw.slice(i+4,end);
            if(body.includes('--')||body.endsWith('-'))throw Error('Malformed SVG XML comment.');
            i=end+3;continue;
        }
        tag.lastIndex=i;const m=tag.exec(raw);
        if(!m)throw Error('Unsupported or malformed SVG descriptive markup.');
        i=tag.lastIndex;
        const [,closing,name,attributes,selfClosing]=m;
        if(closing){
            if(attributes||selfClosing||stack.pop()?.name!==name)throw Error('Mismatched SVG descriptive closing tag.');
            if(!stack.length)return {end:i,count};
            continue;
        }
        if(kind===null){
            if(!['title','desc','metadata'].includes(name))throw Error('Invalid SVG descriptive root.');
            kind=name;
        }else if(kind!=='metadata'||!META_ELEMENTS.has(name))
            throw Error('Unsupported nested SVG descriptive element: '+name);
        if(parentDepth+stack.length>=16)throw Error('SVG group nesting exceeds 16 levels.');
        if(++count>remaining)throw Error('SVG document exceeds 4096 elements.');
        const ns=new Set(stack.at(-1)?.ns??rootNamespaces),values=new Map();
        attr.lastIndex=0;let a;
        while((a=attr.exec(attributes))){
            const key=a[1],value=a[2]??a[3];
            if(values.has(key))throw Error('Duplicate SVG metadata attribute '+key+'.');
            validateMetadataText(value);values.set(key,value);
            if(key.startsWith('xmlns:')){
                const prefix=key.slice(6);
                if(kind!=='metadata'||!Object.hasOwn(META_NS,prefix)||META_NS[prefix]!==value)
                    throw Error('Unsupported SVG metadata namespace.');
                ns.add(prefix);
            }else if(!['id','xml:lang','xml:space'].includes(key)&&
                !(kind==='metadata'&&['rdf:about','rdf:resource','rdf:datatype'].includes(key)))
                throw Error('Unsupported SVG metadata attribute '+key+'.');
        }
        if(name.includes(':')&&!ns.has(name.split(':')[0]))throw Error('Undeclared SVG metadata namespace.');
        for(const key of values.keys())if(key.startsWith('rdf:')&&!ns.has('rdf'))
            throw Error('Undeclared SVG metadata attribute namespace.');
        if(values.has('xml:space')&&!['default','preserve'].includes(values.get('xml:space')))
            throw Error('Invalid SVG metadata xml:space.');
        if(values.has('id')){
            const id=values.get('id');
            if(!LOCAL_ID.test(id)||ids.has(id))throw Error('Invalid or duplicate SVG id: '+id);
            // Reserve the ID globally, but never allow it as a use target.
            ids.set(id,{name:'descriptive',d:null});
        }
        if(!selfClosing)stack.push({name,ns});
        else if(!stack.length)return {end:i,count};
    }
    throw Error('Unclosed SVG descriptive content.');
}
function extractSvgPathRecords(input,mapViewport=false){
    if(typeof mapViewport!=='boolean')throw Error('SVG viewport mapping must be Boolean.');
    if(typeof input!=='string'||!input.trim()||input.length>MAX_SOURCE)
        throw Error('SVG document must be nonempty and at most 200 KB.');
    const raw=input.trim();
    if(!raw.startsWith('<'))return [{d:raw,matrix:IDENTITY.slice()}];
    if(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(input))
        throw Error('Invalid XML character in SVG document.');
    // Input is already decoded text. Accept the common UTF-8 declaration,
    // not a promise to transcode another encoding. Outer paste whitespace
    // (including a leading BOM) was trimmed above.
    const declaration=/<\?xml[ \t\r\n]+version[ \t\r\n]*=[ \t\r\n]*(['"])1\.0\1(?:[ \t\r\n]+encoding[ \t\r\n]*=[ \t\r\n]*(['"])[Uu][Tt][Ff]-8\2)?(?:[ \t\r\n]+standalone[ \t\r\n]*=[ \t\r\n]*(['"])(?:yes|no)\3)?[ \t\r\n]*\?>/y;
    let offset=0;
    if(raw.startsWith('<?xml')){
        const match=declaration.exec(raw);
        if(!match)throw Error('Unsupported XML declaration; use XML 1.0 with optional UTF-8 encoding and standalone.');
        offset=declaration.lastIndex;
    }
    const tag=/<(\/?)(svg|g|defs|symbol|use|path|rect|circle|ellipse|line|polyline|polygon)((?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"<>&]*"|'[^'<>&]*'))*)\s*(\/?)>/y;
    const attr=/\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/gy;
    const presentation=new Set(['id','fill','fill-rule','fill-opacity','stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-miterlimit','stroke-opacity','stroke-dasharray','stroke-dashoffset','opacity']);
    const rootAttrs=new Set(['xmlns','viewBox','width','height','version','preserveAspectRatio']);
    const stack=[],paths=[],nodes=[],ids=new Map(),metadataNamespaces=new Set();let root=null,i=offset,rootSeen=false,rootClosed=false,xlink=false,metadataCount=0;
    const descriptive=/<(?:title|desc|metadata)(?=[\s/>])/y;
    while(i<raw.length){
        while(i<raw.length&&/\s/.test(raw[i]))i++;
        if(i===raw.length)break;
        // Skip comments only at token boundaries. Never remove text inside
        // attributes or join partial XML tags; fake tags inside comments
        // must have no effect on nesting, transforms or drawable budgets.
        if(raw.startsWith('<!--',i)){
            const end=raw.indexOf('-->',i+4);
            if(end<0)throw Error('Unterminated SVG XML comment.');
            const body=raw.slice(i+4,end);
            if(body.includes('--')||body.endsWith('-'))
                throw Error('Malformed SVG XML comment.');
            i=end+3;continue;
        }
        if(raw.startsWith('<?',i)||raw.startsWith('<!',i))
            throw Error('Unsupported XML processing instruction, declaration or markup.');
        descriptive.lastIndex=i;
        if(descriptive.test(raw)){
            if(!rootSeen||rootClosed||!stack.length)throw Error('SVG descriptive content must be inside the root.');
            const info=readSvgDescription(raw,i,stack.length,metadataNamespaces,ids,MAX_XML_ELEMENTS-nodes.length-metadataCount);
            metadataCount+=info.count;i=info.end;continue;
        }
        tag.lastIndex=i;const match=tag.exec(raw);
        if(!match)throw Error('Unsupported or malformed SVG markup at offset '+i+'. Only svg, g, defs, symbol, use, path and basic geometry shapes are supported.');
        i=tag.lastIndex;
        const [,closing,name,attributes,selfClosing]=match;
        if(rootClosed)throw Error('Unexpected content after SVG root.');
        if(closing){
            if(attributes||selfClosing||stack.pop()?.name!==name)throw Error('Mismatched SVG closing tag.');
            if(name==='svg'&&!stack.length)rootClosed=true;
            continue;
        }
        const nestedViewport=rootSeen&&name==='svg';
        if(!rootSeen){
            if(name!=='svg'||selfClosing)throw Error('Expected an SVG document root.');
            rootSeen=true;
        }else if(!stack.length||stack.at(-1)?.name==='use'||Object.hasOwn(SHAPE_ATTRS,stack.at(-1)?.name))
            throw Error('Invalid SVG element nesting.');
        if(nestedViewport&&!mapViewport)
            throw Error('Nested SVG viewports require opt-in viewport mapping.');
        if(name==='symbol'&&!mapViewport)
            throw Error('SVG symbol requires opt-in viewport mapping.');
        if(stack.length>=16)throw Error('SVG group nesting exceeds 16 levels.');
        const values=new Map();
        attr.lastIndex=0;let part;
        while((part=attr.exec(attributes))){
            const key=part[1],value=part[2]??part[3];
            if(values.has(key))throw Error('Duplicate SVG attribute '+key+'.');
            if(!(presentation.has(key)||key==='transform'||(name==='svg'&&rootAttrs.has(key))||(nestedViewport&&(key==='x'||key==='y'))||(!nestedViewport&&name==='svg'&&(key==='xmlns:xlink'||key.startsWith('xmlns:')&&Object.hasOwn(META_NS,key.slice(6))))||(name==='symbol'&&['viewBox','preserveAspectRatio'].includes(key))||(name==='use'&&['href','xlink:href','x','y','width','height'].includes(key))||(Object.hasOwn(SHAPE_ATTRS,name)&&SHAPE_ATTRS[name].includes(key)))||
                /url\s*\(/i.test(value))throw Error('Unsupported SVG attribute '+key+'; remove references/styles first.');
            values.set(key,value);
        }
        if(values.has('xmlns')&&values.get('xmlns')!=='http://www.w3.org/2000/svg')throw Error('Invalid SVG namespace.');
        if(values.has('xmlns:xlink')){
            if(values.get('xmlns:xlink')!=='http://www.w3.org/1999/xlink')throw Error('Invalid SVG xlink namespace.');
            xlink=true;
        }
        if(name==='svg'&&!nestedViewport)for(const prefix of Object.keys(META_NS)){
            const key='xmlns:'+prefix;
            if(values.has(key)){
                if(values.get(key)!==META_NS[prefix])throw Error('Invalid SVG metadata namespace.');
                metadataNamespaces.add(prefix);
            }
        }
        const local=values.has('transform')?parseSvgTransform(values.get('transform')):IDENTITY;
        // SVG transform acts outside the viewport placement and mapping.
        let own=name==='svg'&&mapViewport?multiplySvgMatrix(local,
            nestedViewport?nestedSvgViewportMatrix(values):svgViewportMatrix(values)):local;
        let reference=null;
        if(name==='use'){
            if(values.has('href')===values.has('xlink:href')||values.has('xlink:href')&&!xlink)
                throw Error('SVG use requires exactly one local href or declared xlink:href.');
            const href=values.get('href')??values.get('xlink:href');
            if(!href.startsWith('#')||!LOCAL_ID.test(href.slice(1)))
                throw Error('SVG use requires a local fragment reference.');
            reference=href.slice(1);
            const position=key=>parseSvgLength(values.get(key)??'0','SVG use '+key);
            own=multiplySvgMatrix(local,[1,0,0,1,position('x'),position('y')]);
        }
        const node={name,own,reference,children:[],d:Object.hasOwn(SHAPE_ATTRS,name)?svgShapeToPath(name,values):null};
        if(name==='symbol'){
            if(!values.has('id')||!values.has('viewBox'))
                throw Error('SVG symbol requires id and viewBox.');
            // Validate definition even if it is never instantiated.
            svgViewportMatrix(values);
            node.viewport=new Map([['viewBox',values.get('viewBox')]]);
            if(values.has('preserveAspectRatio'))node.viewport.set('preserveAspectRatio',values.get('preserveAspectRatio'));
        }
        if(name==='use'){
            node.size=new Map();
            for(const key of ['width','height'])if(values.has(key)){
                const v=parseSvgLength(values.get(key),'SVG use '+key);
                if(v<=0)throw Error('SVG use '+key+' requires positive length.');
                node.size.set(key,String(v));
            }
        }
        nodes.push(node);
        if(nodes.length+metadataCount>MAX_XML_ELEMENTS)throw Error('SVG document exceeds 4096 elements.');
        if(values.has('id')){
            const id=values.get('id');
            if(!LOCAL_ID.test(id)||ids.has(id))throw Error('Invalid or duplicate SVG id: '+id);
            ids.set(id,node);
        }
        if(stack.length)stack.at(-1).children.push(node);else root=node;
        if(!selfClosing)stack.push(node);
    }
    if(!rootSeen||!rootClosed||stack.length)throw Error('SVG document requires a closed root and at least one drawable path or shape.');
    // Resolve after parsing so forward references work. Only geometry,
    // groups, use nodes and explicitly sized symbols may be targets,
    // never a nested svg viewport or defs root.
    for(const node of nodes)if(node.reference!==null){
        const target=ids.get(node.reference);
        if(!target||!(target.name==='g'||target.name==='use'||target.name==='symbol'||target.d!==null))
            throw Error('Missing or unsupported SVG use target: '+node.reference);
        node.target=target;
        if(target.name==='symbol'){
            if(node.size.size!==2)throw Error('SVG symbol use requires explicit width and height.');
            node.symbolViewport=svgViewportMatrix(new Map([...target.viewport,...node.size]));
        }else if(node.size.size)throw Error('SVG use width and height are only supported for symbol targets.');
    }
    // Validate the entire reference graph, including unused definitions.
    // Memoized longest paths bound recursion without exponential expansion.
    const active=new Set(),depths=new Map();
    const depth=(node,level=1)=>{
        if(level>MAX_EXPANSION_DEPTH)throw Error('SVG reference expansion depth exceeds 32.');
        if(active.has(node))throw Error('Cyclic SVG use reference.');
        if(depths.has(node)){
            const d=depths.get(node);
            if(level+d-1>MAX_EXPANSION_DEPTH)throw Error('SVG reference expansion depth exceeds 32.');
            return d;
        }
        active.add(node);let d=1;
        for(const child of node.target?[node.target]:node.children)
            d=Math.max(d,1+depth(child,level+1));
        active.delete(node);depths.set(node,d);return d;
    };
    depth(root);
    // Expand in document/instance order. A referenced node carries its
    // own transform, not transforms of ancestors at its definition site.
    // defs and uninstantiated symbols are non-rendered. Each symbol use
    // supplies its own viewport; never mutate the shared definition.
    let visits=0;
    const emit=(node,parent,instanceViewport=null)=>{
        if(++visits>MAX_XML_ELEMENTS)throw Error('SVG reference expansion exceeds 4096 visits.');
        if(node.name==='defs'||node.name==='symbol'&&!instanceViewport)return;
        let matrix=multiplySvgMatrix(parent,node.own);
        if(instanceViewport)matrix=multiplySvgMatrix(matrix,instanceViewport);
        if(node.d!==null){
            paths.push({d:node.d,matrix});
            if(paths.length>MAX_PATHS)throw Error('SVG group exceeds 32 paths.');
        }else if(node.target)emit(node.target,matrix,node.symbolViewport??null);
        else for(const child of node.children)emit(child,matrix);
    };
    emit(root,IDENTITY);
    if(!paths.length)throw Error('SVG document requires a closed root and at least one drawable path or shape.');
    return paths;
}
// Raw extraction is retained for callers that only accept untransformed d.
function extractSvgPaths(input){
    return extractSvgPathRecords(input).map(record=>{
        if(record.matrix.some((v,i)=>v!==IDENTITY[i]))throw Error('Raw path extraction cannot discard SVG transforms; use parseSvgPaths.');
        return record.d;
    });
}
function parseSvgPaths(input,scale=1,mapViewport=false){
    const paths=extractSvgPathRecords(input,mapViewport);
    let knots=0,segments=0;
    const splines=[],origins=[];
    for(let i=0;i<paths.length;i++){
        let parts;
        try{parts=parseSvgSubpaths(paths[i].d,scale,true,paths[i].matrix);}catch(error){throw Error('SVG path '+(i+1)+': '+String(error?.message||error));}
        for(let j=0;j<parts.length;j++){
            const data=parts[j];
            knots+=data.knots.length;segments+=data.segments;
            if(knots>MAX_BATCH_KNOTS||segments>MAX_SEGMENTS)throw Error('SVG group exceeds 256 total knots or cubic segments.');
            if(splines.length>=MAX_PATHS)throw Error('SVG group exceeds 32 drawable subpaths.');
            splines.push(data);origins.push({pathIndex:i,subpathIndex:j});
        }
    }
    return {splines,origins,sourcePaths:paths.length,knots,segments};
}
function tokenize(d){
    const out=[];let i=0,cmd='',arg=0;
    const re=/\s*,?\s*([MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/y;
    const flag=/\s*,?\s*([01])/y;
    while(i<d.length){
        if(!d.slice(i).trim())break;
        // Flags are single SVG grammar digits, even when adjacent to the
        // next flag or coordinate (e.g. A 10 10 0 0110 0).
        const scanner=cmd==='A'&&(arg%7===3||arg%7===4)?flag:re;
        scanner.lastIndex=i;
        const m=scanner.exec(d);
        if(!m||m.index!==i)throw Error(scanner===flag?'SVG arc flag must be 0 or 1 at offset '+i+'.':'Unsupported SVG path token at offset '+i+'.');
        const v=m[1],isCommand=/^[a-z]$/i.test(v);
        const n=isCommand?v:Number(v);
        if(!isCommand&&!finite(n))throw Error('SVG path number is not finite or is outside ±1e7.');
        out.push(n);i=scanner.lastIndex;
        if(isCommand){cmd=v.toUpperCase();arg=0;}else arg++;
        if(out.length>MAX_SEGMENTS*10+20)throw Error('SVG path has too many commands.');
    }
    return out;
}
/** SVG endpoint-to-center conversion followed by tangent-matched cubics.
 * At most 45 degrees per cubic; arcs are approximations, not rational conics.
 * Degenerate identical endpoints omit the arc; zero radius produces a line.
 */
function arcCubics(a,d,rx,ry,rotation,large,sweep){
    if(![rx,ry,rotation].every(finite)||rx<0||ry<0||![0,1].includes(large)||![0,1].includes(sweep))
        throw Error('Invalid SVG arc radii or flags.');
    if(a.x===d.x&&a.y===d.y)return [];
    if(rx===0||ry===0)return [{a,b:lerp(a,d,1/3),c:lerp(a,d,2/3),d}];
    const phi=(rotation%360)*Math.PI/180,cp=Math.cos(phi),sp=Math.sin(phi);
    const hx=(a.x-d.x)/2,hy=(a.y-d.y)/2;
    const px=cp*hx+sp*hy,py=-sp*hx+cp*hy;
    let u=px/rx,v=py/ry,r=Math.hypot(u,v);
    if(!Number.isFinite(r)||r===0)throw Error('SVG arc is numerically unresolved.');
    // Increase undersized radii uniformly as required by the SVG algorithm.
    if(r>1){rx*=r;ry*=r;u/=r;v/=r;r=1;}
    if(!Number.isFinite(rx)||!Number.isFinite(ry))throw Error('SVG arc radius correction overflow.');
    const sign=large===sweep?-1:1,k=sign*Math.sqrt(Math.max(0,1-r*r));
    const cnx=k*(v/r),cny=-k*(u/r);
    const mx=(a.x+d.x)/2,my=(a.y+d.y)/2;
    const cx=mx+cp*(rx*cnx)-sp*(ry*cny),cy=my+sp*(rx*cnx)+cp*(ry*cny);
    const sx=u-cnx,sy=v-cny,ex=-u-cnx,ey=-v-cny;
    const start=Math.atan2(sy,sx);
    let delta=Math.atan2(sx*ey-sy*ex,sx*ex+sy*ey);
    if(sweep&&delta<0)delta+=2*Math.PI;
    if(!sweep&&delta>0)delta-=2*Math.PI;
    if(!Number.isFinite(delta)||delta===0)throw Error('SVG arc sweep is numerically unresolved.');
    const count=Math.min(8,Math.max(1,Math.ceil(Math.abs(delta)/(Math.PI/4)-1e-12)));
    const step=delta/count;
    const position=t=>point(cx+cp*rx*Math.cos(t)-sp*ry*Math.sin(t),cy+sp*rx*Math.cos(t)+cp*ry*Math.sin(t));
    const derivative=t=>({x:-cp*rx*Math.sin(t)-sp*ry*Math.cos(t),y:-sp*rx*Math.sin(t)+cp*ry*Math.cos(t)});
    const segments=[];let from=a;
    for(let i=0;i<count;i++){
        const t0=start+i*step,t1=start+(i+1)*step;
        const to=i===count-1?d:position(t1),q0=derivative(t0),q1=derivative(t1);
        const alpha=4/3*Math.tan(step/4);
        segments.push({a:from,b:point(from.x+alpha*q0.x,from.y+alpha*q0.y),
            c:point(to.x-alpha*q1.x,to.y-alpha*q1.y),d:to});
        from=to;
    }
    return segments;
}
function parseSvg(input,scale=1,mapViewport=false){
    const records=extractSvgPathRecords(input,mapViewport);
    if(records.length!==1)throw Error('SVG must contain exactly one drawable path or shape.');
    return parseSvgSubpaths(records[0].d,scale,false,records[0].matrix)[0];
}
/** Keep one SVG current point across M/m and closepath boundaries; reset
 * smooth-curve history at every new contour. Never stitch separate contours.
 */
function parseSvgSubpaths(d,scale=1,allowMultiple=true,matrix=IDENTITY){
    checkedMatrix(matrix);
    if(!Number.isFinite(scale)||scale<=0||scale>1e4)
        throw Error('SVG units per pixel must be > 0 and <= 10000.');
    if(typeof d!=='string'||!d.trim()||d.length>MAX_SOURCE)throw Error('Invalid SVG path data.');
    const t=tokenize(d);
    let i=0,cmd=null,current=point(0,0),start=null,lastC=null,lastQ=null,previous='',afterClose=false;
    let segments=[],totalSegments=0,totalKnots=0;
    const splines=[];
    const finish=closed=>{
        if(!start||segments.length<1)throw Error('SVG subpath requires at least one drawable segment.');
        if(splines.length>=MAX_PATHS)throw Error('SVG path exceeds 32 drawable subpaths.');
        const data=segmentsToSpline(start,segments,closed,scale,matrix);
        totalKnots+=data.knots.length;
        if(allowMultiple&&totalKnots>MAX_BATCH_KNOTS)throw Error('SVG path exceeds 256 total knots.');
        splines.push(data);
        start=null;segments=[];lastC=null;lastQ=null;
    };
    const numeric=()=>typeof t[i]==='number';
    const read=()=>{if(!numeric())throw Error('SVG command has missing coordinates.');return t[i++];};
    const xy=relative=>{const p=point(read(),read());return relative?add(current,p):p;};
    const push=(a,b,c,d,kind)=>{
        if(totalSegments>=MAX_SEGMENTS)throw Error('SVG exceeds 256 cubic segments.');
        totalSegments++;
        segments.push({a,b,c,d});
        current=d;previous=kind;
    };
    while(i<t.length){
        if(typeof t[i]==='string')cmd=t[i++];
        if(!cmd)throw Error('SVG command expected.');
        const upper=cmd.toUpperCase(),relative=cmd!==upper;
        if(upper==='Z'){
            if(!start)throw Error('Invalid SVG close-path.');
            if(!equal(current,start))
                push(current,lerp(current,start,1/3),lerp(current,start,2/3),start,'L');
            current=start;finish(true);cmd=null;previous='Z';afterClose=true;
            if(!allowMultiple&&i<t.length)throw Error('Multiple SVG subpaths are unsupported.');
            continue;
        }
        if(upper==='M'){
            if(!allowMultiple&&(start||splines.length))throw Error('Multiple SVG subpaths are unsupported.');
            if(start)finish(false);
            current=xy(relative);start=current;lastC=null;lastQ=null;previous='M';afterClose=false;
            cmd=relative?'l':'L';continue;
        }
        if(!start){
            if(!allowMultiple||!afterClose)throw Error('SVG path must begin with M or m.');
            // SVG permits a drawing command directly after Z; it begins
            // a new contour at the just-closed contour's initial point.
            start=current;afterClose=false;lastC=null;lastQ=null;previous='M';
        }
        if(!numeric())throw Error('SVG command has no coordinate arguments.');
        const a=current;
        if(upper==='L'||upper==='H'||upper==='V'){
            let d;
            if(upper==='L')d=xy(relative);
            else if(upper==='H'){const x=read();d=point(relative?a.x+x:x,a.y);}
            else {const y=read();d=point(a.x,relative?a.y+y:y);}
            push(a,lerp(a,d,1/3),lerp(a,d,2/3),d,'L');lastC=null;lastQ=null;
        }else if(upper==='C'){
            const b=xy(relative),c=xy(relative),d=xy(relative);
            push(a,b,c,d,'C');lastC=c;lastQ=null;
        }else if(upper==='S'){
            const b=(previous==='C'||previous==='S')&&lastC?sub(mul(a,2),lastC):a;
            const c=xy(relative),d=xy(relative);
            push(a,b,c,d,'S');lastC=c;lastQ=null;
        }else if(upper==='Q'||upper==='T'){
            const q=upper==='Q'?xy(relative):
                ((previous==='Q'||previous==='T')&&lastQ?sub(mul(a,2),lastQ):a);
            const d=xy(relative);
            push(a,lerp(a,q,2/3),lerp(d,q,2/3),d,upper);
            lastQ=q;lastC=null;
        }else if(upper==='A'){
            const rx=read(),ry=read(),rotation=read(),large=read(),sweep=read(),d=xy(relative);
            for(const s of arcCubics(a,d,rx,ry,rotation,large,sweep))
                push(s.a,s.b,s.c,s.d,'A');
            previous='A';lastC=null;lastQ=null;
        }else{
            throw Error('Unsupported SVG path command '+upper+'.');
        }
    }
    if(start)finish(false);
    if(!splines.length)throw Error('SVG path requires at least one drawable segment.');
    return splines;
}
function segmentsToSpline(start,segments,closed,scale,matrix){
    // Closed splines have one Knot per segment. Open splines have one extra end Knot.
    const safe=n=>{if(!finite(n))throw Error('Scaled SVG geometry exceeds ±1e7 local units.');return n;};
    const toLocal=p=>{
        const q=transformSvgPoint(p,matrix);
        return {x:safe(q.x*scale),y:safe(-q.y*scale),z:0};
    };
    const vector=(a,b)=>{
        // Validate transformed controls as well as anchors, even when
        // translation cancels from the tangent vector.
        toLocal(b);
        const dx=b.x-a.x,dy=b.y-a.y;
        return {x:safe((matrix[0]*dx+matrix[2]*dy)*scale),
            y:safe(-(matrix[1]*dx+matrix[3]*dy)*scale),z:0};
    };
    const knots=[{position:toLocal(start),tangentIn:{x:0,y:0,z:0},
        tangentOut:{x:0,y:0,z:0},mode:4,tension:1/3}];
    for(let j=0;j<segments.length;j++){
        const s=segments[j],from=knots[j],closing=closed&&j===segments.length-1;
        from.tangentOut=vector(s.a,s.b);
        const target=closing?knots[0]:{position:toLocal(s.d),
            tangentIn:{x:0,y:0,z:0},tangentOut:{x:0,y:0,z:0},mode:4,tension:1/3};
        target.tangentIn=vector(s.d,s.c);
        if(!closing)knots.push(target);
    }
    if(knots.length<2)throw Error('A spline requires at least two distinct Knots.');
    return {closed,dimension:1,knots,segments:segments.length};
}
function encodeSvgPath(data){
    if(!data||![1,2].includes(data.dimension)||!Array.isArray(data.knots)||
       data.knots.length<2||data.knots.length>MAX_SEGMENTS)
        throw Error('Export supports XY2D or XZ2D splines with 2–256 resolved Knots.');
    const axis=data.dimension===1?'y':'z';
    const from=p=>{
        if(!p||!finite(p.x)||!finite(p[axis]))throw Error('Invalid resolved Knot coordinate.');
        return point(p.x,-p[axis]);
    };
    const offset=(a,b)=>point(a.x+b.x,a.y+b.y);
    const knots=data.knots.map(k=>{
        const p=from(k.position),tin=from(k.tangentIn),tout=from(k.tangentOut);
        // from() flips axis for offsets as well as positions.
        return {p,cin:offset(p,tin),cout:offset(p,tout)};
    });
    const closed=data.closed===true,count=closed?knots.length:knots.length-1;
    const all=[knots[0].p],fmt=n=>String(Number((Math.abs(n)<1e-10?0:n).toFixed(9)));
    const xy=p=>fmt(p.x)+' '+fmt(p.y);
    let d='M '+xy(knots[0].p);
    for(let i=0;i<count;i++){
        const a=knots[i],b=knots[(i+1)%knots.length];
        d+=' C '+xy(a.cout)+' '+xy(b.cin)+' '+xy(b.p);
        all.push(a.cout,b.cin,b.p);
    }
    if(closed)d+=' Z';
    return {d,all};
}
function encodeSvgDocument(paths){
    const all=paths.flatMap(p=>p.all),fmt=n=>String(Number((Math.abs(n)<1e-10?0:n).toFixed(9)));
    const xs=all.map(p=>p.x),ys=all.map(p=>p.y);
    const x=Math.min(...xs),y=Math.min(...ys),
        w=Math.max(1,Math.max(...xs)-x),h=Math.max(1,Math.max(...ys)-y);
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x,y,w,h].map(fmt).join(' ')+'">\n'+
        paths.map(p=>'  <path d="'+p.d+'" fill="none" stroke="black"/>').join('\n')+'\n</svg>';
    if(svg.length>MAX_SOURCE)throw Error('SVG export exceeds 200 KB.');
    return svg;
}
function exportSvg(data){return encodeSvgDocument([encodeSvgPath(data)]);}
/** World-plane export of resolved cubic data. Do not silently project 3D
 * geometry: every used anchor/control must lie on one common plane. */
const GROUP_PLANE_TOLERANCE=1e-5;
function exportSvgGroup(entries){
    if(!Array.isArray(entries)||entries.length<1||entries.length>MAX_PATHS)
        throw Error('SVG group export requires 1–32 splines.');
    const dimension=entries[0]?.dimension;
    if(![1,2].includes(dimension))throw Error('SVG group export requires XY2D or XZ2D.');
    const drop=dimension===1?'z':'y';
    let planeOffset=null,knots=0,segments=0;
    const paths=entries.map((entry,index)=>{
        if(entry?.dimension!==dimension||!Array.isArray(entry.knots)||entry.knots.length<2)
            throw Error('All splines must use the same XY2D or XZ2D dimension.');
        const m=entry.matrix;
        if(!Array.isArray(m)||m.length!==16||!m.every(Number.isFinite)||
           m[3]!==0||m[7]!==0||m[11]!==0||m[15]!==1)
            throw Error('Invalid affine world matrix for spline '+(index+1)+'.');
        knots+=entry.knots.length;segments+=entry.closed?entry.knots.length:entry.knots.length-1;
        if(knots>MAX_BATCH_KNOTS||segments>MAX_SEGMENTS)throw Error('SVG group exceeds 256 total knots or cubic segments.');
        const world=(p,vector=false)=>{
            if(!p||![p.x,p.y,p.z].every(Number.isFinite))throw Error('Invalid resolved cubic geometry.');
            const {x,y,z}=p;
            const q={x:m[0]*x+m[4]*y+m[8]*z+(vector?0:m[12]),
                y:m[1]*x+m[5]*y+m[9]*z+(vector?0:m[13]),
                z:m[2]*x+m[6]*y+m[10]*z+(vector?0:m[14])};
            if(![q.x,q.y,q.z].every(finite))throw Error('SVG world geometry exceeds coordinate limits.');
            return q;
        };
        const check=p=>{
            if(planeOffset===null)planeOffset=p[drop];
            if(Math.abs(p[drop]-planeOffset)>GROUP_PLANE_TOLERANCE)
                throw Error('Splines are not coplanar in World '+(dimension===1?'XY':'XZ')+'.');
        };
        const converted=entry.knots.map(k=>({position:world(k.position),tangentIn:world(k.tangentIn,true),tangentOut:world(k.tangentOut,true)}));
        for(let j=0;j<converted.length;j++){
            const k=converted[j];check(k.position);
            for(const key of ['tangentIn','tangentOut']){
                if(!entry.closed&&(key==='tangentIn'&&j===0||key==='tangentOut'&&j===converted.length-1))continue;
                const v=k[key];check({x:k.position.x+v.x,y:k.position.y+v.y,z:k.position.z+v.z});
            }
        }
        return encodeSvgPath({dimension,closed:entry.closed,knots:converted});
    });
    const svg=encodeSvgDocument(paths);
    // The exported document must satisfy the existing strict import contract.
    parseSvgPaths(svg);
    return {svg,paths:paths.length,knots,segments,dimension,planeOffset};
}
/** Selection hierarchy traversal, dependency injected for deterministic tests.
 * A selected ancestor and selected child are visited only once. */
function collectSvgGroupGeometry(ids,resolve,classOf,query){
    if(!Array.isArray(ids)||ids.length<1||ids.length>MAX_PATHS||
        !ids.every(id=>typeof id==='string'&&id.length>0)||new Set(ids).size!==ids.length)
        throw Error('Select 1–32 distinct spline or group Nodes.');
    const pending=ids.map(id=>{const node=resolve(id);if(!node||node.isValid===false)throw Error('Selected Node is unavailable.');return node;}).reverse();
    const visited=new Set(),entries=[];
    while(pending.length){
        const node=pending.pop();
        if(!node||node.isValid===false||typeof node.uuid!=='string')throw Error('Invalid SVG selection hierarchy.');
        if(visited.has(node.uuid))continue;
        visited.add(node.uuid);
        if(visited.size>4096)throw Error('SVG selection hierarchy exceeds 4096 Nodes.');
        const containers=(node.components||[]).filter(c=>classOf(c)==='Splines.SplineContainer');
        if(containers.length){
            if(containers.length!==1||containers[0].enabled===false)throw Error('Invalid or disabled SplineContainer: '+node.uuid);
            const result=query(node.uuid);
            if(!result?.ok)throw Error(result?.error||'Cannot resolve selected spline.');
            const m=node.worldMatrix;
            if(!m)throw Error('Missing spline world matrix.');
            const matrix=Array.from({length:16},(_,i)=>m['m'+String(i).padStart(2,'0')]);
            entries.push({...result,matrix});
            if(entries.length>MAX_PATHS)throw Error('SVG group exceeds 32 splines.');
        }
        const children=node.children||[];
        if(!Array.isArray(children)||children.length+pending.length>4096)throw Error('SVG selection hierarchy exceeds 4096 Nodes.');
        for(let i=children.length-1;i>=0;i--)pending.push(children[i]);
    }
    if(!entries.length)throw Error('Selection contains no SplineContainer.');
    return exportSvgGroup(entries);
}
module.exports={exportSvgGroup,collectSvgGroupGeometry,GROUP_PLANE_TOLERANCE,parseSvg,parseSvgPaths,parseSvgSubpaths,svgShapeToPath,parseShapePoints,extractSvgPaths,extractSvgPathRecords,parseSvgTransform,multiplySvgMatrix,svgViewportMatrix,exportSvg,extractPath,tokenize,arcCubics,MAX_SEGMENTS,MAX_PATHS,MAX_BATCH_KNOTS};
