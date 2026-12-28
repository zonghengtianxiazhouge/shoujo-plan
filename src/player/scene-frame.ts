import skySymbol from "./wind-symbol.html";
import chrome from "./wind-chrome.html";
import { presetRates } from "./pace.ts";
import { icon } from "./icons.ts";

const skyline=chrome.replace("<!-- WIND_SYMBOL -->",skySymbol);
export const sceneRoutes = {observe:"观察",town:"小镇地图",diary:"澪的日记",scrapbook:"我的手账",archive:"生活档案",power:"神谕与权能",settings:"设置"} as const;
export type SceneRoute = keyof typeof sceneRoutes;
export type LeafRoute = Exclude<SceneRoute,"observe">;

export function edgeBar(power=false){
  const type=power?"power":"sheet";
  return `<header class="edge-bar">
    <h2 id="${type}-title" tabindex="-1" class="edge-title">${power?"神谕与权能":""}</h2>
    <nav aria-label="返回"><button type="button" ${power?'id="dismiss" aria-label="关闭权能"':'data-page="observe"'} aria-keyshortcuts="Escape"><kbd>Esc</kbd>返回</button></nav>
  </header>`;
}

const talkMark=`<svg aria-hidden="true" viewBox="0 0 37 34">
<path stroke-width="1.65" d="M24.2 8.1C22 6.8 19.2 6 16 6 8.8 6 3.1 10.7 3.1 17c0 3.7 2.4 7 5.7 8.9l-1.3 5.4 6.1-3.7c.8.2 1.6.3 2.4.3 7.4 0 13-4.9 13-10.9 0-1.1-.2-2.3-.6-3.3"/>
<g fill="currentColor" stroke="none"><circle cx="10.5" cy="17" r="1.27"/><circle cx="16" cy="17" r="1.27"/><circle cx="21.5" cy="17" r="1.27"/><path fill="#ffedbb" d="M30 1q.6 5.2 5 6-4.4.9-5 6-.8-5.1-5-6 4.2-.8 5-6Z"/></g></svg>`;

/** One persistent stage; only the HUD and the reading panels sit above it. */
export const sceneFrame = () => `<a class="skip-link" href="#page-observe">跳到观察</a>
  <h1 id="page-heading" class="scene-visually-hidden" tabindex="-1">观察</h1>
  <div id="scene-stage"></div>
  <p id="episode-line" hidden><span role="status" id="episode-text"></span><button type="button" id="open-still" hidden></button><button type="button" id="ask-about-this" aria-controls="scene-composer" hidden>${icon("speech")}问问她</button></p>
  ${skyline}
  <div id="runtime-notice" class="runtime-notice" hidden><span id="runtime-message" role="status"></span></div>
  <div id="scene-bottom-left" class="scene-hud"><div id="scene-transport" role="group" aria-label="虚拟时间控制">
    <button id="clock-pause" aria-keyshortcuts="Space" type="button" aria-label="暂停时间">${icon("pause")}</button>
    <select id="speed" aria-label="时间倍率" aria-describedby="speed-status">
      ${presetRates.map(rate=>`<option value="${rate}">${rate}×</option>`).join("")}</select>
    <span id="speed-status" class="sr-only" role="status"></span></div></div>
  <div id="model-waiting" role="status" hidden><span>稍等片刻…</span><span class="sr-only">时间已暂停</span><button type="button" id="cancel-model-wait">取消</button></div>
  <div id="scene-bottom-right">
    <button id="scene-live-cue" class="scene-hud hud-round" type="button" hidden></button>
    <button id="scene-talk-toggle" class="scene-hud hud-round" type="button" aria-label="和澪说话" aria-expanded="false" aria-controls="scene-composer" title="和澪说话">${talkMark}<span>和澪说话</span></button>
    <button id="scene-hud-toggle" class="hud-round" type="button" aria-pressed="false" aria-keyshortcuts="H" title="隐藏界面（H）">${icon("observe")}<kbd aria-hidden="true">H</kbd><span>隐藏界面</span></button>
  </div>
  <footer id="scene-composer" class="shell-compose" hidden></footer>
  <dialog id="scene-sheet" class="scene-sheet" aria-labelledby="sheet-title">
    ${edgeBar()}
    <div id="page-host" class="page-host"></div>
    <footer id="leaf-foot" class="leaf-foot">
      <div class="foot-start"></div><div class="foot-end"></div>
    </footer>
  </dialog>`;
