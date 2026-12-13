import { DAY_MS } from "../../core/clock.ts";
import type { Turn } from "../../interaction/types.ts";
import { speechInput } from "../../model/speech-scope.ts";
import { purchaseOffer, usesResult } from "./event-language.ts";
import type { Experience } from "./experiences.ts";

// Item words narrow a question. They never set the price or create a sale.
const items:[RegExp,string[]][]=[
  [/牛奶|草莓奶/,["milk"]],[/布丁/,["pudding"]],[/饮料|咖啡/,["coffee"]],
  [/那本|这本|小说|买书|书店|那书|书花|书多少钱|书价/,["novel"]],
  [/电影|影票/,["ticket"]],[/肥皂|洗漱用品|香皂/,["soap"]],
  [/便当/,["bento"]],[/食堂|午餐|午饭/,["lunch"]],
  [/买菜|食材|那菜|这菜|菜钱|菜呢|菜花/,["staples","fresh"]],
];
const price=/(?:付|花|收|卖|掏|买|结账).{0,6}(?:多少|几块|几元)|实付|小票|价钱|价格|多少钱|几块钱|多贵|贵不贵|[零一二两三四五六七八九十\d]+(?:块|元)(?:一盒|一瓶|一份|钱?(?:对不对|对吧|是吧|是吗|[吗啊吧呀诶呢？?]))/;
const quantity=/(?:多少|几)(?:个?小时|分钟|天|时间|精力|工夫|本|盒|瓶|份|个|斤|杯|次|页|块(?:饼|糖|蛋糕|面包|巧克力))/;
// "多少钱" can inherit the previous subject. "冰淇淋多少钱" cannot.
const opening=/^(?:[诶呀啊咦嗯，, ]|对了|你|刚才|刚刚|那时|当时|昨天|今天|上次|后来|我?记得|不是|难道|所以|再说一遍|说|写着|到底|还是)+/;
const omitted=/^(?:它|买[它的时]|[那这][笔个盒次天回趟]|付|花|收|掏|实付|小票|结账|价[格钱]|多少钱|几块|多贵|贵不贵|[零一二两三四五六七八九十\d])/;
// A price comparison may be personal, the actual question past. Keep both
// in source order after understanding; never put outside text back in.
const wordsOf=(t:Turn)=>String(speechInput(t.input!,t.receipt?.scope).input).trim().replaceAll("\n"," ");
export function paymentQuestion(t:Turn,previous?:Turn){
  if(!t.input||t.choice||t.receipt?.chain||t.receipt?.scope==="outside")return;
  const w=wordsOf(t);
  if(!w||/余额|还剩|生活费|饭钱|伙食费|借钱|给你|送你|差多少|留出|预算|打算|假如|如果|下次|明天|要不要|要不|便签|纸条|「|“/.test(w))return;
  if(quantity.test(w))return;
  if(price.test(w))return w;
  if(previous?.input&&previous.receipt?.scene&&!previous.receipt.scene.idea&&
    /^(?:那|还有|那还有)?.{1,7}呢[?？。]*$/.test(w)&&items.some(([re])=>re.test(w))&&price.test(wordsOf(previous)))return w;
}

// Follow only the requested item and date. A pointing gesture is stricter:
// starting from a later result, only an unambiguous earlier receipt counts.
export function purchaseFor(rows:Experience[],w:string,at:number,prior:string|undefined,pointed=false){
  if(/她|他们|同学|莉奈|千夏|诗织|我买|我付|我花|这周|一星期|合计|总共|一共|书签|笔记本|速写本/.test(w))return;
  const products=items.filter(([re])=>re.test(w));
  if(products.length>1)return;
  const ids=products[0]?.[1];
  if(!ids&&!omitted.test(w.replace(opening,"")))return;
  const day=/前天/.test(w)?2:/昨天|昨晚/.test(w)?1:/今天|刚才(?:买|付)|今早/.test(w)?0:undefined;
  const matches=(r:Experience)=>{
    if(day!==undefined&&Math.floor(at/DAY_MS)-Math.floor(r.fact.at/DAY_MS)!==day)return false;
    const offer=r.action&&purchaseOffer(r.action);
    if(offer)return !ids||ids.includes(offer);
    return (ids?ids.includes("novel"):r.fact.id===prior)&&["book-wait","book-window","book-gift"].includes(r.label);
  };
  if(ids&&!pointed)return rows.filter(matches).at(-1);
  if(!prior)return;
  const byId=new Map(rows.map(r=>[r.fact.id,r]));
  const origin=byId.get(prior);
  if(!origin)return;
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
