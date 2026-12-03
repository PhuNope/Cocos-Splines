'use strict';
// Synthetic Creator 3.8.8 binary layout, independent from the production scanner.
module.exports=function terrainFixture(version,layers=[],padding=0){
    const chunks=[];
    const i=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);chunks.push(b);};
    const s=n=>{const b=Buffer.alloc(2);b.writeInt16LE(n);chunks.push(b);};
    const real=n=>{const b=Buffer.alloc(version>=7?8:4);if(version>=7)b.writeDoubleLE(n);else b.writeFloatLE(n);chunks.push(b);};
    const str=value=>{const b=Buffer.from(value,'latin1');i(b.length);chunks.push(b);};
    i(version===0?0x01010111:0x01010000+version);
    if(version===0)return Buffer.concat(chunks);
    real(1);i(1);i(1);s(2);s(2);
    i(2);s(100);s(200);
    if(version>=6){i(3);chunks.push(Buffer.alloc(12));}
    i(4);chunks.push(Buffer.from([255,0,0,0]));
    if(version>=2){i(4);s(0);s(-1);s(-1);s(-1);}
    if(version>=3){
        i(layers.length);
        for(const [slot,layer] of layers.entries()){
            i(slot);real(1);str(layer.detail||'');
            if(version>=4){str(layer.normal||'');real(.5);real(0);}
        }
    }
    chunks.push(Buffer.alloc(padding));return Buffer.concat(chunks);
};
