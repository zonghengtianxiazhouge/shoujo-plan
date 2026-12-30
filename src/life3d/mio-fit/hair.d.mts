import type {Object3D,SkinnedMesh} from "three";

// Positions are changed in place. Restore before the next pose, clear across
// seeks, changes of costume and switches to reduced motion.
export function fitHair(root:Object3D,main:SkinnedMesh):{
  apply(top:SkinnedMesh,dt:number,posture:string,clip:string,cut:boolean):void;
  prepare(top:SkinnedMesh):void;
  restore():void;
  clear():void;
};
