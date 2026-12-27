import { enrolled,records } from "../interaction/school-days.ts";
import { DAY_MS } from "../core/clock.ts";
import { NOTE,log as mindLog,type Entry as MindEntry } from "../interaction/mind/types.ts";
import { mindRunner } from "../adapters/mind-runner.ts";
import { pairRunner } from "../adapters/pair-runner.ts";
import { MINUTE } from "../life/types.ts";
import { protectModelTrace } from "../adapters/model-trace-boundary.ts";
import type { TraceRedactor } from "../adapters/model-trace-boundary.ts";
import type { ModelDiagnostics } from "../model/diagnostics.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { InteractionRunner } from "../adapters/interaction-runner.ts";
import type { WorkScope } from "../adapters/interaction-runner.ts";
import { advanceByDay } from "../adapters/offline-simulation.ts";
import { addTime, integer } from "../core/json.ts";
import { mioWorldConfig } from "../content/asakura-mio.ts";
import { WishService } from "../divine/wishes.ts";
import type { WishModel } from "../divine/wishes.ts";
import { startInteractionWorld, command } from "../interaction/runtime.ts";
import { interactionView, BEGIN } from "../interaction/state.ts";
import { contactReady, eligible } from "../interaction/work.ts";
import type { Job,Sent } from "../interaction/types.ts";
import { mayRevise,revisions } from "../interaction/delivery.ts";
import { interactionMock } from "../model/interaction-mock.ts";
import { townInteractionMock, townProgramDiary } from "../model/town-mock.ts";
import { exactLabIntent, mockWishPlanner } from "../model/wish-mock.ts";
import { exactTownIntent, supportIdea, supportPlan } from "../content/town/interventions.ts";
import type { WishFrame } from "../divine/wish-contract.ts";
import { canonical } from "../divine/protocol.ts";
import { flashSettings, mockSettings } from "../model/tasks.ts";
import type { TaskPort } from "../model/tasks.ts";
import type { HistoryRoute } from "../model/context-budget.ts";
import type { IntentionTrialPort } from "../adapters/r-series-intention-turn.ts";
import type { SemanticTrialPort } from "../adapters/semantic-recall.ts";

type VoiceRoute="mind"|"service";
declare const __SHOUJO_DESKTOP__:boolean;
export const voiceBlocked={
  connect:"已断开连接，请重新连接。",express:"澪的回应已关闭",asleep:"澪睡着了，醒来再试。",occupied:"澪正在忙，等她有空再试。",busy:"上一句还在处理，请稍后再试。"
};
export type PlayerIntentionFixture=Readonly<{ service:TaskPort; port:IntentionTrialPort; semantic?:SemanticTrialPort; review?:true }>;

export function openMioSession(snapshot?: EngineSnapshot) {
  const definition = createDivineInteraction(mioWorldConfig());
  const { registry, restore } = definition;
  const engine = snapshot ? restore(snapshot) : startInteractionWorld(registry,
    { seed: 19, startMs: Date.UTC(2026, 11, 7, 12) });
  return bindMioSession(engine, definition);
}

export function bindMioSession(engine: SimulationEngine, { config, options, bridge }: ReturnType<typeof createDivineInteraction>,
  trial?:PlayerIntentionFixture, diagnostics?:ModelDiagnostics, holdGeneration?:()=>()=>void) {
  const town = typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__ || !!config.life.economy;
  const pairs=pairRunner(engine,options,holdGeneration);
  const canEnablePairs=!!options.schoolPair?.supports(engine.attribute.bind(engine));

  let runner: InteractionRunner | undefined;
  let dayRunner: InteractionRunner | undefined;
  let ordinaryPort: TaskPort | undefined;
  type OrdinaryLink={
    verify:(at:number)=>Promise<void>;
    voice?:(at:number)=>boolean;
    talk:(at:number)=>"off"|"outside"|"allowed";
    oracle?:{label:string; issue?:string; bind?:(report:(reason:string)=>void)=>WishModel}|undefined;
  };
  let ordinaryLink:OrdinaryLink|undefined;
  let historyRoute:HistoryRoute|undefined;
  let ordinaryRedactor:TraceRedactor|undefined, wishRedactor:TraceRedactor|undefined;
  const trace=diagnostics?(info:Parameters<typeof diagnostics.begin>[0])=>{
    if(!diagnostics.enabled)return;
    return protectModelTrace(diagnostics.begin,info,value=>{
      value=ordinaryRedactor?.(value)??value;
      return wishRedactor?.(value)??value;
    });
  }:undefined;
  const mind=mindRunner(engine,config.life,options,canEnablePairs&&!trial,holdGeneration,trace);
  let onlineStory = false;
  let deferredThrough = -1;
  let interruptedMidnight:number|undefined;
  const deferredAutonomy=new Set<string>();
  let advancing = false;
  let jump:AbortController|undefined;
  let checkedAt=-1;
  const lifetime = new AbortController();
  const foreground={active:()=>!engine.paused&&!advancing,isDeferred:(job:Job)=>deferredAutonomy.has(job.id)};
  function deferAutonomy(){
    if(!trial?.review)return;
    deferredAutonomy.clear();
    const s=interactionView(engine);
    for(const j of Object.values(s.jobs))
      if((j.task==="reflection"||j.task==="planning"||j.task==="express"&&s.turns[j.owner]?.input===null)&&
        j.status!=="done"&&j.status!=="expired")deferredAutonomy.add(j.id);
  }
  const isDaily = (j: Job) => j.task === "story" || j.task === "daily";
  // Never infer the original recipient from today's connection. Before dispatch
  // the queue owns the line; after an immediate attempt its mind note owns it.
  let routeRevision=-1;
  const routes=new Map<string,VoiceRoute>();
  function voiceRoute(owner:string){
    if(routes.has(owner))return routes.get(owner);
    if(routeRevision!==engine.historySize){
      routes.clear();
      const s=interactionView(engine);
      for(const t of Object.values(s.turns)){
        if(t.sent?.service)routes.set(t.id,"service");
        if(s.jobs["u-"+t.id]?.mindLines)routes.set(t.id,"mind");
      }
      for(const e of mindLog(engine))
        if(e.kind==="turn"&&e.owner&&e.cue.scene==="voice")routes.set(e.owner,"mind");
      routeRevision=engine.historySize;
    }
    return routes.get(owner);
  }
  function voiceIssue(route?:VoiceRoute,retrying=false) {
    if(route==="mind"&&!mind.active||route==="service"&&(!ordinaryPort||mind.active))return "connect";
    if(mind.active&&ordinaryLink?.voice?.(engine.nowMs)===false)return "express";
    if(mind.active&&mind.sleeping)return "asleep";
    if(mind.speaking)return "busy";
    if(retrying&&route==="mind"&&mind.occupied)return "occupied";
  }
  function legacy(j:Job){
    if(j.task!=="understand"&&j.task!=="express")return true;
    if(j.mindLines)return false;
    if(j.status==="done"||j.status==="expired")return true;
    const route=voiceRoute(j.owner);
    return !route||route==="service"&&!!ordinaryPort&&!mind.active;
  }
  const liveWork: WorkScope = {contact:true, accepts:j => legacy(j)&&(!isDaily(j) || j.created > deferredThrough)};
  function idle() { runner?.close(); runner = undefined; }
  function ordinary(port?: TaskPort, story = false, history?:HistoryRoute, redact?:TraceRedactor, link?:OrdinaryLink) {
    if (lifetime.signal.aborted) throw Error("这一局已关闭。");
    if (options.rSeriesIntents && port) throw Error("本邀约试验还未开放联网调用。");
    if(sharingWish)wish();
    runner?.cancelGeneration();runner=undefined;dayRunner?.cancelGeneration();
    pairs.stop();
    mind.connect(port,link?.voice);
    checkedAt=-1;
    ordinaryPort = port;
    ordinaryLink=port?link:undefined;
    ordinaryRedactor = port?redact:undefined;
    historyRoute = port&&(options.rSeriesContext||options.voiceBook) ? history : undefined;
    onlineStory = story;
  }
  function enablePairs(){
    if(!ordinaryPort)throw Error("请先连接交流模型。");
    if(mind.active)mind.enable();else pairs.enable(ordinaryPort);
    checkedAt=-1;
  }
  const schoolLife={
    get enrolled(){return canEnablePairs&&enrolled(engine);},
    get active(){return mind.active?mind.schoolActive:pairs.active;},
    get talk(){return ordinaryLink?.talk(engine.nowMs)??"allowed";},
    // Called from the same serialized player transaction as connect/disconnect.
    // An opt-out stops new decisions; never erase past conversations or plans.
    async setActive(on:boolean){
      if(!on){mind.stopSchool();pairs.stop();return;}
      if(!canEnablePairs||!ordinaryPort)throw Error("请先连接交流模型。");
      const port=ordinaryPort;
      await ordinaryLink?.verify(engine.nowMs);
      if(lifetime.signal.aborted||port!==ordinaryPort)throw Error("连接已变更，请重新确认。");
      enablePairs();
    },
    decisions(){
      // Only count adopted face-to-face decisions, including an intentional
      // silence. Failed calls, tool reads and delivery records are not turns.
      const counts=new Map<string,number>(),now=engine.nowMs;
      if(!mind.aoniwa){
        for(const row of records(engine)){
          if(row.at>=now-now%DAY_MS&&row.thought&&(row.peers.length||row.reply||row.why==="listen"))
            counts.set(row.actor,(counts.get(row.actor)??0)+1);
        }
        return counts;
      }
      for(const h of engine.historyBetween(now-now%DAY_MS,now,new Set([NOTE]))){
        const t=h.payload as MindEntry;
        if(t.kind==="turn"&&t.cue.scene==="peer"&&t.result)counts.set(t.actor,(counts.get(t.actor)??0)+1);
      }
      return counts;
    },
  };
  function worker(scope: WorkScope, concurrency = 2, localDiary = false) {
    const clockedScope={...scope,...mind.active?{contact:false}:{},...holdGeneration?{holdGeneration}:{}};
    const tracedScope:WorkScope=trace?{...clockedScope,beginDiagnostic:trace}:clockedScope;
    if (lifetime.signal.aborted) throw Error("这一局已关闭。");
    const port = localDiary||mind.active ? undefined : ordinaryPort;
    const fixture:TaskPort = town ? {respond(r){
      if(r.task==="daily"&&(mind.active||localDiary))return townProgramDiary.respond(r);
      return townInteractionMock.respond(r);
    }} : interactionMock;
    if(trial&&!localDiary) {
      const mock:TaskPort={respond:r=>r.task==="understand"||r.task==="express"||Array.isArray(r.data.reflectionOptions)||Array.isArray(r.data.planningOptions)?
        trial.service.respond(r):fixture.respond(r)};
      return new InteractionRunner(engine,options,{defaults:{...mockSettings,inputBudget:64_000,timeoutMs:45_000}},
        {mock},1,trial.review?{...tracedScope,foreground}:tracedScope,trial.port,trial.semantic);
    }
    // Older local diaries fit the legacy prompt limit. The explicitly
    // isolated persona fixture carries its full dossier even in program mode.
    const defaults = port ? { ...flashSettings, timeoutMs: 45_000 } :
      trial&&localDiary ? {...mockSettings,inputBudget:64_000} : mockSettings;
    return new InteractionRunner(engine, options, { defaults, tasks: { story: onlineStory ? {maxOutput:1536} : mockSettings,
      ...(port?.voiceAssociations&&options.voiceBook?{understand:{inputBudget:48_000,maxOutput:1536}}:{}),
      ...(options.voiceBook?{express:{inputBudget:64_000},...(options.schoolPair&&enrolled(engine)?{daily:{inputBudget:64_000}}:{})}:{}) },
      ...(port?.voiceAssociations&&options.voiceBook?{voiceAssociations:true}:{}),
      ...(port&&options.voiceBook?{voiceReviewBudget:{inputBudget:64_000,maxOutput:1536}}:{}),
      ...(port&&historyRoute?{historyRoute}:{}) },
      { mock: fixture, deepseek: port ?? fixture }, concurrency, tracedScope);
  }
  function work(scope = liveWork) {
    if (runner) return runner;
    runner = worker(scope);
    runner.recoverInterrupted();
    return runner;
  }
  const forDay = (j: Job, midnightMs: number) => isDaily(j) && j.created === midnightMs;
  function pendingDay(midnightMs: number) {
    return Object.values(interactionView(engine).jobs).some(j => forDay(j,midnightMs) &&
      (j.status === "ready" || j.status === "running" || j.error === "interrupted"));
  }
  async function localPages(midnight:number,actor?:string){
    const active=worker({contact:false,accepts:j=>j.task==="daily"&&j.created===midnight&&
      (actor===undefined||actor===j.actor)},1,true);
    dayRunner=active;
    try{await active.run();}
    finally{active.close();if(dayRunner===active)dayRunner=undefined;}
  }
  async function finishBoundary(){
    const midnight=interruptedMidnight;
    interruptedMidnight=undefined;
    if(midnight!==undefined&&!engine.ended)await localPages(midnight);
  }
  async function settleDay(midnightMs: number, route: "live" | "model" | "program", unavailable: Set<string>) {
    idle();
    if (engine.ended || lifetime.signal.aborted || !ordinaryPort && route === "model" || !pendingDay(midnightMs)) return;
    if(mind.active&&route!=="program")await mind.bedtime(midnightMs,actor=>localPages(midnightMs,actor));
    if(lifetime.signal.aborted)return;
    const scope: WorkScope = {contact:false, accepts:j => forDay(j,midnightMs) && !unavailable.has(j.task) &&
      (route === "program" ? j.task === "daily" : route === "live" || j.task !== "story" || onlineStory), unavailable:j => {unavailable.add(j.task);}};
    // Stable commit order also makes a restored boundary reproduce the uninterrupted history.
    const active = worker(scope,1,route === "program");
    dayRunner = active;
    try {
      active.recoverInterrupted(true);
      await active.run();
      if (unavailable.size) return "unavailable" as const;
    } finally {
      active.close();
      if (dayRunner === active) dayRunner = undefined;
    }
  }
  // The very same minute boundaries drive a foreground pulse and a deliberate
  // jump. A timer firing five seconds later, a save or a different step size
  // must not choose a different meeting. A decision stops the clock *before*
  // the caller goes async, including on the last minute of a jump.
  function stepLive(target:number){
    if(interruptedMidnight!==undefined)return true;
    while(!engine.ended&&!lifetime.signal.aborted){
      const now=engine.nowMs;
      if(now%MINUTE===0&&checkedAt!==now){
        if(now%DAY_MS===0&&now>deferredThrough&&pendingDay(now)||mind.ready())return true;
        checkedAt=now;
      }
      if(now>=target)return false;
      engine.advanceVirtual(Math.min(target-now,MINUTE-now%MINUTE));
    }
    return false;
  }
  async function decide(signal:AbortSignal){
    const now=engine.nowMs;
    checkedAt=now;
    if(now%DAY_MS===0&&now>deferredThrough&&pendingDay(now))
      await settleDay(now,"live",new Set());
    if(!signal.aborted&&!engine.ended&&mind.ready())await mind.drain();
  }
  function planner(port?: WishModel) {
    const contextual=!!config.formalPowers?.active(key=>engine.attribute(key));
    const exact = town ? (text:string)=>exactTownIntent(text,contextual) : exactLabIntent;
    const offline: WishModel = town ? { async respond({ prompt }) {
      const frame = JSON.parse(prompt) as WishFrame;
      const idea = supportIdea(frame.wish);
      const plan = exact(frame.wish) ?? (idea ? supportPlan(idea,engine.nowMs,"wish-"+engine.historySize) : undefined);
      if (!plan) return { text:'{"kind":"impossible"}' };
      const result = frame.phase === "verify" ? {kind: frame.candidate && canonical(frame.candidate)===canonical(plan) ? "match" : "mismatch"} :
        !frame.evidence.length ? {kind:"query",query:{topic:"validate",plan}} :
          (frame.evidence.at(-1)?.answer as {executable?:boolean})?.executable ? {kind:"plan",plan} : {kind:"impossible"};
      return {text:JSON.stringify(result)};
    } } : mockWishPlanner;
    return new WishService(engine, config, { port: port ?? offline, acceptExactMatch: true, timeoutMs: 45_000,
      ...mind.aoniwa?{repairs:0,querySteps:2,localExact:true}:{} },
      bridge.memories, exact, bridge.relations);
  }
  let wishes = planner(), externalWish=false, sharingWish=false;
  function wish(port?: WishModel, redact?:TraceRedactor) {
    wishes.replaceWorld(engine); wishes=planner(port);
    externalWish=!!port;sharingWish=false;wishRedactor=port?redact:undefined;
  }
  return { config, engine, ordinary, useHistoryCapacity:Boolean(options.rSeriesContext), useVoiceWindow:Boolean(options.voiceBook),
    localIntentionOnly:Boolean(options.rSeriesIntents),
    canEnablePairs,aoniwa:mind.aoniwa,appendLine:mind.append,get merging(){return mind.merging;},
    schoolAt:(at:number)=>canEnablePairs&&enrolled(engine,at),
    enablePairs,schoolLife,voiceRoute,voiceIssue,
    get pairProblem(){return mind.active?mind.problem:pairs.problem;},
    get living(){return mind.active;}, stepLive,
    async drain(){
      if(interruptedMidnight!==undefined)await finishBoundary();
      if(mind.active&&!engine.paused)await decide(lifetime.signal);
      else if(!mind.active&&!engine.paused)await pairs.drain();
      if(!engine.ended)await work().run();
    },
    idle, pendingDay,
    cancelGeneration() {
      jump?.abort();
      mind.cancel();pairs.stop();
      runner?.cancelGeneration(); runner=undefined;
      dayRunner?.cancelGeneration();
      wishes.replaceWorld(engine);
    },
    recoverAbandonedGeneration() {
      if (engine.ended || !Object.values(interactionView(engine).jobs).some(j=>j.status==="running"))return;
      const recover=worker({contact:false,accepts:()=>true});
      try {recover.recoverInterrupted();} finally {recover.close();}
    },
    settleOfflineDay: (midnightMs: number, unavailable = new Set<string>(), route: "model" | "program" = "model") => settleDay(midnightMs,route,unavailable),
    deferPastJobs(atMs: number) {
      deferredThrough = Math.max(deferredThrough,atMs);
      // A checkpoint can land between the calendar event and dispatch.
      // Do not reopen the online queue (including story and paid reviews).
      if(mind.aoniwa&&atMs%DAY_MS===0&&Object.values(interactionView(engine).jobs).some(
        j=>j.created===atMs&&j.task==="daily"&&j.status==="ready"))interruptedMidnight=atMs;
      deferAutonomy();
    },
    get advancing() { return advancing; },
    ready() {
      if (engine.ended) return false;
      const s = interactionView(engine);
      return interruptedMidnight!==undefined||!engine.paused&&(mind.active?mind.ready():pairs.ready()) || !mind.active&&Object.keys(s.intents).some(actor=>contactReady(s,options,actor,engine.nowMs)) ||
        Object.values(s.jobs).some(j => liveWork.accepts(j) && eligible(s,j,engine.nowMs));
    },
    wish,
    get sharingWish(){return sharingWish;},
    get wishOffer(){
      const source=ordinaryLink?.oracle;
      return source&&{label:source.label,issue:source.issue};
    },
    shareWish(report:(reason:string)=>void){
      const source=ordinaryLink?.oracle;
      if(externalWish)throw Error("神谕已有连接，请先断开。");
      if(engine.ended||config.wishAllowed&&!config.wishAllowed(id=>engine.attribute(id)))throw Error("神谕尚未觉醒。");
      if(!source?.bind||lifetime.signal.aborted)throw Error(source?.issue??"请先连接交流服务。");
      wish(source.bind(report),ordinaryRedactor);
      sharingWish=true;
      return source.label;
    },
    async submit(id: string, text: string) {
      if(lifetime.signal.aborted)return {status:"switched" as const};
      const release=externalWish?holdGeneration?.():undefined;
      try{return await wishes.submit(id,text);}finally{release?.();}
    },
    async say(text: string,pointedAt?:string,edit?:Pick<Sent,"replaces"|"paper">) {
      if (!text.trim()) throw new Error("请先输入想说的话。");
      if(edit?.replaces&&!mayRevise(interactionView(engine),edit.replaces))throw Error("原话已送达或正在处理。");
      const issue=voiceIssue(edit?.replaces?voiceRoute(edit.replaces):undefined);
      if(issue&&!(issue==="busy"&&!edit&&!pointedAt&&mind.merging))throw Error(voiceBlocked[issue]);
      if(mind.active)return mind.say(text,pointedAt,undefined,edit);
      const id = "talk-" + engine.historySize;
      const active = work();
      const sent:Sent|undefined=ordinaryPort?{...edit,service:true}:edit;
      command(engine, BEGIN, { id, actor: "lead", input: text, choice: null,...sent?{sent}:{},...(pointedAt?{pointedAt}:{}) });
      await active.run();
    },
    async advance(delta: number) {
      mind.cancel();
      const target = addTime(engine.nowMs,integer(delta,"推进时长"));
      advancing = true;
      idle();
      const stop=jump=new AbortController(),signal=AbortSignal.any([stop.signal,lifetime.signal]);
      try {
        if(interruptedMidnight!==undefined)await finishBoundary();
        if(signal.aborted)return;
        if(mind.active){
          engine.advanceVirtual(0);
          while(!signal.aborted&&stepLive(target))await decide(signal);
        }else{
          const unavailable=new Set<string>();
          const steps={signal,settleDay:(at:number)=>at>deferredThrough?settleDay(at,"live",unavailable):undefined};
          while(pairs.active&&engine.nowMs<target&&!engine.ended&&!signal.aborted){
            if(pairs.ready())await pairs.drain();
            await advanceByDay(engine,Math.min(target,engine.nowMs+MINUTE),steps);
          }
          if(pairs.active)await pairs.drain();
          else await advanceByDay(engine,target,steps);
        }
        deferAutonomy();
        if(!engine.ended&&!signal.aborted)await work().run();
      } finally { advancing = false; jump=undefined; }
    },
    supplementDiary:mind.supplementDiary,
    async retry(scope?: { kind: "conversation"; owner: string } | { kind: "diary" }) {
      const s=interactionView(engine),linked=revisions(s);
      if(scope?.kind==="conversation"){
        const turn=s.turns[scope.owner],route=voiceRoute(scope.owner);
        if(!turn||linked.get(scope.owner)==="pending"||linked.get(scope.owner)==="replaced")return;
        if(route){
          if(route==="mind"&&!mayRevise(s,scope.owner))return;
          const issue=voiceIssue(route,true);
          if(issue)throw Error(voiceBlocked[issue]);
          if(route==="mind")return mind.say(turn.input!,turn.pointedAt,scope.owner);
        }
      }
      idle();
      const active = work({
        contact: !scope,
        accepts: j => legacy(j)&&(!scope ? !linked.has(j.owner) : scope.kind === "diary" ? isDaily(j) :
          (j.task === "understand" || j.task === "express") && j.owner === scope.owner)
      });
      try{
        for (const job of Object.values(interactionView(engine).jobs)) if (job.status === "failed") active.retry(job.id);
        await active.run();
      }finally{if(runner===active)idle();}
    },
    close() {
      mind.cancel();pairs.stop();lifetime.abort(); idle(); dayRunner?.close(); wish();ordinaryLink=undefined;
      ordinaryRedactor=wishRedactor=undefined;
    }
  };
}
