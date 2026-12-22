import {fetchGameAsset,unpackGameAsset} from "../adapters/game-assets.ts";

// Standalone HTML carries the same plates inline. Decode from bytes before
// the canvas frame: drawing a lazy HTML image can block input for a whole zoom.
export async function atlasImage(file:string){
  const inline=document.getElementById("life3d:"+file);
  const source=inline?unpackGameAsset(inline):await fetchGameAsset("life3d/"+file);
  return createImageBitmap(await source.blob());
}
