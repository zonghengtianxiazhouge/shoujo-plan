import type { SimulationEngine } from "../core/engine.ts";
import type { Evidence } from "../model/language.ts";
import { modelJson } from "../model/language.ts";
import { requestFor, settingsFor } from "../model/tasks.ts";
import type { ModelConfig, TaskPort, TaskRequest } from "../model/tasks.ts";
import type { InteractionOptions, InteractionState, Job } from "../interaction/types.ts";
import { eligible, packet } from "../interaction/work.ts";
import { command } from "../interaction/runtime.ts";
import { BEGIN, CALENDAR, interactionView, PREPARE, WAKE, WORK } from "../interaction/state.ts";
import { STORY_DAY } from "../story/runtime.ts";

function fit(s: InteractionState, options: InteractionOptions, job: Job, config: ModelConfig): TaskRequest {
  const input = packet(s, options, job);
  // Mandatory identity/input/receipt survive. Whole optional slots are removed, never half a turn.
  const data = { ...input.data, ...(Array.isArray(input.data.evidence) ? { evidence: [...input.data.evidence] } : {}),
    ...(Array.isArray(input.data.recent) ? { recent: [...input.data.recent] } : {}) };
  for (;;) {
    try { return requestFor(config, { task: job.task, data }); }
    catch (error) {
      if (!(error instanceof Error) || error.message !== "输入超过上下文预算") throw error;
      if (Array.isArray(data.evidence) && data.evidence.length) data.evidence.pop();
      else if (Array.isArray(data.recent) && data.recent.length) data.recent.shift();
      else throw error;
    }
  }
}
const stamp = (s: InteractionState, j: Job) => ({ timeline: s.timeline, id: j.id, task: j.task, attempt: j.attempt });
export type ServiceMap = Partial<Record<"mock" | "deepseek" | "compatible", TaskPort>>;

export class InteractionRunner {
  readonly #engine: SimulationEngine;
  readonly #options: InteractionOptions;
  readonly #config: ModelConfig;
  readonly #services: ServiceMap;
  readonly #limit: number;
  readonly #flights = new Map<string, AbortController>();
  readonly #idle = new Set<() => void>();
  readonly #unsubscribe: () => void;
  #closed = false;
  #scheduled = false;
  constructor(engine: SimulationEngine, options: InteractionOptions, config: ModelConfig, services: ServiceMap, concurrency = 2) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) throw new Error("并发限额无效");
    this.#engine = engine; this.#options = options; this.#config = config; this.#services = services; this.#limit = concurrency;
    for (const task of ["understand","express","daily","story"] as const) settingsFor(config, task);
    this.#unsubscribe = engine.onCommit([BEGIN, PREPARE, WAKE, WORK, CALENDAR, STORY_DAY], () => this.#schedule());
  }

  // Explicitly connect on a fresh session. Merely restoring/reading a save never starts a model.
  run(): Promise<void> {
    if (this.#closed) return Promise.resolve();
    const promise = new Promise<void>(resolve => this.#idle.add(resolve));
    this.#schedule();
    return promise;
  }

  recoverInterrupted() {
    const s = interactionView(this.#engine);
    for (const j of Object.values(s.jobs)) if (j.status === "running" && !this.#flights.has(j.id))
      command(this.#engine, WORK, { op: "fail", ...stamp(s,j), error:"interrupted" });
  }
  retry(id: string) {
    const s = interactionView(this.#engine), j = s.jobs[id];
    if (j?.status === "failed") command(this.#engine, WORK, {op:"retry", ...stamp(s,j)});
  }
  close() {
    this.#closed = true;
    this.#unsubscribe();
    for (const c of this.#flights.values()) c.abort();
    for (const done of this.#idle) done();
    this.#idle.clear();
  }
  #schedule() {
    if (this.#scheduled || this.#closed) return;
    this.#scheduled = true;
    queueMicrotask(() => { this.#scheduled = false; if (!this.#closed) this.#pump(); });
  }
  #pump() {
    const engine = this.#engine;
    let s = interactionView(engine);
    for (const actor of Object.keys(s.intents)) command(engine, WORK, {op:"contact",actor,timeline:s.timeline});
    if (Object.keys(s.intents).length) s = interactionView(engine);
    const priority = { express:0, understand:1, story:2, daily:3 };
    const all = Object.values(s.jobs);
    let available = this.#limit - all.filter(j => j.status === "running").length;
    const jobs = all.filter(j => eligible(s,j,engine.nowMs)).sort((a,b) => priority[a.task]-priority[b.task]);
    for (const j of jobs) {
      if (available <= 0 || this.#flights.size >= this.#limit) break;
      if (this.#flights.has(j.id)) continue;
      available--;
      const controller = new AbortController();
      this.#flights.set(j.id, controller);
      void this.#perform(s,j,controller).finally(() => { this.#flights.delete(j.id); this.#schedule(); });
    }
    if (!this.#flights.size) { for (const done of this.#idle) done(); this.#idle.clear(); }
  }
  async #perform(s: InteractionState, j: Job, controller: AbortController) {
    const engine = this.#engine;
    let request: TaskRequest | undefined;
    try { request = fit(s,this.#options,j,this.#config); } catch { /* Remains a recoverable failed task. */ }
    const refs = ((request?.data.evidence ?? []) as Evidence[]).map(e => e.ref);
    command(engine, WORK, {op:"claim", ...stamp(s,j), refs});
    const ticket = { ...stamp(s,j), attempt:j.attempt+1 };
    const current = interactionView(engine).jobs[j.id]!;
    if (current.status !== "running" || current.attempt !== ticket.attempt) return;
    let error: Job["error"] = "unavailable";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!request) throw new Error();
      const service = this.#services[request.settings.provider];
      if (!service) throw new Error();
      const timeout = new Promise<never>((_,reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error("aborted")), {once:true});
        timer = setTimeout(() => { error = "timeout"; controller.abort(); }, request.settings.timeoutMs);
      });
      const result = await Promise.race([service.respond({...request,signal:controller.signal}), timeout]);
      if (this.#closed) return;
      error = "invalid";
      command(engine, WORK, {op:"result", ...ticket, value:modelJson(result.text),
        mode:request.settings.provider === "mock" ? "mock" : "model"});
    } catch {
      if (!this.#closed) command(engine, WORK, {op:"fail", ...ticket, error});
    } finally {
      clearTimeout(timer);
    }
  }
}
