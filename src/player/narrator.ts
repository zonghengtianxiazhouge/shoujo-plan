import type { SimulationEngine } from "../core/engine.ts";
import type { LifeConfig, Person } from "../life/types.ts";
import { project } from "../life/attributes.ts";
import { interactionView } from "../interaction/state.ts";
import { heardDialogue } from "../interaction/recent-dialogue.ts";
import { stage } from "../interaction/mind/review.ts";
import { progress } from "../interaction/mind/scene.ts";
import { log } from "../interaction/mind/types.ts";
import { storyView } from "../story/runtime.ts";
import { narrator, readings, attitudes } from "./narrator-copy.ts";

// This projection has no command port. Nothing about opening a slip, editing a
// draft or reading a hint is an event in any character's world.
function heard(engine:SimulationEngine){
  return Object.values(interactionView(engine).turns).filter(t=>t.actor==="lead"&&heardDialogue(t,engine.nowMs));
}

export function reading(key:keyof typeof readings,value:number){
  const {thresholds,lines}=readings[key];
  const index=thresholds.findIndex(n=>value<n);
  return lines[index<0?thresholds.length:index]!;
}

export function pressures(p:ReturnType<typeof progress>){
  const resolved=[p.tags.has("budget-steady"),p.safe,!!p.friendship||p.tags.has("friendship-choice"),p.tags.has("studies-steady")];
  return narrator.worries.filter((_,i)=>!resolved[i]).join("、")||narrator.clear;
}

export function attitude(slices:ReturnType<typeof stage>){
  return ["voice","guard","privacy","power"].flatMap(key=>{
    const id=slices.find(s=>s.key===key)?.from;
    return id&&Object.hasOwn(attitudes,id)?[attitudes[id]!]:[];
  });
}

export function narratorNote(engine:SimulationEngine,life:LifeConfig){
  const person=engine.attribute("life.person.lead") as Person;
  const {attributes}=project(life,person,engine.nowMs);
  const body=["energy","satiety","conditioning","money"] as const;
  const rows:{label:string;value:string;line:string}[]=body.map(key=>{
    const value=key==="money"?person.resources.cny!:attributes[key]!;
    return {label:readings[key].label,value:key==="money"?value+" 元":String(Math.floor(value)),line:reading(key,value)};
  });
  const [ease,hope]=readings.heart.label.split(" / ");
  const a=person.mood.lasting.ease!,b=attributes.hope!;
  const first=reading("heart",a),second=reading("heart",b);
  if(first===second)rows.push({label:ease!,value:Math.floor(a)+" · "+hope+" "+Math.floor(b),line:first});
  else rows.push({label:ease!,value:String(Math.floor(a)),line:first},{label:hope!,value:String(Math.floor(b)),line:second});
  return {rows,issues:pressures(progress(storyView(engine),engine.nowMs)),
    attitude:attitude(stage(log(engine),heard(engine).length>0))};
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

export function meetingState(engine:SimulationEngine){
  const turns=heard(engine),entries=log(engine);
  const voice=stage(entries,turns.length>0).find(x=>x.key==="voice")!.from;
  const replies=turns.filter(t=>t.reply);
  const last=turns.at(-1);
  const stopped=!!last?.silence||!!last?.reply&&endsConversation(last.reply.text);
  const completed=stopped||replies.length>=3||replies.length>=2&&voice==="uncertain_real";
  return {completed,remind:!completed&&replies.length===2&&(voice==="first_heard"||voice==="suspect_prank")};
}
