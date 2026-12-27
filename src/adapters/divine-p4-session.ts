import { SimulationEngine } from "../core/engine.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import type { LifeConfig } from "../life/types.ts";
import type { StoryOptions } from "../story/runtime.ts";
import { campusStories } from "../content/story-lab.ts";
import { divineLab, labStart } from "../content/divine-lab.ts";
import { interactionOptions } from "../content/interaction-lab.ts";
import { InteractionRunner } from "./interaction-runner.ts";
import { bindInteractionKnowledge } from "./divine-interaction.ts";
import { roleCatalog } from "../divine/catalog.ts";
import { CATALOG } from "../divine/protocol.ts";
import { createDivineRegistry, divineStoryOptions, installDivine, restoreDivine, visibleLife } from "../divine/runtime.ts";
import type { DivineConfig } from "../divine/runtime.ts";
import { WishService } from "../divine/wishes.ts";
import type { WishModel } from "../divine/wishes.ts";
import { recordClaims } from "../interaction/daily.ts";
import { assertInteractionRestore, migrateInteractionSnapshot } from "../interaction/restore.ts";
import { command, createInteractionRegistry, startInteractionWorld } from "../interaction/runtime.ts";
import { BEGIN, INIT, interactionView, stateOf, STATE, storeState } from "../interaction/state.ts";
import { emptyState } from "../interaction/types.ts";
import { interactionMock } from "../model/interaction-mock.ts";
import { mockSettings } from "../model/tasks.ts";
import type { TaskPort } from "../model/tasks.ts";
import { exactLabIntent, mockWishPlanner } from "../model/wish-mock.ts";

export const divineInteractionRules = "divine-interaction.v1";
type Scenario={ life: LifeConfig; options: InteractionOptions; stories: StoryOptions };
export function createTownInteraction(scenario:Scenario, powers:Omit<DivineConfig,"life"|"observed">) {
  return bindScenario(scenario,{...powers,life:scenario.life},"town");
}

export function createDivineInteraction(campus?:Scenario) {
  const config=divineLab();
  const previousDivine=config.life.id;
  const scenario=campus??{life:{...config.life,id:"interaction-lab.v1"},options:interactionOptions(),stories:campusStories()};
  config.life={...scenario.life,id:campus?"asakura-divine.v1":divineInteractionRules};
  return bindScenario(scenario,config,campus?"campus":"lab",previousDivine);
}

function bindScenario({life,options,stories}:Scenario,config:DivineConfig,edition:"town"|"campus"|"lab",previousDivine?:string) {
  const previousCampus=life.id;
  Object.assign(options.claims, { "divine-weather": "神明改变了这里的天气", "divine-resource": "收到神明赠予的资源",
    "divine-environment": "神明改变了地点的开放情况", "divine-offer-accepted": "接受了神明创造的机会",
    "divine-offer-declined": "拒绝了邀约", "divine-activity-completed": "完成了约定的活动" });
  if (edition==="town") {
    // Keep these older claim labels in the world/restore schema. Only actor
    // packets translate them; the planner and authoritative journal stay intact.
    const consequences = {
      "divine-weather": {text:"注意到这里的天气",witness:true},
      "divine-resource": {text:"自己的钱或物品有变动"},
      "divine-environment": {text:"注意到这里的开放情况",witness:true},
      "divine-offer-accepted": {text:"接受了邀约"},
      "reading-promised": {text:"和对方约好读一会儿书"},
    } as const;
    options.actorClaimView = Object.fromEntries(Object.entries(consequences).map(([tag,label])=>[options.claims[tag]!,label]));
  }
  const bridge = bindInteractionKnowledge({ view: interactionView, recordClaims(ctx, life, story, first) {
    const s = stateOf(ctx);
    recordClaims(s, life, options, story, first,ctx);
    storeState(ctx, s);
  } });
  config.observed = bridge.observed;
  const storyOptions = divineStoryOptions(config, stories);
  storyOptions.presentationLife = (read) => roleCatalog(config.life, read(CATALOG), config.publicNames);
  const registry = createInteractionRegistry(config.life, storyOptions, options);
  installDivine(registry, config);
  function restore(snap: EngineSnapshot): SimulationEngine {
    const rules = snap.world.ruleset;
    let restored;
    if (rules === registry.id || (!options.appraisalRules && !options.languageRules && (rules === config.life.id || rules === previousCampus))) {
      restored = restoreDivine(registry, config, migrateInteractionSnapshot(snap,config.life,options), previousCampus);
    } else {
      if (edition!=="lab"||!previousDivine) throw new Error(edition==="town" ? "请选择正式小镇存档。校园试验档请从旧入口打开。" : "请选择朝仓澪的交流存档或同世界集成存档。");
      const previous = { ...config, life: { ...config.life, id: previousDivine } };
      const old = restoreDivine(createDivineRegistry(previous), previous, snap).snapshot();
      const adapted = { ...old, world: { ...old.world, ruleset: registry.id,
        attributes: { ...old.world.attributes, [STATE]: emptyState() } } };
      restored = new SimulationEngine(registry, adapted);
      restored.runBehavior(INIT, "line-" + old.world.random.seed + "-" + old.world.nowMs);
    }
    assertInteractionRestore(restored.snapshot(), interactionView(restored), visibleLife(restored, config), options);
    return restored;
  }
  return { config, options, registry, bridge, restore };
}

export function openDivineSession(snapshot?: EngineSnapshot, services: { ordinary?: TaskPort; wish?: WishModel } = {}) {
  const { config, options, registry, bridge, restore } = createDivineInteraction();
  const engine = snapshot ? restore(snapshot) : startInteractionWorld(registry, labStart);
  const wishes = new WishService(engine, config, { port: services.wish ?? mockWishPlanner }, bridge.memories, exactLabIntent, bridge.relations);
  // Restore constructs no runner and calls no model. Ordinary communication explicitly starts it.
  let runner: InteractionRunner | undefined;
  return { config, engine, wishes, async say(text: string) {
    runner ??= new InteractionRunner(engine, options, { defaults: mockSettings }, { mock: services.ordinary ?? interactionMock });
    const id = "talk-" + engine.historySize;
    command(engine, BEGIN, { id, actor: "lead", input: text, choice: null });
    await runner.run();
    const turn = interactionView(engine).turns[id]!;
    return turn.reply?.text ?? turn.receipt?.disposition ?? "消息已受理，等待她愿意回应。";
  }, close() { runner?.close(); wishes.replaceWorld(engine); } };
}
