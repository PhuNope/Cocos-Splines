'use strict';
// Synthetic FBX node framing fixture; independent of production traversal.
const magic=Buffer.from('4b617964617261204642582042696e6172792020001a00','hex');
const str=value=>{const data=Buffer.from(value,'utf8'),p=Buffer.alloc(5);p[0]=83;p.writeUInt32LE(data.length,1);return Buffer.concat([p,data]);};
const raw=data=>{const p=Buffer.alloc(5);p[0]=82;p.writeUInt32LE(data.length,1);return Buffer.concat([p,data]);};
function binaryFbx(version,roots){
    const wide=version>=7500,w=wide?8:4,h=w*3+1;
    const write=(b,n,o)=>wide?b.writeBigUInt64LE(BigInt(n),o):b.writeUInt32LE(n,o);
    function build(record,offset){
        const name=Buffer.from(record.name),props=record.props||[],data=Buffer.concat(props),children=record.children||[];
        const header=Buffer.alloc(h);write(header,props.length,w);write(header,data.length,2*w);header[3*w]=name.length;
        let cursor=offset+h+name.length+data.length;
        const body=[];
        for(const child of children){const b=build(child,cursor);body.push(b);cursor+=b.length;}
        if(children.length){body.push(Buffer.alloc(h));cursor+=h;}
        write(header,cursor,0);
        return Buffer.concat([header,name,data,...body]);
    }
    const header=Buffer.alloc(27);magic.copy(header);header.writeUInt32LE(version,23);
    let offset=27;const nodes=[];
    for(const root of roots){const n=build(root,offset);nodes.push(n);offset+=n.length;}
    return Buffer.concat([header,...nodes,Buffer.alloc(h),Buffer.from('opaque footer')]);
}
const id=value=>{const p=Buffer.alloc(9);p[0]=76;p.writeBigInt64LE(BigInt(value),1);return p;};
module.exports={binaryFbx,str,raw,id};
