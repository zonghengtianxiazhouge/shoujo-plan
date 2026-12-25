import { Box2, Mesh, MeshToonMaterial, Texture, Vector2, type Object3D, type WebGLRenderer } from "three";

// Stage the original portrait before exposing the actor. A single 4096²
// ImageBitmap upload otherwise holds the main thread for several frames.
export async function uploadPortrait(renderer:WebGLRenderer,root:Object3D,stopped:()=>boolean){
  if(typeof ImageBitmap==="undefined")return;
  const maps=new Set<Texture>();
  root.traverse(o=>{
    if(o instanceof Mesh&&o.material instanceof MeshToonMaterial&&o.material.map)maps.add(o.material.map);
  });
  for(const map of maps){
    const image=map.image;
    if(!(image instanceof ImageBitmap)||image.width*image.height<4096**2||
       Math.max(image.width,image.height)>renderer.capabilities.maxTextureSize)continue;
    const source=new Texture(image),rect=new Box2(),offset=new Vector2();
    const mipmaps=map.mipmapsAutoUpdate;
    try{
      // Allocate once. The original ImageBitmap stays with the map for
      // context restoration. Generate the mip chain only after the last row.
      map.source.dataReady=false;
      map.mipmapsAutoUpdate=false;
      renderer.initTexture(map);
      for(let y=0;y<image.height;y+=512){
        await new Promise(requestAnimationFrame);
        if(stopped())return;
        const end=Math.min(image.height,y+512);
        rect.min.set(0,y);rect.max.set(image.width,end);
        if(end===image.height)map.mipmapsAutoUpdate=mipmaps;
        renderer.copyTextureToTexture(source,map,rect,offset.set(0,y));
      }
    }finally{
      map.mipmapsAutoUpdate=mipmaps;
      map.source.dataReady=true;
      source.dispose();
    }
  }
}
