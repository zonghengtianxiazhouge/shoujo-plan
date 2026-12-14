import { DAY_MS } from "../../core/clock.ts";
import { weekDay } from "../../life/places.ts";
import { MINUTE, type LifeConfig } from "../../life/types.ts";
import type { Appointment } from "../../story/types.ts";
import { townLife } from "./life.ts";

const town=townLife();
const unclear={issue:"你想的是哪天、几点呀？挑一个时间，我才好看看能不能去。"};
const unavailable={issue:"那个时间我排不开。咱们换个时候吧。"};
const weekday=/([上下这本]?)(?:周|星期|礼拜)([一二三四五六日天])/g;
const calendar=/(?:(\d{4}|去|今|明)年)?(?:(\d{1,2})月)?(\d{1,2})[日号]/g;
const clock=/(\d{1,2}|十[一二三四五六七八九]?|[一二两三四五六七八九])(?::(\d{2})|[点时](半|一刻|三刻|\d{1,2}|[一二三四五]?十[一二三四五六七八九]?|零[一二三四五六七八九])?分?)/g;
const numbers="零一二三四五六七八九";
const relative=/前天|昨天|今天|明天|后天|昨晚|今晚|明晚|今早|明早/g;
const compact=(input:string)=>input.normalize("NFKC").replace(/\s/g,"").replace(/(\d{4})[./-](\d\d?)[./-](\d\d?)/g,"$1年$2月$3日")
  .replace(/(\d\d?)[./-](\d\d?)/g,"$1月$2日");
// A day or clock on its own isn't permission to schedule anything.
export function shortTime(input:string){
  const line=compact(input);
  if(/[@#]/.test(line))return;
  const s=line.replace(calendar,"@").replace(weekday,"@").replace(relative,"@").replace(clock,"#")
    .replace(/^(?:那就|那|改到|换到|要不|就)?[,、]?/,"").replace(/(?:吧|呢|怎么样|如何|行不行|可以吗|行吗)?[。!?]*$/,"");
  if(/^@(?:放学后|下午|晚上|傍晚|中午|午休|早上|上午)?#?$/.test(s))return "day";
  if(/^(?:下午|晚上|傍晚|中午|午休|早上|上午)?#$/.test(s))return "clock";
}
function numberOf(s:string){
  if(/^\d+$/.test(s))return Number(s);
  if(s.includes("十")){
    const [tens,ones]=s.split("十");
    return 10*numbers.indexOf(tens||"一")+numbers.indexOf(ones||"零");
  }
  return s==="两"?2:numbers.indexOf(s.at(-1)!);
}

// “周三再去” looks ahead; “周三见到了吗” looks back. No explicit
// date, a single day and conflicting/impossible dates are distinct.
export function appointmentDay(input:string,sent:number,direction:"past"|"future"){
  const today=Math.floor(sent/DAY_MS),now=new Date(sent),ahead=direction==="future";
  const dates:number[]=[];
  const words=compact(input).replace(/一点(?=时间|空|儿)/g,"").replace(calendar,(_,year,month,date)=>{
    const m=month?Number(month)-1:now.getUTCMonth(),d=Number(date);
    let y=now.getUTCFullYear();
    if(year)y=year==="去"?y-1:year==="明"?y+1:year==="今"?y:Number(year);
    else if(month){
      const gap=Date.UTC(y,m,d)-today*DAY_MS;
      if(ahead&&gap<0)y++;
      if(!ahead&&gap>0)y--;
    }
    const day=new Date(Date.UTC(y,m,d));
    dates.push(day.getUTCMonth()===m&&day.getUTCDate()===d?day.getTime()/DAY_MS:NaN);
    return "";
  }).replace(weekday,(_,week,name)=>{
    const n="一二三四五六日".indexOf(name==="天"?"日":name);
    const monday=today-(weekDay(today)+6)%7,day=monday+n;
    let shift=week==="下"?7:week==="上"?-7:0;
    if(!week&&ahead&&day<today)shift=7;
    if(!week&&!ahead&&day>today)shift=-7;
    dates.push(day+shift);
    return "";
  }).replace(relative,name=>{
    dates.push(today+"前昨今明后".indexOf(name[0]!)-2);
    return name.endsWith("晚")?"晚上":name.endsWith("早")?"早上":"";
  });
  const day=dates[0];
  return {words,day:day!==undefined&&(!Number.isFinite(day)||dates.some(d=>d!==day)||/大后天|大前天|下下|上上/.test(input))?null:day};
}

type WindowRule={action:string;start:number;end:number;day:"today-if-free"|"tomorrow"|"retry";school?:boolean;avoidClub?:boolean};

// A request narrows an existing activity window. It never reserves a slot.
// Resolve “明天” when the player spoke and measure delays from the reply.
export function windowFor(rule:WindowRule,input:string,sent:number,now:number,life:LifeConfig=town){
  const duration=life.actions[rule.action]!.minutes;
  const today=Math.floor(sent/DAY_MS),current=Math.floor(now/DAY_MS);
  const weekend=(d:number)=>weekDay(d)===0||weekDay(d)===6;
  // The money is for next week, not a request to do the arithmetic then.
  const line=rule.action==="make-budget"?input.replace(/[下这本]周(?=的?(?:饭钱|吃饭|伙食|生活费|开支|预算))/g,""):input;
  const {words,day:requested}=appointmentDay(line,sent,"future");
  const times=[...words.matchAll(clock)];
  const rest=words.replace(clock,"#");
  if(requested===null||times.length>1||/周|星期|礼拜|年|月|[日号]|[:\d]|[一二三四五六七八九十几]点|#(?:之?[前后]|左右|到|多|半|[一二三四五六七八九十])/.test(rest))return unclear;
  const early=/上午|早[上晨]|明早|凌晨/.test(words);
  const evening=/晚上|傍晚/.test(words),afternoon=words.includes("下午"),noon=/中午|午休/.test(words);
  if([early,evening,afternoon,noon].filter(Boolean).length>1)return unclear;
  const enough=Math.ceil((current*DAY_MS-now)/MINUTE)+rule.end>=duration+20;
  let day=requested??(rule.day==="today-if-free"&&enough?current:current+1);
  if(day<current)return {issue:"这个时间已经过了呀。换一天呢？"};
  if(rule.day==="tomorrow"&&day<=today)return {issue:"今天来不及安排啦。换一天呢？"};
  if(day>today+13)return {issue:"那么远的事我还说不准。等近一点再商量，好吗？"};
  const club=rule.avoidClub&&life.actors.rina!.weekly.find(plan=>plan.id==="club");
  while(rule.school&&(weekend(day)||club&&club.days.includes(weekDay(day)))){
    if(requested!==undefined)return weekend(day)?{issue:"那天是周末。换个上学的日子吧？"}:unavailable;
    day++;
  }
  if(early)return {issue:rule.action==="shared-reading"?"上午我排不开。下午四点多那会儿呢？":"早上我腾不出空来。换个时候吧？"};
  let start=Math.max(rule.start,evening?1080:afternoon?720:noon?660:0);
  let end=Math.min(rule.end,afternoon?1080:noon?840:1440);
  const offset=Math.ceil((day*DAY_MS-now)/MINUTE);
  if(day===current)start=Math.max(start,15-offset);
  if(times.length){
    const [,h,mm,part]=times[0]!;
    let hour=numberOf(h!);
    const minute=mm?Number(mm):part==="半"?30:part==="一刻"?15:part==="三刻"?45:numberOf(part??"0");
    if(hour>23||minute>59)return unclear;
    if((!mm||afternoon||evening)&&hour>=1&&hour<12)hour+=12;
    const exact=hour*60+minute;
    if(exact<start||exact+duration>end)return unavailable;
    start=exact;end=start+duration;
  }
  if(end-start<duration)return unavailable;
  const d=new Date(day*DAY_MS+start*MINUTE);
  const when=requested!==undefined||times.length||afternoon||evening||noon?(d.getUTCMonth()+1)+"月"+d.getUTCDate()+"日"+
    (times.length?" "+d.toISOString().slice(11,16):evening?"晚上":afternoon?"下午":noon?"中午":words.includes("放学")?"放学后":""):undefined;
  return {earliest:offset+start,latest:offset+end,when};
}

export function retryWindow(a:Appointment,input:string,sent:number,now:number,life:LifeConfig=town){
  const opens=life.places[a.places[0]!]!.opens;
  return windowFor({action:a.action,day:"retry",school:a.action==="teacher-talk"||a.action==="tutoring"||a.places.includes("classroom"),
    start:Math.max(opens?.[0]??0,a.action==="tutoring"?971:a.places.includes("room")?1090:960),
    end:Math.min(opens?.[1]??1300,a.action==="tutoring"?1050:1290)},input,sent,now,life);
}
