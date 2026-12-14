'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),
    path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-moving-pair-'));
const p=(x=0,y=0,z=0)=>({x,y,z});
const axes=[p(1),p(0,1),p(0,0,1)],sub=(a,b)=>p(a.x-b.x,a.y-b.y,a.z-b.z);
const sphere=(x,y=0,z=0,r=.2)=>({kind:'sphere',center:p(x,y,z),radius:r});
const box=(x,y=0,z=0)=>({kind:'obb',box:{center:p(x,y,z),half:p(1,.2,.3),axes}});
const capsule=(x,y=0,z=0)=>({kind:'capsule',capsule:{a:p(x,y-1,z),b:p(x,y+1,z),radius:.2}});
const motion=(pivot=p(),displacement=p(),angle=0,axis=p(0,0,1))=>({pivot,displacement,angle,axis});
const near=(a,b,eps=1e-9)=>assert(Math.abs(a-b)<=eps,JSON.stringify({a,b,eps}));
try{
    cp.execFileSync('tsc',['--target','ES2020','--module','commonjs','--strict','--skipLibCheck',
        '--outDir',out,path.join(root,'assets/splines/Core/SplineMovingPrimitivePair.ts')],{stdio:'pipe'});
    const {sampleMovingPrimitivePose:pose,sweepMovingPrimitivePair:sweep,MAX_MOVING_PAIR_INTERVALS}=require(path.join(out,'SplineMovingPrimitivePair.js'));
    const {sweepTranslatedPrimitive:linear}=require(path.join(out,'SplineProximityShapes.js'));
    const moveA=motion(p(),p(3,1,0)),moveB=motion(p(4),p(-2,1,0));
    // All nine ordered pair types, two gaps and a hit / miss workload:
    // fixed orientation must preserve the existing relative linear kernel.
    for(const a of [sphere(0),box(0),capsule(0)])for(const b of [sphere(4),box(4),capsule(4)])
        for(const gap of [0,.1])for(const m of [moveB,motion(p(4),p(5,4,0))]){
            const expected=linear(a,sub(moveA.displacement,m.displacement),b,gap);
            const r=sweep(a,moveA,b,m,gap);
            assert.equal(r.translationMethod,expected.method);
            assert.equal(r.intervals,1);
            if(expected.fraction===null)assert.equal(r.status,'clear');
            else {assert.equal(r.status,'uncertain');near(r.lower,expected.fraction);assert.equal(r.reason,'translation');}
        }
    const original=box(2),m=motion(p(),p(1,2,3),Math.PI/2),snapshot=JSON.stringify(original);
    const rotated=pose(original,m,1);
    near(rotated.box.center.x,1);near(rotated.box.center.y,4);near(rotated.box.center.z,3);
    near(rotated.box.axes[0].x,0);near(rotated.box.axes[0].y,1);
    rotated.box.axes[0].x=99;rotated.box.half.x=99;
    assert.equal(JSON.stringify(original),snapshot);
    const oblique=pose(sphere(3),motion(p(),p(),2*Math.PI/3,p(1/Math.sqrt(3),1/Math.sqrt(3),1/Math.sqrt(3))),1);
    near(oblique.center.x,0);near(oblique.center.y,3);near(oblique.center.z,0);
    const full=pose(capsule(2),motion(p(),p(),-2*Math.PI),1);
    near(full.capsule.a.x,2);near(full.capsule.a.y,-1);
    // Two eccentric spheres swing toward one another, both endpoints
    // at the same final center. Analytic first contact is cos(theta)=.1.
    const a=sphere(2),b=sphere(-2),ma=motion(p(),p(),Math.PI/2),mb=motion(p(),p(),-Math.PI/2);
    const first=Math.acos(.1)/(Math.PI/2);
    const hit=sweep(a,ma,b,mb,0,{fractionTolerance:1e-4});
    assert.equal(hit.status,'uncertain');assert(hit.lower<=first+1e-9&&hit.lower>first-.002,JSON.stringify(hit));
    const swapped=sweep(b,mb,a,ma,0,{fractionTolerance:1e-4});
    assert.deepEqual(hit,swapped);
    // Same rotation never changes distance; a common pivot translation
    // must not turn relative separation into collision.
    assert.equal(sweep(a,ma,b,ma).status,'clear');
    assert.equal(sweep(a,motion(p(),p(9,3,4),Math.PI/2),
        b,motion(p(),p(9,3,4),Math.PI/2)).status,'clear');
    // Full-turn motion has clear endpoints but an intermediate overlap.
    const turn=sweep(a,motion(p(),p(),2*Math.PI),sphere(0,2),motion(p(0,2)));
    assert.equal(turn.status,'uncertain');assert(turn.lower<.25&&turn.lower>.20);
    // Both rotating boxes overlap in the middle, not at the initial pose.
    const ba=box(2),bb=box(-2);
    const boxHit=sweep(ba,ma,bb,mb);
    assert.equal(boxHit.status,'uncertain');assert(boxHit.lower<1);
    const capHit=sweep(capsule(2),ma,capsule(-2),mb);
    assert.equal(capHit.status,'uncertain');assert(capHit.lower<1);
    const mixed=sweep(ba,ma,capsule(-2),mb);
    assert.equal(mixed.status,'uncertain');assert(mixed.lower<1);
    // Fallback for unsupported inflated gap, not an omitted pair.
    // Mixed sphere/box deliberately bypasses specialized OBB/Capsule pairs.
    const far=sweep(box(0),motion(p(),p(),Math.PI),sphere(400),motion(p(400),p(),Math.PI),100);
    assert.equal(far.status,'clear');assert.equal(far.fallbackIntervals,1);
    const blocked=sweep(box(0),motion(p(),p(),Math.PI),box(2),motion(p(2),p(),Math.PI),100,{maxIntervals:1});
    assert.equal(blocked.status,'uncertain');assert.equal(blocked.reason,'budget');assert.equal(blocked.intervals,1);
    assert.equal(sweep(a,ma,b,mb,0,{maxIntervals:0}).lower,0);
    assert.throws(()=>sweep(a,motion(p(),p(),0,p()),b,mb,0,{maxIntervals:0}),/axis/);
    for(const bad of [NaN,-1,101])assert.throws(()=>sweep(a,ma,b,mb,bad),/gap/);
    assert.throws(()=>sweep(a,ma,b,mb,0,{maxIntervals:MAX_MOVING_PAIR_INTERVALS+1}),/budget/);
    assert.throws(()=>pose(a,ma,Infinity),/fraction/);
    assert.throws(()=>pose(a,motion(p(500)),0),/orbit/);
    assert.throws(()=>pose(a,motion(p(),p(),9*Math.PI),0),/motion/);
    // Independent dense 2D oracle for moving eccentric sphere pairs;
    // production never sees these forward equations.
    let seed=0x3217a4d2;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const v=()=>p(rnd()*6-3,rnd()*6-3);
    const forward=(c,m,t)=>{
        const d=sub(c,m.pivot),theta=m.angle*t,C=Math.cos(theta),S=Math.sin(theta);
        return p(m.pivot.x+m.displacement.x*t+d.x*C-d.y*S,
            m.pivot.y+m.displacement.y*t+d.x*S+d.y*C);
    };
    let overlaps=0;
    for(let i=0;i<160;i++){
        const aa={kind:'sphere',center:v(),radius:.4},bb={kind:'sphere',center:v(),radius:.4},
            am=motion(v(),v(),(rnd()*2-1)*8*Math.PI),bm=motion(v(),v(),(rnd()*2-1)*8*Math.PI);
        let witness=null;
        for(let j=0;j<=2048;j++){
            const t=j/2048,d=sub(forward(aa.center,am,t),forward(bb.center,bm,t));
            if(Math.hypot(d.x,d.y)<.8-1e-6){witness=t;break;}
        }
        const r=sweep(aa,am,bb,bm);
        assert(r.intervals<=MAX_MOVING_PAIR_INTERVALS);
        if(witness!==null){
            overlaps++;assert.equal(r.status,'uncertain');assert(r.lower<=witness+1e-9,JSON.stringify({r,witness}));
        }
    }
    assert(overlaps>10);
    console.log('MOVING PRIMITIVE PAIR Q2C PASS: 36 linear parity cases, pose, fallback, budget, 160 seeded sphere pairs; sampled overlaps='+overlaps);
}finally{fs.rmSync(out,{recursive:true,force:true});}
