import { WebCache } from "../adapters/web-cache.ts";
import { openTownCache } from "../adapters/town-cache.ts";
import type { Command, Feedback, Observation } from "../observation/types.ts";
import { icon } from "./icons.ts";
import type { Icon } from "./icons.ts";
import { panels } from "./panels.ts";
import type { Panel } from "./panels.ts";
import { playerRuntime, RUNTIME_KEY, CAMPUS_RUNTIME_KEY, TOWN_RUNTIME_KEY, TOWN_ARCHIVE_KEY, TOWN_TIMELINES_KEY } from "./runtime.ts";
import { verifiedOpening } from "./model-entry.ts";
import { isFirstTownVisit, showTownOpening, showEvening } from "./opening.ts";
import { textRenderer } from "./text-renderer.ts";
import { startTextPlayer, type MountObserver, type MountExperience } from "./text-shell.ts";
import { recentDialogueWindow } from "../interaction/recent-dialogue.ts";

const recentTurnsKey = "shoujo.r-series.recent-dialogue.v1";
function recentDialoguePreference() {
  let turns:number=recentDialogueWindow.default;
  try {
    const saved = Number(localStorage.getItem(recentTurnsKey));
    if (Number.isInteger(saved) && saved >= recentDialogueWindow.min && saved <= recentDialogueWindow.max) turns=saved;
  } catch { /* The preview still has a session preference without browser storage. */ }
  return { turns,save(n:number) {
    try { localStorage.setItem(recentTurnsKey,String(n)); return true; }
    catch { return false; }
  } };
}

export async function startPlayer(mountObserver?:MountObserver,mountExperience?:MountExperience, visit?:()=>Promise<void>, prologue?:readonly string[]) {
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
for(const elem of document.querySelectorAll<HTMLElement>("[data-icon]")) elem.innerHTML=icon(elem.dataset.icon as Icon);
let store:Parameters<typeof playerRuntime>[2], archiveStore:WebCache|undefined, timelineStore:Parameters<typeof playerRuntime>[7];
const params = new URLSearchParams(location.search), mode = params.get("mode");
const campusPreview = mode==="campus";
const formal = !campusPreview && mode!=="mio-campus";
const longDialoguePreview = formal && params.get("r-series")==="context";
const previewSuffix = longDialoguePreview ? ".r-series-context" : "";
document.documentElement.toggleAttribute("data-town",formal);
const root=el("player");
let freshTown=false,entry:Awaited<ReturnType<typeof verifiedOpening>>|undefined;
if(formal) {
  root.hidden=true;
  let current:Awaited<ReturnType<typeof openTownCache>>|undefined;
  let timelines:Awaited<ReturnType<typeof openTownCache>>|undefined;
  try { current=await openTownCache(TOWN_RUNTIME_KEY+previewSuffix); } catch { /* report through the runtime notice */ }
  try { archiveStore=new WebCache(localStorage,TOWN_ARCHIVE_KEY+previewSuffix); } catch { /* Archive remains downloadable. */ }
  try { timelines=await openTownCache(TOWN_TIMELINES_KEY+previewSuffix); timelineStore=timelines; } catch {
    try { timelineStore=new WebCache(localStorage,TOWN_TIMELINES_KEY+previewSuffix); } catch { /* Keep a session-only shelf. */ }
  }
  // Another window may have entered town while the player was reading.
  const isNew=()=>isFirstTownVisit(current,archiveStore,timelineStore);
  const refresh=async()=>{
    try { await current?.refresh(); } catch { current=undefined; }
    try { await timelines?.refresh(); } catch { timelineStore=undefined; }
    return isNew();
  };
  if(mountObserver&&prologue&&!longDialoguePreview){
    entry=await verifiedOpening(root,visit,prologue,isNew(),async()=>{
      const fresh=await refresh();
      try{return {fresh,source:current?.read()??null};}
      catch{return {fresh:false,source:null};} // Let playerRuntime protect the unreadable original.
    });
    freshTown=await refresh();
    if(freshTown){
      await showEvening(root);
      freshTown=await refresh();
    }
  }else if(isNew()){
    await showTownOpening(root,visit,prologue);
    freshTown=await refresh();
  }
  store=current;
  root.hidden=false;
} else {
  try { store=new WebCache(localStorage,campusPreview ? CAMPUS_RUNTIME_KEY : RUNTIME_KEY); }
  catch { /* report through the runtime notice */ }
}
const edition=entry?{opening:freshTown,connection:entry.connection}:formal;
const world=playerRuntime(new Date(),()=>Math.floor(performance.now()),store,campusPreview,edition,archiveStore,Date.now,timelineStore,
  longDialoguePreview ? recentDialoguePreference() : undefined);
if(formal){
  const showedOpening=root.classList.contains("town-opening");
  startTextPlayer(world,mountObserver,freshTown,mountExperience,prologue,entry?.fields);
  if(showedOpening&&!world.opening) el("page-heading").focus({preventScroll:true});
  return;
}
const text=textRenderer(el("text-view"));
if(world.game) document.querySelector('[data-panel="memory"] span')!.textContent = "记忆与日记";
let view:Observation=world.observe(),seenNotice="";
const setText=(id:string,value:string)=>{const target=el(id);if(target.textContent!==value)target.textContent=value;};
function feedback(r:Feedback,runtimeNotice=false) {
  const box=el("feedback"), label=document.createElement("b");label.textContent=r.speaker;
  box.replaceChildren(label,document.createTextNode(r.text));box.hidden=false;
  box.toggleAttribute("data-runtime-notice",runtimeNotice);
}
function send(command:Command):Feedback {
  let r:Feedback;
  try {r=world.submit(command);} catch {r={speaker:"观察",text:world.notice||"这次操作没有完成，请检查设置。",accepted:false};}
  if(command.type==="say"||command.type==="intervene")feedback(r);
  refresh();return r;
}
const panel=panels(world,()=>view,send,change=>{
  if(change==="load"){el("feedback").hidden=true;el<HTMLInputElement>("words").value="";}
  refresh();
});
const days=["日","一","二","三","四","五","六"];
function draw() {
  const date=new Date(view.time);
  if(world.game)setText("text-person",view.people[0].name);
  setText("date",`${date.getUTCMonth()+1}月${date.getUTCDate()}日　周${days[date.getUTCDay()]}`);
  setText("time",date.toISOString().slice(11,16));
  const weather=view.weather==="rain"?"阵雨":"无雨",glyph=view.weather==="rain"?"rain":view.light==="night"?"moon":"sun";
  if(el("weather").dataset.glyph!==glyph) {el("weather").dataset.glyph=glyph;el("weather").innerHTML=icon(glyph)+weather;}
  setText("speed",view.paused?"已暂停":view.rate+"×");
  text.render(view);
  const ending=world.game?.ending();
  const end=el("life-ending");end.hidden=!ending;
  if (ending) setText("life-ending", ending.kind==="good" ? "GOOD END · 澪还有想做的事。日子可以继续。" :
    "BAD END · 澪离开了小镇，再没有回到原来的学校。可在历史中阅读人生档案，或从设置读回存档。");
  el<HTMLInputElement>("words").disabled = world.busy || world.ended;
  el<HTMLFormElement>("dialogue").querySelector("button")!.disabled = world.busy || world.ended;
  el<HTMLButtonElement>("power").disabled=world.ended;
  panel.refresh();
  if(world.notice!==seenNotice) {
    seenNotice=world.notice;
    if(seenNotice) feedback({speaker:"观察",text:seenNotice,accepted:false},true);
    else if(el("feedback").hasAttribute("data-runtime-notice")) el("feedback").hidden=true;
  }
}
function refresh(){view=world.observe();draw();}
for(const b of document.querySelectorAll<HTMLButtonElement>("[data-panel]")) b.addEventListener("click",()=>{
  if(b.dataset.panel==="observe") {el("feedback").hidden=true;return;}panel.open(b.dataset.panel as Panel);
});
el("speed").addEventListener("click",()=>panel.open("settings"));el("power").addEventListener("click",()=>panel.open("power"));
el("dialogue").addEventListener("submit",e=>{
  e.preventDefault();const input=el<HTMLInputElement>("words"), value=input.value.trim();
  if(!value) {
    const box=el("feedback");box.removeAttribute("data-runtime-notice");box.replaceChildren(document.createTextNode("和她聊聊："));
    for(const words of ["你好","在做什么？","最近记得什么？"]) {
      const b=document.createElement("button");b.textContent=words;
      b.addEventListener("click",()=>{input.value=words;el<HTMLFormElement>("dialogue").requestSubmit();});
      box.append(b);
    }
    box.hidden=false;input.focus();return;
  }
  if(world.game) {
    if(world.busy)return;
    world.activate();
    feedback({speaker:"观察",text:"等待澪回应…",accepted:true});
    const job=world.interact(g=>g.say(value)); refresh();
    void job.then(answer=>{input.value="";feedback(answer);},
      error=>feedback({speaker:"观察",text:error instanceof Error?error.message:"交流失败",accepted:false})).finally(refresh);
  } else if(send({type:"say",text:value}).accepted) input.value="";
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!el<HTMLDialogElement>("panel").open) el("feedback").hidden=true;});
draw();world.checkpoint();
setInterval(()=>{world.tick();refresh();},500);
setInterval(()=>world.checkpoint(),5000);
window.addEventListener("pagehide",()=>{world.tick();world.checkpoint();});
}
