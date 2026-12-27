import { crisisFactTitles } from "../content/town/crises.ts";
import { townCards, castIds } from "../content/town/cast.ts";
import { claims, opening } from "../content/town/stories.ts";
import { townSocialRevisionWords } from "../content/town/autonomy.ts";
import { places } from "../content/town/map.ts";
import { experiences } from "../content/town/experiences.ts";
import { factById } from "../content/town/event-flow.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { LifeConfig,Person } from "../life/types.ts";
import { project } from "../life/attributes.ts";
import { socialTags } from "../r3/local-social.ts";
import { localRevisionTags } from "../story/runtime.ts";
import type { AppointmentRevision } from "../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../story/types.ts";
import { archiveText } from "../storage/timeline.ts";

// Continuous values change even without a new event. Never reuse them across
// frames or substitute a live reading for a dated archive portrait.
export function livePerson(engine:SimulationEngine,life:LifeConfig,actor:typeof castIds[number]){
  const person=engine.attribute("life.person."+actor) as Person;
  return {person,values:project(life,person,engine.nowMs)};
}

// A query belongs to one read and one cutoff. A private fact can have an
// inspector title without having a caption. Only validated receipts can put
// an experience in the book, live caption or ordinary archive.
export function eventReceipts(story:StoryState,through:number,edition:1|2|undefined){
  const linked=edition===2;
  const index=new Map(edition?experiences(story,through,linked).map(r=>[r.fact.id,r] as const):[]);
  return (entry:HistoryEntry)=>{
    const p=entry.payload;
    if(entry.id!=="story.fact"||entry.kind!=="note"||entry.atMs>through||
      !p||typeof p!=="object"||Array.isArray(p)||typeof p.id!=="string")return;
    const fact=factById(story,p.id);
    if(!fact||fact.at!==entry.atMs||fact.tag!==p.tag)return;
    const moment=index.get(fact.id);
    const caption=moment?.line?{moment,line:moment.line,quiet:moment.weight<(linked?2:1)}:undefined;
    return {fact,caption};
  };
}

const named:Record<string,string>={
  "private-message-history":"一段私下的聊天","book-gift":"同学把一本小说送给了澪",
  "friendship-choice":"澪和千夏对眼下的关系作出了选择","group-project-history":"上一次小组作业的分工",
};
const localGoals=Object.fromEntries(castIds.flatMap(id=>townCards[id].goals.map(g=>[g.id,g.label])));
const personal=new Set(["intention-adopted","intention-step","intention-target","intention-put-aside","intention-changed","practice-change"]);
for (const f of opening.history) {
  const d=f.data;
  if (!named[f.tag] && d && typeof d==="object" && !Array.isArray(d) && typeof d.description==="string")
    named[f.tag]=d.description;
}
export function factTitle(f:NarrativeFact):string|undefined {
  if (Object.hasOwn(crisisFactTitles,f.tag)) return crisisFactTitles[f.tag];
  if (Object.hasOwn(named,f.tag)) return named[f.tag];
  if (f.tag===socialTags.arranged||f.tag===socialTags.withdrawn||Object.hasOwn(townSocialRevisionWords,f.tag)) {
    const people=f.actors.flatMap(id=>{
      const actor=castIds.find(actor=>actor===id);
      return actor?[townCards[actor].name]:[];
    });
    if(f.tag===socialTags.withdrawn)return people.length===1?people[0]+"撤回了自己的约定":undefined;
    if(f.tag===socialTags.arranged){
      const place=f.place&&places[f.place]?.label;
      return people.length===2&&place?people.join("和")+"约好了在"+place+"见面":undefined;
    }
    if(f.tag===localRevisionTags.revised) {
      const r=(f.data as {revision?:AppointmentRevision}|null)?.revision;
      const old=r&&places[r.oldPlace]?.label, next=f.place&&places[f.place]?.label;
      if(r&&old&&next) {
        const before=new Date(r.oldStart).toISOString(), after=new Date(r.start).toISOString();
        const first=before.slice(5,16).replace("T"," "), second=after.slice(0,10)===before.slice(0,10)?after.slice(11,16):after.slice(5,16).replace("T"," ");
        return (people.length===2?people.join("和"):"双方")+"改约："+first+" · "+old+" → "+second+" · "+next;
      }
    }
    const decision=f.tag===localRevisionTags.revision||f.tag===localRevisionTags.revisionYes||f.tag===localRevisionTags.revisionNo;
    return (decision&&people.length===1?people[0]!:"")+townSocialRevisionWords[f.tag]!;
  }
  if (personal.has(f.tag) && f.data && typeof f.data==="object" && !Array.isArray(f.data) && typeof f.data.description==="string")
    return archiveText(f.data.description.slice(0,240));
  if (f.tag==="intention-unfinished") return "没能在预想的时间里做到";
  if (f.chain && Object.hasOwn(localGoals,f.chain) && /-(?:achieved|reconsidered)$/.test(f.tag))
    return localGoals[f.chain]+(f.tag.endsWith("-achieved")?"已达成":"换了打算");
  return Object.hasOwn(claims,f.tag) ? claims[f.tag] : undefined;
}
// These headings are presentation only. Neither the facts, engine chain definitions nor prior archive rows change.
export const crisisPoems = {
  "campus-crisis":{title:"忧心悄悄，愠于群小",source:"《诗经·邶风·柏舟》",history:"exclusion-history",resolved:"campus-safe",name:"班级",experience:"澪在小组活动中受到排挤。"},
  "friendship-crisis":{title:"同来望月人何处",source:"赵嘏《江楼感旧》",history:"friendship-history",resolved:"friendship-choice",name:"朋友",experience:"千夏提出暂时和澪保持距离。"},
  "study-crisis":{title:"欲渡黄河冰塞川",source:"李白《行路难·其一》",history:"grades-history",resolved:"studies-steady",name:"学业",experience:"老师发现澪近来的成绩有所下滑。"},
  "money-crisis":{title:"留得一钱看",source:"杜甫《空囊》",history:"budget-history",resolved:"budget-steady",name:"开支",experience:"澪需要仔细安排月底前的生活开支。"},
} as const;
const notableHistory:Readonly<Record<string,keyof typeof crisisPoems>>={
  "campus-incident":"campus-crisis","campus-repeated":"campus-crisis","campus-safe":"campus-crisis",
  "lunch-apart":"friendship-crisis","friendship-choice":"friendship-crisis",
  "school-lag":"study-crisis","studies-steady":"study-crisis",
  "budget-tight":"money-crisis","budget-steady":"money-crisis",
};
export function archiveFactTitle(f:NarrativeFact,title=factTitle(f)):string|undefined {
  if (!title) return undefined;
  const id=Object.hasOwn(notableHistory,f.tag) ? notableHistory[f.tag] : undefined;
  return id ? crisisPoems[id].title+" · "+title : title;
}
// All-knowing inspection only. A crisis ending is a world outcome; the
// original experience, like the recent entries, must belong to this actor.
const crises=Object.values(crisisPoems);
const opened=new Map<string,typeof crises[number]>(crises.map(p=>[p.history,p] as const));
const closed=new Map<string,typeof crises[number]>(crises.map(p=>[p.resolved,p] as const));
export function inspectorHistory(story:StoryState,actor:string,through:number) {
  const active=new Map<string,boolean>(),recent:{at:number;title:string}[]=[];
  for(let i=story.facts.length-1;i>=0;i--){
    const f=story.facts[i]!;
    if(f.at>through)continue;
    const own=f.actors.includes(actor),crisis=closed.get(f.tag)??(own?opened.get(f.tag):undefined);
    if(crisis&&!active.has(crisis.history))active.set(crisis.history,f.tag===crisis.history);
    if(own&&recent.length<8){
      const title=factTitle(f);
      if(title)recent.push({at:f.at,title});
    }
    if(recent.length===8&&active.size===crises.length)break;
  }
  const ongoing=crises.flatMap(p=>active.get(p.history)?[{label:p.name,value:p.experience}]:[]);
  return {ongoing,recent};
}
