import { DAY_MS } from "../core/clock.ts";
import { integer } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { LifeConfig } from "../life/types.ts";
import { MINUTE } from "../life/types.ts";
import { storyChoice } from "../model/language.ts";
import { row } from "../story/schema.ts";
import type { InteractionOptions, Job } from "./types.ts";

// The model may propose a future window for a registered voluntary activity.
// Actors, effects, actions and locations are authored. P3 still validates and decides the graph.
export function futureDraft(raw: Json, config: InteractionOptions, life: LifeConfig, job: Job, at: number): Json | null {
  const pick = row(raw,"candidate","候选故事").candidate;
  if (pick === null || typeof pick === "string") {
    const key = storyChoice(raw,Object.keys(config.stories));
    return key === null ? null : config.stories[key]!;
  }
  const o = row(pick,"activity earliest latest","未来活动");
  if (typeof o.activity !== "string" || !Object.hasOwn(config.activities,o.activity)) throw new Error("未注册活动");
  const {actor,action,place} = config.activities[o.activity]!;
  const earliest = integer(o.earliest,"当日开始分钟",1,1439), latest = integer(o.latest,"当日最迟分钟",earliest+1,1440);
  const dayStart = (Number(job.owner)+1)*DAY_MS;
  const start = Math.ceil((dayStart+earliest*MINUTE-at)/MINUTE);
  const end = Math.floor((dayStart+latest*MINUTE-at)/MINUTE);
  if (start < 1 || end-start < life.actions[action]!.minutes) throw new Error("窗口已过或放不下完整行动");
  return { id:"future-"+job.id, version:1, entry:"ask", size:"small", deadline:end+1, nodes:{
    ask:{kind:"choice",start:0,end:1,score:{actor,trait:"hobby",threshold:16,base:15,weight:.6},
      offer:{actors:[actor],action,places:[place],earliest:start,latest:end},branches:[
        {on:"accept",next:"visit",tag:"activity-promised",observations:[{actor,channel:"notified",tag:"activity-promised"}]},
        {on:"decline",next:"completed",tag:"activity-declined",observations:[{actor,channel:"notified",tag:"activity-declined"}]}]},
    visit:{kind:"objective",perform:true,start:1,end:end+1,branches:[
      {on:"done",next:"completed",tag:"activity-completed",observations:[{actor,channel:"notified",tag:"activity-completed"}]},
      {on:"blocked",next:"failed",tag:"activity-blocked"},{on:"timeout",next:"expired",tag:"activity-missed"}]},
  }};
}
