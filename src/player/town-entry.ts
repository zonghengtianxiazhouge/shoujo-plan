import { WebCache } from "../adapters/web-cache.ts";
import { openTownCache } from "../adapters/town-cache.ts";
import { playerRuntime, type PlayerRuntime, TOWN_RUNTIME_KEY, TOWN_ARCHIVE_KEY, TOWN_TIMELINES_KEY } from "./runtime.ts";
import { verifiedOpening } from "./model-entry.ts";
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
  let freshTown=false,entry:Awaited<ReturnType<typeof verifiedOpening>>|undefined;
  root.hidden=true;
  let current:Awaited<ReturnType<typeof openTownCache>>|undefined;
  let timelines:Awaited<ReturnType<typeof openTownCache>>|undefined;
  try { current=await openTownCache(TOWN_RUNTIME_KEY+previewSuffix); } catch { /* report through the runtime notice */ }
  try { archiveStore=new WebCache(localStorage,TOWN_ARCHIVE_KEY+previewSuffix); } catch { /* Archive remains downloadable. */ }
  try { timelines=await openTownCache(TOWN_TIMELINES_KEY+previewSuffix); timelineStore=timelines; } catch {
    try { timelineStore=new WebCache(localStorage,TOWN_TIMELINES_KEY+previewSuffix); } catch { /* Keep a session-only shelf. */ }
  }
  // Another window may have entered town while the player was reading.
  const isNew=()=>isFirstTownVisit(current,archiveStore,timelineStore);
  const refresh=async()=>{
    try { await current?.refresh(); } catch { current=undefined; }
    try { await timelines?.refresh(); } catch { timelineStore=undefined; }
    return isNew();
  };
  if(prologue&&!longDialoguePreview){
    entry=await verifiedOpening(root,visit,prologue,isNew(),async()=>{
      const fresh=await refresh();
      try{return {fresh,source:current?.read()??null};}
      catch{return {fresh:false,source:null};} // Let playerRuntime protect the unreadable original.
    },current?.readAuthority);
    freshTown=!!entry&&await refresh();
    if(freshTown){
      const pages=showEvening(root);
      preparePrologue?.();
      await pages;
      freshTown=await refresh();
    }
  }else if(isNew()){
    await showTownOpening(root,visit,prologue);
    freshTown=await refresh();
  }
  root.hidden=false;
  const edition=entry?{opening:freshTown,connection:entry.connection}:true;
  const world=playerRuntime(new Date(),()=>Math.floor(performance.now()),current,false,edition,archiveStore,Date.now,timelineStore,
    longDialoguePreview ? recentDialoguePreference() : undefined);
  const showedOpening=root.classList.contains("town-opening");
  startTownPlayer(world,observer(world),freshTown,mountExperience,prologue,entry?.fields);
  if(showedOpening&&!world.opening) document.getElementById("page-heading")!.focus({preventScroll:true});
}
