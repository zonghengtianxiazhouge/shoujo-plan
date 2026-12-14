// @ts-expect-error build-time alias selects either the verified local bridge or a no-SDK module.
import {driver} from "@g1-author-driver";
import {createNativePreviewCast} from "../../../src/presentation/actors/preview-cast.ts";
import {parseSceneCatalog} from "../../../src/presentation/catalog.ts";
import {mountStoryPreview} from "../../../src/presentation/preview.ts";
import {compileScene,resolveScene} from "../../../src/presentation/schema.ts";
import type {ResolvedScene} from "../../../src/presentation/types.ts";

const pick=document.querySelector<HTMLInputElement>("#author-file");
const playerMode=location.pathname==="/play.html"||location.pathname==="/play-alternate.html";
const status=document.querySelector("#author-status")!;
const diagnostic=document.querySelector("#author-diagnostic")!;
const root=document.querySelector<HTMLElement>("#preview")!;
let mounted: ReturnType<typeof mountStoryPreview>|undefined;
let generation=0;
let importError=false;
let viewWatch:MutationObserver|undefined;
async function hash(text:string) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}

async function start() {
  const res=await fetch("./content/story/author-pack.json");
  if(!res.ok)throw Error("已暂存的剧本清单未找到");
  const data=await res.json();
  const catalog=parseSceneCatalog(data.catalog);
  const scenes:ResolvedScene[]=await Promise.all(data.scenes.map((raw:unknown)=>resolveScene(raw,catalog,hash)));
  const fileKeys=new Set<string>(data.fileKeys);
  const asset=(key:string)=>fileKeys.has(key)?"./"+key.split("/").map(encodeURIComponent).join("/"):undefined;
  function show(batch:readonly ResolvedScene[],imported=false) {
    if(!batch.length||batch.some(s=>s.mode!=="preview"))throw Error("只允许独立预览剧本");
    viewWatch?.disconnect();mounted?.dispose();
    importError=false;
    if(diagnostic)diagnostic.textContent="";
    mounted=mountStoryPreview(root,batch,asset,host=>createNativePreviewCast(host,{
      portrait:asset,gltf:true,...(driver?{live2d:{driver,appearances:data.appearances,catalog}}:{}),
      diagnostic:message=>{if(diagnostic)diagnostic.textContent=(message.actorId??"演员")+" · "+message.detail;},
    }));
    if(playerMode){
      root.querySelector(".story-author-controls")?.remove();
      const tag=root.querySelector<HTMLElement>(".story-header small");if(tag)tag.textContent="独立剧情 · 不影响日常进度";
      const bar=root.querySelector(".story-controls > div");
      const castNotice=document.createElement("p");castNotice.className="story-warning";castNotice.hidden=true;castNotice.setAttribute("role","status");
      root.querySelector(".story-deck")?.append(castNotice);
      const roster=new Map(batch[0]!.contentSnapshot.actors.map(a=>[a.actorId,a.displayName]));
      const markFallback=()=>{
        const labels=[...root.querySelectorAll<HTMLElement>(".story-native-actor-layer[data-renderer=live2d] [data-render-state]")].flatMap(e=>{
          const name=roster.get(e.dataset.actor??"")??"演员";
          return e.dataset.renderState==="fallback-portrait"?[name+"正以静态立绘显示"]:e.dataset.renderState==="name"?[name+"的画面暂未载入"]:[];
        });
        castNotice.hidden=labels.length===0;
        const message=labels.join("，");if(castNotice.textContent!==message)castNotice.textContent=message;
      };
      const layers=root.querySelector(".story-actors");
      if(layers){viewWatch=new MutationObserver(markFallback);viewWatch.observe(layers,{subtree:true,childList:true,attributes:true,attributeFilter:["data-render-state"]});}
      markFallback();
      if(bar){const replay=document.createElement("button");replay.type="button";replay.dataset.act="restart";replay.textContent="重播";replay.title="重播这一次已经确定的片段";bar.append(replay);}
      return;
    }
    const names=new Map(catalog.actors.map(a=>[a.actorId,a.displayName]));
    const tails=batch.map(s=>{const missing=s.resources.filter(p=>!fileKeys.has(p.key)).map(p=>p.key);return missing.length?" · 缺少已暂存资源："+missing.join("、"):" · 不使用正式进度";});
    function describe(){
      if(importError)return;
      const index=Number(root.querySelector<HTMLSelectElement>('[data-part="branches"]')?.value??0);
      const active=batch[index]??batch[0]!,tail=tails[index]??tails[0]!;
      const start=(imported?"已加载：":"")+active.contentSnapshot.title+" · ";
      const live=active.contentSnapshot.actors.some(a=>a.renderer==="live2d"),gltf=active.contentSnapshot.actors.some(a=>a.renderer==="gltf");
      if(!live){status.textContent=start+(gltf?"含 GLB 过渡演员，不是 Live2D":"静态立绘预览，不是 Live2D")+tail;return;}
      const state=[...root.querySelectorAll<HTMLElement>(".story-native-actor-layer[data-renderer=live2d] [data-render-state]")];
      const describe=(key:string)=>state.filter(n=>n.dataset.renderState===key).map(n=>names.get(n.dataset.actor!)??n.dataset.actor).join("、");
      const groups=[["live2d","Live2D："],["loading","装载中："],["fallback-portrait","已降级为静态立绘："],["name","已降级为名字："]];
      const list=groups.flatMap(([k,label])=>{const v=describe(k!);return v?[label+v]:[];});
      if(root.querySelector('.story-native-actor-layer[data-renderer=portrait]'))list.push("另含静态立绘");
      if(root.querySelector('.story-native-actor-layer[data-renderer=gltf]'))list.push("另含 GLB 过渡演员");
      const text=start+(list.join("；")||"等待演员登台")+tail;
      if(status.textContent!==text)status.textContent=text;
    }
    describe();
    viewWatch=new MutationObserver(describe);viewWatch.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:["data-render-state"]});
  }
  if(playerMode){
    const idx=location.pathname==="/play-alternate.html"?1:0;
    const fixed=scenes.find(s=>s.sceneInstanceId===data.playerScenes?.[idx]);
    if(!fixed)throw Error("此包未提供这个独立片段。");
    show([fixed]);
    return;
  }
  show(scenes);
  if(!pick)throw Error("缺少作者导入控件");
  pick.disabled=false;
  pick.addEventListener("change",async()=>{
    const file=pick.files?.[0];
    if(!file)return;
    const selected=++generation;
    try{
      if(file.size>2*1024*1024)throw Error("剧本超过 2 MiB");
      const raw=JSON.parse(await file.text());
      if(raw?.mode!=="preview")throw Error("这里只能加载独立预览剧本");
      const scene=await (Object.hasOwn(raw,"scriptHash")?resolveScene:compileScene)(raw,catalog,hash);
      if(selected===generation)show([scene],true);
    }catch(e){if(selected===generation){importError=true;status.textContent="未加载："+(e instanceof Error?e.message:String(e));}}
    finally{if(selected===generation)pick.value="";}
  });
}
addEventListener("pagehide",()=>{++generation;viewWatch?.disconnect();mounted?.dispose();},{once:true});
void start().catch(e=>{const box=status??document.querySelector("#stage-loading")??root;box.textContent="未启动："+(e instanceof Error?e.message:String(e));});
