/** Pure bounded measurement window. No engine, timer or per-frame logging. */
export interface TimingStats{samples:number;totalMs:number;meanMs:number;minMs:number;p50Ms:number;p95Ms:number;p99Ms:number;maxMs:number;over16_67ms:number;over33_33ms:number;fps:number}
export function summarizeTimings(values:readonly number[]):TimingStats{
    if(!values.length||values.length>3600||values.some(v=>!Number.isFinite(v)||v<0))
        throw Error('Invalid timing window.');
    const sorted=values.slice().sort((a,b)=>a-b);
    const totalMs=values.reduce((sum,v)=>sum+v,0),samples=values.length;
    const percentile=(p:number)=>sorted[Math.max(0,Math.ceil(samples*p)-1)];
    return {samples,totalMs,meanMs:totalMs/samples,minMs:sorted[0],
        p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),maxMs:sorted[samples-1],
        over16_67ms:values.filter(v=>v>1000/60).length,over33_33ms:values.filter(v=>v>1000/30).length,
        fps:totalMs>0?samples*1000/totalMs:0};
}
export class NativeFrameWindow{
    private previous:number|null=null;
    private warm=0;
    private wall:number[]=[];
    private engine:number[]=[];
    private started=false;
    constructor(readonly warmupFrames:number,readonly sampleFrames:number){
        if(!Number.isInteger(warmupFrames)||warmupFrames<0||warmupFrames>1800||
            !Number.isInteger(sampleFrames)||sampleFrames<1||sampleFrames>3600)
            throw Error('Warmup 0–1800; samples 1–3600 frames.');
    }
    public push(nowMs:number,engineDt:number):'warming'|'begin'|'sample'|'complete'{
        if(this.wall.length===this.sampleFrames)throw Error('Window already complete.');
        if(!Number.isFinite(nowMs)||!Number.isFinite(engineDt)||engineDt<0||
           (this.previous!==null&&nowMs<this.previous))throw Error('Invalid frame timestamp or delta.');
        const elapsed=this.previous===null?0:nowMs-this.previous;
        const seeded=this.previous!==null;this.previous=nowMs;
        if(!this.started){
            if(seeded&&this.warm<this.warmupFrames)this.warm++;
            if(this.warm<this.warmupFrames)return 'warming';
            this.started=true;return 'begin';
        }
        this.wall.push(elapsed);this.engine.push(engineDt*1000);
        return this.wall.length===this.sampleFrames?'complete':'sample';
    }
    public report(){
        if(this.wall.length!==this.sampleFrames)throw Error('Incomplete frame window.');
        return {wall:summarizeTimings(this.wall),engineDelta:summarizeTimings(this.engine)};
    }
}
/** Reset counters are not negative work. Return null when comparison invalid. */
export function counterDelta(before:number,after:number):number|null{
    return Number.isFinite(before)&&Number.isFinite(after)&&before>=0&&after>=before?after-before:null;
}
