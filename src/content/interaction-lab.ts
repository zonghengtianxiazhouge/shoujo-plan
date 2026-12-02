import { campusLife } from "./story-lab.ts";
import { baselineMemory } from "../interaction/memory.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import { mockStoryProposal } from "../model/story-mock.ts";

export function interactionLife() {
  const life = campusLife();
  life.id = "interaction-lab.v1";
  return life;
}
export function interactionOptions(): InteractionOptions {
  return {
    personas: {
      lead: { identity: "小弦，校园试验场的学生，说话简短而认真。", interests: "喜欢画画和闲书。", habits: "下课后喜欢安静一会儿。", values: "在意守约，也珍惜自己的安排。" },
      friend: { identity: "小弦的同学，待人直接。", interests: "喜欢看书。", habits: "常在傍晚练习。", values: "重视朋友的信任。" },
    },
    claims: { "notebook-lent": "借出了笔记本", "notebook-returned": "笔记本已经归还", "teacher-warned": "老师提出了提醒",
      "notebook-overdue":"笔记没有按时归还", "teacher-accepted":"老师接受了说明", "loan-refused":"借笔记的事没成",
      "class-canceled": "今天的课取消了", "closure-explained":"通知明确写着，今天因校舍安全检查而停课",
      "bookstore-promised": "约好一起去书店", "bookstore-visited": "如约去了书店",
      "bookstore-declined":"没有接受书店邀请", "bookstore-absent":"没能赴书店的约", "book-recommended":"收到了闲书推荐" },
    offerCues: { read: ["一起看书","一起读书"] },
    activities: {read: {actor:"lead", action:"read", place:"room"}, bookstore: {actor:"friend", action:"book-browse", place:"shop"}},
    offers: { read: { id: "read-with-player", version: 1, entry: "ask", deadline: 1440, size: "small", nodes: {
      ask: { kind: "choice", start: 0, end: 5, score: { actor: "lead", threshold: 14, base: 14, trait: "hobby", weight: .8 },
        offer: { actors: ["lead"], action: "read", places: ["room"], earliest: 5, latest: 360 },
        branches: [{ on: "accept", next: "visit", tag: "reading-promised" }, { on: "decline", next: "completed", tag: "reading-declined" }] },
      visit: { kind: "objective", start: 1, end: 370, perform: true, branches: [
        { on: "done", next: "completed", tag: "reading-done" }, { on: "blocked", next: "failed", tag: "reading-blocked" },
        { on: "timeout", next: "expired", tag: "reading-missed" }] },
    } } }, stories: { reading: mockStoryProposal() },
    memory: { ...baselineMemory, aliases: [["海报","宣传画"],["颜料","底色","画材"],["同桌","同学"],["停课","课取消","不上课"]] },
    trustThreshold: 45, adviceTrustAdjustment: 4, deferMin: 25, replyWindowMin: 240, initiativeMinute: 17 * 60 + 10,
    dependency: { initial: 18, listenedGain: 2, completedGain: 3, needBelowEase: 52, initiativeThreshold: 40, temperamentWeight: .15,
      listeningReplies: ["我在听","你说，我听着","想说的话，我在听","好，慢慢说","我愿意听你说"],
      supportiveOffers: ["read"], descriptions: ["有心事时通常先自己想想","有时会找神明商量心事","有心事时比较愿意找神明倾诉或求助"] },
    quiet: [22 * 60, 7 * 60], cooldownMin: 20 * 60, moodScale: 2, relationScale: 1, bands: [30,68],
    descriptions: ["偏低","平稳","较高"],
  };
}
