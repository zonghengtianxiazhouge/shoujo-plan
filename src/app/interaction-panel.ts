import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import type { LifeConfig } from "../life/types.ts";
import { trustOf } from "../interaction/context.ts";
import { HOUR } from "../life/types.ts";
import { InteractionRunner } from "../adapters/interaction-runner.ts";
import type { Choice, InteractionOptions, Job } from "../interaction/types.ts";
import { BEGIN, interactionView, WORK, PREPARE } from "../interaction/state.ts";
import { command } from "../interaction/runtime.ts";
import { interactionMock } from "../model/interaction-mock.ts";
import { mockSettings, readModelConfig, settingsFor } from "../model/tasks.ts";
import type { ModelConfig } from "../model/tasks.ts";
import { tasks } from "../model/language.ts";
import { completionPort } from "../adapters/chat-completion.ts";
import { knownBy } from "../story/ledger.ts";
import { storyView } from "../story/runtime.ts";

const states: Record<Job["status"],string> = { waiting:"暂缓，等当前安排告一段落", ready:"等待处理", running:"处理中",
  failed:"处理失败，可重试", done:"已完成", expired:"已过期" };
const date = (n: number) => new Date(n*DAY_MS).toISOString().slice(0,10);
const clock = (t: number) => new Date(t).toISOString().slice(5,16).replace("T"," ");

export function attachInteractionPanel(root: HTMLElement, life: LifeConfig, options: InteractionOptions,
  current: () => SimulationEngine, useWorld: (fn:()=>void)=>void, checkpoint:()=>void) {
  const el = <T extends HTMLElement>(id: string) => root.querySelector<T>("#p4-" + id)!;
  const actor = el<HTMLSelectElement>("actor"), source = el<HTMLSelectElement>("source"), to = el<HTMLSelectElement>("to");
  const action = el<HTMLSelectElement>("action"), input=el<HTMLTextAreaElement>("input"), days=el<HTMLSelectElement>("date");
  const service=el<HTMLButtonElement>("service");
  for (const id of Object.keys(life.actors)) actor.add(new Option(options.personas[id]!.identity.split("，")[0]!,id));
  let runner: InteractionRunner | null = null, detach: (()=>void) | undefined;
  let modelConfig: ModelConfig = {defaults:mockSettings};
  let external = false;
  let lastEngine: SimulationEngine | null = null, size = -1, disabled = false;
  let dateOwner = "", lastDay = "";
  function bind() {
    const own = current(), previous = runner;
    runner = null;
    dateOwner = "";
    try { render(true); }
    catch (error) { runner = previous; throw error; }
    previous?.close();
    detach?.();
    detach=own.onCommit([WORK,PREPARE],()=>{ if(current()===own) { render(); checkpoint(); } });
  }
  function render(force=false) {
    const engine=current();
    if (!force && engine===lastEngine && size===engine.historySize) return;
    lastEngine=engine; size=engine.historySize;
    const s=interactionView(engine), who=actor.value;
    const trust=trustOf(s,{getAttribute:id=>engine.attribute(id)},who);
    el("relationship").textContent="信任 "+trust+"　依赖 "+s.dependency[who];
    service.textContent=external ? (runner ? "停用模型服务" : "启用已配置服务") : (runner ? "停用离线示例" : "启用离线示例");
    el("mode").textContent=runner ? (external ? "已连接所选任务适配器。" : "固定模型已启用，回复和日记会标为示例。") :
      "纯程序模式。交流和日记会保留待处理。";
    const turns=Object.values(s.turns).filter(t=>t.actor===who);
    el("thread").textContent=turns.slice(-12).map(t=>{
      const job=s.jobs["v-"+t.id] ?? s.jobs["u-"+t.id]!;
      return [clock(t.at)+"  "+(t.input === null ? "主动交流" : "神明　"+t.input),
        ...(t.receipt ? ["回执　"+t.receipt.disposition] : []),
        t.reply ? (t.reply.mode==="mock" ? "固定示例　" : "角色　")+t.reply.text : states[job.status]].join("\n");
    }).join("\n\n") || "还没有对话。";
    const pages=Object.values(s.pages).filter(p=>p.actor===who).sort((a,b)=>b.day-a.day);
    const prior=days.value;
    days.replaceChildren(...pages.map(p=>new Option(date(p.day),String(p.day))));
    if(dateOwner===who && prior && (lastDay===String(pages[0]?.day) || prior!==lastDay) && pages.some(p=>String(p.day)===prior)) days.value=prior;
    dateOwner=who; lastDay=String(pages[0]?.day);
    const page=pages.find(p=>String(p.day)===days.value);
    el("diary").textContent=page?.result ? (page.result.mode==="mock" ? "固定示例　" : "")+page.result.diary :
      page ? "未生成 · "+states[s.jobs[`d-${who}-${page.day}`]!.status] : "首个虚拟日结束后可按日期阅读。";
    const prev=source.value;
    const claims=knownBy(storyView(engine),who,engine.nowMs);
    source.replaceChildren(...claims.map(c=>new Option(options.claims[c.tag] ?? c.tag,c.id)));
    if(claims.some(c=>c.id===prev)) source.value=prev;
    const oldTo=to.value;
    to.replaceChildren(...Object.entries(life.actors).filter(([id])=>id!==who).map(([id,v])=>new Option(v.label,id)));
    if(Array.from(to.options).some(o=>o.value===oldTo)) to.value=oldTo;
    el("relay-fields").hidden=action.value!=="relay";
    el<HTMLButtonElement>("send").disabled=disabled || action.value==="relay" && (!source.value || !to.value);
    const failed=Object.values(s.jobs).filter(j=>j.actor===who && j.status==="failed");
    el("failed").textContent=failed.length ? failed.map(j=>j.task+" · "+j.error).join("，") : "";
    el<HTMLButtonElement>("retry").hidden=!failed.length;
    el<HTMLButtonElement>("retry").disabled=!runner || disabled;
  }
  for(const x of [actor,action,days]) x.addEventListener("change",()=>render(true));
  el("apply").onclick=()=>useWorld(()=>{
    let raw: unknown;
    try {raw=JSON.parse(el<HTMLTextAreaElement>("config").value);} catch {throw new Error("模型配置需要有效 JSON。");}
    const config=readModelConfig(raw);
    const settings=tasks.map(t=>settingsFor(config,t));
    if(settings.some(p=>p.provider==="deepseek"))
      throw new Error("官方 Flash 凭证由 Node 环境适配器读取。本页可连接由你配置的兼容网关。");
    runner?.close(); runner=null; modelConfig=config; external=settings.some(p=>p.provider!=="mock"); render(true);
  });
  service.onclick=()=>useWorld(()=>{
    if(runner) {runner.close();runner=null;}
    else {runner=new InteractionRunner(current(),options,modelConfig,{mock:interactionMock,compatible:completionPort(()=>undefined)});
      runner.recoverInterrupted();void runner.run();}
    render(true);
  });
  el("send").onclick=()=>useWorld(()=>{
    let selected: Choice | null=null;
    if(action.value==="offer") selected={type:"offer",key:"read"};
    if(action.value==="relay") selected={type:"relay",to:to.value,observation:source.value};
    const engine=current(), id="talk-"+engine.historySize;
    command(engine,BEGIN,{id,actor:actor.value,input:input.value,choice:selected});
    input.value=""; action.value=""; render(true);
  });
  el("retry").onclick=()=>useWorld(()=>{
    for(const j of Object.values(interactionView(current()).jobs)) if(j.actor===actor.value && j.status==="failed") runner?.retry(j.id);
    void runner?.run();
  });
  el("hour").onclick=()=>useWorld(()=>current().advanceVirtual(HOUR));
  el("day").onclick=()=>useWorld(()=>current().advanceVirtual(DAY_MS));
  return {bind,render,disable(value:boolean){disabled=value;
    root.querySelectorAll("button").forEach(btn=>{btn.disabled=value;});
    render(true);
  }};
}
