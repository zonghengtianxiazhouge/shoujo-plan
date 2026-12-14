import { DAY_MS } from "../core/clock.ts";
import type { VoiceBook } from "./voice-book.ts";
import type { Memento } from "./voice-memory.ts";
import { voiceWindowMs } from "./voice-window.ts";

// Search the actual quote, not its label ("你说过…") or model-generated
// gloss. Chinese question scaffolding alone is not evidence of a shared subject.
function phrases(line:string):string[]{
  return line.toLowerCase().replace(/你还记得|还记得|记不记得|有没有|还记不记得|说过[的吗]?|你记得|告诉[你我]|上[回次]|之前|以前|刚才|那天|今天|昨天|下次|第一次|什么时候|怎么[样称]?|叫什么|是什么|什么|哪[天里个]|别再提|不用记|不要记|忘了|这句话|那句话|这件事|那件事|这句|那句|关于|有一[只个次]|我家|我的|你家|你的|只跟你|记住|记着|帮我|其实|我说|你说|了吗|你吗|知道|哪里/gu," ")
    .match(/[\p{Script=Han}]{2,}|[a-z0-9]{2,}/gu)??[];
}
export function sharesSubject(quote:string,query:string){
  const cues=phrases(query), words=phrases(quote);
  for(const cue of cues){
    if(/^[a-z0-9]/u.test(cue)){if(words.includes(cue))return true;continue;}
    for(let j=1;j<cue.length;j++){
      const pair=cue.slice(j-1,j+1);
      if(words.some(word=>word.includes(pair)))return true;
    }
  }
  return false;
}
export function tasteSubject(line:string){
  return /(?:喜欢|爱|想)(?:的是)?(吃|喝|听|看|玩)/u.exec(line)?.[1];
}

export function recallShared(book:VoiceBook,events:Memento[],now:number,query:string,anchor?:string){
  // Continue an actual thread first. A named subject outranks recency, and
  // recency only breaks ties after there is a reason to remember something.
  const words=book.life.memory, oldest=/第一次|第一句|最早|头一回|头一次|最初/u.test(query);
  const earlier=oldest||/原来|以前|之前|改口前|从前/u.test(query);
  const subject=tasteSubject(query);
  const own=words.reply.test(query)&&(/当时|那会|那天|上次|说过|说了|之前/u.test(query)||oldest);
  const aboutLooking=book.life.boundary.test(query)||book.life.askToLook.test(query)||book.claim.test(query);
  const rows=events.flatMap((e,i)=>{
    const age=(now-e.at)/DAY_MS;
    if(age<0||e.old&&!earlier||e.kind==="taste"&&subject&&e.subject&&subject!==e.subject)return [];
    if(e.kind==="firstHeard"){
      if(own||!oldest||!words.firstHeard.test(query)||!/说了?什么|说过什么|怎么(?:喊|叫)|第一句话|最早说的|说的什么/u.test(query))return [];
      return [{e,i,relevance:5,score:5}];
    }
    if(e.kind==="reply"){
      // "Ask me before looking" may have been spoken without a separate
      // reading. Quote it on-topic; it does not grant or revoke a game action.
      if(!oldest&&aboutLooking&&now-e.at>voiceWindowMs&&e.quote&&book.life.ownBoundary.test(e.quote))
        return [{e,i,relevance:4,score:4+.25/(1+age)}];
      const first=oldest&&/第一句|说了?什么|回了?我?什么|说的什么|问了?我?什么/u.test(query);
      if(!own||!e.quote||!(first?e.first:sharesSubject(e.quote,query)))return [];
      return [{e,i,relevance:5,score:5+.25/(1+age)}];
    }
    if(e.kind==="words"&&!e.chosen&&(now-e.at<=voiceWindowMs||!book.life.recall.test(query)))return [];
    const topic=e.kind==="words"&&e.quote&&sharesSubject(e.quote,query);
    const relevance=e.from===anchor?6:topic?4:words[e.kind].test(query)?3:0;
    if(!relevance)return [];
    const important=e.chosen?.30:e.old&&earlier?.35:0;
    return [{e,i,relevance,score:relevance+important+.25/(1+age)}];
  });
  rows.sort((a,b)=>oldest?b.relevance-a.relevance||a.e.at-b.e.at||a.i-b.i:b.score-a.score||b.i-a.i);
  const kinds=new Set<string>(),typed=rows.some(r=>r.e.kind!=="words");
  return rows.filter(({e})=>{
    if(typed&&e.kind==="words"&&!e.chosen)return false;
    if(kinds.has(e.kind))return false;
    kinds.add(e.kind);return true;
  }).slice(0,2).map(({e})=>e);
}
