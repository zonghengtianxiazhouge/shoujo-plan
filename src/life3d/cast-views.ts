import {Bone,Skeleton,SkinnedMesh,type Object3D} from "three";

// The district propagates one complete pose before drawing any of its views.
// Three deduplicates a skeleton inside render(), not between render() calls.
// Keep this scope synchronous and leave other callers on the ordinary path.
let serial=0;
export let castView=0;
export function beginCastViews(){castView=++serial;}
export function endCastViews(){castView=0;}

// No drawable can be found below a branch consisting solely of joints.
// visible affects camera/light projection, not matrix propagation, animation
// binding or skinning. On ANY topology change reopen the entire branch.
export function omitJointDraws(root:Object3D){
  const bare=new Set<Object3D>();
  function inspect(node:Object3D){
    let pure=node instanceof Bone;
    for(const child of node.children)if(!inspect(child))pure=false;
    if(pure)bare.add(node);
    return pure;
  }
  inspect(root);
  const restore:(()=>void)[]=[];
  for(const branch of bare){
    if(!branch.visible||!branch.children.length||branch.parent&&bare.has(branch.parent))continue;
    const joints:Object3D[]=[];
    function reveal(){
      if(!joints.length)return;
      branch.visible=true;
      for(const node of joints){
        node.removeEventListener("childadded",reveal);
        node.removeEventListener("childremoved",reveal);
      }
      joints.length=0;
    }
    branch.visible=false;
    branch.traverse(node=>{
      joints.push(node);
      node.addEventListener("childadded",reveal);
      node.addEventListener("childremoved",reveal);
    });
    restore.push(reveal);
  }
  return ()=>{for(const reveal of restore)reveal();restore.length=0;};
}

export function prepareCastViews(root:Object3D){
  const rigs=new Set<Skeleton>();
  root.traverse(node=>{
    if(!(node instanceof SkinnedMesh))return;
    const rig=node.skeleton;
    if(!rig||rig.update!==Skeleton.prototype.update||rigs.has(rig))return;
    // SkeletonUtils.clone creates a palette per mesh in the walker's copy.
    // Reunite only fresh clones with identical joint objects in the same
    // order and the very same inverse bind data. Mesh binds stay separate.
    for(const other of rigs){
      if(!rig.boneTexture&&!other.boneTexture&&rig.boneInverses===other.boneInverses&&
         rig.bones.length===other.bones.length&&rig.bones.every((b,i)=>b===other.bones[i])){
        node.skeleton=other;
        return;
      }
    }
    rigs.add(rig);
  });
  const restore=omitJointDraws(root);
  for(const rig of rigs){
    let last=0;
    rig.update=function(){
      if(castView&&castView===last)return;
      Skeleton.prototype.update.call(this);
      last=castView;
    };
  }
  return ()=>{
    restore();
    for(const rig of rigs)rig.update=Skeleton.prototype.update;
    rigs.clear();
  };
}
