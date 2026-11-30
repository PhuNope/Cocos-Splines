import {MeshRenderer,Node,gfx} from 'cc';
import {findStoredAttributeFormat,readPositionTriples,resolveAttributeFormatName,type VertexFormat} from './SplineMeshRead';
import {buildProximityTriangleMesh,type ProximityTriangleMesh} from './SplineProximityMesh';
import {createMaterialDensitySource,type MaterialDensitySource} from './SplineMaterialDensityMath';
/** Explicit static MeshRenderer only; CPU-readable indexed triangle lists. */
export function materialDensitySource(node:Node|null|undefined):MaterialDensitySource{
    if(!node||node.isValid===false||node.activeInHierarchy===false||typeof MeshRenderer!=='function')
        throw Error('Material density requires an active MeshRenderer Node.');
    const renderer=node.getComponent(MeshRenderer),mesh=renderer?.mesh,m=node.worldMatrix;
    if(!renderer||renderer.enabled===false||!mesh?.allowDataAccess||!m||!gfx)
        throw Error('Material density requires active CPU-readable mesh data.');
    const primitives=mesh.struct?.primitives;
    if(!Array.isArray(primitives)||primitives.length<1||primitives.length>16)throw Error('Material density requires 1–16 primitives.');
    const det=m.m00*(m.m05*m.m10-m.m09*m.m06)-m.m04*(m.m01*m.m10-m.m09*m.m02)+m.m08*(m.m01*m.m06-m.m05*m.m02);
    if(!Number.isFinite(det)||Math.abs(det)<1e-12)throw Error('Invalid material mesh transform.');
    const fields:ProximityTriangleMesh[]=[];
    let vertices=0,triangles=0;
    for(let i=0;i<primitives.length;i++){
        if(!primitives[i]||primitives[i].primitiveMode!==gfx.PrimitiveMode.TRIANGLE_LIST)
            throw Error('Material density supports indexed triangle lists only.');
        const attr=gfx.AttributeName.ATTR_POSITION,raw=mesh.readAttribute(i,attr),indices=mesh.readIndices(i);
        if(!raw||!indices||raw.length%3||indices.length%3||raw.length<9||indices.length<3||
           vertices+raw.length/3>65536||triangles+indices.length/3>16384)throw Error('Invalid or oversized material mesh.');
        const format=resolveAttributeFormatName(mesh.readAttributeFormat(i,attr),gfx.Format as unknown as Readonly<Record<string,number|string>>,
            findStoredAttributeFormat(mesh,i,attr)) as VertexFormat;
        const xyz=readPositionTriples(raw,format),world=[];
        for(let j=0;j<xyz.length;j+=3){
            const x=xyz[j],y=xyz[j+1],z=xyz[j+2];
            world.push({x:m.m00*x+m.m04*y+m.m08*z+m.m12,y:m.m01*x+m.m05*y+m.m09*z+m.m13,z:m.m02*x+m.m06*y+m.m10*z+m.m14});
        }
        fields.push(buildProximityTriangleMesh(world,Array.from(indices)));
        vertices+=world.length;triangles+=indices.length/3;
    }
    return createMaterialDensitySource(fields);
}
