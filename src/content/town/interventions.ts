import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import { dayNumber } from "../../life/calendar.ts";
import { weekDay } from "../../life/places.ts";
import { MINUTE } from "../../life/types.ts";

export const supportActions = {
  teacher:{label:"给她和班主任单独聊聊的机会",action:"teacher-talk",place:"library",actors:["lead"],school:true},
  lesson:{label:"给她一次有老师在场的补课机会",action:"tutoring",place:"library",actors:["lead"],school:true},
  family:{label:"给她一个和家里商量伙食费的机会",action:"family-call",place:"room",actors:["lead"],school:false},
  budget:{label:"给她一个整理伙食开支的机会",action:"make-budget",place:"room",actors:["lead"],school:false},
  reading:{label:"让她和诗织有机会交换阅读笔记",action:"shared-reading",place:"library",actors:["lead","shiori"],school:false},
  friend:{label:"给澪和千夏一个好好说话的机会",action:"talk-old-friend",place:"park",actors:["lead","chinatsu"],school:false},
};
export type Support = keyof typeof supportActions;
export function supportPlan(key:Support,now:number,id:string):Json {
  const entry=supportActions[key];
  let day = dayNumber(now);
  const firstMinute = entry.school ? 977 : entry.place === "room" ? 1160 : key === "reading" ? 838 : 1055;
  if (day*DAY_MS+firstMinute*MINUTE<now+45*MINUTE) day++;
  while(entry.school && (weekDay(day)===0 || weekDay(day)===6)) day++;
  while(key === "reading" && weekDay(day)!==0 && weekDay(day)!==6) day++;
  const earliest=Math.ceil((day*DAY_MS+firstMinute*MINUTE-now)/MINUTE);
  return {operations:[{op:"chain.create",id,version:1,deadline:earliest+77,steps:[
    {kind:"invitation",actor:"lead",actors:entry.actors,action:entry.action,places:[entry.place],start:1,end:26,
      earliest,latest:earliest+(entry.school?69:73)},
  ]}]};
}
export function exactTownIntent(text:string):Json|undefined {
  const amount = /^给(?:少女|朝仓澪|澪)\s*([1-9]\d{0,5})\s*元(?:人民币)?[。！]?$/.exec(text.trim());
  if (amount) return {operations:[{op:"resource",actor:"lead",key:"cny",delta:Number(amount[1])}]};
  if (text.trim() === "让澪的公寓下雨") return {operations:[{op:"weather",place:"room",weather:"rain"}]};
  return undefined;
}
