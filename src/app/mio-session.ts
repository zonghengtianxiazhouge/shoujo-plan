import type { SimulationEngine } from "../core/engine.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { InteractionRunner } from "../adapters/interaction-runner.ts";
import { mioWorldConfig } from "../content/asakura-mio.ts";
import { WishService } from "../divine/wishes.ts";
import type { WishModel } from "../divine/wishes.ts";
import { startInteractionWorld, command } from "../interaction/runtime.ts";
import { interactionView, BEGIN } from "../interaction/state.ts";
import { interactionMock } from "../model/interaction-mock.ts";
import { townInteractionMock } from "../model/town-mock.ts";
import { exactLabIntent, mockWishPlanner } from "../model/wish-mock.ts";
import { exactTownIntent, supportActions, supportPlan } from "../content/town/interventions.ts";
import type { Support } from "../content/town/interventions.ts";
import type { WishFrame } from "../divine/wish-contract.ts";
import { canonical } from "../divine/protocol.ts";
import { flashSettings, mockSettings } from "../model/tasks.ts";
import type { TaskPort } from "../model/tasks.ts";

export function openMioSession(snapshot?: EngineSnapshot) {
  const definition = createDivineInteraction(mioWorldConfig());
  const { registry, restore } = definition;
  const engine = snapshot ? restore(snapshot) : startInteractionWorld(registry,
    { seed: 19, startMs: Date.UTC(2026, 11, 7, 12) });
  return bindMioSession(engine, definition);
}

export function bindMioSession(engine: SimulationEngine, { config, options, bridge }: ReturnType<typeof createDivineInteraction>) {
  const town = !!config.life.economy;
  let runner: InteractionRunner | undefined;
  let ordinaryPort: TaskPort | undefined;
  let onlineStory = false;
  function ordinary(port?: TaskPort, story = false) {
    runner?.close(); runner = undefined;
    ordinaryPort = port;
    onlineStory = story;
  }
  function work() {
    if (runner) return runner;
    const port = ordinaryPort;
    const fixture = town ? townInteractionMock : interactionMock;
    const defaults = port ? { ...flashSettings, timeoutMs: 45_000 } : mockSettings;
    runner = new InteractionRunner(engine, options, { defaults, ...(onlineStory ? {} : { tasks: { story: mockSettings } }) },
      { mock: fixture, deepseek: port ?? fixture });
    runner.recoverInterrupted();
    return runner;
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
  return { config, engine, ordinary,
    drain: () => work().run(),
    idle() { runner?.close(); runner = undefined; },
    wish(port?: WishModel) { wishes.replaceWorld(engine); wishes = planner(port); },
    submit: (id: string, text: string) => wishes.submit(id, text),
    async say(text: string) {
      if (!text.trim()) throw new Error("请先输入想说的话。");
      const id = "talk-" + engine.historySize;
      const active = work();
      command(engine, BEGIN, { id, actor: "lead", input: text, choice: null });
      await active.run();
    },
    async advance(delta: number) { const active = work(); engine.advanceVirtual(delta); if (!engine.ended) await active.run(); },
    async retry() {
      const active = work();
      for (const job of Object.values(interactionView(engine).jobs)) if (job.status === "failed") active.retry(job.id);
      await active.run();
    },
    close() { runner?.close(); wishes.replaceWorld(engine); }
  };
}
