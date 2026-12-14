'use strict';
const NAME='cocos-splines';
module.exports=Editor.Panel.define({
 template:`<section class="settings"><header><strong>Spline JSON Settings</strong><span id="dirty"></span></header>
 <div class="toolbar"><button id="open">Open JSON…</button><button id="reload">Reload / discard</button>
 <select id="mode" aria-label="Settings mode"><option value="auto">Auto detect</option><option value="geometry">Spline Geometry</option>
 <option value="authoring">Spline Authoring</option><option value="authoring-group">Spline Authoring Group</option>
 <option value="geometry-graph">Geometry Graph</option><option value="population-graph">Population Graph</option><option value="profile">Geometry Profile</option></select></div>
 <div id="file">No JSON asset opened</div>
 <div class="toolbar"><button id="raw">JSON</button><button id="structured">Properties</button></div>
 <section id="properties" hidden>
 <form id="searchForm" class="toolbar"><input id="filter" type="search" maxlength="200" placeholder="Find property by path" aria-label="Filter properties"><button id="search" type="submit">Find</button></form>
 <div id="rows"></div><div class="toolbar"><button id="prev">Previous</button><span id="page"></span><button id="next">Next</button></div>
 <small>Edit existing values. Add or remove nodes, array items or fields in JSON mode. Each edit is validated before updating the draft.</small></section>
 <textarea id="text" spellcheck="false" aria-label="JSON settings" placeholder="Open a project JSON asset or paste JSON to validate."></textarea>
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
 [hidden]{display:none!important}
 #properties{flex:1;min-height:140px;display:flex;flex-direction:column;gap:6px;overflow:hidden}
 #rows{overflow:auto;flex:1;min-height:0}
 .property{display:grid;grid-template-columns:minmax(110px,1fr) minmax(80px,1fr);gap:8px;align-items:center;padding:5px 2px;border-bottom:1px solid #444}
 .property label{font:11px monospace;overflow-wrap:anywhere}
 .property input:not([type=checkbox]),.property select,#filter{box-sizing:border-box;width:100%;min-width:0;background:var(--color-normal-fill,#333);color:inherit;border:1px solid #666;padding:4px}
 .property input[readonly]{opacity:.65}#searchForm #filter{flex:1}#page{font-size:11px}
 #status[data-ok="true"]{color:#76c58e}#status[data-ok="false"]{color:#e89b8c}small{opacity:.7}`,
 $:{open:'#open',reload:'#reload',mode:'#mode',file:'#file',text:'#text',validate:'#validate',format:'#format',save:'#save',status:'#status',dirty:'#dirty',
 raw:'#raw',structured:'#structured',properties:'#properties',searchForm:'#searchForm',filter:'#filter',search:'#search',
 rows:'#rows',prev:'#prev',next:'#next',page:'#page'},
 ready(){
  const ui=this.$;let file=null,revision=null,original='',busy=false,closed=false;
  let structured=false,page=0,pages=1,filter='';
  const dirty=()=>ui.text.value!==original;
  const update=()=>{
   ui.open.disabled=busy||dirty();ui.reload.disabled=busy||(!file&&!dirty());
   ui.save.disabled=busy||!file||!dirty();ui.validate.disabled=busy;ui.format.disabled=busy;
   ui.mode.disabled=busy;ui.text.readOnly=busy;ui.dirty.textContent=dirty()?'Unsaved changes':'';
   ui.text.hidden=structured;ui.properties.hidden=!structured;
   ui.raw.disabled=busy||!structured;ui.structured.disabled=busy||structured;
   ui.search.disabled=busy;ui.filter.disabled=busy;ui.prev.disabled=busy||page===0;ui.next.disabled=busy||page>=pages-1;
   for(const input of ui.rows.querySelectorAll('input,select'))input.disabled=busy||input.dataset.readonly==='true';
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
  const refreshProperties=async()=>{
   const r=ensure(await request('list-json-properties',ui.text.value,ui.mode.value,filter,page));
   if(closed)return;
   page=r.page;pages=r.pages;ui.page.textContent=(page+1)+' / '+pages+' · '+r.total+' fields';
   const doc=ui.rows.ownerDocument,fragment=doc.createDocumentFragment();
   for(const f of r.fields){
    const row=doc.createElement('div');row.className='property';
    const label=doc.createElement('label');label.textContent=f.path;label.title=f.path;
    const input=doc.createElement(f.kind==='enum'?'select':'input');
    input.id='json-property-'+page+'-'+fragment.childNodes.length;label.htmlFor=input.id;
    if(f.kind==='enum'){
     for(let i=0;i<f.options.length;i++){
      const o=doc.createElement('option');o.value=String(i);o.textContent=f.options[i].label;
      input.appendChild(o);
     }
     input.value=String(f.options.findIndex(o=>Object.is(o.value,f.value)));
    }else if(f.kind==='boolean'){input.type='checkbox';input.checked=f.value;}
    else{
     input.type=f.kind==='number'?'number':'text';input.value=f.value===null?'null':String(f.value);
     if(f.kind==='number'){input.step=f.integer?'1':'any';if(f.min!==undefined)input.min=String(f.min);if(f.max!==undefined)input.max=String(f.max);}
    }
    input.dataset.readonly=String(f.readOnly);input.disabled=f.readOnly;
    input.addEventListener('change',()=>run(async()=>{
     try{
      const value=f.kind==='enum'?f.options[Number(input.value)]?.value:f.kind==='boolean'?input.checked:
       f.kind==='number'?(input.value.trim()===''?null:Number(input.value)):input.value;
      const changed=ensure(await request('edit-json-property',ui.text.value,r.mode,f.path,value));
      if(closed)return;ui.text.value=changed.text;show('Valid '+r.mode+' · '+f.path,true);
     }finally{if(!closed)await refreshProperties();}
    }));
    row.append(label,input);fragment.append(row);
   }
   ui.rows.replaceChildren(fragment);
  };
  const resetProperties=async()=>{
   page=0;pages=1;filter='';ui.filter.value='';
   if(structured)try{await refreshProperties();}catch(e){structured=false;show(String(e?.message||e),false);}
  };
  const listeners=[
   [ui.raw,'click',()=>{structured=false;update();}],
   [ui.structured,'click',()=>run(async()=>{await refreshProperties();if(!closed)structured=true;})],
   [ui.searchForm,'submit',e=>{e.preventDefault();return run(async()=>{filter=ui.filter.value;page=0;await refreshProperties();});}],
   [ui.prev,'click',()=>run(async()=>{if(page>0)page--;await refreshProperties();})],
   [ui.next,'click',()=>run(async()=>{if(page+1<pages)page++;await refreshProperties();})],
   [ui.text,'input',()=>{show('Draft changed. Validate before saving.',false);update();}],
   [ui.mode,'change',()=>run(async()=>{show('Mode changed. Validate the draft.',false);await resetProperties();})],
   [ui.open,'click',()=>run(async()=>{const r=await request('open-json-settings');if(!r?.canceled){apply(ensure(r));await resetProperties();}})],
   [ui.reload,'click',()=>run(async()=>{if(file)apply(ensure(await request('read-json-settings',file)));
    else{ui.text.value='';original='';show('Draft discarded.',true);}await resetProperties();})],
   [ui.validate,'click',()=>run(validate)],
   [ui.format,'click',()=>run(async()=>{const r=await validate();if(!r.ok||closed)return;
    const text=JSON.stringify(JSON.parse(ui.text.value),null,2)+'\n';
    const formatted=ensure(await request('validate-json-settings',text,r.mode)).validation;
    if(!formatted.ok){show(formatted.errors.join('\n'),false);return;}
    if(!closed){ui.text.value=text;if(structured)await refreshProperties();}show('Formatted; valid '+r.mode,true);})],
   [ui.save,'click',()=>run(async()=>{const r=await validate();if(!r.ok||closed)return;
    const saved=ensure(await request('save-json-settings',file,revision,ui.text.value,r.mode));
    apply(saved);await resetProperties();show('Saved '+saved.file+(saved.refreshWarning?' — '+saved.refreshWarning:''),true);})]
  ];
  for(const [node,event,handler] of listeners)node.addEventListener(event,handler);
  this._disposeJsonSettings=()=>{closed=true;for(const [node,event,handler] of listeners)node.removeEventListener(event,handler);};
  update();
 },
 close(){this._disposeJsonSettings?.();delete this._disposeJsonSettings;}
});
