'use strict';
// Independent forward-quaternion, corner-projection SAT oracle for moving
// boxes. Dense sampling falsifies unsafe clearance; it is not a CCD proof.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),
    path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-obb-'));
const p=(x=0,y=0,z=0)=>({x,y,z}),add=(a,b)=>p(a.x+b.x,a.y+b.y,a.z+b.z),
    sub=(a,b)=>p(a.x-b.x,a.y-b.y,a.z-b.z),mul=(a,s)=>p(a.x*s,a.y*s,a.z*s);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z,cross=(a,b)=>p(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const norm=a=>Math.hypot(a.x,a.y,a.z),unit=a=>mul(a,1/norm(a));
const axes=[p(1),p(0,1),p(0,0,1)];
const quat=(axis,angle)=>({v:mul(axis,Math.sin(angle/2)),w:Math.cos(angle/2)});
const rotate=(v,q)=>{
    const t=mul(cross(q.v,v),2);
    return add(add(v,mul(t,q.w)),cross(q.v,t));
};
const box=(center,half,basis=axes)=>({kind:'obb',box:{center,half,axes:basis}});
const motion=(pivot,displacement=p(),angle=0,axis=p(0,0,1))=>({pivot,displacement,angle,axis});
function vertices(s,m,t){
    const q=quat(m.axis,m.angle*t),b=s.box,origin=add(m.pivot,mul(m.displacement,t));
    const center=add(origin,rotate(sub(b.center,m.pivot),q)),basis=b.axes.map(v=>rotate(v,q));
    const corners=[];
    for(const x of [-b.half.x,b.half.x])for(const y of [-b.half.y,b.half.y])for(const z of [-b.half.z,b.half.z])
        corners.push(add(add(add(center,mul(basis[0],x)),mul(basis[1],y)),mul(basis[2],z)));
    return {corners,basis};
}
// The oracle projects actual transformed corners, independent of support
// radius formulas in production. Require overlap margin on all 15 axes.
function overlaps(a,b){
    const candidates=[...a.basis,...b.basis];
    for(const x of a.basis)for(const y of b.basis)candidates.push(cross(x,y));
    for(const raw of candidates){
        if(norm(raw)<1e-10)continue;
        const n=unit(raw),av=a.corners.map(v=>dot(v,n)),bv=b.corners.map(v=>dot(v,n));
        if(Math.min(Math.max(...av),Math.max(...bv))-Math.max(Math.min(...av),Math.min(...bv))<=1e-6)
            return false;
    }
    return true;
}
try{
    cp.execFileSync('tsc',['--target','ES2020','--module','commonjs','--strict','--skipLibCheck',
        '--outDir',out,path.join(root,'assets/splines/Core/SplineMovingPrimitivePair.ts')],{stdio:'pipe'});
    const {sweepMovingPrimitivePair:sweep,sampleMovingPrimitivePose:pose}=require(path.join(out,'SplineMovingPrimitivePair.js'));
    const {sweepTranslatedPrimitive:linear,primitiveEnclosure}=require(path.join(out,'SplineProximityShapes.js'));
    // Long boxes rotate around their long axis, separated axially. Q2c
    // isotropic padding obscures the separation; Q2d clears at root.
    const a=box(p(),p(.2,.2,10)),b=box(p(0,0,21),p(.2,.2,10));
    const ma=motion(p(),p(),8*Math.PI),mb=motion(p(0,0,21),p(),-8*Math.PI);
    const r=sweep(a,ma,b,mb,0,{maxIntervals:1});
    assert.deepEqual(r,{status:'clear',intervals:1,fallbackIntervals:0});
    // Independently reconstruct the Q2c root check (no relative travel).
    const orbit=s=>primitiveEnclosure(s).radius*(1+1e-7);
    const oldPadding=2*(orbit(a)+orbit(b))+1e-7*(1+orbit(a)+orbit(b));
    assert(oldPadding<100);
    assert.notEqual(linear(pose(a,ma,.5),p(),pose(b,mb,.5),oldPadding).fraction,null);
    // A projected gap is not clearance if the requested safety gap consumes it.
    assert.equal(sweep(a,ma,b,mb,1,{maxIntervals:1}).status,'uncertain');
    // Common translation, oblique axis, axial pivot offsets and basis rotation.
    const n=unit(p(1,2,3)),u=unit(cross(n,p(0,0,1))),v=cross(n,u),basis=[u,v,n];
    const aa=box(mul(n,30),p(.2,.3,10),basis),bb=box(mul(n,51),p(.2,.3,10),basis);
    const am=motion(p(),p(8,-2,4),Math.PI*6,n),bm=motion(mul(n,21),p(8,-2,4),-Math.PI*6,n);
    assert.equal(sweep(aa,am,bb,bm,.2,{maxIntervals:1}).status,'clear');
    // Relative axial motion destroys that separation. Exact face contact at .5.
    const approaching=motion(p(0,0,21),p(0,0,-2),-8*Math.PI);
    const hit=sweep(a,ma,b,approaching,0,{fractionTolerance:1e-4});
    assert.equal(hit.status,'uncertain');assert(hit.lower<=.5&&hit.lower>.498,JSON.stringify(hit));
    // Intermediate contact despite identical clear endpoints (four turns).
    const thin=box(p(),p(3,.12,.12)),small=box(p(0,2),p(.2,.2,.2));
    const turn=motion(p(),p(),8*Math.PI),fixed=motion(p(0,2));
    const spinHit=sweep(thin,turn,small,fixed);
    assert.equal(spinHit.status,'uncertain');assert(spinHit.lower>0&&spinHit.lower<.0625);
    // Near-parallel axes and touching boxes: do not claim separation.
    const tangent=box(p(0,0,20),p(.2,.2,10));
    assert.equal(sweep(a,ma,tangent,motion(p(0,0,20),p(),1e-10),0,{maxIntervals:8}).status,'uncertain');
    // 120 deterministic 3D cases with eccentric pivots, separate axes,
    // signed multi-turn angles, independent orientations and translation.
    let seed=0x2dabc157;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const vec=s=>p((rnd()*2-1)*s,(rnd()*2-1)*s,(rnd()*2-1)*s);
    const direction=()=>unit(add(vec(1),p(0,0,2)));
    const randomBox=()=>box(vec(3),p(.2+rnd(),.2+rnd(),.2+rnd()),
        axes.map(v=>rotate(v,quatForBox)));
    let quatForBox,knownOverlap=0,knownClear=0,clear=0,uncertain=0,intervals=0;
    for(let i=0;i<120;i++){
        quatForBox=quat(direction(),rnd()*6);const A=randomBox();
        quatForBox=quat(direction(),rnd()*6);let B=randomBox();
        const M=motion(vec(3),vec(4),(rnd()*2-1)*8*Math.PI,direction());
        let N=motion(vec(3),vec(4),(rnd()*2-1)*8*Math.PI,direction());
        if(i%3===0){
            // Align actual centers at midpoint by translating both the
            // initial box and its pivot. Guarantees an oracle overlap.
            const center=(s,m)=>add(add(m.pivot,mul(m.displacement,.5)),
                rotate(sub(s.box.center,m.pivot),quat(m.axis,m.angle*.5)));
            const shift=sub(center(A,M),center(B,N));
            B=box(add(B.box.center,shift),B.box.half,B.box.axes);N={...N,pivot:add(N.pivot,shift)};
        }else if(i%3===1){
            const shift=p(50,50,50);
            B=box(add(B.box.center,shift),B.box.half,B.box.axes);N={...N,pivot:add(N.pivot,shift)};
        }
        let witness=null;
        for(let j=0;j<=768;j++){
            const f=j/768;
            if(overlaps(vertices(A,M,f),vertices(B,N,f))){witness=f;break;}
        }
        const actual=sweep(A,M,B,N);
        assert(Number.isInteger(actual.intervals)&&actual.intervals<=256);
        intervals+=actual.intervals;
        if(actual.status==='clear')clear++;else{
            uncertain++;assert(actual.lower>=0&&actual.lower<=actual.upper&&actual.upper<=1);
        }
        if(witness!==null){
            knownOverlap++;assert.equal(actual.status,'uncertain',JSON.stringify({i,witness,actual}));
            assert(actual.lower<=witness+1e-9,JSON.stringify({i,witness,actual}));
        }
        if(i%3===0)assert.notEqual(witness,null);
        if(i%3===1){knownClear++;assert.equal(witness,null);assert.equal(actual.status,'clear');}
    }
    assert(knownOverlap>=40&&knownClear===40);
    console.log('MOVING OBB Q2D PASS '+JSON.stringify({cases:120,knownOverlap,knownClear,clear,uncertain,intervals}));
}finally{fs.rmSync(out,{recursive:true,force:true});}
