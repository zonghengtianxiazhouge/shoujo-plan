import type { SimulationEngine } from "../core/engine.ts";
import { firstEvening } from "../content/town/first-contact.ts";
import { heardDialogue } from "../interaction/recent-dialogue.ts";
import { interactionView } from "../interaction/state.ts";

// A visit belongs to the live 3D opening, not to its snapshot. Loading the
// same 18:45 world must never re-enable the prompt or recover an old choice.
type Outcome={completed:boolean;remind:boolean};
const visits=new WeakMap<SimulationEngine,{round:number;outcome:Outcome}>();
export function beginMeeting(engine:SimulationEngine){
  visits.set(engine,{round:0,outcome:{completed:false,remind:false}});
}
export function finishMeeting(engine:SimulationEngine){visits.delete(engine);}

function answered(engine:SimulationEngine){
  return Object.values(interactionView(engine).turns).filter(t=>
    t.actor==="lead"&&(t.reply||t.silence)&&heardDialogue(t,engine.nowMs));
}

function outcome(round:number,say:string,next:unknown):Outcome{
  // Unmarked replies (including the desktop example) can still explicitly
  // stop. Never infer willingness from punctuation, a thought or a stage.
  const marked=next==="end"||next==="listen"||next==="unsure";
  const completed=!say||round>=3||next==="end"||round>=2&&next==="listen"||!marked&&endsConversation(say);
  return {completed,remind:!completed&&round===2};
}

// Called synchronously after the ordinary four-field response is published.
// A retry can complete an earlier owner out of insertion order.
export function meetingReply(engine:SimulationEngine,owner:string,next:unknown){
  const visit=visits.get(engine);
  if(!visit||visit.outcome.completed)return;
  const turns=answered(engine),turn=turns.find(t=>t.id===owner);
  if(turn)visits.set(engine,{round:turns.length,outcome:outcome(turns.length,turn.reply?.text??"",next)});
}

export function meetingState(engine:SimulationEngine):Outcome{
  const visit=visits.get(engine);
  if(!visit||engine.nowMs!==firstEvening)return {completed:true,remind:false};
  const turns=answered(engine);
  if(visit.outcome.completed||visit.round===turns.length)return visit.outcome;
  // The unconnected 3D example also publishes real replies, without a model.
  return outcome(turns.length,turns.at(-1)!.reply?.text??"",undefined);
}

// Only react to a published reply, not the player's wording or a private thought.
// A question about a boundary isn't itself a request to end the conversation.
function stopClause(clause:string,final:boolean){
  if(/^(?:晚安|就到这儿?|到此为止|不聊|(?:我)?(?:要|得|先)?睡了)(?:啦|吧|啊|呀|了)?$/u.test(clause))return true;
  // Keep qualifiers like “别说了，我要睡了”, but don't treat “别看，你是谁？” as ending speech.
  const order=clause.trim().replace(/^(?:那|你|给我|麻烦你|请|先|就|快|赶紧|现在|今晚|明晚|也)+/u,"")
    .replace(/(?:了|吧|啊|啦|呀|行吗|好吗|可以吗|听见没|一会儿?)+$/u,"");
  if(/^(?:闭嘴|打住|住口|走开|滚(?:开|出去)?|出去|消失|停(?:下|一停)?|安静(?:点|一点)?)$/u.test(order))return true;
  if(/^(?:我)?不想(?:再)?(?:听|聊|说话|跟你说|和你说)$/u.test(order))return true;
  const refusal=order.match(/^(?:别|不要|不许|不准)(?:再|跟我|和我|对我|继续)*(.+)$/u)?.[1];
  return !!refusal&&(/^(?:说话?|出声|吭声|讲话|聊|烦我|打扰我|找我|喊我|来)$/u.test(refusal)||
    /^(?:看我?|盯着我|偷看|看着我)$/u.test(refusal)&&final);
}
const requestStart=/^(?:那|你|现在|今晚)*(?:能不能|可不可以|能否|可以|能|请|麻烦你)/u;
const requestEnd=/(?:[，,、]\s*)?(?:行不行|好不好|可不可以|行[吗么]|好[吗么]|可以[吗么]|听见没(?:有)?)[啊呀]?$/u;

export function endsConversation(say:string){
  // Keep the punctuation attached. “闭嘴？” echoes a word; “能不能闭嘴？”
  // asks her listener to stop. Only the request itself can count in a question.
  for(const [,body="",punctuation=""] of say.matchAll(/([^。…！？；.!?\n]+)([。…！？；.!?\n]*)/gu)){
    const sentence=body.trim();
    if(/[？?]/u.test(punctuation)){
      const main=sentence.replace(requestEnd,"");
      const last=main.split(/[，,、]+/u).at(-1)!.trim();
      if(main===sentence&&!requestStart.test(last))continue;
      if(stopClause(last.replace(requestStart,"").replace(/[吗么]$/u,""),true))return true;
    }else if(sentence.split(/[，,、]+/u).some((clause,i,list)=>stopClause(clause.trim(),i===list.length-1)))return true;
  }
  return false;
}
