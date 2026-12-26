import { startTown } from "../player/town-entry.ts";
import { startLife } from "./launch.ts";
import { scheduleOpening } from "./opening-surface.ts";
import { assembleStage } from "./stage.ts";

const desktop=location.protocol==="shoujo:";
startLife(startTown,desktop?()=>scheduleOpening("prologue",assembleStage):undefined);
if(desktop)scheduleOpening("title");
