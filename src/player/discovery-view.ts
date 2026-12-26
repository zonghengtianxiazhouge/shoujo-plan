import { createDiscovery, discoveryPreferences } from "./discovery.ts";
import type { PowerAvailability } from "./discovery.ts";
import type { PlayerRuntime } from "./runtime.ts";
import { element, setText } from "./reading-elements.ts";

const noPowers:PowerAvailability = {rain:false,grantCoins:false,opportunity:false};

export function createDiscoveryView(root:HTMLElement, world:PlayerRuntime, fresh:boolean, redraw:()=>void) {
  let storage:Storage|undefined;
  try { storage = localStorage; } catch { /* Keep preferences only for this page. */ }
  const prefs = discoveryPreferences(storage), guide = createDiscovery();
  const search = <T extends HTMLElement = HTMLElement>(selector:string) => root.querySelector<T>(selector)!;
  const town = search<HTMLButtonElement>('[data-page="town"]');
  const diary = search<HTMLButtonElement>('[data-page="diary"]');
  const diaryLabel=diary.ariaLabel;
  const book = search<HTMLButtonElement>('[data-page="scrapbook"]');
  const archive = search<HTMLButtonElement>('[data-page="archive"]');
  const powerButton = search<HTMLButtonElement>("#power");
  const dot = element("span","unread-dot");
  dot.setAttribute("aria-hidden","true");dot.hidden = true;
  diary.append(dot);
  const notifications = element("div","town-notices"), runtimeNotice = search("#runtime-notice");
  const guideBar = element("div","town-discovery");
  const hint = element("span","town-discovery-hint"), powerNotice = element("span","town-discovery-power");
  const hintRow = element("div","town-discovery-row"), powerRow = element("div","town-discovery-row");
  const skip = element("button","text-button","跳过引导"), dismiss = element("button","text-button","知道了");
  skip.type = dismiss.type = "button";
  powerNotice.setAttribute("role","status");
  hintRow.append(hint,skip);powerRow.append(powerNotice,dismiss);
  hintRow.hidden = powerRow.hidden = guideBar.hidden = true;
  guideBar.append(hintRow,powerRow);
  runtimeNotice.before(notifications);notifications.append(runtimeNotice,guideBar);
  const events = new AbortController(), options = {signal:events.signal};
  search(".shell-compose").addEventListener("focusin",event=>{
    if (!(event.target instanceof HTMLTextAreaElement)) return;
    guide.writing();redraw();
  },options);
  skip.onclick = () => { guide.skip();prefs.skip();redraw();search("#page-heading").focus({preventScroll:true}); };
  dismiss.onclick = () => { guide.dismissPower();redraw();search("#page-heading").focus({preventScroll:true}); };
  const scripted = world.opening;
  let id:string|undefined, guided=false, available = {town:true,records:true,power:false};
  const allows = (route:string) => route === "town" ? available.town : route === "power" ? available.power :
    route === "diary" || route === "scrapbook" || route === "archive" ? available.records : true;

  return {
    allows,
    refresh(time:number, active:string, powers:PowerAvailability = noPowers, narratorBusy=false) {
      const live = world.timelines?.choices()[0];
      if (!live) return false;
      if (id !== live.origin.id) {
        guided = prefs.begin(live.origin.id,live.origin.parent,fresh && id === undefined);
        id = live.origin.id;
      }
      const journal = world.game?.journal();
      const result = guide.read({lineage:id,guided,start:live.from,time,
        contact:world.opening ? "opening" : scripted || journal?.conversation.some(t=>!!t.input?.trim()) ? "met" : "watching",
        diaryDates:journal?.diaryEntries.filter(p=>p.complete && !!p.text.trim()).map(p=>p.date) ?? [],
        powers}, active, prefs.skipped);
      const changed = available.town !== result.town || available.records !== result.records || available.power !== result.power;
      available = result;
      town.hidden = !result.town;diary.hidden = book.hidden = archive.hidden = !result.records;
      powerButton.hidden = !result.power;
      dot.hidden = !result.records || !result.unread;
      if (result.records && result.unread) diary.setAttribute("aria-label","日记，有新日记");
      else diary.ariaLabel=diaryLabel;
      // Keep the latest factual cue through redraws; never replay old history or interrupt recovery.
      const mayShow = active === "observe" && !world.catchingUp && !world.ended && !world.returnReview && !narratorBusy;
      hintRow.hidden = !mayShow || !result.hint || !!result.powerNotice;
      powerRow.hidden = !mayShow || !result.powerNotice;
      guideBar.hidden = hintRow.hidden && powerRow.hidden;
      setText(hint,result.hint);
      setText(powerNotice,result.powerNotice);
      return changed;
    },
    destroy() { events.abort(); },
  };
}
