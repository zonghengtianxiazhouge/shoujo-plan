import {fetchGameAsset,unpackGameAsset} from "../adapters/game-assets.ts";

// Standalone HTML carries the same plates inline. Decode from bytes before
// the canvas frame: drawing a lazy HTML image can block input for a whole zoom.
export async function atlasImage(file:string){
  const inline=document.getElementById("life3d:"+file);
  const source=inline?unpackGameAsset(inline):await fetchGameAsset("life3d/"+file);
  return createImageBitmap(await source.blob());
}

// The same immutable overview backs both maps. Keep at most one decoded
// plate (~19.4 MiB) across quick visits, never a canvas, view or a route.
type Plate={image:Promise<ImageBitmap>; readers:number; expiry?:ReturnType<typeof setTimeout>};
export function createOverview(load:()=>Promise<ImageBitmap>){
  let current:Plate|undefined;
  function open(){
    if(!current){
      const plate:Plate={image:load(),readers:0};
      current=plate;
      // A speculative read may fail. Let the next visit retry; a map already
      // waiting on this promise still handles the error in its usual place.
      void plate.image.catch(()=>{
        clearTimeout(plate.expiry);
        if(current===plate)current=undefined;
      });
    }
    const plate=current;
    clearTimeout(plate.expiry);
    plate.readers++;
    let held=true;
    return {image:plate.image,release(){
      if(!held)return;
      held=false;
      if(--plate.readers||plate!==current)return;
      plate.expiry=setTimeout(()=>{
        current=undefined;
        void plate.image.then(bitmap=>bitmap.close(),()=>{});
      },30_000);
    }};
  }
  return {open,prepare(){open().release();}};
}

export const mapOverview=createOverview(()=>atlasImage("atlas/town.webp"));
