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
    restore: (snapshot: EngineSnapshot) => restoreStoryWorld(registry, life, snapshot) };
}
