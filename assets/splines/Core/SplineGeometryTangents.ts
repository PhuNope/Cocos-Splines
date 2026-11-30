/** Strict deterministic indexed tangent generation for normal-map baking.
 * Equal weight per incident triangle after normalization; not MikkTSpace.
 * Does not weld positional duplicates or modify mesh topology.
 */
import type {RoadGeometry} from './SplineRoadMath';
type V3=[number,number,number];
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:V3,b:V3):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const read=(s:ReadonlyArray<number>,i:number):V3=>[s[i*3],s[i*3+1],s[i*3+2]];
const norm=(v:V3,label:string):V3=>{
 const l=Math.hypot(...v);
 if(!Number.isFinite(l)||l<1e-12)throw Error('Degenerate '+label+' in vertex tangent generation.');
 return [v[0]/l,v[1]/l,v[2]/l];
};
function projected(t:V3,n:V3):V3{
 const d=dot(t,n);return norm([t[0]-n[0]*d,t[1]-n[1]*d,t[2]-n[2]*d],'projected tangent');
}
export function generateGraphTangents(g:Readonly<RoadGeometry>,domain:'source'|'destination'='destination'):number[]{
 if(domain!=='source'&&domain!=='destination')throw Error('Invalid tangent domain.');
 const uv=domain==='source'?(g.sourceUvs??g.uvs):g.uvs;
 const logical=domain==='source'?g.sourceVertexIds:undefined;
 const count=g.positions.length/3;
 if(!Number.isInteger(count)||count<3||count>65536||g.normals.length!==count*3||uv.length!==count*2||
    g.indices.length<3||g.indices.length>393216||g.indices.length%3||
    ![g.positions,g.normals,uv].every(a=>Array.isArray(a)&&Array.from(a).every(v=>finite(v)&&Math.abs(v)<=1e8))||
    !Array.isArray(g.indices)||Array.from(g.indices).some(i=>!Number.isInteger(i)||i<0||i>=count))
  throw Error('Invalid or oversized tangent geometry.');
 if(logical!==undefined&&(!Array.isArray(logical)||logical.length!==count||
    Array.from(logical).some(i=>!Number.isInteger(i)||i<0||i>=count)))
  throw Error('Invalid source vertex adjacency.');
 const canonical=new Int32Array(count);canonical.fill(-1);
 const owner=(i:number)=>logical?.[i]??i;
 const normals:V3[]=[];
 for(let i=0;i<count;i++){
  const k=owner(i),first=canonical[k];
  if(first<0)canonical[k]=i;
  else if([0,1,2].some(c=>g.positions[first*3+c]!==g.positions[i*3+c]||
     g.normals[first*3+c]!==g.normals[i*3+c])||
     uv[first*2]!==uv[i*2]||uv[first*2+1]!==uv[i*2+1])
   throw Error('Source vertex adjacency joins mismatched streams.');
  normals.push(norm(read(g.normals,i),'vertex normal'));
 }
 const sums=new Float64Array(count*3),signs=new Int8Array(count);
 for(let i=0;i<g.indices.length;i+=3){
  const a=g.indices[i],b=g.indices[i+1],c=g.indices[i+2];
  const e1=sub(read(g.positions,b),read(g.positions,a)),e2=sub(read(g.positions,c),read(g.positions,a));
  const area=Math.hypot(...cross(e1,e2)),scale=Math.hypot(...e1)*Math.hypot(...e2);
  if(!Number.isFinite(area)||scale<1e-24||area<=scale*1e-10)
   throw Error('Degenerate position triangle in vertex tangent generation.');
  const u1=uv[b*2]-uv[a*2],v1=uv[b*2+1]-uv[a*2+1],
        u2=uv[c*2]-uv[a*2],v2=uv[c*2+1]-uv[a*2+1];
  const det=u1*v2-v1*u2,uvScale=Math.hypot(u1,v1)*Math.hypot(u2,v2);
  if(!Number.isFinite(det)||uvScale<1e-24||Math.abs(det)<=uvScale*1e-10)
   throw Error('Degenerate UV triangle in vertex tangent generation.');
  const sign=Math.sign(det);
  const t=norm([sign*(e1[0]*v2-e2[0]*v1),sign*(e1[1]*v2-e2[1]*v1),sign*(e1[2]*v2-e2[2]*v1)],'UV tangent');
  const bt=norm([sign*(e2[0]*u1-e1[0]*u2),sign*(e2[1]*u1-e1[1]*u2),sign*(e2[2]*u1-e1[2]*u2)],'UV bitangent');
  for(const j of [a,b,c]){
   const k=owner(j),n=normals[j],p=projected(t,n),h=dot(cross(n,p),bt);
   if(!Number.isFinite(h)||Math.abs(h)<1e-8)throw Error('Ambiguous tangent handedness.');
   const hand=Math.sign(h);
   if(signs[k]&&signs[k]!==hand)throw Error('Mixed tangent handedness at shared vertex; split the UV seam.');
   signs[k]=hand;
   for(let q=0;q<3;q++)sums[k*3+q]+=p[q];
  }
 }
 const out:number[]=[];
 for(let i=0;i<count;i++){
  const k=owner(i);
  if(!signs[k])throw Error('Unreferenced vertex in tangent geometry.');
  const t=projected([sums[k*3],sums[k*3+1],sums[k*3+2]],normals[i]);
  out.push(t[0],t[1],t[2],signs[k]);
 }
 return out;
}

/** Validate detached, already generated tangents without recomputing adjacency.
 * Used when chunk topology differs from the full output topology.
 */
export function validateGraphTangents(g:Readonly<RoadGeometry>):number[]{
 const count=g.positions.length/3,t=g.tangents;
 if(!Number.isInteger(count)||count<3||count>65536||g.normals.length!==count*3||
    !Array.isArray(t)||t.length!==count*4||Array.from(t).some(v=>!finite(v)))
  throw Error('Invalid detached tangent stream.');
 for(let i=0;i<count;i++){
  const n=norm(read(g.normals,i),'vertex normal'),v:V3=[t[i*4],t[i*4+1],t[i*4+2]],w=t[i*4+3];
  if(Math.abs(Math.hypot(...v)-1)>1e-5||Math.abs(dot(n,v))>1e-5||(w!==1&&w!==-1))
   throw Error('Detached tangents must be unit, orthogonal and signed XYZW.');
 }
 return t;
}

/** Detached pair for normal-map atlas baking. Both streams are in the original
 * geometry UV convention (before any raster-only V reflection).
 * Quantize as the renderer's Float32 vertex buffer does.
 */
export function captureGraphNormalFrames(g:Readonly<RoadGeometry>):{sourceTangents:number[];tangents:number[]}{
 const tangents=generateGraphTangents(g,'destination').map(Math.fround);
 const sourceTangents=g.sourceUvs===undefined&&g.sourceVertexIds===undefined?tangents.slice():
     generateGraphTangents(g,'source').map(Math.fround);
 return {sourceTangents,tangents};
}
