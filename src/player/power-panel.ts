import { supportActions } from "../content/town/interventions.ts";
import type { Support } from "../content/town/interventions.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { icon } from "./icons.ts";
import { element, setText } from "./reading-pages.ts";

export function createPowerPanel(world:PlayerRuntime,redraw:()=>void) {
  const node=element("dialog","power-dialog");node.id="panel";node.setAttribute("aria-labelledby","power-title");
  node.innerHTML=`<header class="power-heading"><div><h2 id="power-title">神权</h2><p class="muted">让她生活的世界，发生一点变化。</p></div>
    <button type="button" id="dismiss" class="icon-button" aria-label="关闭神权">${icon("close")}</button></header>
    <div id="panel-body" class="power-body"><section class="direct-powers"><h3>直接干预</h3><p id="holdings"></p>
      <div class="power-actions"><button id="call-rain" type="button">${icon("rain")}<span>唤来阵雨</span></button>
        <button id="give-coins" type="button">${icon("divine")}<span>给澪 60 元</span></button></div>
      <p id="town-power-stage" class="muted"></p><details id="town-support"><summary>创造一个机会</summary><div class="support-options"></div></details>
      <p id="support-outcome" class="muted"></p></section>
      <section class="wish-section"><h3>许愿</h3><form id="wish-form"><label for="wish-text">你的愿望</label>
        <textarea id="wish-text" rows="4" maxlength="2048" required placeholder="比如：给澪 60 元" autocomplete="off"></textarea>
        <button type="submit" class="ui-button ui-primary">许愿</button></form><p id="wish-mode" class="source-note"></p><p id="wish-outcome" class="muted"></p></section></div>
    <p id="panel-note" class="inline-notice" role="status"></p>`;
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>node.querySelector<T>("#"+id)!;
  const note=el("panel-note");
  for(const [key,action] of Object.entries(supportActions)){
    const b=element("button","ui-button",action.label);b.type="button";b.dataset.support=key;
    b.onclick=()=>void run(g=>g.support(key as Support));node.querySelector(".support-options")!.append(b);
  }
  async function run(action:Parameters<PlayerRuntime["interact"]>[0]) {
    if(world.busy||world.ended)return;
    try{const job=world.interact(action);setText(note,"正在处理…");redraw();const result=await job;setText(note,typeof result==="string"?result:"已完成。");}
    catch(e){setText(note,e instanceof Error?e.message:"这次没有完成，请稍后再试。");}finally{redraw();}
  }
  el("dismiss").onclick=()=>node.close();
  node.addEventListener("click",e=>{if(e.target!==node)return;const r=node.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)node.close();});
  el("call-rain").onclick=()=>void run(g=>g.direct("rain"));
  el("give-coins").onclick=()=>void run(g=>g.direct("coins"));
  el<HTMLFormElement>("wish-form").onsubmit=e=>{e.preventDefault();const text=el<HTMLTextAreaElement>("wish-text").value.trim();if(text)void run(g=>g.wish(text));};
  function refresh(){
    const p=world.game!.powers(),blocked=world.busy||world.ended;
    setText(el("holdings"),`澪手头有 ${p.coins} 元。`);
    el<HTMLButtonElement>("call-rain").disabled=blocked||!p.rain;
    el<HTMLButtonElement>("give-coins").disabled=blocked||!p.grantCoins;
    el("call-rain").title=p.rain?"改变澪所在地点的天气":"天气权能尚未开放";
    el("give-coins").title=p.grantCoins?"向澪的余额添加 60 元":"金钱权能尚未开放";
    setText(el("town-power-stage"),p.opportunity?"你可以创造机会，澪会自己决定是否赴约。":"新的权能会随着生活推进而开放。");
    for(const b of node.querySelectorAll<HTMLButtonElement>("[data-support]")){b.disabled=blocked||!p.opportunity;b.title=p.opportunity?"":"创造机会尚未开放";}
    setText(el("support-outcome"),p.lastSupport);setText(el("wish-outcome"),p.last);setText(el("wish-mode"),world.game!.status.wish);
    el<HTMLFormElement>("wish-form").querySelector<HTMLButtonElement>("button")!.disabled=blocked;
    el<HTMLTextAreaElement>("wish-text").disabled=blocked;
  }
  return {node,refresh,open(){refresh();if(!node.open)node.showModal();},reset(){el<HTMLTextAreaElement>("wish-text").value="";setText(note,"");refresh();}};
}
