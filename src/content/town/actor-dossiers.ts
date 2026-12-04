import type { PersonaCatalog } from "../../interaction/actor-dossier.ts";
import { mioHelpBeliefVersion } from "../../interaction/mio-narrative-review.ts";
import { townCards } from "./cast.ts";
import { mioAuthorCard, mioBaseHelpBelief, mioReviewedHelpBelief } from "./mio-narrative-text.ts";

// Only first-person author knowledge belongs here. In particular, the cast's
// narrator-only opening motives and unresolved details are not model inputs.
export const townDossiers = {
  lead:{version:"mio-author.v1",knownIdentity:townCards.lead.name,peers:[
    {peer:"chinatsu",text:"她曾经是你最亲密的朋友。"},
    {peer:"rina",text:"她是你的同班同学。"},
    {peer:"shiori",text:"她是你认识的同班同学。"},
  ],experiences:{
    "friend-heard":{peer:"chinatsu",text:"你和千夏见过面，聊过以前没说完的话。"},
    "friend-returned":{peer:"chinatsu",text:"你和千夏后来又在约好的地方见过面。"},
    "work-split-mio":{peer:"rina",text:"你和莉奈一起把各自负责的部分对清楚了。"},
    "shared-notes":{peer:"shiori",text:"你和诗织交换过读书笔记。"},
  },narrative:{template:mioAuthorCard,birthMonth:2,birthDate:17,startAge:16,
    beliefs:{"mio-help.base.v1":mioBaseHelpBelief,"mio-help.approved.v1":mioReviewedHelpBelief},selectBelief:mioHelpBeliefVersion}},
  chinatsu:{version:"chinatsu-author.v1",knownIdentity:"你是藤原千夏。你喜欢在放学后慢跑，也喜欢去咖啡厅坐一会儿。",
    peers:[{peer:"lead",text:"你和澪曾一起吃午饭、逛书店；你也去过她家。"}]},
  rina:{version:"rina-author.v1",knownIdentity:"你是水野莉奈。你喜欢看电影，也愿意为看得见的成果努力。",
    peers:[{peer:"lead",text:"你和澪同班，也参加过同一组的作业。"}]},
  shiori:{version:"shiori-author.v1",knownIdentity:"你是小林诗织。你喜欢阅读和音乐，做事有自己的节奏。",
    peers:[{peer:"lead",text:"你认识澪，你们偶尔说几句话。"}]},
} satisfies PersonaCatalog;
