import { SimulationEngine } from "../core/engine.ts";
import { RestoreJournal } from "../core/restore-journal.ts";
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
import { divineStoryOptions, installDivine, restoreDivine, visibleLife } from "../divine/runtime.ts";
import type { DivineConfig } from "../divine/runtime.ts";
import { WishService } from "../divine/wishes.ts";
import type { WishModel } from "../divine/wishes.ts";
import { recordClaims } from "../interaction/daily.ts";
import { assertInteractionRestore } from "../interaction/restore.ts";
import { command, createInteractionRegistry, startInteractionWorld } from "../interaction/runtime.ts";
import { BEGIN, interactionView, stateOf, storeState } from "../interaction/state.ts";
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
  const scenario=campus??{life:{...config.life,id:"interaction-lab.v1"},options:interactionOptions(),stories:campusStories()};
  config.life={...scenario.life,id:campus?"asakura-divine.v1":divineInteractionRules};
  return bindScenario(scenario,config,campus?"campus":"lab");
}

function bindScenario({options,stories}:Scenario,config:DivineConfig,edition:"town"|"campus"|"lab") {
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
  function restore(snap: EngineSnapshot, verify?: (history: RestoreJournal) => void): SimulationEngine {
    if(snap.world.ruleset!==registry.id)throw Error(edition==="town"?"请选择当前正式小镇存档。":"请选择同一规则集的存档。");
    const restored=restoreDivine(registry,config,snap);
    // The engine owns a copy. Audit the input once, without taking a second full snapshot.
    const history = new RestoreJournal(snap.journal);
    assertInteractionRestore(snap, interactionView(restored), visibleLife(restored, config), options, history);
    verify?.(history);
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
