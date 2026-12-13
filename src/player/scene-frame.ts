import { maxClockRate } from "../core/clock.ts";
import { icon, type Icon } from "./icons.ts";

export const sceneRoutes = {observe:"观察",town:"小镇地图",diary:"澪的日记",scrapbook:"我的手账",archive:"生活档案",settings:"设置"} as const;
export type SceneRoute = keyof typeof sceneRoutes;
export const presetRates = [1,6,12,24,30,60];

function pageButton(id:SceneRoute, label:string, glyph:Icon) {
  return `<button type="button" data-page="${id}" title="${sceneRoutes[id]}" aria-label="${sceneRoutes[id]}">${icon(glyph)}<span>${label}</span></button>`;
}

/** One persistent stage; only the HUD and the paper folios sit above it. */
export const sceneFrame = `<a class="skip-link" href="#page-observe">跳到观察</a>
  <h1 id="page-heading" class="scene-visually-hidden" tabindex="-1">观察</h1>
  <div id="scene-stage"></div>
  <p id="episode-line" hidden><span role="status" id="episode-text"></span><button type="button" id="open-still" data-no-swipe hidden></button><button type="button" id="ask-about-this" aria-controls="scene-composer" data-no-swipe hidden>${icon("speech")}问问她</button></p>
  <header id="scene-facts" class="scene-hud" aria-label="此刻的生活">
    <div class="scene-dateline"><time id="time"></time><span id="date"></span><span id="weather" hidden></span></div>
    <h2 id="hud-place"></h2><p id="hud-action"></p>
  </header>
  <div id="scene-nav-home" class="scene-hud"><nav id="shell-nav" class="scene-nav" aria-label="游戏菜单">
    ${pageButton("town","地图","town")}${pageButton("diary","日记","memory")}${pageButton("scrapbook","手账","pencil")}
    <button type="button" id="power" class="mobile-power" title="神谕与权能" aria-label="神谕与权能">${icon("divine")}<span>神谕</span></button>
    ${pageButton("settings","设置","settings")}
  </nav></div>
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
    <button id="scene-talk-toggle" class="scene-hud hud-round" type="button" aria-expanded="false" aria-controls="scene-composer" title="和澪说话">${icon("speech")}<span>和澪说话</span></button>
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
