import type { ProviderConnection } from "../adapters/provider-api.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import { bindMioSession } from "../app/mio-session.ts";
import { connectOfficial } from "../app/mio-connection.ts";
import type { Channel, TaskConnections, TaskModels } from "../app/mio-connection.ts";
import type { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { directPower, divineView, outcome, visibleLife } from "../divine/runtime.ts";
import { studyPower } from "../content/divine-lab.ts";
import { CATALOG, GRANT, SET_EXTENSIONS } from "../divine/protocol.ts";
import type { WishStatus } from "../divine/wishes.ts";
import type { Feedback } from "../observation/types.ts";
import { interactionView } from "../interaction/state.ts";
import type { Person } from "../life/types.ts";
import { supportPlan } from "../content/town/interventions.ts";
import type { Support } from "../content/town/interventions.ts";
import { townEnding } from "../content/town/simulation.ts";
import { storyView } from "../story/runtime.ts";

const wishes: Record<WishStatus,string> = { applied:"愿望已执行",registered:"机会已登记",impossible:"当前无法满足这个愿望",
  invalid:"方案未通过校验",conflict:"世界已变化，本次未执行",busy:"规划服务繁忙",switched:"存档已切换",timeout:"规划超时",unavailable:"规划服务未能完成请求" };
const errors = { invalid:"模型格式或引用未通过校验",timeout:"超时",unavailable:"服务不可用",interrupted:"上次处理已中断" };
const mode = (value: string) => value === "model" ? "真实模型" : "离线示例";

export function mioPlayer(engine: SimulationEngine, definition: ReturnType<typeof createDivineInteraction>,
  ordinaryChanged: (connected: boolean) => void = () => {}) {
  const session = bindMioSession(engine, definition);
  const formal = !!definition.config.life.economy;
  const models = { ordinary:"",wish:"" };
  const status = { ordinary:"离线示例",wish:"离线示例" };
  const request = () => "player-" + engine.historySize;
  const person = () => engine.attribute("life.person.lead") as Person;
  let journalRevision=-1, journalCache:ReturnType<typeof readJournal>|undefined;
  function journal() {
    if(!journalCache || journalRevision!==engine.historySize){journalCache=readJournal();journalRevision=engine.historySize;}
    return journalCache;
  }
  function readJournal() {
    const state = interactionView(engine);
    const turns = Object.values(state.turns).filter(t => t.actor === "lead");
    const pages = Object.values(state.pages).filter(p => p.actor === "lead");
    const jobs = Object.values(state.jobs);
    const jobsByOwner=new Map<string,typeof jobs>();
    for(const job of jobs) { const owned=jobsByOwner.get(job.owner);if(owned)owned.push(job);else jobsByOwner.set(job.owner,[job]); }
    const failed = jobs.filter(j => j.status === "failed" || j.status === "running");
    // The presentation receives public words only, never frames, recall rolls or internal receipts.
    const conversation = turns.map(t => {
      const related = jobsByOwner.get(t.id) ?? [];
      const error = related.find(j => j.error)?.error;
      return { id:t.id, at:t.at, input:t.input,
        reply:t.reply ? {text:t.reply.text, at:t.reply.at, source:mode(t.reply.mode)} : null,
        delivery:t.reply ? "" : error ? errors[error] + "，可以重试。" : related.some(j=>j.status==="expired") ?
          "这次没有收到回复。" : "已送达，等待澪回应。" };
    });
    const diaryEntries = pages.map(p=>({date:new Date(p.day * DAY_MS).toISOString().slice(0,10),
      text:p.result?.diary ?? "这一天的日记还没有写入。",source:p.result ? mode(p.result.mode) : "",complete:!!p.result}));
    const diaryPages = pages.map(p=>({date:new Date(p.day * DAY_MS).toISOString().slice(0,10),text:p.result ?
      p.result.diary + " 〔"+mode(p.result.mode)+"〕":"这一天的日记还没有写入。"}));
    return { thread:turns.map(t => [t.input && "你　" + t.input, t.reply ? "澪　" + t.reply.text + " 〔" + mode(t.reply.mode) + "〕" :
      (t.receipt?.disposition ?? "等待回应")].filter(Boolean).join("\n")).join("\n\n"),
      diary:pages.map(p => new Date(p.day * DAY_MS).toISOString().slice(0,10) + "　" + (p.result ? p.result.diary + " 〔" + mode(p.result.mode) + "〕" : "等待写入")).join("\n\n"),
      diaryPages, conversation, diaryEntries,
      jobs:jobs.filter(j => ["waiting","ready","running","failed"].includes(j.status)).map(j => j.task + " · " +
        (j.error ? errors[j.error] : j.status === "waiting" ? "等待回复时机" : j.status === "running" ? "进行中或上次中断" : "待处理")).join("\n"),
      retry:failed.length > 0 || jobs.some(j => j.status === "ready") };
  }
  return { formal, models,status,journal,close:session.close,idle:session.idle,drain:session.drain,retry:session.retry,advance:session.advance,
    pendingDay:session.pendingDay, settleOfflineDay:session.settleOfflineDay, deferOfflineThrough:session.deferOfflineThrough,
    interruptOffline:session.interruptOffline,
    get advancing() {return session.advancing;},
    ending:()=>formal ? townEnding(engine) : null,
    moments(){
      if (!formal) return [];
      const s=interactionView(engine);
      const known=definition.options.claims;
      return storyView(engine).observations.filter(o=>o.observer==="lead" && o.at>=s.since && Object.hasOwn(known,o.tag))
        .slice(-18).map(o=>({at:o.at,text:known[o.tag]!}));
    },
    ready:session.ready,
    life() { return (engine.attribute(CATALOG) as unknown[]).length ? visibleLife(engine,definition.config) : definition.config.life; },
    async connect(channel:Channel,model:string,key:string,taskModels?:TaskModels, provider?:ProviderConnection, taskConnections?:TaskConnections) {
      if (models[channel]) throw new Error("请先断开当前连接");
      status[channel] = "正在验证模型服务…";
      try {
        await connectOfficial(session,channel,model,key,reason => { status[channel] = "请求失败 · " + reason; },taskModels,provider,taskConnections);
        models[channel] = model || "按任务配置"; status[channel] = "真实模型已连接 · " + models[channel];
        if (channel === "ordinary") ordinaryChanged(true);
      } catch (error) {
        status[channel] = "连接失败，仍为离线示例 · " + (error instanceof Error ? error.message : "服务不可用");
        throw error;
      }
    },
    disconnect(channel:Channel) {
      if (channel === "ordinary") session.ordinary(); else session.wish();
      models[channel] = ""; status[channel] = "离线示例";
      if (channel === "ordinary") ordinaryChanged(false);
    },
    async say(text:string):Promise<Feedback> {
      const id = "talk-" + engine.historySize;
      await session.say(text);
      const state = interactionView(engine), t = state.turns[id];
      if (t?.reply) return { speaker:"少女", text:t.reply.text + " 〔" + mode(t.reply.mode) + "〕", accepted:true };
      const failed = Object.values(state.jobs).find(j=>j.owner===id && j.error);
      if (failed?.error) return {speaker:"观察",text:errors[failed.error] + "。可在交流记录中重试。",accepted:true};
      return {speaker:"观察",text:t?.receipt?.disposition ?? "已送达，等待澪回应。",accepted:true};
    },
    powers() {
      const s = divineView(engine);
      const last = Object.entries(s.receipts).filter(([,r])=>r.source==="wish").at(-1);
      const result = last && outcome(engine,last[0]);
      const help = Object.keys(s.receipts).filter(id=>id.startsWith("help-")).at(-1);
      const helpResult=help && outcome(engine,help);
      const lastSupport = helpResult === "fulfilled" ? "最近登记的机会已经发生。" :
        helpResult === "failed" ? "最近登记的机会没能成行。" : helpResult === "pending" ? "最近登记的机会还在等待。" : "";
      return { coins:person().resources[formal?"cny":"coins"], rain:s.powers.includes("weather"), grantCoins:s.powers.includes("resource"), opportunity:s.powers.includes("chain.create"),
        extensions:s.extensionsEnabled === true, studyGranted:s.powers.includes(studyPower), knowledge:person().attributes.knowledge,
        lastSupport,last:result === "pending" ? "最近愿望仍在发展。" : result === "fulfilled" ? "最近愿望已实现。" : result === "failed" ? "最近机会已结束。" : "" };
    },
    extensions(enabled:boolean) { engine.runBehavior(SET_EXTENSIONS,enabled); },
    study() { directPower(engine, request(), { operations:[{op:studyPower,delta:1}] }); },
    grant(stage:string) { engine.runBehavior(GRANT,stage); },
    support(key:Support) {
      const id="help-"+key+"-"+engine.historySize;
      directPower(engine,id,supportPlan(key,engine.nowMs,id));
      engine.advanceVirtual(0);
      return "机会已登记。澪会自己决定要不要去，结果会留在生活足迹里。";
    },
    direct(power:"rain"|"coins") {
      if (power === "rain" && person().active.some(run=>run.route)) throw new Error("澪正在路上，请在她到达后选择所在地点。");
      const op = power === "rain" ? {op:"weather",place:person().place,weather:"rain"} as const :
        {op:"resource",actor:"lead",key:formal?"cny":"coins",delta:formal?60:2} as const;
      directPower(engine,request(),{operations:[op]});
      engine.advanceVirtual(0);
      return power === "rain" ? "澪所在地点下起了阵雨。" : formal ? "60 元已到账。" : "两枚硬币已到账。";
    },
    async wish(text:string) { return (models.wish ? "真实模型" : "离线示例") + " · " + wishes[(await session.submit(request(),text)).status]; }
  };
}
