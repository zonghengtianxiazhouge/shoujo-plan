import type { AttributeReader } from "../../core/registry.ts";
import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import type { InteractionOptions, InteractionState, Turn } from "../../interaction/types.ts";
import { shareTopic } from "../../interaction/relationship.ts";
import { lifeActor } from "../../life/runtime.ts";
import { speechInput } from "../../model/speech-scope.ts";
import { STORY, publishWorldFact } from "../../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../../story/types.ts";
import { canInvite, inviteAgain, lastOf, storyEnabled } from "./episodes.ts";
import { mioPart, publicMoment, rinaPart } from "./moments.ts";
import type { Thread } from "./moments.ts";
import { claims } from "./stories.ts";

const ideas={
  own:"先填自己负责的部分，把莉奈那一栏留给她自己。",
  recheck:"再问问莉奈，能否另找一个放学时间一起核对。",
  seat:"问问千夏，愿不愿意找个午休一起坐坐。",
  teacher:"找一个课后的空当，单独和班主任谈分组。",
  bookmark:"下次读小说时把读到的地方标起来，留着以后聊。",
};
type Idea=keyof typeof ideas;
type Experience={fact:NarrativeFact;thread:Thread;own:string};
function threadOf(f:NarrativeFact):Thread|undefined {
  if(f.kind!=="objective"||f.chain!==null||!f.actors.includes("lead"))return;
  if(["campus-incident","campus-repeated","teacher-listened"].includes(f.tag))return "sheet";
  if(f.tag==="friend-heard")return "lunch";
  return publicMoment(f)?.thread;
}

// Work from her own perceptions, never the hidden reason an activity stopped,
// the omniscient archive caption, or another student's reading of the encounter.
function experienced(s:StoryState,at:number) {
  const seen=new Map(s.observations.filter(o=>o.at<=at&&o.observer==="lead"&&o.channel==="experienced"&&o.fact)
    .map(o=>[o.fact,o.tag]));
  const rows:Experience[]=[];
  for(const fact of s.facts){
    const label=seen.get(fact.id);
    if(!label||fact.at>at)continue;
    const thread=threadOf(fact),own=claims[label];
    if(thread&&own)rows.push({fact,thread,own});
  }
  return rows;
}
function options(read:AttributeReader,t:Turn,at:number) {
  const choices=new Map<Idea,Experience>();
  if(t.actor!=="lead"||!t.input||t.choice||!storyEnabled(read))return choices;
  const s=read(STORY) as StoryState, rows=experienced(s,Math.min(at,t.at));
  const recent=(topic:Thread)=>rows.filter(r=>r.thread===topic).at(-1);
  const add=(key:Idea,r:Experience)=>{
    if(!lastOf(s,"episode-"+key))choices.set(key,r);
  };
  const sheet=recent("sheet"),lunch=recent("lunch"),book=recent("book");
  if(sheet&&!lastOf(s,"work-split-signed")){
    if(["campus-incident","campus-repeated"].includes(sheet.fact.tag)&&!lastOf(s,"teacher-listened")&&canInvite(s,"teacher"))
      add("teacher",sheet);
    const interruption=lastOf(s,"sheet-left","sheet-stopped","sheet-passed","sheet-missed");
    if(interruption&&interruption.at<=t.at&&at-interruption.at<=3*DAY_MS&&
      !s.active["episode-recheck"]){
      if(!lastOf(s,"sheet-own"))add("own",sheet);
      if(canInvite(s,"recheck"))add("recheck",sheet);
    }
  }
  if(lunch&&canInvite(s,"seat")&&["lunch-apart","friend-heard"].includes(lunch.fact.tag))add("seat",lunch);
  if(book&&!lastOf(s,"book-marked")&&(lifeActor({getAttribute:read},"lead").resources.novel??0)>0)add("bookmark",book);
  return choices;
}

function referent(rows:Experience[],words:string,previous:string|undefined,at:number){
  const recent=(topic:Thread)=>rows.filter(r=>r.thread===topic).at(-1);
  if(/(走|离开|跑掉|没等|先回).{0,5}(了|的|吗|啊|呢)|为什么走/.test(words)&&!/千夏|诗织/.test(words)){
    const exit=rows.filter(r=>r.fact.tag==="sheet-left").at(-1);
    if(exit&&(/莉奈/.test(words)||at-exit.fact.at<DAY_MS))return exit;
  }
  if(/莉奈|分工|分组|班主任|那一?栏|表格|那张表|草稿|小组/.test(words))return recent("sheet");
  if(/午饭|午餐|午休|千夏|食堂|同桌/.test(words))return recent("lunch");
  if(/小说|那本书|翻了几页|书签|读到哪|看书|书店|夹.{0,3}便签/.test(words))return recent("book");
  if(/门铃|停电|电池|备用电源/.test(words)&&recent("book")?.fact.tag==="book-marked")return recent("book");
  if(/^(那|然后|后来|结果|她呢|怎么办|怎么样|再后来|之后|所以|还没|要不|先写|咱们练|我陪你练|我们练|你还好|现在呢|还好吗|你会试|试了吗|还记得吗)/.test(words)){
    const prior=rows.find(r=>r.fact.id===previous);
    if(prior)return recent(prior.thread);
    const r=rows.at(-1);
    if(r&&at-r.fact.at<3*3600000)return r;
  }
}

export const townScenes:NonNullable<InteractionOptions["scenes"]>={
  menu(read,t,at){
    return Object.fromEntries([...options(read,t,at).keys()].map(key=>[key,ideas[key]]));
  },
  link(ctx,state,t,idea){
    if(t.actor!=="lead"||t.choice||!t.input||t.receipt?.scope==="outside"||t.receipt?.chain||
      !storyEnabled(ctx.getAttribute))return;
    if(idea){
      const match=options(ctx.getAttribute,t,ctx.nowMs).get(idea.key as Idea);
      if(!match||!supportsIdea(idea.key,idea.quote,t.input))return;
      return {fact:match.fact.id,idea:idea.key};
    }
    const previous=Object.values(state.turns).filter(p=>p.actor===t.actor&&p.reply&&p.reply.at<=t.at&&t.at-p.reply.at<6*3600000).at(-1);
    const words=String(speechInput(t.input,t.receipt?.scope).input);
    const hit=referent(experienced(ctx.getAttribute(STORY) as StoryState,t.at),words,previous?.receipt?.scene?.fact,t.at);
    if(hit)return {fact:hit.fact.id};
  },
  view(read,t,at){
    const link=t.receipt?.scene;
    if(t.actor!=="lead"||(!link&&(t.input!==null||t.topic!==shareTopic))||!storyEnabled(read))return;
    const story=read(STORY) as StoryState;
    const rows=experienced(story,Math.min(t.at,at));
    const row=link?rows.find(r=>r.fact.id===link.fact):rows.at(-1);
    if(!row||(!link&&at-row.fact.at>90*60000))return;
    const before=rows.filter(r=>r.thread===row.thread&&r.fact.order<row.fact.order).at(-1);
    const episode:Record<string,Json>={own:row.own,daysAgo:Math.floor(at/DAY_MS)-Math.floor(row.fact.at/DAY_MS)};
    if(publicMoment(row.fact)?.paper==="both")episode.sheet={澪:mioPart,莉奈:rinaPart};
    if(before)episode.earlier=before.own;
    const pending=row.thread==="sheet"?lastOf(story,"episode-own","sheet-own","work-split-signed"):
      row.thread==="book"?lastOf(story,"episode-bookmark","book-marked"):undefined;
    if(pending&&pending.at<=at&&pending.tag.startsWith("episode-"))
      episode.agreedToTry=pending.tag==="episode-own"?ideas.own:ideas.bookmark;
    const key=link?.idea as Idea|undefined;
    return {episode,...(key?{proposal:{key,action:ideas[key]}}:{})};
  },
  adopt(ctx,life,t){
    const link=t.receipt!.scene!,key=link.idea as Idea;
    if(options(ctx.getAttribute,t,ctx.nowMs).get(key)?.fact.id!==link.fact)throw Error("已经不能接受这次提议");
    const plan=publishWorldFact(ctx,life,{tag:"episode-"+key,place:null,actors:["lead"],importance:1,
      causeIds:[link.fact],data:{turn:t.id}});
    if(key==="teacher"||key==="seat"||key==="recheck")inviteAgain(ctx,life,key,plan.id);
  },
};

// Quoting an idea, rehearsing it or asking whether it happened isn't proposing it.
const topic:Record<Idea,RegExp>={
  own:/自己|你的|你那|你负责|留空|空着|留给她|留白/,
  bookmark:/书签|便签|纸条|页|记号|读到|标一下/,
  recheck:/莉奈|她|核对|分工/,
  teacher:/班主任|老师/,
  seat:/千夏|午饭|午休|午餐|食堂/,
};
export function supportsIdea(key:string,quote:string,text:string){
  if(!Object.hasOwn(topic,key)||!topic[key as Idea].test(quote))return false;
  if(key==="own"&&/作文|作业|日记|小说|信封|申请书/.test(quote)&&!/分工|那栏|那一栏|表格/.test(quote))return false;
  // “别替她填” limits a positive suggestion to one's own column; it isn't
  // a refusal to write one's own part. It cannot be the sole instruction.
  const words=key==="own"&&/自己|你负责|你的|你那/.test(quote)?
    text.replace(/(别|不要)(替|帮)(她|莉奈)(写|填)/g,""):text;
  return !/如果|假如|假设|比如说|要是|排练|练习|演练|陪你练|(?<!要)不要|别再|不想|不如不|不建议|不用|不必|不会又|是不是|为什么|怎么会|你说过|她说|你打算|你想不想知道|[“「『"]|了[吗没]|过吗|我没让|不是让|她让你|她叫你|别.{0,4}(约|写|填|问|放|夹|找)/.test(words);
}

// An intention is the consequence of one delivered answer, including after a
// manual restore. Don't re-ask a provider, re-evaluate consent or replay a plan.
export function assertSceneReplies(state:InteractionState,story:StoryState){
  const plans=new Map<string,NarrativeFact>();
  for(const f of story.facts){
    if(f.chain!==null||!f.tag.startsWith("episode-"))continue;
    const key=f.tag.slice("episode-".length);
    if(!Object.hasOwn(ideas,key)||f.kind!=="objective"||!f.data||typeof f.data!=="object"||
      Array.isArray(f.data)||typeof f.data.turn!=="string"||plans.has(f.data.turn))
      throw Error("尝试的做法缺少唯一的本人选择");
    plans.set(f.data.turn,f);
  }
  const seen=new Map(experienced(story,Infinity).map(r=>[r.fact.id,r]));
  for(const t of Object.values(state.turns)){
    const link=t.receipt?.scene;
    if(!link)continue;
    const from=seen.get(link.fact);
    if(!from||from.fact.at>t.at||t.actor!=="lead"||link.idea&&!Object.hasOwn(ideas,link.idea))
      throw Error("来话引用了不属于当时的经历");
    if(!t.reply?.takeIdea)continue;
    const plan=plans.get(t.id);
    if(!plan||plan.tag!=="episode-"+link.idea||plan.at!==t.reply.at||plan.actors.length!==1||plan.actors[0]!=="lead"||
      plan.causes.length!==1||plan.causes[0]!.id!==from.fact.id)
      throw Error("做法与本人答应尝试的内容不一致");
    plans.delete(t.id);
  }
  if(plans.size)throw Error("存在未经本人同意的做法");
}
