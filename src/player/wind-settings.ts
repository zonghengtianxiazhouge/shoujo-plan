import type { Observation } from "../observation/types.ts";
import { destination, milestones, presetRates, stops, type Milestone } from "./pace.ts";
import { icon } from "./icons.ts";
import { setText } from "./reading-elements.ts";
import { clockFace } from "./wind-digits.ts";
import { townWindow } from "./wind-dial.ts";

const arrow=(left=false)=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M${left?15:9} 5l${left?"-7 7 7":"7 7-7"} 7"/></svg>`;
const rates=[0,...presetRates];
const names=["online","sight",...stops] as const;
type Item=typeof names[number];
const stepper=`<div class="wind-steppers">
    <button type="button" id="online-down" aria-label="降低倍率">${arrow(true)}</button>
    <span><output id="online-rate" aria-label="时间倍率"></output>×</span>
    <button type="button" id="online-up" aria-label="提高倍率">${arrow()}</button>
  </div>`;
const travelButtons=stops.map(k=>`<button type="button" class="wind-setting" data-interest="${k}" id="advance-${k}">
  <span>${milestones[k].label}</span><time></time>${arrow()}</button>`).join("");
export const windGeneral=`
 <div class="wind-options">
  <div class="wind-setting" data-interest="online">
    <button type="button" class="setting-name">${icon("clock")}时间倍率</button>${stepper}
  </div>
  <div class="wind-setting" data-interest="sight">
    <label class="setting-name" for="transparent-mode">${icon("observe")}全知视角</label>
    <label class="wind-switch"><span id="sight-status"></span><input id="transparent-mode" type="checkbox" role="switch" aria-label="全知视角"></label>
  </div>
  <div class="day-stops">${travelButtons}</div>
 </div>
 <div class="wind-inspect">
   <div class="wind-image"></div>
   <h3 class="pace-summary" aria-live="polite"></h3>
   <div class="pace-rail" role="group"></div>
   <p class="away-cap" id="pace-help" role="status"></p>
   <button type="button" id="pause-world" hidden></button>
 </div>`;
export const windSaves=`<div class="wind-options">
 <button type="button" class="wind-setting" data-record="save" data-on aria-pressed="true">${icon("save")}保存进度${arrow()}</button>
 <button type="button" class="wind-setting" data-record="load" aria-pressed="false">${icon("load")}读取存档${arrow()}</button>
 <p id="cache-status" role="status" hidden></p>
 <button type="button" id="export-branch" hidden>导出未保存的历史时间线</button>
 <button type="button" id="restore-cache" hidden>用当前进度恢复进度保留</button>
</div>
<div class="wind-inspect">
 <div class="wind-stamp">
   <div><span>青庭町</span><span class="stamp-day"></span></div>
   <div><time></time><strong></strong></div>
   <div class="stamp-drawing"></div>
 </div>
 <div class="wind-file">
  <button type="button" id="save-file">保存到文件 ${arrow()}</button>
  <div class="open-record" hidden>
    <label for="load-file" class="settings-file">选择存档文件 ${arrow()}<input id="load-file" type="file" accept=".json,application/json"></label>
    <p>读档后从这里开始新的时间线，之前的生活留在档案里。</p>
    <small>模型需要重新连接。</small>
  </div>
 </div>
</div>`;

function summary(v:number){
  if(v===0)return "小镇时间暂停";
  if(v===1)return "与现实同步";
  return `现实 1 分钟<span class="pace-to" aria-label="相当于"></span>青庭町 ${v} 分钟`;
}

/** The clock on the right previews the selected speed. Its phase never
 * changes the paused world; input, arrows and marks all use the real settings. */
export function windSettings(node:HTMLElement,view:()=>Observation,apply:(rate:number)=>void){
  const find=<T extends HTMLElement=HTMLElement>(sel:string)=>node.querySelector<T>(sel)!;
  const general=find("#settings-general"),save=find("#settings-saves");
  const records=[...save.querySelectorAll<HTMLButtonElement>("[data-record]")];
  function previewFile(action:"save"|"load"){
    for(const b of records){
      const on=b.dataset.record===action;
      b.toggleAttribute("data-on",on);b.ariaPressed=String(on);
    }
    find("#save-file").hidden=action==="load";
    find(".open-record").hidden=action==="save";
  }
  for(const b of records)b.onclick=()=>previewFile(b.dataset.record==="save"?"save":"load");
  const options=[...general.querySelectorAll<HTMLElement>("[data-interest]")];
  const image=find(".wind-image"),caption=find(".pace-summary"),rail=find(".pace-rail"),note=find(".away-cap");
  const toggle=find<HTMLInputElement>("#transparent-mode"),pause=find<HTMLButtonElement>("#pause-world");
  let selected:Item="online",key="",previous:{item:Item;at:number;seconds:number;speed:number;phase:number;trainSpeed:number}|undefined;
  const number=()=>selected==="online";
  const step=(up:boolean)=>find<HTMLButtonElement>(up?"#online-up":"#online-down");
  function choose(item:Item){
    if(item===selected)return;
    selected=item;refresh();
  }
  for(const opt of options){
    const item=opt.dataset.interest as Item;
    opt.addEventListener("focusin",()=>choose(item));
    opt.onpointerdown=()=>choose(item);
    opt.onpointerenter=e=>{if(e.pointerType==="mouse"&&!rail.hasPointerCapture(e.pointerId))choose(item);};
    const label=opt.querySelector<HTMLButtonElement>("button.setting-name");
    if(label)label.onclick=()=>choose(item);
  }
  rail.ariaLabel="时间倍率快捷选择";
  rail.innerHTML=rates.map(p=>`<button type="button" data-pace="${p}"><i aria-hidden="true"></i><span>${p?p+"×":"暂停"}</span></button>`).join("");
  const marks=()=>[...rail.querySelectorAll("button")];
  function explain(help:string){
    note.hidden=!help;setText(note,help);
  }
  function indicate(v:number){
    caption.innerHTML=summary(v);
    explain("");
    for(const b of marks())b.ariaPressed=String(v===Number(b.dataset.pace));
  }
  const rateAt=(x:number)=>{
    const rect=rail.getBoundingClientRect();
    const list=rates,i=Math.floor((x-rect.left)/rect.width*list.length);
    return list[Math.max(0,Math.min(i,list.length-1))]!;
  };
  rail.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||!number()||marks()[0]!.disabled)return;
    rail.setPointerCapture(e.pointerId);
    indicate(rateAt(e.clientX));
  };
  rail.onpointermove=e=>{
    const ch=number();if(ch&&rail.hasPointerCapture(e.pointerId))indicate(rateAt(e.clientX));
  };
  rail.onpointerup=e=>{
    const ch=number();if(!rail.hasPointerCapture(e.pointerId))return;
    rail.releasePointerCapture(e.pointerId);
    if(ch)apply(rateAt(e.clientX));
  };
  rail.onpointercancel=()=>{key="";refresh();};
  rail.onclick=e=>{
    const ch=number(),b=e.target instanceof Element?e.target.closest("button"):null;
    if(ch&&b&&!e.detail)apply(Number(b.dataset.pace));
  };
  function refresh(){
    if(!node.closest("dialog[open]")||node.hidden||node.inert){previous=undefined;key="";selected="online";return}
    const moment=view(),date=new Date(moment.time);
    if(!save.hidden){
      const stamp=date.toISOString().slice(11,16);
      const when=save.querySelector("time")!;
      if(when.getAttribute("datetime")!==stamp){
        when.setAttribute("datetime",stamp);when.innerHTML=clockFace(stamp);
      }
      setText(find(".stamp-day"),`${date.getUTCMonth()+1} 月 ${date.getUTCDate()} 日　周${"日一二三四五六"[date.getUTCDay()]}`);
      setText(find(".wind-stamp strong"),moment.place);
    }
    if(general.hidden){previous=undefined;key="";selected="online";return}
    const ch=number(),frozen=ch&&moment.paused;
    const speed=frozen?0:ch?moment.rate:1;
    const target=!ch&&selected!=="sight"?destination(moment.time,selected as Milestone):undefined;
    const still=document.documentElement.dataset.motion==="reduced";
    const signature=[selected,moment.time,speed,frozen,toggle.checked,still,pause.disabled].join("/");
    if(signature===key)return;
    key=signature;
    for(const row of options){
      const chosen=row.dataset.interest===selected;
      row.toggleAttribute("data-on",chosen);
      row.querySelector("button.setting-name")?.setAttribute("aria-pressed",String(chosen));
    }
    const shown=target?new Date(target.time):date;
    const hour=shown.getUTCHours(),minute=shown.getUTCMinutes();
    const at=performance.now(),old=previous?.item===selected?previous:undefined;
    const dt=old?(at-old.at)/1000:0;
    const seconds=old?old.seconds+dt*old.speed:hour*3600+minute*60+shown.getUTCSeconds();
    const phase=old?(old.phase+dt*old.trainSpeed/30)%1:.447;
    const trainSpeed=still?0:Math.min(speed,2);
    previous={item:selected,at,seconds,speed:still||target?0:speed,phase,trainSpeed};
    image.innerHTML=townWindow({hour,minute,seconds,speed,phase,trainSpeed,moon:hour>=18||hour<6,clock:selected!=="sight"});
    rail.hidden=!ch;
    pause.hidden=!frozen;
    if(ch){
      indicate(speed);
      for(const b of marks())b.disabled=pause.disabled;
    }else if(selected==="sight"){
      setText(caption,"全知视角");
      explain(toggle.checked?"实时查看模型收发和游戏变化。仅在本机显示，关闭后清空。":"开启调试窗可查看四人的私下活动和模型收发。");
    }else{
      setText(caption,target!.passed?target!.clock+(moment.time-target!.time<60_000?" 已到":" 已过"):target!.label+" "+target!.clock);
      explain("");
    }
  }
  function handleKey(e:KeyboardEvent){
    if(!save.hidden&&["ArrowUp","ArrowDown"].includes(e.key)){
      const b=records.find(b=>b.ariaPressed==="false")!;
      b.click();b.focus();e.preventDefault();return true;
    }
    if(general.hidden||e.target instanceof Element&&e.target.closest('[role="tablist"], .pace-rail'))return false;
    const k=e.key,i=names.indexOf(selected);
    if(k==="ArrowUp"||k==="ArrowDown"){
      const next=(i+(k==="ArrowUp"?-1:1)+names.length)%names.length;
      choose(names[next]!);
      const row=options[next]!;
      (row.querySelector<HTMLElement>("button, input")??row).focus();
    }else if(k==="ArrowLeft"||k==="ArrowRight"){
      const ch=number();
      if(ch)step(k==="ArrowRight").click();
      else if(selected==="sight")toggle.click();else return false;
    }else return false;
    e.preventDefault();return true;
  }
  return {refresh,handleKey,previewFile,focusTime:()=>choose("online")};
}
