import skySymbol from "./wind-symbol.html";
import chrome from "./wind-chrome.html";
import { maxClockRate } from "../core/clock.ts";
import { icon, type Icon } from "./icons.ts";

const skyline=chrome.replace("<!-- WIND_SYMBOL -->",skySymbol);
export const sceneRoutes = {observe:"观察",town:"小镇地图",diary:"澪的日记",scrapbook:"我的手账",archive:"生活档案",power:"神谕与权能",settings:"设置"} as const;
export type SceneRoute = keyof typeof sceneRoutes;
export type LeafRoute = Exclude<SceneRoute,"observe">;
export const presetRates = [1,6,12,24,30,60];

export const leafGlyph={town:"town",diary:"book",scrapbook:"notebook",archive:"folder",power:"stars",settings:"sliders"} as const satisfies Record<LeafRoute,Icon>;
export const wing=`<svg aria-hidden="true" class="folio-wing" viewBox="-40 -18 80 40">
  <path fill="currentColor" d="M-39-16L-10-12 0-4 10-12 39-16 19 4 0 19-19 4ZM-39-8L-21 10-4 20-30 12ZM39-8L21 10 4 20 30 12Z"/>
  <path fill="#252334" d="M-29-12L-8-7 0 12 8-7 29-12 0 16Z"/></svg>`;

export function edgeBar(power=false,wind=false){
  const type=power?"power":"sheet";
  return `<header class="edge-bar">
    <h2 id="${type}-title" tabindex="-1" class="edge-title">${power?icon("stars")+"神谕与权能":""}</h2>
    <nav aria-label="返回"><button type="button" class="back-menu" aria-keyshortcuts="B"><kbd>B</kbd>返回菜单</button>
    <button type="button" ${power?'id="dismiss" aria-label="关闭权能"':'data-page="observe"'} aria-keyshortcuts="Escape"><kbd>Esc</kbd>${wind?"返回":"回到现场"}</button></nav>
  </header>`;
}

export const rule=`<div class="edge-rule" aria-hidden="true">${wing}</div>`;
export const menuItems=Object.entries(leafGlyph).map(([name,glyph])=>{
  const route=name as keyof typeof leafGlyph;
  return `<button type="button" data-leaf="${route}" ${route==="power"?'id="power" class="mobile-power"':'data-page="'+route+'"'}>${icon(glyph)}<span>${sceneRoutes[route]}</span></button>`;
}).join("");

const paperHeader=`  <header id="scene-facts" class="scene-hud" aria-label="此刻的生活">
    <div class="scene-dateline"><span id="sky-tab" aria-hidden="true"></span><time id="time"></time><span id="date"></span><span id="weather" hidden></span></div>
    <h2 id="hud-place"><button type="button" id="place-map" disabled></button></h2><p id="hud-action"></p>
  </header>
  <div id="scene-nav-home" class="scene-hud">
    <button type="button" id="folio-toggle" title="菜单（Esc）" aria-label="菜单" aria-haspopup="dialog" aria-controls="folio-menu" aria-keyshortcuts="Escape B">${icon("menu")}菜单<kbd>Esc</kbd></button>
  </div>
  <dialog id="folio-menu" aria-labelledby="folio-heading">
    <div class="folio-edge">
      <header>${wing}<h2 id="folio-heading">菜单</h2>
        <button type="button" id="folio-saves" title="打开存档管理">${icon("save")}存读档</button>
        <button type="button" id="folio-close" aria-label="关闭菜单">${icon("close")}</button></header>
      <nav id="shell-nav" aria-label="选择页面">${menuItems}</nav>
      <svg class="folio-plane" aria-hidden="true" viewBox="0 0 360 94" fill="none">
        <path d="M0 75Q180 104 157 50C138 15 104 92 265 39" stroke="currentColor" stroke-width="1.7" stroke-dasharray="5 7"/>
        <path d="M253 37L343 4 299 74 282 54 271 65 272 46Z" fill="currentColor"/><path d="M271 62L278 48 343 4 272 46Z" fill="#211e30"/>
        <path fill="#fff1d6" d="M217 12l2 6 5 2-5 2-2 6-2-6-5-2 5-2Z"/>
      </svg>
      <footer><kbd>↑ ↓</kbd> 选择　<kbd>Enter</kbd> 确认　<kbd>Esc</kbd> 返回</footer>
    </div>
  </dialog>`;
const talkMark=`<svg aria-hidden="true" viewBox="0 0 37 34">
<path stroke-width="1.65" d="M24.2 8.1C22 6.8 19.2 6 16 6 8.8 6 3.1 10.7 3.1 17c0 3.7 2.4 7 5.7 8.9l-1.3 5.4 6.1-3.7c.8.2 1.6.3 2.4.3 7.4 0 13-4.9 13-10.9 0-1.1-.2-2.3-.6-3.3"/>
<g fill="currentColor" stroke="none"><circle cx="10.5" cy="17" r="1.27"/><circle cx="16" cy="17" r="1.27"/><circle cx="21.5" cy="17" r="1.27"/><path fill="#ffedbb" d="M30 1q.6 5.2 5 6-4.4.9-5 6-.8-5.1-5-6 4.2-.8 5-6Z"/></g></svg>`;

/** One persistent stage; only the HUD and the paper folios sit above it. */
export const sceneFrame = (wind:boolean) => `<a class="skip-link" href="#page-observe">跳到观察</a>
  <h1 id="page-heading" class="scene-visually-hidden" tabindex="-1">观察</h1>
  <div id="scene-stage"></div>
  <p id="episode-line" hidden><span role="status" id="episode-text"></span><button type="button" id="open-still" data-no-swipe hidden></button><button type="button" id="ask-about-this" aria-controls="scene-composer" data-no-swipe hidden>${icon("speech")}问问她</button></p>
  ${wind?skyline:paperHeader}
  <div id="runtime-notice" class="runtime-notice" hidden><span id="runtime-message" role="status"></span>
    <span id="offline-actions" hidden><button type="button" class="ui-button" id="offline-connect">连接模型</button>
    <button type="button" class="ui-button" id="offline-program">暂不连接，继续生活</button></span></div>
  <div class="scene-hud" id="scene-render-mode"></div>
  <div id="scene-bottom-left" class="scene-hud"><div id="scene-transport" role="group" aria-label="虚拟时间控制">
    <button id="clock-pause" aria-keyshortcuts="Space" type="button" aria-label="暂停时间">${icon("pause")}</button>
    <select id="speed" aria-label="时间倍率" aria-describedby="speed-status"><option value="current" disabled hidden></option>
      ${presetRates.map(rate=>`<option value="${rate}">${rate}×</option>`).join("")}<option value="custom">自定义…</option></select>
    <span id="speed-status" class="sr-only" role="status"></span></div></div>
  <div id="model-waiting" role="status" hidden>模型生成中，时间已暂停。<button type="button" id="cancel-model-wait">取消</button></div>
  <div id="scene-bottom-right">
    <button id="scene-live-cue" class="scene-hud hud-round" type="button" hidden></button>
    <button id="scene-talk-toggle" class="scene-hud hud-round" type="button" aria-label="和澪说话" aria-expanded="false" aria-controls="scene-composer" title="和澪说话">${wind?talkMark:icon("speech")}<span>和澪说话</span></button>
    <button id="scene-hud-toggle" class="hud-round" type="button" aria-pressed="false" aria-keyshortcuts="H" title="隐藏界面（H）">${icon("observe")}<kbd aria-hidden="true">H</kbd><span>隐藏界面</span></button>
  </div>
  <footer id="scene-composer" class="shell-compose" hidden></footer>
  <dialog id="scene-sheet" class="scene-sheet" aria-labelledby="sheet-title">
    ${edgeBar(false,wind)}
    <div id="page-host" class="page-host"></div>
    <footer id="leaf-foot" class="leaf-foot">
      <div class="foot-start"></div>${rule}<div class="foot-end"></div>
    </footer>
  </dialog>
  <dialog id="custom-speed" class="speed-dialog" aria-labelledby="speed-heading"><form novalidate>
    <h2 id="speed-heading">自定义时间倍率</h2><label for="speed-value">在线倍率</label>
    <input id="speed-value" type="number" inputmode="decimal" min="0.001" max="${maxClockRate.online}" step="0.001" required autofocus aria-describedby="speed-help speed-error">
    <p id="speed-help">大于 0、不超过 ${maxClockRate.online}，最多三位小数。</p><p id="speed-error" role="status" hidden></p>
    <div class="speed-actions"><button type="button" class="ui-button" id="speed-cancel">取消</button>
    <button type="submit" class="ui-button ui-primary">应用</button></div></form></dialog>`;
