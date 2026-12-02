import { DAY_MS } from "../core/clock.ts";
import type { Channel } from "../app/mio-connection.ts";
import type { PlayerRuntime } from "./runtime.ts";

const profile = (id:Channel,label:string) => `<fieldset class="model-profile"><legend>${label}</legend>
  <label>模型 ID <input id="${id}-model" value="deepseek-flash" maxlength="96" spellcheck="false"></label>
  <label>官方 API Key <input id="${id}-key" type="password" autocomplete="off" spellcheck="false"></label>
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
    body.insertAdjacentHTML("beforeend",`<h3>模型连接</h3><p class="quiet">默认离线。两路可选不同模型，验证会向 DeepSeek 官方发送一次计费请求。交流及日记只发送角色材料；许愿使用独立的世界查询。跨日可能触发多次调用。密钥仅在本页内存中使用，刷新和读档后需重输。</p>
    ${profile("ordinary","交流与日记")}${profile("wish","许愿规划")}
    <div class="choices"><button id="advance-day">推进一天并写日记</button></div>`);
    for(const id of ["ordinary","wish"] as const) {
      el(id+"-connect").onclick=()=> {
        const model=el<HTMLInputElement>(id+"-model").value.trim(), input=el<HTMLInputElement>(id+"-key");
        const key=input.value.trim(); input.value="";
        void run(async g=>{await g.connect(id,model,key); if(id==="ordinary")world.activate();},"已连接");
      };
      el(id+"-off").onclick=()=>void run(g=>{g.disconnect(id);if(id==="ordinary")world.activate();},"已启用离线示例");
    }
    el("advance-day").onclick=()=>void run(g=>{world.activate();return g.advance(DAY_MS);},"已推进一天，可在记忆中阅读日记。");
  }
  function power() {
    body.innerHTML=`<h3>直接干预</h3><p id="holdings"></p><div class="choices"><button id="call-rain">唤来阵雨</button><button id="give-coins">给澪两枚硬币</button></div>
    <p class="quiet">试玩阶段可手动授予权能。</p><label>阶段 <select id="grant-stage"><option value="environment">天气与环境</option><option value="resources">金钱与物品</option><option value="opportunities">机会与事件链</option><option value="final">最终阶段</option></select></label>
    <button id="grant">授予此阶段</button><h3>许愿</h3><form id="wish-form"><label>你的愿望 <input id="wish-text" maxlength="2048" required autocomplete="off"></label><button>许愿</button></form>
    <output id="wish-mode"></output><p id="wish-outcome"></p>`;
    el("grant").onclick=()=>void run(g=>g.grant(el<HTMLSelectElement>("grant-stage").value),"已授予所选阶段");
    el("call-rain").onclick=()=>void run(g=>g.direct("rain"),"");
    el("give-coins").onclick=()=>void run(g=>g.direct("coins"),"");
    el("wish-form").onsubmit=e=>{e.preventDefault(); const input=el<HTMLInputElement>("wish-text");
      void run(g=>g.wish(input.value.trim()),"");};
  }
  function memory() {
    body.innerHTML=`<h3>交流记录</h3><div id="thread" class="journal"></div><h3>澪的日记</h3><div id="diary" class="journal"></div>
      <output id="jobs"></output><button id="retry" hidden>继续或重试交流与日记</button>`;
    el("retry").onclick=()=>void run(g=>{world.activate();return g.retry();},"已处理可运行的任务");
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
      for(const id of ["advance-day","load-file","restore-cache"])el<HTMLInputElement>(id).disabled=world.busy;
    }
    if(el("holdings")) {
      const p=game.powers(); text("holdings","澪持有 "+p.coins+" 枚硬币。");
      text("wish-outcome",p.last);text("wish-mode",game.status.wish);
      el<HTMLButtonElement>("call-rain").disabled=world.busy||!p.rain;
      el<HTMLButtonElement>("give-coins").disabled=world.busy||!p.grantCoins;
      el<HTMLButtonElement>("grant").disabled=world.busy;
      el("wish-form").querySelector("button")!.disabled=world.busy;
    }
    if(el("thread")) {
      const j=game.journal();text("thread",j.thread||"还没有交流记录。");text("diary",j.diary||"跨日后可以在这里阅读日记。");text("jobs",j.jobs);
      el<HTMLButtonElement>("retry").hidden=!j.retry;el<HTMLButtonElement>("retry").disabled=world.busy;
    }
  }
  return {settings,power,memory,refresh};
}
