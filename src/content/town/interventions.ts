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
// Only the dedicated offline oracle uses these forms. Match the whole
// request: a condition, a deadline or an extra demand cannot be dropped.
const subjects:Record<Support,RegExp>={
  teacher:/^(?:单独)?(?:和|跟|找)班主任(?:单独)?(?:聊聊|谈谈|说说)(?:分组(?:的事)?)?$/,
  lesson:/^(?:有老师在场的补课|(?:跟|找|和)老师补(?:一补|补)?课)$/,
  family:/^(?:和|跟)家里(?:人)?(?:打(?:个)?电话[，,]?)?(?:聊聊|谈谈|商量(?:一下)?|说说)(?:伙食费|生活费|饭钱)(?:的事)?$/,
  budget:/^(?:整理|算算|理一理|算一算)(?:下周的?)?(?:伙食开支|伙食费|饭钱)$/,
  reading:/^(?:和|跟)诗织(?:一起)?交换(?:一下)?(?:阅读|读书)笔记$/,
  friend:/^(?:和|跟)千夏(?:好好)?(?:说说话|说话|聊聊|谈谈)$/,
};
export function supportIdea(text:string):Support|undefined{
  const words=text.replace(/\s/g,"").replace(/[。！!？?]$/,"");
  const keys=Object.keys(supportActions) as Support[];
  const exact=keys.find(key=>words===supportActions[key].label);
  if(exact)return exact;
  const request=words.replace(/^(?:能不能|可不可以|希望|我想|请)/,"").replace(/(?:吧|吗)$/,"");
  const give=/^给(?:她|朝仓澪|澪)(?:一?[个次])?(.+)的机会$/.exec(request);
  const letHer=/^让(?:她|朝仓澪|澪)((?:和|跟)(?:诗织|千夏|班主任|家里人?))?有机会(.+)$/.exec(request);
  const subject=give?.[1]??(letHer&&(letHer[1]??"")+letHer[2]);
  if(subject)return keys.find(key=>subjects[key].test(subject));
}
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
export function exactTownIntent(text:string,contextual=true):Json|undefined {
  const amount = /^给(?:少女|朝仓澪|澪)\s*([1-9]\d{0,5})\s*元(?:人民币)?[。！]?$/.exec(text.trim());
  if (amount) return {operations:[contextual ? {op:"gift",actor:"lead",key:"cny",quantity:Number(amount[1])} :
    {op:"resource",actor:"lead",key:"cny",delta:Number(amount[1])}]};
  if (text.trim() === "让澪的公寓下雨") return {operations:[{op:contextual?"weather.override":"weather",place:"room",weather:"rain"}]};
  return undefined;
}
