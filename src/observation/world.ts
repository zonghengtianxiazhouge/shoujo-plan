import { observationCampus } from "../content/observation-campus.ts";
import { campusStories } from "../content/story-lab.ts";
import { createStoryRegistry, restoreStoryWorld, startStoryWorld } from "../story/runtime.ts";
import { registerSharedMemory } from "./interactions.ts";
import type { EngineSnapshot } from "../core/world.ts";

export function campusWorld(startMs: number) {
  const life = observationCampus(startMs);
  const registry = createStoryRegistry(life, campusStories());
  registerSharedMemory(registry);
  return { life, registry,
    start: () => startStoryWorld(registry, { startMs, seed: 20261201 }),
    restore: (snapshot: EngineSnapshot) => {
      if (snapshot.world.ruleset !== life.id) throw new Error("这不是观察界面的校园存档。旧试验场存档请在对应调试台打开。");
      return restoreStoryWorld(registry, life, snapshot);
    } };
}
