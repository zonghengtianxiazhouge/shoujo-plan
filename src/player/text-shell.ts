import { maxClockRate } from "../core/clock.ts";
import type { PlayerRuntime } from "./runtime.ts";
import type { Observation } from "../observation/types.ts";
import type { Icon } from "./icons.ts";
import { icon } from "./icons.ts";
import { createPageHost } from "./page-host.ts";
import { createLiquidNavigation } from "./liquid-navigation.ts";
import { createSettingsPage } from "./player-settings.ts";
import { createReadingPages, setText } from "./reading-pages.ts";
import { createConversationPage } from "./conversation-page.ts";
import { createPowerPanel } from "./power-panel.ts";

const navigation=[
  {id:"observe",label:"观察",icon:"observe"},{id:"conversation",label:"交流",icon:"speech"},
  {id:"town",label:"小镇",icon:"town"},{id:"people",label:"人物",icon:"people"},
  {id:"diary",label:"日记",icon:"memory"},{id:"archive",label:"档案",icon:"history"},
  {id:"settings",label:"设置",icon:"settings"},
] as const;
type Route=typeof navigation[number]["id"];
const presetRates = [1, 6, 12, 24, 30, 60];

export type MountObserver = (page:HTMLElement, heading:HTMLElement, memory:PlayerRuntime["playbackMemory"]) => {
  update(view:Observation, active:boolean, replied:boolean):void;
  reset():void;
  destroy():void;
};

/** One presentation for the existing formal runtime. Navigation never creates a session or advances time. */
export function startTextPlayer(world:PlayerRuntime, mountObserver?:MountObserver) {
  document.documentElement.setAttribute("data-text-shell","");
  const root=document.querySelector<HTMLElement>("#player")!;root.className="text-shell";
  root.innerHTML=`<a class="skip-link" href="#page-heading">跳到正文</a>
    <aside class="shell-sidebar"><a class="shell-brand" href="#observe" aria-label="少女计划，回到观察">
      <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="currentColor" d="M4 25 43 6l-8 33-12-9-7 12-1-15z"/><path fill="#a6d9ee" d="m4 25 39-19-28 21z"/></svg><span>少女计划</span></a>
      <nav class="shell-navigation" aria-label="主导航">${navigation.map(p=>`<button type="button" data-page="${p.id}" ${p.id==="observe"?'aria-current="page"':""}>${icon(p.icon as Icon)}<span>${p.label}</span>${p.id==="conversation"?'<span class="unread-dot" hidden aria-label="有新回复"></span>':""}</button>`).join("")}</nav>
      <div class="sidebar-bottom"><button id="power" type="button" class="divine-entry">${icon("divine")}<span>神权</span></button></div></aside>
    <div class="shell-workspace"><header class="shell-header">
      <div class="header-leading"><button id="nav-toggle" type="button" class="icon-button mobile-nav-toggle" aria-label="展开导航" aria-expanded="false" aria-controls="shell-nav">${icon("menu")}</button>
        <h1 id="page-heading" tabindex="-1">观察</h1></div>
      <div class="world-clock" aria-label="世界时间与天气"><span id="date"></span><time id="time"></time><span id="weather"></span>
        <span class="clock-divider" aria-hidden="true"></span><select id="speed" aria-label="时间倍率" aria-describedby="speed-status">
          <option value="current" disabled hidden></option>${presetRates.map(rate=>`<option value="${rate}">${rate}×</option>`).join("")}
          <option value="custom">自定义…</option></select><span id="speed-status" class="sr-only" role="status"></span>
        <button id="clock-pause" type="button" class="icon-button" aria-label="暂停时间">${icon("pause")}</button>
        <button type="button" class="mobile-power icon-button" aria-label="打开神权">${icon("divine")}</button></div></header>
      <div id="runtime-notice" class="runtime-notice" hidden><span id="runtime-message" role="status"></span>
        <span id="offline-actions" hidden><button type="button" class="ui-button" id="offline-connect">连接模型</button>
        <button type="button" class="ui-button" id="offline-program">暂不连接，继续生活</button></span></div>
      <div id="page-host" class="page-host"></div>
      <footer class="shell-compose"><aside id="reply-preview" class="reply-preview" hidden><div><strong>澪</strong><p></p></div><button type="button" class="text-button">查看交流</button></aside>
        <form id="dialogue" class="dialogue-composer" autocomplete="off"><label for="words" class="sr-only">和澪说句话</label>
          <textarea id="words" rows="1" placeholder="和澪说点什么…" maxlength="240"></textarea>
          <button type="submit" class="send-button">${icon("send")}<span>发送</span></button></form>
        <p id="composer-status" class="composer-status" role="status"></p><button type="button" class="text-button" id="retry-send" hidden>发送失败，点击重试</button></footer></div>
    <dialog id="custom-speed" class="speed-dialog" aria-labelledby="speed-heading">
      <form novalidate>
        <h2 id="speed-heading">自定义时间倍率</h2>
        <label for="speed-value">在线倍率</label>
        <input id="speed-value" type="number" inputmode="decimal" min="0.001" max="${maxClockRate.online}" step="0.001" required autofocus aria-describedby="speed-help speed-error">
        <p id="speed-help">大于 0、不超过 ${maxClockRate.online}，最多三位小数。</p>
        <p id="speed-error" role="status" hidden></p>
        <div class="speed-actions"><button type="button" class="ui-button" id="speed-cancel">取消</button><button type="submit" class="ui-button ui-primary">应用</button></div>
      </form>
    </dialog>`;
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>("#"+id)!;
  const nav=root.querySelector<HTMLElement>(".shell-navigation")!;nav.id="shell-nav";
  let view=world.observe(),active:Route="observe",sending=false,seenReply="",dismissedPreview="",replyChecked=false;
  const reading=createReadingPages(world,()=>view,route=>navigate(route as Route,true),()=>{
    navigate("settings",true);settings.select("saves");el<HTMLInputElement>("load-file").click();
  });
  const conversation=createConversationPage(world,refresh);
  const settings=createSettingsPage(world,()=>view,kind=>{
    if(kind==="load"){
      observer?.reset();
      el("retry-send").hidden=true;el<HTMLTextAreaElement>("words").value="";setText(el("composer-status"),"");reading.reset();conversation.reset();power.reset();seenReply="";dismissedPreview="";replyChecked=false;
      el("words").style.height="";root.querySelector<HTMLElement>(".unread-dot")!.hidden=true;
    }refresh();
  });
  const power=createPowerPanel(world,refresh);root.append(power.node);
  const pageMap=new Map([...reading.pages,{id:"conversation",node:conversation.node},{id:"settings",node:settings.node}].map(p=>[p.id,p.node]));
  el("page-host").append(...navigation.map(p=>pageMap.get(p.id)!));
  const observer=mountObserver?.(pageMap.get("observe")!,el("page-heading").parentElement!,world.playbackMemory);
  const glassNav=createLiquidNavigation(nav,navigation.map(p=>({id:p.id,node:nav.querySelector<HTMLButtonElement>(`[data-page="${p.id}"]`)!})),
    ()=>active,route=>navigate(route as Route));
  const host=createPageHost(el("page-host"),navigation.map(p=>({id:p.id,node:pageMap.get(p.id)!})),"observe",{
    axis:"x",swipe:true,onNavigate:route=>navigate(route as Route),onPreview:(from,to,progress)=>{
      if(progress>0&&from!==to)reading.refresh(to);
      glassNav.preview(from,to,progress);
    },
  });
  function navigate(route:Route,focus=false) {
    active=route;root.dataset.page=route;
    for(const b of nav.querySelectorAll<HTMLButtonElement>("[data-page]")){
      if(b.dataset.page===route)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
    }
    setText(el("page-heading"),navigation.find(p=>p.id===route)!.label);
    document.title=`少女计划 · ${navigation.find(p=>p.id===route)!.label}`;
    root.querySelector<HTMLElement>(".shell-compose")!.hidden=route!=="observe"&&route!=="conversation";
    root.removeAttribute("data-nav-open");el("nav-toggle").setAttribute("aria-expanded","false");
    glassNav.sync();
    host.show(route);refresh();
    if(route==="conversation"){
      root.querySelector<HTMLElement>(".unread-dot")!.hidden=true;
      dismissedPreview=conversation.latest()?.id??"";el("reply-preview").hidden=true;
    }
    if(focus)el("page-heading").focus({preventScroll:true});
  }
  for(const b of nav.querySelectorAll<HTMLButtonElement>("[data-page]"))b.onclick=()=>navigate(b.dataset.page as Route,true);
  root.querySelector<HTMLAnchorElement>(".shell-brand")!.onclick=e=>{e.preventDefault();navigate("observe",true);};
  el("nav-toggle").onclick=()=>{
    const open=!root.hasAttribute("data-nav-open");root.toggleAttribute("data-nav-open",open);el("nav-toggle").setAttribute("aria-expanded",String(open));
    glassNav.sync(false);
    if(open)nav.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus({preventScroll:true});
  };
  const speed=el<HTMLSelectElement>("speed"), speedDialog=el<HTMLDialogElement>("custom-speed");
  const speedInput=el<HTMLInputElement>("speed-value"), speedError=el("speed-error");
  const customOption=speed.querySelector<HTMLOptionElement>('option[value="current"]')!;
  function syncSpeed(){
    const selected=presetRates.includes(view.rate)?String(view.rate):"current";
    if(selected==="current")setText(customOption,view.rate+"×");
    customOption.hidden=selected!=="current";
    if(speed.value!==selected)speed.value=selected;
    speed.disabled=world.ended||world.catchingUp;
  }
  function applySpeed(rate:number){
    try{
      const result=world.submit({type:"rate",channel:"online",rate});
      if(!result.accepted)throw new Error(result.text);
      setText(el("speed-status"),`时间倍率已设为 ${rate}×。`);
      return "";
    }catch{return "时间倍率未生效，请稍后重试。";}
    finally{refresh();}
  }
  function editSpeedError(message:string){
    setText(speedError,message);speedError.hidden=!message;
    if(message)speedInput.setAttribute("aria-invalid","true");else speedInput.removeAttribute("aria-invalid");
  }
  speed.onchange=()=>{
    if(speed.value==="custom"){
      syncSpeed();
      speedInput.value=String(view.rate||1);editSpeedError("");
      speedDialog.showModal();speedInput.select();
    }else{
      const error=applySpeed(Number(speed.value));
      if(error)setText(el("speed-status"),error);
    }
  };
  speedInput.oninput=()=>editSpeedError("");
  speedDialog.querySelector("form")!.onsubmit=event=>{
    event.preventDefault();
    if(!speedInput.validity.valid){
      editSpeedError(el("speed-help").textContent!);speedInput.focus();return;
    }
    const error=applySpeed(speedInput.valueAsNumber);
    if(error){editSpeedError(error);return;}
    speedDialog.close();
  };
  el("speed-cancel").onclick=()=>speedDialog.close();
  el("offline-connect").onclick=()=>{navigate("settings",true);settings.select("models");};
  el("offline-program").onclick=()=>{void world.useProgramOffline().then(refresh);refresh();};
  el("clock-pause").onclick=()=>{
    try{world.submit({type:"pause",paused:!view.paused});}catch{setText(el("runtime-message"),"时间未能暂停或继续，请稍后重试。");el("runtime-notice").hidden=false;}refresh();
  };
  el("power").onclick=()=>power.open();root.querySelector<HTMLButtonElement>(".mobile-power")!.onclick=()=>power.open();
  el("reply-preview").querySelector<HTMLButtonElement>("button")!.onclick=()=>{navigate("conversation",true);conversation.bottom();};
  const input=el<HTMLTextAreaElement>("words"),form=el<HTMLFormElement>("dialogue");
  el("retry-send").onclick=()=>form.requestSubmit();
  input.addEventListener("input",()=>{el("retry-send").hidden=true;input.style.height="auto";input.style.height=Math.min(input.scrollHeight,130)+"px";});
  input.addEventListener("keydown",e=>{
    if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();form.requestSubmit();}
  });
  form.onsubmit=e=>{
    e.preventDefault();const words=input.value.trim();if(!words||world.busy||world.ended)return;
    sending=true;el("retry-send").hidden=true;world.activate();setText(el("composer-status"),"发送中…");
    const before=world.game!.journal().conversation.at(-1)?.id;
    const job=world.interact(g=>g.say(words));refresh();
    void job.then(answer=>{
      if(answer.accepted){input.value="";input.style.height="";setText(el("composer-status"),answer.speaker==="少女"?"":answer.text);}
      else {setText(el("composer-status"),"");el("retry-send").hidden=false;}
    },()=>{
      // A late exception can occur after recording the world input. Never offer a fresh send for that turn.
      const turn=world.game?.journal().conversation.at(-1);
      if(turn && turn.id!==before && turn.input===words){
        input.value="";input.style.height="";setText(el("composer-status"),turn.reply?"":turn.delivery||"消息处理失败");
      } else {setText(el("composer-status"),"");el("retry-send").hidden=false;}
    })
      .finally(()=>{sending=false;refresh();if(active==="conversation")conversation.bottom();});
  };
  const onEscape=(e:KeyboardEvent)=>{if(e.key==="Escape"&&root.hasAttribute("data-nav-open")){
    root.removeAttribute("data-nav-open");el("nav-toggle").setAttribute("aria-expanded","false");glassNav.sync(false);el("nav-toggle").focus();}};
  document.addEventListener("keydown",onEscape);
  const days=["日","一","二","三","四","五","六"];
  let visibleMode=world.transparent;
  function refresh(){
    if(visibleMode!==world.transparent){visibleMode=world.transparent;reading.modeChanged();}
    view=world.observe();const date=new Date(view.time);
    setText(el("date"),`${date.getUTCMonth()+1}月${date.getUTCDate()}日 周${days[date.getUTCDay()]}`);
    setText(el("time"),date.toISOString().slice(11,16));el("time").setAttribute("datetime",date.toISOString());
    const weather=el("weather"),forecast=view.weatherLabel;
    weather.hidden=!forecast;
    if(weather.dataset.forecast!==(forecast??"")){
      weather.dataset.forecast=forecast??"";weather.textContent="";
      if(forecast){if(forecast==="雨")weather.innerHTML=icon("rain");weather.append(forecast);weather.setAttribute("aria-label",forecast);}
      else weather.removeAttribute("aria-label");
    }
    syncSpeed();const pause=el<HTMLButtonElement>("clock-pause");
    if(pause.dataset.paused!==String(view.paused)){
      pause.dataset.paused=String(view.paused);pause.innerHTML=icon(view.paused?"play":"pause");
      pause.setAttribute("aria-label",view.paused?"继续时间":"暂停时间");pause.setAttribute("aria-pressed",String(view.paused));
    }pause.disabled=world.ended||world.catchingUp;
    input.disabled=world.busy||world.ended||world.catchingUp;form.querySelector<HTMLButtonElement>("button")!.disabled=input.disabled;el<HTMLButtonElement>("retry-send").disabled=input.disabled||!input.value.trim();
    setText(form.querySelector<HTMLElement>("button span")!,sending?"发送中":"发送");
    el<HTMLButtonElement>("power").disabled=world.ended;root.querySelector<HTMLButtonElement>(".mobile-power")!.disabled=world.ended;
    setText(el("runtime-message"),world.notice);el("runtime-notice").hidden=!world.notice;
    el("offline-actions").hidden=!world.waitingForModel;
    el<HTMLButtonElement>("offline-program").disabled=world.busy;
    reading.refresh(active);conversation.refresh(active==="conversation");settings.refresh();if(power.node.open)power.refresh();
    const reply=conversation.latest();
    observer?.update(view,active==="observe" && !world.catchingUp,!!reply?.reply && replyChecked && reply.id!==seenReply);
    if(reply?.reply){
      if(reply.id!==seenReply&&replyChecked&&active!=="conversation")root.querySelector<HTMLElement>(".unread-dot")!.hidden=false;
      seenReply=reply.id;
      const preview=el("reply-preview");preview.hidden=active!=="observe"||dismissedPreview===reply.id;
      setText(preview.querySelector<HTMLElement>("p")!,reply.reply.text);
    }else el("reply-preview").hidden=true;
    replyChecked=true;
  }
  root.dataset.page="observe";refresh();world.checkpoint();
  const pulse=setInterval(()=>{world.tick();refresh();},500),checkpoint=setInterval(()=>world.checkpoint(),5000);
  const onPageHide=()=>{observer?.reset();world.suspend();};
  const onPageShow=()=>{if (!document.hidden) void world.resume().then(refresh);};
  const onVisibility=()=>document.hidden ? onPageHide() : onPageShow();
  document.addEventListener("visibilitychange",onVisibility);
  window.addEventListener("pagehide",onPageHide);window.addEventListener("pageshow",onPageShow);
  if (document.hidden) onPageHide();
  else if (world.catchingUp) onPageShow();
  return {destroy(){observer?.destroy();clearInterval(pulse);clearInterval(checkpoint);document.removeEventListener("keydown",onEscape);
    document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("pagehide",onPageHide);
    window.removeEventListener("pageshow",onPageShow);reading.destroy();world.close();host.destroy();glassNav.destroy();settings.destroy();}};
}
