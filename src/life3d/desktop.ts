import { startTown } from "../player/town-entry.ts";
import { startLife } from "./launch.ts";
import { scheduleOpening } from "./opening-surface.ts";

startLife(startTown);
if(location.protocol==="shoujo:")scheduleOpening();
