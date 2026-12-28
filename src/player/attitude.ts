import type { SimulationEngine } from "../core/engine.ts";
import { circulation } from "../content/town/map.ts";
import { lifeEnvironment } from "../life/runtime.ts";
import { stage } from "../interaction/mind/review.ts";
import { log } from "../interaction/mind/types.ts";
import { interactionView } from "../interaction/state.ts";
import { heardDialogue } from "../interaction/recent-dialogue.ts";

// This is an edition check, not a connection check. Disconnecting or loading
// a manual save must not switch the inspector back to the old trust meter.
export const usesMind=(engine:SimulationEngine)=>
  lifeEnvironment({getAttribute:engine.attribute.bind(engine)})?.circulation===circulation;

const labels={voice:"你的声音",guard:"与你相处",privacy:"私人空间",power:"你的能力"};
const summary:Record<string,string>={
  unaware:"还没有听见",first_heard:"刚听见，还在找声音的来处",
  suspect_hallucination:"怀疑自己听岔了",suspect_prank:"怀疑有人在恶作剧",
  uncertain_real:"知道能隔空接话，来历还不明",awed_unseen:"有些敬畏和局促",steady_presence:"已习惯你的陪伴",
  closed_polite:"客气，但有防备",cracked_wary:"防备松了一点",thawed_honest:"能放松地说真心话",
  over_reliant:"有些过于依赖",re_closed:"又把话收了回去",
  alarmed_watched:"担心被注视",testing_limits:"在试探你能看到什么",
  guarded_rules:"约定了界限，仍有顾虑",respected_space:"感到自己的界限受到了尊重",
  coincidence:"还当是巧合",shaken_power:"难以用巧合解释，有点害怕",
  wary_of_miracle:"相信你的能力，但不敢随便求助",leaning_on_miracle:"开始期盼你再出手"
};

export function describeAttitude(id:string){
  return Object.hasOwn(summary,id)?summary[id]!:id;
}

export function hasHeardPlayer(engine:SimulationEngine){
  const at=engine.nowMs;
  return Object.values(interactionView(engine).turns).some(t=>t.actor==="lead"&&heardDialogue(t,at));
}

// Both the inspector and the narrator translate the same four stage IDs.
// Neither the model's raw reasoning nor its private evidence is a player label.
export function currentAttitude(engine:SimulationEngine){
  return stage(log(engine),hasHeardPlayer(engine)).map(({key,from})=>({key,from}));
}
export function attitudeRows(slices:ReturnType<typeof currentAttitude>){
  return slices.flatMap(({key,from})=>{
    const value=summary[from];
    return value?[{label:labels[key],value}]:[];
  });
}

export function attitudeChanges(engine:SimulationEngine){
  return log(engine).flatMap(entry=>{
    if(entry.kind!=="judge"||entry.actor!=="lead"||!entry.changes.length)return [];
    const changed=new Set(entry.changes.map(c=>labels[c.dimension]));
    return attitudeRows(stage([entry],true)).filter(r=>changed.has(r.label)).map(r=>({
      atMs:entry.at,text:"澪 · "+r.label+"："+r.value
    }));
  });
}
