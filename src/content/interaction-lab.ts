import { campusLife } from "./story-lab.ts";
import { interactionDefaults } from "./interaction-defaults.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import { plannerClaims, type StoryPlanner } from "../interaction/story-planner.ts";

export function interactionLife() {
  const life = campusLife();
  life.id = "interaction-lab.v1";
  return life;
}
export function interactionOptions(): InteractionOptions {
  const {actions}=campusLife();
  const register=(actor:string,action:string,place:string)=>{
    const {label,minutes}=actions[action]!;
    return {label,action,place,minutes,details:label,scores:[{actor,trait:"hobby",threshold:16,base:15,weight:.6}]};
  };
  const storyPlanner:StoryPlanner={
    limits:{nodes:4,horizonMinutes:1440,factSlots:4,causes:2,planSlots:2,postponeMinutes:120},
    activities:{read:register("lead","read","room"),bookstore:register("friend","book-browse","shop")},
    conditions:{},encounters:{},effects:{},
  };
  return {
    ...interactionDefaults(),
    personas: {
      lead: { identity: "小弦，校园试验场的学生，说话简短而认真。", interests: "喜欢画画和闲书。", habits: "下课后喜欢安静一会儿。", values: "在意守约，也珍惜自己的安排。" },
      friend: { identity: "小弦的同学，待人直接。", interests: "喜欢看书。", habits: "常在傍晚练习。", values: "重视朋友的信任。" },
    },
    claims: { ...plannerClaims(storyPlanner), "notebook-lent": "借出了笔记本", "notebook-returned": "笔记本已经归还", "teacher-warned": "老师提出了提醒",
      "notebook-overdue":"笔记没有按时归还", "teacher-accepted":"老师接受了说明", "loan-refused":"借笔记的事没成",
      "class-canceled": "今天的课取消了", "closure-explained":"通知明确写着，今天因校舍安全检查而停课",
      "bookstore-promised": "约好一起去书店", "bookstore-visited": "如约去了书店",
      "bookstore-declined":"没有接受书店邀请", "bookstore-absent":"没能赴书店的约", "book-recommended":"收到了闲书推荐" },
    storyPlanner,
    offers: { read: { id: "read-with-player", version: 1, entry: "ask", deadline: 1440, size: "small", nodes: {
      ask: { kind: "choice", start: 0, end: 5, score: { actor: "lead", threshold: 14, base: 14, trait: "hobby", weight: .8 },
        offer: { actors: ["lead"], action: "read", places: ["room"], earliest: 5, latest: 360 },
        branches: [{ on: "accept", next: "visit", tag: "reading-promised" }, { on: "decline", next: "completed", tag: "reading-declined" }] },
      visit: { kind: "objective", start: 1, end: 370, perform: true, branches: [
        { on: "done", next: "completed", tag: "reading-done" }, { on: "blocked", next: "failed", tag: "reading-blocked" },
        { on: "timeout", next: "expired", tag: "reading-missed" }] },
    } } },
  };
}
