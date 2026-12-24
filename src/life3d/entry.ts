import {prologue} from "../content/town/prologue.ts";
import {openWalk} from "./walk/entry.ts";
import { startPlayer } from "../player/browser.ts";
import { mountLife } from "./view.ts";

import { mountSceneExperience } from "../presentation/scene-experience.ts";
import {installObservationCast} from "../presentation/observation-cast.ts";
import {createNativePreviewCast} from "../presentation/actors/preview-cast.ts";

installObservationCast((host,record,media,warning)=>createNativePreviewCast(host,{
  portrait:media,gltf:true,...(record.mode==="live"?{resolvedLiveScene:record}:{}),
  diagnostic(info){if(!("code" in info)||["load-failed","webgl-unavailable","webgl-lost"].includes(info.code))warning();},
}));
void startPlayer(mountLife,mountSceneExperience,()=>openWalk(),prologue);
