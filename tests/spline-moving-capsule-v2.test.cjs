'use strict';
// Independent forward quaternion and segment-segment closest distance.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),
    path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-capsule-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),add=(a,b)=>p(a.x+b.x,a.y+b.y,a.z+b.z),
    sub=(a,b)=>p(a.x-b.x,a.y-b.y,a.z-b.z),mul=(a,s)=>p(a.x*s,a.y*s,a.z*s);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,cross=(a,b)=>p(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const norm=a=>Math.hypot(a.x,a.y,a.z),unit=a=>mul(a,1/norm(a));
const capsule=(a,b,radius=.2)=>({kind:'capsule',capsule:{a,b,radius}});
const motion=(pivot,displacement=p(),angle=0,axis=p(0,0,1))=>({pivot,displacement,angle,axis});
const clamp=t=>Math.min(1,Math.max(0,t));
function pointAt(x,m,t){
    const v=sub(x,m.pivot),q=mul(m.axis,Math.sin(m.angle*t/2)),w=Math.cos(m.angle*t/2);
    const c=mul(cross(q,v),2);
    return add(add(add(m.pivot,mul(m.displacement,t)),v),add(mul(c,w),cross(q,c)));
}
function pointSegment(x,a,b){
    const d=sub(b,a),v=sub(x,a),n=dot(d,d);
    return norm(sub(v,mul(d,n>0?clamp(dot(v,d)/n):0)));
}
function distance(a,b,c,d){
    let best=Math.min(pointSegment(a,c,d),pointSegment(b,c,d),pointSegment(c,a,b),pointSegment(d,a,b));
    const u=sub(b,a),v=sub(d,c),w=sub(a,c),n=cross(u,v),nn=dot(n,n);
    // Interior line-line closest points; all boundary minima are checked above.
    if(nn>1e-18){
        const s=dot(cross(v,w),n)/nn,t=dot(cross(u,w),n)/nn;
        if(s>=0&&s<=1&&t>=0&&t<=1)best=Math.min(best,norm(sub(add(w,mul(u,s)),mul(v,t))));
    }
    return best;
}
function gapAt(a,ma,b,mb,f){
    const A=a.capsule,B=b.capsule;
    return distance(pointAt(A.a,ma,f),pointAt(A.b,ma,f),pointAt(B.a,mb,f),pointAt(B.b,mb,f))-A.radius-B.radius;
}
try{
    cp.execFileSync('tsc',['--target','ES2020','--module','commonjs','--strict','--skipLibCheck',
        '--outDir',out,path.join(root,'assets/splines/Core/SplineMovingPrimitivePair.ts')],{stdio:'pipe'});
    const {sweepMovingPrimitivePair:sweep,sampleMovingPrimitivePose:pose}=require(path.join(out,'SplineMovingPrimitivePair.js'));
    const {sweepTranslatedPrimitive:linear,primitiveEnclosure}=require(path.join(out,'SplineProximityShapes.js'));
    // Analytic oracle sanity checks including skew interior intersection,
    // parallel spines, endpoint minima and two degenerate point capsules.
    assert.equal(distance(p(-1),p(1),p(0,-1),p(0,1)),0);
    assert.equal(distance(p(-1),p(1),p(0,-1,2),p(0,1,2)),2);
    assert.equal(distance(p(-1),p(1),p(-1,3),p(1,3)),3);
    assert.equal(distance(p(),p(),p(3,4),p(3,4)),5);
    assert.equal(distance(p(),p(1),p(2),p(3)),1);
    // Long spines spin around their own axes: the axial separation is
    // invariant while Q2c isotropic rotation padding obscures it.
    const a=capsule(p(0,0,-10),p(0,0,10)),b=capsule(p(0,0,11),p(0,0,31));
    const ma=motion(p(),p(),8*Math.PI),mb=motion(p(0,0,21),p(),-8*Math.PI);
    assert.deepEqual(sweep(a,ma,b,mb,0,{maxIntervals:1}),{status:'clear',intervals:1,fallbackIntervals:0});
    const orbit=s=>primitiveEnclosure(s).radius*(1+1e-7);
    const oldPadding=2*(orbit(a)+orbit(b))+1e-7*(1+orbit(a)+orbit(b));
    assert(oldPadding<100);
    assert.notEqual(linear(pose(a,ma,.5),p(),pose(b,mb,.5),oldPadding).fraction,null);
    assert.equal(sweep(a,ma,b,mb,.6,{maxIntervals:1}).status,'uncertain');
    const approach={...mb,displacement:p(0,0,-2)};
    const hit=sweep(a,ma,b,approach,0,{fractionTolerance:1e-4});
    assert.equal(hit.status,'uncertain');assert(hit.lower<=.3+1e-9&&hit.lower>.298,JSON.stringify(hit));
    // Oblique axis and eccentric axial pivots, common translation.
    const n=unit(p(1,2,3)),aa=capsule(mul(n,20),mul(n,40)),bb=capsule(mul(n,41),mul(n,61));
    assert.equal(sweep(aa,motion(p(),p(3,-2,4),8*Math.PI,n),
        bb,motion(mul(n,21),p(3,-2,4),-8*Math.PI,n),.2,{maxIntervals:1}).status,'clear');
    // Parallel and degenerate spines, exact tangency is not a clearance.
    const x=capsule(p(0,0,-2),p(0,0,2)),y=capsule(p(.4,0,-2),p(.4,0,2));
    assert.equal(sweep(x,motion(p(),p(),Math.PI),y,motion(p(.4),p(),-Math.PI),0,{maxIntervals:4}).status,'uncertain');
    const point=capsule(p(0,2),p(0,2)),thin=capsule(p(-3),p(3));
    const spin=motion(p(),p(),8*Math.PI),fixed=motion(p(0,2));
    const swing=sweep(thin,spin,point,fixed);
    assert.equal(swing.status,'uncertain');assert(swing.lower>0&&swing.lower<.0625);
    assert.equal(sweep(point,motion(p(0,2),p(),8*Math.PI),capsule(p(0,4),p(0,4)),
        motion(p(0,4),p(),-8*Math.PI),0,{maxIntervals:1}).status,'clear');
    // Seeded moving 3D capsule pairs, including point spines and safety gap.
    let seed=0x2eabc157;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const vec=s=>p((rnd()*2-1)*s,(rnd()*2-1)*s,(rnd()*2-1)*s);
    const direction=()=>unit(add(vec(1),p(0,0,2)));
    const randomCapsule=i=>{
        const c=vec(3),d=i%9===0?p():mul(direction(),.2+rnd()*1.5);
        return capsule(sub(c,d),add(c,d),.1+rnd()*.4);
    };
    let knownOverlap=0,knownClear=0,clear=0,uncertain=0,intervals=0;
    for(let i=0;i<144;i++){
        const A=randomCapsule(i),M=motion(vec(3),vec(4),(rnd()*2-1)*8*Math.PI,direction());
        let B=randomCapsule(i+1),N=motion(vec(3),vec(4),(rnd()*2-1)*8*Math.PI,direction());
        const gap=i%2===0?0:.15;
        if(i%3===0||i%3===1){
            const shift=i%3===0?sub(pointAt(A.capsule.a,M,.5),pointAt(B.capsule.a,N,.5)):p(50,50,50);
            B=capsule(add(B.capsule.a,shift),add(B.capsule.b,shift),B.capsule.radius);
            N={...N,pivot:add(N.pivot,shift)};
        }
        let witness=null;
        for(let j=0;j<=1024;j++){
            const f=j/1024;
            if(gapAt(A,M,B,N,f)<gap-1e-6){witness=f;break;}
        }
        const r=sweep(A,M,B,N,gap);
        assert(Number.isInteger(r.intervals)&&r.intervals<=256);
        intervals+=r.intervals;
        if(r.status==='clear')clear++;else{
            uncertain++;assert(r.lower>=0&&r.lower<=r.upper&&r.upper<=1);
        }
        if(witness!==null){
            knownOverlap++;assert.equal(r.status,'uncertain',JSON.stringify({i,witness,r}));
            assert(r.lower<=witness+1e-9,JSON.stringify({i,witness,r}));
        }
        if(i%3===0)assert.notEqual(witness,null);
        if(i%3===1){knownClear++;assert.equal(witness,null);assert.equal(r.status,'clear');}
    }
    assert(knownOverlap>=48&&knownClear===48);
    console.log('MOVING CAPSULE Q2E PASS '+JSON.stringify({cases:144,knownOverlap,knownClear,clear,uncertain,intervals}));
}finally{fs.rmSync(out,{recursive:true,force:true});}
