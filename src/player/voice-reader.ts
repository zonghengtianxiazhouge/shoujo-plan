import { voiceView, type VoiceBook } from "../interaction/voice-book.ts";
import type { InteractionState, Turn } from "../interaction/types.ts";
import { meeting, stamp } from "../interaction/voice-memory.ts";
import { motifNames, pickLine } from "../interaction/voice-scenes.ts";
import { outlook } from "../interaction/voice-outlook.ts";

// The ordinary log contains only their shared side, never her provisional
// explanations, her hidden hand, or a page she has not chosen to show.
export function sharedSide(t:Turn){
  const v=t.encounter,pick=v?.pick, drawing=t.reaction?.show?v?.picture:undefined;
  const result=pick?pickLine(pick):drawing?"澪翻到画着"+motifNames[drawing.motif]+"的那一页。":
    v?.cancel?"那晚的约定取消了。":"";
  const scene=drawing?"翻开的速写本":v?.cancel?"改天再约":pick&&pick.answer!=="pass"?
    ({duel:"一起猜拳",signal:"两个人的暗号",visit:"明晚见",sketch:"一起选的题材"})[pick.game]:
    v?.answer&&pick===undefined&&v.answer.guess!=="pass"?"那次小小的试探":"";
  return {...(result?{result}:{}),...(scene?{scene}:{}),...(drawing?{drawing:drawing.motif}:{})};
}

// Called only while the opt-in model diagnostics are visible. Show the
// selected projection and the settled delta without revealing hidden choices.
export function voiceReading(book:VoiceBook,state:InteractionState,now:number){
  const turns=Object.values(state.turns).filter(t=>t.actor===book.actor);
  const t=turns.filter(t=>t.encounter).at(-1);
  if(!t)return [];
  const v=voiceView(book,state,t,state.jobs["v-"+t.id]!.created), belief=v.prompt.life?.outlook??{};
  const rows=new Map<string,string>();
  const source=(id:string)=>{const p=state.turns[id];return (p?stamp(p.receipt?.at??p.at)+" · ":"")+id;};
  const claim=v.sources.get("对方的自称");
  if(claim)rows.set("身份说法","那头自称神明　"+source(claim));
  for(const [key,id] of Object.entries(belief)){
    const r=outlook[key as keyof typeof outlook];
    rows.set(r.axis,r.thought+"　"+source(id));
  }
  const next=t.reaction?.reading;
  if(next){
    const r=outlook[next];rows.set(r.axis,r.thought+"　"+source(t.id));
  }
  const appointment=meeting(turns,now);
  if(appointment)rows.set("碰头",stamp(appointment.after)+" 后 · "+
    ({planned:"还没到",now:"这会儿",passed:"这次错过了",met:"听见了来话",cancelled:"已取消"})[appointment.state]);
  rows.set("本轮条目",v.selected.map(e=>e.id).join("、"));
  const recall=v.prompt.life?.recall??[];
  if(recall.length)rows.set("本轮想起",recall.map(e=>stamp(e.at)+" · "+e.from+"　"+e.text).join("\n"));
  if(t.reaction?.later)rows.set("待续","换件事再聊　"+source(t.id));
  if(t.reaction?.remember)rows.set("特意记下",source(t.id));
  if(v.sources.size)rows.set("依据",[...v.sources].map(([event,id])=>event+" → "+id).join("；"));
  return [...rows];
}
