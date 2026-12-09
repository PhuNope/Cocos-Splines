/** Conservative continuous deviation for two cubic Beziers paired at the
 * same parameter. Coordinates are already in a common metric space.
 * The convex hull of the difference cubic bounds the distance everywhere;
 * subdivision tightens the bound. Outward IEEE-754 intervals cover arithmetic
 * on the supplied binary64 controls and optional shared affine linear map,
 * not errors in obtaining those controls or the engine transform.
 * No claim about a closest-point distance or an unpaired piecewise spline.
 */
import * as M from './SplineMath';
import type {ArcLUT,V3} from './SplineMath';
import {primitiveEnclosure,type ProximityPrimitive} from './SplineProximityShapes';
import type {FrozenFrameSweepPiece} from './SplineProximity';
export type CubicControls=readonly [V3,V3,V3,V3];
/** Row-major linear part of a shared affine map. Translation cancels. */
export type AffineLinearMetric=readonly [number,number,number,number,number,number,number,number,number];
export interface CubicDeviationOptions {maxDepth?:number;maxNodes?:number}
export interface CubicMetricOptions extends CubicDeviationOptions {worldLinear?:AffineLinearMetric}
export function snapshotAffineLinear(value:AffineLinearMetric):AffineLinearMetric {
    if(!Array.isArray(value)||value.length!==9)throw Error('Invalid affine world linear metric.');
    const copy=Array.from(value);
    if(!copy.every(Number.isFinite))throw Error('Invalid affine world linear metric.');
    return Object.freeze(copy) as unknown as AffineLinearMetric;
}
/** Approximate metric for chord LUT/fitting diagnostics, not proof arithmetic. */
export function applyAffineLinear(m:AffineLinearMetric,p:V3):V3 {
    return {x:m[0]*p.x+m[1]*p.y+m[2]*p.z,
        y:m[3]*p.x+m[4]*p.y+m[5]*p.z,z:m[6]*p.x+m[7]*p.y+m[8]*p.z};
}
export interface CubicDeviationBound {
    status:'within'|'exceeds'|'unresolved';
    upperSquared:number|null;
    lowerSquared:number;
    visited:number;
    reason:'proved'|'witness'|'budget'|'numeric-range';
    /** Dyadic parameter of a certified violating point; only present on exceeds.
     * For a piecewise result this is relative to witnessPiece, not the whole path. */
    witnessParameter?:number;
}
type Interval=readonly [number,number];
type IPoint=readonly [Interval,Interval,Interval];
type ICubic=readonly [IPoint,IPoint,IPoint,IPoint];
const axes=['x','y','z'] as const;
// Adjacent binary64 values via two unsigned words, avoiding BigInt runtime requirements.
const bits=new DataView(new ArrayBuffer(8));
function up(x:number):number {
    if(x===Infinity||Number.isNaN(x))return x;
    if(x===0)return Number.MIN_VALUE;
    bits.setFloat64(0,x);
    let hi=bits.getUint32(0),lo=bits.getUint32(4);
    if(x>0){lo=(lo+1)>>>0;if(lo===0)hi=(hi+1)>>>0;}
    else{if(lo===0)hi=(hi-1)>>>0;lo=(lo-1)>>>0;}
    bits.setUint32(0,hi);bits.setUint32(4,lo);
    return bits.getFloat64(0);
}
const down=(x:number):number=>-up(-x);
function difference(a:number,b:number):Interval {
    if(a===b)return [0,0];
    const d=a-b;return [down(d),up(d)];
}
function squared(p:IPoint,upper:boolean):number {
    let sum=0;
    for(const [lo,hi] of p){
        const m=upper?Math.max(Math.abs(lo),Math.abs(hi)):lo>0?lo:hi<0?-hi:0;
        if(m===0)continue;
        const term=upper?up(m*m):Math.max(0,down(m*m));
        sum=upper?up(sum+term):Math.max(0,down(sum+term));
    }
    return sum;
}
const hull=(c:ICubic):number=>Math.max(squared(c[0],true),squared(c[1],true),squared(c[2],true),squared(c[3],true));
const finiteCubic=(c:CubicControls):boolean=>Array.isArray(c)&&c.length===4&&Array.from(c).every(p=>!!p&&axes.every(k=>Number.isFinite(p[k])));
export function boundPairedCubicDeviation(a:CubicControls,b:CubicControls,tolerance:number,options:CubicMetricOptions={}):CubicDeviationBound {
    const {maxDepth,maxNodes}=validatedBudget(tolerance,options);
    if(!finiteCubic(a)||!finiteCubic(b))throw Error('Invalid cubic deviation controls.');
    const initial=a.map((p,i)=>axes.map(k=>difference(p[k],b[i][k])) as unknown as IPoint) as unknown as ICubic;
    const matrix=options.worldLinear===undefined?undefined:snapshotAffineLinear(options.worldLinear);
    return boundDifference(matrix?transformDifference(initial,matrix):initial,tolerance,maxDepth,maxNodes);
}
function validatedBudget(tolerance:number,options:CubicDeviationOptions) {
    const maxDepth=options.maxDepth??16,maxNodes=options.maxNodes??8191;
    if(!Number.isFinite(tolerance)||tolerance<=0||
        !Number.isInteger(maxDepth)||maxDepth<0||maxDepth>24||
        !Number.isInteger(maxNodes)||maxNodes<1||maxNodes>65535)
        throw Error('Invalid cubic deviation tolerance or subdivision budget.');
    return {maxDepth,maxNodes};
}
// Apply the shared linear map to the DIFFERENCE cubic, not to two rounded
// world-space points. Translation cancels exactly, even at huge offsets.
// Enclose every signed product and sum; overflow/NaN fail closed in hull.
function signedScale(a:Interval,k:number):Interval {
    if(k===0||a[0]===0&&a[1]===0)return [0,0];
    if(k===1)return a;
    if(k===-1)return [-a[1],-a[0]];
    return k>0?[down(a[0]*k),up(a[1]*k)]:[down(a[1]*k),up(a[0]*k)];
}
function plus(a:Interval,b:Interval):Interval {
    if(a[0]===0&&a[1]===0)return b;
    if(b[0]===0&&b[1]===0)return a;
    return [down(a[0]+b[0]),up(a[1]+b[1])];
}
function transformDifference(c:ICubic,m:AffineLinearMetric):ICubic {
    return c.map(p=>[0,3,6].map(i=>plus(plus(signedScale(p[0],m[i]),
        signedScale(p[1],m[i+1])),signedScale(p[2],m[i+2]))) as unknown as IPoint) as unknown as ICubic;
}
// One depth-first workspace holds at most maxDepth+1 pending cubics.
 // Each cubic is 24 binary64 numbers (4 points × 3 intervals × 2 ends).
 // A root that needs no subdivision never allocates the typed arrays.
type SubdivisionStorage={controls:Float64Array;depth:Uint8Array;from:Float64Array;to:Float64Array};
type SubdivisionWorkspace={storage?:SubdivisionStorage};
const stride=24;
function subdivisionStorage(workspace:SubdivisionWorkspace,maxDepth:number):SubdivisionStorage {
    const slots=maxDepth+1;
    if(!workspace.storage||workspace.storage.depth.length<slots)
        workspace.storage={controls:new Float64Array(slots*stride),depth:new Uint8Array(slots),
            from:new Float64Array(slots),to:new Float64Array(slots)};
    return workspace.storage;
}
function middleLo(a:number,b:number,c:number,d:number):number {
    return a===0&&b===0&&c===0&&d===0?0:down(down(a*.5)+down(c*.5));
}
function middleHi(a:number,b:number,c:number,d:number):number {
    return a===0&&b===0&&c===0&&d===0?0:up(up(b*.5)+up(d*.5));
}
function writeRoot(storage:SubdivisionStorage,c:ICubic):void {
    for(let i=0;i<4;i++)for(let j=0;j<3;j++){
        const offset=i*6+j*2;
        storage.controls[offset]=c[i][j][0];storage.controls[offset+1]=c[i][j][1];
    }
    storage.depth[0]=0;storage.from[0]=0;storage.to[0]=1;
}
// Overwrite parent slot with right child, push left child into next slot.
// All original values for one axis are loaded before either child is written.
function splitSlot(storage:SubdivisionStorage,slot:number):void {
    const data=storage.controls,r=slot*stride,l=r+stride;
    for(let j=0;j<6;j+=2){
        const p=data[r+j],P=data[r+j+1],q=data[r+6+j],Q=data[r+7+j],
            s=data[r+12+j],S=data[r+13+j],t=data[r+18+j],T=data[r+19+j];
        const a=middleLo(p,P,q,Q),A=middleHi(p,P,q,Q),
            b=middleLo(q,Q,s,S),B=middleHi(q,Q,s,S),
            c=middleLo(s,S,t,T),C=middleHi(s,S,t,T);
        const d=middleLo(a,A,b,B),D=middleHi(a,A,b,B),
            e=middleLo(b,B,c,C),E=middleHi(b,B,c,C);
        const f=middleLo(d,D,e,E),F=middleHi(d,D,e,E);
        data[l+j]=p;data[l+j+1]=P;data[l+6+j]=a;data[l+7+j]=A;
        data[l+12+j]=d;data[l+13+j]=D;data[l+18+j]=f;data[l+19+j]=F;
        data[r+j]=f;data[r+j+1]=F;data[r+6+j]=e;data[r+7+j]=E;
        data[r+12+j]=c;data[r+13+j]=C;data[r+18+j]=t;data[r+19+j]=T;
    }
    const from=storage.from[slot],to=storage.to[slot],mid=(from+to)*.5,depth=storage.depth[slot]+1;
    storage.depth[slot]=depth;storage.from[slot]=mid;storage.to[slot]=to;
    storage.depth[slot+1]=depth;storage.from[slot+1]=from;storage.to[slot+1]=mid;
}
function flatSquared(data:Float64Array,offset:number,upper:boolean):number {
    let sum=0;
    for(let j=offset;j<offset+6;j+=2){
        const lo=data[j],hi=data[j+1];
        const m=upper?Math.max(Math.abs(lo),Math.abs(hi)):lo>0?lo:hi<0?-hi:0;
        if(m===0)continue;
        const term=upper?up(m*m):Math.max(0,down(m*m));
        sum=upper?up(sum+term):Math.max(0,down(sum+term));
    }
    return sum;
}
function flatHull(data:Float64Array,offset:number):number {
    return Math.max(flatSquared(data,offset,true),flatSquared(data,offset+6,true),
        flatSquared(data,offset+12,true),flatSquared(data,offset+18,true));
}
function boundDifference(initial:ICubic,tolerance:number,maxDepth:number,maxNodes:number,workspace?:SubdivisionWorkspace):CubicDeviationBound {
    const rootUpper=hull(initial),threshold=tolerance*tolerance;
    let visited=0,lower=0,acceptedUpper=0;
    const result=(status:CubicDeviationBound['status'],reason:CubicDeviationBound['reason'],upper=rootUpper):CubicDeviationBound=>
        ({status,reason,upperSquared:Number.isFinite(upper)?upper:null,lowerSquared:lower,visited});
    if(!Number.isFinite(rootUpper)||!Number.isFinite(threshold)||threshold===0)
        return result('unresolved','numeric-range');
    const thresholdLo=Math.max(0,down(threshold)),thresholdHi=up(threshold);
    // Same root visit, witness tie-break and arithmetic as the nested DFS.
    visited=1;
    const startLower=squared(initial[0],false),endLower=squared(initial[3],false);
    lower=Math.max(lower,startLower,endLower);
    if(lower>thresholdHi)return {...result('exceeds','witness'),witnessParameter:startLower>=endLower?0:1};
    if(rootUpper<=thresholdLo)return result('within','proved',rootUpper);
    if(maxDepth===0||maxNodes===1)return result('unresolved','budget');
    const storage=subdivisionStorage(workspace??{},maxDepth),data=storage.controls;
    writeRoot(storage,initial);splitSlot(storage,0);
    let top=2,incomplete=false;
    while(top>0){
        if(visited>=maxNodes)return result('unresolved','budget');
        const slot=--top,offset=slot*stride,depth=storage.depth[slot];
        visited++;
        const start=flatSquared(data,offset,false),end=flatSquared(data,offset+18,false);
        lower=Math.max(lower,start,end);
        if(lower>thresholdHi)return {...result('exceeds','witness'),
            witnessParameter:start>=end?storage.from[slot]:storage.to[slot]};
        const upper=flatHull(data,offset);
        if(!Number.isFinite(upper))return result('unresolved','numeric-range');
        if(upper<=thresholdLo){acceptedUpper=Math.max(acceptedUpper,upper);continue;}
        if(depth===maxDepth){incomplete=true;continue;}
        splitSlot(storage,slot);top+=2;
    }
    return incomplete?result('unresolved','budget'):result('within','proved',acceptedUpper);
}

/** Explicit monotone pairing of two complete piecewise cubic paths.
 * Each piece linearly maps a shared t in [0,1] into both local ranges.
 * The caller supplies correspondence; this is NOT an arc-length solver.
 */
export interface CubicRange {segment:number;from:number;to:number}
export interface CubicCorrespondencePiece {source:CubicRange;target:CubicRange}
export interface PiecewiseDeviationOptions extends CubicMetricOptions {closed?:boolean}
export interface PiecewiseDeviationBound extends CubicDeviationBound {
    pieces:number;
    examinedPieces:number;
    witnessPiece:number|null;
}
const exactCubic=(c:CubicControls):ICubic=>c.map(p=>axes.map(k=>[p[k],p[k]]) as unknown as IPoint) as unknown as ICubic;
// Nonnegative interval scaling, including intervals straddling zero.
// Keep exact 0/1 cases to avoid artificial drift on original endpoints.
function scaleInterval(a:Interval,w:Interval):Interval {
    if(w[0]===0&&w[1]===0||a[0]===0&&a[1]===0)return [0,0];
    if(w[0]===1&&w[1]===1)return a;
    const lo=a[0]>=0?a[0]*w[0]:a[0]*w[1];
    const hi=a[1]<=0?a[1]*w[0]:a[1]*w[1];
    return [down(lo),up(hi)];
}
function intervalLerp(a:Interval,b:Interval,t:number):Interval {
    if(t===0)return a;
    if(t===1)return b;
    const w=1-t;
    const x=scaleInterval(a,[Math.max(0,down(w)),Math.min(1,up(w))]);
    const y=scaleInterval(b,[t,t]);
    return [down(x[0]+y[0]),up(x[1]+y[1])];
}
const lerpPoint=(a:IPoint,b:IPoint,t:number):IPoint=>[
    intervalLerp(a[0],b[0],t),intervalLerp(a[1],b[1],t),intervalLerp(a[2],b[2],t)];
// Cubic blossom gives restricted Bezier controls without dividing by
// (1-from), including zero-length ranges and endpoints near 1.
function restrict(c:CubicControls,from:number,to:number):ICubic {
    const x=exactCubic(c);
    if(from===0&&to===1)return x;
    // Share the exact same ordered blossom intermediates; never commute
    // parameters or reassociate interval operations (outward rounding).
    // IPoint/Interval are readonly and all consumers only read them.
    const p=lerpPoint(x[0],x[1],from),q=lerpPoint(x[1],x[2],from),r=lerpPoint(x[2],x[3],from);
    const a=lerpPoint(p,q,from),b=lerpPoint(q,r,from);
    const first=lerpPoint(a,b,from);
    if(from===to)return [first,first,first,first];
    const second=lerpPoint(a,b,to);
    const third=lerpPoint(lerpPoint(p,q,to),lerpPoint(q,r,to),to);
    const u=lerpPoint(x[0],x[1],to),v=lerpPoint(x[1],x[2],to),w=lerpPoint(x[2],x[3],to);
    const last=lerpPoint(lerpPoint(u,v,to),lerpPoint(v,w,to),to);
    return [first,second,third,last];
}
function intervalDifference(a:Interval,b:Interval):Interval {
    if(a[0]===a[1]&&b[0]===b[1])return difference(a[0],b[0]);
    return [down(a[0]-b[1]),up(a[1]-b[0])];
}
const samePoint=(a:V3,b:V3)=>axes.every(k=>a[k]===b[k]);
function validatePath(path:readonly CubicControls[],closed:boolean):void {
    if(!Array.isArray(path)||path.length<1||path.length>512||!Array.from(path).every(finiteCubic))
        throw Error('Invalid piecewise cubic path.');
    for(let i=1;i<path.length;i++)if(!samePoint(path[i-1][3],path[i][0]))throw Error('Disconnected cubic path.');
    if(closed&&!samePoint(path[path.length-1][3],path[0][0]))throw Error('Open seam in closed cubic path.');
}
function validateCoverage(pieces:readonly CubicCorrespondencePiece[],side:'source'|'target',count:number):void {
    let segment=0,end=0;
    for(const piece of pieces){
        const r=piece?.[side];
        if(!r||!Number.isInteger(r.segment)||r.segment<0||r.segment>=count||
            !Number.isFinite(r.from)||!Number.isFinite(r.to)||r.from<0||r.to>1||r.from>r.to)
            throw Error('Invalid cubic correspondence range.');
        if(r.segment===segment+1&&end===1&&r.from===0){segment++;end=0;}
        if(r.segment!==segment||r.from!==end)throw Error('Cubic correspondence gap, overlap or reversal.');
        end=r.to;
    }
    if(segment!==count-1||end!==1)throw Error('Incomplete cubic correspondence coverage.');
}
export interface PiecewiseProofCacheStats {
    sourceHits:number;sourceMisses:number;proofHits:number;proofMisses:number;computedNodes:number;
    sourceEntries:number;proofEntries:number;capacity:number;
}
type ProofCache={capacity:number;source:Map<string,ICubic>;proof:Map<string,CubicDeviationBound>;
    stats:PiecewiseProofCacheStats};
const numberKey=(n:number)=>Object.is(n,-0)?'-0':String(n);
const controlsKey=(c:CubicControls)=>c.map(p=>axes.map(k=>numberKey(p[k])).join(',')).join(';');
const rangeKey=(r:CubicRange)=>numberKey(r.from)+':'+numberKey(r.to);
function cachePut<T>(map:Map<string,T>,key:string,value:T,capacity:number):void {
    if(map.size<capacity)map.set(key,value);
}
/** Optional per-target-span cache eligibility. Validate sparse arrays too;
 * masks are advisory only and never change correspondence/proof coverage. */
function validateSpanCacheMask(mask:readonly boolean[]|undefined,count:number):void{
    if(mask!==undefined&&(!Array.isArray(mask)||mask.length!==count||
        !Array.from(mask).every(value=>typeof value==='boolean')))
        throw Error('Invalid target span cache eligibility mask.');
}
/** A bounded per-operation session, with immutable source snapshot and
 * fixed tolerance, depth, closed flag and metric. No caller-supplied
 * cache entries. Logical visited counts and budgets remain identical
 * to the uncached verifier, including budget-limited calls. */
export function createPiecewiseDeviationSession(source:readonly CubicControls[],tolerance:number,
    options:PiecewiseDeviationOptions={},capacity=4096,deferFirst=false){
    if(typeof deferFirst!=='boolean')throw Error('Invalid proof cache admission.');
    if(!Number.isInteger(capacity)||capacity<0||capacity>16384)throw Error('Invalid piecewise proof cache capacity.');
    const {maxDepth,maxNodes}=validatedBudget(tolerance,options);
    if(options.closed!==undefined&&typeof options.closed!=='boolean')throw Error('Invalid closed correspondence flag.');
    const closed=options.closed===true,matrix=options.worldLinear===undefined?undefined:snapshotAffineLinear(options.worldLinear);
    validatePath(source,closed);
    const snapshot=source.map(c=>c.map(p=>({x:p.x,y:p.y,z:p.z})) as unknown as CubicControls);
    const cache:ProofCache={capacity:deferFirst?0:capacity,source:new Map(),proof:new Map(),
        stats:{sourceHits:0,sourceMisses:0,proofHits:0,proofMisses:0,computedNodes:0,sourceEntries:0,proofEntries:0,capacity}};
    return {
        bound(target:readonly CubicControls[],pieces:readonly CubicCorrespondencePiece[],budget=maxNodes,allowCache=true,spanCacheMask?:readonly boolean[]):PiecewiseDeviationBound {
            if(typeof allowCache!=='boolean')throw Error('Invalid proof cache eligibility.');
            // Suspend both lookup and admission for a non-reusable candidate,
            // but preserve previously admitted entries and logical counters.
            const previousCapacity=cache.capacity;
            if(!allowCache)cache.capacity=0;
            try{
                const result=boundPiecewiseImpl(snapshot,target,pieces,tolerance,{closed,worldLinear:matrix,maxDepth,maxNodes:budget},cache,spanCacheMask);
                // A second valid invocation is the first opportunity to admit
                // entries in deferred mode. No first-call keys retained.
                cache.capacity=capacity;
                return result;
            }catch(error){
                cache.capacity=previousCapacity;
                throw error;
            }
        },
        stats():PiecewiseProofCacheStats {
            return {...cache.stats,sourceEntries:cache.source.size,proofEntries:cache.proof.size};
        }
    };
}
export function boundPiecewiseCubicDeviation(source:readonly CubicControls[],target:readonly CubicControls[],
    pieces:readonly CubicCorrespondencePiece[],tolerance:number,options:PiecewiseDeviationOptions={}):PiecewiseDeviationBound {
    return boundPiecewiseImpl(source,target,pieces,tolerance,options);
}
function boundPiecewiseImpl(source:readonly CubicControls[],target:readonly CubicControls[],
    pieces:readonly CubicCorrespondencePiece[],tolerance:number,options:PiecewiseDeviationOptions,cache?:ProofCache,spanCacheMask?:readonly boolean[]):PiecewiseDeviationBound {
    const {maxDepth,maxNodes}=validatedBudget(tolerance,options);
    const matrix=options.worldLinear===undefined?undefined:snapshotAffineLinear(options.worldLinear);
    if(options.closed!==undefined&&typeof options.closed!=='boolean')throw Error('Invalid closed correspondence flag.');
    validatePath(source,options.closed===true);validatePath(target,options.closed===true);
    validateSpanCacheMask(spanCacheMask,target.length);
    if(!Array.isArray(pieces)||pieces.length<1||pieces.length>65536)throw Error('Invalid cubic correspondence piece count.');
    validateCoverage(pieces,'source',source.length);validateCoverage(pieces,'target',target.length);
    if(pieces.some(p=>p.source.from===p.source.to&&p.target.from===p.target.to))
        throw Error('Cubic correspondence piece has no parameter progress.');
    let visited=0,examinedPieces=0,lowerSquared=0,upperSquared=0;
    const result=(status:CubicDeviationBound['status'],reason:CubicDeviationBound['reason'],witnessPiece:number|null=null):PiecewiseDeviationBound=>
        ({status,reason,visited,lowerSquared,upperSquared:status==='within'?upperSquared:null,
            pieces:pieces.length,examinedPieces,witnessPiece});
    let unresolved:CubicDeviationBound['reason']|null=null;
    const targetKeys=cache&&cache.capacity>0?target.map((c,i)=>!spanCacheMask||spanCacheMask[i]?controlsKey(c):undefined):undefined;
    const workspace:SubdivisionWorkspace={};
    for(let i=0;i<pieces.length;i++){
        if(visited>=maxNodes)return result('unresolved','budget');
        const {source:a,target:b}=pieces[i];
        const targetKey=targetKeys?.[b.segment],eligible=targetKey!==undefined;
        const sourceKey=eligible?a.segment+':'+rangeKey(a):'';
        const proofKey=eligible?sourceKey+'|'+targetKey+'|'+rangeKey(b):'';
        const hit=eligible?cache!.proof.get(proofKey):undefined;
        let bound:CubicDeviationBound;
        if(hit&&hit.visited<=maxNodes-visited){
            // Charge logical visits even on a hit; preserve proof order and
            // exact uncached output rather than expanding the work budget.
            cache!.stats.proofHits++;bound=hit;
        }else{
            if(cache)cache.stats.proofMisses++;
            let x=eligible?cache!.source.get(sourceKey):undefined;
            if(x)cache!.stats.sourceHits++;
            else{
                if(cache)cache.stats.sourceMisses++;
                x=restrict(source[a.segment],a.from,a.to);
                if(eligible)cachePut(cache!.source,sourceKey,x,cache!.capacity);
            }
            const y=restrict(target[b.segment],b.from,b.to);
            const delta=x.map((p,k)=>p.map((v,j)=>intervalDifference(v,y[k][j])) as unknown as IPoint) as unknown as ICubic;
            bound=boundDifference(matrix?transformDifference(delta,matrix):delta,tolerance,maxDepth,maxNodes-visited,workspace);
            if(cache)cache.stats.computedNodes+=bound.visited;
            // Incomplete/budget-specific results cannot be replayed.
            if(eligible&&bound.status!=='unresolved')cachePut(cache!.proof,proofKey,bound,cache!.capacity);
        }
        visited+=bound.visited;examinedPieces++;
        lowerSquared=Math.max(lowerSquared,bound.lowerSquared);
        if(bound.status==='exceeds')return {...result('exceeds','witness',i),witnessParameter:bound.witnessParameter};
        if(bound.status==='unresolved')unresolved=bound.reason;
        else upperSquared=Math.max(upperSquared,bound.upperSquared!);
    }
    return unresolved?result('unresolved',unresolved):result('within','proved');
}

/** Distance-domain correspondence for a uniform source ArcLUT and target
 * cubic fit spans. Each side is monotone in its own local parameter.
 * Distance values are approximate chord lengths, not exact arc lengths.
 * The proof applies to the resulting represented ranges, not an ideal
 * equal-arc parameterization. Zero-distance cells are never discarded.
 */
export interface ArcCorrespondence {
    pieces:CubicCorrespondencePiece[];
    sourceSegments:number;
    targetSegments:number;
    closed:boolean;
    sourceZeroCells:number;
    targetZeroSpans:number;
}
type DistanceCell={segment:number;from:number;to:number;start:number;end:number};
const maxCorrespondencePieces=65536;
function validateArcSource(lut:ArcLUT):number {
    if(!lut||typeof lut.closed!=='boolean'||!Number.isInteger(lut.segments)||lut.segments<1||lut.segments>512||
        !Number.isInteger(lut.steps)||lut.steps<4||lut.steps>256||
        !Number.isFinite(lut.total)||lut.total<=0||
        !Array.isArray(lut.ts)||!Array.isArray(lut.lengths))
        throw Error('Invalid source arc correspondence LUT.');
    const n=lut.segments*lut.steps;
    if(n>maxCorrespondencePieces||lut.ts.length!==n+1||lut.lengths.length!==n+1||
        lut.lengths[0]!==0||lut.lengths[n]!==lut.total)
        throw Error('Invalid source arc correspondence coverage or budget.');
    for(let i=0;i<=n;i++){
        if(lut.ts[i]!==i/n||!Number.isFinite(lut.lengths[i])||
            (i>0&&lut.lengths[i]<lut.lengths[i-1]))
            throw Error('Arc correspondence requires uniform parameters and monotone finite lengths.');
    }
    return n;
}
function validateArcTargets(lut:ArcLUT,targetDistances:readonly number[]):void {
    if(!Array.isArray(targetDistances)||targetDistances.length<2||targetDistances.length>513||
        targetDistances[0]!==0||targetDistances[targetDistances.length-1]!==lut.total)
        throw Error('Invalid target arc correspondence coverage.');
    for(let i=0;i<targetDistances.length;i++){
        if(!Number.isFinite(targetDistances[i])||(i>0&&targetDistances[i]<targetDistances[i-1]))
            throw Error('Target arc correspondence distances must be monotone and finite.');
    }
}
export function buildArcCubicCorrespondence(lut:ArcLUT,targetDistances:readonly number[]):ArcCorrespondence {
    const n=validateArcSource(lut);
    validateArcTargets(lut,targetDistances);
    const targetCount=targetDistances.length-1;
    // Use integer grid indices to get exact segment boundaries, avoiding
    // t*segments rounding across an internal knot or the closed seam.
    const sourceCell=(i:number):DistanceCell=>({
        segment:Math.floor(i/lut.steps),from:(i%lut.steps)/lut.steps,
        to:(i%lut.steps+1)/lut.steps,start:lut.lengths[i],end:lut.lengths[i+1]});
    const targetCell=(i:number):DistanceCell=>({
        segment:i,from:0,to:1,start:targetDistances[i],end:targetDistances[i+1]});
    const pieces:CubicCorrespondencePiece[]=[];
    let si=0,ti=0,s=sourceCell(0),t=targetCell(0),su=s.from,tu=t.from,d=0,sourceZeroCells=0,targetZeroSpans=0;
    const emit=(sTo:number,tTo:number)=>{
        if(su===sTo&&tu===tTo)throw Error('Arc correspondence lost parameter progress.');
        if(pieces.length>=maxCorrespondencePieces)throw Error('Arc correspondence exceeds piece budget.');
        pieces.push({source:{segment:s.segment,from:su,to:sTo},target:{segment:t.segment,from:tu,to:tTo}});
        su=sTo;tu=tTo;
    };
    const advanceSource=()=>{
        si++;if(si<n){s=sourceCell(si);su=s.from;}
    };
    const advanceTarget=()=>{
        ti++;if(ti<targetCount){t=targetCell(ti);tu=t.from;}
    };
    const at=(cell:DistanceCell,value:number,previous:number):number=>{
        if(value===cell.end)return cell.to;
        // Only called for a nonzero cell; keep the represented parameter
        // monotone if a near-boundary division rounds to an endpoint.
        return Math.max(previous,Math.min(cell.to,cell.from+
            (cell.to-cell.from)*((value-cell.start)/(cell.end-cell.start))));
    };
    while(si<n||ti<targetCount){
        // A collapsed source interval may still contain a cubic excursion.
        // Pair it against a stationary target point and verify all of it.
        if(si<n&&s.start===s.end){
            if(s.end!==d)throw Error('Invalid stationary source arc cell.');
            emit(s.to,tu);sourceZeroCells++;advanceSource();continue;
        }
        if(ti<targetCount&&t.start===t.end){
            if(t.end!==d)throw Error('Invalid stationary target arc span.');
            emit(su,t.to);targetZeroSpans++;advanceTarget();continue;
        }
        if(si>=n||ti>=targetCount)throw Error('Arc correspondence ended before complete coverage.');
        const next=Math.min(s.end,t.end);
        if(!(next>d))throw Error('Arc correspondence distance did not advance.');
        const sTo=at(s,next,su),tTo=at(t,next,tu);
        // When both local fractions round to their previous value the
        // positive distance slice is unrepresentable. Fail closed.
        emit(sTo,tTo);
        d=next;
        if(d===s.end)advanceSource();
        if(d===t.end)advanceTarget();
    }
    validateCoverage(pieces,'source',lut.segments);
    validateCoverage(pieces,'target',targetCount);
    return {pieces,sourceSegments:lut.segments,targetSegments:targetCount,closed:lut.closed,sourceZeroCells,targetZeroSpans};
}

export interface ArcCorrespondenceCacheStats {
    calls:number;spanHits:number;spanMisses:number;builtPieces:number;reusedPieces:number;
    fallbackCalls:number;entries:number;storedPieces:number;capacity:number;
}
/** Per-operation span correspondence cache. Source grid is snapshotted.
 * The strictly increasing distance case is separable at target boundaries;
 * zero-length cells/spans retain the original ordered sweep. Cache storage
 * is bounded by piece count, and returned mutable objects never alias it.
 */
export function createArcCorrespondenceSession(lut:ArcLUT,capacity=32768,deferFirst=false){
    if(typeof deferFirst!=='boolean')throw Error('Invalid arc cache admission.');
    if(!Number.isInteger(capacity)||capacity<0||capacity>65536)throw Error('Invalid arc correspondence cache capacity.');
    const n=validateArcSource(lut);
    const grid:ArcLUT={...lut,ts:lut.ts.slice(),lengths:lut.lengths.slice()};
    const lengths=grid.lengths,steps=grid.steps;
    const hasStationary=lengths.some((d,i)=>i>0&&d===lengths[i-1]);
    // Packed private numeric snapshots, five binary64 values per piece.
    // No mutable returned range aliases cache storage.
    const stride=5,blocks=new Map<string,Float64Array>();
    let calls=0,spanHits=0,spanMisses=0,builtPieces=0,reusedPieces=0,fallbackCalls=0,storedPieces=0;
    // Upper bound chooses the NEXT source cell at an exact grid boundary.
    function cellIndex(d:number):number {
        let lo=0,hi=n;
        while(lo<hi){const mid=(lo+hi+1)>>>1;if(lengths[mid]<=d)lo=mid;else hi=mid-1;}
        return Math.min(n-1,lo);
    }
    function appendSpan(start:number,end:number,targetIndex:number,pieces:CubicCorrespondencePiece[]):number{
        const offset=pieces.length;
        let i=cellIndex(start),d=start,tu=0;
        const at=(from:number,to:number,a:number,b:number,value:number,previous:number)=>
            value===b?to:Math.max(previous,Math.min(to,from+(to-from)*((value-a)/(b-a))));
        let from=(i%steps)/steps,to=(i%steps+1)/steps;
        let su=at(from,to,lengths[i],lengths[i+1],d,from);
        while(d<end){
            const next=Math.min(lengths[i+1],end);
            if(!(next>d))throw Error('Arc correspondence distance did not advance.');
            const sTo=at(from,to,lengths[i],lengths[i+1],next,su),tTo=at(0,1,start,end,next,tu);
            if(su===sTo&&tu===tTo)throw Error('Arc correspondence lost parameter progress.');
            if(pieces.length>=maxCorrespondencePieces)throw Error('Arc correspondence exceeds piece budget.');
            pieces.push({source:{segment:Math.floor(i/steps),from:su,to:sTo},target:{segment:targetIndex,from:tu,to:tTo}});
            d=next;su=sTo;tu=tTo;
            if(d===lengths[i+1]&&d<end){i++;from=(i%steps)/steps;to=(i%steps+1)/steps;su=from;}
        }
        return pieces.length-offset;
    }
    function packSpan(pieces:CubicCorrespondencePiece[],offset:number,count:number):Float64Array{
        const data=new Float64Array(count*stride);
        for(let i=0;i<count;i++){
            const p=pieces[offset+i],j=i*stride;
            data[j]=p.source.segment;data[j+1]=p.source.from;data[j+2]=p.source.to;
            data[j+3]=p.target.from;data[j+4]=p.target.to;
        }
        return data;
    }
    return {
        build(targetDistances:readonly number[],allowCache=true,spanCacheMask?:readonly boolean[]):ArcCorrespondence {
            if(typeof allowCache!=='boolean')throw Error('Invalid arc cache eligibility.');
            validateArcTargets(grid,targetDistances);
            validateSpanCacheMask(spanCacheMask,targetDistances.length-1);calls++;
            if(!allowCache||(spanCacheMask&&!spanCacheMask.some(Boolean))||capacity===0||(deferFirst&&calls===1)||hasStationary||targetDistances.some((d,i)=>i>0&&d===targetDistances[i-1])){
                fallbackCalls++;
                const result=buildArcCubicCorrespondence(grid,targetDistances);
                builtPieces+=result.pieces.length;return result;
            }
            const pieces:CubicCorrespondencePiece[]=[],targetCount=targetDistances.length-1;
            for(let i=0;i<targetCount;i++){
                const lo=targetDistances[i],hi=targetDistances[i+1];
                const eligible=!spanCacheMask||spanCacheMask[i];
                const key=eligible?numberKey(lo)+':'+numberKey(hi):'';
                const block=eligible?blocks.get(key):undefined;
                if(block){
                    const count=block.length/stride;
                    spanHits++;reusedPieces+=count;
                    if(pieces.length+count>maxCorrespondencePieces)throw Error('Arc correspondence exceeds piece budget.');
                    for(let j=0;j<block.length;j+=stride)
                        pieces.push({source:{segment:block[j],from:block[j+1],to:block[j+2]},
                            target:{segment:i,from:block[j+3],to:block[j+4]}});
                }else{
                    // Only eligible cache lookups count as span misses;
                    // all actual construction still charges builtPieces.
                    if(eligible)spanMisses++;
                    const offset=pieces.length,count=appendSpan(lo,hi,i,pieces);
                    builtPieces+=count;
                    if(eligible&&storedPieces+count<=capacity){
                        blocks.set(key,packSpan(pieces,offset,count));storedPieces+=count;
                    }
                }
            }
            validateCoverage(pieces,'source',grid.segments);
            validateCoverage(pieces,'target',targetCount);
            return {pieces,sourceSegments:grid.segments,targetSegments:targetCount,closed:grid.closed,sourceZeroCells:0,targetZeroSpans:0};
        },
        stats():ArcCorrespondenceCacheStats {
            return {calls,spanHits,spanMisses,builtPieces,reusedPieces,fallbackCalls,entries:blocks.size,storedPieces,capacity};
        }
    };
}

/** Default authored corner threshold in the selected metric. Zero disables. */
export const DEFAULT_ADAPTIVE_CORNER_ANGLE=45;
export interface AdaptiveCornerAnchor {sourceIndex:number;distance:number;position:V3;angleDegrees:number;incoming:V3;outgoing:V3}
export const ADAPTIVE_CORNER_DIRECTION_TOLERANCE=0.1;
/** Limiting travel direction at an endpoint, even when the first derivative
 * is zero (e.g. Linear mode has zero tangents). Use the first distinct
 * control in the selected metric. Completely collapsed cubics have no direction.
 */
function endpointDirection(c:CubicControls,start:boolean,matrix?:AffineLinearMetric):{local:V3;metric:V3}|null {
    const base=start?c[0]:c[3];
    for(let i=1;i<=3;i++){
        const d=start?M.sub(c[i],base):M.sub(base,c[3-i]);
        const p=matrix?applyAffineLinear(matrix,d):d;
        const n=Math.hypot(p.x,p.y,p.z);
        if(!Number.isFinite(n))throw Error('Invalid adaptive corner direction.');
        if(n>0){
            const localLength=Math.hypot(d.x,d.y,d.z);
            if(!Number.isFinite(localLength)||localLength<=0)throw Error('Invalid local corner direction.');
            return {local:{x:d.x/localLength,y:d.y/localLength,z:d.z/localLength},metric:{x:p.x/n,y:p.y/n,z:p.z/n}};
        }
    }
    return null;
}
export function detectAdaptiveCornerAnchors(lut:ArcLUT,angleDegrees:number,matrix?:AffineLinearMetric):AdaptiveCornerAnchor[]{
    if(!Number.isFinite(angleDegrees)||angleDegrees<0||angleDegrees>180)
        throw Error('Adaptive corner angle must be 0–180 degrees (0 disables).');
    if(angleDegrees===0)return [];
    const controls=Array.from({length:lut.segments},(_,i)=>M.segment(lut.knots,i,lut.closed));
    const anchors:AdaptiveCornerAnchor[]=[];
    const threshold=Math.cos(angleDegrees*Math.PI/180);
    for(let i=lut.closed?0:1;i<lut.segments;i++){
        const incoming=endpointDirection(controls[(i+lut.segments-1)%lut.segments],false,matrix);
        const outgoing=endpointDirection(controls[i],true,matrix);
        // No angle is defined between a collapsed and a noncollapsed span.
        if(!incoming||!outgoing)continue;
        const dot=Math.max(-1,Math.min(1,M.dot(incoming.metric,outgoing.metric)));
        if(dot>threshold+1e-14)continue;
        const distance=lut.lengths[i*lut.steps],p=lut.knots[i].position;
        if(i!==0&&(!(distance>0)||!(distance<lut.total)))
            throw Error('Adaptive corner has collapsed arc distance.');
        if(anchors.some(a=>a.distance===distance))
            throw Error('Adaptive corners share a collapsed arc distance.');
        anchors.push({sourceIndex:i,distance,position:{x:p.x,y:p.y,z:p.z},angleDegrees:Math.acos(dot)*180/Math.PI,incoming:incoming.local,outgoing:outgoing.local});
    }
    return anchors;
}
/** Verify both limiting directions independently; the selected metric is
 * shared with corner detection. This angular check is numerical, not the
 * interval-certified positional deviation proof.
 */
export function verifyAdaptiveCornerDirections(anchor:AdaptiveCornerAnchor,previous:CubicControls,next:CubicControls,
    matrix?:AffineLinearMetric):void {
    const incoming=endpointDirection(previous,false,matrix),outgoing=endpointDirection(next,true,matrix);
    const aligned=(actual:V3|undefined,expected:V3):boolean=>{
        const e=matrix?applyAffineLinear(matrix,expected):expected,n=Math.hypot(e.x,e.y,e.z);
        return !!actual&&Number.isFinite(n)&&n>0&&
            M.dot(actual,{x:e.x/n,y:e.y/n,z:e.z/n})>=Math.cos(ADAPTIVE_CORNER_DIRECTION_TOLERANCE*Math.PI/180);
    };
    if(!aligned(incoming?.metric,anchor.incoming)||!aligned(outgoing?.metric,anchor.outgoing))
        throw Error('Adaptive protected corner tangent direction changed.');
}
/** Rebuild correspondence from the original evaluator data, then prove the
 * actual readback curve. No intermediate fit or plan proof is reused.
 * Source and target must already share the same coordinate frame.
 */
export function verifyTopologyReadback(source:readonly M.KnotData[],target:readonly M.KnotData[],
    closed:boolean,samplesPerCurve:number,tolerance:number,worldLinear?:AffineLinearMetric,
    sourceIndices?:readonly number[],adaptiveBoundaries?:readonly number[],cornerAngleDegrees=0):PiecewiseDeviationBound {
    if(typeof closed!=='boolean'||!Array.isArray(source)||!Array.isArray(target)||
        source.length<(closed?3:2)||source.length>512||target.length<(closed?3:2)||target.length>128||
        !Number.isInteger(samplesPerCurve)||samplesPerCurve<4||samplesPerCurve>256)
        throw Error('Invalid topology readback geometry.');
    const valid=(k:M.KnotData)=>!!k&&[k.position,k.tangentIn,k.tangentOut].every(p=>!!p&&axes.every(a=>Number.isFinite(p[a])))&&Number.isFinite(k.mode);
    if(!Array.from(source).every(valid)||!Array.from(target).every(valid))
        throw Error('Non-finite topology readback geometry.');
    const matrix=worldLinear===undefined?undefined:snapshotAffineLinear(worldLinear);
    const steps=Math.max(32,samplesPerCurve),segments=closed?source.length:source.length-1;
    if(steps*segments>65536)throw Error('Topology readback arc budget exceeded.');
    const lut=M.buildArcLUT(source.slice(),closed,steps,matrix?p=>applyAffineLinear(matrix,p):undefined);
    if(!Number.isFinite(lut.total)||lut.total<=1e-6)throw Error('Invalid topology readback length.');
    const actual=M.resolvedKnots(target.slice(),closed),count=closed?actual.length:actual.length-1;
    const a=Array.from({length:segments},(_,i)=>M.segment(lut.knots,i,closed));
    const b=Array.from({length:count},(_,i)=>M.segment(actual,i,closed));
    let pieces:CubicCorrespondencePiece[];
    if(adaptiveBoundaries!==undefined){
        if(sourceIndices!==undefined||!Array.isArray(adaptiveBoundaries)||adaptiveBoundaries.length!==count+1||
            Array.from(adaptiveBoundaries).some((d,i)=>!Number.isFinite(d)||(i>0&&d<=adaptiveBoundaries[i-1])))
            throw Error('Invalid adaptive topology readback boundaries.');
        for(const anchor of detectAdaptiveCornerAnchors(lut,cornerAngleDegrees,matrix)){
            const i=adaptiveBoundaries.indexOf(anchor.distance);
            if(i<0||i>=actual.length||!samePoint(actual[i].position,anchor.position))
                throw Error('Adaptive protected corner position changed during readback.');
            verifyAdaptiveCornerDirections(anchor,b[(i+count-1)%count],b[i],matrix);
        }
        pieces=buildArcCubicCorrespondence(lut,adaptiveBoundaries).pieces;
    }else if(sourceIndices===undefined){
        const spacing=lut.total/count;
        pieces=buildArcCubicCorrespondence(lut,Array.from({length:count+1},(_,i)=>i===count?lut.total:spacing*i)).pieces;
    }else{
        if(!Array.isArray(sourceIndices)||sourceIndices.length!==target.length||sourceIndices[0]!==0||
            (!closed&&sourceIndices[sourceIndices.length-1]!==source.length-1)||
            Array.from(sourceIndices).some((x,i)=>!Number.isInteger(x)||x<0||x>=source.length||(i>0&&x<=sourceIndices[i-1])))
            throw Error('Invalid topology readback source index mapping.');
        pieces=[];
        for(let i=0;i<count;i++){
            const start=sourceIndices[i],end=i+1===sourceIndices.length?segments:sourceIndices[i+1];
            if(end===start+1){
                pieces.push({source:{segment:start,from:0,to:1},target:{segment:i,from:0,to:1}});
                continue;
            }
            const first=start*steps,last=end*steps,d0=lut.lengths[first],d1=lut.lengths[last];
            if(!(d1>d0))throw Error('Degenerate topology readback merge.');
            let from=0;
            for(let j=first;j<last;j++){
                const to=j+1===last?1:Math.max(from,Math.min(1,(lut.lengths[j+1]-d0)/(d1-d0)));
                pieces.push({source:{segment:Math.floor(j/steps),from:(j%steps)/steps,to:(j%steps+1)/steps},
                    target:{segment:i,from,to}});
                from=to;
            }
        }
    }
    return boundPiecewiseCubicDeviation(a,b,pieces,tolerance,{closed,worldLinear:matrix,maxNodes:65535});
}

/** Continuous position envelope for an explicit cubic parameter interval.
 * The returned chord is in control-space; worldLinear, if provided, bounds
 * distance after the shared affine linear transform (translation cancels).
 * The bound covers the supplied binary64 controls and returned binary64
 * chord endpoints, not errors in native control collection or pose writes.
 * No tangent/frame/rotation or arc-length interpolation claim. */
export type CubicChordEnvelope=
    {readonly status:'bounded';readonly from:number;readonly to:number;
        readonly start:Readonly<V3>;readonly end:Readonly<V3>;
        readonly upperSquared:number;readonly upperDistance:number}|
    {readonly status:'unresolved';readonly reason:'numeric-range'};
/** Outward interval product, including the non-binary 1/3 chord weights. */
function chordIntervalProduct(a:Interval,b:Interval):Interval{
    if(a[0]===0&&a[1]===0||b[0]===0&&b[1]===0)return [0,0];
    const terms=[a[0]*b[0],a[0]*b[1],a[1]*b[0],a[1]*b[1]];
    return [down(Math.min(...terms)),up(Math.max(...terms))];
}
const chordIntervalSubtract=(a:Interval,b:Interval):Interval=>plus(a,[-b[1],-b[0]]);
function chordLerp(a:IPoint,b:IPoint,t:Interval):IPoint{
    const inv=chordIntervalSubtract([1,1],t);
    return a.map((x,i)=>plus(chordIntervalProduct(x,inv),chordIntervalProduct(b[i],t))) as unknown as IPoint;
}
/** Cubic blossom evaluates the four restricted Bézier controls without
 * dividing by (1-from); handles reversed and zero-length intervals.
 * Convex hull of difference to the returned chord bounds ALL parameters,
 * including curves that leave and return to the same endpoint. */
export function boundCubicChordEnvelope(controls:CubicControls,from=0,to=1,
    worldLinear?:AffineLinearMetric):CubicChordEnvelope{
    if(!finiteCubic(controls))throw Error('Invalid cubic chord envelope controls.');
    if(!Number.isFinite(from)||!Number.isFinite(to)||
        from<0||from>1||to<0||to>1)throw Error('Invalid cubic chord envelope interval.');
    const matrix=worldLinear===undefined?undefined:snapshotAffineLinear(worldLinear);
    const raw=controls.map(p=>axes.map(k=>[p[k],p[k]] as Interval) as unknown as IPoint) as unknown as ICubic;
    const blossom=(u:number,v:number,w:number):IPoint=>{
        const a=chordLerp(raw[0],raw[1],[u,u]),b=chordLerp(raw[1],raw[2],[u,u]),
            c=chordLerp(raw[2],raw[3],[u,u]);
        return chordLerp(chordLerp(a,b,[v,v]),chordLerp(b,c,[v,v]),[w,w]);
    };
    const restricted:ICubic=[blossom(from,from,from),blossom(from,from,to),
        blossom(from,to,to),blossom(to,to,to)];
    const unresolved=():CubicChordEnvelope=>Object.freeze({status:'unresolved',reason:'numeric-range'});
    if(restricted.some(p=>p.some(i=>!i.every(Number.isFinite))))return unresolved();
    const midpoint=(p:IPoint):V3=>({x:p[0][0]/2+p[0][1]/2,
        y:p[1][0]/2+p[1][1]/2,z:p[2][0]/2+p[2][1]/2});
    const start=midpoint(restricted[0]),end=midpoint(restricted[3]);
    if(!axes.every(k=>Number.isFinite(start[k])&&Number.isFinite(end[k])))return unresolved();
    const exactPoint=(p:V3)=>axes.map(k=>[p[k],p[k]] as Interval) as unknown as IPoint;
    const a=exactPoint(start),b=exactPoint(end);
    const weights:Interval[]=[[0,0],[down(1/3),up(1/3)],[down(2/3),up(2/3)],[1,1]];
    const delta=restricted.map((p,i)=>{
        const q=chordLerp(a,b,weights[i]);
        return p.map((x,j)=>chordIntervalSubtract(x,q[j])) as unknown as IPoint;
    }) as unknown as ICubic;
    const upperSquared=hull(matrix?transformDifference(delta,matrix):delta);
    if(!Number.isFinite(upperSquared))return unresolved();
    const upperDistance=upperSquared===0?0:up(Math.sqrt(upperSquared));
    if(!Number.isFinite(upperDistance))return unresolved();
    return Object.freeze({status:'bounded',from,to,start:Object.freeze(start),end:Object.freeze(end),
        upperSquared,upperDistance});
}

/** Bounded, ordered positional proof over the resolved cubic evaluator.
 * Piece boundaries are geometric (segment,u), NOT arc-distance fractions.
 * Global t values are convenient approximate mappings only. In particular
 * do not infer covered progress by interpolating from/to progress. */
export interface PiecewiseChordOptions{
    readonly tolerance:number;
    readonly maxDepth?:number;
    readonly maxNodes?:number;
    readonly maxPieces?:number;
    readonly worldLinear?:AffineLinearMetric;
}
export interface CubicPathLocation{
    readonly segment:number;
    readonly u:number;
}
export interface PiecewiseChordPiece{
    readonly segment:number;
    readonly envelope:Extract<CubicChordEnvelope,{status:'bounded'}>;
}
export interface PiecewiseChordPlan{
    readonly status:'bounded'|'unresolved';
    readonly reason:'proved'|'budget'|'depth'|'numeric-range';
    readonly from:Readonly<CubicPathLocation>;
    readonly to:Readonly<CubicPathLocation>;
    /** Last consecutively proved boundary, even on early termination. */
    readonly covered:Readonly<CubicPathLocation>;
    readonly pieces:ReadonlyArray<PiecewiseChordPiece>;
    readonly visited:number;
    readonly maxUpperDistance:number;
}
/** Split at actual knot boundaries first, then adaptively subdivide within
 * each cubic. One work budget covers the whole requested range. On failure
 * return ONLY the contiguous proved prefix, never a sampled clearance claim.
 * Closed paths are supported over explicit [0,1] parameter ranges only;
 * wrap-around must be requested as separate spans. */
export function planPiecewiseChordEnvelope(lut:ArcLUT,fromT:number,toT:number,
    options:PiecewiseChordOptions):PiecewiseChordPlan{
    return walkCubicEnvelopes<PiecewiseChordPiece>(lut,fromT,toT,options,false,
        (controls,i,from,to,metric)=>{
            const envelope=boundCubicChordEnvelope(controls,from,to,metric);
            if(envelope.status==='unresolved')return {reason:'numeric-range'};
            if(envelope.upperDistance>options.tolerance)return {reason:'depth'};
            return {piece:Object.freeze({segment:i,envelope}),padding:envelope.upperDistance};
        }) as PiecewiseChordPlan;
}
type EnvelopeReason=PiecewiseChordPlan['reason']|'degenerate-tangent'|'parallel-up';
type EnvelopeVisit<P>={piece:P;padding:number}|{reason:Exclude<EnvelopeReason,'proved'|'budget'>};
type EnvelopeWalk<P>=Omit<PiecewiseChordPlan,'reason'|'pieces'>&{
    readonly reason:EnvelopeReason;readonly pieces:ReadonlyArray<P>;
};
/** Shared ordered subdivision. Pose plans include zero-width boundary
 * pieces so the selected side of an exact knot is not silently skipped. */
function walkCubicEnvelopes<P>(lut:ArcLUT,fromT:number,toT:number,
    options:PiecewiseChordOptions,includeBoundaryPoints:boolean,
    evaluate:(controls:CubicControls,index:number,from:number,to:number,
        metric:AffineLinearMetric|undefined)=>EnvelopeVisit<P>):EnvelopeWalk<P>{
    if(!lut||!Array.isArray(lut.knots)||!Number.isInteger(lut.segments)||lut.segments<1||
        lut.segments!==M.segmentCount(lut.knots,lut.closed)||
        !Number.isFinite(fromT)||fromT<0||fromT>1||!Number.isFinite(toT)||toT<0||toT>1||
        !options)throw Error('Invalid piecewise chord envelope range.');
    const tolerance=options.tolerance,maxDepth=options.maxDepth??16,
        maxNodes=options.maxNodes??2048,maxPieces=options.maxPieces??256;
    if(!Number.isFinite(tolerance)||tolerance<=0||
        !Number.isInteger(maxDepth)||maxDepth<0||maxDepth>24||
        !Number.isInteger(maxNodes)||maxNodes<1||maxNodes>65535||
        !Number.isInteger(maxPieces)||maxPieces<1||maxPieces>4096)
        throw Error('Invalid piecewise chord envelope budget.');
    const metric=options.worldLinear===undefined?undefined:snapshotAffineLinear(options.worldLinear);
    const locate=(t:number):CubicPathLocation=>{
        const scaled=t*lut.segments,segment=Math.min(lut.segments-1,Math.floor(scaled));
        return Object.freeze({segment,u:scaled-segment});
    };
    const from=locate(fromT),to=locate(toT),dir=toT>=fromT?1:-1;
    let covered=from,visited=0,maxUpperDistance=0;
    const pieces:P[]=[];
    const result=(reason:EnvelopeReason):EnvelopeWalk<P>=>
        Object.freeze({status:reason==='proved'?'bounded':'unresolved',reason,from,to,
            covered,pieces:Object.freeze(pieces),visited,maxUpperDistance});
    // No allocation proportional to the entire source spline. A knot
    // exactly at an endpoint may have two equivalent segment addresses.
    for(let i=from.segment;dir*(to.segment-i)>=0;i+=dir){
        const lo=i===from.segment?from.u:dir===1?0:1,
            hi=i===to.segment?to.u:dir===1?1:0;
        if(lo===hi&&fromT!==toT&&!includeBoundaryPoints)continue;
        const controls=M.segment(lut.knots,i,lut.closed);
        const stack=[{a:lo,b:hi,depth:0}];
        while(stack.length){
            if(visited>=maxNodes||pieces.length>=maxPieces)return result('budget');
            const span=stack.pop()!;
            visited++;
            const visit=evaluate(controls,i,span.a,span.b,metric);
            if('piece' in visit){
                pieces.push(visit.piece);
                covered=Object.freeze({segment:i,u:span.b});
                maxUpperDistance=Math.max(maxUpperDistance,visit.padding);
                continue;
            }
            if(visit.reason==='numeric-range')return result(visit.reason);
            const mid=span.a+(span.b-span.a)*.5;
            if(span.depth>=maxDepth||mid===span.a||mid===span.b)return result(visit.reason);
            // Stack order is traversal order even when u decreases.
            stack.push({a:mid,b:span.b,depth:span.depth+1},
                {a:span.a,b:mid,depth:span.depth+1});
        }
    }
    covered=to;
    return result('proved');
}
/** Maps normalized LOCAL arc progress using the SAME approximate LUT as
 * evaluateByDistance. Output proof is still in geometric parameters.
 * Degenerate distance intervals follow the evaluator's mapping, not an
 * invented exact arc-length inverse. No orientation bound is implied. */
export function planProgressChordEnvelope(lut:ArcLUT,fromProgress:number,toProgress:number,
    options:PiecewiseChordOptions):PiecewiseChordPlan{
    if(!lut||!Number.isFinite(lut.total)||lut.total<0||
        !Number.isFinite(fromProgress)||fromProgress<0||fromProgress>1||
        !Number.isFinite(toProgress)||toProgress<0||toProgress>1)
        throw Error('Invalid chord envelope progress.');
    return planPiecewiseChordEnvelope(lut,M.parameterAtDistance(lut,fromProgress*lut.total),
        M.parameterAtDistance(lut,toProgress*lut.total),options);
}

/** Bounds the ideal local normalized derivative and fixed-up frame.
 * Relative displacement is measured against the ideal frame at referenceU,
 * not a rounded engine quaternion. Rigid world rotation preserves the
 * bound; nonuniform world tangent transforms and varying up hints are
 * separate models. No certification of engine branch/pose arithmetic. */
export type TangentEnvelopeFailure=Readonly<{status:'unresolved';
    reason:'degenerate-tangent'|'parallel-up'|'numeric-range'}>;
export interface BoundedTangentEnvelope{
    readonly status:'bounded';
    readonly referenceU:number;
    readonly minDerivative:number;
    /** Maximum Euclidean difference between unit tangents (0..2). */
    readonly unitDeviation:number;
}
export type CubicTangentEnvelope=BoundedTangentEnvelope|TangentEnvelopeFailure;
export type CubicFixedUpEnvelope=(BoundedTangentEnvelope&{
    /** Lower bound on |unitUp × unitTangent| throughout the interval. */
    readonly minUpCross:number;
    /** Upper bound on ||R(u)-R(referenceU)|| operator norm (0..2).
     * Multiply by an enclosing pivot radius for a position padding. */
    readonly frameDisplacementFactor:number;
})|TangentEnvelopeFailure;
const tangentFailure=(reason:TangentEnvelopeFailure['reason']):TangentEnvelopeFailure=>
    Object.freeze({status:'unresolved',reason});
const finiteIntervalPoint=(p:IPoint)=>p.every(i=>i.every(Number.isFinite)&&i[0]<=i[1]);
function intervalPointHull(points:readonly IPoint[]):IPoint{
    return [0,1,2].map(i=>[Math.min(...points.map(p=>p[i][0])),
        Math.max(...points.map(p=>p[i][1]))]) as unknown as IPoint;
}
function intervalPointNorm(p:IPoint):Interval{
    return [Math.max(0,down(Math.sqrt(squared(p,false)))),up(Math.sqrt(squared(p,true)))];
}
function normalizeIntervalPoint(p:IPoint,minNorm:number):{unit:IPoint;lower:number}|null{
    if(!finiteIntervalPoint(p))return null;
    const [lo,hi]=intervalPointNorm(p);
    if(!Number.isFinite(hi)||!Number.isFinite(lo)||lo<=minNorm)return null;
    const reciprocal:Interval=[down(1/hi),up(1/lo)];
    const unit=p.map(i=>{
        const q=chordIntervalProduct(i,reciprocal);
        // Exact normalized components are always in [-1,1].
        return [Math.max(-1,q[0]),Math.min(1,q[1])];
    }) as unknown as IPoint;
    return finiteIntervalPoint(unit)?{unit,lower:lo}:null;
}
function intervalCross(a:IPoint,b:IPoint):IPoint{
    return [[1,2],[2,0],[0,1]].map(([i,j])=>chordIntervalSubtract(
        chordIntervalProduct(a[i],b[j]),chordIntervalProduct(a[j],b[i]))) as unknown as IPoint;
}
const intervalPointDifference=(a:IPoint,b:IPoint):IPoint=>
    a.map((x,i)=>chordIntervalSubtract(x,b[i])) as unknown as IPoint;
function tangentEnvelopeData(controls:CubicControls,from:number,to:number,direction:1|-1){
    if(!finiteCubic(controls))throw Error('Invalid cubic tangent envelope controls.');
    if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||from>1||to<0||to>1||
        direction!==1&&direction!==-1)throw Error('Invalid cubic tangent envelope interval or direction.');
    // Derivative is quadratic: three controls 3*(P[i+1]-P[i]).
    // Restrict by blossom using outward intervals, including reversed u.
    const d=[0,1,2].map(i=>axes.map(k=>signedScale(
        difference(controls[i+1][k],controls[i][k]),3*direction)) as unknown as IPoint);
    const blossom=(u:number,v:number)=>chordLerp(chordLerp(d[0],d[1],[u,u]),
        chordLerp(d[1],d[2],[u,u]),[v,v]);
    const referenceU=from+(to-from)*.5;
    const range=intervalPointHull([blossom(from,from),blossom(from,to),blossom(to,to)]);
    const reference=blossom(referenceU,referenceU);
    if(!finiteIntervalPoint(range)||!finiteIntervalPoint(reference)||
        !Number.isFinite(squared(range,true))||!Number.isFinite(squared(reference,true)))
        return {failure:tangentFailure('numeric-range')} as const;
    // The evaluator uses a chord fallback at tiny derivative norms.
    // Never claim a smooth tangent envelope through that branch.
    const all=normalizeIntervalPoint(range,M.EPS),ref=normalizeIntervalPoint(reference,M.EPS);
    if(!all||!ref)return {failure:tangentFailure('degenerate-tangent')} as const;
    const upper=squared(intervalPointDifference(all.unit,ref.unit),true);
    if(!Number.isFinite(upper))return {failure:tangentFailure('numeric-range')} as const;
    const tangent:BoundedTangentEnvelope=Object.freeze({status:'bounded',referenceU,
        minDerivative:all.lower,unitDeviation:Math.min(2,up(Math.sqrt(upper)))});
    return {tangent,all:all.unit,ref:ref.unit} as const;
}
/** direction is explicit: reverse interval order does not itself negate
 * the derivative, matching spline evaluation independent of travel order. */
export function boundCubicTangentEnvelope(controls:CubicControls,from=0,to=1,
    direction:1|-1=1):CubicTangentEnvelope{
    const data=tangentEnvelopeData(controls,from,to,direction);
    return data.failure??data.tangent!;
}
/** Ideal orthonormal frame [right, correctedUp, forward] with a constant
 * up hint. Reject potentially parallel frames, including the fallback
 * neighborhood used by World Up alignment. A lower cross threshold can
 * be supplied by a caller proving a different frame model.
 * No knot-slerp or TargetLocal frame is inferred. */
export function boundCubicFixedUpEnvelope(controls:CubicControls,upHint:V3,
    from=0,to=1,direction:1|-1=1,minUpCross=.05):CubicFixedUpEnvelope{
    if(!upHint||!axes.every(k=>Number.isFinite(upHint[k]))||
        !Number.isFinite(minUpCross)||minUpCross<=0||minUpCross>=1)
        throw Error('Invalid cubic fixed-up envelope hint or threshold.');
    const data=tangentEnvelopeData(controls,from,to,direction);
    if(data.failure)return data.failure;
    const hint=axes.map(k=>[upHint[k],upHint[k]] as Interval) as unknown as IPoint;
    const upUnit=normalizeIntervalPoint(hint,M.EPS);
    if(!upUnit)return tangentFailure('parallel-up');
    const allRight=normalizeIntervalPoint(intervalCross(upUnit.unit,data.all!),minUpCross),
        refRight=normalizeIntervalPoint(intervalCross(upUnit.unit,data.ref!),minUpCross);
    if(!allRight||!refRight)return tangentFailure('parallel-up');
    // Cross of ideal unit orthogonal axes is already unit length.
    const allUp=intervalCross(data.all!,allRight.unit),refUp=intervalCross(data.ref!,refRight.unit);
    const right2=squared(intervalPointDifference(allRight.unit,refRight.unit),true),
        up2=squared(intervalPointDifference(allUp,refUp),true),
        forward2=squared(intervalPointDifference(data.all!,data.ref!),true);
    const frobenius2=up(up(right2+up2)+forward2);
    if(!Number.isFinite(frobenius2))return tangentFailure('numeric-range');
    return Object.freeze({...data.tangent!,minUpCross:allRight.lower,
        frameDisplacementFactor:Math.min(2,up(Math.sqrt(frobenius2)))});
}


/** Endpoint-only comparison of the two exact ideal constant-up frames
 * associated with a shared knot. The displacement factor bounds the
 * difference between these TWO rotations on a unit-radius point. It
 * does not bound arbitrary intermediate rotations, nor prove C1
 * derivative continuity, engine interpolation or native arithmetic. */
export interface KnotFrameContinuityOptions{
    readonly upHint:V3;
    readonly direction?:1|-1;
    readonly minUpCross?:number;
    /** Diagnostic label threshold in unit-forward chord distance. */
    readonly alignedTolerance?:number;
}
export type KnotFrameContinuity=
    Readonly<{status:'unresolved';reason:'disconnected'|'degenerate-tangent'|'parallel-up'|'numeric-range'}>|
    Readonly<{status:'bounded';reason:'proved';classification:'aligned'|'corner'|'reversal'|'indeterminate';
        tangentLower:number;tangentUpper:number;frameUpper:number;
        incomingMinDerivative:number;outgoingMinDerivative:number;
        incomingMinUpCross:number;outgoingMinUpCross:number}>;
/** Left/right controls refer to increasing parameter order. Direction
 * changes both signed tangents and which side is incoming. Classification
 * uses outward chord-distance intervals, not an acos threshold. */
export function analyzeKnotFrameContinuity(left:CubicControls,right:CubicControls,
    options:KnotFrameContinuityOptions):KnotFrameContinuity{
    if(!finiteCubic(left)||!finiteCubic(right)||!options||!options.upHint||
        !axes.every(k=>Number.isFinite(options.upHint[k]))||
        options.direction!==undefined&&options.direction!==1&&options.direction!==-1)
        throw Error('Invalid knot frame settings.');
    const direction=options.direction??1,minUpCross=options.minUpCross??.05,
        tolerance=options.alignedTolerance??1e-6;
    if(!Number.isFinite(minUpCross)||minUpCross<=0||minUpCross>=1||
        !Number.isFinite(tolerance)||tolerance<=0||tolerance>=.5)
        throw Error('Invalid knot frame threshold.');
    const fail=(reason:Extract<KnotFrameContinuity,{status:'unresolved'}>['reason']):KnotFrameContinuity=>
        Object.freeze({status:'unresolved',reason});
    if(!axes.every(k=>left[3][k]===right[0][k]))return fail('disconnected');
    // Exact binary64 input controls; no rounded tangent is used as a
    // certificate. The shared position must be identical.
    const hint=axes.map(k=>[options.upHint[k],options.upHint[k]] as Interval) as unknown as IPoint;
    const upUnit=normalizeIntervalPoint(hint,M.EPS);
    if(!upUnit)return fail('parallel-up');
    const derivative=(a:V3,b:V3)=>axes.map(k=>signedScale(difference(b[k],a[k]),3*direction)) as unknown as IPoint;
    const a=derivative(left[2],left[3]),b=derivative(right[0],right[1]);
    if(!finiteIntervalPoint(a)||!finiteIntervalPoint(b)||
        !Number.isFinite(squared(a,true))||!Number.isFinite(squared(b,true)))return fail('numeric-range');
    const first=normalizeIntervalPoint(direction===1?a:b,M.EPS),
        second=normalizeIntervalPoint(direction===1?b:a,M.EPS);
    if(!first||!second)return fail('degenerate-tangent');
    const r1=normalizeIntervalPoint(intervalCross(upUnit.unit,first.unit),minUpCross),
        r2=normalizeIntervalPoint(intervalCross(upUnit.unit,second.unit),minUpCross);
    if(!r1||!r2)return fail('parallel-up');
    const delta=intervalPointDifference(first.unit,second.unit);
    const lower2=squared(delta,false),upper2=squared(delta,true);
    const up1=intervalCross(first.unit,r1.unit),up2=intervalCross(second.unit,r2.unit);
    const total2=up(up(squared(intervalPointDifference(r1.unit,r2.unit),true)+
        squared(intervalPointDifference(up1,up2),true))+upper2);
    if(![lower2,upper2,total2].every(Number.isFinite))return fail('numeric-range');
    const tangentLower=Math.max(0,down(Math.sqrt(lower2))),tangentUpper=Math.min(2,up(Math.sqrt(upper2)));
    const classification=tangentUpper<=tolerance?'aligned':
        tangentLower>=2-tolerance?'reversal':
        tangentLower>tolerance&&tangentUpper<2-tolerance?'corner':'indeterminate';
    return Object.freeze({status:'bounded',reason:'proved',classification,tangentLower,tangentUpper,
        frameUpper:Math.min(2,up(Math.sqrt(total2))),incomingMinDerivative:first.lower,
        outgoingMinDerivative:second.lower,incomingMinUpCross:r1.lower,outgoingMinUpCross:r2.lower});
}
/** Bounded traversal over interior knots only. Exact boundary ownership
 * matches the cross-knot compiler (zero-width side pieces included).
 * Report every examined knot, including failures; a budget prefix is
 * never a full range assessment. Closed wrap is not supported. */
export function analyzeCrossKnotFrameContinuity(lut:ArcLUT,fromT:number,toT:number,
    options:KnotFrameContinuityOptions&{maxKnots?:number}){
    if(!lut||!Array.isArray(lut.knots)||!Number.isInteger(lut.segments)||lut.segments<1||
        lut.segments!==M.segmentCount(lut.knots,lut.closed)||
        !Number.isFinite(fromT)||fromT<0||fromT>1||!Number.isFinite(toT)||toT<0||toT>1||
        !options||!options.upHint||!axes.every(k=>Number.isFinite(options.upHint[k]))||
        options.direction!==undefined&&options.direction!==1&&options.direction!==-1||
        options.minUpCross!==undefined&&(!Number.isFinite(options.minUpCross)||options.minUpCross<=0||options.minUpCross>=1)||
        options.alignedTolerance!==undefined&&(!Number.isFinite(options.alignedTolerance)||options.alignedTolerance<=0||options.alignedTolerance>=.5))
        throw Error('Invalid knot continuity range or settings.');
    const maxKnots=options.maxKnots??127,direction=options.direction??1;
    if(!Number.isInteger(maxKnots)||maxKnots<0||maxKnots>255)throw Error('Invalid knot continuity budget.');
    const locate=(t:number)=>Math.min(lut.segments-1,Math.floor(t*lut.segments));
    const from=locate(fromT),to=locate(toT),expectedKnots=Math.abs(to-from);
    const knots:Readonly<{knot:number;continuity:KnotFrameContinuity}>[]=[];
    const finish=(reason:'proved'|'budget'|'unsupported-range'|'unresolved-knot')=>
        Object.freeze({status:reason==='proved'?'bounded' as const:'unresolved' as const,reason,
            expectedKnots,examined:knots.length,knots:Object.freeze(knots)});
    if(lut.closed||(fromT!==toT&&direction!==(toT>fromT?1:-1)))return finish('unsupported-range');
    for(let i=from;direction*(to-i)>0;i+=direction){
        if(knots.length>=maxKnots)return finish('budget');
        const knot=direction===1?i+1:i;
        const continuity=analyzeKnotFrameContinuity(M.segment(lut.knots,knot-1,false),
            M.segment(lut.knots,knot,false),options);
        knots.push(Object.freeze({knot,continuity}));
    }
    return finish(knots.some(k=>k.continuity.status==='unresolved')?'unresolved-knot':'proved');
}

/** Combined bound for a rigid primitive whose pivot follows a cubic and
 * whose orientation is an ideal constant-up frame. Position may be mapped
 * by a supplied affine metric; the frame is still LOCAL, with a common
 * rigid world rotation (not the affine derivative). pivotRadius must be
 * in the same distance units as the position bound. The swept reference
 * primitive translates along the returned chord at the FROZEN ideal
 * midpoint frame. No arbitrary engine pose, knot transition, variable-up
 * or native arithmetic certificate is implied. */
export interface PiecewisePoseOptions extends PiecewiseChordOptions{
    readonly upHint:V3;
    readonly pivotRadius:number;
    readonly direction?:1|-1;
    readonly minUpCross?:number;
}
export interface PiecewisePosePiece{
    readonly segment:number;
    readonly envelope:Extract<CubicChordEnvelope,{status:'bounded'}>;
    readonly frame:Extract<CubicFixedUpEnvelope,{status:'bounded'}>;
    readonly rotationPadding:number;
    readonly totalPadding:number;
}
export interface PiecewisePosePlan extends Omit<EnvelopeWalk<PiecewisePosePiece>,'maxUpperDistance'>{
    readonly model:'cubic-fixed-up-frozen-frame';
    readonly maxPadding:number;
    /** Explicit local orientation convention; consumers must reconstruct
     * the same frame and validate any additional engine/model error. */
    readonly upHint:Readonly<V3>;
    readonly direction:1|-1;
    readonly pivotRadius:number;
}
export function planPiecewisePoseEnvelope(lut:ArcLUT,fromT:number,toT:number,
    options:PiecewisePoseOptions):PiecewisePosePlan{
    if(!options||!options.upHint||!axes.every(k=>Number.isFinite(options.upHint[k]))||
        !Number.isFinite(options.pivotRadius)||options.pivotRadius<=0||options.pivotRadius>100||
        options.direction!==undefined&&options.direction!==1&&options.direction!==-1||
        options.minUpCross!==undefined&&(!Number.isFinite(options.minUpCross)||
            options.minUpCross<=0||options.minUpCross>=1))
        throw Error('Invalid combined pose envelope settings.');
    const upHint=Object.freeze({...options.upHint}),direction=options.direction??1,
        pivotRadius=options.pivotRadius,minUpCross=options.minUpCross??.05;
    const walk=walkCubicEnvelopes<PiecewisePosePiece>(lut,fromT,toT,options,true,
        (controls,i,from,to,metric)=>{
            const envelope=boundCubicChordEnvelope(controls,from,to,metric);
            if(envelope.status==='unresolved')return {reason:'numeric-range'};
            if(envelope.upperDistance>options.tolerance)return {reason:'depth'};
            const frame=boundCubicFixedUpEnvelope(controls,upHint,from,to,direction,minUpCross);
            if(frame.status==='unresolved')return {reason:frame.reason};
            const rotationPadding=up(pivotRadius*frame.frameDisplacementFactor),
                totalPadding=up(envelope.upperDistance+rotationPadding);
            if(!Number.isFinite(totalPadding))return {reason:'numeric-range'};
            if(totalPadding>options.tolerance)return {reason:'depth'};
            return {piece:Object.freeze({segment:i,envelope,frame,rotationPadding,totalPadding}),
                padding:totalPadding};
        });
    const {maxUpperDistance,...rest}=walk;
    return Object.freeze({...rest,model:'cubic-fixed-up-frozen-frame',maxPadding:maxUpperDistance,
        upHint,direction,pivotRadius});
}
/** Same local arc-progress mapping as the current evaluator. Fractions
 * within a piece are cubic parameters, not linear distance fractions. */
export function planProgressPoseEnvelope(lut:ArcLUT,fromProgress:number,toProgress:number,
    options:PiecewisePoseOptions):PiecewisePosePlan{
    if(!lut||!Number.isFinite(lut.total)||lut.total<0||
        !Number.isFinite(fromProgress)||fromProgress<0||fromProgress>1||
        !Number.isFinite(toProgress)||toProgress<0||toProgress>1)
        throw Error('Invalid pose envelope progress.');
    return planPiecewisePoseEnvelope(lut,M.parameterAtDistance(lut,fromProgress*lut.total),
        M.parameterAtDistance(lut,toProgress*lut.total),options);
}

/** Restricted ideal fixed-up model compiler. The input primitive is in
 * target-local rigid coordinates, with the target pivot at (0,0,0).
 * World position uses the supplied matrix; orientation uses a common
 * proper rigid rotation reconstructed from its columns. The caller
 * still owns the native pose/geometry witness and model-error allowance.
 * No knot-side rotation interpolation or arbitrary engine frame implied. */
export interface FrozenFrameCompileOptions extends Omit<PiecewisePoseOptions,'pivotRadius'|'worldLinear'>{
    readonly worldLinear:AffineLinearMetric;
    readonly worldOrigin:V3;
}
export interface FrozenFrameCompileResult{
    readonly model:'ideal-fixed-up-world-chords';
    readonly status:'bounded'|'unresolved';
    readonly reason:PiecewisePosePlan['reason']|'unsupported-transform'|'knot-transition'|'sweep-domain';
    readonly pieces:ReadonlyArray<FrozenFrameSweepPiece>;
    readonly from:Readonly<CubicPathLocation>;
    readonly to:Readonly<CubicPathLocation>;
    readonly covered:Readonly<CubicPathLocation>;
    readonly visited:number;
    /** Stationary full-orbit guards at traversed internal knots. */
    readonly knotBridges:number;
    readonly adaptiveBridges:number;
    readonly bridgeModel:'full-orbit'|'shortest-fixed-pivot-orbit-fallback';
}
/** Generate the envelope and reconstruct its frozen shape together from
 * the same LUT, avoiding detached/stale externally supplied plan data.
 * Restrict to one cubic (including stationary spans). Refuse a whole
 * requested range that crosses a knot, even if its first piece is clear.
 * An unresolved result is never authority for the requested suffix. */
export function compileFrozenFramePieces(lut:ArcLUT,fromT:number,toT:number,
    localShape:ProximityPrimitive,options:FrozenFrameCompileOptions):FrozenFrameCompileResult{
    return compileFrozenFrameModel(lut,fromT,toT,localShape,options,false);
}
/** Experimental offline model for an OPEN spline range. Cover both
 * one-sided fixed-up frames and every orientation at the shared knot
 * pivot with a stationary orbit sphere. Does not describe a time law,
 * moving-pivot rotation, native interpolation or actual pose writes.
 * Existing single-cubic compiler and runtime eligibility remain intact. */
export function compileCrossKnotFrozenFramePieces(lut:ArcLUT,fromT:number,toT:number,
    localShape:ProximityPrimitive,options:FrozenFrameCompileOptions):FrozenFrameCompileResult{
    return compileFrozenFrameModel(lut,fromT,toT,localShape,options,true);
}
/** Explicit shortest-rotation model, not an engine interpolation claim.
 * For a proper shortest SO(3) geodesic, every intermediate point moves
 * from its incoming orientation by at most the endpoint operator-norm
 * displacement. Use a translated incoming frozen chord primitive plus
 * its endpoint padding and that bounded rotation displacement.
 * If the endpoint bound cannot fit tolerance, keep the full orbit. */
export function compileAdaptiveKnotFrozenFramePieces(lut:ArcLUT,fromT:number,toT:number,
    localShape:ProximityPrimitive,options:FrozenFrameCompileOptions):FrozenFrameCompileResult{
    return compileFrozenFrameModel(lut,fromT,toT,localShape,options,true,true);
}
function compileFrozenFrameModel(lut:ArcLUT,fromT:number,toT:number,
    localShape:ProximityPrimitive,options:FrozenFrameCompileOptions,allowKnots:boolean,
    adaptive=false,allowClosed=false):FrozenFrameCompileResult{
    if(!lut||!Array.isArray(lut.knots)||!Number.isInteger(lut.segments)||lut.segments<1||
        lut.segments!==M.segmentCount(lut.knots,lut.closed)||
        !Number.isFinite(fromT)||fromT<0||fromT>1||!Number.isFinite(toT)||toT<0||toT>1||
        !options||!options.worldOrigin||!axes.every(k=>Number.isFinite(options.worldOrigin[k]))||
        options.maxPieces!==undefined&&(!Number.isInteger(options.maxPieces)||options.maxPieces<1||options.maxPieces>256))
        throw Error('Invalid frozen-frame compiler settings.');
    const m=snapshotAffineLinear(options.worldLinear),origin={...options.worldOrigin};
    const locate=(t:number)=>{const scaled=t*lut.segments,segment=Math.min(lut.segments-1,Math.floor(scaled));
        return Object.freeze({segment,u:scaled-segment});};
    const from=locate(fromT),to=locate(toT),pieces:FrozenFrameSweepPiece[]=[];
    let covered=from,visited=0,knotBridges=0,adaptiveBridges=0;
    const finish=(reason:FrozenFrameCompileResult['reason']):FrozenFrameCompileResult=>
        Object.freeze({model:'ideal-fixed-up-world-chords',status:reason==='proved'?'bounded':'unresolved',
            reason,pieces:Object.freeze(pieces),from,to,covered,visited,knotBridges,adaptiveBridges,
            bridgeModel:adaptive?'shortest-fixed-pivot-orbit-fallback':'full-orbit'});
    const columns=[{x:m[0],y:m[3],z:m[6]},{x:m[1],y:m[4],z:m[7]},{x:m[2],y:m[5],z:m[8]}];
    const dot=(a:V3,b:V3)=>a.x*b.x+a.y*b.y+a.z*b.z;
    // Proper rigid transform only; reflection, scale and shear are not
    // supported. Near-unit floating rotations are orthonormalized for the
    // ideal frame; model allowance must cover any native difference.
    if(columns.some((v,i)=>Math.abs(dot(v,v)-1)>1e-8||
        columns.some((w,j)=>i!==j&&Math.abs(dot(v,w))>1e-8))||
        Math.abs(dot(M.cross(columns[0],columns[1]),columns[2])-1)>1e-8)
        return finish('unsupported-transform');
    if(!allowKnots&&from.segment!==to.segment)return finish('knot-transition');
    if(allowKnots&&((lut.closed&&!allowClosed)||
        (fromT!==toT&&(options.direction??1)!==(toT>fromT?1:-1))))
        return finish('knot-transition');
    // Reserve every bridge up front. At least one cubic piece per
    // visited segment is required, even for exact-knot endpoints.
    const transitions=Math.abs(to.segment-from.segment),maxPieces=options.maxPieces??256;
    if(allowKnots&&2*transitions+1>maxPieces)return finish('budget');
    const right=M.norm(columns[0]),forward=M.norm(M.cross(right,columns[1])),
        correctedUp=M.cross(forward,right);
    const rotate=(p:V3)=>M.add(M.add(M.mul(right,p.x),M.mul(correctedUp,p.y)),M.mul(forward,p.z));
    const world=(p:V3)=>M.add(origin,applyAffineLinear(m,p));
    const enclosure=primitiveEnclosure(localShape);
    // Derive pivot radius from actual geometry, never a caller estimate.
    const radius=up((enclosure.radius+M.mag(enclosure.center))*(1+1e-7));
    if(!Number.isFinite(radius)||radius<=0||radius>100)return finish('sweep-domain');
    const plan=planPiecewisePoseEnvelope(lut,fromT,toT,{...options,maxPieces:maxPieces-(allowKnots?transitions:0),
        worldLinear:m,pivotRadius:radius});
    visited=plan.visited;
    const bounded=(p:V3)=>axes.every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<=1e5);
    let previousSegment:number|null=null;
    for(const piece of plan.pieces){
        const e=piece.envelope,start=world(e.start),end=world(e.end);
        if(!bounded(start)||!bounded(end)||piece.totalPadding>100)return finish('sweep-domain');
        const controls=M.segment(lut.knots,piece.segment,lut.closed);
        const f=M.norm(M.mul(M.bezierTangent(...controls,piece.frame.referenceU),plan.direction));
        const r=M.norm(M.cross(plan.upHint,f)),u=M.cross(f,r);
        if([r,u,f].some(v=>!axes.every(k=>Number.isFinite(v[k]))||Math.abs(dot(v,v)-1)>1e-8))
            return finish('sweep-domain');
        const vector=(v:V3)=>rotate(M.add(M.add(M.mul(r,v.x),M.mul(u,v.y)),M.mul(f,v.z)));
        const point=(v:V3)=>Object.freeze(M.add(start,vector(v)));
        let shape:ProximityPrimitive;
        if(localShape.kind==='sphere')shape={kind:'sphere',center:point(localShape.center),radius:localShape.radius};
        else if(localShape.kind==='capsule')shape={kind:'capsule',capsule:Object.freeze({
            a:point(localShape.capsule.a),b:point(localShape.capsule.b),radius:localShape.capsule.radius})};
        else{
            const b=localShape.box;
            const worldAxes:[V3,V3,V3]=[vector(b.axes[0]),vector(b.axes[1]),vector(b.axes[2])];
            worldAxes.forEach(v=>Object.freeze(v));Object.freeze(worldAxes);
            shape={kind:'obb',box:Object.freeze({center:point(b.center),half:Object.freeze({...b.half}),axes:worldAxes})};
        }
        try{primitiveEnclosure(shape);}catch{return finish('sweep-domain');}
        if(previousSegment!==null&&previousSegment!==piece.segment){
            // The knot must be the identical pivot of both pieces.
            // Never silently bridge a positional gap or invent motion.
            const previous=pieces[pieces.length-1].end;
            if(!allowKnots||Math.abs(previousSegment-piece.segment)!==1||
                !axes.every(k=>previous[k]===start[k]))return finish('knot-transition');
            const center=Object.freeze({...start});
            const knot=Math.max(previousSegment,piece.segment);
            const bound=adaptive?analyzeKnotFrameContinuity(M.segment(lut.knots,knot-1,lut.closed),
                M.segment(lut.knots,knot,lut.closed),{upHint:plan.upHint,direction:plan.direction,
                    minUpCross:options.minUpCross}):null;
            const bridge=selectFixedPivotBridge(center,radius,pieces[pieces.length-1],bound,options.tolerance);
            pieces.push(bridge.piece);
            if(bridge.adaptive)adaptiveBridges++;
            knotBridges++;
        }
        pieces.push(Object.freeze({start:Object.freeze(start),end:Object.freeze(end),
            shape:Object.freeze(shape),padding:piece.totalPadding}));
        previousSegment=piece.segment;
        covered=Object.freeze({segment:piece.segment,u:e.to});
    }
    if(plan.status==='bounded'&&allowKnots&&knotBridges!==transitions)return finish('knot-transition');
    return finish(plan.reason);
}


/** Shared stationary bridge construction. Only the explicit shortest
 * rotation model supplies a continuity bound; otherwise retain orbit.
 * The incoming endpoint envelope already includes its frame/position
 * discrepancy. Native world reconstruction is still not certified. */
function selectFixedPivotBridge(center:Readonly<V3>,radius:number,incoming:FrozenFrameSweepPiece,
    bound:KnotFrameContinuity|null,tolerance:number):{piece:FrozenFrameSweepPiece;adaptive:boolean}{
    let shape:ProximityPrimitive=Object.freeze({kind:'sphere',center,radius}),padding=0,adaptive=false;
    if(bound?.status==='bounded'&&bound.classification!=='reversal'&&bound.frameUpper<2){
        const candidate=up(incoming.padding+up(radius*bound.frameUpper));
        if(Number.isFinite(candidate)&&candidate<=tolerance&&candidate<=100){
            const delta=M.sub(center,incoming.start),shift=(p:V3)=>Object.freeze(M.add(p,delta));
            const a=incoming.shape;
            let translated:ProximityPrimitive;
            if(a.kind==='sphere')translated={kind:'sphere',center:shift(a.center),radius:a.radius};
            else if(a.kind==='capsule')translated={kind:'capsule',capsule:Object.freeze({
                a:shift(a.capsule.a),b:shift(a.capsule.b),radius:a.capsule.radius})};
            else translated={kind:'obb',box:Object.freeze({...a.box,center:shift(a.box.center)})};
            try{primitiveEnclosure(translated);shape=Object.freeze(translated);padding=candidate;adaptive=true;}
            catch{/* retain orbit fallback */}
        }
    }
    return {piece:Object.freeze({start:center,end:center,shape,padding}),adaptive};
}
/** Compare the last cubic's end to the first cubic's start. Reverse
 * travel swaps incoming/outgoing without changing the parameter sides.
 * This is an endpoint-only ideal frame bound, not native seam evidence. */
export function analyzeClosedLoopSeamContinuity(lut:ArcLUT,options:KnotFrameContinuityOptions):KnotFrameContinuity{
    if(!lut||!lut.closed||!Array.isArray(lut.knots)||!Number.isInteger(lut.segments)||lut.segments<1||
        lut.segments!==M.segmentCount(lut.knots,true))throw Error('Invalid closed-loop seam LUT.');
    return analyzeKnotFrameContinuity(M.segment(lut.knots,lut.segments-1,true),
        M.segment(lut.knots,0,true),options);
}

/** Closed-loop range with explicit seam crossing. wrap=false preserves
 * the selected parameter side at 0/1. wrap=true crosses the seam once;
 * equal parameters mean one lap, except 1->0 (forward) or 0->1
 * (reverse), which are a seam-side change at a stationary pivot.
 * Only monotone, at most one-lap ranges are supported. */
export interface ClosedLoopFrozenFrameOptions extends FrozenFrameCompileOptions{
    readonly wrap:boolean;
}
export interface ClosedLoopFrozenFrameResult extends FrozenFrameCompileResult{
    readonly wrap:boolean;
    readonly seamBridges:number;
    /** Subset of seamBridges selected by the shortest-rotation model. */
    readonly adaptiveSeamBridges:number;
    /** Last consecutively covered span: 0 before the seam, 1 after it. */
    readonly coveredSpan:0|1;
}
/** Experimental offline compiler, with one shared subdivision/piece
 * budget over both sides. All internal knots and the seam use full
 * orbit guards; there is no assumption about native seam interpolation. */
export function compileClosedLoopFrozenFramePieces(lut:ArcLUT,fromT:number,toT:number,
    localShape:ProximityPrimitive,options:ClosedLoopFrozenFrameOptions):ClosedLoopFrozenFrameResult{
    return compileClosedLoopFrozenFrameModel(lut,fromT,toT,localShape,options,false);
}
/** Explicit opt-in shortest rotation at fixed pivots for internal knots
 * AND the seam, with the same full-orbit fallback and shared budgets.
 * No native interpolation, moving pivot or runtime clearance claim. */
export function compileAdaptiveClosedLoopFrozenFramePieces(lut:ArcLUT,fromT:number,toT:number,
    localShape:ProximityPrimitive,options:ClosedLoopFrozenFrameOptions):ClosedLoopFrozenFrameResult{
    return compileClosedLoopFrozenFrameModel(lut,fromT,toT,localShape,options,true);
}
function compileClosedLoopFrozenFrameModel(lut:ArcLUT,fromT:number,toT:number,
    localShape:ProximityPrimitive,options:ClosedLoopFrozenFrameOptions,adaptive:boolean):ClosedLoopFrozenFrameResult{
    if(!lut||!lut.closed||!Array.isArray(lut.knots)||!Number.isInteger(lut.segments)||lut.segments<1||
        lut.segments!==M.segmentCount(lut.knots,true)||
        !Number.isFinite(fromT)||fromT<0||fromT>1||!Number.isFinite(toT)||toT<0||toT>1||
        !options||typeof options.wrap!=='boolean'||!options.worldOrigin||
        !axes.every(k=>Number.isFinite(options.worldOrigin[k]))||
        !options.upHint||!axes.every(k=>Number.isFinite(options.upHint[k]))||
        !Number.isFinite(options.tolerance)||options.tolerance<=0||
        options.direction!==undefined&&options.direction!==1&&options.direction!==-1||
        options.minUpCross!==undefined&&(!Number.isFinite(options.minUpCross)||options.minUpCross<=0||options.minUpCross>=1))
        throw Error('Invalid closed-loop frozen-frame settings.');
    const maxPieces=options.maxPieces??256,maxNodes=options.maxNodes??2048,maxDepth=options.maxDepth??16;
    if(!Number.isInteger(maxPieces)||maxPieces<1||maxPieces>256||
        !Number.isInteger(maxNodes)||maxNodes<1||maxNodes>65535||
        !Number.isInteger(maxDepth)||maxDepth<0||maxDepth>24)
        throw Error('Invalid closed-loop frozen-frame budget.');
    const m=snapshotAffineLinear(options.worldLinear),origin={...options.worldOrigin},hint={...options.upHint},
        direction=options.direction??1;
    const locate=(t:number):Readonly<CubicPathLocation>=>{
        const scaled=t*lut.segments,segment=Math.min(lut.segments-1,Math.floor(scaled));
        return Object.freeze({segment,u:scaled-segment});
    };
    const from=locate(fromT),to=locate(toT),pieces:FrozenFrameSweepPiece[]=[];
    let covered=from,visited=0,knotBridges=0,seamBridges=0,adaptiveBridges=0,adaptiveSeamBridges=0,coveredSpan:0|1=0;
    const finish=(reason:FrozenFrameCompileResult['reason']):ClosedLoopFrozenFrameResult=>
        Object.freeze({model:'ideal-fixed-up-world-chords',status:reason==='proved'?'bounded':'unresolved',
            reason,from,to,covered,visited,pieces:Object.freeze(pieces),knotBridges,adaptiveBridges,
            bridgeModel:adaptive?'shortest-fixed-pivot-orbit-fallback':'full-orbit',wrap:options.wrap,seamBridges,adaptiveSeamBridges,coveredSpan});
    if(options.wrap?direction*(toT-fromT)>0:direction*(toT-fromT)<0)return finish('knot-transition');
    const args={...options,worldLinear:m,worldOrigin:origin,upHint:hint,direction};
    const append=(r:FrozenFrameCompileResult)=>{
        pieces.push(...r.pieces);visited+=r.visited;knotBridges+=r.knotBridges;adaptiveBridges+=r.adaptiveBridges;covered=r.covered;
    };
    if(!options.wrap){
        const one=compileFrozenFrameModel(lut,fromT,toT,localShape,args,true,adaptive,true);
        append(one);return finish(one.reason);
    }
    // Reserve a seam piece and at least one post-seam cubic piece;
    // the second span consumes only the remaining actual work budget.
    if(maxPieces<3||maxNodes<2)return finish('budget');
    const seamOut=direction===1?1:0,seamIn=direction===1?0:1;
    const first=compileFrozenFrameModel(lut,fromT,seamOut,localShape,
        {...args,maxPieces:maxPieces-2,maxNodes:maxNodes-1},true,adaptive,true);
    append(first);
    if(first.status!=='bounded')return finish(first.reason);
    const remaining=maxPieces-pieces.length-1,remainingNodes=maxNodes-visited;
    if(remaining<1||remainingNodes<1)return finish('budget');
    const second=compileFrozenFrameModel(lut,seamIn,toT,localShape,
        {...args,maxPieces:remaining,maxNodes:remainingNodes},true,adaptive,true);
    if(!second.pieces.length){visited+=second.visited;return finish(second.reason==='proved'?'knot-transition':second.reason);}
    const end=pieces[pieces.length-1]?.end,start=second.pieces[0].start;
    // No tolerance-based snap: both spans must meet at the same pivot.
    if(!end||!axes.every(k=>end[k]===start[k])){
        visited+=second.visited;return finish('knot-transition');
    }
    const enclosure=primitiveEnclosure(localShape),
        radius=up((enclosure.radius+M.mag(enclosure.center))*(1+1e-7));
    if(!Number.isFinite(radius)||radius<=0||radius>100){visited+=second.visited;return finish('sweep-domain');}
    const center=Object.freeze({...start});
    const bound=adaptive?analyzeClosedLoopSeamContinuity(lut,{upHint:hint,direction,
        minUpCross:options.minUpCross}):null;
    const bridge=selectFixedPivotBridge(center,radius,pieces[pieces.length-1],bound,options.tolerance);
    pieces.push(bridge.piece);
    if(bridge.adaptive){adaptiveSeamBridges=1;adaptiveBridges++;}
    seamBridges=1;coveredSpan=1;append(second);
    return finish(second.reason);
}

/** Check that the engine's observed world quaternion basis agrees with the
 * affine linear map used for positions. This is an eligibility witness,
 * not an interval proof of native floating-point arithmetic. */
export function inspectFixedUpWorldBasis(matrix:AffineLinearMetric,worldAxes:readonly V3[]):
    Readonly<{status:'eligible';localUp:Readonly<V3>}|{status:'unsupported-transform'}>{
    const m=snapshotAffineLinear(matrix);
    const columns=[{x:m[0],y:m[3],z:m[6]},{x:m[1],y:m[4],z:m[7]},{x:m[2],y:m[5],z:m[8]}];
    const dot=(a:V3,b:V3)=>a.x*b.x+a.y*b.y+a.z*b.z;
    const reject=()=>Object.freeze({status:'unsupported-transform' as const});
    if(!Array.isArray(worldAxes)||worldAxes.length!==3||
        worldAxes.some(v=>!v||!axes.every(k=>Number.isFinite(v[k])))||
        columns.some((v,i)=>Math.abs(dot(v,v)-1)>1e-8||
            columns.some((w,j)=>i!==j&&Math.abs(dot(v,w))>1e-8))||
        Math.abs(dot(M.cross(columns[0],columns[1]),columns[2])-1)>1e-8||
        worldAxes.some((v,i)=>Math.abs(dot(v,v)-1)>1e-6||M.mag(M.sub(v,columns[i]))>1e-6))
        return reject();
    const right=M.norm(columns[0]),forward=M.norm(M.cross(right,columns[1])),
        correctedUp=M.cross(forward,right);
    return Object.freeze({status:'eligible' as const,localUp:Object.freeze({
        x:right.y,y:correctedUp.y,z:forward.y})});
}
/** Ideal World-Up axes, following the same forward/negative-Z convention
 * as the restricted SplineAnimate World-Up model. No fallback branch. */
export function idealWorldUpAxes(worldTangent:V3,direction:1|-1):readonly V3[]|null{
    if(!worldTangent||!axes.every(k=>Number.isFinite(worldTangent[k]))||
        direction!==1&&direction!==-1||M.mag(worldTangent)<=M.EPS)return null;
    const forward=M.norm(M.mul(worldTangent,direction)),upHint={x:0,y:1,z:0};
    const raw=M.cross(upHint,forward);
    if(M.mag(raw)<=.05)return null;
    const right=M.norm(raw),correctedUp=M.cross(forward,right);
    return [right,correctedUp,forward];
}

/** Point sample of the SAME ideal frame convention used by the frozen
 * compiler. Binary64 evaluation only; not an outward interval bound. */
export function sampleIdealFrozenFrame(lut:ArcLUT,progress:number,matrix:AffineLinearMetric,
    origin:V3,localUp:V3,direction:1|-1){
    if(!lut||lut.segments<1||!Number.isFinite(progress)||progress<0||progress>1||
        !origin||!localUp||!axes.every(k=>Number.isFinite(origin[k])&&Number.isFinite(localUp[k]))||
        (direction!==1&&direction!==-1))throw Error('Invalid ideal frame sample.');
    const m=snapshotAffineLinear(matrix),columns=[{x:m[0],y:m[3],z:m[6]},
        {x:m[1],y:m[4],z:m[7]},{x:m[2],y:m[5],z:m[8]}];
    if(inspectFixedUpWorldBasis(m,columns).status!=='eligible')return null;
    const right=M.norm(columns[0]),forward=M.norm(M.cross(right,columns[1])),
        correctedUp=M.cross(forward,right);
    const rotate=(p:V3)=>M.add(M.add(M.mul(right,p.x),M.mul(correctedUp,p.y)),M.mul(forward,p.z));
    const t=M.parameterAtDistance(lut,progress*lut.total),scaled=t*lut.segments,
        segment=Math.min(lut.segments-1,Math.floor(scaled)),u=scaled-segment;
    const controls=M.segment(lut.knots,segment,lut.closed),derivative=M.bezierTangent(...controls,u);
    if(M.mag(derivative)<=M.EPS)return null;
    const f=M.norm(M.mul(derivative,direction)),cross=M.cross(M.norm(localUp),f);
    if(M.mag(cross)<=.05)return null;
    const r=M.norm(cross),up=M.cross(f,r);
    return {position:M.add(origin,applyAffineLinear(m,M.bezier(...controls,u))),
        axes:[rotate(r),rotate(up),rotate(f)],segment,u};
}
/** Sampled point displacement estimate: translation plus Frobenius
 * matrix difference times pivot radius. Exact-arithmetic inequality for
 * the supplied sample matrices, NOT a certified floating-point bound or
 * an estimate of unobserved samples. */
export function measureFrozenFrameSampleError(idealPosition:V3,idealAxes:readonly V3[],
    observedPosition:V3,observedAxes:readonly V3[],pivotRadius:number){
    if(!Number.isFinite(pivotRadius)||pivotRadius<0||pivotRadius>100||
        idealAxes.length!==3||observedAxes.length!==3||
        [idealPosition,observedPosition,...idealAxes,...observedAxes].some(p=>!p||!axes.every(k=>Number.isFinite(p[k]))))
        throw Error('Invalid frozen-frame sample error input.');
    const positionError=M.mag(M.sub(idealPosition,observedPosition));
    const axisErrors=idealAxes.map((v,i)=>M.mag(M.sub(v,observedAxes[i])));
    const frameError=Math.hypot(...axisErrors);
    const pointErrorEstimate=positionError+pivotRadius*frameError;
    if(!Number.isFinite(pointErrorEstimate))throw Error('Frozen-frame sample error overflow.');
    return Object.freeze({positionError,frameError,pointErrorEstimate,maxAxisError:Math.max(...axisErrors)});
}
