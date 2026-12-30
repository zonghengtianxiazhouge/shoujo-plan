// Only the installed game's local document receives the sandboxed preload.
// Websites and the local 3D inspection page cannot use it.
import type { ModelCredential, ModelLane, ModelProfile, ModelProfileInput, ModelProfiles, SavedModelCredential } from "./model-profile.ts";
import wire from "../../desktop/host-model-wire.cjs";
export type DesktopModelRequest = {
  id:string; protocol:"chat"|"responses"|"anthropic"; operation:"completion"|"models";
  baseURL:string; body?:string; afterId?:string;
} & ({apiKey:string; savedCredential?:never}|{savedCredential:SavedModelCredential; apiKey?:never});
/** Opaque RGBA data pages held in graphics memory. Close every frame before release. */
export type RayExposure={frames:VideoFrame[];samples:number;release:()=>void};
export interface DesktopBridge {
  readonly version:1;
  townLight?(x:number,y:number,z:number):Promise<{backend:"CPU"|"CUDA";values:Uint8Array}|{backend:"busy"}|null>;
  townRays?(area:"housing"|"campus"|"mill",camera:number[],surround?:boolean):Promise<RayExposure|"busy"|null>;
  modelProfiles():Promise<ModelProfiles>;
  rememberModel(lane:ModelLane,profile:ModelProfileInput):Promise<ModelProfile>;
  forgetModel(lane:ModelLane):Promise<void>;
  bindModelControls?(quick?:()=>boolean):void;
  selectModelServices(services:Pick<DesktopModelRequest,"protocol"|"baseURL">[]):Promise<void>;
  modelRequest(request:DesktopModelRequest):Promise<{status:number;text:string}>;
  cancelModel(id:string):Promise<void>;
  exportJson(file:{name:string;text:string}):Promise<boolean>;
  importJson():Promise<string|null>;
  onPrepareClose(callback:()=>Promise<void>|void):()=>void;
  onClock?(callback:(event:"sleep"|"wake"|"pulse")=>void):()=>void;
  onCloseCancelled(callback:()=>void):()=>void;
}
declare global { interface Window { readonly shoujoDesktop?:DesktopBridge } }
export function desktopDocument():boolean { return globalThis.location?.protocol==="shoujo:"; }
export function desktopBridge():DesktopBridge|undefined {
  if (!desktopDocument()) return undefined;
  const {host,pathname}=location, bridge=globalThis.window?.shoujoDesktop;
  if(host!=="game" || pathname!=="/index.html" || bridge?.version!==1)
    throw new Error("桌面连接不可用，请重新打开游戏。");
  return bridge;
}

// Only a real connection / catalogue button can select a desktop destination.
// Send no credentials, task text, or provider options with this declaration.
export async function selectModelServices(routes:Pick<DesktopModelRequest,"protocol"|"baseURL">[]) {
  const bridge=desktopBridge();
  if(!bridge)return;
  try {await bridge.selectModelServices(routes.map(({protocol,baseURL})=>({protocol,baseURL})));}
  catch {throw Error("未能选择模型服务，请检查地址与请求格式后重试。");}
}

// Model endpoints have already been checked and normalized by the provider. Only send
// its base + a restricted operation, never a general-purpose URL, headers or fetch init.
export function desktopModelResponse(bridge:DesktopBridge,protocol:DesktopModelRequest["protocol"],
  url:URL,credential:ModelCredential,body:string|undefined,signal:AbortSignal):Promise<Response> {
  const operation=body===undefined?"models":"completion";
  const ending="/"+(operation==="models"?"models":wire.suffix[protocol]);
  if(!url.pathname.endsWith(ending)) throw new Error("模型端点格式无效");
  const baseURL=url.origin+url.pathname.slice(0,-ending.length);
  const afterId=url.searchParams.get("after_id");
  const id=crypto.randomUUID();
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const abort=()=>{
      // Do not wait for a stalled host or echo vendor text/IPC internals to the player.
      void bridge.cancelModel(id).catch(()=>{});
      reject(new Error("模型请求已取消或超时"));
    };
    signal.addEventListener("abort",abort,{once:true});
    (async()=>{
      const reply=await bridge.modelRequest({id,protocol,baseURL,operation,...(typeof credential==="string"?{apiKey:credential}:{savedCredential:credential}),
        ...(body===undefined?{}:{body}),...(afterId===null?{}:{afterId})});
      if(!Number.isInteger(reply.status) || reply.status<200 || reply.status>599 || typeof reply.text!=="string")
        throw new Error("模型连接未返回有效状态");
      // Provider-specific readers retain their original byte limits and schema checks.
      resolve(new Response([204,205,304].includes(reply.status)?null:reply.text,{status:reply.status}));
    })().catch(()=>reject(new Error("模型连接失败"))).finally(()=>signal.removeEventListener("abort",abort));
  });
}
