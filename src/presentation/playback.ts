// Renderer-independent playback state. This module cannot access the game world,
// its clock, network, storage, or models. A player surface supplies its own clock.
export type PlaybackCue = { readonly id: string; readonly kind: string };
export type ReadingCue = PlaybackCue & { readonly kind: "line"; readonly text: string; readonly voiceKey?: string };
export type PlaybackOptions = { readonly charsPerSecond?: number; readonly autoDelayMs?: number };
export type PlaybackEnd = "finished" | "skipped" | "aborted" | "resource-failed";
export type PlaybackScope = { readonly signal: AbortSignal; readonly initialFold: boolean };
export type PlaybackPort<C extends PlaybackCue> = {
  /** Called in script order. Effects may load/animate alongside reading. */
  cue(cue: C, scope: PlaybackScope): void;
  /** A manual advance can end a voice before the next line starts. */
  leaveLine?(lineId: string, signal: AbortSignal): void;
  /** Stops every persistent visual or audio effect owned by this session. */
  clear(): void;
  /** Inform the surface, which may use an actor/CG/audio fallback. */
  diagnostic?(cueId: string, error: unknown): void;
};
const isReading = (cue: PlaybackCue): cue is ReadingCue =>
  cue.kind === "line" && "text" in cue && typeof cue.text === "string";
const isWait = (cue: PlaybackCue): cue is PlaybackCue & { readonly durationMs: number } =>
  cue.kind === "wait" && "durationMs" in cue && typeof cue.durationMs === "number";
const isOneShot = (cue: PlaybackCue) => cue.kind === "audio" && "channel" in cue && cue.channel === "sfx";
const clamp = (n: number, low: number, high: number) =>
  Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : low;

export type PlaybackSnapshot = {
  readonly line: ReadingCue | undefined;
  readonly text: string;
  readonly complete: boolean;
  readonly waiting: boolean;
  readonly auto: boolean;
  readonly end: PlaybackEnd | undefined;
  readonly seen: readonly ReadingCue[];
};

/**
 * Skips/pause and replay are presentation only. UI implements explicit skip confirmation.
 * Large inactive-frame time jumps do not silently advance an entire conversation.
 * On seek only persistent cues are folded: never previous dialogue, voice, waits, or SFX.
 */
export class ScenePlayback<C extends PlaybackCue> {
  readonly #controller = new AbortController();
  readonly completion: Promise<PlaybackEnd>;
  #settle!: (end: PlaybackEnd) => void;
  #next = 0;
  #line: ReadingCue | undefined;
  #chars: string[] = [];
  #seen: ReadingCue[] = [];
  #visible = 0;
  #typing = 0;
  #hold = 0;
  #wait = 0;
  #voice = false;
  #voiceWait = 0;
  #auto = false;
  #paused = false;
  #end: PlaybackEnd | undefined;
  #charsPerSec: number;
  #autoDelay: number;
  readonly commands: readonly C[];
  readonly #port: PlaybackPort<C>;

  constructor(commands: readonly C[], port: PlaybackPort<C>, opts: PlaybackOptions = {}) {
    this.commands = commands;
    this.#port = port;
    this.#charsPerSec = clamp(opts.charsPerSecond ?? 36, 8, 100);
    this.#autoDelay = clamp(opts.autoDelayMs ?? 1250, 250, 10_000);
    this.completion = new Promise(resolve => { this.#settle = resolve; });
  }

  get signal() { return this.#controller.signal; }
  get snapshot(): PlaybackSnapshot {
    const previous = !this.#line && this.#wait > 0 ? this.#seen.at(-1) : undefined;
    return { line: this.#line ?? previous, text: previous?.text ?? this.#chars.slice(0, this.#visible).join(""),
      complete: !!previous || !!this.#line && this.#visible === this.#chars.length,
      waiting: this.#wait > 0, auto: this.#auto, end: this.#end, seen: this.#seen.slice() };
  }
  setAuto(on: boolean) { this.#auto = !this.#end && on; this.#hold = 0; }
  setPaused(on: boolean) { this.#paused = on; }
  setOptions(opts: PlaybackOptions) {
    if (opts.charsPerSecond != null) this.#charsPerSec = clamp(opts.charsPerSecond, 8, 100);
    if (opts.autoDelayMs != null) this.#autoDelay = clamp(opts.autoDelayMs, 250, 10_000);
  }

  start(lineId?: string) {
    if (this.#line || this.#next || this.#end) throw Error("Create a new playback session before restarting");
    if (lineId !== undefined) {
      const index = this.commands.findIndex(c => isReading(c) && c.id === lineId);
      if (index < 0) throw Error("Unknown stable dialogue cue");
      // Keep only the effective persistent state. Replaying obsolete BGM, backgrounds or CGs
      // would create media nodes and load assets that the viewer shouldn't see on seeking.
      const latest = new Map<string,{cue:C,index:number}>();
      for (let i=0;i<index;i++) {
        const cue=this.commands[i]!;
        if (isReading(cue) || isWait(cue) || isOneShot(cue)) continue;
        if (cue.kind==="stage") for (const key of latest.keys()) if(key.startsWith("expression:")) latest.delete(key);
        const key = cue.kind==="audio" && "channel" in cue ? "audio:"+String(cue.channel)
          : cue.kind==="expression" ? "expression:"+String("actorId" in cue ? cue.actorId : cue.id)
            : cue.kind;
        latest.set(key,{cue,index:i});
      }
      for(const {cue} of [...latest.values()].sort((a,b)=>a.index-b.index)) this.#apply(cue,true);
      this.#next = index;
    }
    this.#move();
  }
  /** Async voice notifications carry the cue ID and only affect the current generation. */
  setVoiceActive(lineId: string, active: boolean) {
    if (!this.#end && this.#line?.id === lineId) { this.#voice = active; this.#voiceWait=0; }
  }
  tick(deltaMs: number) {
    if (this.#paused || this.#end) return;
    const elapsed = clamp(deltaMs, 0, 250);
    if (this.#wait > 0) {
      this.#wait = Math.max(0, this.#wait - elapsed);
      if (!this.#wait) this.#move();
      return;
    }
    if (!this.#line) return;
    if (this.#voice) {
      this.#voiceWait += elapsed;
      if (this.#voiceWait>=60_000) {
        this.#voice=false;
        this.#port.diagnostic?.(this.#line.id,Error("Voice did not finish within the playback limit"));
        this.#leaveLine();
      }
    }
    if (this.#visible < this.#chars.length) {
      this.#typing += elapsed * this.#charsPerSec / 1000;
      this.#visible = Math.min(this.#chars.length, Math.floor(this.#typing));
      if (this.#visible === this.#chars.length) this.#remember();
      return;
    }
    if (this.#auto && !this.#voice) {
      this.#hold += elapsed;
      if (this.#hold >= Math.max(this.#autoDelay, this.#chars.length * 55)) this.#move();
    }
  }
  advance() {
    if (this.#paused || this.#end || this.#wait > 0 || !this.#line) return;
    if (this.#visible < this.#chars.length) {
      this.#visible = this.#chars.length;
      this.#remember();
    } else this.#move();
  }
  stop(end: Exclude<PlaybackEnd, "finished"> = "aborted") { this.#finish(end); }

  #remember() {
    if (this.#line && this.#seen.at(-1)?.id !== this.#line.id) this.#seen.push(this.#line);
  }
  #apply(cue: C, initialFold: boolean) {
    try { this.#port.cue(cue, { signal: this.signal, initialFold }); }
    catch (e) { this.#port.diagnostic?.(cue.id, e); }
  }
  #leaveLine() {
    if (!this.#line) return;
    try { this.#port.leaveLine?.(this.#line.id,this.signal); }
    catch(e) { this.#port.diagnostic?.(this.#line.id,e); }
  }
  #move() {
    this.#leaveLine();
    this.#line = undefined;
    this.#chars = [];
    this.#visible = this.#typing = this.#hold = 0;
    this.#voice = false; this.#voiceWait = 0;
    while (!this.#end && this.#next < this.commands.length) {
      const cue = this.commands[this.#next++]!;
      if (isWait(cue)) {
        this.#wait = clamp(cue.durationMs, 0, 30_000);
        if (this.#wait) return;
      } else if (isReading(cue)) {
        this.#line = cue;
        this.#chars = Array.from(cue.text);
        this.#apply(cue, false);
        return;
      } else this.#apply(cue, false);
    }
    this.#finish("finished");
  }
  #finish(end: PlaybackEnd) {
    if (this.#end) return;
    this.#end = end;
    this.#auto = false;
    this.#controller.abort();
    try { this.#port.clear(); } finally { this.#settle(end); }
  }
}
