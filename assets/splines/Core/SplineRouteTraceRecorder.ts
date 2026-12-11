import type {RouteItineraryTelemetry} from '../Components/SplineRouteController';
export type RouteTraceStopReason='manual'|'disabled'|'capture-error'|'clock-overflow'|null;
export interface RouteTraceSample{
    sequence:number;
    elapsedSeconds:number;
    telemetry:RouteItineraryTelemetry;
}
export interface RouteTraceSnapshot{
    schema:'cocos-splines/route-itinerary-trace/v1';
    label:string;
    capacity:number;
    recording:boolean;
    stopReason:RouteTraceStopReason;
    elapsedSeconds:number;
    totalSamples:number;
    droppedSamples:number;
    invalidTicks:number;
    samples:RouteTraceSample[];
}
/** Fixed-capacity sampled observation buffer. No clock, engine or controller
 * commands. Each stored sample has a detached scalar telemetry object. */
export class SplineRouteTraceRecorder{
    private readonly buffer:RouteTraceSample[];
    private total=0;
    private elapsed=0;
    private invalid=0;
    private reason:RouteTraceStopReason=null;
    constructor(private readonly label:string,private readonly capacity:number,read:()=>RouteItineraryTelemetry){
        if(typeof label!=='string'||label.length>128||/[\u0000-\u001f\u007f]/.test(label)||
           !Number.isInteger(capacity)||capacity<1||capacity>512)throw Error('Invalid itinerary trace settings.');
        this.buffer=new Array(capacity);
        this.append(read);
    }
    public get recording():boolean{return this.reason===null;}
    private append(read:()=>RouteItineraryTelemetry):void{
        if(!this.recording)return;
        if(this.total===Number.MAX_SAFE_INTEGER){this.reason='clock-overflow';return;}
        try{
            const sample={sequence:this.total,elapsedSeconds:this.elapsed,telemetry:{...read()}};
            this.buffer[this.total%this.capacity]=sample;
            this.total++;
        }catch{this.reason='capture-error';}
    }
    /** One post-update observation per valid tick, no catch-up loop. */
    public tick(dt:number,read:()=>RouteItineraryTelemetry):void{
        if(!this.recording)return;
        if(!Number.isFinite(dt)||dt<0){this.invalid=Math.min(Number.MAX_SAFE_INTEGER,this.invalid+1);return;}
        const next=this.elapsed+dt;
        if(!Number.isFinite(next)||next>Number.MAX_SAFE_INTEGER){this.reason='clock-overflow';return;}
        this.elapsed=next;
        this.append(read);
    }
    /** Final explicit observation at the same trace clock time. */
    public stop(reason:'manual'|'disabled',read:()=>RouteItineraryTelemetry):boolean{
        if(!this.recording)return false;
        this.append(read);
        if(this.recording)this.reason=reason;
        return true;
    }
    public snapshot():RouteTraceSnapshot{
        const count=Math.min(this.total,this.capacity),first=this.total-count,samples:RouteTraceSample[]=[];
        for(let i=0;i<count;i++){
            const s=this.buffer[(first+i)%this.capacity];
            samples.push({...s,telemetry:{...s.telemetry}});
        }
        return {schema:'cocos-splines/route-itinerary-trace/v1',label:this.label,capacity:this.capacity,
            recording:this.recording,stopReason:this.reason,elapsedSeconds:this.elapsed,totalSamples:this.total,
            droppedSamples:first,invalidTicks:this.invalid,samples};
    }
    public exportJson():string{
        const json=JSON.stringify(this.snapshot());
        if(json.length>2*1024*1024)throw Error('Itinerary trace exceeds size limit.');
        return json;
    }
}
