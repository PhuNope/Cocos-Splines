/** Frozen test-only reference: pre-workspace nested subdivision arithmetic.
 * Compiled separately by tests; never shipped as runtime fallback. */
type V3={x:number;y:number;z:number};
type Interval=readonly [number,number];
type IPoint=readonly [Interval,Interval,Interval];
type ICubic=readonly [IPoint,IPoint,IPoint,IPoint];
type CubicControls=readonly [V3,V3,V3,V3];
type AffineLinearMetric=readonly [number,number,number,number,number,number,number,number,number];
type CubicDeviationBound={status:'within'|'exceeds'|'unresolved';reason:'proved'|'witness'|'budget'|'numeric-range';upperSquared:number|null;lowerSquared:number;visited:number;witnessParameter?:number};
const axes=['x','y','z'] as const;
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
function boundDifference(initial:ICubic,tolerance:number,maxDepth:number,maxNodes:number):CubicDeviationBound {
    const rootUpper=hull(initial),threshold=tolerance*tolerance;
    let visited=0,lower=0,acceptedUpper=0;
    const result=(status:CubicDeviationBound['status'],reason:CubicDeviationBound['reason'],upper=rootUpper):CubicDeviationBound=>
        ({status,reason,upperSquared:Number.isFinite(upper)?upper:null,lowerSquared:lower,visited});
    if(!Number.isFinite(rootUpper)||!Number.isFinite(threshold)||threshold===0)
        return result('unresolved','numeric-range');
    const thresholdLo=Math.max(0,down(threshold)),thresholdHi=up(threshold);
    const stack=[{c:initial,depth:0,from:0,to:1}];let incomplete=false;
    while(stack.length){
        if(visited>=maxNodes)return result('unresolved','budget');
        const {c,depth,from,to}=stack.pop()!;
        visited++;
        const startLower=squared(c[0],false),endLower=squared(c[3],false);
        lower=Math.max(lower,startLower,endLower);
        if(lower>thresholdHi)return {...result('exceeds','witness'),
            witnessParameter:startLower>=endLower?from:to};
        const upper=hull(c);
        if(!Number.isFinite(upper))return result('unresolved','numeric-range');
        if(upper<=thresholdLo){acceptedUpper=Math.max(acceptedUpper,upper);continue;}
        if(depth===maxDepth){incomplete=true;continue;}
        const [left,right]=split(c);
        const mid=(from+to)*.5;
        stack.push({c:right,depth:depth+1,from:mid,to},{c:left,depth:depth+1,from,to:mid});
    }
    return incomplete?result('unresolved','budget'):result('within','proved',acceptedUpper);
}

export function referenceBound(a:CubicControls,b:CubicControls,tolerance:number,maxDepth=16,maxNodes=8191,matrix?:AffineLinearMetric):CubicDeviationBound {
    const initial=a.map((p,i)=>axes.map(k=>difference(p[k],b[i][k])) as unknown as IPoint) as unknown as ICubic;
    return boundDifference(matrix?transformDifference(initial,matrix):initial,tolerance,maxDepth,maxNodes);
}
