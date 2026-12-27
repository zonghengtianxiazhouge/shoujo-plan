import { fetchGameAsset } from "../adapters/game-assets.ts";
import { Mesh, SkinnedMesh, Texture, type Material, type Object3D } from "three";
import { actorFile, type CastId } from "./cast-actor.ts";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { Clips, Locations } from "./catalog.ts";
import {embeddedScene} from "./embedded-scene.ts";
import {rigTracks} from "./rig-tracks.ts";
import {readRig} from "./rig-stream.ts";
import {prepareShapes} from "./walk/prepare-shapes.ts";

const base = "./life3d/";
const loader = new GLTFLoader();
const rig=new GLTFLoader().register(rigTracks);
// LightRig paints the cast with albedo and emissive maps only. Avoid
// decoding the other PBR images just to discard them during conversion.
const painted=new GLTFLoader().register(parser=>({
  name:"PaintedPortrait",
  beforeRoot(){
    for(const m of parser.json.materials??[]){
      delete m.normalTexture;
      delete m.occlusionTexture;
      delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
    }
    return null;
  },
}));

const resource = (file:string,signal?:AbortSignal) => fetchGameAsset("life3d/"+file,signal);
async function glb(file:string,reader=loader,signal?:AbortSignal):Promise<GLTF> {
  const response=await resource(file,signal);
  const data=reader===rig?await readRig(response,signal):await response.arrayBuffer();
  signal?.throwIfAborted();
  if(!(data instanceof ArrayBuffer))
    return new GLTFLoader().register(parser=>rigTracks(parser,data)).parseAsync(data.index.text,base);
  if (data.byteLength<4||new DataView(data).getUint32(0,true)!==0x46546c67)
    throw new Error(file+" 不是完整模型，请下载完整试玩包或执行 git lfs pull。");
  const scene=reader===loader?embeddedScene(data,base):undefined;
  return scene??reader.parseAsync(data,base);
}
export async function loadCatalog() {
  const [town,motions] = await Promise.all(["places.json","motions.json"].map(async name =>
    (await resource(name)).json()));
  if (town.version!==1 || motions.version!==2) throw new Error("三维资料与游戏版本不同，请使用同一个试玩包。");
  return { locations:town.places as Locations, clips:motions.clips as Clips };
}
export async function loadPlace(file:string,signal?:AbortSignal){
  const model=await glb(file,loader,signal);
  if(signal?.aborted){release(model.scene);throw signal.reason;}
  const preparation=file==="town.glb"?await prepareShapes(model.scene):undefined;
  // Retain only the scene and its attribute storage, not the parser/cache.
  return {scene:model.scene,file,preparation};
}
export const loadMio = (signal?:AbortSignal) => glb("mio.glb",rig,signal);
export const loadCast = (id:CastId) => glb(actorFile(id),painted);

function surface(root:Object3D) {
  const meshes:Mesh[]=[], materials=new Set<Material>(), textures=new Set<Texture>();
  root.traverse(obj=>{
    if (!(obj instanceof Mesh)) return;
    meshes.push(obj);
    for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      materials.add(m);
      for(const t of Object.values(m)) if(t instanceof Texture) textures.add(t);
    }
  });
  return {meshes,materials,textures};
}

// A second scene can borrow immutable buffers without owning their GPU
// allocation or closing the ImageBitmaps behind the active observer.
export function retained(root:Object3D){
  const {meshes,materials,textures}=surface(root);
  return {geometries:new Set(meshes.map(m=>m.geometry)),materials,textures};
}
export function release(root:Object3D,owner?:ReturnType<typeof retained>) {
  const {meshes,materials,textures}=surface(root);
  for(const mesh of meshes) {
    if(!owner?.geometries.has(mesh.geometry))mesh.geometry.dispose();
    if(mesh instanceof SkinnedMesh) mesh.skeleton.dispose();
  }
  for(const m of materials)if(!owner?.materials.has(m))m.dispose();
  const images = new Set<ImageBitmap>();
  for(const t of textures) {
    if(owner?.textures.has(t))continue;
    t.dispose();
    if(t.image instanceof ImageBitmap) images.add(t.image);
  }
  for(const image of images) image.close();
}

// Diagnostics are sampled on demand, not on every render frame.
export function inventory(root:Object3D) {
  const {meshes,textures}=surface(root);
  const images=[...textures].map(t=>{
    const {width,height}=t.image as ImageBitmap;
    return {width,height,mipmap:t.generateMipmaps};
  });
  return {meshes:meshes.length, skinned:meshes.filter(m=>m instanceof SkinnedMesh).length,images};
}
