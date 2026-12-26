import type { Observation } from "../observation/types.ts";
import { maxClockRate } from "../core/clock.ts";
import { icon } from "./icons.ts";
import { setText } from "./reading-elements.ts";
import { quickTalk } from "./school-life.ts";
import { clockFace } from "./wind-digits.ts";
import { townWindow } from "./wind-dial.ts";

const arrow=(left=false)=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M${left?15:9} 5l${left?"-7 7 7":"7 7-7"} 7"/></svg>`;
const rates={online:[0,1,2,6,12,30,60],offline:[0,.25,.5,1,2,6,30]} as const;
type Channel=keyof typeof rates;
const channelName={online:"在线倍率",offline:"离线倍率"};
const names=["online","offline","sight","hour","day"] as const;
type Item=typeof names[number];
const row=(k:Channel)=>`<div class="wind-setting" data-interest="${k}">
  <button type="button" class="setting-name">${icon(k==="online"?"clock":"moon")}${channelName[k]}</button>
  <div class="wind-steppers">
    <button type="button" id="${k}-down" aria-label="降低${channelName[k]}">${arrow(true)}</button>
    <span><input id="${k}-rate" aria-label="${channelName[k]}" type="number" min="0" max="${maxClockRate[k]}" step="0.001" required>×</span>
    <button type="button" id="${k}-up" aria-label="提高${channelName[k]}">${arrow()}</button>
  </div>
</div>`;
const advance=(k:"hour"|"day")=>`<button type="button" class="wind-setting" data-interest="${k}" id="advance-${k}">
  ${k==="hour"?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 3a9 9 0 1 0 8 10M12 7v5l3 1.8m2-10h5v5m0-5-6.3 6.3"/></svg>':icon("pencil")}
  ${k==="hour"?"推进一小时":"推进一天并写日记"}${arrow()}</button>`;
export const windGeneral=`
 <div class="wind-options">
  ${row("online")}${row("offline")}
  <div class="wind-setting" data-interest="sight">
    <label class="setting-name" for="transparent-mode">${icon("observe")}全知视角</label>
    <label class="wind-switch"><span id="sight-status"></span><input id="transparent-mode" type="checkbox" role="switch" aria-label="全知视角"></label>
  </div>
  ${advance("hour")}${advance("day")}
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

function summary(channel:Channel,v:number){
  const away=channel==="offline";
  if(v===0)return away?"离开后，小镇暂停":"小镇时间暂停";
  if(v===1)return away?"离开后与现实同步":"与现实同步";
  const hourly=v<1&&Number.isInteger(v*60);
  const minutes=hourly?Math.round(v*60):v;
  const duration=minutes%60===0?minutes/60+" 小时":minutes+" 分钟";
  return `${away?"离开":"现实"} 1 ${hourly?"小时":"分钟"}<span class="pace-to" aria-label="相当于"></span>青庭町 ${duration}`;
}

/** The clock on the right previews the selected speed. Its phase never
 * changes the paused world; input, arrows and marks all use the real settings. */
export function windSettings(node:HTMLElement,view:()=>Observation,apply:(channel:Channel,rate:number)=>void,school:()=>boolean){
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
  const number=():Channel|undefined=>selected==="online"||selected==="offline"?selected:undefined;
  const step=(ch:Channel,up:boolean)=>find<HTMLButtonElement>("#"+ch+(up?"-up":"-down"));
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
  function choices(k:Channel){
    if(rail.dataset.channel===k)return;
    rail.dataset.channel=k;rail.ariaLabel=channelName[k]+"快捷选择";
    rail.innerHTML=rates[k].map(p=>`<button type="button" data-pace="${p}"><i aria-hidden="true"></i><span>${p?p+"×":"暂停"}</span></button>`).join("");
  }
  const marks=()=>[...rail.querySelectorAll("button")];
  function explain(help:string){
    note.hidden=!help;setText(note,help);
  }
  function indicate(k:Channel,v:number){
    caption.innerHTML=summary(k,v);
    const active=school()&&v>0;
    if(k==="offline")explain(v>0?"最多补算七天。"+(active?"联网补算时，"+quickTalk:""):"");
    else explain(active&&v>=10?"10× 起，"+quickTalk:"");
    for(const b of marks())b.ariaPressed=String(v===Number(b.dataset.pace));
  }
  const rateAt=(x:number)=>{
    const rect=rail.getBoundingClientRect(),ch=number()!;
    const list=rates[ch],i=Math.floor((x-rect.left)/rect.width*list.length);
    return list[Math.max(0,Math.min(i,list.length-1))]!;
  };
  rail.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||!number()||marks()[0]!.disabled)return;
    rail.setPointerCapture(e.pointerId);
    indicate(number()!,rateAt(e.clientX));
  };
  rail.onpointermove=e=>{
    const ch=number();if(ch&&rail.hasPointerCapture(e.pointerId))indicate(ch,rateAt(e.clientX));
  };
  rail.onpointerup=e=>{
    const ch=number();if(!rail.hasPointerCapture(e.pointerId))return;
    rail.releasePointerCapture(e.pointerId);
    if(ch)apply(ch,rateAt(e.clientX));
  };
  rail.onpointercancel=()=>{key="";refresh();};
  rail.onclick=e=>{
    const ch=number(),b=e.target instanceof Element?e.target.closest("button"):null;
    if(ch&&b&&!e.detail)apply(ch,Number(b.dataset.pace));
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
    const ch=number(),away=ch==="offline",frozen=ch==="online"&&moment.paused;
    const speed=away?moment.offlineRate:frozen?0:ch?moment.rate:1;
    const still=document.documentElement.dataset.motion==="reduced";
    const signature=[selected,moment.time,speed,frozen,toggle.checked,still,pause.disabled,school()].join("/");
    if(signature===key)return;
    key=signature;
    for(const row of options){
      const chosen=row.dataset.interest===selected;
      row.toggleAttribute("data-on",chosen);
      row.querySelector("button.setting-name")?.setAttribute("aria-pressed",String(chosen));
    }
    const hour=(date.getUTCHours()+(selected==="hour"?1:0))%24,minute=date.getUTCMinutes();
    const at=performance.now(),old=previous?.item===selected?previous:undefined;
    const dt=old?(at-old.at)/1000:0;
    const seconds=old?old.seconds+dt*old.speed:hour*3600+minute*60+date.getUTCSeconds();
    const phase=old?(old.phase+dt*old.trainSpeed/30)%1:.447;
    const trainSpeed=still?0:Math.min(speed,2);
    previous={item:selected,at,seconds,speed:still?0:speed,phase,trainSpeed};
    image.innerHTML=townWindow({hour,minute,seconds,speed,phase,trainSpeed,moon:away||hour>=18||hour<6,clock:selected!=="sight"});
    rail.hidden=!ch;
    pause.hidden=!frozen;
    if(ch){
      choices(ch);indicate(ch,speed);
      for(const b of marks())b.disabled=pause.disabled;
    }else if(selected==="sight"){
      setText(caption,"全知视角");
      explain(toggle.checked?"能看见更多人物状态，不改变澪的所见所闻。":"只看此刻能观察到的生活。");
    }else{
      const stamp=String(hour).padStart(2,"0")+":"+String(minute).padStart(2,"0");
      setText(caption,selected==="hour"?"到 "+stamp:"明天的此刻，写下日记");
      explain(school()?"单次推进满 30 分钟，"+quickTalk:"");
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
      if(ch)step(ch,k==="ArrowRight").click();
      else if(selected==="sight")toggle.click();else return false;
    }else return false;
    e.preventDefault();return true;
  }
  return {refresh,handleKey,previewFile,focusTime:()=>choose("online")};
}
