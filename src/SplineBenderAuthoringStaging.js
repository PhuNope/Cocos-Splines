'use strict';
// Main-process staging only. Caller owns the newly created group wrapper and
// removes it on failure. No snapshot, activation, owner creation or rebuild.
const {parsePortableBenderHierarchy}=require('./SplineJsonInterop');
async function stagePortableBenderHierarchy(rootId,wrapperId,input,{request,invokeScene,guard=()=>{}}){
    const model=parsePortableBenderHierarchy(input);
    if(typeof rootId!=='string'||!rootId||typeof wrapperId!=='string'||!wrapperId||rootId===wrapperId||
        typeof request!=='function'||typeof invokeScene!=='function'||typeof guard!=='function')
        throw Error('Invalid Bender staging transaction.');
    const call=async(method,payload)=>{
        guard();const result=await request('scene',method,payload);guard();
        if(result===false||result?.ok===false)throw Error('Bender staging '+method+' rejected.');
        return result;
    };
    const set=async(uuid,path,type,value)=>call('set-property',{uuid,path,dump:{type,value},record:false});
    const xyz=a=>({x:a[0],y:a[1],z:a[2]});
    const ids=[rootId],seen=new Set([rootId,wrapperId]);
    // Root must be fresh and caller-owned; make it inactive before any component
    // or descendant exists. Scene endpoint validates the actual hierarchy.
    await set(rootId,'active','Boolean',false);
    for(const [i,row] of model.nodes.entries()){
        let id=rootId;
        if(i){
            const result=await call('create-node',{parent:ids[row.parentIndex],name:row.name,snapshot:false});
            id=Array.isArray(result)?result[0]:result;
            if(typeof id!=='string'||!id||seen.has(id))throw Error('Bender staging returned invalid or duplicate Node UUID.');
            seen.add(id);ids.push(id);
        }
        const t=row.localTransform;
        await set(id,'position','cc.Vec3',xyz(t.position));
        await set(id,'rotation','cc.Quat',{...xyz(t.rotation),w:t.rotation[3]});
        await set(id,'scale','cc.Vec3',xyz(t.scale));
        if(i)await set(id,'active','Boolean',row.active);
        if(row.renderer){
            await call('create-component',{uuid:id,component:'cc.MeshRenderer'});
            const dump=await call('query-node',id);
            const matches=(dump?.__comps__||[]).map((c,index)=>({c,index})).filter(x=>x.c.type==='cc.MeshRenderer');
            if(matches.length!==1)throw Error('Bender staging requires one MeshRenderer dump.');
            const {c,index}=matches[0],values=c.value||{};
            const key=Object.hasOwn(values,'enabled')?'enabled':Object.hasOwn(values,'_enabled')?'_enabled':null;
            if(!key)throw Error('Bender staging cannot locate MeshRenderer enabled property.');
            await set(id,'__comps__.'+index+'.'+key,values[key]?.type||'Boolean',row.renderer.enabled);
        }
    }
    guard();
    const result=await invokeScene('restoreAuthoringBenderRestAssets',wrapperId,rootId,model);
    guard();
    const expected=model.nodes.filter(row=>row.renderer).length;
    if(!result?.ok||result.renderers!==expected)throw Error(result?.error||'Bender staged asset binding count mismatch.');
    return {root:rootId,nodes:ids,renderers:expected,rootActive:model.nodes[0].active};
}
module.exports={stagePortableBenderHierarchy};
