import { DAY_MS } from "../../core/clock.ts";
import { castIds,townCards } from "../../content/town/cast.ts";
import { canInvite,lastOf } from "../../content/town/episodes.ts";
import { lifeActor } from "../../life/runtime.ts";
import { location } from "../../life/places.ts";
import { MINUTE,type LifeConfig } from "../../life/types.ts";
import { STORY } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { records,type Slot } from "../school-days.ts";
import { activitySlots } from "../pair-life.ts";
import { feasible } from "../school-director.ts";
import { unanswered,noticeFor } from "../school-consent.ts";
import { schoolPair } from "../../content/town/school-pair.ts";
import { stamp } from "./types.ts";
import { stateOf } from "../state.ts";
import { heardDialogue } from "../recent-dialogue.ts";
import { personal,surroundings } from "./memory.ts";
import { person,type Entry,type Cue,type PersonId,type View } from "./types.ts";

export const asleep=(r:View,life:LifeConfig,actor:string)=>lifeActor(r,actor).active.some(a=>life.actions[a.id]?.tags?.includes("sleep"));
export function available(r:View,life:LifeConfig,id:PersonId){
  const p=lifeActor(r,id);
  return location(p)&&!asleep(r,life,id)&&!p.active.some(a=>a.plan||/class$|^exam|^shower|^wash$/.test(a.id));
}
const joint=new Set(["lunch-seat","compare-roles","shared-reading","talk-old-friend","team-project","riverside","shared-notes"]);
export function occasion(r:View,life:LifeConfig,entries:Entry[],social:boolean,fast=false):Cue|undefined{
  const now=r.nowMs,day=Math.floor(now/DAY_MS);
  const turns=entries.filter(e=>e.kind==="turn");
  const used=(key:string)=>turns.some(e=>e.cue.key===key);
  if(social){
    for(const h of entries.slice().reverse()){
      if(h.kind!=="heard"||h.missed||h.stop||now-h.at>3*MINUTE||used(h.id))continue;
      if(available(r,life,h.actor)&&available(r,life,h.peer)&&
        [h.actor,h.peer].every(a=>location(lifeActor(r,a))===h.place))
        return {actor:h.peer,peer:h.actor,scene:"peer",reason:"刚听到对方说话",key:h.id,root:h.root,depth:h.depth+1,fast:h.fast||fast};
    }
    for(const n of unanswered(r,records(r))){
      const key="offer-"+n.id+"-"+n.actor;
      if(!person(n.actor)||used(key)||!available(r,life,n.actor))continue;
      const item=noticeFor(r,n.id,n.actor,life);
      return {actor:n.actor,key,scene:"solo",notice:n.id,reason:"学校在征询你的意愿："+item.when+" "+item.where+" "+item.activity+
        (item.with.length?"，另有"+item.with.join("、")+"受邀。":"。")+"还没定下来。"};
    }
    for(const actor of castIds){
      if(!available(r,life,actor))continue;
      const p=lifeActor(r,actor);
      for(const a of p.active.filter(a=>joint.has(a.id))){
        const peer=castIds.find(id=>actor!==id&&available(r,life,id)&&location(lifeActor(r,id))===p.place&&
          lifeActor(r,id).active.some(b=>b.id===a.id&&b.origin===a.origin&&b.start===a.start));
        const key="shared-"+a.start+"-"+a.id+"-"+a.origin;
        if(peer&&!used(key))return {actor,peer,scene:"peer",key,fast,reason:"刚一起开始："+life.actions[a.id]!.label};
      }
    }
  }
  for(const actor of castIds){
    if(!available(r,life,actor)||actor!=="lead"&&!social)continue;
    const {nearby,public:outside,action,weather}=surroundings(r,life,actor);
    const own=turns.filter(e=>e.actor===actor);
    const last=own.at(-1);
    if(last&&now-last.at<2*MINUTE)continue;
    const {concerns}=personal(entries,actor,now);
    const hour=new Date(now).getUTCHours();
    const waiting=concerns.find(c=>person(c.remind)&&nearby.includes(c.remind)&&available(r,life,c.remind));
    if(social&&waiting&&person(waiting.remind)&&!used("meet-"+waiting.id))
      return {actor,peer:waiting.remind,key:"meet-"+waiting.id,scene:"peer",remind:waiting.remind,fast,
        reason:"碰见了挂念里的人："+waiting.text};
    if(social&&nearby.length&&action&&/^(?:park-bench|sit-cafe|browse-books|rooftop|library-read)$/.test(action.id)&&now-action.start>=MINUTE){
      const peer=nearby.find(id=>available(r,life,id)&&lifeActor(r,id).active.some(a=>a.id===action.id&&now-a.start>=MINUTE));
      const key="meet-"+day;
      if(peer&&!used(key))return {actor,peer,key,scene:"peer",fast,reason:"在这里碰见了"+townCards[peer].name};
    }
    if(outside||!action||!["idle","read","sketch","rest","library-read","listen-rain","park-bench","rooftop","desk-rest","eat-home"].includes(action.id))continue;
    const reason=concerns.find(c=>now-c.at>=5*MINUTE&&(c.remind==="next_free"||c.remind===action.id||
      c.remind==="evening"&&hour>=18||c.remind==="tomorrow"&&day>Math.floor(c.at/DAY_MS)));
    const recognition=actor==="lead"&&Object.values(stateOf(r).turns).some(t=>t.actor===actor&&t.reply&&heardDialogue(t,now));
    if(actor==="lead"&&!recognition)continue;
    const solo=own.slice().reverse().find(e=>e.cue.scene==="solo"&&e.result?.say);
    if(solo&&!own.some(e=>e.at>solo.at&&e.cue.scene==="voice"))continue;
    const hurt=own.slice().reverse().find(e=>e.result?.mood?.intensity==="high"&&e.result.mood.delta<0&&now-e.at<6*60*MINUTE);
    const card=entries.slice().reverse().find(e=>e.kind==="review"&&e.actor===actor&&
      e.value.memory_cards.some(c=>c.scene_tag===action.id||c.scene_tag===weather));
    const trigger=reason??hurt??card;
    if(!trigger||used("solo-"+trigger.id))continue;
    return {actor,scene:"solo",key:"solo-"+trigger.id,reason:reason?.text??(hurt?"还在为刚才的事情难受":"眼前的事勾起了回忆"),
      ...reason?{remind:reason.remind}:{}};
  }
}

export function candidates(r:View,life:LifeConfig,cue:Cue,entries:Entry[]){
  const story=r.getAttribute(STORY) as StoryState;
  const result:{candidateId:string;label:string;slot?:Slot;cancel?:string}[]=[];
  if(cue.notice)return [{candidateId:"attend",label:"愿意参加"},{candidateId:"pass",label:"不参加"}] as typeof result;
  const p=lifeActor(r,cue.actor);
  if(!cue.peer&&location(p)){
    const options=activitySlots(r,life,schoolPair,{actor:cue.actor,place:p.place})
      .filter(slot=>feasible(r,life,cue.actor,slot)).slice(0,4);
    for(const [i,slot] of options.entries())result.push({candidateId:"plan_solo_"+i,
      label:stamp(slot.time)+" 自己去"+life.places[slot.place]!.label+"，"+life.actions[slot.action]!.label,slot});
    for(const c of Object.values(story.active)){
      if(c.id.startsWith("pair-mind-")&&c.slot?.stage==="soft"&&c.slot.actors.length===1&&c.slot.actors[0]===cue.actor)
        result.push({candidateId:"cancel_"+c.id,label:"取消自己"+stamp(c.slot.start)+"的"+life.actions[c.slot.action]!.label,cancel:c.id});
    }
  }
  const seat=lastOf(story,"lunch-apart","friend-heard");
  const heard=entries.find(e=>e.id===cue.key&&e.kind==="heard");
  if(seat&&canInvite(story,"seat")){
    if(cue.actor==="lead"&&cue.peer==="chinatsu"){
      result.push({candidateId:"send_invite",label:"当面问千夏，下个上学日午休要不要去食堂一起坐"});
    }else if(cue.actor==="lead"&&!cue.peer){
      result.push({candidateId:"intend_invite",label:"碰到千夏时考虑邀她下个上学日午休在食堂同坐，尚未开口"});
    }else if(cue.actor==="chinatsu"&&cue.peer==="lead"&&heard?.kind==="heard"&&heard.action==="send_invite"){
      result.push({candidateId:"accept_invite",label:"答应澪这次食堂午休邀请"},{candidateId:"decline_invite",label:"婉拒这次午休"});
    }
  }
  return result;
}
