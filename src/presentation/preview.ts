import {ScenePlayback, type PlaybackEnd} from "./playback.ts";
import type {ResolvedCommand, ResolvedScene, SceneContentSnapshot} from "./types.ts";

/** Resource resolver is provided by the trusted preview host, not by dialogue data. */
export type PreviewAssets = (resourceKey: string) => string | undefined;
/** The player may pair a read-only prop with a line. Never supplied by script text. */
export type LineDetail = Readonly<{line:string;node:HTMLElement}>;
export type PreviewCast = {
  setScene?(scene: ResolvedScene): void;
  setRoster?(actors: SceneContentSnapshot["actors"]): void;
  setSpeaker?(actorId?: string): void;
  setPaused?(value: boolean): void;
  setReducedMotion?(value: boolean): void;
  show(cue: Extract<ResolvedCommand, {kind: "stage" | "expression"}>, signal: AbortSignal): void;
  clear(): void;
  dispose?(): void;
};

const shell = `
<aside class="story-author-controls" aria-label="作者预览控制"><label class="story-select">预览分支<select data-part="branches"></select></label><label class="story-select">从句首预览<select data-part="seek"></select></label><button type="button" data-act="restart">重播</button></aside>
<div class="story-viewport">
<div class="story-deck">
  <div class="story-back" aria-hidden="true"></div>
  <div class="story-actors" aria-hidden="true"></div>
  <div class="story-cg-layer" aria-hidden="true"></div>
  <div class="story-lens" aria-hidden="true"></div>
  <header class="story-header">
    <div><small>少女计划　/　剧情预览</small><h1></h1></div>
  </header>
  <div class="story-subtitle" data-part="subtitle">
    <div class="story-plate" data-part="speaker"></div>
    <p data-part="line" tabindex="0" aria-label="对白正文"></p>
    <p class="story-live" aria-live="polite" data-part="aria"></p>
    <p class="story-end" data-part="end" hidden>这一幕结束了。</p>
    <button class="story-next" type="button" data-act="next" aria-label="继续">继续 <span aria-hidden="true">▾</span></button>
  </div>
  <footer class="story-controls">
    <span class="story-count" data-part="count"></span>
    <div>
      <button type="button" data-act="history">回顾</button>
      <button type="button" data-act="auto" aria-pressed="false">自动</button>
      <button type="button" data-act="skip">跳过</button>
      <button type="button" data-act="hide">隐藏</button>
      <button type="button" data-act="settings">设置</button>
    </div>
  </footer>
  <button class="story-return" type="button" data-act="reveal" hidden>恢复对白</button>
  <p class="story-warning" data-part="warning" role="status" hidden></p>
  <dialog data-part="historyDialog">
    <h2>对白回顾</h2><div class="story-history" data-part="history"></div><button type="button" data-act="close">返回</button>
  </dialog>
  <dialog data-part="skipDialog">
    <h2>跳过这一幕？</h2><p>未读对白不会加入回顾，也不会改变本次试演的分支。</p>
    <button type="button" data-act="confirm">跳过</button><button type="button" data-act="close">继续阅读</button>
  </dialog>
  <dialog data-part="settingsDialog">
    <h2>演出设置</h2>
    <label>显示速度<input data-part="speed" type="range" min="10" max="75" value="36"></label>
    <label>自动停留<input data-part="delay" type="range" min="500" max="4500" step="250" value="1250"></label>
    <label>音量<input data-part="volume" type="range" min="0" max="1" step="0.05" value="0"></label>
    <label><input data-part="reduced" type="checkbox">减少动态效果</label>
    <label><input data-part="larger" type="checkbox">大字对白</label>
    <button type="button" data-act="close">返回</button>
  </dialog>
</div></div>`;

export function mountStoryPreview(root: HTMLElement, scenes: readonly ResolvedScene[], asset: PreviewAssets, createCast?: (host: HTMLElement) => PreviewCast) {
  if (!scenes.length || scenes.some(s => s.mode !== "preview")) throw Error("Only isolated preview fixtures may enter this surface");
  return mountStage(root,scenes,asset,createCast);
}

/** A game stage reads one already resolved outcome. Author branches/seeking and missed-event replay
 * don't belong here. It never receives a world, model or storage port. */
export function mountResolvedStage(root: HTMLElement, scene: ResolvedScene, asset: PreviewAssets,
  createCast:(host:HTMLElement)=>PreviewCast,onEnd:(reason:PlaybackEnd)=>void,detail?:LineDetail) {
  if(scene.mode==="replay")throw Error("当前观察不播放错过的剧情");
  return mountStage(root,[scene],asset,createCast,onEnd,detail);
}

function mountStage(root:HTMLElement,scenes:readonly ResolvedScene[],asset:PreviewAssets,
  createCast:((host:HTMLElement)=>PreviewCast)|undefined,onEnd?:(reason:PlaybackEnd)=>void,detail?:LineDetail) {
  root.classList.add("story-preview");
  let disposed=false;
  root.innerHTML = shell;
  if(onEnd){
    const author=root.querySelector<HTMLElement>(".story-author-controls")!;
    author.hidden=true; author.inert=true;root.dataset.storySurface="player";
    const label=root.querySelector<HTMLElement>(".story-header small")!;
    label.hidden=scenes[0]!.mode!=="preview";
    if(!label.hidden)label.textContent="剧情试演　/　独立样例";
    root.querySelector('[data-part="skipDialog"] p')!.textContent="跳过这段演出，回到观察。不会改变已经发生的事。";
  }
  const get = <T extends Element>(selector: string) => root.querySelector<T>(selector)!;
  const part = <T extends HTMLElement>(name: string) => get<T>(`[data-part="${name}"]`);
  const btn = (name: string) => get<HTMLButtonElement>(`[data-act="${name}"]`);
  const back = get<HTMLElement>(".story-back"), actors = get<HTMLDivElement>(".story-actors"), cgLayer = get<HTMLDivElement>(".story-cg-layer");
  const cast = createCast?.(actors);
  const subtitle = part("subtitle"), branches = part<HTMLSelectElement>("branches"), seek = part<HTMLSelectElement>("seek");
  if(detail){detail.node.hidden=true;subtitle.append(detail.node);}
  const dialogs = Array.from(root.querySelectorAll<HTMLDialogElement>("dialog"));
  const actions = new AbortController();
  type AudioFade = {from: number; to: number; duration: number; elapsed: number};
  type AudioClip = {
    element: HTMLAudioElement;
    gain: number;
    fade: AudioFade | undefined;
    playGeneration: number;
    resumeRetiring: boolean;
    finish(): void;
  };
  const channelSounds = new Map<string, AudioClip>();
  const music = new Map<string, {key: string; signal: AbortSignal}>();
  const retiring = new Set<AudioClip>();
  const sound = part<HTMLInputElement>("volume");
  const speed = part<HTMLInputElement>("speed"), delay = part<HTMLInputElement>("delay");
  const reduced = part<HTMLInputElement>("reduced");
  const larger = part<HTMLInputElement>("larger");
  reduced.checked = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(onEnd)sound.value="0.35";
  let volume = Number(sound.value), lastAnnounced = "", restoreFocus: HTMLElement | null = null;
  let shownLineId = "";
  let pausedByDialog = false, activatedAudio = !!onEnd && navigator.userActivation.isActive, activeFrame = 0, last = 0, stageCounter = 0, cgCounter = 0;
  let currentCG: HTMLImageElement | undefined;
  const cgFades = new Set<Animation>();
  let active: ScenePlayback<ResolvedCommand> | undefined;
  let selected = 0;
  let title = "";
  let names = new Map<string, string>();
  let lineCommands = new Map<string, Extract<ResolvedCommand, {kind: "line"}>>();
  let playedLines: string[] = [];

  function notice(message: string) {
    const el = part("warning");
    el.textContent = message;
    el.hidden = !message;
  }
  function syncVolume(clip: AudioClip) {
    // Master volume can change mid-fade; the envelope never owns that setting.
    clip.element.volume = volume * clip.gain;
  }
  function pauseClip(clip: AudioClip) {
    ++clip.playGeneration;
    clip.element.pause();
  }
  function playClip(clip: AudioClip) {
    if (!clip.element.paused || clip.element.ended) return;
    const generation = ++clip.playGeneration;
    void clip.element.play().catch(() => {
      if (clip.playGeneration === generation) clip.finish();
    });
  }
  function dropAudio(clip: AudioClip) {
    pauseClip(clip);
    clip.element.removeAttribute("src");
    clip.element.load();
  }
  function clearAudio() {
    for (const clip of channelSounds.values()) dropAudio(clip);
    for (const clip of retiring) dropAudio(clip);
    channelSounds.clear();
    retiring.clear();
    music.clear();
  }
  function tickFade(clip: AudioClip, elapsed: number): boolean {
    const f = clip.fade;
    if (!f) return true;
    f.elapsed = Math.min(f.duration, f.elapsed + elapsed);
    clip.gain = f.from + (f.to - f.from) * (f.elapsed / f.duration);
    syncVolume(clip);
    if (f.elapsed < f.duration) return false;
    clip.fade = undefined;
    return true;
  }
  function stopChannel(channel: string, ms: number, signal: AbortSignal) {
    const clip = channelSounds.get(channel);
    if (!clip) return;
    channelSounds.delete(channel);
    if (!ms || !clip.gain || signal.aborted) { dropAudio(clip); return; }
    clip.fade = {from: clip.gain, to: 0, duration: ms, elapsed: 0};
    retiring.add(clip);
  }
  function playAudio(key: string, channel: string, signal: AbortSignal, fadeMs: number, lineId?: string) {
    const uri = asset(key);
    stopChannel(channel, fadeMs, signal);
    if (!uri) { notice("有音频未登记，继续静音阅读。"); return; }
    if (!volume || !activatedAudio || signal.aborted) return;
    const element = new Audio(uri);
    element.loop = channel === "bgm" || channel === "ambience";
    const clip: AudioClip = {
      element, gain: fadeMs ? 0 : 1, fade: fadeMs ? {from: 0, to: 1, duration: fadeMs, elapsed: 0} : undefined,
      playGeneration: 0, resumeRetiring: false,
      finish() {
        if (signal.aborted) return;
        if (channelSounds.get(channel) === clip) {
          channelSounds.delete(channel);
          if (lineId) active?.setVoiceActive(lineId, false);
        } else if (!retiring.delete(clip)) return;
        dropAudio(clip);
      },
    };
    syncVolume(clip);
    channelSounds.set(channel, clip);
    element.addEventListener("ended", clip.finish, {once:true,signal});
    element.addEventListener("error", clip.finish, {once:true,signal});
    if (lineId) active?.setVoiceActive(lineId, true);
    if (!pausedByDialog && !document.hidden) playClip(clip);
  }
  function stopTransitions() {
    for (const effect of cgFades) effect.cancel();
    cgFades.clear();
    for (const element of Array.from(cgLayer.children)) if (element !== currentCG) element.remove();
  }
  function transition(node: HTMLImageElement, from: number, to: number, ms: number, remove: boolean) {
    if (!ms) { if (remove) node.remove(); return; }
    const effect = node.animate([{opacity:from},{opacity:to}],{duration:ms,easing:"ease-in-out"});
    cgFades.add(effect);
    void effect.finished.then(()=>{if(remove)node.remove();},()=>{}).finally(()=>{cgFades.delete(effect);});
  }
  function apply(cue: ResolvedCommand, signal: AbortSignal, folding: boolean) {
    if (cue.kind === "stage") {
      const i = ++stageCounter, uri = asset(cue.backgroundKey);
      root.dataset.frame = cue.framing;
      if (!uri) { back.style.removeProperty("background-image"); notice("背景未找到，仍可继续阅读。"); }
      else {
        const probe = new Image();
        probe.onload = () => { if (!signal.aborted && stageCounter === i) back.style.backgroundImage = `url(${JSON.stringify(uri)})`; };
        probe.onerror = () => { if (!signal.aborted && stageCounter === i) { back.style.removeProperty("background-image"); notice("背景未能加载，仍可继续阅读。"); } };
        probe.src = uri;
      }
      if (cast) cast.show(cue, signal);
      else actors.replaceChildren(...cue.actors.filter(a=>a.visible).map(a=>{
        const mark = document.createElement("span");
        mark.className = "story-actor-mark"; mark.dataset.slot = a.slot; mark.dataset.emphasis = a.emphasis; mark.dataset.actor = a.actorId;
        mark.textContent = names.get(a.actorId) ?? a.actorId;
        return mark;
      }));
    } else if (cue.kind === "expression") {
      cast?.show(cue, signal);
    } else if (cue.kind === "cg") {
      const ordinal=++cgCounter;
      const ms = folding || reduced.checked || cue.transition === "cut" ? 0 : cue.durationMs;
      stopTransitions();
      if (cue.action === "show" && cue.assetKey) {
        const uri = asset(cue.assetKey);
        const showBackground = () => {
          if (signal.aborted || ordinal!==cgCounter) return;
          cgLayer.replaceChildren(); currentCG=undefined;
          notice("插图未能显示，保留原场景。");
        };
        if (uri) {
          const next = new Image(); next.className="story-cg"; next.alt=""; next.draggable=false;
          next.onload=()=>{
            if(signal.aborted || ordinal!==cgCounter)return;
            const previous = currentCG; currentCG=next; cgLayer.append(next);
            if(previous) {
              if (cue.transition === "crossfade" && ms) {
                transition(previous,1,0,ms,true);
              } else previous.remove();
            }
            transition(next,0,1,ms,false);
          };
          next.onerror=showBackground; next.src=uri;
        } else showBackground();
      } else if (currentCG) {
        const previous=currentCG; currentCG=undefined; transition(previous,1,0,ms,true);
      }
    } else if (cue.kind === "audio") {
      if (cue.action === "stop") { music.delete(cue.channel); stopChannel(cue.channel,cue.fadeMs,signal); }
      else if (cue.assetKey) {
        if (cue.channel!=="sfx") music.set(cue.channel,{key:cue.assetKey,signal});
        playAudio(cue.assetKey,cue.channel,signal,folding ? 0 : cue.fadeMs);
      }
    } else if (cue.kind === "line" && !folding) {
      if (cue.voiceKey) playAudio(cue.voiceKey,"voice",signal,0,cue.id);
      cast?.setSpeaker?.(cue.actorId);
      for (const el of Array.from(actors.querySelectorAll<HTMLElement>(".story-actor-mark"))) {
        el.dataset.emphasis = cue.actorId ? el.dataset.actor===cue.actorId ? "speaking" : "listening" : "none";
      }
    }
  }

  const setText = (e: Element, text: string) => { if(e.textContent !== text) e.textContent=text; };
  function repaint() {
    if (!active) return;
    const s = active.snapshot;
    const line = s.line;
    const speaker = line ? lineCommands.get(line.id) : undefined;
    root.dataset.speaker = speaker?.actorId ?? "narrator";
    setText(part("speaker"),speaker?.actorId ? names.get(speaker.actorId) ?? "旁白" : "旁白");
    const rendered=part("line");
    setText(rendered,s.text);
    if (shownLineId!==(line?.id??"")) {
      shownLineId=line?.id??""; rendered.scrollTop=0;
      if(detail)detail.node.hidden=shownLineId!==detail.line;
    }
    part("end").hidden = !s.end;
    setText(part("end"),s.end === "skipped" ? "已跳过这一幕。" : "这一幕结束了。");
    const position=`${line ? (playedLines.indexOf(line.id)+1) : s.end ? playedLines.length : 0} / ${playedLines.length}`;
    setText(part("count"),onEnd ? position : `${position}  ·  ${title}`);
    btn("next").disabled = s.waiting || !!s.end;
    btn("skip").disabled = !!s.end;
    btn("auto").setAttribute("aria-pressed", String(s.auto));
    setText(btn("auto"),s.auto ? "自动中" : "自动");
    if (line && seek.value !== line.id) seek.value=line.id;
    if (s.complete && line && lastAnnounced !== line.id) {
      part("aria").textContent = `${part("speaker").textContent}：${line.text}`;
      lastAnnounced=line.id;
    }
  }
  function hide(h: boolean) { root.classList.toggle("story-hidden",h); btn("reveal").hidden = !h; subtitle.inert = h; }
  function begin(index: number, lineId?: string) {
    active?.stop();
    if (cast) cast.clear(); else actors.replaceChildren();
    back.style.removeProperty("background-image");
    stopTransitions(); cgLayer.replaceChildren(); currentCG=undefined; ++cgCounter;
    notice("");
    selected = index; lastAnnounced = ""; shownLineId=""; hide(false);
    const {contentSnapshot: scene} = scenes[selected]!;
    title = scene.title;
    names = new Map(scene.actors.map(a=>[a.actorId,a.displayName]));
    cast?.setScene?.(scenes[selected]!);
    cast?.setRoster?.(scene.actors);
    const dialogue = scene.commands.filter(c => c.kind === "line");
    lineCommands = new Map(dialogue.map(c => [c.id,c]));
    playedLines = dialogue.map(c => c.id);
    seek.replaceChildren(...dialogue.map((c,i) => new Option(`${String(i+1).padStart(2,"0")} · ${c.text.slice(0,24)}`,c.id)));
    get("h1").textContent = title;
    active = new ScenePlayback(scene.commands,{
      cue: (cue, scope) => apply(cue,scope.signal,scope.initialFold),
      leaveLine(_line,scope) { stopChannel("voice",0,scope); },
      clear() { clearAudio(); stopTransitions(); },
      diagnostic() { notice("有演出素材暂不可用，仍可阅读。"); },
    }, { charsPerSecond: Number(speed.value), autoDelayMs: Number(delay.value) });
    const instance=active;
    if(onEnd)void instance.completion.then(reason=>{if(!disposed && active===instance)onEnd(reason);});
    active.start(lineId); updatePause(); repaint();
  }
  function updatePause() {
    const pause = pausedByDialog || document.hidden;
    active?.setPaused(pause);
    cast?.setPaused?.(pause);
    for (const clip of channelSounds.values()) {
      if (pause) pauseClip(clip); else playClip(clip);
    }
    for (const clip of retiring) {
      if (pause) {
        if (!clip.element.paused) clip.resumeRetiring = true;
        pauseClip(clip);
      } else if (clip.resumeRetiring) {
        // Only an outgoing clip that was playing before pausing may finish its fade.
        clip.resumeRetiring = false;
        playClip(clip);
      }
    }
    last = 0;
  }
  function open(dialog: HTMLDialogElement) {
    restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal(); pausedByDialog = true; updatePause();
  }
  function readHistory() {
    const list = part("history");
    list.replaceChildren();
    for (const line of active?.snapshot.seen ?? []) {
      const row = document.createElement("p");
      const cmd = lineCommands.get(line.id);
      const tag = document.createElement("strong");
      tag.textContent = cmd?.actorId ? names.get(cmd.actorId) ?? "旁白" : "旁白";
      row.append(tag, document.createTextNode("　"+line.text)); list.append(row);
    }
    if (!list.childElementCount) list.textContent = "读完的对白会出现在这里。";
    open(part<HTMLDialogElement>("historyDialog"));
  }
  for (const [i, s] of scenes.entries()) {
    const option=document.createElement("option"); option.value=String(i);
    option.textContent=s.contentSnapshot.title+" · "+s.resolvedBranchId; branches.add(option);
  }
  const signal = actions.signal;
  for (const d of dialogs) d.addEventListener("close",()=>{pausedByDialog=false; updatePause(); restoreFocus?.focus();},{signal});
  root.classList.toggle("story-reduced", reduced.checked);
  cast?.setReducedMotion?.(reduced.checked);
  branches.addEventListener("change",()=>{if(!onEnd)begin(Number(branches.value));},{signal});
  seek.addEventListener("change",()=>{ if(!onEnd && seek.value) begin(selected,seek.value); },{signal});
  root.addEventListener("click",e=>{
    if(!activatedAudio){
      activatedAudio=true;
      for(const [channel,{key,signal:s}] of music)if(!channelSounds.has(channel))playAudio(key,channel,s,0);
    }
    const t=e.target;
    const b=t instanceof Element ? t.closest<HTMLButtonElement>("button[data-act]") : null;
    switch(b?.dataset.act) {
      case "next": active?.advance(); break;
      case "restart": if(!onEnd)begin(selected); break;
      case "auto": active?.setAuto(!active.snapshot.auto); break;
      case "history": readHistory(); break;
      case "skip": open(part<HTMLDialogElement>("skipDialog")); break;
      case "confirm": part<HTMLDialogElement>("skipDialog").close(); active?.stop("skipped"); break;
      case "hide": hide(true); btn("reveal").focus(); break;
      case "reveal": hide(false); btn("hide").focus(); break;
      case "settings": open(part<HTMLDialogElement>("settingsDialog")); break;
      case "close": b?.closest("dialog")?.close(); break;
      default: if (t instanceof Node && subtitle.contains(t)) active?.advance();
    }
    repaint();
  },{signal});
  root.addEventListener("input",()=>{
    if (volume !== Number(sound.value)) {
      volume = Number(sound.value);
      for (const clip of channelSounds.values()) syncVolume(clip);
      for (const clip of retiring) syncVolume(clip);
      if (volume>0) for (const [channel,{key,signal:s}] of music) {
        if (!channelSounds.has(channel)) playAudio(key,channel,s,0);
      }
    }
    active?.setOptions({charsPerSecond:Number(speed.value),autoDelayMs:Number(delay.value)});
    root.classList.toggle("story-reduced",reduced.checked);
    cast?.setReducedMotion?.(reduced.checked);
    root.classList.toggle("story-larger",larger.checked);
  },{signal});
  root.addEventListener("keydown",e=>{
    if (dialogs.some(d=>d.open)||e.repeat||e.ctrlKey||e.metaKey||e.altKey) return;
    if (e.target instanceof Element && e.target.closest("input,select,textarea,button")) return;
    if (e.code==="Space"||e.code==="Enter") { e.preventDefault(); active?.advance(); repaint(); }
    if (e.code==="Escape") hide(false);
  },{signal});
  document.addEventListener("visibilitychange",updatePause,{signal});
  const frame=(now:number)=>{
    if(signal.aborted) return;
    activeFrame=requestAnimationFrame(frame);
    const elapsed = last ? Math.max(0, Math.min(250, now-last)) : 0;
    last=now;
    if (!pausedByDialog && !document.hidden) {
      for (const clip of channelSounds.values()) if (clip.fade) tickFade(clip,elapsed);
      for (const clip of retiring) if (tickFade(clip,elapsed)) {
        retiring.delete(clip);
        dropAudio(clip);
      }
    }
    active?.tick(elapsed); repaint();
  };
  root.tabIndex=0; begin(0); activeFrame=requestAnimationFrame(frame);
  root.focus({preventScroll:true});
  return { dispose(){if(disposed)return;disposed=true;actions.abort(); cancelAnimationFrame(activeFrame); active?.stop(); stopTransitions(); cast?.dispose?.(); root.replaceChildren();} };
}
