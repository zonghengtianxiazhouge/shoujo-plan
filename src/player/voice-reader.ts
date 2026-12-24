import { voiceTopic, voiceView, type VoiceBook } from "../interaction/voice-book.ts";
import type { InteractionState, Turn } from "../interaction/types.ts";
import { meeting, stamp } from "../interaction/voice-memory.ts";
import { motifNames, pickLine } from "../interaction/voice-scenes.ts";
import { outlook } from "../interaction/voice-outlook.ts";
import { DAY_MS } from "../core/clock.ts";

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
  // A pending news item can arrive on load without anyone speaking. It
  // belongs in the log but has no chapter or listener result of its own.
  const encounters=turns.filter(t=>t.encounter);
  const newest=encounters.at(-1);
  const t=encounters.filter(t=>t.input!==null||t.topic===voiceTopic||t.encounter?.confiding).at(-1)??newest;
  if(!t)return [];
  const v=voiceView(book,state,t,state.jobs["v-"+t.id]!.created), belief=v.prompt.life?.outlook??{};
  const rows=new Map<string,string>();
  const source=(id:string)=>{const p=state.turns[id];return (p?stamp(p.receipt?.at??p.at)+" · ":"")+id;};
  if(t!==newest)rows.set("最近的对话",source(t.id));
  const chapter=v.prompt.chapter;
  if(chapter){
    rows.set("相处到哪儿",chapter.phase+(chapter.path?"-"+chapter.path:"")+"　"+chapter.titles.join(" · "));
    rows.set("进入这一段",chapter.reason+"　"+source(chapter.anchor));
  }
  const personal=v.prompt.life?.personal;
  const assisted=t.receipt?.association;
  if(t.encounter?.confiding)rows.set("想找人说说话",t.silence?"这回没有开口。":t.reply?.text??"还在想。");
  if(assisted){
    const who={speaker:"那头",pair:"两个人",mio:"澪",other:"别人或宠物",unclear:"还不清楚"}[assisted.who];
    const subject={ordinary:"日常",voice:"声音",identity:"身份",sight:"视线",privacy:"界限",weather:"天气",
      visit:"碰面",play:"玩闹",taste:"喜好"}[assisted.topic];
    rows.set("联想",who+" · "+subject+"　"+(assisted.recall.length?"选中 "+assisted.recall.length+" 条候选":"没有选中旧事"));
  }
  if(assisted?.listening!==undefined)
    rows.set("听到的回应",t.listeningTo?"愿意听我说　"+source(t.listeningTo):"没有听出这会儿愿意听我说。");
  if(personal?.impression)rows.set("开口前的看法",personal.impression.text+"　"+personal.impression.from.join("、"));
  if(personal?.echoes.length)rows.set("这次想起的片段",personal.echoes.map(e=>e.text+"　"+e.from.join("、")+
    (e.theirWords?"\n记住的原话：「"+e.theirWords+"」":"")).join("\n\n"));
  const pages=Object.values(state.pages).filter(p=>p.actor===book.actor&&p.review&&p.result).slice(-3).reverse();
  for(const p of pages){
    const o=p.review!.outcome;
    const when=stamp(p.day*DAY_MS).slice(5,10);
    if(!o||"skipped" in o){
      rows.set(when+" 回顾",!o?p.result!.mode==="mock"?"离线日记，未请求回顾":"没有交回私人片段":
        o.skipped==="late"?"迟到，未改变看法":"内容或出处不合要求，未采用");
      continue;
    }
    const parts=o.keep.map(k=>k.text+"　"+k.from.join("、")+(k.quoteFrom?"\n留了原话　"+source(k.quoteFrom):""));
    parts.push(o.impression?(o.impression.text||"收回先前的看法")+"　"+o.impression.from.join("、"):"没有改变看法");
    rows.set(when+(o.cycle?" 一周回顾":" 私下记得"),parts.join("\n\n"));
  }
  const stated=v.sources.get("对方自报的名字"),requested=v.sources.get("对方希望的称呼");
  if(stated)rows.set("那头自报的名字",v.prompt.statedName+"　"+source(stated));
  if(requested)rows.set("那头希望怎么称呼",v.prompt.requestedName+"　"+source(requested));
  const claim=v.sources.get("对方的自称");
  if(claim)rows.set("身份说法","那头自称神明　"+source(claim));
  for(const [key,id] of Object.entries(belief)){
    const r=outlook[key as keyof typeof outlook];
    rows.set(r.axis,r.thought+"　"+source(id));
  }
  const own=t.reaction?.after?t:v.prompt.life?.wish?state.turns[v.prompt.life.wish]:undefined;
  if(own?.reaction?.after){
    const key=own.reaction.after;
    rows.set("当时的打算",(key==="drop"?"先放一放":book.ownTime?.choices[key]?.want)+"　"+source(own.id));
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
