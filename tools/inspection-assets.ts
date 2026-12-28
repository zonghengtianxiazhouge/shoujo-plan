import {
  fetchGameAsset as fetchPublished, gameAssetURL, illustrationURL as publishedImage,
} from "../src/adapters/game-assets.ts";
export {contentAsset,gameAssetURL} from "../src/adapters/game-assets.ts";

// The inspection HTML can be a standalone file or a served preview with
// embedded stationery. A standalone page never reads from the filesystem.
function embedded(id:string){
  const packed=document.getElementById(id);
  if(!packed&&location.protocol==="file:")throw Error("检片资料缺失："+id);
  return packed?.textContent;
}
const images=new Map<string,string>();
export function illustrationURL(key:string){
  const path=publishedImage(key);
  const url=images.get(key);
  if(url)return url;
  const bytes=embedded("content:"+key);
  if(bytes==null)return path;
  const image="data:image/png;base64,"+bytes;
  images.set(key,image);
  return image;
}

export async function fetchGameAsset(key:string,signal?:AbortSignal):Promise<Response>{
  signal?.throwIfAborted();
  gameAssetURL(key);
  const bytes=embedded(key.startsWith("life3d/")?"life3d:"+key.slice(7):"content:"+key);
  if(bytes==null)return fetchPublished(key,signal);
  const raw=atob(bytes),data=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)data[i]=raw.charCodeAt(i);
  signal?.throwIfAborted();
  return new Response(data);
}
