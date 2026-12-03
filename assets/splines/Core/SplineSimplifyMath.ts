/** Non-destructive greedy Bezier Knot simplification.
 * Sampled mode preserves the historical greedy fit. Opt-in continuous
 * mode proves each proposed merge against its original source spans and
 * rechecks the complete reconstructed result before returning it.
 * Endpoints of open paths and the first anchor of closed paths are retained.
 */
import * as M from './SplineMath';
import type {ResampleResult} from './SplineResampleMath';
import {applyAffineLinear,snapshotAffineLinear,boundPiecewiseCubicDeviation} from './SplineCubicDeviation';
import type {AffineLinearMetric,CubicControls,CubicCorrespondencePiece,CubicDeviationOptions,PiecewiseDeviationBound} from './SplineCubicDeviation';
export interface SimplifyResult extends ResampleResult {
 /** Original evaluator-order indices for retained Knots. */
 sourceIndices:number[];
 /** Continuous-mode work counters; exhausted merge budget can retain extra knots. */
 continuousWork?:{mergeCandidates:number;mergeProofNodes:number;mergeWork:number;mergeBudgetExhausted:boolean;finalProofNodes:number};
}
export interface SimplifyOptions {
 tolerance:number;
 samplesPerCurve?:number;
 space?:'local'|'world';
 errorMode?:'sampled'|'continuous';
 /** Total work budget, including candidate correspondence and final proof. */
 continuousBudget?:CubicDeviationOptions;
  /** Required for continuous world mode; row-major shared affine linear part. */
 worldLinear?:AffineLinearMetric;
}
type Span={start:number;end:number;p0:M.V3;p1:M.V3;p2:M.V3;p3:M.V3;error:number};
const localMetric=(p:M.V3):M.V3=>p;
const vec=(x:number,y:number,z:number):M.V3=>({x,y,z});
const add=(a:M.V3,b:M.V3)=>vec(a.x+b.x,a.y+b.y,a.z+b.z);
const sub=(a:M.V3,b:M.V3)=>vec(a.x-b.x,a.y-b.y,a.z-b.z);
const finite=(p:M.V3)=>!!p&&[p.x,p.y,p.z].every(Number.isFinite);
export function simplifySpline(source:readonly M.KnotData[],closed:boolean,
 options:SimplifyOptions,metric:(p:M.V3)=>M.V3=localMetric):SimplifyResult {
 if(typeof closed!=='boolean'||!Array.isArray(source)||source.length<2||source.length>128||
    (closed&&source.length<3)||source.some(k=>!k||!finite(k.position)||
      !finite(k.tangentIn)||!finite(k.tangentOut)||!Number.isFinite(k.mode)))
   throw Error('Simplify requires 2–128 finite Knots (3 minimum for closed).');
 if(!options||!Number.isFinite(options.tolerance)||options.tolerance<.0001||
    options.tolerance>10000||typeof metric!=='function'||
    (options.space!==undefined&&!['local','world'].includes(options.space)))
   throw Error('Simplify requires a tolerance between 0.0001 and 10000 and Local/World metric.');
 if(options.errorMode!==undefined&&options.errorMode!=='sampled'&&options.errorMode!=='continuous')
   throw Error('Invalid Simplify error mode.');
 const continuous=options.errorMode==='continuous';
 if(continuous&&metric!==localMetric)
     throw Error('Continuous Simplify requires the built-in local metric or explicit affine world matrix; custom callback is unsupported.');
 if(options.worldLinear!==undefined&&(!continuous||options.space!=='world'))
     throw Error('Explicit affine world metric requires continuous world Simplify.');
 if(continuous&&options.space==='world'&&options.worldLinear===undefined)
     throw Error('Continuous Simplify requires the built-in local metric or explicit affine world matrix.');
 const worldLinear=options.worldLinear===undefined?undefined:snapshotAffineLinear(options.worldLinear);
 if(worldLinear)metric=p=>applyAffineLinear(worldLinear,p);
 if(!continuous&&options.continuousBudget!==undefined)throw Error('Continuous budget requires continuous Simplify mode.');
 const maxNodes=options.continuousBudget?.maxNodes??65535,maxDepth=options.continuousBudget?.maxDepth??16;
 if(continuous&&(!Number.isInteger(maxNodes)||maxNodes<1||maxNodes>65535||
    !Number.isInteger(maxDepth)||maxDepth<0||maxDepth>24))throw Error('Invalid continuous Simplify budget.');
 const steps=Math.max(32,Math.min(256,Math.floor(options.samplesPerCurve??64)));
 if(steps*(closed?source.length:source.length-1)>65536)
   throw Error('Simplify exceeds arc sample budget.');
 const original=M.resolvedKnots(source.slice(),closed);
 const lut=M.buildArcLUT(source.slice(),closed,steps,metric);
 const length=lut.total;
 if(!Number.isFinite(length)||length<=1e-6)throw Error('Cannot simplify zero-length spline.');
 const n=original.length,segments=closed?n:n-1;
 const at=(distance:number)=>M.sampleDistance(lut,Math.max(0,Math.min(length,
   distance>length?distance-length:distance))).position;
 const dist=(index:number)=>continuous?lut.lengths[index*lut.steps]:M.distanceAtParameter(lut,index/segments);
 const startDistance=(index:number)=>dist(index);
 const spanEnd=(s:number,e:number)=>e<=s?dist(e)+length:dist(e);
 const endIndex=(s:Span)=>s.end===0?segments:s.end;
 const spanSegments=(s:Span)=>endIndex(s)-s.start;
 const sourceControls=continuous?Array.from({length:segments},(_,i)=>M.segment(original,i,closed)):[];
 // Pair untouched cubics at identical parameter; only merged spans use
 // piecewise chord-distance correspondence. Retain zero-distance cells.
 function pairsFor(s:Span,sourceOffset:number,targetIndex:number):CubicCorrespondencePiece[]{
   const end=endIndex(s);
   if(end===s.start+1)return [{source:{segment:s.start-sourceOffset,from:0,to:1},target:{segment:targetIndex,from:0,to:1}}];
   const startCell=s.start*lut.steps,endCell=end*lut.steps;
   const d0=lut.lengths[startCell],d1=lut.lengths[endCell];
   if(!(d1>d0))throw Error('Degenerate continuous Simplify merge span.');
   const pieces:CubicCorrespondencePiece[]=[];
   let from=0;
   for(let i=startCell;i<endCell;i++){
     const to=i+1===endCell?1:Math.max(from,Math.min(1,(lut.lengths[i+1]-d0)/(d1-d0)));
     pieces.push({source:{segment:Math.floor(i/lut.steps)-sourceOffset,from:(i%lut.steps)/lut.steps,to:(i%lut.steps+1)/lut.steps},
       target:{segment:targetIndex,from,to}});
     from=to;
   }
   return pieces;
 }
 const reconstructed=(s:Span):CubicControls=>[s.p0,add(s.p0,sub(s.p1,s.p0)),add(s.p3,sub(s.p2,s.p3)),s.p3];
 const cache=new Map<string,Span|null>();
 const mergeLimit=Math.floor(maxNodes/2);
 let mergeCandidates=0,mergeProofNodes=0,mergeWork=0,mergeBudgetExhausted=false;
 function proveMerge(s:Span):boolean{
   const cells=spanSegments(s)*lut.steps;
   // Charge at least the correspondence size, even if a witness is found
   // immediately. Reserve half of the total budget for final verification.
   if(cells>mergeLimit-mergeWork){mergeBudgetExhausted=true;return false;}
   const pieces=pairsFor(s,s.start,0);
   const proof=boundPiecewiseCubicDeviation(sourceControls.slice(s.start,endIndex(s)),[reconstructed(s)],pieces,
     options.tolerance,{maxDepth,maxNodes:mergeLimit-mergeWork,worldLinear});
   mergeProofNodes+=proof.visited;
   mergeWork+=Math.max(cells,proof.visited);
   if(proof.status==='unresolved'&&proof.reason==='budget')mergeBudgetExhausted=true;
   return proof.status==='within';
 }
 const initial=(i:number):Span=>{
   const [p0,p1,p2,p3]=M.segment(original,i,closed);
   return {start:i,end:(i+1)%n,p0,p1,p2,p3,error:0};
 };
 let spans:Span[]=Array.from({length:segments},(_,i)=>initial(i));
 function fitted(start:number,end:number):Span{
   const d0=startDistance(start),d1=spanEnd(start,end);
   if(!(d1>d0+1e-9))throw Error('Degenerate merge span.');
   const p0=original[start].position,p3=original[end].position;
   let aa=0,ab=0,bb=0;const va=vec(0,0,0),vb=vec(0,0,0);
   for(let i=1;i<32;i++){
     const u=i/32,v=1-u,a=3*v*v*u,b=3*v*u*u;
     const target=at(d0+(d1-d0)*u),w0=v*v*v,w3=u*u*u;
     const r=vec(target.x-w0*p0.x-w3*p3.x,
       target.y-w0*p0.y-w3*p3.y,target.z-w0*p0.z-w3*p3.z);
     aa+=a*a;ab+=a*b;bb+=b*b;
     va.x+=a*r.x;va.y+=a*r.y;va.z+=a*r.z;
     vb.x+=b*r.x;vb.y+=b*r.y;vb.z+=b*r.z;
   }
   const determinant=aa*bb-ab*ab;
   if(!(determinant>1e-12))throw Error('Singular simplify fit.');
   const p1=vec((va.x*bb-vb.x*ab)/determinant,(va.y*bb-vb.y*ab)/determinant,
     (va.z*bb-vb.z*ab)/determinant);
   const p2=vec((vb.x*aa-va.x*ab)/determinant,(vb.y*aa-va.y*ab)/determinant,
     (vb.z*aa-va.z*ab)/determinant);
   if(!finite(p1)||!finite(p2))throw Error('Non-finite simplify controls.');
   let error=0;
   for(let j=0;j<=64;j++){
     const u=j/64;
     const expected=metric(at(d0+(d1-d0)*u));
     const candidate=metric(M.bezier(p0,p1,p2,p3,u));
     if(!finite(expected)||!finite(candidate))throw Error('Invalid simplify metric.');
     error=Math.max(error,M.distance(expected,candidate));
   }
   return {start,end,p0,p1,p2,p3,error};
 }
 const minimum=closed?3:2;
 while(spans.length>minimum-(closed?0:1)){
   let best=-1,bestSpan:Span|null=null;
   // Removing a node joins its previous and next cubic. For closed curves,
   // index 0 remains the anchor, keeping hierarchy order stable.
   for(let i=1;i<(closed?spans.length:spans.length);i++){
     if(!closed&&i===spans.length)continue;
     const prev=spans[i-1],next=spans[i%spans.length];
     if(!closed&&i>=spans.length)continue;
     if(closed&&next.end===0&&spans.length<=3)continue;
     try{
       let merged:Span|null;
       if(continuous){
         const key=prev.start+':'+next.end;
         if(cache.has(key))merged=cache.get(key)!;
         else{
           // Charge failed fits as well; do not retry identical candidates.
           const cells=((next.end===0?segments:next.end)-prev.start)*lut.steps;
           if(cells>mergeLimit-mergeWork){mergeBudgetExhausted=true;continue;}
           mergeCandidates++;
           try{
             const candidate=fitted(prev.start,next.end);
             if(candidate.error>options.tolerance){mergeWork+=cells;merged=null;}
             else merged=proveMerge(candidate)?candidate:null;
           }catch(_){mergeWork+=cells;merged=null;}
           cache.set(key,merged);
         }
       }else merged=fitted(prev.start,next.end);
       if(merged&&merged.error<=options.tolerance &&
          (!bestSpan||merged.error<bestSpan.error)){
          bestSpan=merged;best=i;
       }
     }catch(_){/* Invalid merge: leave original topology untouched. */}
   }
   if(best<0||!bestSpan)break;
   spans.splice(best-1,2,bestSpan);
 }
 const ids=spans.map(s=>s.start);
 if(!closed)ids.push(spans[spans.length-1].end);
 const knots:M.KnotData[]=ids.map((id,i)=>{
   const prev=closed?spans[(i-1+spans.length)%spans.length]:(i?spans[i-1]:null);
   const next=spans[i]||null;
   return {position:vec(original[id].position.x,original[id].position.y,original[id].position.z),
     tangentIn:prev?sub(prev.p2,prev.p3):vec(0,0,0),
     tangentOut:next?sub(next.p1,next.p0):vec(0,0,0),
     mode:4,tension:1/3};
 });
 let continuousBound:PiecewiseDeviationBound|undefined;
 let continuousWork:SimplifyResult['continuousWork'];
 if(continuous){
   const pieces:CubicCorrespondencePiece[]=[];
   for(let i=0;i<spans.length;i++)for(const piece of pairsFor(spans[i],0,i))pieces.push(piece);
   if(pieces.length>maxNodes-mergeWork)throw Error('Continuous Simplify deviation unresolved (final correspondence budget); tolerance not proved.');
   const finalControls=Array.from({length:spans.length},(_,i)=>M.segment(knots,i,closed));
   continuousBound=boundPiecewiseCubicDeviation(sourceControls,finalControls,pieces,options.tolerance,
     {closed,maxDepth,maxNodes:maxNodes-mergeWork,worldLinear});
   if(continuousBound.status!=='within')throw Error('Continuous Simplify deviation '+continuousBound.status+
     ' ('+continuousBound.reason+'); tolerance not proved.');
   continuousWork={mergeCandidates,mergeProofNodes,mergeWork,mergeBudgetExhausted,finalProofNodes:continuousBound.visited};
 }
 return {knots,sourceIndices:ids,count:knots.length,closed,sourceLength:length,
   actualSpacing:length/spans.length,
   estimatedMaxError:Math.max(0,...spans.map(s=>s.error)),
   testSamples:spans.length*65,...(continuousBound?{continuousBound,continuousWork}:{})};
}
