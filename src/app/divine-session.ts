import type { EngineSnapshot } from "../core/world.ts";
import { divineLab, labStart } from "../content/divine-lab.ts";
import { campusStories } from "../content/story-lab.ts";
import { createDivineRegistry, restoreDivine } from "../divine/runtime.ts";
import { WishService } from "../divine/wishes.ts";
import { sendLifeInput } from "../life/runtime.ts";
import { exactLabIntent, mockWishPlanner } from "../model/wish-mock.ts";
import { startStoryWorld } from "../story/runtime.ts";

export function openDivineSession(snapshot?: EngineSnapshot) {
  const config = divineLab();
  const registry = createDivineRegistry(config, campusStories());
  const engine = snapshot ? restoreDivine(registry, config, snapshot) : startStoryWorld(registry, labStart);
  const wishes = new WishService(engine, config, { port: mockWishPlanner }, undefined, exactLabIntent);
  return { config, engine, wishes,
    async say(text: string): Promise<string> {
      if (!["你好", "你好。", "今天过得怎样？"].includes(text.trim())) return "当前离线交流支持问候「你好」。";
      sendLifeInput(engine, { type: "opportunity", actor: "lead", id: "hello" });
      return "已向她问候。";
    },
    close() { wishes.replaceWorld(engine); },
  };
}
