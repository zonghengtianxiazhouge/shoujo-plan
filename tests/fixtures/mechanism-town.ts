import { assembleTown } from "../../src/app/town-session.ts";
import { interactionDefaults } from "../../src/content/interaction-defaults.ts";
import { townLife } from "../../src/content/town/life.ts";
import { schoolPair } from "../../src/content/town/school-pair.ts";
import { RestoreJournal } from "../../src/core/restore-journal.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { registerPairStudy, checkPairSave } from "../../src/interaction/pair-life.ts";

// Component tests can supply structured jobs. Neither test registry is a
// player entry point, a model setting or a readable production save.
export function mechanismTown(){
  const life=townLife();
  life.id+=".mechanisms";
  return assembleTown(life,interactionDefaults());
}

export function hearingStudy(){
  const life=townLife();
  life.id+=".hearing-study";
  const town=assembleTown(life,interactionDefaults()),policy={...schoolPair,life};
  town.options.schoolPair=policy;
  registerPairStudy(town.registry,life,town.options);
  return {...town,restore(snapshot:EngineSnapshot){
    const engine=town.restore(snapshot);
    checkPairSave(snapshot,policy,life,new RestoreJournal(snapshot.journal));
    return engine;
  }};
}
