import { WebCache } from "../adapters/web-cache.ts";
import { openTownCache } from "../adapters/town-cache.ts";
import { playerRuntime, type PlayerRuntime, TOWN_RUNTIME_KEY, TOWN_ARCHIVE_KEY, TOWN_TIMELINES_KEY } from "./runtime.ts";
import { confirmProgress, verifiedOpening } from "./model-entry.ts";
import { isFirstTownVisit, showTownOpening, showEvening } from "./opening.ts";
import { startTownPlayer, type MountObserver, type MountExperience } from "./text-shell.ts";
import { recentDialogueWindow } from "../interaction/recent-dialogue.ts";

const recentTurnsKey = "shoujo.r-series.recent-dialogue.v1";
declare const __SHOUJO_DESKTOP__:boolean;
function recentDialoguePreference() {
  let turns:number=recentDialogueWindow.default;
  try {
    const saved = Number(localStorage.getItem(recentTurnsKey));
    if (Number.isInteger(saved) && saved >= recentDialogueWindow.min && saved <= recentDialogueWindow.max) turns=saved;
  } catch { /* The preview still has a session preference without browser storage. */ }
  return { turns,save(n:number) {
    try { localStorage.setItem(recentTurnsKey,String(n)); return true; }
    catch { return false; }
  } };
}

export async function startTown(observer:(world:PlayerRuntime)=>MountObserver, mountExperience?:MountExperience, visit?:()=>Promise<void>,
  prologue?:readonly string[],preparePrologue?:()=>void) {
  const root=document.getElementById("player")!;
  document.documentElement.setAttribute("data-town","");
  const longDialoguePreview=typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__ ? false : new URLSearchParams(location.search).get("r-series")==="context";
  const previewSuffix = longDialoguePreview ? ".r-series-context" : "";
  let archiveStore:WebCache|undefined, timelineStore:Parameters<typeof playerRuntime>[7];
  let freshTown=false,entry:Awaited<ReturnType<typeof verifiedOpening>>|true;
  root.hidden=true;
  let current:Awaited<ReturnType<typeof openTownCache>>|undefined;
  let timelines:Awaited<ReturnType<typeof openTownCache>>|undefined;
  try { current=await openTownCache(TOWN_RUNTIME_KEY+previewSuffix); } catch { /* Title recovery, never a fresh start. */ }
  try { archiveStore=new WebCache(localStorage,TOWN_ARCHIVE_KEY+previewSuffix); } catch { /* Archive remains downloadable. */ }
  try { timelines=await openTownCache(TOWN_TIMELINES_KEY+previewSuffix); timelineStore=timelines; } catch {
    try { timelineStore=new WebCache(localStorage,TOWN_TIMELINES_KEY+previewSuffix); } catch { /* Keep a session-only shelf. */ }
  }
  // Another window may have entered town while the player was reading.
  const isNew=()=>isFirstTownVisit(current,archiveStore,timelineStore);
  const refreshState=async()=>{
    if(!current)throw Error("无法打开本机进度。");
    await current.refresh();
    try { await timelines?.refresh(); } catch { timelineStore=undefined; }
    return {fresh:isNew(),source:current.read()};
  };
  if(prologue&&!longDialoguePreview){
    entry=await verifiedOpening(root,visit,prologue,refreshState,current?.readAuthority);
    freshTown=entry.opening;
    if(freshTown){
      const pages=showEvening(root);
      preparePrologue?.();
      await pages;
      try{await confirmProgress({fresh:true,source:null},refreshState);}
      catch{location.reload();return;} // Reopen the title rather than start over another window's progress.
    }
  }else{
    entry=true; // Unconnected research previews only.
    if(isNew()){
      await showTownOpening(root,visit,prologue);
      freshTown=(await refreshState()).fresh;
    }
  }
  root.hidden=false;
  const world=playerRuntime(new Date(),()=>Math.floor(performance.now()),current,false,entry,archiveStore,Date.now,timelineStore,
    longDialoguePreview ? recentDialoguePreference() : undefined);
  const showedOpening=root.classList.contains("town-opening");
  startTownPlayer(world,observer(world),freshTown,mountExperience,prologue,entry===true?undefined:entry.fields);
  if(showedOpening&&!world.opening) document.getElementById("page-heading")!.focus({preventScroll:true});
}
