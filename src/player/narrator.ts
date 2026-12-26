import type { SimulationEngine } from "../core/engine.ts";
import type { LifeConfig, Person } from "../life/types.ts";
import { project } from "../life/attributes.ts";
import { interactionView } from "../interaction/state.ts";
import { heardDialogue } from "../interaction/recent-dialogue.ts";
import { stage } from "../interaction/mind/review.ts";
import { progress } from "../interaction/mind/scene.ts";
import { log } from "../interaction/mind/types.ts";
import { storyView } from "../story/runtime.ts";
import { firstEvening } from "../content/town/first-contact.ts";
import { narrator, readings, attitudes } from "./narrator-copy.ts";

// This projection has no command port. Nothing about opening a slip, editing a
// draft or reading a hint is an event in any character's world.
export function hasHeardPlayer(engine:SimulationEngine){
  return Object.values(interactionView(engine).turns).some(t=>t.actor==="lead"&&heardDialogue(t,engine.nowMs));
}

// Opening decisions are intentionally ephemeral. Read only the first exchange:
// later turns can share the same frozen minute after the visit has ended.
export function firstExchange(engine:SimulationEngine){
  const state=interactionView(engine);
  if(state.since!==firstEvening)return;
  // A retry can finish out of submission order. Use the hearing order for
  // the reference, never the private memory text or the unfiltered draft.
  const first=state.memories.lead?.find(m=>m.source==="heard"&&m.at===firstEvening);
  const turn=first&&state.turns[first.original];
  if(!turn||turn.actor!=="lead"||turn.at!==firstEvening||turn.receipt?.at!==firstEvening||
     (turn.reply?.at??turn.silence?.at)!==firstEvening)return;
  const heard=heardDialogue(turn,firstEvening);
  if(heard)return {heard,reply:turn.reply?.text??null};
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
    attitude:attitude(stage(log(engine),hasHeardPlayer(engine)))};
}

export { endsConversation,meetingState } from "../adapters/first-meeting.ts";
