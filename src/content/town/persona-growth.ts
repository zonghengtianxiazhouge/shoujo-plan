import type { PersonaGrowthCatalog } from "../../interaction/persona-evolution.ts";
import { sequenceKey } from "../../interaction/practice-sequence.ts";
import { townPracticeFamilies } from "./practice-methods.ts";

// Small research-only clauses, separate from the author's card. Nothing in
// these slots is a world fact, an obligation, or an instruction to a peer.
export const townPersonaGrowth={
  lead:{"persona.habit-home-meal":{domain:"habit",practice:sequenceKey("cook","eat-home"),
    text:"手里正好有刚做的一份简餐，又有一小段空档时，你会想先把那一份吃了，再去忙别的；碰到已有安排，也可以先放下。"}},
  rina:{"persona.relationship-chinatsu":{domain:"relationship",peer:"chinatsu",practice:townPracticeFamilies.peerChat.method.id,
    text:"和千夏已经一起做过几次事。两人都有空、又确实想聊时，你可以从眼前的小事聊起；不用猜她每次都愿意。"}},
} as const satisfies PersonaGrowthCatalog;
