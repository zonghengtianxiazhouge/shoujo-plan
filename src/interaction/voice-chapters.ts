import type { Tag, VoiceBook, VoiceEntry } from "./voice-book.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import { dayOf } from "./voice-memory.ts";
import { trialOf } from "./voice-scenes.ts";
import { speech } from "./voice-speech.ts";
import type { Turn } from "./types.ts";

type Phase="M0"|"M1"|"M2"|"M3"|"M4"|"M5"|"M6";
type Path="A"|"B"|"C"|"D"|"E";
type Crossing="met"|"pickedUp"|"space"|"guarded"|"ease";
type Leaf={title:string;text:string};
export type Chapters={
  main:Record<Phase,Leaf>; paths:Record<Path,Leaf>; crossings:Record<Crossing,Leaf>;
};
export type Chapter={
  phase:Phase; days:number; anchor:string; reason:string; path?:Path;
  titles:string[]; body:string; notes:string[]; sight:boolean;
};

// Read the encounter tape in its own order, not the clock or a relationship
// meter. The current reply does not exist yet. Hearing and a returned exchange
// are distinct milestones; repeated lines cannot mint additional shared days.
export function historyOfVoice(prior:Turn[],now:Turn|undefined,at:number){
  let phase:Phase="M0",anchor="",reason="还没听过";
  const days=new Set<number>(),connections=new Set<number>();
  let lastChange=-1,spoken=false,question=false,firstDay=-1,calledOn=-1;
  const walk=(turn:Turn,current:boolean)=>{
    const line=heardDialogue(turn,at);
    const done=!current&&turn.reply&&turn.reply.at<=at?turn.reply:undefined;
    const personal=!turn.pointedAt&&!turn.choice&&!turn.receipt?.chain&&!turn.receipt?.scene&&
      (turn.receipt?.scope==="personal"||typeof turn.receipt?.scope==="object"&&!turn.receipt.scope.past?.length);
    const when=turn.receipt?.at??turn.at,day=dayOf(when);
    const move=(to:Phase,why:string)=>{phase=to;anchor=turn.id;reason=why;lastChange=day;};
    if(line&&phase==="M0")move("M1","第一次听见");
    else if(line&&phase==="M1"&&spoken)move("M2","自己开口之后有了回音");
    else if(line&&personal){
      const contrast=turn.encounter?.answer&&turn.encounter.answer.guess!=="pass"||turn.encounter?.sky;
      const earlierDays=days.size-Number(days.has(day));
      if(phase==="M2"&&(contrast||question||earlierDays>0))
        move("M3",contrast||question?"有一件能自己核对的事":"隔天又接上了话");
      else if(day>lastChange){
        if(phase==="M3"&&earlierDays>=2)move("M4","不止一天互相说过话");
        else if(phase==="M4"&&(earlierDays>=6||earlierDays>=4&&connections.size>=2))
          move("M5","在不同的日子又找到了彼此");
        else if(phase==="M5"&&day-firstDay>=14&&(earlierDays>=14||earlierDays>=10&&connections.size>=3))
          move("M6","经过两周仍有来往");
      }
    }
    if(line&&personal){
      if(calledOn===day||turn.encounter?.pick&&turn.encounter.pick.answer!=="pass")connections.add(day);
      calledOn=-1;
      if(done){
        days.add(day);
        if(firstDay<0)firstDay=day;
      }
    }
    if(done&&(line||turn.encounter?.occasion)){
      spoken=true;
      if(turn.input===null&&turn.encounter?.occasion)calledOn=dayOf(done.at);
      if(trialOf(turn)||turn.encounter?.sky)question=true;
    }
  };
  for(const t of prior)walk(t,false);
  if(now)walk(now,true);
  return {phase:phase as Phase,days:days.size,anchor,reason};
}

export function readChapter(book:VoiceBook,prior:Turn[],now:Turn,at:number,tags:Set<Tag>,entries:VoiceEntry[],words:string,
  reflected=false){
  const progress=historyOfVoice(prior,now,at);
  const {phase}=progress, volume=book.chapters, w=book.life;
  const topic=now.receipt?.association?.topic,said=speech(book,now,words);
  const identity=topic?topic==="identity":/神明|神仙|上帝|身份|你是谁|我是谁|我叫什么|你信我|我的来历|你觉得我是什么/u.test(words);
  const weather=tags.has("changedSky")||now.encounter?.occasion?.why==="weather"||
    (topic?topic==="weather":w.memory.weather.test(words))&&prior.some(t=>t.encounter?.sky);
  const sight=tags.has("initiative")||!!now.encounter?.answer||said.claimSight||said.inviteTest||
    (topic?topic==="sight"||topic==="privacy":
    w.boundary.test(words)||w.askToLook.test(words)||w.memory.sight.test(words)||
    /你信不信|你信我|你现在信|看见我|看我|挥手|点头|摇头|比心|再试|再猜|你猜|蒙的/u.test(words)||
    !!now.encounter?.stage&&!!book.actions[now.encounter.stage.action]?.test(words));
  const contact=phase==="M1"||phase==="M2"||(topic?topic==="voice":/听得见|听见|在哪|声音|谁在|幻听/u.test(words));
  const subset=entries.filter(e=>{
    switch(e.slot){
      case "self":return identity||phase==="M1";
      case "identity":return identity;
      case "ability":return weather||identity;
      case "ear":case "contact":return contact||sight;
      case "view":case "sight":return sight;
      case "privacy":return sight;
      case "company":return !reflected;
      case "intent":return !reflected&&(said.care||said.press||/觉得我|对我|讨厌我/u.test(words));
      // The precise last contact is in the lived facts. A second, vague
      // suggestion of a long absence can contradict an ordinary yesterday.
      case "return":return false;
      default:return true;
    }
  });
  const pages=[volume.main[phase]];
  let path:Path|undefined;
  if(phase==="M3"){
    path=tags.has("space")&&sight||(topic?topic==="privacy":w.boundary.test(words))?"D":
      identity&&tags.has("divine")?"C":sight||weather?"E":
      tags.has("uncertain")&&!tags.has("matched")&&contact?"A":"B";
    pages.push(volume.paths[path]);
  }
  const crossing:Crossing|undefined=tags.has("kept")&&now.receipt&&prior.at(-1)?.encounter?.occasion?.why==="visit"?"met":
    now.encounter?.occasion?.why==="return"?"pickedUp":tags.has("space")&&sight&&path!=="D"?"space":
    reflected?undefined:tags.has("guarded")?"guarded":tags.has("friend")&&!tags.has("space")&&phase>="M4"?"ease":undefined;
  if(crossing)pages.push(volume.crossings[crossing]);
  const chapter:Chapter={...progress,...path?{path}:{},sight,titles:pages.map(p=>p.title),
    body:pages.map(p=>p.text).join("\n\n"),notes:subset.map(e=>e.id)};
  return {chapter,subset};
}
