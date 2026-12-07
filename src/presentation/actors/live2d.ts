import type {PreviewCast} from "../preview.ts";
import {fetchGameAsset,gameAssetURL} from "../../adapters/game-assets.ts";
import type {ActorPose, ResolvedActor, ResolvedCommand, SceneCatalog, SceneResourceReference} from "../types.ts";

/** SDK implementation is optional and built separately from the normal game and Web preview. */
export interface CubismDriver {
  open(canvas:HTMLCanvasElement, spec:CubismAppearance, read:ReadPinnedAsset, signal:AbortSignal, scope:CubismOpenScope):Promise<CubismActor>;
}
export interface CubismActor {
  setExpression(name:string|null):boolean;
  playMotion(name:string):boolean;
  setReducedMotion?(value:boolean):void;
  frame(deltaSeconds:number):void;
  close():void;
}
export type CubismOpenScope={
  readonly catalog:SceneCatalog;
  readonly resources:readonly SceneResourceReference[];
  readonly actor:ResolvedActor;
};
export type ReadPinnedAsset=(key:string,signal:AbortSignal)=>Promise<ArrayBuffer>;
export type CubismAppearance={
  /** Keys are assembled by the host from already verified catalog assets; cues carry semantic names only. */
  readonly modelKey:string;
  readonly related:Readonly<Record<string,string>>;
  readonly expressionNames:Readonly<Record<string,string|null>>;
  readonly motions:Readonly<Record<string,{readonly group:string;readonly index:number}>>;
  /** Optional authored blink; never synthesize speech from the text. */
  readonly idleBlink?:string;
  readonly idleBreath?:boolean;
  /** This authoring slate has no recorded voices. Close jaw opening without flattening a smile/frown. */
  readonly unvoiced?:true;
  /** Artist-selected unanimated resting pose. Applies at first paint/reset only, never atop a gesture. */
  readonly restParameters?:Readonly<Record<string,number>>;
  readonly position?:{readonly x:number;readonly y:number;readonly height:number};
};
export function createPinnedActorReader(resources:readonly SceneResourceReference[]):ReadPinnedAsset {
  const permissions=new Map(resources.filter(e=>e.purpose==="actor").map(e=>[e.key,e]));
  return async (key,signal)=>{
    signal.throwIfAborted();
    const pinned=permissions.get(key);
    if(!pinned)throw Error("当前演出没有声明该人物资源");
    const response=location.protocol==="file:"?await fetchGameAsset(key):await fetch(gameAssetURL(key),{signal});
    if(!response.ok)throw Error("本地人物资源缺失："+key);
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength!==pinned.sizeBytes)throw Error("人物资源长度与清单不一致："+key);
    const sha=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
    signal.throwIfAborted();
    if(Array.from(sha,b=>b.toString(16).padStart(2,"0")).join("")!==pinned.sha256)throw Error("人物资源与清单版本不一致："+key);
    return bytes;
  };
}
type Cue=Extract<ResolvedCommand,{kind:"stage"|"expression"}>;
type Entry={
  appearance?:CubismAppearance|undefined; role:ResolvedActor; box:HTMLDivElement; surface:HTMLCanvasElement;
  fallback:HTMLElement; still?:HTMLImageElement|undefined; controller:AbortController; driver?:CubismActor|undefined; lastMotionCue?:string;
  cueId:string; pose:ActorPose;
};
type Warning={readonly actorId:string;readonly cueId:string;readonly issue:"missing-appearance"|"load-or-render-failed"|"expression-unavailable"|"motion-unavailable";readonly detail:string};
const own=<T>(map:Readonly<Record<string,T>>,key:string):T|undefined=>Object.hasOwn(map,key)?map[key]:undefined;

export function cubismLocalResource(spec:CubismAppearance, relative:unknown):string {
  if (typeof relative!=="string" || !/^[a-z0-9_./-]+$/i.test(relative) ||
      relative.split("/").some(part=>!part||part.startsWith("."))) {
    throw Error("Live2D 模型关联资源路径无效");
  }
  const key=own(spec.related,relative);
  if (!key) throw Error("Live2D 关联资源未登记："+relative);
  return key;
}


/** Require the corresponding registered actor, exact model-relative path mapping and matching scene pins.
 * Actual model3 references are separately checked against G1-01 before the SDK is touched.
 */
export function assertPinnedCubismAppearance(spec:CubismAppearance, scope:CubismOpenScope) {
  const {catalog,actor,resources}=scope;
  const where="Live2D 演员 "+actor.actorId+"：";
  const appearance=catalog.actors.find(a=>a.actorId===actor.actorId&&a.appearanceKey===actor.appearanceKey&&a.renderer==="live2d");
  if(!appearance||actor.renderer!=="live2d"||spec.modelKey!==appearance.appearanceKey)throw Error(where+"形象未登记或归属不符");
  const folder=appearance.appearanceKey.slice(0,appearance.appearanceKey.lastIndexOf("/")+1);
  const files=appearance.relatedKeys;
  if(Object.keys(spec.related).length!==files.length)throw Error(where+"关联资源必须与登记一一对应");
  for(const key of files){
    if(!key.startsWith(folder)||cubismLocalResource(spec,key.slice(folder.length))!==key)
      throw Error(where+"关联资源不属于该演员："+key);
  }
  const sources=new Map(catalog.assets.map(a=>[a.key,a]));
  const pins=new Map(resources.map(a=>[a.key,a]));
  let total=0;
  for(const key of [appearance.appearanceKey,...files]){
    const source=sources.get(key), pin=pins.get(key);
    if(!source||source.actorId!==actor.actorId||source.purpose!=="actor"||!pin||pin.purpose!=="actor"||
       source.sizeBytes!==pin.sizeBytes||source.sha256!==pin.sha256)throw Error(where+"资源未固定或归属不符："+key);
    total+=source.sizeBytes;
  }
  if(total>128*1024*1024)throw Error(where+"预览资源超过 128 MiB");
  return appearance;
}

// Exact GPU jobs and runtime instances are scoped to this preview. Portrait/name
// continuation is intentional: rendering is never allowed to control dialogue.
export function createLive2DPreviewCast(host:HTMLElement, options:{
  driver?:CubismDriver; assets:Readonly<Record<string,CubismAppearance>>;
  catalog:SceneCatalog; resources:readonly SceneResourceReference[];
  read:ReadPinnedAsset; fallback?:(modelKey:string)=>string|undefined; diagnostic?:(value:Warning)=>void;
}) {
  let roster=new Map<string,ResolvedActor>(), scope:AbortSignal|undefined;
  const entries=new Map<string,Entry>(), seen=new Set<string>();
  let frame=0,last=0,disposed=false,paused=false,reduced=false;
  function warn(entry:Entry,issue:Warning["issue"],detail:string) {
    const value={actorId:entry.role.actorId,cueId:entry.cueId,issue,detail};
    const key=JSON.stringify(value);
    if (!seen.has(key)) {seen.add(key);options.diagnostic?.(value);}
  }
  function canTick() {return !disposed&&!paused&&!reduced&&!document.hidden&&[...entries.values()].some(a=>a.driver);}
  function stopFrame() {if(frame)cancelAnimationFrame(frame);frame=0;last=0;}
  function dropVisual(a:Entry) {
    const d=a.driver;
    a.driver=undefined;
    if (d) {try {d.close();} catch(e) {warn(a,"load-or-render-failed",String(e));}}
    a.surface.hidden=true;
    a.fallback.hidden=false;
    a.box.dataset.renderState="name";
  }
  function fail(a:Entry,error:unknown) {
    a.controller.abort();
    dropVisual(a);
    const fallback=options.fallback?.(a.role.appearanceKey);
    if(fallback&&!a.still){
      const still=document.createElement("img");still.className="story-portrait";still.alt="";still.hidden=true;a.still=still;a.box.prepend(still);
      still.onload=()=>{if(disposed||entries.get(a.role.actorId)!==a||!a.box.isConnected)return;
        still.hidden=false;a.fallback.hidden=true;a.box.dataset.renderState="fallback-portrait";};
      still.src=fallback;
    }
    warn(a,"load-or-render-failed",error instanceof Error?error.message:String(error));
  }
  function repaint(dt:number) {
    if(disposed||document.hidden)return;
    for(const a of entries.values()) if(a.driver) {
      try {
        const w=Math.max(1,Math.floor(a.box.clientWidth*Math.min(devicePixelRatio,1.6)));
        const h=Math.max(1,Math.floor(a.box.clientHeight*Math.min(devicePixelRatio,1.6)));
        if(w!==a.surface.width||h!==a.surface.height){a.surface.width=w;a.surface.height=h;}
        a.driver.frame(dt);
      } catch(e) {fail(a,e);}
    }
  }
  const tick=(now:number)=>{
    frame=0;
    if(!canTick()){last=0;return;}
    const dt=last?Math.min(.05,(now-last)/1000):0;
    last=now;repaint(dt);
    if(canTick())frame=requestAnimationFrame(tick);
  };
  function refresh() {
    if(canTick()){if(!frame)frame=requestAnimationFrame(tick);}
    else stopFrame();
    repaint(0);
  }
  function remove(a:Entry){a.controller.abort();ob.unobserve(a.box);dropVisual(a);if(a.still){a.still.onload=null;a.still.removeAttribute("src");}a.box.remove();}
  function clear(){
    scope?.removeEventListener("abort",clear);scope=undefined;
    for(const a of entries.values())remove(a);
    entries.clear();seen.clear();stopFrame();
  }
  function act(a:Entry) {
    if(!a.driver||!a.appearance)return;
    try {
      const expression=own(a.appearance.expressionNames,a.pose.expression);
      if(expression===undefined||!a.driver.setExpression(expression)) {
        a.driver.setExpression(null);
        warn(a,"expression-unavailable",a.pose.expression);
      }
      if(a.pose.motion&&a.lastMotionCue!==a.cueId) {
        a.lastMotionCue=a.cueId;
        if(!a.driver.playMotion(a.pose.motion))warn(a,"motion-unavailable",a.pose.motion);
      }
    } catch(e){fail(a,e);}
  }
  function add(role:ResolvedActor,pose:ActorPose,cueId:string) {
    const box=document.createElement("div");box.className="story-cast-slot";box.dataset.actor=role.actorId;box.dataset.renderState="loading";
    const surface=document.createElement("canvas");surface.className="story-portrait story-cubism-surface";
    surface.setAttribute("aria-hidden","true");surface.hidden=true;surface.style.width="100%";surface.style.height="100%";
    const fallback=document.createElement("span");fallback.className="story-portrait-placeholder";fallback.textContent=role.displayName;
    box.append(surface,fallback);host.append(box);
    const appearance=role.renderer==="live2d"?own(options.assets,role.appearanceKey):undefined;
    const entry:Entry={appearance,role,box,surface,fallback,controller:new AbortController(),cueId,pose};
    entries.set(role.actorId,entry);ob.observe(box);
    if(!appearance||!options.driver) {
      box.dataset.renderState="name";warn(entry,"missing-appearance",appearance?"未配置本地 Cubism 运行时":role.appearanceKey);
      return entry;
    }
    const {signal}=entry.controller;
    void Promise.resolve().then(()=>options.driver!.open(surface,appearance,options.read,signal,{actor:role,catalog:options.catalog,resources:options.resources})).then(driver=>{
      if(disposed||signal.aborted||entries.get(role.actorId)!==entry){driver.close();return;}
      entry.driver=driver;driver.setReducedMotion?.(reduced);act(entry);
      if(entry.driver){surface.hidden=false;fallback.hidden=true;box.dataset.renderState="live2d";refresh();}
    }).catch((e:unknown)=>{if(!signal.aborted&&!disposed)fail(entry,e);});
    surface.addEventListener("webglcontextlost",()=>fail(entry,Error("Live2D 加速画面中断，仍可阅读对白。")),{signal,once:true});
    return entry;
  }
  const ob=new ResizeObserver(()=>repaint(0));
  document.addEventListener("visibilitychange",refresh);
  return {
    setRoster(input:readonly ResolvedActor[]){clear();roster=new Map(input.map(a=>[a.actorId,a]));},
    setSpeaker(actorId?:string){for(const a of entries.values())a.box.dataset.emphasis=actorId?(a.role.actorId===actorId?"speaking":"listening"):"none";},
    show(cue:Cue,signal:AbortSignal){
      if(disposed||signal.aborted)return;
      if(scope!==signal){clear();scope=signal;scope.addEventListener("abort",clear,{once:true});}
      if(cue.kind==="stage"){
        const active=cue.actors.filter(a=>a.visible), ids=new Set(active.map(a=>a.actorId));
        for(const [id,a] of entries) if(!ids.has(id)){remove(a);entries.delete(id);}
        for(const pose of active) {
          const role=roster.get(pose.actorId);
          if(!role)continue;
          const a=entries.get(role.actorId)??add(role,pose,cue.id);
          a.pose=pose;a.cueId=cue.id;a.box.dataset.slot=pose.slot;a.box.dataset.emphasis=pose.emphasis;
          act(a);
        }
      } else {
        const a=entries.get(cue.actorId);
        if(a){const {motion:_,...base}=a.pose;a.pose={...base,expression:cue.expression,...(cue.motion?{motion:cue.motion}:{})};a.cueId=cue.id;act(a);}
      }
      refresh();
    },
    clear,
    setPaused(value:boolean){if(paused!==value){paused=value;last=0;refresh();}},
    setReducedMotion(value:boolean){if(reduced!==value){reduced=value;for(const a of entries.values())a.driver?.setReducedMotion?.(value);refresh();}},
    dispose(){if(disposed)return;disposed=true;clear();ob.disconnect();document.removeEventListener("visibilitychange",refresh);},
  } satisfies PreviewCast;
}
