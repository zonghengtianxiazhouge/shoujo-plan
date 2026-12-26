import { startTown } from "../player/town-entry.ts";
import { startLife } from "./launch.ts";
import { scheduleOpening } from "./opening-surface.ts";

const desktop=location.protocol==="shoujo:";
startLife(startTown,desktop?()=>scheduleOpening("prologue"):undefined);
if(desktop)scheduleOpening("title");
