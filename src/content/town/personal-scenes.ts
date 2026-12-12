import { DAY_MS } from "../../core/clock.ts";
import { goalDefinition } from "../../life/goals.ts";
import type { PersonalGoal } from "../../life/goals.ts";
import { goalTags } from "../../story/personal-goals.ts";
import type { StoryState } from "../../story/types.ts";
import type { Experience } from "./experiences.ts";
import { townPersonalRules } from "./goals.ts";

// These are her own intentions, not messages she received from somebody.
// Only the validated program chains can create one. Keep one thread per
// attempt: starting the same goal next week doesn't complete the old one.
const goals=new Map(townPersonalRules.lead!.goals.map(g=>[goalDefinition("lead",g.key),g]));
const reasons:Record<string,string>={
  "近来亲自做过的事":"前几天试过了。还想再来几次，看看能不能坚持。",
  "自己的偏好":"就……我自己挺喜欢的。想给它多留一点时间。",
  "手头开支":"手头的钱得省着点用呀。能自己做，就少在外面买一次。",
  "日记里的打算":"写日记的时候想到了。写都写下来了，想试试看。",
  "自己回想后的打算":"我自己想了一阵，想试试这样过几天。",
};
export type Aim={key:string;why?:string;finished:boolean};
function said(goal:PersonalGoal,tag:string,step:number){
  const {key,label}=goal;
  switch(tag){
    case goalTags.adopted:return "最近想"+label+"。先试试，不一定每天都做。";
    case goalTags.putAside:case goalTags.replaced:return "之前不是想"+label+"吗？这件事，我想先放一放。";
    case "intention-unfinished":return "本来想"+label+"。这几天没能照原先想的做完。";
    case goalTags.step:
      if(key==="home-meals"&&goal.daysNeeded===3)return step===1?"我想多给自己做几顿热饭。已经自己开过一回火啦。":
        "又给自己做了一顿饭。分开两天做的，还差一天就够了。";
      if(key==="sketch-pages")return "想给平常的日子画两页速写。已经动笔了，改天再添几笔。";
      if(key==="book-notes")return "想给自己留点时间读书。已经读了一回，下次不用一口气看完。";
      return "我在试着"+label+"。已经开始啦。";
    case goalTags.reached:
      if(key==="home-meals"&&goal.daysNeeded===3)return "这几天里，有三天是我自己开火做的饭。下回想换个做法。";
      if(key==="sketch-pages"&&goal.daysNeeded===2)return "分了两天画速写。平常的日子，好像也挺有东西可画的。";
      if(key==="book-notes"&&goal.daysNeeded===2)return "分了两天读书。原来不用等到空出一整个下午，也能看进去。";
      return "前阵子想"+label+"。真的做到了。";
  }
}

export function personalScenes(story:StoryState,at:number):Experience[]{
  const own=new Map<string,Aim>(),rows:Experience[]=[];
  for(const fact of story.facts){
    if(fact.at>at||!fact.chain?.startsWith("intention-lead-"))continue;
    const chain=story.active[fact.chain]??story.archive[fact.chain];
    const goal=chain&&goals.get(chain.definition);
    if(!chain||!goal||fact.chain!==chain.definition+"-"+Math.floor(chain.origin/DAY_MS))continue;
    const {tag,data}=fact,timeout=tag==="intention-unfinished"&&fact.kind==="timeout";
    if(!timeout&&(fact.kind!=="personal"||fact.actors.length!==1||fact.actors[0]!=="lead"))continue;
    if(!data||typeof data!=="object"||Array.isArray(data))continue;
    if(tag===goalTags.adopted&&data.key===goal.key&&fact.at===chain.origin){
      const why=typeof data.motive==="string"&&Object.hasOwn(reasons,data.motive)?reasons[data.motive]:undefined;
      own.set(fact.chain,{key:goal.key,finished:false,...(why?{why}:{})});
    }
    const aim=own.get(fact.chain);
    if(!aim)continue;
    const doing=tag===goalTags.step||tag===goalTags.reached;
    if(doing&&(!Number.isInteger(data.step)||typeof data.action!=="string"||!goal.actions.includes(data.action)))continue;
    const text=said(goal,tag,Number(data.step));
    if(!text)continue;
    const finished=tag!==goalTags.adopted&&tag!==goalTags.step;
    rows.push({fact,thread:`goal:${fact.chain}`,label:tag,weight:0,own:text,goal:{...aim,finished}});
    if(finished)own.delete(fact.chain);
  }
  return rows;
}
