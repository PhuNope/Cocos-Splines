'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spline-deform-test-'));
try{
  cp.execFileSync('tsc',['--module','commonjs','--target','ES2020','--outDir',dir,path.resolve(__dirname,'../assets/splines/Core/SplineMeshDeformMath.ts')]);
  const {deformMesh,recomputeNormals}=require(path.join(dir,'SplineMeshDeformMath.js'));
  // A 2-unit source strip with four vertices, +Z as longitudinal axis.
  const input={positions:[-1,0,0,1,0,0,-1,0,2,1,0,2],indices:[0,2,1,1,2,3],uvs:[0,0,1,0,0,1,1,1]};
  const frame=t=>({position:{x:10*t,y:0,z:0},right:{x:0,y:0,z:-1},up:{x:0,y:1,z:0},forward:{x:1,y:0,z:0}});
  const options={axis:2,repeats:1,start:0,end:1,crossScale:1,depthScale:1,uvMode:2,uvTilesPerUnit:1,length:10};
  const stretched=deformMesh(input,frame,options);
  assert.equal(stretched.positions.length,12);
  assert.equal(stretched.positions[0],0);assert.equal(stretched.positions[9],10);
  assert.equal(stretched.uvs[7],10,'UV V must be world distance for tiling');
  assert.equal(stretched.indices.length,6);
  for(const n of stretched.normals)assert(Number.isFinite(n));
  const repeat=deformMesh(input,frame,{...options,repeats:4,uvMode:1});
  assert.equal(repeat.positions.length,48);
  assert.equal(repeat.indices.length,24);
  assert.equal(repeat.positions[36],7.5);
  assert.equal(repeat.uvs.at(-1),4,'Repeated V should advance across sections');
  const shifted=deformMesh(input,frame,{...options,start:.25,end:.75});
  assert.equal(shifted.positions[0],2.5);assert.equal(shifted.positions[9],7.5);
  assert.throws(()=>deformMesh({positions:[0,0,0],indices:[0,1,2]},frame,options));
  assert.throws(()=>deformMesh({...input,positions:[-1,0,1,1,0,1,-1,0,1,1,0,1]},frame,options),/flat/);
  assert.throws(()=>deformMesh(input,frame,{...options,start:.5,end:.5}));
  const normals=recomputeNormals(input.positions,input.indices);
  assert(normals[1]>.9,'Wound triangles should produce +Y normals');
  // Independent vector reference retains the previous operation grouping.
  // Exercise 3 axes, all UV modes, both windings, smooth/recomputed normals,
  // multiple repeats, physical clipping, degenerate UVs and exact frame reuse.
  const {computeTangents,clipMeshAtFraction}=require(path.join(dir,'SplineMeshDeformMath.js'));
  const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const mul=(a,n)=>a.map(x=>x*n),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const norm=a=>{const d=Math.hypot(...a);return d>1e-10?mul(a,1/d):[0,1,0];};
  const arr=v=>[v.x,v.y,v.z];
  function oldNormals(positions,indices){
    const out=Array(positions.length).fill(0);
    for(let i=0;i<indices.length;i+=3){
      const ids=indices.slice(i,i+3),p=ids.map(n=>positions.slice(n*3,n*3+3));
      const n=cross(sub(p[1],p[0]),sub(p[2],p[0]));
      for(const id of ids)for(let j=0;j<3;j++)out[id*3+j]+=n[j];
    }
    for(let i=0;i<out.length;i+=3)out.splice(i,3,...norm(out.slice(i,i+3)));
    return out;
  }
  function oldDeform(mesh,frame,o){
    const out={positions:[],normals:[],uvs:[],indices:[],tangents:[]};
    const axis=o.axis,values=mesh.positions.filter((_,i)=>i%3===axis),min=Math.min(...values),max=Math.max(...values);
    const length=(o.end-o.start)*o.length,physical=o.repeatLayout===1,tile=o.tileLength||max-min;
    const repeat=physical?Math.max(1,Math.ceil(length/tile-1e-9)):o.repeats;
    for(let section=0;section<repeat;section++){
      const portion=physical?Math.max(0,Math.min(1,(length-section*tile)/tile)):1;
      if(portion<=1e-10)continue;
      const src=physical&&portion<1-1e-8?clipMeshAtFraction(mesh,axis,portion):mesh;
      const base=out.positions.length/3,count=src.positions.length/3;
      for(let i=0;i<count;i++){
        const k=i*3,f=Math.max(0,Math.min(1,(src.positions[k+axis]-min)/(max-min)));
        const distance=physical?Math.min(length,(section+f)*tile):(section+f)*length/repeat;
        const t=o.start+(o.end-o.start)*(distance/length),fr=frame(t);
        const side=src.positions[k+(axis===0?2:0)],up=src.positions[k+(axis===1?2:1)];
        out.positions.push(...add(arr(fr.position),add(mul(arr(fr.right),side*o.crossScale),mul(arr(fr.up),up*o.depthScale))));
        if(src.normals){
          const forward=norm(arr(fr.forward)),a=axis===0?forward:arr(fr.right),b=axis===1?forward:arr(fr.up),c=axis===2?forward:axis===1?arr(fr.up):arr(fr.right);
          const na=axis===0?1:1/o.crossScale,nb=axis===1?1:1/o.depthScale,nc=axis===2?1:1/(axis===1?o.depthScale:o.crossScale);
          let n=norm(add(add(mul(a,src.normals[k]*na),mul(b,src.normals[k+1]*nb)),mul(c,src.normals[k+2]*nc)));
          if(o.flipFaces)n=mul(n,-1);out.normals.push(...n);
        }
        const u=src.uvs?src.uvs[i*2]:side,v=src.uvs?src.uvs[i*2+1]:f;
        out.uvs.push(u,o.uvMode===2?distance*o.uvTilesPerUnit:o.uvMode===1?v+section:v);
      }
      const reverse=(axis!==2)!==!!o.flipFaces;
      for(let j=0;j<src.indices.length;j+=3){const [a,b,c]=src.indices.slice(j,j+3);out.indices.push(base+a,base+(reverse?c:b),base+(reverse?b:c));}
    }
    if(!mesh.normals)out.normals=oldNormals(out.positions,out.indices);
    out.tangents=computeTangents(out.positions,out.normals,out.uvs,out.indices);return out;
  }
  const curved=t=>({position:{x:Math.sin(t*2)*4,y:t*t,z:t*10},right:{x:Math.cos(t),y:0,z:-Math.sin(t)},up:{x:0,y:1,z:0},forward:{x:Math.sin(t),y:.1,z:Math.cos(t)}});
  for(const axis of [0,1,2])for(const uvMode of [0,1,2])for(const flipFaces of [false,true])
    for(const authored of [false,true])for(const physical of [false,true]){
      const src={...input,positions:input.positions.map((n,i)=>i%3===axis?input.positions[Math.floor(i/3)*3+2]:i%3===2?input.positions[Math.floor(i/3)*3+axis]:n),
        normals:authored?[.3,.8,.4,.3,.8,.4,.3,.8,.4,.3,.8,.4]:undefined};
      const o={...options,axis,uvMode,flipFaces,repeats:3,crossScale:1.7,depthScale:.6,start:.13,end:.84,
        repeatLayout:physical?1:0,tileLength:2.3};
      const expected=oldDeform(src,curved,o),actual=deformMesh(src,curved,o);
      assert.deepEqual(actual,expected);
      assert.deepEqual(deformMesh(src,curved,{...o,generateTangents:false}),{...expected,tangents:[]});
    }
  let calls=0;
  const dense={positions:[],indices:[],normals:[],uvs:[]};
  for(let i=0;i<128;i++)for(let j=0;j<64;j++){
    dense.positions.push(j*.01,0,i/127);dense.normals.push(0,1,0);dense.uvs.push(j/63,i/127);
    if(i&&j){const k=i*64+j;dense.indices.push(k-65,k-1,k,k-65,k,k-64);}
  }
  const large=deformMesh(dense,t=>{calls++;return curved(t);},{...options,generateTangents:false});
  assert.equal(calls,128);assert.equal(large.positions.length,8192*3);assert.equal(large.tangents.length,0);
  assert(large.positions.every(Number.isFinite)&&large.normals.every(Number.isFinite));
  console.log('DEFORM KERNEL PASS: 144 legacy parity cases; 8192 vertices, 128 exact frame evaluations, optional tangent pass skipped.');
  console.log('MESH DEFORM MATH PASS: deform, repeat, UV distance, crop, normals, invalid geometry.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
