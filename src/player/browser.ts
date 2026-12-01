import { WebCache } from "../adapters/web-cache.ts";
import { ViewState, MODE_KEY } from "../observation/view-state.ts";
import type { Command, Feedback, Mode, Observation } from "../observation/types.ts";
import { icon } from "./icons.ts";
import type { Icon } from "./icons.ts";
import { panels } from "./panels.ts";
import type { Panel } from "./panels.ts";
import { playerRuntime, RUNTIME_KEY } from "./runtime.ts";
import { sceneRenderer } from "./scene/renderer.ts";
import { textRenderer } from "./text-renderer.ts";

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
for(const elem of document.querySelectorAll<HTMLElement>("[data-icon]")) elem.innerHTML=icon(elem.dataset.icon as Icon);
let store:WebCache|undefined,preference:string|null=null;
try {store=new WebCache(localStorage,RUNTIME_KEY);preference=localStorage.getItem(MODE_KEY);} catch { /* report through the runtime notice */ }
const world=playerRuntime(new Date(),()=>Math.floor(performance.now()),store);
const state=new ViewState(preference), scene=sceneRenderer(el("stage")), text=textRenderer(el("text-view"));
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
  setText("date",`${date.getUTCMonth()+1}月${date.getUTCDate()}日　周${days[date.getUTCDay()]}`);
  setText("time",date.toISOString().slice(11,16));
  const weather=view.weather==="rain"?"阵雨":"无雨",glyph=view.weather==="rain"?"rain":view.light==="night"?"moon":"sun";
  if(el("weather").dataset.glyph!==glyph) {el("weather").dataset.glyph=glyph;el("weather").innerHTML=icon(glyph)+weather;}
  setText("speed",view.paused?"已暂停":view.rate+"×");
  if(state.mode==="scene") {setText("scene-place",view.place);setText("scene-action",view.people[0].activity);scene.render(view);}
  else text.render(view);
  panel.refresh();
  if(world.notice!==seenNotice) {
    seenNotice=world.notice;
    if(seenNotice) feedback({speaker:"观察",text:seenNotice,accepted:false},true);
    else if(el("feedback").hasAttribute("data-runtime-notice")) el("feedback").hidden=true;
  }
}
function refresh(){view=world.observe();draw();}
function display(mode:Mode,remember:boolean) {
  state.select(mode);el("scene-view").hidden=mode!=="scene";el("text-view").hidden=mode!=="text";
  for(const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]")) b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
  if(remember) try {localStorage.setItem(MODE_KEY,mode);} catch {feedback({speaker:"观察",text:"本次已切换，浏览器没有保存显示偏好。",accepted:false});}
  draw(); // Repaint the last observation, without a pulse, command or runtime checkpoint.
}
for(const b of document.querySelectorAll<HTMLButtonElement>("[data-mode]")) b.addEventListener("click",()=>display(b.dataset.mode as Mode,true));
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
  if(send({type:"say",text:value}).accepted) input.value="";
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!el<HTMLDialogElement>("panel").open) el("feedback").hidden=true;});
display(state.mode,false);world.checkpoint();
setInterval(()=>{world.tick();refresh();},500);
setInterval(()=>world.checkpoint(),5000);
window.addEventListener("pagehide",()=>{world.tick();world.checkpoint();});
