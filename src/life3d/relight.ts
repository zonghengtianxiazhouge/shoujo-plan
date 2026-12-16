import type { MeshToonMaterial } from "three";

export type RelightVec3=readonly [number,number,number];
export type RelightBounds=readonly [number,number,number,number,number,number];
export interface RelightZone {
  readonly id:string;
  /** Loaded player world, in metres. [minX,minY,minZ,maxX,maxY,maxZ]. */
  readonly bounds:RelightBounds;
  /** Narrow to authored Mesh/Object name. */
  readonly mesh?:RegExp;
  /** Shader-only on partially contained merged meshes: enforce a world-space mask in EVERY altered stage. */
  readonly partial?:boolean;
}
export interface RelightMesh {
  /** Stable within this scene generation. A key identifies one material slot. */
  readonly key:string;
  readonly name:string;
  readonly materialName:string;
  readonly bounds:RelightBounds;
  readonly center:RelightVec3;
  readonly fullyContained:boolean;
}
export interface RelightLight {
  readonly key:string;
  readonly kind:string;
  readonly position:RelightVec3;
  /** Linear RGB. */
  readonly color:RelightVec3;
  readonly intensity:number;
  readonly range:number;
}
export interface RelightFrame {
  readonly placeId?:string;
  readonly anchorId?:string;
  readonly privateView?:boolean;
  readonly minuteOfDay:number;
  /** Values of the original renderer's wet/night controls, within [0,1]. */
  readonly wetness:number;
  readonly rain:boolean;
  readonly night:number;
  readonly seconds:number;
  readonly quality:"low"|"medium"|"high";
  /** The lights chosen by the real engine, not proxy geometry or adjustable lights. */
  readonly lights:readonly RelightLight[];
}
export interface RelightApi {
  /** A case-sensitive physical filename, not a logical location. E.g. street.glb. */
  readonly sceneId:string;
  meshes(zoneId:string):readonly RelightMesh[];
  /** Clone of a single original authored slot with original hooks preserved. Return false on no permission or conflict.
   * Factory may change only its owned clone/hooks; texture references are borrowed and read-only.
   * Always chain the retained hook. Extend the retained program key to identify the shader variant.
   */
  layer(zoneId:string,key:string,factory:(copy:MeshToonMaterial,mesh:RelightMesh)=>void):boolean;
}
export interface RelightHandle {
  update?(frame:RelightFrame):void;
  dispose?():void;
}
export interface RelightModule {
  readonly id:string;
  readonly scenes:readonly string[];
  readonly zones:readonly RelightZone[];
  /** Sync lifetime registration. Async textures allowed; cancel and dispose inside the returned handle. */
  attach(api:RelightApi):RelightHandle|void;
}
