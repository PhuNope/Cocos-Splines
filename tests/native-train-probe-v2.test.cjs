'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'train-native-probe-'));
try{
 cp.execFileSync('tsc',['--strict','--target','ES2020','--module','commonjs','--outDir',dir,path.resolve(__dirname,'../examples/installable/Performance/NativeTrainProbeMath.ts')]);
 const {validateTrainProbeConfig,trainProbeCommand,checkTrainProbeRow,TRAIN_PROBE_MODES}=require(path.join(dir,'NativeTrainProbeMath.js'));
 for(let m=0;m<4;m++)for(const cars of [1,4,8,16])assert.equal(validateTrainProbeConfig(m,cars,5),TRAIN_PROBE_MODES[m]);
 for(const args of [[4,4,5],[0,3,5],[0,4,0],[0,4,31]])assert.throws(()=>validateTrainProbeConfig(...args));
 assert.deepEqual([0,19,20,39,40,59].map(t=>trainProbeCommand('dynamic-shared-loop',t)),[4,4,0,0,4,4]);
 assert.equal(trainProbeCommand('dynamic-endpoint',20),4);assert.throws(()=>trainProbeCommand('dynamic-endpoint',60));
 const row={tick:0,durationMs:1,head:1,speed:2,biases:[.1,.05,.01],locations:[1,153,148,143],gaps:[1,1.1,.9],wheelbases:[2],playing:true};
 assert(checkTrainProbeRow('dynamic-propagated-loop',4,157,row));
 for(const patch of [{durationMs:NaN},{locations:[1,148,153,143]},{gaps:[1,1.5,1]},{wheelbases:[2.01]},{biases:[2,0,0]},{playing:false},{locations:[1,153,148,2]}])
  assert(!checkTrainProbeRow('dynamic-propagated-loop',4,157,{...row,...patch}));
 const end={...row,head:118,speed:0,locations:[118,113,108,103],playing:false};
 assert(checkTrainProbeRow('dynamic-endpoint',4,120,end));
 assert(!checkTrainProbeRow('dynamic-endpoint',4,120,{...end,speed:1}));
 assert(!checkTrainProbeRow('dynamic-endpoint',4,120,{...end,head:117,locations:[117,112,107,102]}));
 assert(checkTrainProbeRow('geometric-loop',1,157,{...row,locations:[1],biases:[],gaps:[],speed:0}));
 console.log('NATIVE TRAIN PROBE PASS: schedule and geometric predicates; native execution NOT RUN.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
