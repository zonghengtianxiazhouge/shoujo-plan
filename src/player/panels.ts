import type { Command, Feedback, Moment, Observation } from "../observation/types.ts";
import { mioPanels } from "./mio-panels.ts";
import { icon } from "./icons.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { maxClockRate } from "../core/clock.ts";
import { TownSaveError } from "../content/town/simulation.ts";

const titles={town:"小镇",people:"人物",memory:"她告诉你的事",history:"生活足迹",settings:"设置",power:"神权干预"};
export type Panel=keyof typeof titles;
const time=(ms:number)=>new Date(ms).toISOString().slice(5,16).replace("T"," ");
const paragraph=(value:string)=>{const p=document.createElement("p");p.className="quiet";p.textContent=value;return p;};
type Row=[title:string,detail:string];
function listing(rows:Row[],moments=false) {
  const list=document.createElement("ul"); list.className="listing"+(moments?" moments":"");
  for(const [name,value] of rows) {
    const li=document.createElement("li"),label=document.createElement(moments?"time":"span"),detail=document.createElement("span");
    label.textContent=name;detail.textContent=value;if(value==="她在这里") detail.className="here";
    li.append(label,detail);list.append(li);
  }
  return list;
}
function timeline(entries:readonly Moment[],empty:string) {return entries.length?listing(entries.map(m=>[time(m.at),m.text]),true):paragraph(empty);}
function download(name:string,source:string) {
  const a=document.createElement("a"),url=URL.createObjectURL(new Blob([source],{type:"application/json"}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),0);
}
export function panels(world:PlayerRuntime,getView:()=>Observation,send:(cmd:Command)=>Feedback,changed:(action:"load"|"recover"|"update")=>void) {
  const panel=document.querySelector<HTMLDialogElement>("#panel")!,body=document.querySelector<HTMLElement>("#panel-body")!;
  const title=document.querySelector<HTMLElement>("#panel-title")!,note=document.querySelector<HTMLElement>("#panel-note")!;
  let active:Panel|null=null, last="";
  const mio = mioPanels(world,body,note,()=>changed("update"));
  function settingControls() {
    body.innerHTML=`<div class="choices"><button id="pause-world"></button></div>
      <label class="setting-row">在线倍率<input id="online-rate" type="number" min="0" max="${maxClockRate.online}" step="0.001" required></label>
      <label class="setting-row">离线倍率<input id="offline-rate" type="number" min="0" max="${maxClockRate.offline}" step="0.001" required></label>
      <h3>手动存档</h3><p class="quiet">运行缓存会在本浏览器定期更新，供刷新后继续。要保留某一刻或换设备，请保存到文件。读取文件会恢复其中的世界与时钟。</p><div class="choices"><button id="save-file">${icon("save")}保存到文件</button>
      <label class="file-pick">${icon("load")}读取文件<input class="sr-only" id="load-file" type="file" accept=".json,application/json"></label></div>
      <p id="cache-status" class="quiet" role="status" hidden></p>
      <div class="choices"><button id="restore-cache" hidden>恢复自动保存</button></div>
      ${world.formal?"":'<p class="quiet">校园地点与阶段授权仍为试玩配置。</p>'}`;
    if(world.game)mio.settings();
    body.querySelector("#pause-world")!.addEventListener("click",()=>{const r=send({type:"pause",paused:!getView().paused});note.textContent=r.text;});
    for(const channel of ["online","offline"] as const) {
      const input=body.querySelector<HTMLInputElement>(`#${channel}-rate`)!;
      input.value=String(channel==="online"?getView().rate:getView().offlineRate);
      input.addEventListener("change",()=>{
        if(!input.checkValidity()) {note.textContent=`倍率为 0 到 ${maxClockRate[channel]}，最多三位小数。`;input.reportValidity();return;}
        note.textContent=send({type:"rate",channel,rate:input.valueAsNumber}).text;
      });
    }
    body.querySelector("#save-file")!.addEventListener("click",()=>{
      download(world.game?"少女计划-朝仓澪存档.json":"少女计划-校园观察.json",world.save());
      note.textContent="已导出这一刻的存档。";
    });
    const input=body.querySelector<HTMLInputElement>("#load-file")!;
    body.querySelector("#restore-cache")!.addEventListener("click",async()=>{
      const restored=await world.recoverCache();
      changed("recover");
      note.textContent=restored?"自动保存已恢复，当前世界已写入运行缓存。":"自动保存未恢复，你仍可将当前世界保存到文件。";
      if(restored) input.focus();
    });
    input.addEventListener("change",async()=>{
      const file=input.files?.[0];if(!file)return;
      const current=()=>input.isConnected&&input.files?.[0]===file;
      try {
        const source=await file.text();
        if(!current())return;
        world.load(source);
      } catch(error) {
        if(current()) {
          const reason=error instanceof TownSaveError ? error.message : "文件损坏或所属世界不匹配";
          note.textContent="未能读取："+reason+"。当前世界没有改变。";
        }
        return;
      } finally {
        if(current())input.value="";
      }
      if(world.game)settingControls();
      changed("load");
      const view=getView();
      body.querySelector<HTMLInputElement>("#online-rate")!.value=String(view.rate);
      body.querySelector<HTMLInputElement>("#offline-rate")!.value=String(view.offlineRate);
      note.textContent=world.notice?"已回到存档中的那一刻。自动保存仍不可用。":"已回到存档中的那一刻。";
    });
  }
  function refresh() {
    if(!panel.open||!active)return;
    if(world.game)mio.refresh();
    const v=getView();
    if(active==="settings") {
      body.querySelector("#pause-world")!.textContent=v.paused?"让时间继续":"暂停时间";
      for(const id of ["pause-world","online-rate","offline-rate"]) body.querySelector<HTMLButtonElement>("#"+id)!.disabled=world.ended;
      const status=body.querySelector<HTMLElement>("#cache-status")!;
      if(status.textContent!==world.notice) status.textContent=world.notice;
      status.hidden=!world.notice;
      body.querySelector<HTMLButtonElement>("#restore-cache")!.hidden=!world.canRecoverCache;
      return;
    }
    if(active==="power" || active==="memory" && world.game)return;
    const entries=active==="memory"?world.notebook().memories:active==="history"?
      [...(world.game?.moments()??[]),...world.notebook().history].sort((a,b)=>b.at-a.at):null;
    const directory=active==="town"?world.town():[];
    const archives=active==="history"?world.archives():[];
    const key=JSON.stringify([active,v.place,v.people.map(p=>p.activity),entries,directory,archives.length]);
    if(last===key)return;last=key;
    if(active==="town") {
      const rows=listing(directory.map(p=>[p.label,(p.label===v.place?(world.formal?"澪在这里":"她在这里")+(p.lines?"。":""):"")+p.lines]));
      if(world.formal)rows.classList.add("town-directory");
      body.replaceChildren(rows,...(v.scene==="street" ? [paragraph(`她现在的位置：${v.place}。`)]:[]));
    }
    if(active==="people") body.replaceChildren(paragraph(`此刻在${v.place}`),listing(v.people.map(p=>[p.name,p.activity])));
    if(active==="memory") body.replaceChildren(timeline(entries!,"这里记下她亲口讲给你的事。可以问她：「最近记得什么？」"));
    if(active==="history") {
      body.replaceChildren();
      if(archives.length) {
        const heading=document.createElement("h3");heading.textContent="人生档案";body.append(heading);
        for(const a of archives.slice().reverse()){
          const folder=document.createElement("details"),label=document.createElement("summary"),button=document.createElement("button");
          label.textContent=String(a.entries.at(-1)!.payload)+" · "+new Date(a.endedAtMs).toISOString().slice(0,10);
          button.textContent="下载只读档案";button.className="primary";
          button.onclick=()=>download("少女计划-人生档案.json",world.archiveFile(a));
          folder.append(label,timeline(a.entries.map(e=>({at:e.atMs,text:String(e.payload)})),"空档案"),button);body.append(folder);
        }
        const heading2=document.createElement("h3");heading2.textContent="这一次的生活足迹";body.append(heading2);
      }
      body.append(timeline(entries!,"还没有留下生活足迹。"));
    }
  }
  function open(which:Panel) {
    active=which;last="";title.textContent=titles[which];note.textContent="";body.replaceChildren();
    if(which==="settings")settingControls();
    if(which==="memory" && world.game) { title.textContent="交流与日记";mio.memory(); }
    if(which==="power" && world.game) mio.power();
    else if(which==="power") {
      body.innerHTML=`<p>让她所在的地方落下一阵雨。</p><button class="primary" id="call-rain">${icon("rain")}唤来阵雨</button>`;
      body.querySelector("#call-rain")!.addEventListener("click",()=>{panel.close();send({type:"intervene",power:"local-rain"});});
    }
    panel.showModal();refresh();
  }
  panel.querySelector("#dismiss")!.addEventListener("click",()=>panel.close());
  panel.addEventListener("click",e=>{if(e.target!==panel)return;const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close();});
  return { open,refresh };
}
