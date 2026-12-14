'use strict';
// Q2b: forward WORLD pose sampling, independent of inverse-query solver.
// Sampling is a falsification oracle, not a continuous collision certificate.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),
    path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'spl-rotating-oracle-'));
const p=(x=0,y=0,z=0)=>({x,y,z});
const add=(a,b)=>p(a.x+b.x,a.y+b.y,a.z+b.z),sub=(a,b)=>p(a.x-b.x,a.y-b.y,a.z-b.z);
const mul=(a,s)=>p(a.x*s,a.y*s,a.z*s),dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a,b)=>p(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
const len=a=>Math.hypot(a.x,a.y,a.z),unit=a=>mul(a,1/len(a));
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const mix=(a,b,t)=>add(mul(a,1-t),mul(b,t));
const axes=[p(1),p(0,1),p(0,0,1)];
// Forward quaternion rotation rather than the production inverse Rodrigues
// transform. Independent static distances; no production BVH or shape queries.
function rotate(v,q){
    const u=p(q.x,q.y,q.z),t=mul(cross(u,v),2);
    return add(v,add(mul(t,q.w),cross(u,t)));
}
function quat(axis,angle){
    const s=Math.sin(angle/2);return {...mul(axis,s),w:Math.cos(angle/2)};
}
function pose(m,time){
    const speed=len(m.angularVelocity),q=speed>0?quat(unit(m.angularVelocity),speed*time):quat(axes[0],0);
    const origin=add(add(m.pivot,mul(m.velocity,time)),mul(m.acceleration||p(),.5*time*time));
    return {point:v=>add(origin,rotate(sub(v,m.pivot),q)),vector:v=>rotate(v,q)};
}
function segmentDistance(v,a,b){
    const d=sub(b,a),n=dot(d,d);
    return len(sub(v,add(a,mul(d,n>0?clamp(dot(sub(v,a),d)/n,0,1):0))));
}
function triangleDistance(v,a,b,c){
    const ab=sub(b,a),ac=sub(c,a),n=cross(ab,ac),nn=dot(n,n);
    let edge=Math.min(segmentDistance(v,a,b),segmentDistance(v,b,c),segmentDistance(v,c,a));
    if(nn<=1e-20)return edge;
    const d=dot(sub(v,a),n),projected=sub(v,mul(n,d/nn)),ap=sub(projected,a);
    const aa=dot(ab,ab),bb=dot(ac,ac),abac=dot(ab,ac),den=aa*bb-abac*abac;
    const u=(bb*dot(ap,ab)-abac*dot(ap,ac))/den,
        w=(aa*dot(ap,ac)-abac*dot(ap,ab))/den;
    if(u>=0&&w>=0&&u+w<=1)edge=Math.min(edge,Math.abs(d)/Math.sqrt(nn));
    return edge;
}
function gapAt(c,f){
    const time=c.motion.seconds*((c.options.fromFraction??0)+
        ((c.options.toFraction??1)-(c.options.fromFraction??0))*f);
    const m=pose(c.motion,time),v=mix(c.start,c.end,f),s=c.shape;
    if(s.kind==='obb'){
        const d=sub(v,m.point(s.box.center)),h=s.box.half;
        return Math.hypot(...s.box.axes.map((a,i)=>Math.max(0,Math.abs(dot(d,m.vector(a)))-[h.x,h.y,h.z][i])))-c.radius;
    }
    if(s.kind==='capsule')return Math.max(0,segmentDistance(v,m.point(s.capsule.a),m.point(s.capsule.b))-s.capsule.radius)-c.radius;
    const vertices=c.vertices.map(m.point);
    let d=Infinity;
    for(let i=0;i<c.indices.length;i+=3)d=Math.min(d,triangleDistance(v,vertices[c.indices[i]],vertices[c.indices[i+1]],vertices[c.indices[i+2]]));
    return d-c.radius;
}
const SAMPLES=1024,MARGIN=1e-6;
function sample(c){
    let first=null,minimum=Infinity;
    for(let i=0;i<=SAMPLES;i++){
        const f=i/SAMPLES,g=gapAt(c,f);
        assert(Number.isFinite(g),c.id+' non-finite oracle');
        minimum=Math.min(minimum,g);
        if(first===null&&g < -MARGIN)first=f;
    }
    return {first,minimum};
}
function validateResult(c,r,oracle,label,work){
    const msg=c.id+' '+label+' '+JSON.stringify(r);
    assert(Number.isInteger(r.intervals)&&r.intervals>=0&&r.intervals<=(c.options.maxIntervals??4096),msg);
    assert(Number.isInteger(work)&&work>=0&&work<=(c.options.maxMeshWork??32768),msg);
    if(r.status==='clear'){
        assert.equal(oracle.first,null,msg+' missed sampled overlap');
        return;
    }
    assert(['contact','uncertain'].includes(r.status),msg);
    assert(Number.isFinite(r.lower)&&Number.isFinite(r.upper)&&r.lower>=0&&r.lower<=r.upper&&r.upper<=1,msg);
    if(oracle.first!==null)assert(r.lower<=oracle.first+1e-9,msg+' prefix passed known overlap');
    if(r.status==='contact'){
        assert(Number.isFinite(r.witness)&&r.witness>=r.lower&&r.witness<=r.upper,msg);
        assert(gapAt(c,r.witness)<=MARGIN,msg+' reported witness does not overlap');
    }else assert.equal(r.witness,null,msg);
}
try{
    cp.execFileSync('tsc',['--target','ES2020','--module','commonjs','--strict','--skipLibCheck',
        '--rootDir',root,'--outDir',out,path.join(root,'assets/splines/Core/SplineRotatingProximity.ts'),
        path.join(root,'tests/fixtures/rotating-proximity-q1-baseline.ts')],{stdio:'pipe'});
    const core=path.join(out,'assets/splines/Core');
    const {sweepRotatingProximity:current}=require(path.join(core,'SplineRotatingProximity.js'));
    const {sweepRotatingProximity:baseline}=require(path.join(out,'tests/fixtures/rotating-proximity-q1-baseline.js'));
    const {buildProximityTriangleMesh}=require(path.join(core,'SplineProximityMesh.js'));
    const cases=[];
    let seed=0x731ab924;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const vec=s=>p((rnd()*2-1)*s,(rnd()*2-1)*s,(rnd()*2-1)*s);
    const direction=()=>unit(add(vec(1),p(0,0,2)));
    const mesh=(vertices,indices)=>({shape:{kind:'mesh',mesh:buildProximityTriangleMesh(vertices,indices)},vertices,indices});
    for(const kind of ['obb','capsule','mesh']){
        for(let i=0;i<48;i++){
            const pivot=vec(4),center=add(pivot,vec(3)),basis=quat(direction(),rnd()*Math.PI);
            const basisAxes=axes.map(v=>rotate(v,basis));
            const width=.3+rnd()*1.2;
            let geometry,anchor=center;
            if(kind==='obb')geometry={shape:{kind,box:{center,half:p(width,.2+rnd(),.15+rnd()),axes:basisAxes}}};
            else if(kind==='capsule'){
                const delta=mul(basisAxes[1],width);
                geometry={shape:{kind,capsule:{a:sub(center,delta),b:add(center,delta),radius:.1+rnd()*.4}}};
            }else{
                const a=add(center,mul(basisAxes[0],width)),b=add(center,mul(basisAxes[1],width)),
                    d=sub(center,mul(add(basisAxes[0],basisAxes[1]),width));
                geometry=mesh([a,b,d,add(center,mul(basisAxes[2],width))],[0,1,2,0,2,3]);
                anchor=mul(add(add(a,b),d),1/3);
            }
            const motion={pivot,velocity:vec(4),acceleration:vec(6),angularVelocity:mul(direction(),(rnd()*2-1)*26),
                seconds:i%12===0?0:.2+rnd()*.8};
            const options={fromFraction:i%3===0?.15:0,toFraction:i%3===0?.85:1};
            if(i%12===1)options.toFraction=options.fromFraction;
            const midpoint=pose(motion,motion.seconds*(options.fromFraction+options.toFraction)/2).point(anchor);
            const offset=i%3===0?p():i%3===1?p(30,25,20):vec(3);
            const shift=vec(2),target=add(midpoint,offset);
            cases.push({id:kind+'-'+i,group:'seeded',...geometry,motion,options,radius:.15+rnd()*.3,
                start:sub(target,shift),end:add(target,shift)});
        }
    }
    // Comparable operation-count gates, same input and caps. Offset along
    // the axis is large while the perpendicular orbit is small. The old
    // bound exhausts budget or visits many intervals; new one clears at root.
    for(const offset of [200,50000]){
        const motion={pivot:p(),velocity:p(),angularVelocity:p(0,0,30),seconds:1};
        const options={maxIntervals:4096,maxMeshWork:32768};
        const common={group:'axial',motion,options,start:p(2,0,offset),end:p(2,0,offset),radius:.2};
        cases.push({...common,id:'axial-obb-'+offset,shape:{kind:'obb',box:{center:p(0,0,offset),half:p(.1,.1,3),axes}}});
        cases.push({...common,id:'axial-capsule-'+offset,shape:{kind:'capsule',capsule:{a:p(0,0,offset-3),b:p(0,0,offset+3),radius:.1}}});
        cases.push({...common,id:'axial-mesh-'+offset,...mesh([p(.1,-.1,offset-1),p(.1,.1,offset-1),p(.1,0,offset+1)],[0,1,2])});
    }
    // Explicit high-angle contact, near-graze and acceleration reversal.
    const box={kind:'obb',box:{center:p(),half:p(3,.1,.1),axes}};
    const motion={pivot:p(),velocity:p(),angularVelocity:p(0,0,8*Math.PI),seconds:1};
    cases.push({id:'four-turns',group:'edge',shape:box,motion,options:{},start:p(0,2),end:p(0,2),radius:.2});
    cases.push({id:'grazing',group:'edge',shape:{kind:'capsule',capsule:{a:p(3),b:p(3),radius:.2}},
        motion:{...motion,angularVelocity:p(0,0,Math.PI/2)},options:{},start:p(0,3.4),end:p(0,3.4),radius:.2});
    cases.push({id:'acceleration-reversal',group:'edge',shape:{kind:'capsule',capsule:{a:p(2),b:p(2),radius:.2}},
        motion:{...motion,angularVelocity:p(),velocity:p(-4),acceleration:p(8)},options:{},start:p(1),end:p(1),radius:.2});
    const rows=[],coverage={};
    for(const c of cases){
        const oracle=sample(c);
        if(c.group==='seeded'){
            const v=coverage[c.shape.kind]??={overlap:0,noSampledOverlap:0};
            v[oracle.first===null?'noSampledOverlap':'overlap']++;
            if(Number(c.id.split('-')[1])%3===0)assert.notEqual(oracle.first,null,c.id+' targeted overlap missing');
            if(Number(c.id.split('-')[1])%3===1)assert(oracle.minimum>1,c.id+' targeted clearance missing');
        }
        const run=(fn,label)=>{
            const metrics={work:0};
            const result=fn(c.start,c.end,c.radius,c.shape,c.motion,{...c.options,meshWorkMetrics:metrics});
            validateResult(c,result,oracle,label,metrics.work);
            return {...result,meshWork:metrics.work};
        };
        const before=run(baseline,'baseline'),after=run(current,'current');
        if(c.group==='axial'){
            assert.equal(after.status,'clear',c.id);
            assert.equal(after.intervals,1,c.id);
            assert(before.intervals>after.intervals,c.id+' expected fewer intervals');
            if(c.shape.kind==='mesh')assert(before.meshWork>after.meshWork,c.id+' expected fewer BVH considerations');
        }
        if(c.id==='grazing')assert.notEqual(after.status,'clear','tangency is not clearance');
        rows.push({id:c.id,group:c.group,kind:c.shape.kind,oracle,before,after});
    }
    for(const v of Object.values(coverage))assert(v.overlap>=16&&v.noSampledOverlap>=16);
    const sum=(rows,key,field)=>rows.reduce((n,r)=>n+r[key][field],0);
    const totals={};
    for(const group of ['seeded','axial','edge']){
        const selected=rows.filter(r=>r.group===group);
        totals[group]={cases:selected.length,beforeIntervals:sum(selected,'before','intervals'),
            afterIntervals:sum(selected,'after','intervals'),beforeMeshWork:sum(selected,'before','meshWork'),
            afterMeshWork:sum(selected,'after','meshWork'),improved:selected.filter(r=>r.after.intervals<r.before.intervals).length,
            unchanged:selected.filter(r=>r.after.intervals===r.before.intervals).length,
            regressed:selected.filter(r=>r.after.intervals>r.before.intervals).length};
    }
    const report={schema:'cocos-splines/rotating-proximity-q2b/v1',baselineCommit:'afc714a11854d3f0a64491f23a2ce0dc6bdfe9e3',
        seed:'0x731ab924',samplesPerCase:SAMPLES+1,coverage,totals,rows,
        limits:'Sampled oracle and deterministic operation counts only; no continuous proof or native timing.'};
    const build=path.join(root,'builds');
    fs.mkdirSync(build,{recursive:true});
    fs.writeFileSync(path.join(build,'rotating-proximity-q2-profile.json'),JSON.stringify(report,null,2)+'\n');
    console.log('ROTATING Q2B ORACLE PASS '+JSON.stringify({coverage,totals}));
}finally{fs.rmSync(out,{recursive:true,force:true});}
