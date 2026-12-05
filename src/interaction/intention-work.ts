import { integer, json, sameJson } from "../core/json.ts";
import type { SimulationContext, SimulationRegistry } from "../core/registry.ts";
import type { LifeConfig } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { row } from "../story/schema.ts";
import { openRegisteredOffer } from "./conversation.ts";
import { approvedOffer, DELIVER_INTENTION, intentAttempt, intentionAdmission, IntentRejected, licensedOffers, managedIntention, offeredTerms,
  SPEND_INTENTION_CALL, STAGE_OFFER, validateIntention } from "./intention.ts";
import { stateOf, storeState } from "./state.ts";
import type { InteractionOptions, InteractionState } from "./types.ts";
import { changeWork } from "./work.ts";

function activeTurn(ctx:SimulationContext,config:InteractionOptions,s:InteractionState,work:ReturnType<typeof row>) {
  const job=typeof work.id==="string" ? s.jobs[work.id] : undefined;
  const turn=job&&s.turns[job.owner];
  if(!job || !managedIntention(config,turn) || job.status!=="running" || job.task!=="express" ||
      job.actor!==turn.actor || work.attempt!==job.attempt || work.timeline!==s.timeline ||
      job.until===null || ctx.nowMs>=job.until) throw new IntentRejected("stale");
  return {job,turn};
}

// These registered behaviors run only on the disposable R6 working copy.
// The regular WORK result path is blocked for managed dialogue.
export function registerIntentionWork(r:Pick<SimulationRegistry,"registerBehavior">,
  lifeFor:(read:SimulationContext["getAttribute"])=>LifeConfig,config:InteractionOptions) {
  r.registerBehavior({id:SPEND_INTENTION_CALL,run(ctx,raw){
    const data=row(raw,"owner job attempt phase wall","本轮试验调用"), s=stateOf(ctx);
    const job=typeof data.job==="string"?s.jobs[data.job]:undefined;
    if(!job || job.owner!==data.owner || job.attempt!==data.attempt || job.status!=="running" ||
      (data.phase==="understand"?job.task!=="understand":job.task!=="express") ||
      !intentAttempt.includes(data.phase as typeof intentAttempt[number]) || (job.until!==null && ctx.nowMs>=job.until))
      throw new IntentRejected("stale");
    integer(data.wall,"试验调用时刻");
  }});
  r.registerBehavior({id:STAGE_OFFER,run(ctx,raw){
    const data=row(raw,"id attempt timeline offerRef","暂存邀约"),s=stateOf(ctx);
    const {turn}=activeTurn(ctx,config,s,data),life=lifeFor(ctx.getAttribute);
    const offers=licensedOffers(life,config,turn);
    const offer=approvedOffer(offers,validateIntention({decision:"accept",offerRef:data.offerRef!},offers))!;
    const staged=openRegisteredOffer(life,config,ctx,s,turn,offer.ref);
    if(!staged.chain) throw new IntentRejected("infeasible");
  }});
  r.registerBehavior({id:DELIVER_INTENTION,run(ctx,raw){
    const data=row(raw,"work intention terms admission","验证后交付"),s=stateOf(ctx),work=row(data.work,"op task id attempt timeline value mode","交付任务");
    const {turn}=activeTurn(ctx,config,s,work),life=lifeFor(ctx.getAttribute);
    if(data.admission!==intentionAdmission || work.op!=="result" || work.task!=="express" || turn.intentDelivery || turn.receipt?.chain) throw new IntentRejected("stale");
    const options=licensedOffers(life,config,turn),intention=validateIntention(data.intention,options);
    const offer=approvedOffer(options,intention),story=ctx.getAttribute(STORY) as StoryState;
    const terms=offer ? offeredTerms(story,turn,offer) : null;
    if(!sameJson(json(terms),data.terms) || (!offer && (story.active["offer-"+turn.id] || story.archive["offer-"+turn.id])))
      throw new IntentRejected("stale");
    changeWork(life,config,ctx,s,data.work!,true);
    if((!turn.reply&&!turn.silence) || turn.reply?.perspective || (turn.silence||turn.reply?.programVoice)&&intention.decision!=="none")
      throw new IntentRejected("stale");
    turn.intentDelivery={intention,terms};
    storeState(ctx,s);
  }});
}
