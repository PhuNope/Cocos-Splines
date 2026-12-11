'use strict';
const {normalizeRouteTrace,analyzeRouteTrace}=require('./SplineRouteTraceAnalysis');
const {formatRouteTelemetry}=require('./SplineRouteTelemetry');
const MAX_HTML=4*1024*1024;
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n===null?'—':Number.isInteger(n)?String(n):String(Number(n.toPrecision(12)));
const modes={idle:'Idle',traveling:'Traveling','traffic-wait':'Traffic wait',dwelling:'Dwell',retrying:'Retry',paused:'Paused',completed:'Completed',failed:'Failed',unowned:'Unowned'};
const colors={idle:'#8b98a8',traveling:'#16845b','traffic-wait':'#c13c48',dwelling:'#3378bb',retrying:'#bb7821',paused:'#8453ad',completed:'#236a46',failed:'#9b2631',unowned:'#555d68'};
const mode=t=>t.phase&&!t.ownsActiveCommand?'unowned':t.state==='traveling'&&t.waitingForTraffic?'traffic-wait':t.state;
const link=(sequence,label='#'+sequence)=>'<a href="#sample-'+sequence+'">'+esc(label)+'</a>';
const styles=':root{color-scheme:light dark;font:15px system-ui,sans-serif;line-height:1.5}body{max-width:1100px;margin:auto;padding:24px}h1,h2{line-height:1.2}section{margin:26px 0}a{color:LinkText}p{overflow-wrap:anywhere}.muted{opacity:.8}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}.card,details{border:1px solid #8b98a8;border-radius:7px;padding:10px;margin:5px 0}.metric{font-size:1.4rem;font-weight:650}.scroll{overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:7px;border-bottom:1px solid #8b98a8;vertical-align:top}th{font-weight:600}summary{cursor:pointer;overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:10px 0}details:target{outline:3px solid #3378bb;scroll-margin:20px}.legend{display:flex;flex-wrap:wrap;gap:12px}.swatch{display:inline-block;width:12px;height:12px;margin-right:5px;border-radius:2px}.timeline{width:100%;height:auto;min-width:300px}svg text{fill:currentColor;font:12px system-ui}';
function renderRouteTraceHtml(value,inputSha256=null){
 const v=normalizeRouteTrace(value),a=analyzeRouteTrace(v),c=a.coverage;
 if(inputSha256!==null&&(typeof inputSha256!=='string'||!/^[a-f0-9]{64}$/.test(inputSha256)))throw Error('Invalid input SHA-256.');
 const metric=(name,n)=>'<div class="card"><div class="muted">'+esc(name)+'</div><div class="metric">'+esc(n)+'</div></div>';
 const row=(...cells)=>'<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
 const summary='<div class="cards">'+[
  metric('Retained / total samples',c.retainedSamples+' / '+c.totalSamples),metric('Dropped samples',c.droppedSamples),
  metric('Retained tick interval',fmt(c.retainedIntervalSeconds)+' s'),metric('Trace clock',fmt(c.elapsedSeconds)+' s'),
  metric('Unobserved prefix',c.unobservedPrefixSeconds===null?'—':fmt(c.unobservedPrefixSeconds)+' s'),
  metric('Unobserved tail',c.unobservedTailSeconds===null?'—':fmt(c.unobservedTailSeconds)+' s'),
  metric('Invalid ticks',c.invalidTicks),metric('Stop reason',c.recording?'Recording':c.stopReason)].join('')+'</div>';
 const legend='<div class="legend">'+Object.keys(modes).map(k=>'<span><span class="swatch" style="background:'+colors[k]+'"></span>'+esc(modes[k])+'</span>').join('')+'</div>';
 const timeline=()=>{
  if(!a.segments.length)return '<p>No positive retained interval. Inspect the individual samples below.</p>';
  const x=t=>12+976*((t-c.firstSampleSeconds)/c.retainedIntervalSeconds);
  const rects=a.segments.map(s=>{
   const start=x(s.startSeconds),end=x(s.endSeconds);
   return '<rect x="'+start+'" y="12" width="'+Math.max(0,end-start)+'" height="32" fill="'+colors[s.mode]+'"><title>'+
    esc(modes[s.mode]+' '+fmt(s.startSeconds)+'–'+fmt(s.endSeconds)+' s; #'+s.startSequence+' to #'+s.endSequence)+'</title></rect>';
  }).join('');
  const axis='<path d="M12 50H988" stroke="currentColor"/><text x="12" y="68">'+esc(fmt(c.firstSampleSeconds)+' s')+
   '</text><text x="988" y="68" text-anchor="end">'+esc(fmt(c.lastSampleSeconds)+' s')+'</text>';
  return '<div class="scroll"><svg class="timeline" viewBox="0 0 1000 76" role="img" aria-label="Estimated modes across retained intervals only">'+rects+axis+'</svg></div>'+
   table(['Mode','Start (s)','End (s)','Estimated seconds','Sample endpoints'],a.segments.map(s=>row(esc(modes[s.mode]),esc(fmt(s.startSeconds)),esc(fmt(s.endSeconds)),esc(fmt(s.endSeconds-s.startSeconds)),link(s.startSequence)+' → '+link(s.endSequence))));
 };
 const durations=table(['Mode','Estimated seconds','Samples'],Object.keys(modes).map(k=>row(esc(modes[k]),esc(fmt(a.secondsByMode[k])),esc(a.samplesByMode[k]))));
 const transitionRows=a.transitions.map(t=>row(link(t.fromSequence),link(t.toSequence),esc(fmt(t.fromSeconds)+' → '+fmt(t.toSeconds)),esc(modes[t.fromMode]+' → '+modes[t.toMode]),esc(t.changedFields.join(', '))));
 const transitions=a.transitions.length?table(['From','To','Observed interval (s)','Mode','Changed fields'],transitionRows):'<p>No changed fields in adjacent retained samples.</p>';
 const observations=a.observations.length?table(['Sample','Observation','Counter values'],a.observations.map(o=>row(link(o.sequence),esc(o.kind),esc(o.previous===undefined?'—':o.previous+' → '+o.current)))):'<p>No review observations in retained samples.</p>';
 const samples=v.samples.map(s=>'<details id="sample-'+s.sequence+'"><summary>#'+s.sequence+' · '+esc(fmt(s.elapsedSeconds)+' s · '+modes[mode(s.telemetry)]+' · arrivals '+s.telemetry.completedArrivals)+'</summary><pre>'+esc(formatRouteTelemetry(s.telemetry))+'</pre><pre>'+esc(JSON.stringify(s.telemetry,null,2))+'</pre></details>').join('')||'<p>No retained samples.</p>';
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
  '<title>Route trace timeline</title><style>'+styles+'</style></head><body><header><h1>Route trace timeline</h1><p>'+esc(v.label||'(unlabeled trace)')+'</p><p class="muted">'+esc(a.scope)+'</p><p>Native acceptance: NOT CERTIFIED</p>'+
  (inputSha256===null?'':'<p class="muted">Input SHA-256: '+inputSha256+'</p>')+'</header><section><h2>Coverage</h2>'+summary+
  '<p>Notes: '+esc(a.notes.join(' · ')||'None')+'</p></section><section><h2>Estimated retained timeline</h2>'+legend+timeline()+
  '<p class="muted">Dropped prefix and unsampled tail are not drawn. Zero-duration changes remain in the transition table.</p>'+durations+
  '</section><section><h2>Observed transitions</h2>'+transitions+'</section><section><h2>Review observations</h2>'+observations+
  '</section><section><h2>Retained samples ('+v.samples.length+')</h2><p>Follow a sample link and expand its details to inspect the scalar snapshot.</p>'+samples+'</section></body></html>';
 if(Buffer.byteLength(html,'utf8')>MAX_HTML)throw Error('Trace viewer exceeds HTML size budget.');
 return html;
}
module.exports={MAX_HTML,renderRouteTraceHtml};
