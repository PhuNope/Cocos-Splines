'use strict';
// Scalar-only contract shared by Scene, main process and Inspector. Explicit
// projection prevents leaking native objects or arbitrary extension fields.
function validateRouteTelemetry(t){
 const fail=()=>{throw Error('Invalid runtime itinerary telemetry.');};
 const count=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
 const num=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;
 const dir=n=>n===1||n===-1;
 const states=['idle','traveling','dwelling','retrying','paused','completed','failed'];
 const phases=['traveling','dwelling','retrying'];
 if(!t||typeof t!=='object'||!states.includes(t.state)||
    !(t.state==='paused'?phases.includes(t.phase):phases.includes(t.state)?t.phase===t.state:t.phase===null)||
    !['pendingStart','ownsActiveCommand','directional','repeat','waitingForTraffic'].every(k=>typeof t[k]==='boolean')||
    !count(t.committedWaypointCount,128)||!count(t.firstPassWaypointCount,t.committedWaypointCount)||
    !count(t.completedArrivals)||!count(t.arrivalCompletedPasses)||!count(t.completedDirectionalCycles)||
    !num(t.dwellRemainingSeconds,3600)||!count(t.retryBudget,32)||!count(t.retryCount,t.retryBudget)||
    !num(t.retryRemainingSeconds,60)||typeof t.lastError!=='string'||t.lastError.length>512)fail();
 const n=t.committedWaypointCount,first=t.firstPassWaypointCount,v=t.completedArrivals;
 const passes=first>0&&n>0&&v>=first?1+(t.repeat?Math.floor((v-first)/n):0):0;
 if(t.arrivalCompletedPasses!==passes||t.completedDirectionalCycles!==
    (t.directional&&t.repeat&&n>0?Math.max(0,Math.floor((v-1)/n)):0)||
    (!t.repeat&&v>first)||(!n&&(first!==0||v!==0||t.directional||t.repeat))||
    (n>0&&first===0)||(t.directional&&first!==n))fail();
 if(t.executionIndex===null){
    if(t.authoredWaypointIndex!==null||t.targetProgress!==null||t.requiredArrivalDirection!==null)fail();
 }else if(!count(t.executionIndex,n-1)||!count(t.authoredWaypointIndex,127)||!num(t.targetProgress,1)||
    (t.directional?!dir(t.requiredArrivalDirection):t.requiredArrivalDirection!==null||t.authoredWaypointIndex!==t.executionIndex))fail();
 if(t.ownsActiveCommand){
    if(t.phase===null||t.executionIndex===null||typeof t.followerPlaying!=='boolean'||!dir(t.travelDirection)||
       t.remainingArrivalsThisPass!==Math.max(0,n-t.executionIndex-(t.phase==='dwelling'?1:0)))fail();
 }else if(t.remainingArrivalsThisPass!==null||t.waitingForTraffic||t.followerPlaying!==null||t.travelDirection!==null)fail();
 if(t.phase!=='dwelling'&&t.dwellRemainingSeconds!==0||t.phase!=='retrying'&&t.retryRemainingSeconds!==0)fail();
 const keys=['state','phase','pendingStart','ownsActiveCommand','directional','repeat','committedWaypointCount',
  'firstPassWaypointCount','executionIndex','authoredWaypointIndex','targetProgress','requiredArrivalDirection',
  'completedArrivals','arrivalCompletedPasses','completedDirectionalCycles','remainingArrivalsThisPass',
  'dwellRemainingSeconds','retryCount','retryBudget','retryRemainingSeconds','waitingForTraffic',
  'followerPlaying','travelDirection','lastError'];
 return Object.fromEntries(keys.map(k=>[k,t[k]]));
}
function formatRouteTelemetry(value){
 const t=validateRouteTelemetry(value),dir=d=>d===1?'Forward (+1)':d===-1?'Backward (-1)':'—',
 row=i=>i===null?'—':String(i+1);
 const lines=['State: '+t.state+(t.state==='paused'?' ('+t.phase+')':'')+(t.pendingStart?' · startup pending':''),
  'Command ownership: '+(t.ownsActiveCommand?'Owned':t.phase?'Lost or unavailable':'No active command'),
  'Mode: '+(t.directional?'Directional':'Ordinary')+' · Repeat: '+(t.repeat?'Yes':'No'),
  'Authored waypoint: '+row(t.authoredWaypointIndex)+' · Execution row: '+row(t.executionIndex)+' / '+t.committedWaypointCount,
  'Target progress: '+(t.targetProgress===null?'—':(t.targetProgress*100).toFixed(2)+'%')+
   ' · Required arrival: '+dir(t.requiredArrivalDirection),
  'Arrivals: '+t.completedArrivals+' · Arrival-completed passes: '+t.arrivalCompletedPasses,
  'First pass: '+t.firstPassWaypointCount+' waypoints · Directional return cycles: '+t.completedDirectionalCycles,
  'Remaining arrivals this pass: '+(t.remainingArrivalsThisPass??'—'),
  'Dwell remaining: '+t.dwellRemainingSeconds.toFixed(2)+' s · Retry: '+t.retryCount+' / '+t.retryBudget+
   ' · Retry delay remaining: '+t.retryRemainingSeconds.toFixed(2)+' s',
  'Traffic waiting: '+(t.ownsActiveCommand?(t.waitingForTraffic?'Yes':'No'):'—')+
   ' · Follower playing: '+(t.followerPlaying===null?'—':t.followerPlaying?'Yes':'No')+' · Travel: '+dir(t.travelDirection)];
 if(t.lastError)lines.push('Last controller error: '+t.lastError);
 lines.push('Snapshot only. Refresh to sample again. Arrival counts are not distance progress or ETA.');
 return lines.join('\n');
}
module.exports={validateRouteTelemetry,formatRouteTelemetry};
