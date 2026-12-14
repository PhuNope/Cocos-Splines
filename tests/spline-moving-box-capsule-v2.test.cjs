'use strict';
// Independent moving OBB/capsule oracle: forward quaternion poses,
// transform spine into box coordinates, minimize squared segment/AABB
// distance on all piecewise-quadratic intervals. No production sweep.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),
    path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-box-capsule-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),add=(a,b)=>p(a.x+b.x,a.y+b.y,a.z+b.z),
    sub=(a,b)=>p(a.x-b.x,a.y-b.y,a.z-b.z),mul=(a,s)=>p(a.x*s,a.y*s,a.z*s);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,cross=(a,b)=>p(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const norm=a=>Math.hypot(a.x,a.y,a.z),unit=a=>mul(a,1/norm(a)),axes=[p(1),p(0,1),p(0,0,1)];
const box=(center,half,basis=axes)=>({kind:'obb',box:{center,half,axes:basis}});
const capsule=(a,b,radius=.2)=>({kind:'capsule',capsule:{a,b,radius}});
const motion=(pivot,displacement=p(),angle=0,axis=p(0,0,1))=>({pivot,displacement,angle,axis});
const quat=(axis,angle)=>({v:mul(axis,Math.sin(angle/2)),w:Math.cos(angle/2)});
const rotate=(v,q)=>{const c=mul(cross(q.v,v),2);return add(v,add(mul(c,q.w),cross(q.v,c)));};
function transform(m,t){
    const q=quat(m.axis,m.angle*t),origin=add(m.pivot,mul(m.displacement,t));
    return {point:v=>add(origin,rotate(sub(v,m.pivot),q)),vector:v=>rotate(v,q)};
}
function segmentBoxDistance(a,b,h){
    const x=[a.x,a.y,a.z],d=[b.x-a.x,b.y-a.y,b.z-a.z],half=[h.x,h.y,h.z],knots=[0,1];
    for(let i=0;i<3;i++)if(d[i]!==0)for(const side of [-half[i],half[i]]){
        const t=(side-x[i])/d[i];if(t>0&&t<1)knots.push(t);
    }
    knots.sort((a,b)=>a-b);
    const value=t=>x.reduce((sum,v,i)=>sum+Math.max(0,Math.abs(v+d[i]*t)-half[i])**2,0);
    let best=Math.min(...knots.map(value));
    for(let j=1;j<knots.length;j++){
        const lo=knots[j-1],hi=knots[j],mid=(lo+hi)/2;
        let alpha=0,beta=0;
        for(let i=0;i<3;i++){
            const sample=x[i]+d[i]*mid;
            if(Math.abs(sample)>half[i]){
                const offset=x[i]-Math.sign(sample)*half[i];
                alpha+=d[i]*d[i];beta+=offset*d[i];
            }
        }
        if(alpha>0)best=Math.min(best,value(Math.max(lo,Math.min(hi,-beta/alpha))));
    }
    return Math.sqrt(best);
}
function gapAt(a,ma,b,mb,t){
    const A=transform(ma,t),B=transform(mb,t),center=A.point(a.box.center),basis=a.box.axes.map(A.vector);
    const local=v=>{const d=sub(v,center);return p(...basis.map(n=>dot(d,n)));};
    return segmentBoxDistance(local(B.point(b.capsule.a)),local(B.point(b.capsule.b)),a.box.half)-b.capsule.radius;
}
try{
    cp.execFileSync('tsc',['--target','ES2020','--module','commonjs','--strict','--skipLibCheck',
        '--outDir',out,path.join(root,'assets/splines/Core/SplineMovingPrimitivePair.ts')],{stdio:'pipe'});
    const {sweepMovingPrimitivePair:sweep,sampleMovingPrimitivePose:pose}=require(path.join(out,'SplineMovingPrimitivePair.js'));
    const {sweepTranslatedPrimitive:linear,primitiveEnclosure}=require(path.join(out,'SplineProximityShapes.js'));
    const h=p(1,1,1);
    assert.equal(segmentBoxDistance(p(-3),p(3),h),0);
    assert.equal(segmentBoxDistance(p(-3,3),p(3,3),h),2);
    assert.equal(segmentBoxDistance(p(3,4,1),p(3,4,1),h),Math.sqrt(13));
    assert.equal(segmentBoxDistance(p(2),p(3),h),1);
    const a=box(p(),p(.2,.2,10)),b=capsule(p(0,0,11),p(0,0,31));
    const ma=motion(p(),p(),8*Math.PI),mb=motion(p(0,0,21),p(),-8*Math.PI);
    const rootClear={status:'clear',intervals:1,fallbackIntervals:0};
    assert.deepEqual(sweep(a,ma,b,mb,0,{maxIntervals:1}),rootClear);
    assert.deepEqual(sweep(b,mb,a,ma,0,{maxIntervals:1}),rootClear);
    const orbit=s=>primitiveEnclosure(s).radius*(1+1e-7);
    const oldPadding=2*(orbit(a)+orbit(b))+1e-7*(1+orbit(a)+orbit(b));
    assert(oldPadding<100);
    assert.notEqual(linear(pose(a,ma,.5),p(),pose(b,mb,.5),oldPadding).fraction,null);
    assert.equal(sweep(a,ma,b,mb,.8,{maxIntervals:1}).status,'uncertain');
    const approach={...mb,displacement:p(0,0,-2)};
    for(const hit of [sweep(a,ma,b,approach,0,{fractionTolerance:1e-4}),
        sweep(b,approach,a,ma,0,{fractionTolerance:1e-4})]){
        assert.equal(hit.status,'uncertain');assert(hit.lower<=.4+1e-9&&hit.lower>.398,JSON.stringify(hit));
    }
    const n=unit(p(1,2,3)),u=unit(cross(n,p(0,0,1))),v=cross(n,u);
    const A=box(mul(n,30),p(.2,.3,10),[u,v,n]),B=capsule(mul(n,41),mul(n,61));
    const M=motion(p(),p(3,-2,4),8*Math.PI,n),N=motion(mul(n,21),p(3,-2,4),-8*Math.PI,n);
    assert.deepEqual(sweep(A,M,B,N,.2,{maxIntervals:1}),rootClear);
    // Diagonal point capsule outside a box corner: face-only projection
    // is inconclusive, endpoint-to-box direction separates.
    const cube=box(p(),h),point=capsule(p(1.16,1.16),p(1.16,1.16),.2);
    const stationaryPoint=motion(p(1.16,1.16),p(),Math.PI);
    assert.deepEqual(sweep(cube,motion(p()),point,stationaryPoint,0,{maxIntervals:1}),rootClear);
    const tangent=capsule(p(1.2,0),p(1.2,0),.2);
    assert.equal(sweep(cube,motion(p()),tangent,motion(p(1.2),p(),Math.PI),0,{maxIntervals:4}).status,'uncertain');
    const thin=box(p(),p(3,.12,.12)),small=capsule(p(0,2,-.2),p(0,2,.2));
    const turn=motion(p(),p(),8*Math.PI),fixed=motion(p(0,2));
    const spin=sweep(thin,turn,small,fixed);
    assert.equal(spin.status,'uncertain');assert(spin.lower>0&&spin.lower<.0625);
    let seed=0x2fabc157;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const vec=s=>p((rnd()*2-1)*s,(rnd()*2-1)*s,(rnd()*2-1)*s);
    const direction=()=>unit(add(vec(1),p(0,0,2)));
    let knownOverlap=0,knownClear=0,clear=0,uncertain=0,intervals=0;
    for(let i=0;i<144;i++){
        const q=quat(direction(),rnd()*6),aa=box(vec(3),p(.2+rnd(),.2+rnd(),.2+rnd()),axes.map(v=>rotate(v,q)));
        const c=vec(3),d=i%9===0?p():mul(direction(),.2+rnd()*1.5);
        let bb=capsule(sub(c,d),add(c,d),.1+rnd()*.4);
        const am=motion(vec(3),vec(4),(rnd()*2-1)*8*Math.PI,direction());
        let bm=motion(vec(3),vec(4),(rnd()*2-1)*8*Math.PI,direction());
        const gap=i%2===0?0:.15;
        if(i%3===0||i%3===1){
            const shift=i%3===0?sub(transform(am,.5).point(aa.box.center),transform(bm,.5).point(bb.capsule.a)):p(50,50,50);
            bb=capsule(add(bb.capsule.a,shift),add(bb.capsule.b,shift),bb.capsule.radius);
            bm={...bm,pivot:add(bm.pivot,shift)};
        }
        let witness=null;
        for(let j=0;j<=1024;j++){
            const f=j/1024;if(gapAt(aa,am,bb,bm,f)<gap-1e-6){witness=f;break;}
        }
        const results=[sweep(aa,am,bb,bm,gap),sweep(bb,bm,aa,am,gap)];
        for(const r of results){
            assert(Number.isInteger(r.intervals)&&r.intervals<=256);intervals+=r.intervals;
            if(r.status==='clear')clear++;else{
                uncertain++;assert(r.lower>=0&&r.lower<=r.upper&&r.upper<=1);
            }
            if(witness!==null){
                assert.equal(r.status,'uncertain',JSON.stringify({i,witness,r}));
                assert(r.lower<=witness+1e-9,JSON.stringify({i,witness,r}));
            }
            if(i%3===1)assert.equal(r.status,'clear');
        }
        if(witness!==null)knownOverlap++;
        if(i%3===0)assert.notEqual(witness,null);
        if(i%3===1){knownClear++;assert.equal(witness,null);}
    }
    assert(knownOverlap>=48&&knownClear===48);
    console.log('MOVING BOX CAPSULE Q2F PASS '+JSON.stringify({cases:144,orderedQueries:288,knownOverlap,knownClear,clear,uncertain,intervals}));
}finally{fs.rmSync(out,{recursive:true,force:true});}
