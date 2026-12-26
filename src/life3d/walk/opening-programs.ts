import * as T from "three";
import type {Daylight} from "./daylight.ts";

// Sun shadows use the same lights as the eye but not the town's fog.
// Keep the originals attached; this scene is for linking only.
function shadowScene(scene:T.Scene){
 const shade=new T.Scene();
 for(const light of scene.children)if(light instanceof T.Light)shade.add(light.clone(false));
 return shade;
}

// Three's ordinary compile() skips override and shadow materials. Reuse
// the empty vertex layouts from the title, never a live mesh or a real pass.
export function linkSurvey(render:T.WebGLRenderer,camera:T.Camera,scene:T.Scene,day:Daylight,layouts:T.Mesh[]){
 const {roof,low,work}=day.overrides;
 const shade=shadowScene(scene),depth=new T.MeshDepthMaterial({side:T.DoubleSide});
 work.addEventListener("dispose",()=>depth.dispose());
 for(const mesh of layouts){
  const original=mesh.material;
  try{
   if(!(mesh instanceof T.SkinnedMesh)){
    mesh.material=[roof,low];
    render.compile(mesh,camera,scene);
   }
   mesh.material=depth;
   render.compile(mesh,camera,shade);
  }finally{mesh.material=original;}
 }
}

// Morph counts, texture channels and shadow sides belong to the loaded
// model, not to the title. Link those layouts from its real geometry.
export function linkCasterLayouts(render:T.WebGLRenderer,camera:T.Camera,scene:T.Scene,day:Daylight,actor:T.Object3D|undefined,facade:T.Material){
 const {work}=day.overrides;
 const lamp=new T.Group(),sun=new T.Group(),shade=shadowScene(scene);
 const depths=new Map<string,T.MeshDepthMaterial>();
 work.addEventListener("dispose",()=>{for(const depth of depths.values())depth.dispose();});
 actor?.traverse(o=>{
  if(!(o instanceof T.Mesh)||!o.castShadow||Array.isArray(o.material)||o.customDepthMaterial)return;
  const m=o.material;
  const sample=o instanceof T.SkinnedMesh?T.SkinnedMesh:T.Mesh;
  if(o.layers.isEnabled(2))lamp.add(new sample(o.geometry,work));
  const side=m.shadowSide??(m.side===T.FrontSide?T.BackSide:m.side===T.BackSide?T.FrontSide:T.DoubleSide);
  const key=side+":"+(m.map?.channel??"");
  let depth=depths.get(key);
  if(!depth){
   depth=new T.MeshDepthMaterial({side,map:m.map??null});
   depths.set(key,depth);
  }
  sun.add(new sample(o.geometry,depth));
 });
 const batch=new T.BatchedMesh(1,1,3,facade);
 batch.geometry.setAttribute("position",new T.Float32BufferAttribute([],3));
 batch.geometry.setAttribute("normal",new T.Float32BufferAttribute([],3));
 lamp.add(batch);
 try{
  render.compile(lamp,camera,scene);
  render.compile(sun,camera,shade);
 }finally{batch.dispose();}
}

// First use queries the shader log, uniforms and attributes synchronously.
// Ask only about completed links, before any real draws enter the queue.
export function resolvePrograms(render:T.WebGLRenderer){
 const gl=render.getContext(),parallel=gl.getExtension("KHR_parallel_shader_compile");
 if(!parallel)return;
 for(const program of render.info.programs??[]){
  if(gl.getProgramParameter(program.program as WebGLProgram,parallel.COMPLETION_STATUS_KHR))program.getUniforms();
 }
}
