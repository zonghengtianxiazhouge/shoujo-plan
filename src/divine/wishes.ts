import type { SimulationEngine } from "../core/engine.ts";
import { integer } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { ModelPort, ModelRequest, ModelResponse } from "../model/port.ts";
import { row } from "../story/schema.ts";
import { bounded, canonical, id, operations } from "./protocol.ts";
import { freezeQueries, hasPrivateText } from "./query.ts";
import type { FictionalRelations, MemoryReader } from "./query.ts";
import { accepted, commitPlan, divineView } from "./runtime.ts";
import type { DivineConfig } from "./runtime.ts";
import { wishInstructions } from "./wish-contract.ts";
import type { WishFrame } from "./wish-contract.ts";

export interface WishModel extends ModelPort {
  respond(request: ModelRequest, signal?: AbortSignal): Promise<ModelResponse>;
}
export type WishSettings = { port: WishModel; acceptExactMatch?: boolean; localExact?: boolean; timeoutMs?: number; repairs?: number; querySteps?: number; freshnessMs?: number; concurrency?: number };
export type WishStatus = "applied" | "registered" | "impossible" | "invalid" | "conflict" | "timeout" | "unavailable" | "switched" | "busy";
export type WishResult = { status: WishStatus };
// Trusted, optional parser for exact commands supported by an installed content pack.
export type ExactIntent = (wish: string) => Json | undefined;
type Pending = { text: string; response: Promise<WishResult> };
class WishFailure extends Error {
  readonly status: WishStatus;
  constructor(status: WishStatus) { super(status); this.status = status; }
}

export class WishService {
  #engine: SimulationEngine;
  readonly #config: DivineConfig;
  readonly #settings: Required<WishSettings>;
  readonly #memory: MemoryReader;
  readonly #exact: ExactIntent;
  readonly #relations: FictionalRelations;
  #scope = new AbortController();
  #pending = new Map<string, Pending>();

  constructor(engine: SimulationEngine, config: DivineConfig, settings: WishSettings,
    memory: MemoryReader = () => [], exact: ExactIntent = () => undefined, relations: FictionalRelations = () => ({})) {
    this.#engine = engine;
    this.#config = config;
    this.#settings = { port: settings.port, acceptExactMatch: settings.acceptExactMatch === true, localExact:settings.localExact===true, timeoutMs: integer(settings.timeoutMs ?? 15_000, "任务超时", 1, 120_000),
      concurrency: integer(settings.concurrency ?? 4, "并行任务预算", 1, 8),
      repairs: integer(settings.repairs ?? 1, "自动修正预算", 0, 2),
      querySteps: integer(settings.querySteps ?? 8, "查询步数", 0, 16),
      freshnessMs: integer(settings.freshnessMs ?? 300_000, "虚拟时效", 0, 3_600_000) };
    this.#memory = memory;
    this.#exact = exact;
    this.#relations = relations;
  }
  replaceWorld(engine: SimulationEngine): void {
    this.#scope.abort();
    this.#scope = new AbortController();
    this.#pending = new Map();
    this.#engine = engine;
  }
  submit(request: string, text: string): Promise<WishResult> {
    if (this.#config.wishAllowed && !this.#config.wishAllowed(id=>this.#engine.attribute(id)))
      return Promise.resolve({status:"impossible"});
    if (typeof text !== "string" || !text.trim() || text.length > 2048 || hasPrivateText(text))
      return Promise.resolve({ status: "invalid" });
    try { id(request); } catch { return Promise.resolve({ status: "invalid" }); }
    const pending = this.#pending;
    const prior = pending.get(request);
    if (prior) return prior.text === text ? prior.response : Promise.resolve({ status: "conflict" });
    if (pending.size >= this.#settings.concurrency && !Object.hasOwn(divineView(this.#engine).receipts, request))
      return Promise.resolve({ status: "busy" });
    const response = this.#run(request, text, this.#engine, this.#scope.signal)
      .catch((e: unknown): WishResult => ({ status: e instanceof WishFailure ? e.status : "invalid" }))
      .finally(() => pending.delete(request));
    pending.set(request, { text, response });
    return response;
  }
  async #ask(frame: WishFrame, scope: AbortSignal): Promise<Json> {
    if (scope.aborted) throw new WishFailure("switched");
    const modern=this.#config.formalPowers?.active(id=>this.#engine.attribute(id));
    const extra = modern ?
      "\n正式世界：优先查看 powers。已觉醒时，weather.override(op,place,weather=rain|clear|release) 设置或解除当前所在地点的人工天气；gift(op,actor,key,quantity) 仅正整数、已登记资源；passage(op,place,closed,durationMinutes) 仅登记公共地点与列出的时长。需校验访问和时限，不把通行当作角色必然前往。" : "";
    const prompt = JSON.stringify({ instructions: wishInstructions+extra, ...frame });
    if (prompt.length > 80_000) throw new WishFailure("invalid");
    const controller = new AbortController();
    const reply = await new Promise<ModelResponse>((resolve, reject) => {
      const stop = (reason: WishStatus) => { controller.abort(); reject(new WishFailure(reason)); };
      const switched = () => stop("switched");
      const timer = setTimeout(() => stop("timeout"), this.#settings.timeoutMs);
      scope.addEventListener("abort", switched, { once: true });
      const cleanup = () => { clearTimeout(timer); scope.removeEventListener("abort", switched); };
      controller.signal.addEventListener("abort", cleanup, { once: true });
      Promise.resolve().then(() => this.#settings.port.respond({ prompt }, controller.signal))
        .then(resolve, () => reject(new WishFailure("unavailable"))).finally(cleanup);
    });
    if (typeof reply?.text !== "string" || reply.text.length > 48_000) throw new WishFailure("invalid");
    return bounded(JSON.parse(reply.text));
  }
  async #run(request: string, wish: string, engine: SimulationEngine, scope: AbortSignal): Promise<WishResult> {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(wish));
    const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
    if (scope.aborted) throw new WishFailure("switched");
    try {
      const prior = accepted(engine, request, "wish", digest);
      if (prior) return { status: prior.chains.length ? "registered" : "applied" };
    } catch { return { status: "conflict" }; }
    let feedback = "";
    for (let attempt = 0; attempt <= this.#settings.repairs; attempt++) {
      const now = engine.nowMs;
      const history = engine.historySize;
      const sequence = engine.nextSequence;
      const expected=this.#exact(wish);
      const exact=expected ? operations(expected) : undefined;
      const first=exact?.[0];
      // A trusted parser can prove a single immediate positive resource grant is
      // time-independent. No model-supplied timing/targets or relative chain use this path.
      const immediate=exact?.length===1 && first && typeof first==="object" && !Array.isArray(first) &&
        first.op==="resource" && typeof first.delta==="number" && Number.isSafeInteger(first.delta) && first.delta>0;
      const fresh = () => {
        if (scope.aborted) throw new WishFailure("switched");
        if (!immediate && (engine.historySize !== history || engine.nextSequence !== sequence || engine.nowMs - now > this.#settings.freshnessMs))
          throw new WishFailure("conflict");
      };
      try {
        const gather=()=>freezeQueries(engine,this.#config,request,digest,this.#memory,this.#relations);
        const read: ReturnType<typeof gather> = immediate ? query=>gather()(query) : gather();
        if(exact&&this.#settings.localExact&&this.#settings.acceptExactMatch){
          const plan={operations:exact};
          const checked=read({topic:"validate",plan}) as {executable:boolean};
          if(!checked.executable)return {status:"invalid"};
          fresh();
          const receipt=commitPlan(engine,request,"wish",plan,digest);
          return {status:receipt.chains.length?"registered":"applied"};
        }
        const frame: WishFrame = { task: "divine.wish", phase: "plan", wish, now, feedback, attempt, evidence: [] };
        for (let step = 0; step <= this.#settings.querySteps; step++) {
          const raw = await this.#ask(frame, scope);
          fresh();
          const k = (raw as Record<string, Json>)?.kind;
          if (k === "impossible") { row(raw, "kind", "不可实现回复"); return { status: "impossible" }; }
          if (k === "query" && step < this.#settings.querySteps) {
            const d = row(raw, "kind query", "规划查询");
            frame.evidence.push({ query: d.query!, answer: read(d.query!) });
            continue;
          }
          if (k !== "plan") throw new WishFailure("invalid");
          const proposal = row(raw, "kind plan", "许愿方案");
          const plan = { operations: operations(proposal.plan) };
          if (exact && canonical(exact) !== canonical(plan.operations)) throw new Error("方案偏离明确愿望");
          const checked = read({ topic: "validate", plan }) as { executable: boolean; reason?: string };
          if (!checked.executable) throw new Error(checked.reason ?? "方案未通过世界校验");
          // The trusted parser matched every operation above. The permission check
          // and final transaction apply identically to both verification paths.
          if (!expected || !this.#settings.acceptExactMatch) {
            const verdict = await this.#ask({ ...frame, phase: "verify", evidence: [], candidate: plan }, scope);
            fresh();
            if (row(verdict, "kind", "愿望核对").kind !== "match") throw new Error("方案未满足原愿");
          }
          const receipt = commitPlan(engine, request, "wish", plan, digest);
          return { status: receipt.chains.length ? "registered" : "applied" };
        }
      } catch (error) {
        const status = error instanceof WishFailure ? error.status : "invalid";
        if (scope.aborted) return { status: "switched" };
        if (attempt === this.#settings.repairs || status !== "conflict" && status !== "invalid") return { status };
        // Give a useful reason without reflecting raw model output or transport errors.
        feedback = status === "conflict" ? "世界已经变化，请重新查询条件并从头规划。" :
          "结构、权限、引用、执行条件或愿望核对未通过；可用 validate 检查修正版。";
      }
    }
    return { status: "invalid" };
  }
}
