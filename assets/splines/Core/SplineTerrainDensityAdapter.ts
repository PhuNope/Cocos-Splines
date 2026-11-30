import {Terrain,Vec3,Node} from 'cc';
import {createTerrainDensitySampler,type TerrainDensitySampler} from './SplineTerrainDensityMath';
/** Creator 3.8.8 public Terrain APIs; sample block-local weights rather than
 * getWeightAt/getMaxWeightLayerAt, since layer channel IDs vary across blocks. */
export function terrainDensitySource(node:Node|null|undefined):TerrainDensitySampler{
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof Terrain!=='function')
        throw Error('Terrain density requires an active Terrain Node and Terrain module.');
    const terrain=node.getComponent(Terrain);
    if(!terrain||terrain.enabled===false||!terrain.valid||typeof terrain.getWeight!=='function'||typeof terrain.getBlockLayers!=='function')
        throw Error('Terrain density requires a built, active Terrain component.');
    const m=node.worldMatrix;
    if(!m)throw Error('Terrain world transform is missing.');
    const a=m.m00,b=m.m04,c=m.m08,d=m.m01,e=m.m05,f=m.m09,g=m.m02,h=m.m06,i=m.m10;
    const det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
    if(!Number.isFinite(det)||Math.abs(det)<1e-12)throw Error('Terrain density requires an invertible world transform.');
    const size=terrain.size,blocks=terrain.blockCount,input=new Vec3(),output=new Vec3();
    return createTerrainDensitySampler({width:size.width,depth:size.height,blocksX:blocks[0],blocksZ:blocks[1],weightMapSize:terrain.weightMapSize,
        layersAtBlock:(x,z)=>terrain.getBlockLayers(x,z),weightAt:(x,z)=>terrain.getWeight(x,z),
        worldToLocal:p=>{input.set(p.x,p.y,p.z);node.inverseTransformPoint(output,input);return output;}});
}
