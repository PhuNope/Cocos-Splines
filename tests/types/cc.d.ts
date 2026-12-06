// Offline type *mock* to detect TS syntax problems without the Cocos engine installed.
// Live Creator type-check is still required before production usage.
declare module 'cc' {
    export const _decorator: {
        ccclass(name: string):ClassDecorator;
        property:any;
        menu(name:string):ClassDecorator;
        executeInEditMode(x?:any):any;
        requireComponent(type:Function):ClassDecorator;
    };
    export const CCBoolean: string;
    export const CCFloat: string;
    export const CCInteger: string;
    export const CCString: string;
    export function Enum<T>(type:T):T;
    export class Vec3 {
        x:number;y:number;z:number;
        static UP:Vec3;
        constructor(x?:number,y?:number,z?:number);
        clone():Vec3;set(x:number|Vec3,y?:number,z?:number):this;
        length():number;lengthSqr():number;
        static add(out:Vec3,a:Vec3,b:Vec3):Vec3;
        static subtract(out:Vec3,a:Vec3,b:Vec3):Vec3;
        static multiplyScalar(out:Vec3,a:Vec3,b:number):Vec3;
        static normalize(out:Vec3,a:Vec3):Vec3;
        static cross(out:Vec3,a:Vec3,b:Vec3):Vec3;
        static dot(a:Vec3,b:Vec3):number;
        static transformQuat(out:Vec3,a:Vec3,q:Quat):Vec3;
        static transformMat4(out:Vec3,a:Vec3,m:Mat4):Vec3;
    }
    export class Quat {
        x:number;y:number;z:number;w:number;
        constructor(x?:number,y?:number,z?:number,w?:number);
        clone():Quat;
        static slerp(out:Quat,a:Quat,b:Quat,t:number):Quat;
        static multiply(out:Quat,a:Quat,b:Quat):Quat;
        static invert(out:Quat,a:Quat):Quat;
        static toEuler(out:Vec3,a:Quat):Vec3;
        static fromAxes(out:Quat,x:Vec3,y:Vec3,z:Vec3):Quat;
        static fromEuler(out:Quat,x:number,y:number,z:number):Quat;
    }
    export class Mat4 {
        m00:number;m01:number;m02:number;m03:number;m04:number;m05:number;m06:number;m07:number;m08:number;m09:number;m10:number;m11:number;m12:number;m13:number;m14:number;m15:number;
        static invert(out:Mat4,a:Mat4):Mat4;
    }
    export class Node {
        constructor(name?:string);
        parent:Node|null;worldPosition:Vec3;activeInHierarchy:boolean;active:boolean;layer:number;
        uuid:string;name:string;isValid:boolean;children:Node[];position:Vec3;rotation:Quat;scale:Vec3;worldMatrix:Mat4;worldRotation:Quat;
        getComponent<T>(c:new (...args:any[])=>T):T|null;
        getComponents<T>(c:new (...args:any[])=>T):T[];
        addComponent<T>(c:new (...args:any[])=>T):T;
        setRotationFromEuler(x:number,y:number,z:number):void;
        inverseTransformPoint(out:Vec3,world:Vec3):Vec3;
        setPosition(v:Vec3):void;setRotation(v:Quat):void;setWorldPosition(v:Vec3):void;setWorldRotation(v:Quat):void;setParent(n:Node|null):void;removeFromParent():void;setScale(v:Vec3):void;
        emit(event:string,payload?:any):void;
        lookAt(target:Vec3,up?:Vec3):void;
        destroy():void;
    }
    export class Component {
        node:Node;enabled:boolean;isValid?:boolean;
        getComponent<T>(c:new (...args:any[])=>T):T|null;
    }
    export class Terrain extends Component {
        valid:boolean;size:{width:number;height:number};blockCount:number[];tileSize:number;weightMapSize:number;
        getBlockLayers(i:number,j:number):number[];getWeight(i:number,j:number):{x:number;y:number;z:number;w:number};
    }
    export class Collider extends Component {
        worldBounds:Readonly<{center:Vec3;halfExtents:Vec3}>;
    }
    export namespace geometry {
        class Ray {
            constructor(ox:number,oy:number,oz:number,dx:number,dy:number,dz:number);
        }
    }
    export const PhysicsSystem:{
        instance:{
            raycast(ray:geometry.Ray,mask:number,distance:number,queryTrigger:boolean):boolean;
            raycastResults:Array<{
                collider:Collider;
                distance:number;
                hitPoint:Vec3;
                hitNormal:Vec3;
            }>;
        };
    };
    export class BoxCollider extends Collider {center:Vec3;size:Vec3;}
    export class SphereCollider extends Collider {center:Vec3;radius:number;}
    export class CapsuleCollider extends Collider {center:Vec3;radius:number;cylinderHeight:number;direction:number;}
    export class MeshCollider extends Collider {mesh:Mesh|null;center:Vec3;convex:boolean;}
    export class RigidBody extends Component {}
    export class Camera extends Component {static ProjectionType:{PERSPECTIVE:number};projection:number;near:number;far:number;camera:unknown;}
    export class LODGroup extends Component {LODs:readonly {screenUsagePercentage:number;renderers:readonly MeshRenderer[]}[];localBoundaryCenter:Vec3;objectSize:number;lodGroup:unknown;}
    export class Director {static EVENT_AFTER_DRAW:string;}
    export const director:{on(event:string,cb:()=>void,target?:unknown):void;off(event:string,cb:()=>void,target?:unknown):void};
    export class DirectionalLight extends Component {}
    export const primitives:{box(options?:{width?:number;height?:number;length?:number}):any};
    export class EventHandler { static emitEvents(events:EventHandler[],...args:any[]):void; }
    export class JsonAsset {uuid:string;name:string;json:unknown;}
    export class Prefab {uuid:string;data:Node|null;}
    export function instantiate(p:Prefab):Node;
    export class Mesh {readonly isValid:boolean;uuid:string;hash:number;data:Uint8Array;allowDataAccess:boolean;
        minPosition:Vec3;maxPosition:Vec3;
        struct:{primitives:any[];vertexBundles?:any[]};readAttribute(i:number,attr:string):Float32Array|Uint16Array|Int16Array|Uint32Array|Int32Array|null;
        readIndices(i:number):Uint16Array|Uint32Array|null;
        readAttributeFormat(i:number,attr:string):{name:string;size:number;count:number}|number|null;
        reset(info:{struct:Mesh.IStruct;data:Uint8Array}):void;
        destroy():void;
    }
    export namespace Mesh {
        export interface IBufferView {offset:number;length:number;count:number;stride:number}
        export interface IVertexBundle {
            view:IBufferView;attributes:Array<{name:string;format:number}>;
        }
        export interface ISubMesh {
            vertexBundelIndices:number[];primitiveMode:number;indexView?:IBufferView;
        }
        export interface IStruct {
            vertexBundles:IVertexBundle[];primitives:ISubMesh[];
            minPosition?:Vec3;maxPosition?:Vec3;
        }
    }
    export class Graphics extends Component {
        lineWidth:number;strokeColor:Color;clear():void;moveTo(x:number,y:number):void;
        lineTo(x:number,y:number):void;stroke():void;close():void;
    }
    export const gfx:{Address:{WRAP:number;CLAMP:number};Filter:{NONE:number;POINT:number;LINEAR:number};Attribute:new(name:string,format:number)=>{name:string;format:number};AttributeName:{ATTR_POSITION:string;ATTR_TEX_COORD:string;ATTR_NORMAL:string;ATTR_TANGENT:string};PrimitiveMode:{TRIANGLE_LIST:number};Format:{RGB32F:number;RG32F:number;RGBA32F:number;RGB16F:number;RG16F:number;RGB16I:number;RGB16UI:number;RG16I:number;RG16UI:number}};
    export class Color {constructor(r?:number,g?:number,b?:number,a?:number);r:number;g:number;b:number;a:number;}
    export class Vec4 {x:number;y:number;z:number;w:number;constructor(x?:number,y?:number,z?:number,w?:number);}
    export class Texture2D {image:{uuid:string;width:number;height:number}|null;width:number;height:number;isCompressed:boolean;isAlphaAtlas:boolean;getSamplerInfo():{addressU:number;addressV:number;minFilter:number;magFilter:number;mipFilter:number;maxAnisotropy:number};}
    export class Material {readonly isValid:boolean;getProperty(name:string,passIdx?:number):unknown;uuid:string;effectName:string;technique:number;passes:Array<{passIndex:number;defines:Record<string,string|number|boolean>;blendState:{targets:Array<{blend:boolean}>;isA2C:boolean};getHandle(name:string):number;getUniform<T>(handle:number,out:T):T}>;initialize(options:any):void;setProperty(key:string,value:any):void;destroy():void;}
    export class MeshRenderer extends Component {
        mesh:Mesh|null;model:unknown;
        setMaterial(m:Material,index:number):void;
        getSharedMaterial(index:number):Material|null;
        setSharedMaterial(m:Material|null,index:number):void;
    }
    export const utils:{createMesh(options:any):Mesh};
}

declare module 'cc/env' { export const EDITOR_NOT_IN_PREVIEW:boolean; }
