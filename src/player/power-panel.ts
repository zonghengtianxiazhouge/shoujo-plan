import { edgeBar, rule } from "./scene-frame.ts";
import { weatherArt } from "./wind-sky.ts";
import { stampTime } from "./folio-elements.ts";
import type { PlayerRuntime } from "./runtime.ts";
import type { Feedback } from "../observation/types.ts";
import { canUseOracle } from "./discovery.ts";
import { exactTownIntent, supportIdea } from "../content/town/interventions.ts";
import { icon, type Icon } from "./icons.ts";
import { element, setText } from "./reading-elements.ts";

type Choice = { id:string; label:string };
type Game = NonNullable<PlayerRuntime["game"]>;

// Repainting the world clock must not replace the control a player is editing.
function syncChoices(select:HTMLSelectElement, choices:readonly Choice[]) {
  const old=Array.from(select.options);
  if(old.length===choices.length && old.every((o,i)=>o.value===choices[i]!.id && o.text===choices[i]!.label))return;
  const selected=select.value;
  select.replaceChildren(...choices.map(c=>new Option(c.label,c.id)));
  if(selected)select.value=selected; // A vanished target must never silently become a different target.
}

const entry = (key:string,title:string,glyph:Icon,content:string) => `
  <section class="power-card" id="power-${key}" aria-labelledby="${key}-title">
    ${key==="weather"?`<div class="sky-dial" aria-hidden="true"></div>
    <div class="sky-place">${icon("place")}<span id="weather-target"></span><time id="sky-time"></time></div>`:""}
    <header class="power-card-heading">${icon(glyph)}<h3 id="${key}-title">${title}</h3><small id="${key}-lock">尚未觉醒</small></header>
    <div class="power-controls" id="${key}-controls" hidden>${content}</div>
  </section>`;

export function createPowerPanel(world:PlayerRuntime,redraw:()=>void,showGifts?:()=>void,returnToScene?:()=>void,wind=false,
  service?:(action:"share"|"settings")=>void|Promise<string>) {
  const node=element("dialog","power-dialog");node.id="panel";node.setAttribute("aria-labelledby","power-title");
  const powers=[["weather","天象","sun"],["gift","赐予","gift"],["passage","通行","door"],["oracle","神谕","speech"]] as const;
  node.innerHTML=`${edgeBar(true,wind)}
    <div class="divine-desk"><nav aria-label="权能" class="divine-menu">
    ${wind?'<h2 class="wind-heading">神谕与权能</h2>':""}
    ${powers.map(([id,title,glyph])=>`<button type="button" id="tab-${id}" data-power="${id}" aria-controls="power-${id}">${icon(glyph)}${title}</button>`).join("")}
    </nav>
    <div id="panel-body" class="power-body power-grid">${entry("weather","天象","rain",`
      <div class="power-buttons">
      <button type="button" class="ui-button" id="call-rain">${icon("rain")}降雨</button>
      <button type="button" class="ui-button" id="call-clear">${icon("sun")}放晴</button>
      <button type="button" class="ui-button" id="release-rain">结束人工降雨</button></div>`)}
    ${entry("gift","赐予","divine",`
      <p class="muted">给澪留下一份钱或物品，由她决定怎么用。</p>
      <button type="button" class="ui-button" id="give-coins">赠予 60 元</button>
      <details id="gift-custom"><summary>选择物品或金额</summary>
        <form id="gift-form" class="power-fields"><label>赠予内容<select id="gift-key" required></select></label>
        <label><span id="gift-unit">数量</span><input id="gift-quantity" aria-describedby="gift-hint" type="number" min="1" step="1" inputmode="numeric" value="1" required></label>
        <p id="gift-hint" class="muted" hidden></p><button type="submit" class="ui-button" id="give-selected">赠予澪</button></form></details>
      <button type="button" id="gift-pocket" hidden>翻开手账 · 留给澪的　↗</button>`)}
    ${entry("passage","通行","place",`
      <form id="passage-form" class="power-fields"><label>公共地点<select id="passage-place" required></select></label>
      <label>通行状态<select id="passage-action"><option value="open">临时开放</option><option value="close">临时关闭</option></select></label>
      <label>持续时间（世界内）<select id="passage-duration" required></select></label>
      <p id="passage-hint" class="muted" hidden></p><button type="submit" class="ui-button" id="apply-passage">更改通行</button></form>`)}
    ${entry("oracle","神谕","speech",`
      <div class="wish-section">
      <details id="wish-service" hidden>
        <summary id="wish-source"></summary>
        <p id="wish-offer"></p>
        <p>复杂愿望可以创造机会，不能替澪做决定。联网会发送愿望，按需查阅人物记忆、关系和小镇经历。最多规划 3 次、复核 1 次，均可能计费。</p>
        <button type="button" class="ui-button" id="wish-share">本次使用交流服务</button>
        <button type="button" class="ui-button" id="wish-local">改回本机处理</button>
        <button type="button" class="ui-button" id="wish-settings">神谕设置</button>
      </details>
      <form id="wish-form"><label for="wish-text">你希望发生什么？</label>
      <textarea id="wish-text" rows="2" maxlength="2048" required placeholder="写下你的愿望…" autocomplete="off" aria-describedby="wish-hint"></textarea>
      <p id="wish-hint" hidden></p>
      <button type="submit" class="ui-button ui-primary">降下神谕</button></form><p id="wish-outcome" class="muted"></p></div>
      <button type="button" id="chance-pocket" hidden>翻开手账 · 留给澪的　↗</button>`)}
      <p id="holdings" class="muted" hidden></p>
      <p id="panel-note" class="inline-notice" role="status" aria-atomic="true"></p>
    </div></div>
    <footer class="leaf-foot"><div><kbd>↑ ↓</kbd> 切换权能</div>${rule}<div><kbd>Enter</kbd> 确认</div></footer>`;
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>node.querySelector<T>("#"+id)!;
  const sky=node.querySelector<HTMLElement>(".sky-dial")!;
  if(wind)for(const [id] of powers){
    const line=el("tab-"+id);line.classList.add("wind-index-item");
    const tail=element("small");tail.id="hint-"+id;
    const lock=element("span","wind-lock");lock.ariaLabel="尚未觉醒";
    lock.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>';
    line.append(tail,lock);
  }
  const btn=(id:string)=>el<HTMLButtonElement>(id);
  const sel=(id:string)=>el<HTMLSelectElement>(id);
  const note=el("panel-note"),giftKey=sel("gift-key"),qty=el<HTMLInputElement>("gift-quantity"),
    place=sel("passage-place"),passageAction=sel("passage-action"),duration=sel("passage-duration"),wish=el<HTMLTextAreaElement>("wish-text");
  const blocked=()=>world.busy||world.ended||world.catchingUp;
  const tabs=powers.map(([key])=>btn("tab-"+key));
  let selected="weather";
  function select(key:string){
    selected=key;
    for(const [id] of powers){
      el("power-"+id).hidden=key!==id;
      btn("tab-"+id).setAttribute("aria-pressed",String(id===key));
    }
  }
  for(const tab of tabs)tab.onclick=()=>select(tab.dataset.power!);
  node.addEventListener("keydown",e=>{
    if(e.isComposing||e.altKey||e.metaKey||e.ctrlKey||e.defaultPrevented||
       e.target instanceof Element&&e.target.closest("input,select,textarea,summary"))return;
    if(e.key==="ArrowUp"||e.key==="ArrowDown"){
      const available=tabs.filter(t=>!t.hidden),at=available.findIndex(t=>t.dataset.power===selected);
      const tab=available[(at+available.length+(e.key==="ArrowUp"?-1:1))%available.length]!;
      e.preventDefault();tab.click();tab.focus();
    }else if(e.key==="Enter"&&e.target instanceof Element&&e.target.closest(".divine-menu")){
      e.preventDefault();
      if(selected==="oracle"&&!wish.disabled)wish.focus();
      else el("power-"+selected).querySelector<HTMLElement>(".power-controls:not([hidden]) :is(button,textarea,select):not(:disabled,[hidden])")?.focus();
    }
  });
  let jobId=0;
  async function run(f:(game:Game)=>Feedback|string|Promise<Feedback|string>){
    if(blocked())return;
    const id=++jobId;
    try {
      const job=world.interact(f);setText(note,"正在处理…");redraw();
      const result=await job;
      if(id===jobId)setText(note,typeof result==="string"?result:result.text);
    } catch {if(id===jobId)setText(note,"本次未生效，请稍后再试。");}
    finally{redraw();}
  }
  function card(key:string,unlocked:boolean){
    el(key+"-lock").hidden=unlocked;
    el(key+"-controls").hidden=!unlocked;
    if(wind){
      const button=btn("tab-"+key);
      button.toggleAttribute("data-locked",!unlocked);
      button.querySelector<HTMLElement>(".wind-lock")!.hidden=unlocked;
      button.setAttribute("aria-describedby",key+(unlocked?"-title":"-lock"));
    }
  }
  function weather(mode:"rain"|"clear"|"release"){
    const game=world.game;
    if(!game||!game.powers().rain||blocked())return;
    if(!game.powers().modern){
      if(mode==="rain")void run(g=>g.direct("rain"));return;
    }
    if(game.powerOptions().weatherTarget===null){refresh();return;}
    void run(g=>g.performPower({kind:"weather",weather:mode}));
  }
  function give(key:string,quantity:number){
    const game=world.game;if(!game||!game.powers().grantCoins||blocked())return;
    if(!game.powers().modern){if(key==="cny"&&quantity===60)void run(g=>g.direct("coins"));return;}
    const item=game.powerOptions().gifts.find(g=>g.id===key);
    if(!item||!Number.isSafeInteger(quantity)||quantity<1||quantity>item.max){refresh();return;}
    void run(g=>g.performPower({kind:"gift",key,quantity}));
  }
  const dismiss=()=>{if(returnToScene)returnToScene();else node.close();};
  el("dismiss").onclick=dismiss;
  node.oncancel=e=>{e.preventDefault();dismiss();};
  node.addEventListener("click",e=>{if(e.target!==node)return;const r=node.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();});
  btn("call-rain").onclick=()=>weather("rain");
  btn("call-clear").onclick=()=>weather("clear");
  btn("release-rain").onclick=()=>weather("release");
  btn("give-coins").onclick=()=>give("cny",60);
  btn("gift-pocket").onclick=btn("chance-pocket").onclick=()=>showGifts?.();
  el<HTMLFormElement>("gift-form").onsubmit=e=>{e.preventDefault();give(giftKey.value,qty.valueAsNumber);};
  el<HTMLFormElement>("passage-form").onsubmit=e=>{
    e.preventDefault();const game=world.game;
    if(!game||!game.powers().modern||!game.powers().passage||blocked())return;
    const options=game.powerOptions(),mins=Number(duration.value);
    if(!options.places.some(p=>p.id===place.value)||!options.durations.includes(mins)||!["open","close"].includes(passageAction.value)){refresh();return;}
    void run(g=>g.performPower({kind:"passage",place:place.value,closed:passageAction.value==="close",durationMinutes:mins}));
  };
  const serviceMenu=el<HTMLDetailsElement>("wish-service");
  const submit=el<HTMLFormElement>("wish-form").querySelector<HTMLButtonElement>("button")!;
  function wishRoute(game:Game,input:string){
    if(!game.aoniwa||!input)return;
    if(exactTownIntent(input))return "exact";
    if(game.models.wish)return "connected";
    return supportIdea(input)?"support":"choose";
  }
  btn("wish-settings").onclick=()=>{if(!blocked()){setText(note,"");void service?.("settings");}};
  btn("wish-share").onclick=async()=>{
    const game=world.game;
    if(blocked()||!game?.wishOffer||game.models.wish||!service)return;
    const id=++jobId;
    const message=await service("share");
    if(id===jobId&&world.game===game){
      if(game.sharingWish)serviceMenu.open=false;
      setText(note,message??"");redraw();
    }
  };
  btn("wish-local").onclick=()=>{
    if(!world.game?.models.wish||blocked())return;
    serviceMenu.open=false;
    void run(g=>{g.disconnect("wish");return "神谕恢复本机处理。";});
  };
  el<HTMLFormElement>("wish-form").onsubmit=e=>{
    e.preventDefault();const text=wish.value.trim(),game=world.game;
    if(!text||!game||!canUseOracle(game.powers())||blocked())return;
    if(service&&wishRoute(game,text)==="choose"){
      serviceMenu.open=true;el("wish-source").focus();return;
    }
    void run(g=>g.wish(text,()=>{
      if(world.game===g&&wish.value.trim()===text)wish.value="";
    }));
  };
  function refresh(p=world.game!.powers()){
    const busy=blocked(),modern=!!p.modern,oracle=canUseOracle(p);
    const options=modern ? world.game!.powerOptions() : null;
    card("weather",p.rain);card("gift",p.grantCoins);card("passage",modern&&!!p.passage);card("oracle",oracle);
    el("tab-passage").hidden=!modern;
    el("tab-oracle").hidden=!modern&&!oracle;
    select(el("tab-"+selected).hidden?"weather":selected);
    if(world.mioView){
      const view=world.mioView();
      const weather=view.weatherLabel??(wind&&!view.town?.journey?"晴":undefined);
      stampTime(el("sky-time"),view.time,weather,"weather");
      el("power-weather").dataset.rain=String(view.weatherLabel==="雨");
      if(wind){
        const hour=new Date(view.time).getUTCHours();
        const night=hour>=18||hour<6,rain=view.weatherLabel==="雨";
        const mode=rain?"rain":weather==="阴"?"overcast":night?"moon":"sun";
        if(sky.dataset.sky!==mode){
          sky.dataset.sky=mode;sky.innerHTML=weatherArt(night,rain,weather==="阴");
        }
        setText(el("hint-weather"),p.rain?weather??"":"");
      }
    }
    el("holdings").hidden=!world.transparent;
    setText(el("holdings"),world.transparent?`澪的余额：${p.coins} 元`:"");
    setText(el("weather-target"),options ? options.weatherTarget===null ? "目前无法确定澪的位置，等她到达后再试。" : options.weatherTarget : "改变澪所在地点的天气。");
    for(const id of ["call-rain","call-clear","release-rain"]){
      btn(id).disabled=busy||!p.rain||options?.weatherTarget===null;
      btn(id).hidden=!modern&&id!=="call-rain"||wind&&id==="release-rain"&&!options?.manualWeather;
    }
    if(wind)setText(btn("release-rain"),"恢复自然天气");
    const money=options?.gifts.find(g=>g.id==="cny");
    const quick=btn("give-coins");quick.disabled=busy||!p.grantCoins||(modern&&(money?.max??0)<60);
    el("gift-custom").hidden=!modern;
    el("gift-pocket").hidden=!showGifts||!modern||!p.grantCoins||!world.parcels().length;
    el("chance-pocket").hidden=!showGifts||!modern||!oracle||!world.opportunities().length;
    const gifts=options?.gifts??[];syncChoices(giftKey,gifts);
    const item=gifts.find(g=>g.id===giftKey.value),isMoney=item?.id==="cny";
    setText(el("gift-unit"),isMoney?"金额（元）":"数量");
    const giftBlocked=busy||!p.grantCoins||!modern;
    giftKey.disabled=giftBlocked||!gifts.length;
    qty.disabled=giftBlocked||!item||item.max<1;qty.max=String(item?.max??0);
    btn("give-selected").disabled=qty.disabled||!Number.isSafeInteger(qty.valueAsNumber)||!qty.validity.valid;
    const giftHint=!item?"目前没有可选的赠予内容。":item.max<1?"这项赠予已经达到上限。":
      qty.validity.rangeOverflow?"当前无法全部交付，请减少数量。":
      !Number.isSafeInteger(qty.valueAsNumber)||qty.valueAsNumber<1?"请输入大于零的整数。":"";
    el("gift-hint").hidden=!giftHint;setText(el("gift-hint"),giftHint);
    syncChoices(place,options?.places??[]);
    syncChoices(duration,(options?.durations??[]).map(n=>({id:String(n),label:n%60===0?`${n/60} 小时`:`${n} 分钟`})));
    const passageBlocked=busy||!modern||!p.passage;
    place.disabled=passageBlocked||place.options.length===0;
    duration.disabled=passageAction.disabled=passageBlocked||duration.options.length===0;
    btn("apply-passage").disabled=place.disabled||duration.disabled||!place.value||!duration.value;
    const passageHint=!place.options.length?"目前没有可以改变通行状态的公共地点。":
      !place.value?"先选择一个公共地点。":!duration.value?"先选择有效期限。":"";
    el("passage-hint").hidden=!passageHint;setText(el("passage-hint"),passageHint);
    const game=world.game;
    const guide=oracle&&!!game?.aoniwa;
    const route=guide?wishRoute(game,wish.value.trim()):undefined;
    setText(submit,service&&route==="choose"?"选择神谕服务":"降下神谕");
    const choosing=!!service&&route==="choose"&&serviceMenu.open;
    submit.hidden=choosing;
    el("wish-hint").hidden=!guide||choosing;
    serviceMenu.hidden=!guide||!service;
    if(guide){
      const connected=!!game.models.wish,offer=game.wishOffer;
      setText(el("wish-source"),game.sharingWish?"沿用交流服务 · "+game.models.wish:
        connected?"已连接神谕服务 · "+game.models.wish:"仅用本机 · 选择神谕服务");
      const offerText=connected?"":offer?.issue??(offer?"沿用交流服务："+offer.label+"。断开交流或读档后失效。":
        "没有可沿用的交流服务，可单独连接。");
      el("wish-offer").hidden=!offerText;setText(el("wish-offer"),offerText);
      btn("wish-share").hidden=connected||!offer||!!offer.issue;
      btn("wish-local").hidden=!connected;
      for(const action of ["wish-share","wish-settings","wish-local"])btn(action).disabled=busy;
      setText(el("wish-hint"),!route?"本机可办「给澪 60 元」「让澪的公寓下雨」。":
        route==="exact"?"这句由本机处理，不会联网。":
        route==="connected"?"将发送愿望并按需查阅小镇记录，可能多次计费。":
        route==="support"?"本机会尝试创造机会，由她自己决定。":"这句需要先选择神谕服务。");
    }
    setText(el("wish-outcome"),oracle&&p.last!==note.textContent?p.last:"");
    wish.disabled=busy||!oracle;
    submit.disabled=wish.disabled||!wish.value.trim();
  }
  const update=()=>refresh();
  for(const select of [giftKey,place,duration])select.addEventListener("change",update);
  qty.addEventListener("input",update);wish.addEventListener("input",update);
  serviceMenu.addEventListener("toggle",update);
  return {node,refresh,open(){refresh();if(!node.open){node.showModal();btn("tab-"+selected).focus({preventScroll:true});}},reset(){
    selected="weather";jobId++;wish.value="";qty.value="1";giftKey.replaceChildren();place.replaceChildren();duration.replaceChildren();passageAction.value="open";
    serviceMenu.open=false;el<HTMLDetailsElement>("gift-custom").open=false;setText(note,"");refresh();
  }};
}
