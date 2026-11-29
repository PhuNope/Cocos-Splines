/** Exact indexed max heap. One entry per positive owner value; no stale
 * lazy-deletion records. Expected O(log N) updates, O(1) maximum, O(N) storage.
 * Zero is represented by absence. All inputs must be finite/nonnegative. */
interface Entry{owner:object;value:number}
export class SplineOwnerMaximum{
    private readonly heap:Entry[]=[];
    private readonly indices=new Map<object,number>();
    private comparisons=0;
    public get maximum():number{return this.heap[0]?.value??0;}
    public get size():number{return this.heap.length;}
    public getTelemetry(){return {entries:this.size,comparisons:this.comparisons};}
    private greater(a:number,b:number):boolean{
        this.comparisons++;return this.heap[a].value>this.heap[b].value;
    }
    private swap(a:number,b:number):void{
        const h=this.heap,tmp=h[a];h[a]=h[b];h[b]=tmp;
        this.indices.set(h[a].owner,a);this.indices.set(h[b].owner,b);
    }
    private up(i:number):void{
        while(i>0){const parent=(i-1)>>>1;if(!this.greater(i,parent))break;
            this.swap(i,parent);i=parent;}
    }
    private down(i:number):void{
        const n=this.heap.length;
        while(i*2+1<n){
            let child=i*2+1;
            if(child+1<n&&this.greater(child+1,child))child++;
            if(!this.greater(child,i))break;
            this.swap(i,child);i=child;
        }
    }
    public set(owner:object,value:number):void{
        if(!owner||!Number.isFinite(value)||value<0)throw Error('Invalid owner maximum.');
        if(value===0){this.remove(owner);return;}
        const i=this.indices.get(owner);
        if(i===undefined){
            const index=this.heap.length;
            this.heap.push({owner,value});this.indices.set(owner,index);this.up(index);
        }else{
            const prior=this.heap[i].value;
            if(prior===value)return;
            this.heap[i].value=value;
            if(value>prior)this.up(i);else this.down(i);
        }
    }
    public remove(owner:object):void{
        const i=this.indices.get(owner);if(i===undefined)return;
        const previous=this.heap[i].value,last=this.heap.pop()!;
        this.indices.delete(owner);
        if(i===this.heap.length)return;
        this.heap[i]=last;this.indices.set(last.owner,i);
        if(last.value>previous)this.up(i);else this.down(i);
    }
    public clear():void{this.heap.length=0;this.indices.clear();this.comparisons=0;}
}
