import {prologue} from "../content/town/prologue.ts";
import {openWalk} from "./walk/entry.ts";
import type { startTown } from "../player/town-entry.ts";
import { mountLife } from "./view.ts";
import { takeOpening } from "./opening-surface.ts";

import { mountSceneExperience } from "../presentation/scene-experience.ts";
import {installObservationCast} from "../presentation/observation-cast.ts";
import {createNativePreviewCast} from "../presentation/actors/preview-cast.ts";

export function startLife(start:typeof startTown,preparePrologue?:()=>void) {
  installObservationCast((host,record,media,warning)=>createNativePreviewCast(host,{
    portrait:media,gltf:true,...(record.mode==="live"?{resolvedLiveScene:record}:{}),
    diagnostic(info){if(!("code" in info)||["load-failed","webgl-unavailable","webgl-lost"].includes(info.code))warning();},
  }));
  void start(()=>mountLife,mountSceneExperience,()=>openWalk(false,undefined,undefined,undefined,undefined,takeOpening()),prologue,preparePrologue);
}
