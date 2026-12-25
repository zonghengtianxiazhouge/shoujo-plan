import { DAY_MS } from "../../core/clock.ts";
import type { SimulationContext } from "../../core/registry.ts";
import type { InteractionState, Turn } from "../../interaction/types.ts";
import { speechInput } from "../../model/speech-scope.ts";
import { counterSlip, recentPayments } from "./counter-slip.ts";
import { purchaseOffer, usesResult } from "./event-language.ts";
import type { Experience } from "./experiences.ts";

// Item words narrow a question. They never set the price or create a sale.
const items:[RegExp,string[]][]=[
  [/面包|吐司|小麦之家/,["loaf"]],
  [/牛奶|草莓奶/,["milk"]],[/布丁/,["pudding"]],[/饮料|咖啡/,["coffee"]],
  [/那本|这本|小说|买书|书店|那书|书花|书多少钱|书价/,["novel"]],
  [/电影|影票/,["ticket"]],[/肥皂|洗漱用品|香皂/,["soap"]],
  [/便当/,["bento"]],[/食堂|午餐|午饭/,["lunch"]],
  [/买菜|食材|那菜|这菜|菜钱|菜呢|菜花|买的菜|菜价/,["staples","fresh","pantry"]],
];
const productWords=(w:string)=>items.filter(([re])=>re.test(w)).map(([,ids])=>{
  if(ids.includes("fresh")&&/(?:三|3)(?:餐|顿|份)/.test(w))return ["pantry"];
  if(ids.includes("fresh")&&/新鲜|基础/.test(w))return /新鲜/.test(w)?["fresh"]:["staples","pantry"];
  return ids;
});
const price=/(?:付|花|收|卖|掏|买|结账).{0,6}(?:多少|几块|几元)|实付|小票|价钱|价格|多少钱|几块钱|多贵|贵不贵|[零一二两三四五六七八九十\d]+(?:块|元)(?:一盒|一瓶|一份|钱?(?:对不对|对吧|是吧|是吗|[吗啊吧呀诶呢？?]))/;
const quantity=/(?:多少|几)(?:个?小时|分钟|天|时间|精力|工夫|本|盒|瓶|份|个|斤|杯|次|页|块(?:饼|糖|蛋糕|面包|巧克力))/;
const other=/她|他们|同学|莉奈|千夏|诗织|(?<!告诉)我[买付花]|这周|一星期|合计|总共|一共|书签|笔记本|速写本/;
const lastOne=/^(?:那|那再|再)?(?:上一?[次回]|之前那[次回盒])(?:呢|是多少|多少钱)[?？呀啊。]*$/;
export const comparing=(w:string)=>lastOne.test(w)||/贵了|便宜了|多[付花]了?|少[付花]了?|涨价|降价/.test(w)||
  /上一?[次回]|之前|前一[次回]|两次/.test(w)&&/差了?多少|差了?几块|贵|便宜|一样[贵价]|价钱一样|涨了|跌了/.test(w);
const future=/下一?[次回]|再买|下趟|等.{0,6}(降价|涨价|便宜)/;
const condition=/降价|涨价|打折|便宜|更贵|低于|高于|超过|不到|大于|小于|[零一二两三四五六七八九十\d]+[元块]/;
export const askForReceipt=(w:string)=>future.test(w)&&(price.test(w)||comparing(w)||condition.test(w))&&
  /告诉我|跟我说|和我说|让我知道|说给我听|跟我讲|和我讲|报个信|来找我/.test(w);
export function receiptMatches(row:Experience,w:string){
  if(!row.action||other.test(w)||quantity.test(w)||condition.test(w)||/才|就要|明天|后天|下周/.test(w))return false;
  const offer=purchaseOffer(row.action),products=productWords(w);
  return !!offer&&(products.length?products.length===1&&products[0]!.includes(offer):
    /买(?:它|的?时候|完|了|，|,|再)|下一?[次回](?:记得|再)?(?:告诉我|跟我说|和我说)(?:花|付|价格|价钱|小票|多少钱)/.test(w));
}
// "多少钱" can inherit the previous subject. "冰淇淋多少钱" cannot.
const opening=/^(?:[诶呀啊咦嗯，, ]|对了|你|刚才|刚刚|那时|当时|昨天|今天|上[次回]|后来|我?记得|不是|难道|所以|再说一遍|说好|答应|说|告诉我|跟我说|是|写着|到底|还是)+/;
const omitted=/^(?:它|买[它的时]|[那这][笔个盒次天回趟]|付|花|收|掏|实付|小票|结账|价[格钱]|多少钱|几块|多贵|贵不贵|(?:跟|和|比|比起)上|贵了|便宜了|[零一二两三四五六七八九十\d])/;
// A price comparison may be personal, the actual question past. Keep both
// in source order after understanding; never put outside text back in.
const wordsOf=(t:Turn)=>String(speechInput(t.input!,t.receipt?.scope).input).trim().replaceAll("\n"," ");
// Accept the scrapbook's 12.08 / 2026.12.08 labels as well as spoken
// dates. An amount such as "4.50 元" is not a second date.
const calendarWords=(w:string)=>w.replace(/\s/g,"").replace(
  /(?<![\d.])(?:(\d{4})[./-])?(\d{1,2})[./-](\d{1,2})(?![\d.元块])/g,
  (_,y,m,d)=>(y?y+"年":"")+m+"月"+d+"日");
const literalDate=/(?:(\d+|去|今|明)年)?(?:(\d+)月)?(\d+)[日号]/g;
const dateOnly=new RegExp("^那?"+literalDate.source+"的?呢[？?。]*$");
export function paymentQuestion(t:Turn,previous?:Turn){
  if(!t.input||t.choice||t.receipt?.chain||t.receipt?.scope==="outside")return;
  const w=wordsOf(t);
  if(!w||future.test(w)||/余额|还剩|生活费|饭钱|伙食费|借钱|给你|送你|还差|留出|预算|打算|假如|如果|明天|要不要|要不|便签|纸条|「|“/.test(w))return;
  if(quantity.test(w)||/差多少/.test(w)&&!comparing(w))return;
  const prior=previous?.input?wordsOf(previous):"";
  const aboutPrice=price.test(prior)||comparing(prior)||
    (previous?.opening||dateOnly.test(calendarWords(prior)))&&/\d+ ?[块元]/.test(previous?.reply?.text??"");
  if(aboutPrice&&dateOnly.test(calendarWords(w)))return w;
  if(lastOne.test(w)&&!aboutPrice)return;
  if(price.test(w)||comparing(w)&&(lastOne.test(w)||items.some(([re])=>re.test(w))||
    aboutPrice||t.pointedAt))return w;
  if(previous?.input&&previous.receipt?.scene&&!previous.receipt.scene.idea&&
    /^(?:那|还有|那还有)?.{1,7}呢[?？。]*$/.test(w)&&items.some(([re])=>re.test(w))&&price.test(wordsOf(previous)))return w;
}

// A date-only follow-up can cross a day with no receipt. Carry just the
// item from the last price question, never a prior amount or an old date.
export function paymentQuery(t:Turn,prior:Turn|undefined,state:InteractionState){
  if(!t.input||t.receipt?.scope==="outside")return;
  const dated=!t.pointedAt&&dateOnly.test(calendarWords(wordsOf(t)));
  if(dated&&prior?.input&&!prior.pointedAt&&dateOnly.test(calendarWords(wordsOf(prior)))){
    prior=undefined;
    for(const p of Object.values(state.turns)){
      if(p.id===t.id)break;
      if(p.actor!==t.actor||!p.reply||p.reply.at>t.at||t.at-p.reply.at>2*DAY_MS)continue;
      if(!p.pointedAt&&p.input&&p.receipt?.scope!=="outside"&&dateOnly.test(calendarWords(wordsOf(p))))continue;
      prior=p;
    }
  }
  if(dated&&prior?.receipt?.scope==="outside")return;
  const words=paymentQuestion(t,prior);
  if(!words)return;
  if(!dated||!prior?.input)return {words};
  const before=wordsOf(prior);
  if(other.test(before))return {words};
  return {words,source:prior,items:productWords(before)};
}

const day=(at:number)=>Math.floor(at/DAY_MS);
// A missing date permits the latest receipt. An impossible or ambiguous
// date does not. Use the town's calendar, never the host's local year.
export function paymentDay(w:string,at:number){
  const today=day(at);
  const dates=[...calendarWords(w).matchAll(literalDate)];
  if(!dates.length)return /前天/.test(w)?today-2:/昨天|昨晚/.test(w)?today-1:/今天|刚才(?:买|付)|今早/.test(w)?today:undefined;
  if(dates.length!==1)return null;
  const [,year,month,date]=dates[0]!,now=new Date(at);
  const m=month?Number(month)-1:now.getUTCMonth(),d=Number(date);
  let y=now.getUTCFullYear();
  // In January, “12月8日” means the December just past. Never move
  // an explicitly named year, or search older years for a missing sale.
  if(year==="明")return null;
  if(year==="去"||!year&&month&&Date.UTC(y,m,d)>at)y--;
  else if(year&&year!=="今")y=Number(year);
  const when=new Date(Date.UTC(y,m,d));
  if(when.getUTCFullYear()!==y||when.getUTCMonth()!==m||when.getUTCDate()!==d||when.getTime()>at)return null;
  return day(when.getTime());
}
// Follow only the requested item and date. A pointing gesture is stricter:
// starting from a later result, only an unambiguous earlier receipt counts.
export function purchaseFor(rows:Experience[],w:string,at:number,prior:string|undefined,pointed=false,products=productWords(w)){
  if(other.test(w))return;
  if(products.length>1)return;
  const ids=products[0];
  const on=paymentDay(w,at);
  if(on===null)return;
  if(!ids&&!lastOne.test(w)&&!askForReceipt(w)){
    const words=on===undefined?w:calendarWords(w);
    const rest=words.replace(/^那(?=\d)/,"").replace(literalDate,"");
    if(!dateOnly.test(words)&&!omitted.test(rest.replace(opening,"")))return;
  }
  const matches=(r:Experience)=>{
    const offer=r.action&&purchaseOffer(r.action);
    // An earlier page can anchor an ordinary repeat, not prove its date.
    if(on!==undefined&&(offer?day(r.fact.at)>on:day(r.fact.at)!==on))return false;
    if(offer)return !ids||ids.includes(offer);
    return (ids?ids.includes("novel"):r.fact.id===prior)&&["book-wait","book-window","book-gift"].includes(r.label);
  };
  if(ids&&!pointed)return rows.filter(matches).at(-1);
  if(!prior)return;
  const byId=new Map(rows.map(r=>[r.fact.id,r]));
  const origin=byId.get(prior);
  if(!origin)return;
  // “那12月8日呢？” inherits the item, not the previous receipt's date.
  if(!pointed&&on!==undefined&&origin.action&&purchaseOffer(origin.action))
    return rows.filter(r=>r.action===origin.action&&matches(r)).at(-1);
  if(matches(origin))return origin;
  const sources=new Set([prior]);
  for(let i=rows.length-1;i>=0;i--){
    const r=rows[i]!;
    if(!sources.has(r.fact.id))continue;
    if(r.action&&purchaseOffer(r.action))continue;
    // A plan (e.g. "take a break") may have been suggested while
    // discussing groceries. The new plan is not a use of those groceries.
    for(const id of r.earlier??[]){
      const parent=byId.get(id);
      if(!parent)continue;
      if(r.thread==="book"&&parent.thread==="book"&&r.action==="read"||
        r.action&&parent.action&&usesResult(parent.action,r.action,r.fact.at-parent.fact.at))sources.add(id);
    }
  }
  const exact=rows.filter(r=>sources.has(r.fact.id)&&matches(r));
  if(exact.length===1)return exact[0];
}

// A repeated errand is not a new headline. Use the first witnessed receipt
// as the start of her own record; a pointed-at page is an exact cutoff.
export function paymentAt(history:SimulationContext["historyBetween"],rows:Experience[],row:Experience,
  words:string,at:number,pinned:boolean,compare:boolean){
  const slip=counterSlip(history,row);
  if(!slip)return;
  const on=paymentDay(words,at);
  if(on===null)return;
  const through=pinned?row.fact.at:on===undefined?at:Math.min(at,(on+1)*DAY_MS-1);
  if(pinned&&!compare)return on===undefined||day(through)===on?{slip,at:through}:undefined;
  const first=compare?rows.find(r=>r.action===row.action&&counterSlip(history,r)):row;
  const paid=first&&recentPayments(history,first,through);
  if(!paid||pinned&&paid.latest.at!==through||on!==undefined&&day(paid.latest.at)!==on)return;
  return {slip:{...slip,paid:paid.latest.paid},at:paid.latest.at,previous:compare?paid.previous:undefined};
}
