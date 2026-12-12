import catalog from "./after-school.catalog.json" with {type:"json"};
import draft from "./after-school.draft.json" with {type:"json"};
import {parseSceneCatalog} from "../catalog.ts";
import {compileScene} from "../schema.ts";
import {sceneDigest} from "../scene-media.ts";

// Explicit rehearsal only. Both original people speak; the player cannot supply/change their decision.
// The approved 11 public lines are preserved verbatim. The private 14-line/Cubism package is separate.
export const afterSchoolMedia=catalog.assets.filter(a=>a.purpose!=="actor").map(a=>a.key);
export async function afterSchoolSample(){return compileScene(draft,parseSceneCatalog(catalog),sceneDigest);}

/** Formal world staging. The names/action are from the registered committed
 * outcome; never reuse the rehearsal's imagined dialogue as a canonical fact. */
export async function afterSchoolLive(timelineId: string, factId: string){
  const snapshot = draft.contentSnapshot;
  const select=(id:string)=>snapshot.commands.find(command=>command.id===id)!;
  const stage=select("classroom");
  const resultLine="confirmed-result";
  const commands=[
    stage,select("ambient-start"),
    {id:"confirmed-visit",kind:"line",style:"narration",text:"放学后，澪和莉奈留在教室核对分工。"},
    select("turn-paper"),
    {...stage,id:"confirmed-paper",framing:"wide"},
    {id:resultLine,kind:"line",style:"narration",text:"两人各自把负责的部分写在同一页上。"},
  ];
  const scene=await compileScene({
    ...draft, timelineId, sceneInstanceId:"work-table:"+factId,sceneId:"work-table-completed", mode:"live",sourceFactIds:[factId],
    contentSnapshot:{...snapshot,title:"放学后的分工",commands},
  },parseSceneCatalog(catalog),sceneDigest);
  return {scene,catalog,resultLine};
}
