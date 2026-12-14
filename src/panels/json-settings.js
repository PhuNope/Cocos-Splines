'use strict';
const NAME='cocos-splines';
module.exports=Editor.Panel.define({
 template:`<section class="settings"><header><strong>Spline JSON Settings</strong><span id="dirty"></span></header>
 <div class="toolbar"><button id="open">Open JSON…</button><button id="reload">Reload / discard</button>
 <select id="mode" aria-label="Settings mode"><option value="auto">Auto detect</option><option value="geometry">Spline Geometry</option>
 <option value="authoring">Spline Authoring</option><option value="authoring-group">Spline Authoring Group</option>
 <option value="geometry-graph">Geometry Graph</option><option value="population-graph">Population Graph</option><option value="profile">Geometry Profile</option></select></div>
 <div id="file">No JSON asset opened</div><textarea id="text" spellcheck="false" aria-label="JSON settings" placeholder="Open a project JSON asset or paste JSON to validate."></textarea>
 <div class="toolbar"><button id="validate">Validate</button><button id="format">Format JSON</button><button id="save">Save</button></div>
 <pre id="status" role="status">Open an example JSON or paste settings to validate.</pre>
 <small>Schema validation only. Save changes the project JSON, not Scene components or native asset references.</small></section>`,
 style:`:host{display:flex;min-height:0;height:100%;color:var(--color-normal-contrast,#ddd)}
 .settings{display:flex;flex-direction:column;gap:8px;padding:12px;flex:1;min-width:0;min-height:0}
 header,.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}header strong{font-size:15px}#dirty{opacity:.7}
 button,select{background:var(--color-normal-fill,#333);color:inherit;border:1px solid #666;padding:5px 9px;border-radius:3px}
 button:disabled{opacity:.45}#file{font-size:11px;overflow-wrap:anywhere}
 textarea{resize:none;flex:1;min-height:140px;box-sizing:border-box;background:var(--color-normal-fill-emphasis,#222);color:inherit;border:1px solid #666;padding:10px;font:12px/1.45 monospace;tab-size:2;white-space:pre}
 #status{white-space:pre-wrap;overflow-wrap:anywhere;max-height:120px;overflow:auto;margin:0;padding:8px;background:rgba(0,0,0,.15)}
 #status[data-ok="true"]{color:#76c58e}#status[data-ok="false"]{color:#e89b8c}small{opacity:.7}`,
 $:{open:'#open',reload:'#reload',mode:'#mode',file:'#file',text:'#text',validate:'#validate',format:'#format',save:'#save',status:'#status',dirty:'#dirty'},
 ready(){
  const ui=this.$;let file=null,revision=null,original='',busy=false,closed=false;
  const dirty=()=>ui.text.value!==original;
  const update=()=>{
   ui.open.disabled=busy||dirty();ui.reload.disabled=busy||(!file&&!dirty());
   ui.save.disabled=busy||!file||!dirty();ui.validate.disabled=busy;ui.format.disabled=busy;
   ui.mode.disabled=busy;ui.text.readOnly=busy;ui.dirty.textContent=dirty()?'Unsaved changes':'';
  };
  const show=(message,ok)=>{if(closed)return;ui.status.textContent=message;ui.status.dataset.ok=String(ok);};
  const request=(message,...args)=>Editor.Message.request(NAME,message,...args);
  const apply=r=>{if(closed)return;file=r.file;revision=r.revision;original=r.text;ui.text.value=r.text;ui.file.textContent='assets/'+file;
   ui.mode.value=r.validation.mode||'auto';show(r.validation.ok?'Valid '+r.validation.mode:r.validation.errors.join('\n'),r.validation.ok);};
  const run=async action=>{if(busy||closed)return;busy=true;update();try{await action();}
   catch(e){show(String(e?.message||e),false);}finally{busy=false;if(!closed)update();}};
  const ensure=r=>{if(!r?.ok)throw Error(r?.error||'JSON settings request failed.');return r;};
  const validate=async()=>{const r=ensure(await request('validate-json-settings',ui.text.value,ui.mode.value)).validation;
   show(r.ok?'Valid '+r.mode:r.errors.join('\n'),r.ok);return r;};
  const listeners=[
   [ui.text,'input',()=>{show('Draft changed. Validate before saving.',false);update();}],
   [ui.mode,'change',()=>{show('Mode changed. Validate the draft.',false);update();}],
   [ui.open,'click',()=>run(async()=>{const r=await request('open-json-settings');if(!r?.canceled)apply(ensure(r));})],
   [ui.reload,'click',()=>run(async()=>{if(file)apply(ensure(await request('read-json-settings',file)));
    else{ui.text.value='';original='';show('Draft discarded.',true);}})],
   [ui.validate,'click',()=>run(validate)],
   [ui.format,'click',()=>run(async()=>{const r=await validate();if(!r.ok||closed)return;
    const text=JSON.stringify(JSON.parse(ui.text.value),null,2)+'\n';
    const formatted=ensure(await request('validate-json-settings',text,r.mode)).validation;
    if(!formatted.ok){show(formatted.errors.join('\n'),false);return;}
    if(!closed)ui.text.value=text;show('Formatted; valid '+r.mode,true);})],
   [ui.save,'click',()=>run(async()=>{const r=await validate();if(!r.ok||closed)return;
    const saved=ensure(await request('save-json-settings',file,revision,ui.text.value,r.mode));
    apply(saved);show('Saved '+saved.file+(saved.refreshWarning?' — '+saved.refreshWarning:''),true);})]
  ];
  for(const [node,event,handler] of listeners)node.addEventListener(event,handler);
  this._disposeJsonSettings=()=>{closed=true;for(const [node,event,handler] of listeners)node.removeEventListener(event,handler);};
  update();
 },
 close(){this._disposeJsonSettings?.();delete this._disposeJsonSettings;}
});
