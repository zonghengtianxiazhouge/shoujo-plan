// The renderer never supplies a filesystem path. The desktop protocol resolves only
// manifest entries; the legacy double-click Web distribution carries the same 3D keys.
export type GameAssetFamily="models"|"animations"|"textures"|"portraits"|"cg"|"backgrounds"|"bgm"|"sound"|"voice"|"live2d"|"story"|"config";
function validKey(key:string){return key.length>0 && !key.includes("\\") && !key.includes("%") && !key.includes(":") &&
  !key.includes("?") && !key.includes("#") && key.split("/").every(x=>x.length>0&&x!=="."&&x!==".."&&!x.startsWith("."));}
export function contentAsset(family:GameAssetFamily,file:string):string {
  if(!validKey(file))throw Error("资源编号无效");
  return `content/${family}/${file}`;
}
export function gameAssetURL(key:string):string {
  if(!validKey(key)||(!key.startsWith("life3d/")&&!key.startsWith("content/")))throw Error("资源编号无效");
  return "./"+key.split("/").map(encodeURIComponent).join("/");
}
export function unpackGameAsset(packed:HTMLElement):Response{
  const raw=atob(packed.textContent??""),bytes=new Uint8Array(raw.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
  return new Response(bytes);
}
export async function fetchGameAsset(key:string,signal?:AbortSignal):Promise<Response>{
  signal?.throwIfAborted();
  const url=gameAssetURL(key);
  if(location.protocol==="file:"){
    const id=key.startsWith("life3d/")?"life3d:"+key.slice(7):"content:"+key;
    const packed=document.getElementById(id);
    if(!packed)throw Error("直开试玩包缺少资源："+key);
    return unpackGameAsset(packed);
  }
  const result=await fetch(url,signal?{signal}:undefined);
  if(!result.ok)throw Error(`缺少资源 ${key}（${result.status}）`);
  return result;
}
