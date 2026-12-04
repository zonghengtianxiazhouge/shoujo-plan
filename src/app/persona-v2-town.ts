import { officialTown } from "./town-session.ts";
import { experimentalAppraisal } from "../interaction/appraisal.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { registerRevisions, personaSnapshot } from "../content/persona-v2/evolution.ts";
import { readBundle } from "../content/persona-v2/schema.ts";
import { fullPersonaCompiler } from "../model/full-persona.ts";
import type { PersonaTrial, VoiceVariant } from "../model/full-persona.ts";

export function personaTown(variant:VoiceVariant="V2", appraisal=false) {
  const town=officialTown(appraisal?{appraisalRules:experimentalAppraisal}:{});
  const bundle=readBundle(town.config.life,"lead",town.options.cards!.lead!);
  registerRevisions(town.registry,bundle.card);
  const trial:PersonaTrial={compile:fullPersonaCompiler(bundle,variant),inputBudget:64_000,maxOutput:4096};
  return {...town,bundle,trial,restore(snapshot:EngineSnapshot){return town.restore(personaSnapshot(bundle.card,snapshot));}};
}
