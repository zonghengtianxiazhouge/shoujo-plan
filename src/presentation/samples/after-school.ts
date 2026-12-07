import catalog from "./after-school.catalog.json" with {type:"json"};
import draft from "./after-school.draft.json" with {type:"json"};
import {parseSceneCatalog} from "../catalog.ts";
import {compileScene} from "../schema.ts";
import {sceneDigest} from "../scene-media.ts";

// Explicit rehearsal only. Both original people speak; the player cannot supply/change their decision.
// The approved 11 public lines are preserved verbatim. The private 14-line/Cubism package is separate.
export const afterSchoolMedia=catalog.assets.filter(a=>a.purpose!=="actor").map(a=>a.key);
export async function afterSchoolSample(){return compileScene(draft,parseSceneCatalog(catalog),sceneDigest);}
