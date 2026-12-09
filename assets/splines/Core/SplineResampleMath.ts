/** Non-destructive spline topology resampling.
 *
 * A new independent spline is fitted to the original Bezier geometry using
 * uniform arc-distance samples. For each target span a cubic least-squares
 * fit minimizes deviation at points along the ORIGINAL arc. Endpoints are
 * pinned, the two control vectors are solved independently (Broken mode),
 * and sampled error is measured in the selected local/world metric.
 *
 * Default deviation is a dense sample estimate. Opt-in continuous mode
 * proves a complete paired-parametric bound on reconstructed cubics,
 * or rejects the result. Neither mode computes exact Hausdorff distance.
 * Continuous world mode uses an explicit shared affine linear map, not
 * arbitrary metric callbacks. The source stays untouched.
 */
import * as M from './SplineMath';
import {applyAffineLinear,snapshotAffineLinear,buildArcCubicCorrespondence,boundPiecewiseCubicDeviation,detectAdaptiveCornerAnchors,DEFAULT_ADAPTIVE_CORNER_ANGLE,verifyAdaptiveCornerDirections,createPiecewiseDeviationSession,createArcCorrespondenceSession} from './SplineCubicDeviation';
import type {AffineLinearMetric,CubicDeviationOptions,PiecewiseDeviationBound,CubicControls,PiecewiseProofCacheStats,ArcCorrespondenceCacheStats} from './SplineCubicDeviation';
export interface ResampleOptions {
    mode:'count'|'spacing';
    target:number;
    tolerance:number;
    space?:'local'|'world';
    samplesPerCurve?:number;
    /** Opt-in continuous proof; default remains sampled. */
    errorMode?:'sampled'|'continuous';
    continuousBudget?:CubicDeviationOptions;
     /** Required for continuous world mode; row-major shared affine linear part. */
    worldLinear?:AffineLinearMetric;
}
export interface ResampleResult {
    knots:M.KnotData[];
    count:number;
    closed:boolean;
    sourceLength:number;
    actualSpacing:number;
    estimatedMaxError:number;
    testSamples:number;
    /** Present only for an accepted continuous-mode result. */
    continuousBound?:PiecewiseDeviationBound;
}
const localMetric=(p:M.V3):M.V3=>p;
const AXES=['x','y','z'] as const;
const finite=(p:M.V3):boolean=>!!p&&AXES.every(k=>Number.isFinite(p[k]));
const validKnot=(k:M.KnotData):boolean=>!!k&&finite(k.position)&&
    finite(k.tangentIn)&&finite(k.tangentOut)&&Number.isFinite(k.mode);
const point=(x=0,y=0,z=0):M.V3=>({x,y,z});
const addScaled=(v:M.V3,s:number,out:M.V3):void=>{
    out.x+=s*v.x;out.y+=s*v.y;out.z+=s*v.z;
};
const triple=(v:M.V3,w:M.V3,s:number):M.V3=>
    point(v.x+s*w.x,v.y+s*w.y,v.z+s*w.z);
const cubic=(a:M.V3,b:M.V3,c:M.V3,d:M.V3,t:number):M.V3=>
    M.bezier(a,b,c,d,t);
function solveSpan(lut:M.ArcLUT,start:number,end:number,samples:number,pinEndpoints=false,anchorStart?:M.V3,anchorEnd?:M.V3,startDirection?:M.V3,endDirection?:M.V3):
    {p0:M.V3;p1:M.V3;p2:M.V3;p3:M.V3}{
    const p0=anchorStart??(pinEndpoints&&start===0?lut.knots[0].position:M.sampleDistance(lut,start).position);
    const p3=anchorEnd??(pinEndpoints&&end===lut.total?lut.knots[lut.closed?0:lut.knots.length-1].position:M.sampleDistance(lut,end).position);
    let aa=0,ab=0,bb=0;
    const va=point(),vb=point();
    for(let i=1;i<samples;i++){
        const u=i/samples,one=1-u;
        const w0=one*one*one,w1=3*one*one*u;
        const w2=3*one*u*u,w3=u*u*u;
        const desired=M.sampleDistance(lut,start+(end-start)*u).position;
        const residual=point(desired.x-w0*p0.x-w3*p3.x,
            desired.y-w0*p0.y-w3*p3.y,
            desired.z-w0*p0.z-w3*p3.z);
        aa+=w1*w1;ab+=w1*w2;bb+=w2*w2;
        addScaled(residual,w1,va);addScaled(residual,w2,vb);
    }
    const det=aa*bb-ab*ab;
    if(!(det>1e-12))throw Error('Spline resample cubic fit is singular.');
    let p1=point((va.x*bb-vb.x*ab)/det,(va.y*bb-vb.y*ab)/det,
        (va.z*bb-vb.z*ab)/det);
    let p2=point((vb.x*aa-va.x*ab)/det,(vb.y*aa-va.y*ab)/det,
        (vb.z*aa-va.z*ab)/det);
    if(startDirection||endDirection){
        // Fit endpoint-relative offsets. A constrained handle is a positive
        // scalar times its limiting travel ray (incoming ray is negated).
        const a=M.sub(va,M.add(M.mul(p0,aa),M.mul(p3,ab)));
        const b=M.sub(vb,M.add(M.mul(p0,ab),M.mul(p3,bb)));
        const d=startDirection,e=endDirection?M.mul(endDirection,-1):undefined;
        const scale=Math.max(Math.hypot(...AXES.map(k=>p3[k]-p0[k])),
            Math.hypot(...AXES.map(k=>p1[k]-p0[k])),Math.hypot(...AXES.map(k=>p2[k]-p3[k])));
        // Positive floor avoids reversed/zero handles at protected corners.
        // If rounding loses the ray, the independent direction check rejects it.
        const floor=scale*1e-5;
        if(!Number.isFinite(floor)||floor<=0)throw Error('Invalid constrained corner fit scale.');
        let x:M.V3,y:M.V3;
        if(d&&e){
            const g=ab*M.dot(d,e),h=M.dot(d,a),j=M.dot(e,b),den=aa*bb-g*g;
            if(!(den>1e-12))throw Error('Singular constrained corner fit.');
            const u=(h*bb-j*g)/den,v=(j*aa-h*g)/den;
            const candidates=[[floor,Math.max(floor,(j-g*floor)/bb)],[Math.max(floor,(h-g*floor)/aa),floor]];
            if(u>=floor&&v>=floor)candidates.push([u,v]);
            const cost=([s,t]:number[])=>aa*s*s+2*g*s*t+bb*t*t-2*h*s-2*j*t;
            candidates.sort((a,b)=>cost(a)-cost(b));
            x=M.mul(d,candidates[0][0]);y=M.mul(e,candidates[0][1]);
        }else if(d){
            const u=Math.max(floor,M.dot(d,M.sub(a,M.mul(b,ab/bb)))/(aa-ab*ab/bb));
            x=M.mul(d,u);y=M.mul(M.sub(b,M.mul(x,ab)),1/bb);
        }else{
            const v=Math.max(floor,M.dot(e!,M.sub(b,M.mul(a,ab/aa)))/(bb-ab*ab/aa));
            y=M.mul(e!,v);x=M.mul(M.sub(a,M.mul(y,ab)),1/aa);
        }
        p1=M.add(p0,x);p2=M.add(p3,y);
    }
    if(![p0,p1,p2,p3].every(finite))
        throw Error('Spline resample produced non-finite control points.');
    return {p0,p1,p2,p3};
}
export function resampleSpline(
    source:readonly M.KnotData[],
    closed:boolean,
    options:ResampleOptions,
    metric:(p:M.V3)=>M.V3=localMetric,
):ResampleResult {
    if(typeof closed!=='boolean'||!Array.isArray(source)||
       source.length<2||source.length>512||source.some(k=>!validKnot(k)))
        throw Error('Resample requires 2–512 finite source Knots.');
    if(!options||!['count','spacing'].includes(options.mode)||
       !Number.isFinite(options.target)||!Number.isFinite(options.tolerance)||
       options.tolerance<0.0001||options.tolerance>10000)
        throw Error('Resample requires a mode, target and tolerance between 0.0001 and 10000.');
    if(typeof metric!=='function')
        throw Error('Invalid resample metric.');
    if(options.space!==undefined&&options.space!=='local'&&options.space!=='world')
        throw Error('Resample metric must be local or world.');
    if(options.errorMode!==undefined&&options.errorMode!=='sampled'&&options.errorMode!=='continuous')
        throw Error('Invalid Resample error mode.');
    const continuous=options.errorMode==='continuous';
    if(continuous&&metric!==localMetric)
        throw Error('Continuous Resample requires the built-in local metric or explicit affine world matrix; custom callback is unsupported.');
    if(options.worldLinear!==undefined&&(!continuous||options.space!=='world'))
        throw Error('Explicit affine world metric requires continuous world Resample.');
    if(continuous&&options.space==='world'&&options.worldLinear===undefined)
        throw Error('Continuous Resample requires the built-in local metric or explicit affine world matrix.');
    const worldLinear=options.worldLinear===undefined?undefined:snapshotAffineLinear(options.worldLinear);
    if(worldLinear)metric=p=>applyAffineLinear(worldLinear,p);
    if(!continuous&&options.continuousBudget!==undefined)
        throw Error('Continuous budget requires continuous Resample mode.');
    const steps=Math.max(32,Math.min(256,Math.floor(options.samplesPerCurve??64)));
    const segments=closed?source.length:source.length-1;
    if(steps*segments>65536)
        throw Error('Spline exceeds 65536 arc samples; reduce source Knot count.');
    const lut=M.buildArcLUT(source.slice(),closed,steps,metric);
    const length=lut.total;
    if(!Number.isFinite(length)||length<=1e-6)
        throw Error('Cannot resample a zero-length or invalid spline.');
    let count:number;
    if(options.mode==='count'){
        if(!Number.isInteger(options.target))throw Error('Resample Knot count must be an integer.');
        count=options.target;
    }else{
        if(options.target<=0||options.target>1e6)
            throw Error('Resample target spacing must be between 0 and 1000000.');
        count=closed?Math.ceil(length/options.target):Math.ceil(length/options.target)+1;
    }
    if(!Number.isInteger(count)||count<(closed?3:2)||count>128)
        throw Error('Resample Knot count must be 2–128 (open) or 3–128 (closed).');
    const spanCount=closed?count:count-1;
    const distanceSpan=length/spanCount;
    const boundaries=Array.from({length:spanCount+1},(_,i)=>continuous&&i===spanCount?length:distanceSpan*i);
    const spans=[] as ReturnType<typeof solveSpan>[];
    for(let i=0;i<spanCount;i++)
        spans.push(solveSpan(lut,boundaries[i],boundaries[i+1],24,continuous));
    const knots:M.KnotData[]=[];
    for(let i=0;i<count;i++){
        const prev=spans[(i-1+spanCount)%spanCount],next=spans[i%spanCount];
        const pos=!closed&&i===count-1?prev.p3:next.p0;
        const incoming=closed||i>0?M.sub(prev.p2,prev.p3):point();
        const outgoing=closed||i<spanCount?M.sub(next.p1,next.p0):point();
        knots.push({position:point(pos.x,pos.y,pos.z),
            tangentIn:incoming,tangentOut:outgoing,
            mode:4,tension:1/3});
    }
    // Certify the actual returned knot offsets after reconstruction, not the
    // intermediate least-squares controls, which can differ at the seam.
    let continuousBound:PiecewiseDeviationBound|undefined;
    const finalControls=continuous?Array.from({length:spanCount},(_,i)=>M.segment(knots,i,closed)):undefined;
    if(finalControls){
        const sourceControls=Array.from({length:lut.segments},(_,i)=>M.segment(lut.knots,i,closed));
        const correspondence=buildArcCubicCorrespondence(lut,boundaries);
        continuousBound=boundPiecewiseCubicDeviation(sourceControls,finalControls,correspondence.pieces,options.tolerance,
            {maxDepth:options.continuousBudget?.maxDepth,maxNodes:options.continuousBudget?.maxNodes??65535,closed,worldLinear});
        if(continuousBound.status!=='within')
            throw Error('Continuous Resample deviation '+continuousBound.status+' ('+continuousBound.reason+
                '); tolerance not proved. Increase Knot count, tolerance or proof budget.');
    }
    let maxError=0,testSamples=0;
    // Deliberately compare corresponding equal-arc fractions. This is a
    // conservative sampled *parametric* deviation, not a proven global bound.
    for(let i=0;i<spanCount;i++){
        const seg=spans[i];
        for(let j=0;j<=48;j++){
            const u=j/48,d=continuous?boundaries[i]+(boundaries[i+1]-boundaries[i])*u:distanceSpan*(i+u);
            const fitted=finalControls?M.bezier(...finalControls[i],u):cubic(seg.p0,seg.p1,seg.p2,seg.p3,u);
            const original=M.sampleDistance(lut,Math.min(length,d)).position;
            const measuredA=metric(original),measuredB=metric(fitted);
            if(!finite(measuredA)||!finite(measuredB))
                throw Error('Resample error metric produced non-finite coordinates.');
            maxError=Math.max(maxError,M.distance(measuredA,measuredB));
            testSamples++;
        }
    }
    if(!continuous&&maxError>options.tolerance)
        throw Error('Resample deviation '+maxError.toFixed(5)+
            ' exceeds tolerance '+options.tolerance+'. Increase Knot count or tolerance.');
    return {knots,count,closed,sourceLength:length,
        actualSpacing:distanceSpan,estimatedMaxError:maxError,testSamples,...(continuousBound?{continuousBound}:{})};
}

/** Adaptive fitting with nonuniform arc-distance span boundaries.
 * Start with the minimum topology, split the span containing a proven
 * violation, and re-prove the complete reconstructed curve. This is a
 * bounded greedy search, not a globally minimal-knot optimizer.
 */
export interface AdaptiveResampleOptions {
    tolerance:number;
    space?:'local'|'world';
    worldLinear?:AffineLinearMetric;
    samplesPerCurve?:number;
    maxKnots?:number;
    maxFits?:number;
    /** Aggregate correspondence/proof work across all attempts. */
    maxProofWork?:number;
    maxDepth?:number;
    /** Optional post-proof merge trials, sharing the original work limits. 0 disables. */
    maxRefinementAttempts?:number;
    /** Protect authored turns at or above this angle (default 45°, 0 disables). */
    cornerAngleDegrees?:number;
    /** Per-cache entry cap; zero disables reuse. Omit for workload-aware default. */
    proofCacheEntries?:number;
    /** Maximum stored correspondence pieces; zero selects original sweep. Omit for workload-aware default. */
    correspondenceCachePieces?:number;
    /** Adaptive (default) skips first candidate; overlap also skips candidates
     * with no unchanged adjacent boundary pair. stableSpans limits lookup
     * and admission to exactly matching spans. Experimental Core policies. */
    cacheAdmission?:'adaptive'|'eager'|'overlap'|'stableSpans';
}
export interface AdaptiveResampleResult extends ResampleResult {
    continuousBound:PiecewiseDeviationBound;
    /** Approximate source chord distances, including both endpoints. */
    adaptiveBoundaries:number[];
    adaptiveCache:PiecewiseProofCacheStats;
    correspondenceCache:ArcCorrespondenceCacheStats;
    adaptiveWork:{attempts:number;fits:number;proofWork:number;proofNodes:number;knotBoundarySplits:number;
        refinementAttempts:number;removedKnots:number;refinementLimited:boolean;witnessPositionSplits:number;protectedCorners:number};
}
/** Conservative capacity heuristic, in entries/pieces (not heap bytes).
 * Two source-cell passes for proof and four for correspondence, bounded
 * by the original defaults and logical work budget. Small inputs need
 * not retain thousands of entries; explicit caller caps remain authoritative.
 */
export function adaptiveCacheCapacity(arcCells:number,maxProofWork:number):{proofEntries:number;correspondencePieces:number} {
    if(!Number.isInteger(arcCells)||arcCells<1||arcCells>65536||
        !Number.isInteger(maxProofWork)||maxProofWork<1||maxProofWork>1048576)
        throw Error('Invalid Adaptive cache capacity workload.');
    return {proofEntries:Math.min(4096,maxProofWork,Math.max(128,arcCells*2)),
        correspondencePieces:Math.min(32768,maxProofWork,Math.max(256,arcCells*4))};
}
/** Exact shared distance span in two sorted candidate boundary lists.
 * A shared boundary alone is insufficient; both adjacent ends must match.
 * Linear scan, no per-piece keys, no heuristic floating-point comparison.
 * This predicts possible reuse, not proof identity (controls are checked
 * independently by the proof cache). Inputs are internal validated lists.
 */
function hasSharedCandidateSpan(previous:readonly number[],current:readonly number[]):boolean{
    let a=0,b=0;
    while(a+1<previous.length&&b+1<current.length){
        if(previous[a]===current[b]&&previous[a+1]===current[b+1])return true;
        if(previous[a+1]<current[b+1])a++;
        else if(previous[a+1]>current[b+1])b++;
        else{a++;b++;}
    }
    return false;
}
/** One eligibility bit per current span. Exact ordered boundary comparison
 * preserves shifted target indices and does not confuse shared endpoints
 * with shared spans. Previous candidate is a detached completed snapshot. */
function stableCandidateSpanMask(previous:readonly number[],current:readonly number[]):boolean[]{
    const mask=Array<boolean>(current.length-1).fill(false);
    let a=0,b=0;
    while(a+1<previous.length&&b+1<current.length){
        if(previous[a]===current[b]&&previous[a+1]===current[b+1])mask[b]=true;
        if(previous[a+1]<current[b+1])a++;
        else if(previous[a+1]>current[b+1])b++;
        else{a++;b++;}
    }
    return mask;
}
export function adaptiveResampleSpline(source:readonly M.KnotData[],closed:boolean,
    options:AdaptiveResampleOptions):AdaptiveResampleResult {
    if(typeof closed!=='boolean'||!Array.isArray(source)||source.length<(closed?3:2)||source.length>512||
        !Array.from(source).every(validKnot))throw Error('Adaptive Resample requires finite source Knots.');
    if(!options||!Number.isFinite(options.tolerance)||options.tolerance<.0001||options.tolerance>10000||
        (options.space!==undefined&&options.space!=='local'&&options.space!=='world'))
        throw Error('Invalid Adaptive Resample tolerance or space.');
    if((options.space==='world')!==(options.worldLinear!==undefined))
        throw Error('Adaptive Resample World requires an explicit affine matrix.');
    const matrix=options.worldLinear===undefined?undefined:snapshotAffineLinear(options.worldLinear);
    const metric=matrix?(p:M.V3)=>applyAffineLinear(matrix,p):localMetric;
    const maxKnots=options.maxKnots??128,maxFits=options.maxFits??256,
        maxProofWork=options.maxProofWork??262144,maxDepth=options.maxDepth??16,
        maxRefinementAttempts=options.maxRefinementAttempts??32;
    const minimum=closed?3:2,rawSteps=options.samplesPerCurve??64;
    if(!Number.isInteger(maxKnots)||maxKnots<minimum||maxKnots>128||
        !Number.isInteger(maxFits)||maxFits<1||maxFits>512||
        !Number.isInteger(maxProofWork)||maxProofWork<1||maxProofWork>1048576||
        !Number.isInteger(maxDepth)||maxDepth<0||maxDepth>24||
        !Number.isInteger(rawSteps)||rawSteps<4||rawSteps>256||
        !Number.isInteger(maxRefinementAttempts)||maxRefinementAttempts<0||maxRefinementAttempts>128)
        throw Error('Invalid Adaptive Resample work budget.');
    const steps=Math.max(32,rawSteps),segments=closed?source.length:source.length-1;
    if(steps*segments>65536)throw Error('Adaptive Resample exceeds arc sample budget.');
    const lut=M.buildArcLUT(source.slice(),closed,steps,metric),length=lut.total;
    if(!Number.isFinite(length)||length<=1e-6)throw Error('Cannot adaptively resample zero-length or invalid spline.');
    const sourceControls=Array.from({length:segments},(_,i)=>M.segment(lut.knots,i,closed));
    const admission=options.cacheAdmission??'adaptive';
    if(admission!=='adaptive'&&admission!=='eager'&&admission!=='overlap'&&admission!=='stableSpans')throw Error('Invalid Adaptive cache admission policy.');
    const deferFirst=admission!=='eager';
    const capacity=deferFirst?adaptiveCacheCapacity(steps*segments,maxProofWork):{proofEntries:4096,correspondencePieces:32768};
    const arcSession=createArcCorrespondenceSession(lut,options.correspondenceCachePieces??capacity.correspondencePieces,deferFirst);
    const proofSession=createPiecewiseDeviationSession(sourceControls,options.tolerance,{closed,worldLinear:matrix,maxDepth},options.proofCacheEntries??capacity.proofEntries,deferFirst);
    const corners=detectAdaptiveCornerAnchors(lut,options.cornerAngleDegrees??DEFAULT_ADAPTIVE_CORNER_ANGLE,matrix);
    const anchors=new Map(corners.map(c=>[c.distance,c]));
    if(closed&&anchors.has(0))anchors.set(length,anchors.get(0)!);
    // Keep the old seed when there are no corners. With protected corners,
    // start at their exact boundaries and fill only the minimum closed topology.
    const initialSpans=closed?3:1;
    const boundaries=corners.length?[0,...corners.filter(c=>c.distance>0).map(c=>c.distance),length]:
        Array.from({length:initialSpans+1},(_,i)=>i===initialSpans?length:length*i/initialSpans);
    while(boundaries.length-1<initialSpans){
        let longest=0;
        for(let i=1;i<boundaries.length-1;i++)
            if(boundaries[i+1]-boundaries[i]>boundaries[longest+1]-boundaries[longest])longest=i;
        const lo=boundaries[longest],hi=boundaries[longest+1],mid=lo+(hi-lo)*.5;
        if(!(mid>lo&&mid<hi))throw Error('Adaptive corner seed has no representable progress.');
        boundaries.splice(longest+1,0,mid);
    }
    if(boundaries.length-(closed?1:0)>maxKnots)
        throw Error('Adaptive Resample Knot limit reached: protected corners exceed Max Knots.');
    const cache=new Map<string,ReturnType<typeof solveSpan>>();
    let attempts=0,fits=0,proofWork=0,proofNodes=0,knotBoundarySplits=0;
    let refinementAttempts=0,removedKnots=0,refinementLimited=false,witnessPositionSplits=0;
    const authoredDistances=new Set<number>();
    for(let i=1;i<segments;i++)authoredDistances.add(lut.lengths[i*steps]);
    // Full-candidate proof, shared fitting cache and cumulative work budget.
    // Reconstruct every control from returned Knot offsets, including seam.
    let previousCandidate:readonly number[]=[];
    function evaluate(candidate:readonly number[]){
        const spanCount=candidate.length-1,count=closed?spanCount:spanCount+1;
        // Only exact adjacent spans shared with the immediately previous
        // completed candidate indicate likely reuse. A split/merge of the
        // entire path often offers none. Opt-in; do not alter default policy.
        const spanCacheMask=admission==='stableSpans'?stableCandidateSpanMask(previousCandidate,candidate):undefined;
        const allowCache=spanCacheMask?spanCacheMask.some(Boolean):admission!=='overlap'||hasSharedCandidateSpan(previousCandidate,candidate);
        const correspondence=arcSession.build(candidate,allowCache,spanCacheMask);
        const remaining=maxProofWork-proofWork;
        if(correspondence.pieces.length>Math.min(remaining,65535))
            throw Error('Adaptive Resample proof work budget exhausted; tolerance not proved.');
        const spans=[] as ReturnType<typeof solveSpan>[];
        for(let i=0;i<spanCount;i++){
            const start=candidate[i],end=candidate[i+1],key=start+':'+end;
            let span=cache.get(key);
            if(!span){
                if(fits>=maxFits)throw Error('Adaptive Resample fitting budget exhausted; tolerance not proved.');
                fits++;
                const a=anchors.get(start),b=anchors.get(end);
                span=solveSpan(lut,start,end,24,true,a?.position,b?.position,a?.outgoing,b?.incoming);
                cache.set(key,span);
            }
            spans.push(span);
        }
        const knots:M.KnotData[]=Array.from({length:count},(_,i)=>{
            const prev=spans[(i+spanCount-1)%spanCount],next=spans[i%spanCount];
            const pos=!closed&&i===count-1?prev.p3:next.p0;
            return {position:point(pos.x,pos.y,pos.z),mode:4,tension:1/3,
                tangentIn:closed||i>0?M.sub(prev.p2,prev.p3):point(),
                tangentOut:closed||i<spanCount?M.sub(next.p1,next.p0):point()};
        });
        const targetControls:CubicControls[]=Array.from({length:spanCount},(_,i)=>M.segment(knots,i,closed));
        for(const anchor of corners){
            const i=candidate.indexOf(anchor.distance);
            if(i<0||i>=knots.length)throw Error('Missing adaptive protected corner.');
            verifyAdaptiveCornerDirections(anchor,targetControls[(i+spanCount-1)%spanCount],targetControls[i],matrix);
        }
        const proof=proofSession.bound(targetControls,correspondence.pieces,Math.min(65535,remaining),allowCache,spanCacheMask);
        if(admission==='overlap'||admission==='stableSpans')previousCandidate=candidate.slice();
        proofNodes+=proof.visited;proofWork+=Math.max(proof.visited,correspondence.pieces.length);
        return {knots,count,spanCount,targetControls,correspondence,proof};
    }
    type Candidate=ReturnType<typeof evaluate>;
    function refine(initial:Candidate):Candidate{
        let accepted=initial;
        if(maxRefinementAttempts===0)return accepted;
        // Prefer removing generated splits, then authored-knot boundaries.
        // Never remove the open endpoints or closed anchor at distance zero.
        // Only replace the last proved candidate on a new complete proof.
        const rejected=new Set<string>();
        while(accepted.count>minimum){
            const order=boundaries.slice(1,-1).map((d,i)=>({d,index:i+1,authored:authoredDistances.has(d)}))
                .filter(c=>!anchors.has(c.d))
                .sort((a,b)=>Number(a.authored)-Number(b.authored)||a.index-b.index);
            let improved=false;
            for(const {index} of order){
                const key=boundaries.slice(index-1,index+2).join(':');
                if(rejected.has(key))continue;
                if(refinementAttempts>=maxRefinementAttempts||fits>=maxFits||proofWork>=maxProofWork){
                    refinementLimited=true;return accepted;
                }
                const trial=boundaries.slice();
                trial.splice(index,1);
                refinementAttempts++;
                let result:Candidate;
                try{result=evaluate(trial);}
                catch(_){
                    // A failed trial must never discard the already proved
                    // result. Stop rather than repeatedly retry a bad fit
                    // or an exhausted numeric/work budget.
                    refinementLimited=true;return accepted;
                }
                if(result.proof.status==='within'){
                    boundaries.splice(index,1);
                    accepted=result;removedKnots++;improved=true;break;
                }
                if(result.proof.status==='unresolved'){
                    refinementLimited=true;return accepted;
                }
                // The two merged spans are the only changed local fit.
                // A previously rejected adjacent triple need not be retried.
                rejected.add(key);
            }
            if(!improved)break;
        }
        return accepted;
    }
    while(true){
        const candidate=evaluate(boundaries);
        attempts++;
        const {proof,correspondence,count}=candidate;
        if(proof.status==='within'){
            const final=refine(candidate);
            const {knots,count,spanCount,targetControls,correspondence,proof}=final;
            let estimatedMaxError=0,testSamples=0;
            // Sample the actual represented pairing, including stationary cells.
            for(const {source:a,target:b} of correspondence.pieces){
                for(const u of [0,.5,1]){
                    const p=M.bezier(...sourceControls[a.segment],a.from+(a.to-a.from)*u);
                    const q=M.bezier(...targetControls[b.segment],b.from+(b.to-b.from)*u);
                    const error=M.distance(metric(p),metric(q));
                    if(!Number.isFinite(error))throw Error('Invalid Adaptive Resample sample metric.');
                    estimatedMaxError=Math.max(estimatedMaxError,error);testSamples++;
                }
            }
            return {knots,count,closed,sourceLength:length,actualSpacing:length/spanCount,
                estimatedMaxError,testSamples,continuousBound:proof,adaptiveBoundaries:boundaries.slice(),adaptiveCache:proofSession.stats(),correspondenceCache:arcSession.stats(),
                adaptiveWork:{attempts,fits,proofWork,proofNodes,knotBoundarySplits,refinementAttempts,removedKnots,refinementLimited,witnessPositionSplits,protectedCorners:corners.length}};
        }
        // An unresolved proof has no reliable witness; fail closed instead
        // of treating a budget or numeric failure as geometric evidence.
        if(proof.status!=='exceeds'||proof.witnessPiece===null)
            throw Error('Adaptive Resample deviation unresolved ('+proof.reason+'); tolerance not proved.');
        if(count>=maxKnots)throw Error('Adaptive Resample Knot limit reached; tolerance not proved.');
        const range=correspondence.pieces[proof.witnessPiece].target;
        const index=range.segment,lo=boundaries[index],hi=boundaries[index+1];
        const choice=chooseAdaptiveSplit(lo,hi,range.from,range.to,proof.witnessParameter,authoredDistances);
        if(choice.kind==='authored')knotBoundarySplits++;
        if(choice.kind==='witness')witnessPositionSplits++;
        boundaries.splice(index+1,0,choice.distance);
    }
}

/** Select a nondegenerate split near the certified violating target parameter.
 * The witness is piece-local. Converting through the target range gives the
 * approximate source-distance coordinate used by fitting. This is a heuristic
 * split choice, not a claim that the witness is the global maximum error.
 * Authored interior boundaries remain preferred; near-end witnesses are
 * clamped to guarantee useful progress on both children.
 */
export function chooseAdaptiveSplit(lo:number,hi:number,from:number,to:number,
    witness:number|undefined,authored:ReadonlySet<number>):{distance:number;kind:'authored'|'witness'|'midpoint'} {
    const width=hi-lo,mid=lo+width*.5;
    if(!Number.isFinite(lo)||!Number.isFinite(hi)||!(width>0)||!Number.isFinite(width)||
        !Number.isFinite(from)||!Number.isFinite(to)||from<0||to>1||from>to||
        (witness!==undefined&&(!Number.isFinite(witness)||witness<0||witness>1)))
        throw Error('Invalid Adaptive Resample split evidence.');
    const fraction=witness===undefined?.5:Math.max(.2,Math.min(.8,from+(to-from)*witness));
    const preferred=lo+width*fraction;
    let distance=preferred,best=Infinity,kind:'authored'|'witness'|'midpoint'=witness===undefined||preferred===mid?'midpoint':'witness';
    for(const d of authored){
        if(!Number.isFinite(d)||d<lo+width*.15||d>hi-width*.15||!(d>lo&&d<hi))continue;
        const score=Math.abs(d-preferred);
        if(score<best||(score===best&&d<distance)){best=score;distance=d;kind='authored';}
    }
    if(!(distance>lo&&distance<hi)){distance=mid;kind='midpoint';}
    if(!(distance>lo&&distance<hi))throw Error('Adaptive Resample split has no representable progress.');
    return {distance,kind};
}
