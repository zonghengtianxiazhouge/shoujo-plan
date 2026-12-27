import { baselineMemory } from "../interaction/memory.ts";
import type { InteractionOptions } from "../interaction/types.ts";

export function interactionDefaults(): InteractionOptions {
  return {
    personas:{},claims:{},activities:{},offers:{},stories:{},
    offerCues: { read: ["一起看书","一起读书"] },
    memory: { ...baselineMemory, aliases: [["海报","宣传画"],["颜料","底色","画材"],["同桌","同学"],["停课","课取消","不上课"]] },
    trustThreshold: 45, adviceTrustAdjustment: 4, deferMin: 25, replyWindowMin: 240, initiativeMinute: 17 * 60 + 10,
    dependency: { initial: 18, listenedGain: 2, completedGain: 3, needBelowEase: 52, initiativeThreshold: 40, temperamentWeight: .15,
      listeningReplies: ["我在听","你说，我听着","想说的话，我在听","好，慢慢说","我愿意听你说"],
      supportiveOffers: ["read"], descriptions: ["有心事时通常先自己想想","有时会找神明商量心事","有心事时比较愿意找神明倾诉或求助"] },
    quiet: [22 * 60, 7 * 60], cooldownMin: 20 * 60, moodScale: 2, relationScale: 1, bands: [30,68],
    descriptions: ["偏低","平稳","较高"],
  };
}
