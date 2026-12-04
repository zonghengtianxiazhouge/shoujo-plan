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
import { eligible } from "../interaction/work.ts";
import type { Job } from "../interaction/types.ts";
import { interactionMock } from "../model/interaction-mock.ts";
import { townInteractionMock, townProgramDiary } from "../model/town-mock.ts";
import { exactLabIntent, mockWishPlanner } from "../model/wish-mock.ts";
import { exactTownIntent, supportActions, supportPlan } from "../content/town/interventions.ts";
import type { Support } from "../content/town/interventions.ts";
import type { WishFrame } from "../divine/wish-contract.ts";
import { canonical } from "../divine/protocol.ts";
import { flashSettings, mockSettings } from "../model/tasks.ts";
import type { TaskPort } from "../model/tasks.ts";
import type { PersonaTrial } from "../model/full-persona.ts";

export function openMioSession(snapshot?: EngineSnapshot) {
  const definition = createDivineInteraction(mioWorldConfig());
  const { registry, restore } = definition;
  const engine = snapshot ? restore(snapshot) : startInteractionWorld(registry,
    { seed: 19, startMs: Date.UTC(2026, 11, 7, 12) });
  return bindMioSession(engine, definition);
}

export function bindMioSession(engine: SimulationEngine, { config, options, bridge, trial }:
  ReturnType<typeof createDivineInteraction> & {trial?:PersonaTrial}) {
  const town = !!config.life.economy;
  let runner: InteractionRunner | undefined;
  let dayRunner: InteractionRunner | undefined;
  let ordinaryPort: TaskPort | undefined;
  let onlineStory = false;
  let deferredThrough = -1;
  let advancing = false;
  const lifetime = new AbortController();
  const isDaily = (j: Job) => j.task === "story" || j.task === "daily";
  const liveWork: WorkScope = {contact:true, accepts:j => !isDaily(j) || j.created > deferredThrough};
  function idle() { runner?.close(); runner = undefined; }
  function ordinary(port?: TaskPort, story = false) {
    if (lifetime.signal.aborted) throw Error("这一局已关闭。");
    idle(); dayRunner?.close();
    ordinaryPort = port;
    onlineStory = story;
  }
  function worker(scope: WorkScope, concurrency = 2, localDiary = false) {
    if (lifetime.signal.aborted) throw Error("这一局已关闭。");
    const port = localDiary ? undefined : ordinaryPort;
    const fixture = town ? (localDiary ? townProgramDiary : townInteractionMock) : interactionMock;
    const defaults = port ? { ...flashSettings, timeoutMs: 45_000 } : mockSettings;
    const role=trial&&{inputBudget:trial.inputBudget,maxOutput:trial.maxOutput};
    return new InteractionRunner(engine, options, { defaults, tasks: { story: onlineStory ? {maxOutput:1536} : mockSettings,
      ...(role?{understand:role,express:role}:{}) } },
      { mock: fixture, deepseek: port ?? fixture }, concurrency, trial?{...scope,compile:trial.compile}:scope);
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
      const idea = Object.keys(supportActions).find(id=>supportActions[id as Support].label===frame.wish.trim()) as Support|undefined;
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
  let wishes = planner();
  return { config, engine, ordinary, expressionRevision:options.expressionRevision,
    drain: () => work().run(),
    idle, pendingDay, settleOfflineDay: (midnightMs: number, unavailable = new Set<string>(), route: "model" | "program" = "model") => settleDay(midnightMs,route,unavailable),
    interruptOffline() { dayRunner?.close(); },
    deferOfflineThrough(atMs: number) { deferredThrough = Math.max(deferredThrough,atMs); },
    get advancing() { return advancing; },
    ready() {
      if (engine.ended) return false;
      const s = interactionView(engine);
      return Object.keys(s.intents).length > 0 || Object.values(s.jobs).some(j => liveWork.accepts(j) && eligible(s,j,engine.nowMs));
    },
    wish(port?: WishModel) { wishes.replaceWorld(engine); wishes = planner(port); },
    submit: (id: string, text: string) => wishes.submit(id, text),
    async say(text: string) {
      if (!text.trim()) throw new Error("请先输入想说的话。");
      const id = "talk-" + engine.historySize;
      const active = work();
      command(engine, BEGIN, { id, actor: "lead", input: text, choice: null });
      await active.run();
    },
    async advance(delta: number) {
      const target = addTime(engine.nowMs,integer(delta,"推进时长"));
      advancing = true;
      idle();
      const unavailable = new Set<string>();
      try {
        await advanceByDay(engine,target,{signal:lifetime.signal,
          settleDay:at => at > deferredThrough ? settleDay(at,"live",unavailable) : undefined});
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
    close() { lifetime.abort(); idle(); dayRunner?.close(); wishes.replaceWorld(engine); }
  };
}
