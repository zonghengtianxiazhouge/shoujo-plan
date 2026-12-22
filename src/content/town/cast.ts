import { circulation } from "./map.ts";
import { mio } from "../asakura-mio.ts";
import type { CharacterCard, Tendency } from "../../interaction/persona.ts";
import type { Actor, Metrics, Weekly } from "../../life/types.ts";

export const castIds = ["lead","chinatsu","rina","shiori"] as const;
const trait = (key: string, group: Tendency["group"], label: string, inclination: string, initial: number): Tendency =>
  ({ key, group, label, inclination, initial });
export const townCards: Record<(typeof castIds)[number], CharacterCard> = {
  lead: { ...mio, background: [...mio.background.slice(0,3), "藤原千夏曾是她最亲密的朋友。聊天片段被传播后，千夏在同伴压力下疏远了她。"],
    unresolved: mio.unresolved.slice(1) },
  chinatsu: { version:1, id:"fujiwara-chinatsu", name:"藤原千夏", reading:"ふじわら ちなつ", age:16, schoolYear:"高中二年级", heightCm:null,birthday:null,
    appearance:[], background:["家庭普通且相对和睦。", "曾经和澪一起吃午饭、逛书店，也去过她家，见过她俏皮的一面。"],
    opening:["起初解释流言，后来在同伴压力下选择沉默和距离。她仍然在意澪，但害怕自己被排斥。"],
    constitution:[], unresolved:["生日及外貌。","跑步和咖啡厅是首轮行动实验兴趣。"],
    tendencies:[trait("social","性格","开朗随和","容易和身边的人聊起来",74),trait("approval","价值","重视集体认同","会留意大家怎么看自己",78),
      trait("sincere","价值","珍惜旧情","记得一起度过的好时光",60),trait("fitness","兴趣","喜欢放学后慢跑","动起来反而容易整理心情",66),
      trait("dessert","兴趣","喜欢与人坐下来喝东西","假日会去咖啡厅坐一会儿",56),trait("responsible","价值","在意自己答应的事","不想给家里添麻烦",59)],
    goals:[{id:"chi-run",label:"找到一条想长期跑下去的路线"},{id:"chi-cafe",label:"留一个下午给自己"}] },
  rina: { version:1, id:"mizuno-rina", name:"水野莉奈", reading:"みずの りな", age:null, schoolYear:"高中二年级", heightCm:null,birthday:null,
    appearance:[], background:["同班，有一定影响力。小组作业没有做好自己的分工，是流言传播者之一。"],
    opening:["在意自己被揭短，想维持在班里的地位。对朋友可以大方，不意味着她愿意理解不喜欢的人。"],
    constitution:[], unresolved:["年龄、生日、家庭及外貌。","电影与社团组织为可替换的生活初值。"],
    tendencies:[trait("social","性格","擅长和人打交道","会注意谁站在哪一边",70),trait("approval","价值","在意地位与面子","不喜欢当众认错",80),
      trait("resolve","性格","好胜","喜欢看得见的进步",76),trait("screen","兴趣","对电影感兴趣","留心新上映的电影",63),
      trait("fitness","兴趣","喜欢有目标的训练","练习想跑出自己的成绩",58),trait("responsible","价值","在意成果","愿意为能看见的成绩用力",54)],
    goals:[{id:"ri-cinema",label:"看一部自己挑的电影"},{id:"ri-project",label:"把学校的新作业做好"}] },
  shiori: { version:1, id:"kobayashi-shiori", name:"小林诗织", reading:"こばやし しおり", age:16, schoolYear:"高中二年级", heightCm:null,birthday:null,
    appearance:[], background:["家庭普通，生活相对稳定。喜欢阅读和音乐。"],
    opening:["听过班里的流言，但并不怎么相信，也不想卷进去。和澪只是偶尔说过几句话的同学。"],
    constitution:[], unresolved:["生日、外貌及具体家庭细节。"],
    tendencies:[trait("resolve","性格","安静独立","不太在乎旁人的评判",73),trait("detective","兴趣","喜欢阅读","常在书架前慢慢选书",80),
      trait("music","兴趣","喜欢音乐","习惯在读完书后听一会儿",75),trait("stroll","兴趣","喜欢一个人走走","不用同伴也能享受一段路",54),
      trait("sincere","价值","看重真话","不爱把传闻当事实",63),trait("responsible","价值","按照自己的节奏做事","重要的事会认真做完",56)],
    goals:[{id:"shi-book",label:"找到一本没有读过的小说"},{id:"shi-score",label:"完成一周的阅读笔记"}] },
};

const weekdays = [1,2,3,4,5];
export const fieldPeriod:Weekly={id:"pe",days:[2,4],start:670,lead:4,window:40,place:"field",action:"track",
  weight:78,minimumEnergy:24,untilEnd:true,context:"class-time",important:true,onNotice:true};
export const weekdayClasses: Weekly[] = [
  {id:"morning-reading",days:weekdays,start:480,window:20,lead:30,action:"morning-reading",place:"classroom",weight:54,untilEnd:true,minimumEnergy:14},
  {id:"morning-class",days:weekdays,start:500,intervals:{edition:circulation,breaks:[[545,555],[600,610],[655,670]]},window:220,lead:28,action:"morning-class",place:"classroom",weight:64,untilEnd:true,minimumEnergy:12,
    important:true,context:"class-time",misses:{attributes:{knowledge:-.35},mood:{ease:-1.4}}},
  {id:"afternoon-class",days:weekdays,start:810,intervals:{edition:circulation,breaks:[[855,865],[910,915]]},window:150,lead:16,action:"afternoon-class",place:"classroom",weight:61,untilEnd:true,minimumEnergy:12,
    important:true,context:"class-time",misses:{attributes:{knowledge:-.28},mood:{ease:-1.2}}},
];

const owner: Record<string, { place: string; bank: number; constitution: number; energy: number; knowledge: number; ease: number; joy: number; extras: Metrics }> = {
  lead:{place:"room",bank:172,constitution:26,energy:64,knowledge:59,ease:29,joy:32,extras:{ "raw-basic":2,novel:0,sketchbook:1,note:1 }},
  chinatsu:{place:"chinatsu-home",bank:495,constitution:82,energy:82,knowledge:66,ease:64,joy:68,extras:{ "raw-basic":4,novel:1,photo:1 }},
  rina:{place:"rina-home",bank:550,constitution:89,energy:86,knowledge:71,ease:58,joy:66,extras:{ "raw-basic":4,novel:0 }},
  shiori:{place:"shiori-home",bank:490,constitution:78,energy:78,knowledge:75,ease:67,joy:62,extras:{ "raw-basic":4,novel:0,headphones:1 }},
};
export function townActors(): Record<string, Actor> {
  return Object.fromEntries(castIds.map(id => {
    const p = owner[id]!, card = townCards[id];
    const weekly = [...weekdayClasses,fieldPeriod];
    if (id === "lead") weekly.push({id:"opening-prep",days:[0],start:1080,window:40,action:"prepare",place:"room",weight:105});
    if (id === "rina" || id === "chinatsu") weekly.push({id:"club",days:id === "rina" ? [2,4] : [3],start:980,window:70,lead:12,
      action:"track",place:"field",weight:id === "rina" ? 48 : 42,minimumEnergy:30});
    if (id === "shiori") weekly.push({id:"reading-club",days:[3],start:970,window:100,lead:10,action:"library-read",place:"library",weight:53,minimumEnergy:24});
    return [id, {label:card.name, role:id === "lead" ? "protagonist" : "core", place:p.place, weekly, monthlyIncome:1000,
      traits:{ ease:p.ease, joy:p.joy, trust:id === "lead" ? 13 : 5, hobby:32,
        ...Object.fromEntries(card.tendencies.map(t => [t.key,t.initial])) },
      attributes:{satiety:65,water:77,energy:p.energy,conditioning:p.constitution,knowledge:p.knowledge,
        cleanliness:id === "lead" ? 51 : 77,order:id === "lead" ? 56 : 77,hope:id === "lead" ? 31 : 66,
        study_credit:0, fitness_credit:0,reading_credit:0},
      resources:{cny:p.bank, phone:1,cookware:1,umbrella:1,soap:4, "packed-meal":0, ...p.extras},
      mood:{lasting:{ease:p.ease,joy:p.joy},immediate:{ease:p.ease+2,joy:p.joy+3}} }];
  }));
}
