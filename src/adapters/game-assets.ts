// The renderer never supplies a filesystem path. The desktop protocol resolves
// only manifest entries and explicitly listed renderer files.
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
export function illustrationURL(key:string):string{
  return key==="diary-mio.png" ? "./diary-mio.png" : gameAssetURL(key);
}
export async function fetchGameAsset(key:string,signal?:AbortSignal):Promise<Response>{
  signal?.throwIfAborted();
  const url=gameAssetURL(key);
  const result=await fetch(url,signal?{signal}:undefined);
  signal?.throwIfAborted();
  if(!result.ok)throw Error(`缺少资源 ${key}（${result.status}）`);
  return result;
}
