'use strict';
// Offline, dependency-free comparison of C1 JSON reports. Never certifies native QA.
const fs=require('node:fs'),path=require('node:path');
const ENV=['creator','gizmos','target','os','cpu','gpu','resolution','fpsCap','vsync','powerMode','scene','workload'];
const CONFIG=['fixture','followers','warmup','samples','headway','proximity','prediction'];
const TIMING=['meanMs','p50Ms','p95Ms','p99Ms','maxMs','fps','over16_67ms','over33_33ms'];
const WORK=['headwayQueries','headwayCandidates','indexedHeadwayQueries','proximityQueries','proximityCandidates','proximityFallbacks','proximitySegmentTests'];
const object=(v)=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const requireThat=(ok,message)=>{if(!ok)throw Error(message);};
const median=values=>{const a=values.slice().sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
function parseReport(text){
    requireThat(typeof text==='string'&&text.length<=2097152,'Report exceeds 2 MiB or is not text.');
    const raw=text.trim(),prefix='[CocosSplinesNativeQA] ';
    if(raw.startsWith('{'))return JSON.parse(raw);
    const rows=raw.split(/\r?\n/).filter(line=>line.includes(prefix));
    requireThat(rows.length===1,'Expected exactly one NativeQA report line per file.');
    return JSON.parse(rows[0].slice(rows[0].indexOf(prefix)+prefix.length));
}
function environment(env){
    requireThat(object(env),'Missing environment.');
    return ENV.map(key=>{
        requireThat(typeof env[key]==='string'&&env[key].trim().length>0&&env[key].length<=256,'Missing/invalid environment.'+key);
        return env[key].trim();
    });
}
function configuration(r){
    const c=r.config;
    requireThat(object(c)&&typeof c.fixture==='boolean'&&count(c.followers)&&count(c.warmup)&&count(c.samples)&&
        c.warmup<=1800&&c.samples>=1&&c.samples<=3600&&
        (c.fixture?c.followers>=1&&c.followers<=1000:c.followers===0)&&
        ['headway','proximity','prediction'].every(k=>typeof c[k]==='boolean')&&(!c.prediction||c.proximity),'Invalid report config.');
    return CONFIG.map(k=>c[k]);
}
function validateTiming(t,samples,wall){
    requireThat(object(t)&&t.samples===samples&&['totalMs','minMs',...TIMING].every(k=>nonnegative(t[k])),
        'Invalid timing metrics.');
    requireThat(t.minMs<=t.p50Ms&&t.p50Ms<=t.p95Ms&&t.p95Ms<=t.p99Ms&&t.p99Ms<=t.maxMs&&
        t.minMs<=t.meanMs&&t.meanMs<=t.maxMs&&count(t.over16_67ms)&&count(t.over33_33ms)&&
        t.over33_33ms<=t.over16_67ms&&t.over16_67ms<=samples,'Inconsistent timing metrics.');
    const near=(a,b)=>Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
    requireThat(near(t.meanMs,t.totalMs/samples)&&near(t.fps,t.totalMs>0?samples*1000/t.totalMs:0),'Inconsistent timing totals.');
    if(wall)requireThat(t.totalMs>0,'Wall clock did not advance.');
}
function inspectReport(r){
    requireThat(object(r)&&r.schema==='cocos-splines-native-profile-v1'&&r.completed===true,'Unsupported or incomplete native profile.');
    const config=configuration(r),c=r.config;
    requireThat(['performance.now','Date.now'].includes(r.clock),'Unsupported report clock.');
    validateTiming(r.timing?.wall,c.samples,true);validateTiming(r.timing?.engineDelta,c.samples,false);
    requireThat(object(r.work)&&WORK.every(k=>r.work[k]===null||count(r.work[k])),'Invalid operation counters.');
    requireThat(object(r.cleanup)&&count(r.cleanup.remainingHeadway)&&count(r.cleanup.remainingProximity),'Missing cleanup metrics.');
    for(const key of ['initial','start','end','after'])for(const registry of ['headway','proximity'])
        requireThat(count(r[key]?.[registry]?.occupants),'Missing registry occupancy: '+key+'.'+registry);
    const issues=[];
    if(WORK.some(k=>r.work[k]===null))issues.push('Registry counter reset or invalid delta.');
    if(r.cleanup.remainingHeadway||r.cleanup.remainingProximity)issues.push('Owned registrations remain after cleanup.');
    if(c.fixture){
        const f=r.fixture;
        requireThat(object(f)&&['playing','headwayBlocked','proximityBlocked','invalidProgress','headwayRegistered','proximityRegistered'].every(k=>count(f[k])&&f[k]<=c.followers),'Invalid fixture metrics.');
        if(f.playing!==c.followers||f.invalidProgress||f.headwayBlocked||f.proximityBlocked)issues.push('Fixture playback/progress/clearance check failed.');
        for(const reg of ['headway','proximity']){
            const expected=c[reg]?c.followers:0;
            if(f[reg+'Registered']!==expected)issues.push(reg+' owned registration mismatch.');
            if(r.initial[reg].occupants!==0||r.after[reg].occupants!==0||
                r.start[reg].occupants!==expected||r.end[reg].occupants!==expected)
                issues.push(reg+' global registry is not isolated or cleanup mismatch.');
        }
        if(c.headway&&r.work.headwayQueries===0)issues.push('No headway queries during measurement.');
        if(c.proximity&&r.work.proximityQueries===0)issues.push('No proximity queries during measurement.');
    }
    return {config,issues};
}
function group(input,read){
    requireThat(object(input)&&typeof input.build==='string'&&/^[a-f0-9]{40}$/i.test(input.build),'A full 40-hex build SHA is required.');
    const env=environment(input.environment);
    requireThat(Array.isArray(input.reports)&&input.reports.length>=3&&input.reports.length<=30&&
        input.reports.every(p=>typeof p==='string'&&p.length>0)&&new Set(input.reports).size===input.reports.length,
        'Provide 3–30 distinct report paths per build.');
    const rows=input.reports.map(file=>{
        const report=parseReport(read(file)),check=inspectReport(report);
        return {file,report,...check};
    });
    const first=rows[0],key=JSON.stringify(first.config);
    requireThat(rows.every(row=>JSON.stringify(row.config)===key&&row.report.clock===first.report.clock),
        'Reports within one build have different configurations or clocks.');
    // Use the median of independent per-run summaries, not a pooled percentile.
    const stats={};
    for(const kind of ['wall','engineDelta']){
        stats[kind]={};
        for(const field of TIMING){
            const values=rows.map(r=>r.report.timing[kind][field]);
            stats[kind][field]={median:median(values),min:Math.min(...values),max:Math.max(...values)};
        }
    }
    stats.workPerFrame={};
    for(const k of WORK){
        const values=rows.map(r=>r.report.work[k]===null?null:r.report.work[k]/r.report.config.samples);
        stats.workPerFrame[k]=values.includes(null)?null:{median:median(values),min:Math.min(...values),max:Math.max(...values)};
    }
    return {build:input.build.toLowerCase(),env,config:first.config,clock:first.report.clock,stats,
        runs:rows.map(({file,issues})=>({file,issues})),issues:rows.flatMap(row=>row.issues.map(issue=>row.file+': '+issue))};
}
function compare(manifest,read){
    requireThat(object(manifest)&&manifest.schema==='cocos-splines-native-comparison-v1','Invalid comparison manifest schema.');
    const baseline=group(manifest.baseline,read),candidate=group(manifest.candidate,read);
    const blockers=[...baseline.issues,...candidate.issues];
    if(baseline.build===candidate.build)blockers.push('Baseline and candidate build SHA are identical.');
    if(JSON.stringify(baseline.env)!==JSON.stringify(candidate.env))blockers.push('Environment mismatch: '+ENV.filter((_,i)=>baseline.env[i]!==candidate.env[i]).join(', '));
    if(JSON.stringify(baseline.config)!==JSON.stringify(candidate.config))blockers.push('Workload configuration mismatch: '+CONFIG.filter((_,i)=>baseline.config[i]!==candidate.config[i]).join(', '));
    if(baseline.clock!==candidate.clock)blockers.push('Clock source mismatch.');
    if(baseline.runs.some(a=>candidate.runs.some(b=>a.file===b.file)))blockers.push('Report path reused across builds.');
    let delta=null;
    if(!blockers.length){
        delta={};
        const change=(a,b)=>({absolute:b-a,percent:a===0?null:100*(b-a)/a});
        for(const kind of ['wall','engineDelta']){
            delta[kind]={};
            for(const k of TIMING)delta[kind][k]=change(baseline.stats[kind][k].median,candidate.stats[kind][k].median);
        }
        delta.workPerFrame={};
        for(const k of WORK)delta.workPerFrame[k]=change(baseline.stats.workPerFrame[k].median,candidate.stats.workPerFrame[k].median);
    }
    return {schema:'cocos-splines-native-comparison-result-v1',status:blockers.length?'NOT_COMPARABLE':'COMPARABLE',
        blockers,environmentKeys:ENV,configKeys:CONFIG,baseline,candidate,delta,
        nativeAcceptance:'NOT_CERTIFIED',notes:['Median of independent run summaries; not pooled percentiles.',
        'Environment and build identity are operator-supplied; not attested. Global counters require isolated fixture.',
        'Positive percentage means increase, not improvement. No automatic speedup threshold or release approval.']};
}
module.exports={parseReport,inspectReport,compare};
if(require.main===module){
    try{
        requireThat(process.argv.length===3,'Usage: node compare-native-profiles.cjs <manifest.json>');
        const filename=path.resolve(process.argv[2]),base=path.dirname(filename);
        const read=file=>{const p=path.resolve(base,file);requireThat(fs.statSync(p).size<=2097152,'File exceeds 2 MiB: '+file);return fs.readFileSync(p,'utf8');};
        const result=compare(JSON.parse(read(filename)),read);
        console.log(JSON.stringify(result,null,2));if(result.status!=='COMPARABLE')process.exitCode=2;
    }catch(error){console.error(String(error));process.exitCode=1;}
}
