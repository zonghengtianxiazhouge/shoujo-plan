import { fetchGameAsset } from "../adapters/game-assets.ts";
import { Mesh, SkinnedMesh, Texture, type Material, type Object3D } from "three";
import { actorFile, type CastId } from "./cast-actor.ts";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { Clips, Locations } from "./catalog.ts";

const base = "./life3d/";
const loader = new GLTFLoader();

const resource = (file:string) => fetchGameAsset("life3d/"+file);
async function glb(file:string):Promise<GLTF> {
  const data = await (await resource(file)).arrayBuffer();
  if (new TextDecoder().decode(data.slice(0,4))!=="glTF")
    throw new Error(file+" 不是完整模型，请下载完整试玩包或执行 git lfs pull。");
  return loader.parseAsync(data, base);
}
export async function loadCatalog() {
  const [town,motions] = await Promise.all(["places.json","motions.json"].map(async name =>
    (await resource(name)).json()));
  if (town.version!==1 || motions.version!==2) throw new Error("三维资料与游戏版本不同，请使用同一个试玩包。");
  return { locations:town.places as Locations, clips:motions.clips as Clips };
}
export async function loadPlace(file:string) {
  if(file!=="places/rooftop.glb")return glb(file);
  const [roof,table]=await Promise.all([glb(file),glb("deck-table.glb")]);
  table.scene.position.set(-1.535,.034,-4.29);
  roof.scene.add(table.scene);
  return roof;
}
export const loadMio = () => glb("mio.glb");
export const loadCast = (id:CastId) => glb(actorFile(id));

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

export function release(root:Object3D) {
  const {meshes,materials,textures}=surface(root);
  for(const mesh of meshes) {
    mesh.geometry.dispose();
    if(mesh instanceof SkinnedMesh) mesh.skeleton.dispose();
  }
  for(const m of materials) m.dispose();
  const images = new Set<ImageBitmap>();
  for(const t of textures) {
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

/** Entries are keyed by file, not map id (e.g. the gate and the track share one GLB). */
export class PlaceCache {
  private files=new Map<string,Promise<Object3D>>();
  get count() { return this.files.size; }

  load(file:string, prepare:(root:Object3D)=>void) {
    let entry=this.files.get(file);
    if(entry) this.files.delete(file);
    else {
      const pending=loadPlace(file).then(({scene})=>{prepare(scene);return scene;});
      entry=pending.catch(error=>{
        if(this.files.get(file)===entry)this.files.delete(file);
        throw error;
      });
    }
    this.files.set(file,entry);
    return entry;
  }
  trim(limit:number) {
    while (this.files.size>limit) {
      const file=this.files.keys().next().value!;
      void this.files.get(file)!.then(release,()=>{});
      this.files.delete(file);
    }
  }
}
