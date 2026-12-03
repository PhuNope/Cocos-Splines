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
    const maxDepth=options.maxDepth??16,maxNodes=options.maxNodes??8191;
    if(!finiteCubic(a)||!finiteCubic(b)||!Number.isFinite(tolerance)||tolerance<=0||
        !Number.isInteger(maxDepth)||maxDepth<0||maxDepth>24||
        !Number.isInteger(maxNodes)||maxNodes<1||maxNodes>65535)
        throw Error('Invalid cubic deviation controls, tolerance or subdivision budget.');
    const initial=a.map((p,i)=>axes.map(k=>difference(p[k],b[i][k])) as unknown as IPoint) as unknown as ICubic;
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
