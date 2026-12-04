import { officialTown } from "./town-session.ts";
import { experimentalAppraisal } from "../interaction/appraisal.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { registerRevisions, personaSnapshot } from "../content/persona-v2/evolution.ts";
import { readBundle } from "../content/persona-v2/schema.ts";
import { fullPersonaCompiler } from "../model/full-persona.ts";
import type { PersonaExpressionStudy, PersonaTrial, VoiceVariant } from "../model/full-persona.ts";
import { canKeepSilent } from "../interaction/expression-context.ts";

export function personaTown(variant:VoiceVariant="V2", appraisal=false, study?:PersonaExpressionStudy) {
  const town=officialTown({...(appraisal?{appraisalRules:experimentalAppraisal}:{}),...(study?{expressionRevision:"r24" as const}:{})});
  const bundle=readBundle(town.config.life,"lead",town.options.cards!.lead!);
  registerRevisions(town.registry,bundle.card,Boolean(study));
  const practiceLabels=Object.fromEntries((town.config.life.personal?.lead?.practices??[]).map(p=>[p.key,p.label]));
  const compile=fullPersonaCompiler(bundle,variant,study&&{...study,practiceLabels});
  const trial:PersonaTrial={compile(input,context){
    const {state,job}=context;
    if(study&&input.task==="express"&&canKeepSilent(town.options,state.turns[job.owner]!,state,
        {...job,refs:(input.data.evidence as {ref:string}[]).map(e=>e.ref)}))
      input={...input,data:{...input.data,mayKeepSilent:true}};
    return compile(input,context);
  },inputBudget:64_000,maxOutput:4096};
  return {...town,bundle,trial,restore(snapshot:EngineSnapshot){return town.restore(personaSnapshot(bundle.card,snapshot,Boolean(study)));}};
}
