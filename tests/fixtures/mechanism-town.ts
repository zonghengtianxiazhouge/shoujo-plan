import { assembleTown } from "../../src/app/town-session.ts";
import { interactionDefaults } from "../../src/content/interaction-defaults.ts";
import { townLife } from "../../src/content/town/life.ts";

// Component tests can supply structured jobs. This test registry isn't a
// player entry point, a model setting or a readable production save.
export function mechanismTown(){
  const life=townLife();
  life.id+=".mechanisms";
  return assembleTown(life,interactionDefaults());
}
