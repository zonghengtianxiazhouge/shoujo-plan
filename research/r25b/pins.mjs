import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";

export const p62="41af5dff9558e315ccf82d450450a642a427abba";
export const p64="0716164adc08b8318f5fc2252434dfb6c8854485";
const url=(root,file)=>pathToFileURL(resolve(root,file)).href;
export async function pins(r24,r25){
  const git=(root,...args)=>execFileSync("git",["-c","safe.directory="+resolve(root).replaceAll("\\","/"),"-C",root,...args],
    {encoding:"utf8"}).trim();
  for(const [root,commit] of [[r24,p62],[r25,p64]]){
    assert.equal(git(root,"rev-parse","HEAD"),commit,"实验依赖提交不符");
    assert.equal(git(root,"status","--porcelain","--untracked-files=no"),"","固定依赖中有改动");
  }
  const from24=name=>import(url(r24,name));
  const from25=name=>import(url(r25,"research/r25-first-batch/"+name));
  const [{baseline},{buildKnowledge,actorRequest:freeRequest},{candidate,legacyCheck},{personaTown},{readManualSave,writeManualSave},
    {effectiveCard,PERSONA_STATE},{packet,eligible},{mockSettings},{command},
    {WORK,BEGIN,interactionView},{revisedHearing},{storyView},{modelJson,kinds},{hearingFormat}] = await Promise.all([
      from25("baseline.mjs"),from25("knowledge.mjs"),from25("audit.mjs"),from24("src/app/persona-v2-town.ts"),
      from24("src/storage/schemas.ts"),from24("src/content/persona-v2/evolution.ts"),from24("src/interaction/work.ts"),
      from24("src/model/tasks.ts"),from24("src/interaction/runtime.ts"),from24("src/interaction/state.ts"),
      from24("src/model/speech-scope.ts"),from24("src/story/runtime.ts"),from24("src/model/language.ts"),from24("src/model/r24-contract.ts")
    ]);
  const reference=await baseline(r24), town=personaTown("V2",true,{});
  function cardAt(a,actor=town){
    const card=effectiveCard(actor.bundle.card,a.attribute(PERSONA_STATE),a.nowMs);
    return {...card,authorLanguage:actor.bundle.card.modules.language.entries};
  }
  return {reference, from24, buildKnowledge,freeRequest,candidate,legacyCheck,personaTown,town,cardAt,readManualSave,writeManualSave,
    packet,eligible,mockSettings,command,WORK,BEGIN,interactionView,revisedHearing,storyView,modelJson,kinds,hearingFormat};
}
