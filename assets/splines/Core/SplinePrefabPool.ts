import {Node,Prefab,Vec3,Quat,instantiate} from 'cc';
import {EDITOR_NOT_IN_PREVIEW} from 'cc/env';
import {dispatchSplinePoolLifecycle} from './SplinePoolLifecycle';

export interface SplinePoolStats {active:number;idle:number;created:number;reused:number;destroyed:number}
const validNode=(n:Node)=>n.isValid!==false;
interface Entry{
    node:Node;prefab:Prefab;active:boolean;position:Vec3;rotation:Quat;scale:Vec3;reused:boolean;
}
/** Runtime-only, owner-local prefab identity pool. No hidden Scene root.
 * configure runs while detached/inactive or under an inactive lease; activation
 * is the last step. Custom gameplay state is the prefab's responsibility. */
export class SplinePrefabPool{
    private idle:Entry[]=[];
    private leased=new Map<Node,Entry>();
    private staged=new Set<Node>();
    private capacity=0;
    private lifecycleError='';
    public get lastLifecycleError():string{return this.lifecycleError;}
    private created=0;private reused=0;private destroyed=0;
    public get stats():SplinePoolStats{return {active:this.leased.size,idle:this.idle.length,
        created:this.created,reused:this.reused,destroyed:this.destroyed};}
    public setCapacity(value:number):void{
        if(!Number.isInteger(value)||value<0||value>2048)throw Error('Invalid spline pool capacity.');
        this.capacity=value;
        while(this.idle.length>value)this.destroy(this.idle.shift()!);
    }
    private destroy(entry:Entry):void{
        if(entry.node.isValid!==false){
            entry.node.active=false;entry.node.removeFromParent();entry.node.destroy();this.destroyed++;
        }
    }
    public retainPrefab(prefab:Prefab|null):void{this.retainPrefabs(prefab?[prefab]:[]);}
    public retainPrefabs(prefabs:readonly Prefab[]):void{
        const allowed=new Set(prefabs),keep:Entry[]=[];
        for(const e of this.idle)if(allowed.has(e.prefab)&&e.node.isValid!==false)keep.push(e);else this.destroy(e);
        this.idle=keep;
    }
    public acquire(prefab:Prefab,parent:Node,configure:(node:Node)=>void):Node{
        const node=this.stage(prefab,parent,configure);this.activate(node);return node;
    }
    /** Prepare a lease without enabling its root. Used by population transactions. */
    public stage(prefab:Prefab,parent:Node,configure:(node:Node)=>void):Node{
        if(EDITOR_NOT_IN_PREVIEW||!prefab||!parent||parent.isValid===false)throw Error('Invalid runtime spline pool acquire.');
        let entry:Entry|undefined;
        for(let i=this.idle.length-1;i>=0;i--){
            const candidate=this.idle[i];
            if(candidate.node.isValid===false){this.idle.splice(i,1);continue;}
            if(candidate.prefab===prefab){entry=candidate;entry.reused=true;this.idle.splice(i,1);this.reused++;break;}
        }
        if(!entry){
            const node=instantiate(prefab);
            try{
                entry={node,prefab,active:node.active!==false,position:node.position.clone(),
                    rotation:node.rotation.clone(),scale:node.scale.clone(),reused:false};
                this.created++;
            }catch(error){node.destroy();throw error;}
        }
        const n=entry.node;
        try{
            n.active=false;
            n.setParent(parent);
            n.setPosition(entry.position);n.setRotation(entry.rotation);n.setScale(entry.scale);
            configure(n);
            dispatchSplinePoolLifecycle({node:n,prefab,reused:entry.reused},'acquire');
            if(n.isValid===false||n.parent!==parent||n.active!==false)
                throw Error('Pool configuration must keep the node inactive under its lease parent.');
            this.leased.set(n,entry);this.staged.add(n);
            return n;
        }catch(error){
            this.lifecycleError=String(error);this.leased.delete(n);this.destroy(entry);throw error;
        }
    }
    public activate(node:Node):void{
        const e=this.leased.get(node);
        if(!e||!this.staged.has(node)||!validNode(node)||node.active!==false)throw Error('Invalid staged spline pool lease.');
        this.staged.delete(node);
        try{node.active=e.active;}catch(error){this.lifecycleError=String(error);this.leased.delete(node);this.destroy(e);throw error;}
    }
    /** Returns false for foreign or already returned nodes. */
    public release(node:Node):boolean{
        const e=this.leased.get(node);if(!e)return false;
        this.leased.delete(node);this.staged.delete(node);
        if(node.isValid===false)return true;
        // Deactivate while still in the Scene so component onDisable can
        // unregister spatial traffic before detaching the inactive object.
        node.active=false;
        try{dispatchSplinePoolLifecycle({node,prefab:e.prefab,reused:e.reused},'release');}
        catch(error){this.lifecycleError=String(error);this.destroy(e);return true;}
        node.removeFromParent();
        if(validNode(node)&&this.idle.length<this.capacity&&!EDITOR_NOT_IN_PREVIEW)this.idle.push(e);
        else this.destroy(e);
        return true;
    }
    public releaseAll():void{for(const n of [...this.leased.keys()])this.release(n);}
    public clearIdle():void{for(const e of this.idle)this.destroy(e);this.idle=[];}
    public dispose():void{this.setCapacity(0);this.releaseAll();this.clearIdle();}
}
