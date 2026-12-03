/** Conservative continuous deviation for two cubic Beziers paired at the
 * same parameter. Coordinates are already in a common metric space.
 * The convex hull of the difference cubic bounds the distance everywhere;
 * subdivision tightens the bound. Outward IEEE-754 intervals cover arithmetic
 * on the supplied binary64 controls, not errors in fitting/transforming them.
 * No claim about a closest-point distance or an unpaired piecewise spline.
 */
import type {V3} from './SplineMath';
export type CubicControls=readonly [V3,V3,V3,V3];
export interface CubicDeviationOptions {maxDepth?:number;maxNodes?:number}
export interface CubicDeviationBound {
    status:'within'|'exceeds'|'unresolved';
    upperSquared:number|null;
    lowerSquared:number;
    visited:number;
    reason:'proved'|'witness'|'budget'|'numeric-range';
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
function middle(a:Interval,b:Interval):Interval {
    if(a[0]===0&&a[1]===0&&b[0]===0&&b[1]===0)return [0,0];
    // Halve before addition to avoid intermediate overflow.
    return [down(down(a[0]*.5)+down(b[0]*.5)),up(up(a[1]*.5)+up(b[1]*.5))];
}
const midPoint=(a:IPoint,b:IPoint):IPoint=>[middle(a[0],b[0]),middle(a[1],b[1]),middle(a[2],b[2])];
function split(c:ICubic):[ICubic,ICubic] {
    const a=midPoint(c[0],c[1]),b=midPoint(c[1],c[2]),d=midPoint(c[2],c[3]);
    const e=midPoint(a,b),f=midPoint(b,d),g=midPoint(e,f);
    return [[c[0],a,e,g],[g,f,d,c[3]]];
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
const hull=(c:ICubic):number=>Math.max(...c.map(p=>squared(p,true)));
const finiteCubic=(c:CubicControls):boolean=>Array.isArray(c)&&c.length===4&&Array.from(c).every(p=>!!p&&axes.every(k=>Number.isFinite(p[k])));
export function boundPairedCubicDeviation(a:CubicControls,b:CubicControls,tolerance:number,options:CubicDeviationOptions={}):CubicDeviationBound {
    const {maxDepth,maxNodes}=validatedBudget(tolerance,options);
    if(!finiteCubic(a)||!finiteCubic(b))throw Error('Invalid cubic deviation controls.');
    const initial=a.map((p,i)=>axes.map(k=>difference(p[k],b[i][k])) as unknown as IPoint) as unknown as ICubic;
    return boundDifference(initial,tolerance,maxDepth,maxNodes);
}
function validatedBudget(tolerance:number,options:CubicDeviationOptions) {
    const maxDepth=options.maxDepth??16,maxNodes=options.maxNodes??8191;
    if(!Number.isFinite(tolerance)||tolerance<=0||
        !Number.isInteger(maxDepth)||maxDepth<0||maxDepth>24||
        !Number.isInteger(maxNodes)||maxNodes<1||maxNodes>65535)
        throw Error('Invalid cubic deviation tolerance or subdivision budget.');
    return {maxDepth,maxNodes};
}
function boundDifference(initial:ICubic,tolerance:number,maxDepth:number,maxNodes:number):CubicDeviationBound {
    const rootUpper=hull(initial),threshold=tolerance*tolerance;
    let visited=0,lower=0,acceptedUpper=0;
    const result=(status:CubicDeviationBound['status'],reason:CubicDeviationBound['reason'],upper=rootUpper):CubicDeviationBound=>
        ({status,reason,upperSquared:Number.isFinite(upper)?upper:null,lowerSquared:lower,visited});
    if(!Number.isFinite(rootUpper)||!Number.isFinite(threshold)||threshold===0)
        return result('unresolved','numeric-range');
    const thresholdLo=Math.max(0,down(threshold)),thresholdHi=up(threshold);
    const stack=[{c:initial,depth:0}];let incomplete=false;
    while(stack.length){
        if(visited>=maxNodes)return result('unresolved','budget');
        const {c,depth}=stack.pop()!;
        visited++;
        lower=Math.max(lower,squared(c[0],false),squared(c[3],false));
        if(lower>thresholdHi)return result('exceeds','witness');
        const upper=hull(c);
        if(!Number.isFinite(upper))return result('unresolved','numeric-range');
        if(upper<=thresholdLo){acceptedUpper=Math.max(acceptedUpper,upper);continue;}
        if(depth===maxDepth){incomplete=true;continue;}
        const [left,right]=split(c);
        stack.push({c:right,depth:depth+1},{c:left,depth:depth+1});
    }
    return incomplete?result('unresolved','budget'):result('within','proved',acceptedUpper);
}

/** Explicit monotone pairing of two complete piecewise cubic paths.
 * Each piece linearly maps a shared t in [0,1] into both local ranges.
 * The caller supplies correspondence; this is NOT an arc-length solver.
 */
export interface CubicRange {segment:number;from:number;to:number}
export interface CubicCorrespondencePiece {source:CubicRange;target:CubicRange}
export interface PiecewiseDeviationOptions extends CubicDeviationOptions {closed?:boolean}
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
function blossom(c:ICubic,a:number,b:number,d:number):IPoint {
    const p=lerpPoint(c[0],c[1],a),q=lerpPoint(c[1],c[2],a),r=lerpPoint(c[2],c[3],a);
    return lerpPoint(lerpPoint(p,q,b),lerpPoint(q,r,b),d);
}
function restrict(c:CubicControls,from:number,to:number):ICubic {
    const x=exactCubic(c);
    if(from===0&&to===1)return x;
    return [blossom(x,from,from,from),blossom(x,from,from,to),
        blossom(x,from,to,to),blossom(x,to,to,to)];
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
export function boundPiecewiseCubicDeviation(source:readonly CubicControls[],target:readonly CubicControls[],
    pieces:readonly CubicCorrespondencePiece[],tolerance:number,options:PiecewiseDeviationOptions={}):PiecewiseDeviationBound {
    const {maxDepth,maxNodes}=validatedBudget(tolerance,options);
    if(options.closed!==undefined&&typeof options.closed!=='boolean')throw Error('Invalid closed correspondence flag.');
    validatePath(source,options.closed===true);validatePath(target,options.closed===true);
    if(!Array.isArray(pieces)||pieces.length<1||pieces.length>65536)throw Error('Invalid cubic correspondence piece count.');
    validateCoverage(pieces,'source',source.length);validateCoverage(pieces,'target',target.length);
    if(pieces.some(p=>p.source.from===p.source.to&&p.target.from===p.target.to))
        throw Error('Cubic correspondence piece has no parameter progress.');
    let visited=0,examinedPieces=0,lowerSquared=0,upperSquared=0;
    const result=(status:CubicDeviationBound['status'],reason:CubicDeviationBound['reason'],witnessPiece:number|null=null):PiecewiseDeviationBound=>
        ({status,reason,visited,lowerSquared,upperSquared:status==='within'?upperSquared:null,
            pieces:pieces.length,examinedPieces,witnessPiece});
    let unresolved:CubicDeviationBound['reason']|null=null;
    for(let i=0;i<pieces.length;i++){
        if(visited>=maxNodes)return result('unresolved','budget');
        const {source:a,target:b}=pieces[i],x=restrict(source[a.segment],a.from,a.to),y=restrict(target[b.segment],b.from,b.to);
        const delta=x.map((p,k)=>p.map((v,j)=>intervalDifference(v,y[k][j])) as unknown as IPoint) as unknown as ICubic;
        const bound=boundDifference(delta,tolerance,maxDepth,maxNodes-visited);
        visited+=bound.visited;examinedPieces++;
        lowerSquared=Math.max(lowerSquared,bound.lowerSquared);
        if(bound.status==='exceeds')return result('exceeds','witness',i);
        if(bound.status==='unresolved')unresolved=bound.reason;
        else upperSquared=Math.max(upperSquared,bound.upperSquared!);
    }
    return unresolved?result('unresolved',unresolved):result('within','proved');
}
