import {fetchGameAsset,gameAssetURL} from "../adapters/game-assets.ts";
import type {SceneResourceReference} from "./types.ts";

export async function sceneDigest(value: ArrayBuffer | string) {
  const bytes=typeof value==="string"?new TextEncoder().encode(value):value;
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
}

const mime:Record<string,string>={webp:"image/webp",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",avif:"image/avif",ogg:"audio/ogg",wav:"audio/wav",mp3:"audio/mpeg",m4a:"audio/mp4",webm:"video/webm"};
/** Small published media are read only on an explicit scene cue. The G1 actor adapter handles
 * its own pins and cancellation. file: reads the same embedded bytes, not arbitrary local paths. */
export async function loadSceneMedia(resources:readonly SceneResourceReference[], signal:AbortSignal){
  const urls=new Map<string,string>();
  const cleanup=()=>{for(const url of urls.values())URL.revokeObjectURL(url);urls.clear();};
  try{
    signal.throwIfAborted();signal.addEventListener("abort",cleanup,{once:true});
    for(const r of resources){
      if(r.purpose==="actor"&&!r.key.startsWith("content/portraits/"))continue;
      const response=location.protocol==="file:"?await fetchGameAsset(r.key):await fetch(gameAssetURL(r.key),{signal});
      if(!response.ok)throw Error("缺少演出素材："+r.key);
      const buf=await response.arrayBuffer();
      if(buf.byteLength!==r.sizeBytes || await sceneDigest(buf)!==r.sha256)throw Error("演出素材与已审阅版本不符");
      signal.throwIfAborted();
      const type=mime[r.key.split(".").at(-1)!];if(!type)throw Error("演出素材格式未登记");
      urls.set(r.key,URL.createObjectURL(new Blob([buf],{type})));
    }
    return {get:(key:string)=>urls.get(key),dispose(){signal.removeEventListener("abort",cleanup);cleanup();}};
  }catch(e){signal.removeEventListener("abort",cleanup);cleanup();throw e;}
}
