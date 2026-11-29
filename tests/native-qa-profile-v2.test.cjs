'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'native-frame-window-'));
try{
 const file=path.resolve(__dirname,'../examples/installable/Performance/NativeFrameWindow.ts');
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',tmp,file]);
 const {NativeFrameWindow,summarizeTimings,counterDelta}=require(path.join(tmp,'NativeFrameWindow.js'));
 const w=new NativeFrameWindow(2,4);
 assert.equal(w.push(0,.5),'warming');assert.equal(w.push(100,.1),'warming');assert.equal(w.push(200,.1),'begin');
 assert.equal(w.push(210,.01),'sample');assert.equal(w.push(230,.02),'sample');
 assert.equal(w.push(260,.03),'sample');assert.equal(w.push(310,.04),'complete');
 const r=w.report();
 assert.deepEqual(r.wall,{samples:4,totalMs:110,meanMs:27.5,minMs:10,p50Ms:20,p95Ms:50,p99Ms:50,maxMs:50,over16_67ms:3,over33_33ms:1,fps:4000/110});
 assert.equal(r.engineDelta.totalMs,100);assert.equal(r.engineDelta.p95Ms,40);
 assert.throws(()=>w.push(320,.01),/complete/);
 const z=new NativeFrameWindow(0,1);assert.equal(z.push(123,.1),'begin');assert.throws(()=>z.report(),/Incomplete/);
 assert.throws(()=>z.push(122,.1),/timestamp/);assert.throws(()=>z.push(124,NaN),/timestamp/);
 assert.equal(z.push(123,0),'complete');assert.equal(z.report().wall.fps,0);
 assert.throws(()=>new NativeFrameWindow(1801,1));assert.throws(()=>new NativeFrameWindow(0,3601));
 assert.throws(()=>summarizeTimings([]));assert.throws(()=>summarizeTimings([NaN]));assert.throws(()=>summarizeTimings([-1]));
 assert.equal(counterDelta(7,20),13);assert.equal(counterDelta(20,7),null);assert.equal(counterDelta(NaN,2),null);
 const max=new NativeFrameWindow(0,3600);max.push(0,0);for(let i=1;i<=3600;i++)max.push(i*20,.02);
 assert.equal(max.report().wall.samples,3600);assert.equal(max.report().wall.fps,50);
 console.log('NATIVE QA WINDOW PASS: warmup boundaries, nearest-rank percentiles, wall/engine separation, bounded samples and counter reset detection.');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
