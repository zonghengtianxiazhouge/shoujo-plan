import { createModelDiagnostics } from "../model/diagnostics.ts";
import type { ModelCredential, RememberVerifiedModel } from "../adapters/model-profile.ts";
import type { ProviderConnection } from "../adapters/provider-api.ts";
import { SimulationAdvanceError } from "../core/engine.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import { revisions } from "../interaction/delivery.ts";
import { heardDialogue } from "../interaction/recent-dialogue.ts";
import { experiences } from "../content/town/experiences.ts";
import { bindMioSession,voiceBlocked } from "../app/mio-session.ts";
import type { PlayerIntentionFixture } from "../app/mio-session.ts";
import { connectOfficial } from "../app/mio-connection.ts";
import type { Channel, TaskConnections, TaskModels, TownConnection } from "../app/mio-connection.ts";
import type { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { directPower, divineView, outcome, visibleLife } from "../divine/runtime.ts";
import { studyPower } from "../content/divine-lab.ts";
import { CATALOG, GRANT, SET_EXTENSIONS } from "../divine/protocol.ts";
import type { WishStatus } from "../divine/wishes.ts";
import type { Feedback } from "../observation/types.ts";
import { interactionView } from "../interaction/state.ts";
import { log as mindLog } from "../interaction/mind/types.ts";
import { diarySupplements } from "../interaction/mind/diary.ts";
import { gestureOf, liveTrial, liveOffer, trialWindow } from "../interaction/voice-book.ts";
import { offerWindow } from "../interaction/voice-scenes.ts";
import { sharedSide, voiceReading } from "./voice-reader.ts";
import type { Job, Sent, Turn } from "../interaction/types.ts";
import { storyView } from "../story/runtime.ts";
import type { Chain } from "../story/types.ts";
import type { Environment, Person } from "../life/types.ts";
import { supportPlan } from "../content/town/interventions.ts";
import type { Support } from "../content/town/interventions.ts";
import { townEnding } from "../content/town/simulation.ts";
import { powerEdition } from "../content/town/power-rules.ts";
import { location } from "../life/places.ts";
import { townChronicle } from "./town-chronicle.ts";
import { outsideConversationNotice } from "../model/speech-scope.ts";
import { offlineDisplayLine } from "./offline-dialogue-copy.ts";

const legacyWishes: Record<WishStatus,string> = { applied:"愿望已执行",registered:"机会已登记",impossible:"当前无法满足这个愿望",
  invalid:"方案未通过校验",conflict:"世界已变化，本次未执行",busy:"规划服务繁忙",switched:"存档已切换",timeout:"规划超时",unavailable:"规划服务未能完成请求" };
export const oracleLabels: Readonly<Record<WishStatus,string>> = {
  applied:"神谕已生效",registered:"契机已创造",impossible:"神谕未能生效",
  invalid:"神谕未能生效",conflict:"当下安排已有变化，神谕未能生效",
  busy:"服务繁忙，请重试",switched:"已切换存档，本次神谕未生效",
  timeout:"处理超时，请重试",unavailable:"服务暂不可用，请重试",
};

export function conversationDelivery(turn: Pick<Turn,"reply"|"receipt"|"silence"|"sent">, jobs: readonly Job[],pause?:string) {
  if (turn.reply) {
    const noted=turn.reply.takeIdea&&turn.receipt?.scene?.idea==="memo";
    return {text:turn.sent?.paper?(noted?"已记下便签":"没留下便签"):"",retry:false};
  }
  if (turn.silence) return {text:pause??"澪没有开口。",retry:false};
  if (turn.receipt?.scope==="outside"&&turn.receipt.disposition===outsideConversationNotice)
    return {text:outsideConversationNotice,retry:false};
  // An expired attempt may still retain evidence that the service failed. It was not a refusal.
  const failed = jobs.find(j => j.error !== null || j.status === "failed");
  if (failed) {
    const intentionError=failed.error && Object.hasOwn(intentNotices,failed.error) ? intentNotices[failed.error as keyof typeof intentNotices] : null;
    const text = intentionError ?? (failed.task === "understand" ? "消息处理失败" : "回复生成失败");
    return {text,retry:intentionError===null && (failed.status === "failed" || failed.status === "running")};
  }
  if (jobs.some(j => j.status === "expired"))
    return {text:turn.receipt ? "澪没有回应" : "这条消息未送达",retry:false};
  if (jobs.some(j => j.status === "waiting")) return {text:"等待澪有空",retry:false};
  return {text:turn.receipt ? "已送达" : "发送中…",retry:false};
}

export function opportunityOutcome(result: ReturnType<typeof outcome> | undefined, closed: readonly Chain[]) {
  if (result === "fulfilled") return "约好的事已经发生";
  if (result === "pending") return "契机尚未发生";
  if (result !== "failed") return "";
  const reasons = closed.flatMap(chain => chain.decision.reasons);
  if (reasons.some(reason => reason === "closed" || reason === "place-closed" || reason.endsWith(":closed") || reason.endsWith(":destination-closed") || reason.startsWith("place-closed:")))
    return "地点未开放，约定没有成行";
  if (reasons.includes("absent:lead")) return "澪没有赴约";
  // A failed appointment also covers other participants, a closed place, and no free time.
  // Don't call any of those a missed visit by Mio.
  return "约定没有成行";
}

type PlayerPower =
  | {kind:"weather";weather:"rain"|"clear"|"release"}
  | {kind:"gift";key:string;quantity:number}
  | {kind:"passage";place:string;closed:boolean;durationMinutes:number};

const intentNotices = { semantic_conflict:"回复与实际安排不符，没有送达。",semantic_unknown:"回复的含义未能确认，没有送达。",
  intention_infeasible:"这次没能排出可用时段。",intention_unwilling:"这次没有收到她的同意。",intention_stale:"情况已改变，这次没有发出回复。",
  intention_limit:"这轮核对已到上限，没有发出回复。",intention_budget:"本轮没有可用的试验额度，没有发出回复。",
  intention_storage:"没有确认写入，回复未发出。" };
const errors = { invalid:"模型格式或引用未通过校验",timeout:"超时",unavailable:"服务不可用",interrupted:"上次处理已中断",
  context_insufficient:"模型的上下文空间装不下这轮必需的内容",...intentNotices };
const mode = (value: string) => value === "model" ? "真实模型" : "离线示例";
export const conversationReply = (t:Pick<Turn,"reply">) => t.reply ?
  {text:t.reply.text,at:t.reply.at,source:t.reply.programVoice?"程序短答":mode(t.reply.mode)}:null;

export function mioPlayer(engine: SimulationEngine, definition: ReturnType<typeof createDivineInteraction>,
  ordinaryChanged: (connected: boolean) => void = () => {}, trial?:PlayerIntentionFixture, holdGeneration?:()=>()=>void) {
  const diagnostics=createModelDiagnostics();
  const session = bindMioSession(engine, definition, trial,diagnostics,holdGeneration);
  const formal = !!definition.config.life.economy;
  const models = { ordinary:"",wish:"" };
  const status = { ordinary:"离线示例",wish:"离线示例" };
  const request = () => "player-" + engine.historySize;
  const person = () => engine.attribute("life.person.lead") as Person;
  const modern = () => formal && powerEdition(id=>engine.attribute(id));
  const powerFeedback = (text:string,accepted=true):Feedback=>({speaker:"观察",text,accepted});
  function pauses(){
    const hints=new Map<string,string>();
    if(session.aoniwa)for(const e of mindLog(engine)){
      if(e.kind==="turn"&&e.owner&&e.pause)hints.set(e.owner,e.pause==="glance"?"她瞥了眼四周，没有出声。":"她停顿了一下，没有出声。");
    }
    return hints;
  }
  function disabledMessages(){
    const ids=new Set<string>();
    if(session.aoniwa)for(const e of mindLog(engine))if(e.kind==="turn"&&e.owner){
      if(e.error==="disabled")ids.add(e.owner);else ids.delete(e.owner);
    }
    return ids;
  }
  const disabledMessage="当前设置未启用澪的表达，这条消息未送达。";
  function powerOptions() {
    const life=definition.config.life;
    const p=person(), here=location(p);
    const rules=definition.config.formalPowers?.passage;
    const options=life.economy;
    const giftKeys=options ? [options.currency,...Object.keys(options.items)] : [];
    return { weatherTarget:here===null ? null : life.places[here]?.label ?? null,
      manualWeather:here!==null&&!!(engine.attribute("life.environment") as Environment).weatherOverrides?.[here],
      gifts:giftKeys.filter(key=>Object.hasOwn(life.inventoryCaps,key)).map(id=>({
        id,label:id===options?.currency ? "人民币" : options!.items[id]!.label,
        max:Math.max(0,life.inventoryCaps[id]!-(p.resources[id]??0)),
      })),
      places:(rules?.places??[]).map(id=>({id,label:life.places[id]!.label})),durations:[...(rules?.durations??[])],
    };
  }
  function performPower(input:PlayerPower):Feedback {
    if (!modern()) return powerFeedback("这局仍使用原有权能。",false);
    const life=definition.config.life;
    const here=location(person());
    if (input.kind==="weather" && here===null) return powerFeedback("澪正在路上，请等她到达。",false);
    const op=input.kind==="weather" ? {op:"weather.override",place:here!,weather:input.weather} :
      input.kind==="gift" ? {op:"gift",actor:"lead",key:input.key,quantity:input.quantity} :
      {op:"passage",place:input.place,closed:input.closed,durationMinutes:input.durationMinutes};
    directPower(engine,request(),{operations:[op]});
    engine.advanceVirtual(0);
    if (input.kind==="weather") return powerFeedback(input.weather==="release" ?
      "已解除这里的人工天气，原有天气规则继续生效。" :
      input.weather==="rain" ? "澪所在地点下起了阵雨。" : "澪所在地点已经放晴。");
    if (input.kind==="gift") return powerFeedback(input.key===life.economy?.currency ?
      `${input.quantity} 元已到账。` : `已赠予${life.economy?.items[input.key]?.label??"物品"}，数量 ${input.quantity}。`);
    return powerFeedback(`${life.places[input.place]!.label}已临时${input.closed?"关闭":"开放"}，有效期 ${input.durationMinutes} 分钟。`);
  }
  function displayReply(turn:Turn) {
    const reply=conversationReply(turn);
    return reply&&formal?{...reply,text:offlineDisplayLine(turn.input,turn.reply!)}:reply;
  }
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
    const linked=revisions(state);
    const failed = jobs.filter(j => (j.status === "failed" || j.status === "running") &&
      linked.get(j.owner)!=="replaced"&&linked.get(j.owner)!=="pending");
    // The presentation receives public words only, never frames, recall rolls or internal receipts.
    const book=definition.options.voiceBook;
    const p=book&&person();
    const pending=book&&p&&liveTrial(state,book,p,engine.nowMs);
    const invited=book&&p&&liveOffer(state,book,p,engine.nowMs);
    const disabled=failed.length?disabledMessages():new Set<string>();
    const silent=turns.some(t=>t.silence)?pauses():new Map<string,string>();
    const conversation = turns.map(t => {
      const related = jobsByOwner.get(t.id) ?? [];
      const legacyError = related.find(j => j.error)?.error;
      const revision=linked.get(t.id);
      const queued=related.some(j=>j.mindLines&&(j.status==="waiting"||j.status==="ready"));
      const delivery = revision==="replaced"?{text:"未送达 · 已替换",retry:false}:
        revision==="pending"?{text:"未送达 · 等待改发",retry:false}:
        queued?{text:"等待澪有空",retry:false}:conversationDelivery(t,related,silent.get(t.id));
      const pick=t.encounter?.pick, at=t.reply?.at??t.silence?.at;
      const gesture=pick?.game==="duel"&&pick.answer!=="pass"?pick.hers:gestureOf(t.reaction?.move);
      const offer=invited===t&&t.reaction?.offer, card=offer&&book?.games[offer];
      return { id:t.id, at:t.at, input:t.input,...sharedSide(t),
        ...t.pointedAt?{pointedAt:t.pointedAt,paper:t.sent?.paper}:{},
        ...delivery.retry||queued?{route:session.voiceRoute(t.id),queued}:{},
        ...t.input&&!t.receipt&&delivery.retry?{undelivered:disabled.has(t.id)?disabledMessage:
          legacyError?errors[legacyError]:delivery.text}:{},
        ...silent.has(t.id)&&t.silence?{pauseAt:t.silence.at}:{},
        ...(t.reaction?.show&&at!==undefined?{shownAt:at}:{}),
        ...(gesture&&at!==undefined?{motion:{gesture,at,silent:!!t.silence}}:{}),
        ...(pending===t?{until:t.reply!.at+trialWindow}:{}),
        ...(card?{until:t.reply!.at+offerWindow,invitation:{game:offer,title:card.title,
          options:card.options.map(({label,words})=>({label,words}))}}:{}),
        reply:displayReply(t),
        delivery:revision==="replaced"||revision==="pending"?delivery.text:disabled.has(t.id)&&!t.receipt?disabledMessage:formal ? delivery.text : t.reply ? "" : legacyError ? errors[legacyError] + "，可以重试。" : related.some(j=>j.status==="expired") ?
          "这次没有收到回复。" : "已送达，等待澪回应。", retry:delivery.retry };
    });
    const supplements=diarySupplements(engine);
    const diaryEntries = pages.map(p=>{
      const copy=supplements.get(p.day);
      return {date:new Date(p.day * DAY_MS).toISOString().slice(0,10),
        text:copy?.text??p.result?.diary??(formal?"尚无日记":"这一天的日记还没有写入。"),
        source:copy?.text?"补写":p.result?mode(p.result.mode):"",complete:!!p.result,
        ...copy&&!copy.text&&p.result?.mode==="mock"?{supplementDay:p.day}:{}};
    });
    const diaryPages=diaryEntries.map(p=>({date:p.date,text:p.complete?p.text+" 〔"+p.source+"〕":"这一天的日记还没有写入。"}));
    return { thread:turns.map(t => [t.input && "你　" + t.input, t.reply ? "澪　" + displayReply(t)!.text + " 〔" + conversationReply(t)!.source + "〕" :
      (silent.get(t.id)??t.receipt?.disposition ?? "等待回应")].filter(Boolean).join("\n")).join("\n\n"),
      diary:diaryPages.map((p,i)=>p.date+"　"+(diaryEntries[i]!.complete?p.text:"等待写入")).join("\n\n"),
      diaryPages, conversation, diaryEntries,heardPlayer:turns.some(t=>!!heardDialogue(t,engine.nowMs)),
      jobs:jobs.filter(j => ["waiting","ready","running","failed"].includes(j.status)).map(j => j.task + " · " +
        (j.error ? errors[j.error] : j.status === "waiting" ? "等待回复时机" : j.status === "running" ? "进行中或上次中断" : "待处理")).join("\n"),
      retry:failed.length > 0 || jobs.some(j => j.status === "ready"),
      diaryRetry:jobs.some(j => (j.task === "daily" || j.task === "story") && ["ready","failed","running"].includes(j.status)) };
  }
  function connected(channel:Channel,model:string){
    models[channel]=model||"按任务配置";
    status[channel]="真实模型已连接 · "+models[channel];
  }
  function disconnected(channel:Channel){
    models[channel]="";status[channel]="离线示例";
  }
  return { formal, models,status,journal,diagnostics,cancelGeneration:session.cancelGeneration,
    get wishOffer(){return session.wishOffer;},
    get sharingWish(){return session.sharingWish;},
    shareWish(){
      if(models.wish)throw Error("神谕已有连接，请先断开。");
      const label=session.shareWish(reason=>{status.wish="请求失败 · "+reason;});
      models.wish=label;
      status.wish="本次沿用交流服务 · "+label;
    },
    canEnablePairs:session.canEnablePairs,appendLine:session.appendLine,get merging(){return session.merging;},
    schoolLife:session.schoolLife,aoniwa:session.aoniwa,
    get pairProblem(){return session.pairProblem;},
    voiceReading(){
      const b=definition.options.voiceBook;
      return diagnostics.enabled&&b?voiceReading(b,interactionView(engine),engine.nowMs):[];
    },
    currentTrial(){
      const t=journal().conversation.at(-1);
      return t?.until&&engine.nowMs<t.until&&!engine.ended?t:undefined;
    },
    recoverAbandonedGeneration:session.recoverAbandonedGeneration,close(){diagnostics.close();session.close();},idle:session.idle,drain:session.drain,retry:session.retry,advance:session.advance,
    voiceIssue:session.voiceIssue,
    subject(id:string){
      const line=experiences(storyView(engine),engine.nowMs).find(r=>r.fact.id===id)?.line;
      return {id,line:line||"原来那件事"};
    },
    retryConversation:(owner:string)=>session.retry({kind:"conversation",owner}),
    retryDiary:()=>session.retry({kind:"diary"}),
    supplementDiary:session.supplementDiary,
    get backgroundSocial(){return session.backgroundSocial;},
    pendingDay:session.pendingDay, settleOfflineDay:session.settleOfflineDay, deferOfflineThrough:session.deferOfflineThrough,
    interruptOffline:session.interruptOffline,
    get advancing() {return session.advancing;},
    ending:()=>formal ? townEnding(engine) : null,
    moments(){
      if (!formal) return [];
      const reader=townChronicle(engine,definition.config.life);
      return reader.between(Math.max(reader.from,engine.nowMs-DAY_MS),engine.nowMs)
        .filter(e=>e.id==="life.experience").slice(-18).map(e=>({at:e.atMs,text:String(e.payload)}));
    },
    ready:session.ready,
    life() { return (engine.attribute(CATALOG) as unknown[]).length ? visibleLife(engine,definition.config) : definition.config.life; },
    enterTown(connection:TownConnection){
      if(models.ordinary)throw Error("请先断开当前连接");
      connection.attach(session,reason=>{status.ordinary="请求失败 · "+reason;});
      connected("ordinary",connection.model);
    },
    async connect(channel:Channel,model:string,key:ModelCredential,taskModels?:TaskModels, provider?:ProviderConnection, taskConnections?:TaskConnections,rememberVerified?:RememberVerifiedModel,beginSchool=false) {
      if (models[channel]) throw new Error("请先断开当前连接");
      status[channel] = "正在验证模型服务…";
      try {
        const capacity=await connectOfficial(session,channel,model,key,reason => { status[channel] = "请求失败 · " + reason; },taskModels,provider,taskConnections,rememberVerified,beginSchool);
        connected(channel,model);
        if(capacity?.contextTokens===null) status[channel]+=" · 未查到上下文容量，按保守窗口发送";
        if (channel === "ordinary") ordinaryChanged(true);
      } catch (error) {
        status[channel] = "连接失败，仍为离线示例 · " + (error instanceof Error ? error.message : "服务不可用");
        throw error;
      }
    },
    disconnect(channel:Channel) {
      if(channel==="ordinary"&&session.sharingWish)disconnected("wish");
      if (channel === "ordinary") session.ordinary(); else session.wish();
      disconnected(channel);
      if (channel === "ordinary") ordinaryChanged(false);
    },
    async say(text:string,pointedAt?:string,edit?:Pick<Sent,"replaces"|"paper">):Promise<Feedback> {
      const id = "talk-" + engine.historySize;
      try { await session.say(text,pointedAt,edit); }
      catch (cause) {
        if (!formal || cause instanceof SimulationAdvanceError) throw cause;
        const state=interactionView(engine);
        if (!Object.hasOwn(state.turns,id)) {
          const issue=session.voiceIssue(edit?.replaces?session.voiceRoute(edit.replaces):undefined);
          return {speaker:"观察",text:issue?voiceBlocked[issue]:"发送失败，点击重试",accepted:false};
        }
        return {speaker:"观察",text:"消息处理失败",accepted:true};
      }
      const state = interactionView(engine), t = state.turns[id];
      if (formal) {
        if (!t) return {speaker:"观察",text:"发送失败，点击重试",accepted:false};
        if (t.reply) return {speaker:"少女",text:displayReply(t)!.text,accepted:true};
        if(!t.receipt&&disabledMessages().has(id))return {speaker:"观察",text:disabledMessage,accepted:true};
        return {speaker:"观察",text:conversationDelivery(t,Object.values(state.jobs).filter(j=>j.owner===id),t.silence?pauses().get(id):undefined).text,accepted:true};
      }
      if (t?.reply) return { speaker:"少女", text:t.reply.text + " 〔" + mode(t.reply.mode) + "〕", accepted:true };
      const failed = Object.values(state.jobs).find(j=>j.owner===id && j.error);
      if (failed?.error) return {speaker:"观察",text:errors[failed.error] + "。可在交流记录中重试。",accepted:true};
      return {speaker:"观察",text:t?.receipt?.disposition ?? "已送达，等待澪回应。",accepted:true};
    },
    powerOptions,performPower,
    powers() {
      const isModern=modern();
      const s = divineView(engine);
      const last = Object.entries(s.receipts).filter(([,r])=>r.source==="wish").at(-1);
      const result = last && outcome(engine,last[0]);
      const help = Object.keys(s.receipts).filter(id=>id.startsWith("help-")).at(-1);
      const helpResult=help && outcome(engine,help);
      const archive = formal && helpResult === "failed" ? storyView(engine).archive : {};
      const closed = help ? s.receipts[help]!.chains.flatMap(id => archive[id] ? [archive[id]!] : []) : [];
      const lastSupport = formal ? opportunityOutcome(helpResult || undefined,closed) : helpResult === "fulfilled" ? "最近登记的机会已经发生。" :
        helpResult === "failed" ? "最近登记的机会没能成行。" : helpResult === "pending" ? "最近登记的机会还在等待。" : "";
      return { coins:person().resources[formal?"cny":"coins"], rain:s.powers.includes("weather"), grantCoins:s.powers.includes("resource"), opportunity:s.powers.includes("chain.create"),
        modern:isModern, passage:isModern && s.powers.includes("passage"),
        oracle:isModern ? s.powers.includes("oracle") : undefined,
        extensions:s.extensionsEnabled === true, studyGranted:s.powers.includes(studyPower), knowledge:person().attributes.knowledge,
        lastSupport,last:formal ? result === "pending" ? "神谕尚未生效" :
          result === "fulfilled" || result === "applied" ? "神谕已生效" : result === "failed" ? "神谕未能生效" : "" :
          result === "pending" ? "最近愿望仍在发展。" : result === "fulfilled" ? "最近愿望已实现。" : result === "failed" ? "最近机会已结束。" : "" };
    },
    extensions(enabled:boolean) { engine.runBehavior(SET_EXTENSIONS,enabled); },
    study() { directPower(engine, request(), { operations:[{op:studyPower,delta:1}] }); },
    grant(stage:string) { engine.runBehavior(GRANT,stage); },
    support(key:Support) {
      const id="help-"+key+"-"+engine.historySize;
      directPower(engine,id,supportPlan(key,engine.nowMs,id));
      engine.advanceVirtual(0);
      if (formal) return "契机已创造";
      return "机会已登记。澪会自己决定要不要去，结果会留在生活足迹里。";
    },
    direct(power:"rain"|"coins") {
      if (modern()) return performPower(power==="rain" ? {kind:"weather",weather:"rain"} :
        {kind:"gift",key:"cny",quantity:60}).text;
      if (power === "rain" && person().active.some(run=>run.route)) {
        if (formal) return "澪正在路上，请等她到达。";
        throw new Error("澪正在路上，请在她到达后选择所在地点。");
      }
      const op = power === "rain" ? {op:"weather",place:person().place,weather:"rain"} as const :
        {op:"resource",actor:"lead",key:formal?"cny":"coins",delta:formal?60:2} as const;
      directPower(engine,request(),{operations:[op]});
      engine.advanceVirtual(0);
      return power === "rain" ? "澪所在地点下起了阵雨。" : formal ? "60 元已到账。" : "两枚硬币已到账。";
    },
    async wish(text:string,accepted?:()=>void) {
      if(session.sharingWish)status.wish="本次沿用交流服务 · "+models.wish;
      const result = (await session.submit(request(),text)).status;
      if(result==="applied"||result==="registered")accepted?.();
      if(result==="unavailable"&&session.sharingWish&&status.wish.startsWith("请求失败"))return status.wish;
      return formal ? oracleLabels[result] : (models.wish ? "真实模型" : "离线示例") + " · " + legacyWishes[result];
    }
  };
}
