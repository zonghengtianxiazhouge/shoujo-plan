import type { EngineSnapshot } from "../core/world.ts";
import { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { InteractionRunner } from "../adapters/interaction-runner.ts";
import { mioWorldConfig } from "../content/asakura-mio.ts";
import { WishService } from "../divine/wishes.ts";
import type { WishModel } from "../divine/wishes.ts";
import { startInteractionWorld, command } from "../interaction/runtime.ts";
import { interactionView, BEGIN } from "../interaction/state.ts";
import { interactionMock } from "../model/interaction-mock.ts";
import { exactLabIntent, mockWishPlanner } from "../model/wish-mock.ts";
import { flashSettings, mockSettings } from "../model/tasks.ts";
import type { TaskPort } from "../model/tasks.ts";

export function openMioSession(snapshot?: EngineSnapshot) {
  const { config, options, registry, bridge, restore } = createDivineInteraction(mioWorldConfig());
  const engine = snapshot ? restore(snapshot) : startInteractionWorld(registry,
    { seed: 19, startMs: Date.UTC(2026, 11, 7, 12) });
  let runner: InteractionRunner | undefined;
  let ordinaryPort: TaskPort | undefined;
  function ordinary(port?: TaskPort) {
    runner?.close(); runner = undefined;
    ordinaryPort = port;
  }
  function work() {
    if (runner) return runner;
    const port = ordinaryPort;
    const defaults = port ? { ...flashSettings, timeoutMs: 45_000 } : mockSettings;
    runner = new InteractionRunner(engine, options, { defaults, tasks: { story: mockSettings } },
      { mock: interactionMock, deepseek: port ?? interactionMock });
    runner.recoverInterrupted();
    return runner;
  }
  function planner(port?: WishModel) {
    return new WishService(engine, config, { port: port ?? mockWishPlanner, acceptExactMatch: true, timeoutMs: 45_000 },
      bridge.memories, exactLabIntent, bridge.relations);
  }
  let wishes = planner();
  return { config, engine, ordinary,
    wish(port?: WishModel) { wishes.replaceWorld(engine); wishes = planner(port); },
    submit: (id: string, text: string) => wishes.submit(id, text),
    async say(text: string) {
      if (!text.trim()) throw new Error("请先输入想说的话。");
      const id = "talk-" + engine.historySize;
      const active = work();
      command(engine, BEGIN, { id, actor: "lead", input: text, choice: null });
      await active.run();
    },
    async advance(delta: number) { const active = work(); engine.advanceVirtual(delta); await active.run(); },
    async retry() {
      const active = work();
      for (const job of Object.values(interactionView(engine).jobs)) if (job.status === "failed") active.retry(job.id);
      await active.run();
    },
    close() { runner?.close(); wishes.replaceWorld(engine); }
  };
}
