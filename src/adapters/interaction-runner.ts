import { scopedMeanings } from "../model/speech-scope.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { Evidence } from "../model/language.ts";
import { decodeTurnExpression, isPersonaExpression } from "../model/persona-expression.ts";
import { meanings, modelJson } from "../model/language.ts";
import { fitRequest, settingsFor } from "../model/tasks.ts";
import type { ModelConfig, TaskPort, TaskRequest } from "../model/tasks.ts";
import type { InteractionOptions, InteractionState, Job } from "../interaction/types.ts";
import { eligible, packet } from "../interaction/work.ts";
import { command } from "../interaction/runtime.ts";
import { BEGIN, CALENDAR, interactionView, PREPARE, WAKE, WORK } from "../interaction/state.ts";
import { STORY_DAY } from "../story/runtime.ts";
import { experimentalAppraisal } from "../interaction/appraisal.ts";
import { decodeMioReply, fitMioNarrative } from "../model/mio-narrative.ts";
import { canMioKeepSilent, mioReadProtocol, mioTextProtocol } from "../interaction/mio-narrative-contract.ts";

function fit(s: InteractionState, options: InteractionOptions, job: Job, config: ModelConfig, engine: SimulationEngine): TaskRequest {
  const r=fitRequest(config,packet(s,options,job,engine));
  if(options.narrativeCard&&job.actor==="lead"&&job.task==="express"&&r.settings.provider!=="mock"&&
    r.data.outside!==true&&r.data.unconfirmedPast!==true&&
    (options.narrativeReadCandidate||!s.turns[job.owner]?.receipt?.narrativeOffer))
    return fitMioNarrative(r,engine,s,s.turns[job.owner]!,job.created);
  return r;
}
const stamp = (s: InteractionState, j: Job) => ({ timeline: s.timeline, id: j.id, task: j.task, attempt: j.attempt });
export type ServiceMap = Partial<Record<"mock" | "deepseek" | "compatible", TaskPort>>;
export type WorkScope = { accepts: (job: Job) => boolean; contact: boolean; unavailable?: (job: Job) => void };
const allWork: WorkScope = { accepts: () => true, contact: true };

export class InteractionRunner {
  readonly #engine: SimulationEngine;
  readonly #options: InteractionOptions;
  readonly #config: ModelConfig;
  readonly #services: ServiceMap;
  readonly #limit: number;
  readonly #scope: WorkScope;
  readonly #flights = new Map<string, AbortController>();
  readonly #idle = new Set<() => void>();
  readonly #unsubscribe: () => void;
  #closed = false;
  #scheduled = false;
  constructor(engine: SimulationEngine, options: InteractionOptions, config: ModelConfig, services: ServiceMap,
    concurrency = 2, scope: WorkScope = allWork) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) throw new Error("并发限额无效");
    this.#engine = engine; this.#options = options; this.#config = config; this.#services = services; this.#limit = concurrency;
    this.#scope = scope;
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

  recoverInterrupted(retry = false) {
    const s = interactionView(this.#engine);
    for (const j of Object.values(s.jobs)) {
      if (!this.#scope.accepts(j) || this.#flights.has(j.id)) continue;
      if (j.status === "running") command(this.#engine, WORK, { op: "fail", ...stamp(s,j), error:"interrupted" });
      if (retry && (j.status === "running" || j.error === "interrupted")) this.retry(j.id);
    }
  }
  retry(id: string) {
    const s = interactionView(this.#engine), j = s.jobs[id];
    if (j?.status === "failed" && this.#scope.accepts(j)) command(this.#engine, WORK, {op:"retry", ...stamp(s,j)});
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
    if (engine.ended) { this.close(); return; }
    let s = interactionView(engine);
    if (this.#scope.contact && Object.keys(s.intents).length) {
      for (const actor of Object.keys(s.intents)) command(engine, WORK, {op:"contact",actor,timeline:s.timeline});
      s = interactionView(engine);
    }
    const priority = { express:0, understand:1, story:2, daily:3 };
    const all = Object.values(s.jobs).filter(this.#scope.accepts);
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
    try { request = fit(s,this.#options,j,this.#config,engine); } catch { /* Remains a recoverable failed task. */ }
    const refs = ((request?.data.evidence ?? []) as Evidence[]).map(e => e.ref);
    command(engine, WORK, {op:"claim", ...stamp(s,j), refs});
    const ticket = { ...stamp(s,j), attempt:j.attempt+1 };
    const current = interactionView(engine).jobs[j.id]!;
    if (current.status !== "running" || current.attempt !== ticket.attempt) return;
    let error: Job["error"] = "unavailable";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let beforeSettlement = true;
    const experimentalHearing = this.#options.appraisalRules === experimentalAppraisal && j.task === "understand";
    try {
      if (!request) { error = "invalid"; throw new Error(); }
      const appraisal = j.task === "express" ? s.turns[j.owner]?.receipt?.appraisal : undefined;
      if (appraisal && appraisal.source !== "program" && appraisal.source !== "model") {
        command(engine, WORK, {op:"result", ...ticket, value:{text:"我先想一想。",refs:[]},mode:"mock"});
        return;
      }
      const service = this.#services[request.settings.provider];
      if (!service) throw new Error();
      const timeout = new Promise<never>((_,reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error("aborted")), {once:true});
        timer = setTimeout(() => { error = "timeout"; controller.abort(); }, request.settings.timeoutMs);
      });
      const result = await Promise.race([service.respond({...request,signal:controller.signal}), timeout]);
      if (this.#closed || engine.ended) return;
      error = "invalid";
      const value = request.outputStyle==="mio-narrative" ?
        decodeMioReply(result.text,refs,s.turns[j.owner]?.receipt?.narrativeOffer==="read",canMioKeepSilent(s.turns[j.owner]!)) :
        isPersonaExpression(request) ? decodeTurnExpression(request,result.text,refs) :
        request.task === "understand" && request.data.scopeVersion === 1 ?
          scopedMeanings(modelJson(result.text),String(request.data.original)) : modelJson(result.text);
      if (experimentalHearing && request.data.scopeVersion !== 1) meanings(value,String(request.data.original));
      const narrative = request.outputStyle==="mio-narrative" ||
        this.#options.narrativeCard&&j.actor==="lead"&&j.task==="understand"&&request.settings.provider!=="mock";
      const readCandidate = this.#options.narrativeReadCandidate&&
        (j.task==="understand"||s.turns[j.owner]?.receipt?.narrativeOffer==="read");
      beforeSettlement = false;
      command(engine, WORK, {op:"result", ...ticket, value,
        mode:request.settings.provider === "mock" ? "mock" : "model",
        ...(narrative?{narrative:readCandidate?mioReadProtocol:mioTextProtocol}:{})});
    } catch {
      if (!this.#closed && !engine.ended) {
        if (experimentalHearing && beforeSettlement && !s.turns[j.owner]?.choice &&
            (error === "invalid" || error === "unavailable" || error === "timeout") &&
            interactionView(engine).jobs[j.id]?.status === "running") {
          command(engine, WORK, {op:"result", ...ticket, value:{items:[]},mode:"mock",appraisalFallback:error});
          return;
        }
        command(engine, WORK, {op:"fail", ...ticket, error});
        if (error === "unavailable" || controller.signal.aborted) this.#scope.unavailable?.(j);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
