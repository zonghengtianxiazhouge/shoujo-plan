import { maxClockRate } from "../core/clock.ts";
import { icon, type Icon } from "./icons.ts";

export const sceneRoutes = {observe:"观察",town:"小镇地图",diary:"澪的日记",scrapbook:"我的手账",archive:"生活档案",settings:"设置"} as const;
export type SceneRoute = keyof typeof sceneRoutes;
export const presetRates = [1,6,12,24,30,60];

const leaves: [Exclude<SceneRoute,"observe">|"power", Icon][]=[
  ["town","town"],["diary","memory"],["scrapbook","pencil"],["archive","history"],["power","divine"],["settings","settings"]
];
const wing=`<svg aria-hidden="true" class="folio-wing" viewBox="-40 -18 80 40">
  <path fill="currentColor" d="M-39-16L-10-12 0-4 10-12 39-16 19 4 0 19-19 4ZM-39-8L-21 10-4 20-30 12ZM39-8L21 10 4 20 30 12Z"/>
  <path fill="#252334" d="M-29-12L-8-7 0 12 8-7 29-12 0 16Z"/></svg>`;

function pageButton(id:SceneRoute, label:string, glyph:Icon) {
  return `<button type="button" data-page="${id}" title="${sceneRoutes[id]}" aria-label="${sceneRoutes[id]}">${icon(glyph)}<span>${label}</span></button>`;
}

/** One persistent stage; only the HUD and the paper folios sit above it. */
export const sceneFrame = `<a class="skip-link" href="#page-observe">跳到观察</a>
  <h1 id="page-heading" class="scene-visually-hidden" tabindex="-1">观察</h1>
  <div id="scene-stage"></div>
  <p id="episode-line" hidden><span role="status" id="episode-text"></span><button type="button" id="open-still" data-no-swipe hidden></button><button type="button" id="ask-about-this" aria-controls="scene-composer" data-no-swipe hidden>${icon("speech")}问问她</button></p>
  <header id="scene-facts" class="scene-hud" aria-label="此刻的生活">
    <div class="scene-dateline"><span id="sky-tab" aria-hidden="true"></span><time id="time"></time><span id="date"></span><span id="weather" hidden></span></div>
    <h2 id="hud-place"></h2><p id="hud-action"></p>
  </header>
  <div id="scene-nav-home" class="scene-hud">
    <button type="button" id="folio-toggle" aria-haspopup="dialog" aria-controls="folio-menu" aria-keyshortcuts="Escape">${icon("menu")}菜单<kbd>Esc</kbd></button>
    <nav id="shell-nav" class="scene-nav" aria-label="游戏菜单">
    ${pageButton("town","地图","town")}${pageButton("diary","日记","memory")}${pageButton("scrapbook","手账","pencil")}
    <button type="button" id="power" class="mobile-power" title="神谕与权能" aria-label="神谕与权能">${icon("divine")}<span>神谕</span></button>
    ${pageButton("settings","设置","settings")}
  </nav></div>
  <dialog id="folio-menu" aria-labelledby="folio-heading">
    <div class="folio-edge">
      <header>${wing}<h2 id="folio-heading">菜单</h2><button type="button" id="folio-close" aria-label="关闭菜单">${icon("close")}</button></header>
      <nav aria-label="选择页面">${leaves.map(([id,glyph])=>
        `<button type="button" data-leaf="${id}">${icon(glyph)}${id==="power"?"神谕与权能":sceneRoutes[id]}</button>`).join("")}</nav>
      <svg class="folio-plane" aria-hidden="true" viewBox="0 0 360 94" fill="none">
        <path d="M0 75Q180 104 157 50C138 15 104 92 265 39" stroke="currentColor" stroke-width="1.7" stroke-dasharray="5 7"/>
        <path d="M253 37L343 4 299 74 282 54 271 65 272 46Z" fill="currentColor"/><path d="M271 62L278 48 343 4 272 46Z" fill="#211e30"/>
        <path fill="#fff1d6" d="M217 12l2 6 5 2-5 2-2 6-2-6-5-2 5-2Z"/>
      </svg>
      <footer><kbd>↑ ↓</kbd> 选择　<kbd>Enter</kbd> 确认　<kbd>Esc</kbd> 返回</footer>
    </div>
  </dialog>
  <div id="runtime-notice" class="runtime-notice" hidden><span id="runtime-message" role="status"></span>
    <span id="offline-actions" hidden><button type="button" class="ui-button" id="offline-connect">连接模型</button>
    <button type="button" class="ui-button" id="offline-program">暂不连接，继续生活</button></span></div>
  <div id="scene-bottom-left" class="scene-hud"><div id="scene-transport" role="group" aria-label="虚拟时间控制">
    <button id="clock-pause" type="button" aria-label="暂停时间">${icon("pause")}</button>
    <select id="speed" aria-label="时间倍率" aria-describedby="speed-status"><option value="current" disabled hidden></option>
      ${presetRates.map(rate=>`<option value="${rate}">${rate}×</option>`).join("")}<option value="custom">自定义…</option></select>
    <span id="speed-status" class="sr-only" role="status"></span></div><div id="scene-render-mode"></div></div>
  <div id="model-waiting" role="status" hidden>模型生成中，时间已暂停。<button type="button" id="cancel-model-wait">取消</button></div>
  <div id="scene-bottom-right">
    <button id="scene-live-cue" class="scene-hud hud-round" type="button" hidden></button>
    <button id="scene-talk-toggle" class="scene-hud hud-round" type="button" aria-label="和澪说话" aria-expanded="false" aria-controls="scene-composer" title="和澪说话">${icon("speech")}<span>和澪说话</span></button>
    <button id="scene-hud-toggle" class="hud-round" type="button" aria-pressed="false" aria-keyshortcuts="H" title="隐藏界面（H）">${icon("observe")}<span>隐藏界面</span></button>
  </div>
  <footer id="scene-composer" class="shell-compose" hidden></footer>
  <dialog id="scene-sheet" class="scene-sheet" aria-labelledby="sheet-title">
    <header class="sheet-bar"><div class="sheet-heading"><h2 id="sheet-title" tabindex="-1">小镇地图</h2></div>
      <nav id="record-switch" aria-label="记录类型" hidden>${pageButton("archive","档案","history")}</nav>
      <div id="sheet-nav-slot"></div><nav class="sheet-exit" aria-label="返回">
      ${pageButton("observe","回到观察","close")}</nav></header>
    <div id="page-host" class="page-host"></div>
  </dialog>
  <dialog id="custom-speed" class="speed-dialog" aria-labelledby="speed-heading"><form novalidate>
    <h2 id="speed-heading">自定义时间倍率</h2><label for="speed-value">在线倍率</label>
    <input id="speed-value" type="number" inputmode="decimal" min="0.001" max="${maxClockRate.online}" step="0.001" required autofocus aria-describedby="speed-help speed-error">
    <p id="speed-help">大于 0、不超过 ${maxClockRate.online}，最多三位小数。</p><p id="speed-error" role="status" hidden></p>
    <div class="speed-actions"><button type="button" class="ui-button" id="speed-cancel">取消</button>
    <button type="submit" class="ui-button ui-primary">应用</button></div></form></dialog>`;
