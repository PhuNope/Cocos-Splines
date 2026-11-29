/** Explicit lane layout in the spline's rotated frame X-axis.
 * This shifts actual follower world positions, not the road mesh or lane ID.
 * No implicit lane setting is applied to existing scenes.
 */
export interface LaneLayout {
    enabled:boolean;
    laneId:number;
    laneCount:number;
    laneWidth:number;
}
export function laneLateralOffset(layout:LaneLayout):number{
    if(!layout.enabled)return 0;
    const {laneId,laneCount,laneWidth}=layout;
    if(!Number.isInteger(laneCount)||laneCount<1||laneCount>32||
       !Number.isInteger(laneId)||laneId<0||laneId>=laneCount||
       !Number.isFinite(laneWidth)||laneWidth<=0||laneWidth>100)
        throw Error('Invalid spline physical lane layout.');
    // Lane 0 is -frame-X; lane N-1 is +frame-X.
    return (laneId-(laneCount-1)/2)*laneWidth;
}

/** World lateral displacement between adjacent lane centers. SmootherStep
 * has zero first and second derivative at both endpoints. */
export function laneChangeOffset(from:number,to:number,elapsed:number,duration:number):number{
    if(![from,to,elapsed,duration].every(Number.isFinite)||duration<=0||elapsed<0)
        throw Error('Invalid spline lane change.');
    const t=Math.min(1,elapsed/duration),u=t*t*t*(t*(t*6-15)+10);
    return from+(to-from)*u;
}

/** Accepted longitudinal pieces, in real elapsed seconds. Never interpolate
 * directly across a closed seam or reversal; the caller samples each piece
 * in time order and holds the final progress during any unused frame time. */
export interface LaneSweepLeg {from:number;to:number;seconds:number}
export function buildLaneSweepSampler(legs:readonly LaneSweepLeg[],finalProgress:number,dt:number):
    (fraction:number)=>number{
    const unit=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1;
    if(!unit(finalProgress)||!Number.isFinite(dt)||dt<=0||legs.length>512)
        throw Error('Invalid combined lane sweep.');
    let total=0;
    const ends=legs.map(leg=>{
        if(!unit(leg.from)||!unit(leg.to)||!Number.isFinite(leg.seconds)||leg.seconds<=0)
            throw Error('Invalid lane sweep leg.');
        total+=leg.seconds;return total;
    });
    if(total>dt+1e-7)throw Error('Lane sweep time budget exceeded.');
    return fraction=>{
        if(!unit(fraction))throw Error('Invalid lane sweep fraction.');
        const time=fraction*dt;
        if(!ends.length||time>=total)return finalProgress;
        let lo=0,hi=ends.length-1;
        while(lo<hi){const mid=(lo+hi)>>>1;if(time>=ends[mid])lo=mid+1;else hi=mid;}
        const leg=legs[lo],start=lo?ends[lo-1]:0;
        const t=Math.max(0,Math.min(1,(time-start)/leg.seconds));
        return leg.from+(leg.to-leg.from)*t;
    };
}
