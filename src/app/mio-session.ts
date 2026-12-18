import { loadPolicy,resolve,type afterOff } from "./model-policy.ts";
import { enrolled } from "../interaction/school-days.ts";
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
import type { Job } from "../interaction/types.ts";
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
  const town = !!config.life.economy;
  const pairs=pairRunner(engine,options,holdGeneration);
  const canEnablePairs=!!options.schoolPair?.supports(engine.attribute.bind(engine));
  let runner: InteractionRunner | undefined;
  let dayRunner: InteractionRunner | undefined;
  let ordinaryPort: TaskPort | undefined;
  let historyRoute:HistoryRoute|undefined;
  let ordinaryRedactor:TraceRedactor|undefined, wishRedactor:TraceRedactor|undefined;
  let onlineStory = false;
  let deferredThrough = -1;
  const deferredAutonomy=new Set<string>();
  let advancing = false;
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
  const liveWork: WorkScope = {contact:true, accepts:j => !isDaily(j) || j.created > deferredThrough};
  function idle() { runner?.close(); runner = undefined; }
  function ordinary(port?: TaskPort, story = false, history?:HistoryRoute, redact?:TraceRedactor) {
    if (lifetime.signal.aborted) throw Error("这一局已关闭。");
    if (options.rSeriesIntents && port) throw Error("本邀约试验还未开放联网调用。");
    runner?.cancelGeneration();runner=undefined;dayRunner?.cancelGeneration();
    pairs.stop();
    ordinaryPort = port;
    ordinaryRedactor = port?redact:undefined;
    historyRoute = port&&(options.rSeriesContext||options.voiceBook) ? history : undefined;
    onlineStory = story;
  }
  // A local preference can suppress optional work even with no live connection.
  // Only the resulting command/receipt enters replay, never the preference.
  function omit(kind:keyof typeof afterOff,actor=""){
    if(!town||trial||options.rSeriesIntents)return false;
    try{
      const rule=resolve(loadPolicy(),kind,actor).value;
      return !rule.enabled&&rule.fallback==="skip";
    }catch{return false;} // Unavailable preferences cannot stop ordinary offline life.
  }
  function worker(scope: WorkScope, concurrency = 2, localDiary = false) {
    const clockedScope={...scope,...holdGeneration?{holdGeneration}:{},skipInitiative:(actor:string)=>omit("initiative",actor)};
    const tracedScope:WorkScope=diagnostics?{...clockedScope,beginDiagnostic:info=>{
      if(!diagnostics.enabled)return;
      return protectModelTrace(diagnostics.begin,info,value=>{
        value=ordinaryRedactor?.(value)??value;
        return wishRedactor?.(value)??value;
      });
    }}:clockedScope;
    if (lifetime.signal.aborted) throw Error("这一局已关闭。");
    const port = localDiary ? undefined : ordinaryPort;
    const fixture:TaskPort = town ? {respond(r){
      if(r.task==="story"&&r.data.director&&omit("director"))
        return Promise.resolve({text:JSON.stringify({candidate:null,reason:"本次日结不追加候选"})});
      if(r.task==="daily"&&(localDiary||omit("daily",r.actor)))return townProgramDiary.respond(r);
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
  async function settleDay(midnightMs: number, route: "live" | "model" | "program", unavailable: Set<string>) {
    idle();
    if (engine.ended || lifetime.signal.aborted || !ordinaryPort && route === "model" || !pendingDay(midnightMs)) return;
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
  function planner(port?: WishModel) {
    const exact = town ? exactTownIntent : exactLabIntent;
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
    return new WishService(engine, config, { port: port ?? offline, acceptExactMatch: true, timeoutMs: 45_000 },
      bridge.memories, exact, bridge.relations);
  }
  let wishes = planner(), externalWish=false;
  return { config, engine, ordinary, useHistoryCapacity:Boolean(options.rSeriesContext), useVoiceWindow:Boolean(options.voiceBook),
    localIntentionOnly:Boolean(options.rSeriesIntents),
    canEnablePairs,
    schoolAt:(at:number)=>canEnablePairs&&enrolled(engine,at),
    enablePairs(){if(!ordinaryPort)throw Error("请先连接交流模型。");pairs.enable(ordinaryPort);},
    get pairProblem(){return pairs.problem;},
    async drain(){
      if(!engine.paused)await pairs.drain();
      if(!engine.ended)await work().run();
    },
    idle, pendingDay,
    cancelGeneration() {
      pairs.stop();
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
    interruptOffline() { dayRunner?.close(); },
    deferOfflineThrough(atMs: number) {
      deferredThrough = Math.max(deferredThrough,atMs);
      deferAutonomy();
    },
    get advancing() { return advancing; },
    ready() {
      if (engine.ended) return false;
      const s = interactionView(engine);
      return !engine.paused&&pairs.ready() || Object.keys(s.intents).some(actor=>contactReady(s,options,actor,engine.nowMs)) ||
        Object.values(s.jobs).some(j => liveWork.accepts(j) && eligible(s,j,engine.nowMs));
    },
    wish(port?: WishModel, redact?:TraceRedactor) {
      wishes.replaceWorld(engine); wishes=planner(port); externalWish=!!port; wishRedactor=port?redact:undefined;
    },
    async submit(id: string, text: string) {
      const release=externalWish?holdGeneration?.():undefined;
      try{return await wishes.submit(id,text);}finally{release?.();}
    },
    async say(text: string,pointedAt?:string) {
      if (!text.trim()) throw new Error("请先输入想说的话。");
      const id = "talk-" + engine.historySize;
      const active = work();
      command(engine, BEGIN, { id, actor: "lead", input: text, choice: null,...(pointedAt?{pointedAt}:{}) });
      await active.run();
    },
    async advance(delta: number) {
      const target = addTime(engine.nowMs,integer(delta,"推进时长"));
      advancing = true;
      idle();
      const unavailable = new Set<string>();
      try {
        // Only a foreground jump walks the same opportunities as the live clock.
        // Offline catch-up continues to use the ordinary day boundaries.
        const steps={signal:lifetime.signal,settleDay:(at:number)=>at>deferredThrough?settleDay(at,"live",unavailable):undefined};
        while(pairs.active&&engine.nowMs<target&&!engine.ended&&!lifetime.signal.aborted){
          if(pairs.ready())await pairs.drain();
          await advanceByDay(engine,Math.min(target,engine.nowMs+MINUTE),steps);
        }
        if(pairs.active)await pairs.drain();
        else await advanceByDay(engine,target,steps);
        deferAutonomy();
        if (!engine.ended && !lifetime.signal.aborted) await work().run();
      } finally { advancing = false; }
    },
    async retry(scope?: { kind: "conversation"; owner: string } | { kind: "diary" }) {
      idle();
      const active = work({
        contact: !scope,
        accepts: j => !scope || (scope.kind === "diary" ? isDaily(j) :
          (j.task === "understand" || j.task === "express") && j.owner === scope.owner)
      });
      for (const job of Object.values(interactionView(engine).jobs)) if (job.status === "failed") active.retry(job.id);
      await active.run();
    },
    close() {
      pairs.stop();lifetime.abort(); idle(); dayRunner?.close(); wishes.replaceWorld(engine);
      ordinaryRedactor=wishRedactor=undefined;
    }
  };
}
