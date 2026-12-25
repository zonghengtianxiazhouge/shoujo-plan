// Ephemeral leases never write the engine's pause/rate. Raw time still drives
// rendering and transport deadlines; ONLY this eligible time reaches OnlineSession.
export type HoldReason = "model" | "story" | "explore" | "reading";

export class PresentationClock {
  readonly #tokens = new Map<symbol, HoldReason>();
  readonly #now: () => number;
  readonly #transition: (blocked: boolean) => void;
  #from = 0;
  #excluded = 0;

  constructor(monotonic: () => number, transition: (blocked: boolean) => void) {
    this.#now = monotonic;
    this.#transition = transition;
  }

  get reason(): HoldReason | null {
    if (!this.#tokens.size) return null;
    if(this.has("story"))return "story";
    if(this.has("explore"))return "explore";
    return this.has("model")?"model":"reading";
  }

  has(reason: HoldReason) { return [...this.#tokens.values()].includes(reason); }
  eligibleNow() { return (this.#tokens.size ? this.#from : this.#now()) - this.#excluded; }

  hold(reason: HoldReason): () => void {
    const token = Symbol(reason), first = !this.#tokens.size;
    if (first) this.#from = this.#now();
    this.#tokens.set(token, reason);
    if (first) this.#transition(true);
    return () => this.#drop(token);
  }

  clear(reason?: HoldReason) {
    for (const [token, type] of this.#tokens) if (!reason || reason === type) this.#drop(token);
  }

  #drop(token: symbol) {
    if (!this.#tokens.delete(token) || this.#tokens.size) return;
    this.#excluded += Math.max(0, this.#now() - this.#from);
    this.#transition(false);
  }
}
