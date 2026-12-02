import { DAY_MS } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import { lifeActor } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import { knownBy } from "../story/ledger.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import type { InteractionState, Job, Page } from "./types.ts";

// The existing diary may nominate one preference. A bad or late nomination is discarded separately from the diary.
export function dailyReflection(life: LifeConfig, ctx: SimulationContext, s: InteractionState, job: Job, page: Page, raw: Json) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Object.hasOwn(raw,"goal") || !page.goalMenu) return raw;
  const {goal:proposal,...content} = raw;
  if (proposal === null) return content;
  const reject = () => { ctx.note("intention.proposal-ignored",{actor:page.actor,day:page.day}); return content; };
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal) ||
      Object.keys(proposal).sort().join() !== "key,ref" || typeof proposal.ref !== "string" ||
      !job.refs.includes(proposal.ref) || !page.goalMenu.some(g => g.key === proposal.key) ||
      ctx.nowMs >= job.created + DAY_MS) return reject();
  const goal = life.personal?.[page.actor]?.goals.find(g => g.key === proposal.key);
  const m = s.memories[page.actor]!.find(x => x.ref === proposal.ref);
  const p = lifeActor(ctx,page.actor);
  if (!p.development || !goal || !m || m.at >= job.created || Math.floor(m.at/DAY_MS) !== page.day) return reject();
  const lived = m.source === "activity" && goal.actions.some(action => m.text === "亲历：完成了"+life.actions[action]!.label);
  const known = m.source === "claim" && goal.claims && knownBy(ctx.getAttribute(STORY) as StoryState,page.actor,job.created-1)
    .some(o => o.id === m.original && goal.claims!.includes(o.tag));
  if (!lived && !known) return reject();
  p.development.reflection = {key:goal.key,day:page.day,ref:m.ref};
  ctx.setAttribute("life.person."+page.actor,p);
  ctx.note("intention.proposed",{actor:page.actor,...p.development.reflection});
  return content;
}
