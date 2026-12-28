import { WebCache } from "../adapters/web-cache.ts";
import { openTownCache } from "../adapters/town-cache.ts";
import { playerRuntime, TOWN_RUNTIME_KEY, TOWN_ARCHIVE_KEY, TOWN_TIMELINES_KEY } from "./runtime.ts";
import { confirmProgress, verifiedOpening } from "./model-entry.ts";
import { showEvening } from "./opening.ts";
import { startTownPlayer, type MountObserver, type MountExperience } from "./text-shell.ts";

export async function startTown(observer:MountObserver, mountExperience:MountExperience|undefined, visit:(()=>Promise<void>)|undefined,
  prologue:readonly string[],preparePrologue?:()=>void) {
  const root=document.getElementById("player")!;
  document.documentElement.setAttribute("data-town","");
  let archiveStore:WebCache|undefined, timelineStore:Parameters<typeof playerRuntime>[7];
  root.hidden=true;
  let current:Awaited<ReturnType<typeof openTownCache>>|undefined;
  let timelines:Awaited<ReturnType<typeof openTownCache>>|undefined;
  try { current=await openTownCache(TOWN_RUNTIME_KEY); } catch { /* Title recovery, never a fresh start. */ }
  try { archiveStore=new WebCache(localStorage,TOWN_ARCHIVE_KEY); } catch { /* Archive remains downloadable. */ }
  try { timelines=await openTownCache(TOWN_TIMELINES_KEY); timelineStore=timelines; } catch {
    try { timelineStore=new WebCache(localStorage,TOWN_TIMELINES_KEY); } catch { /* Keep a session-only shelf. */ }
  }
  // Another window may have entered town while the player was reading.
  const refreshState=async()=>{
    if(!current)throw Error("无法打开本机进度。");
    await current.refresh();
    try { await timelines?.refresh(); } catch { timelineStore=undefined; }
    const source=current.read();
    const fresh=source===null&&archiveStore?.read()===null&&timelineStore?.read()===null;
    return {fresh,source};
  };
  const entry=await verifiedOpening(root,visit,prologue,refreshState,current?.readAuthority);
  if(entry.opening){
    const pages=showEvening(root);
    preparePrologue?.();
    await pages;
    try{await confirmProgress({fresh:true,source:null},refreshState);}
    catch{location.reload();return;} // Reopen the title rather than start over another window's progress.
  }
  root.hidden=false;
  const world=playerRuntime(new Date(),()=>Math.floor(performance.now()),current,false,entry,archiveStore,Date.now,timelineStore);
  const showedOpening=root.classList.contains("town-opening");
  startTownPlayer(world,observer,entry.opening,mountExperience,prologue,entry.fields);
  if(showedOpening&&!world.opening) document.getElementById("page-heading")!.focus({preventScroll:true});
}
