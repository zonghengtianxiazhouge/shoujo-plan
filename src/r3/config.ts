import type { LifeConfig, Metrics } from "../life/types.ts";
import { mechanisms } from "./types.ts";
import type { Axis, Mechanism, Motive } from "./types.ts";

export const parameters = {
  baseline: { company: 18, variety: 16, strain: 12 },
  hours: { lonely: 2.25, aroundOthers: .35, variety: 2.3, working: 5.6, idle: .65, sleep: -13 },
  thresholds: { rest: 25, study: 15, explore: 25, economize: 26, connect: 29, share: 34, repair: 40, "seek-help":37 },
  lifetime: { local: 14 * 60, social: 34 * 60, share: 28 * 60, concern: 21 * 1440, archive: 2 * 1440 },
  pause: { wait: 14, shelf: 105, localDone: 140, considered: 15, offered: 370, declined: 940, met: 1050, help:6*1440 },
  score: { intent: .41, skill: .41, maxSkillBonus: 14, maxPersonal: 56, spareCash: 80, modelHours: 3 },
  limits: { concerns: 9, intentions: 18 },
  attentionCue: { bonus:16, validMinutes:60 },
  invitation: { responseMinutes:12, minimumEnergy:24, minimumSatiety:20, hesitation:5 },
  education: { expectedKnowledge:66, presentHours:30, evidenceDays:18, ownEvidence:25, guidedEvidence:35, maxRepetitions:4 },
} as const;
export type R3Config = ReadonlySet<Mechanism>;
export function configure(rules: readonly Mechanism[]): R3Config {
  if (rules.some(r=>!mechanisms.includes(r))) throw Error("未知 R3 实验机制");
  return new Set(rules);
}
export function setup(life: LifeConfig, rules: R3Config) {
  life.id += ".r3-v2-" + mechanisms.map(k=>rules.has(k)?"1":"0").join("");
  const social = {minutes:12,channels:["body","speech"],tags:["awake"],interrupt:{minMinutes:6,commitment:12}};
  life.actions["r3-chat"] = {...social,label:"和同学闲聊一会儿"};
  life.actions["r3-browse"] = {...social,label:"结伴逛书店",minutes:22,place:"bookstore",exact:true,facility:"shelves"};
}
export type Method = { id: string; label: string; motive: Motive; actions: readonly string[]; cost: number;
  metric: string; expectedGain: number;
  ready: (attributes: Metrics, resources: Metrics) => boolean;
};
export const methods: Method[] = [
  {id:"cook-from-pantry",label:"用手头食材做一餐",motive:"economize",actions:["cook","eat-home"],cost:0,
    ready:(a,r)=>(r["raw-basic"]??0)>0 && (r.cookware??0)>0 && (r.cny??0)<260 && (a.satiety??100)<64,
    metric:"satiety",expectedGain:15},
  {id:"recover-quietly",label:"留一段时间缓过来",motive:"rest",actions:["rest"],cost:0,
    ready:a=>(a.energy??100)<72,metric:"energy",expectedGain:3},
  {id:"review-notes",label:"把功课重新梳理一遍",motive:"study",actions:["homework"],cost:0,
    ready:a=>(a.energy??0)>39,metric:"study_credit",expectedGain:1},
];
export const motiveNeed: Record<Motive, Axis | null> = {
  rest:"strain",study:null,explore:"variety",economize:null,connect:"company",share:"company",repair:"company","seek-help":null,
};
export const concernRules: Record<string, {label:string; strength:number; motive:Motive; other?:string}> = {
  "chi-distance-mio":{label:"曾经的朋友提议保持一点距离",strength:64,motive:"repair",other:"chinatsu"},
  "chi-distance-private":{label:"顾虑同伴议论，自己提出保持距离",strength:57,motive:"repair",other:"lead"},
  "opening-exclusion":{label:"吃饭和分组时屡次被避开",strength:47,motive:"connect"},
  "campus-incident":{label:"再次经历了起哄与分组排斥",strength:64,motive:"connect"},
  "opening-grades":{label:"老师反馈最近成绩下滑",strength:48,motive:"study"},
  "school-lag":{label:"发现积下的课与作业还没跟上",strength:52,motive:"study"},
  "study-setback":{label:"练习反馈显示，还有几道题没有掌握",strength:61,motive:"study"},
  "project-chi":{label:"小组作业未交齐，在课上被问及分工",strength:37,motive:"study"},
  "project-rina":{label:"自己的分工没完成，小组受批评时被指出",strength:47,motive:"study"},
  "project-overload":{label:"自己承担了额外的小组作业",strength:45,motive:"study"},
  "opening-budget":{label:"生活费要先留够伙食",strength:48,motive:"economize"},
  "budget-tight":{label:"近来实际开支周转吃紧",strength:57,motive:"economize"},
  "teacher-notice":{label:"收到上午课程取消的通知",strength:35,motive:"explore"},
};
export const resolutionTags: Record<string,Motive> = {
  "friend-heard":"repair","studies-steady":"study","budget-steady":"economize","campus-safe":"connect",
};
export const studyApproach=(action:string) => action==="tutoring" ? "guided" :
  action==="homework"||action==="library-study" ? "independent" : null;
