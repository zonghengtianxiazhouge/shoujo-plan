import { DAY_MS } from "../core/clock.ts";
import type { Channel, TaskModels } from "../app/mio-connection.ts";
import { supportActions } from "../content/town/interventions.ts";
import type { Support } from "../content/town/interventions.ts";
import type { PlayerRuntime } from "./runtime.ts";

const profiles = {understand:"理解",express:"表达",daily:"日记与整理",story:"候选故事"} as const;
const profile = (id:Channel,label:string,advanced=false) => `<fieldset class="model-profile"><legend>${label}</legend>
  <label>模型 ID <input id="${id}-model" value="deepseek-flash" maxlength="96" spellcheck="false"></label>
  <label>官方 API Key <input id="${id}-key" type="password" autocomplete="off" spellcheck="false"></label>
  ${advanced?`<details><summary>单独指定任务模型</summary><p class="quiet">留空沿用上面的模型；候选故事留空时使用本地规则。</p>
    ${Object.entries(profiles).map(([task,name])=>`<label>${name} <input data-task="${task}" maxlength="96" placeholder="模型 ID"></label>`).join("")}</details>`:""}
  <div class="choices"><button id="${id}-connect">验证并连接</button><button id="${id}-off">使用离线示例</button></div>
  <output id="${id}-status" role="status"></output></fieldset>`;
export function mioPanels(world:PlayerRuntime, body:HTMLElement, note:HTMLElement, redraw:()=>void) {
  const el = <T extends HTMLElement=HTMLElement>(id:string) => body.querySelector<T>("#"+id)!;
  const text = (id:string,value:string) => { const node=el(id); if(node && node.textContent!==value) node.textContent=value; };
  async function run(action:Parameters<PlayerRuntime["interact"]>[0], done:string) {
    const owner = body.firstChild;
    const task = world.interact(action);
    note.textContent = "处理中…"; refresh();
    try { const result = await task;
      if (body.firstChild===owner) note.textContent=typeof result==="string"?result:done;
    } catch(e) { if(body.firstChild===owner) note.textContent=e instanceof Error?e.message:"操作失败"; }
    redraw();
  }
  function settings() {
    body.insertAdjacentHTML("beforeend",`<h3>推进时间</h3><div class="choices">${world.formal?'<button id="advance-hour">推进一小时</button>':""}
      <button id="advance-day">推进一天并写日记</button></div>
    <h3>模型连接</h3><p class="quiet">默认离线。连上 DeepSeek 后，验证与交流会产生 API 用量，跨天也会调模型。密钥只在本页使用，刷新与读档后需要重连。</p>
    ${profile("ordinary","交流与日记",world.formal)}${profile("wish","许愿规划")}`);
    for(const id of ["ordinary","wish"] as const) {
      el(id+"-connect").onclick=()=> {
        const model=el<HTMLInputElement>(id+"-model").value.trim(), input=el<HTMLInputElement>(id+"-key");
        const key=input.value.trim(); input.value="";
        const taskModels:TaskModels = id==="ordinary" ? Object.fromEntries(
          [...body.querySelectorAll<HTMLInputElement>("[data-task]")].filter(e=>e.value.trim()).map(e=>[e.dataset.task,e.value.trim()])) : {};
        void run(async g=>{await g.connect(id,model,key,taskModels); if(id==="ordinary")world.activate();},"已连接");
      };
      el(id+"-off").onclick=()=>void run(g=>{g.disconnect(id);if(id==="ordinary")world.activate();},"已启用离线示例");
    }
    el("advance-day").onclick=()=>void run(g=>{world.activate();return g.advance(DAY_MS);},"已推进一天，可在记忆中阅读日记。");
    if(world.formal)el("advance-hour").onclick=()=>void run(g=>g.advance(60*60*1000),"已推进一小时");
  }
  function power() {
    body.innerHTML=`<h3>直接干预</h3><p id="holdings"></p><div class="choices"><button id="call-rain">唤来阵雨</button><button id="give-coins">${world.formal?"给澪 60 元":"给澪两枚硬币"}</button></div>
    ${world.formal?`<p id="town-power-stage" class="quiet"></p><details id="town-support"><summary>创造一个机会</summary><div class="choices support-row">
      ${Object.entries(supportActions).map(([key,value])=>`<button data-support="${key}">${value.label}</button>`).join("")}</div></details><output id="support-outcome"></output>`:`
    <p class="quiet">试玩阶段可手动授予权能。</p><label>阶段 <select id="grant-stage"><option value="environment">天气与环境</option><option value="resources">金钱与物品</option><option value="opportunities">机会与事件链</option><option value="final">最终阶段</option></select></label>
    <button id="grant">授予此阶段</button>
    <details id="extensions"><summary>本档扩展权能</summary>
      <label><input id="extensions-enabled" type="checkbox">启用本存档的扩展权能</label>
      <p class="quiet">下方是单独登记的知识试验项，需要独立授权。开关随存档保存。</p>
      <div class="choices"><button id="grant-study">授予知识试验项</button><button id="study">知识 +1</button></div>
      <span>当前知识 <output id="study-value"></output></span>
    </details>`}<h3>许愿</h3><form id="wish-form"><label>你的愿望 <input id="wish-text" maxlength="2048" required autocomplete="off" ${world.formal?'placeholder="比如：给澪 60 元"':""}></label><button class="wish-submit">许愿</button></form>
    <output id="wish-mode"></output><p id="wish-outcome"></p>
    ${world.formal?`<details id="extensions"><summary>本档扩展权能</summary>
      <label><input id="extensions-enabled" type="checkbox">启用本存档的扩展权能</label>
      <p class="quiet">没有单独登记的人物修改权。常规权能不受这个开关影响。</p></details>`:""}`;
    if(!world.formal) {
      el("grant").onclick=()=>void run(g=>g.grant(el<HTMLSelectElement>("grant-stage").value),"已授予所选阶段");
      el("grant-study").onclick=()=>void run(g=>g.grant("fixture-study"),"已授予知识试验项");
      el("study").onclick=()=>void run(g=>g.study(),"知识试验项已执行");
    } else for(const b of body.querySelectorAll<HTMLButtonElement>("[data-support]"))
      b.onclick=()=>void run(g=>g.support(b.dataset.support as Support),"机会已登记");
    el<HTMLInputElement>("extensions-enabled").onchange=e=>{
      const enabled=(e.currentTarget as HTMLInputElement).checked;
      void run(g=>g.extensions(enabled),enabled?"本档扩展已开启":"本档扩展已关闭");
    };
    el("call-rain").onclick=()=>void run(g=>g.direct("rain"),"");
    el("give-coins").onclick=()=>void run(g=>g.direct("coins"),"");
    el("wish-form").onsubmit=e=>{e.preventDefault(); const input=el<HTMLInputElement>("wish-text");
      void run(g=>g.wish(input.value.trim()),"");};
  }
  function memory() {
    body.innerHTML=`<h3>交流记录</h3><div id="thread" class="journal"></div><h3>澪的日记</h3>
      ${world.formal?'<label>阅读哪一天 <select id="diary-date"></select></label>':""}<div id="diary" class="journal"></div>
      <output id="jobs"></output><button id="retry" hidden>继续或重试交流与日记</button>`;
    el("retry").onclick=()=>void run(g=>{world.activate();return g.retry();},"已处理可运行的任务");
    if(world.formal)el("diary-date").onchange=()=>refresh();
  }
  function refresh() {
    const game=world.game;if(!game)return;
    if(el("ordinary-status")) {
      for(const id of ["ordinary","wish"] as const) {
        const model=el<HTMLInputElement>(id+"-model"), key=el<HTMLInputElement>(id+"-key");
        if(game.models[id])model.value=game.models[id];
        model.disabled=key.disabled=el<HTMLButtonElement>(id+"-connect").disabled=world.busy||!!game.models[id];
        el<HTMLButtonElement>(id+"-off").disabled=world.busy;
        text(id+"-status",game.status[id]);
      }
      for(const id of ["advance-day","advance-hour","load-file","restore-cache"]) if(el(id))
        el<HTMLInputElement>(id).disabled=world.busy || world.ended && id.startsWith("advance");
      for(const input of body.querySelectorAll<HTMLInputElement>("[data-task]")) input.disabled=world.busy||!!game.models.ordinary;
    }
    if(el("holdings")) {
      const p=game.powers(); text("holdings","澪手头有 "+p.coins+(world.formal?" 元。":" 枚硬币。"));
      text("wish-outcome",p.last);text("wish-mode",game.status.wish);
      el<HTMLButtonElement>("call-rain").disabled=world.busy||!p.rain;
      el<HTMLButtonElement>("give-coins").disabled=world.busy||!p.grantCoins;
      if(!world.formal)el<HTMLButtonElement>("grant").disabled=world.busy;
      const toggle=el<HTMLInputElement>("extensions-enabled");
      toggle.checked=p.extensions; toggle.disabled=world.busy;
      if(!world.formal){
        el<HTMLButtonElement>("grant-study").disabled=world.busy||p.studyGranted;
        el<HTMLButtonElement>("study").disabled=world.busy||!p.studyGranted||!p.extensions;
      }else{
        text("town-power-stage",p.opportunity?"你能创造机会，不能替她作决定。":!p.rain?"第一天夜里会获得天气权能。":
          !p.grantCoins?"周三获得金钱与物品权能；周六可以创造机会。":"周六起可以创造机会。");
        text("support-outcome",p.lastSupport??"");
        for(const b of body.querySelectorAll<HTMLButtonElement>("[data-support]"))b.disabled=world.busy||!p.opportunity;
      }
      text("study-value",String(p.knowledge));
      el("wish-form").querySelector("button")!.disabled=world.busy;
    }
    if(el("thread")) {
      const j=game.journal();
      text("thread",j.thread||"还没有交流记录。");text("jobs",j.jobs);
      const picker=el<HTMLSelectElement>("diary-date");
      if(picker){
        if(picker.options.length!==j.diaryPages.length){
          const previous=picker.value, wasLatest=picker.selectedIndex===0;
          picker.replaceChildren(...j.diaryPages.slice().reverse().map(p=>new Option(p.date,p.date)));
          if(previous&&!wasLatest&&j.diaryPages.some(p=>p.date===previous))picker.value=previous;
        }
        picker.disabled=!j.diaryPages.length;
        text("diary",j.diaryPages.find(p=>p.date===picker.value)?.text??"跨日后可以在这里阅读日记。");
      }else text("diary",j.diary||"跨日后可以在这里阅读日记。");
      el<HTMLButtonElement>("retry").hidden=!j.retry;el<HTMLButtonElement>("retry").disabled=world.busy||world.ended;
    }
  }
  return {settings,power,memory,refresh};
}
