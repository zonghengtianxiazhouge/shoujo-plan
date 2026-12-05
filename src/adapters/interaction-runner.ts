import { routineHearing, scopedMeanings } from "../model/speech-scope.ts";
import { DAY_MS } from "../core/clock.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { Evidence, ModelInput } from "../model/language.ts";
import { decodeTurnExpression, isPersonaExpression } from "../model/persona-expression.ts";
import { meanings, modelJson } from "../model/language.ts";
import { readProgramRequest } from "../model/program-voice.ts";
import { programAnswer } from "../interaction/program-voice.ts";
import { ContextInsufficient, fitRequest, settingsFor } from "../model/tasks.ts";
import type { ModelConfig, TaskPort, TaskRequest, TaskResult } from "../model/tasks.ts";
import type { InteractionOptions, InteractionState, Job, Mode } from "../interaction/types.ts";
import { eligible, packet } from "../interaction/work.ts";
import { command } from "../interaction/runtime.ts";
import { BEGIN, CALENDAR, interactionView, PREPARE, WAKE, WORK } from "../interaction/state.ts";
import { STORY_DAY,storyView } from "../story/runtime.ts";
import { experimentalAppraisal } from "../interaction/appraisal.ts";
import type { AppraisalFallback } from "../interaction/appraisal.ts";
import { json } from "../core/json.ts";
import { readSubjectiveHearing, socialVersion } from "../model/social-hearing.ts";
import type { AppraisalOffer } from "../model/social-hearing.ts";
import { IntentRejected, licensedOffers, managedIntention, SPEND_INTENTION_CALL } from "../interaction/intention.ts";
import { intentionDraftPacket } from "../model/intention-expression.ts";
import { callBudgetPolicy } from "../model/call-budget.ts";
import { runIntentionTurn } from "./r-series-intention-turn.ts";
import type { IntentionTrialPort, IntentionTransport, IntentPhase } from "./r-series-intention-turn.ts";
import { budgetedIntention, IntentionBudgetFailure } from "./r-series-intention-budget.ts";
import { canKeepSilent } from "../interaction/expression-context.ts";
import { probeSemanticRecall } from "./semantic-recall.ts";
import type { SemanticTrialPort } from "./semantic-recall.ts";
import { reflectionChoice } from "../interaction/reflection.ts";
import type { ReflectionOption } from "../interaction/reflection.ts";
import { planChoice } from "../r3/local-plan.ts";
import type { PlanOption } from "../r3/local-plan.ts";
const stamp = (s: InteractionState, j: Job) => ({ timeline: s.timeline, id: j.id, task: j.task, attempt: j.attempt });
export type ServiceMap = Partial<Record<"mock" | "deepseek" | "compatible", TaskPort>>;
type Foreground = { active(): boolean; isDeferred(job: Job): boolean };
export type WorkScope = { accepts: (job: Job) => boolean; contact: boolean; unavailable?: (job: Job) => void; foreground?:Foreground };
const allWork: WorkScope = { accepts: () => true, contact: true };
const canFallback = (reason: Job["error"]): reason is AppraisalFallback =>
  reason === "invalid" || reason === "unavailable" || reason === "timeout";
const intentionCalls=new Set([SPEND_INTENTION_CALL]);
type AttemptLog={owner:string;phase:IntentPhase;wall:number};
const autonomous=(s:InteractionState,j:Job)=>j.task==="express"&&s.turns[j.owner]?.input===null;
const optional=(s:InteractionState,j:Job)=>autonomous(s,j)||j.task==="reflection"||j.task==="planning";
const priority={express:0,understand:1,planning:3,story:4,daily:5,reflection:6};

export function foregroundOrder(s:InteractionState,ready:Job[],now:number) {
  const actorLoad=new Map<string,number>(), day=Math.floor(now/DAY_MS);
  for(const j of Object.values(s.jobs))
    if(j.actor&&optional(s,j)&&Math.floor(j.created/DAY_MS)===day){
      const key=j.task+"/"+j.actor;
      actorLoad.set(key,(actorLoad.get(key)??0)+j.attempt);
    }
  const rank=(j:Job)=>autonomous(s,j)?2:priority[j.task];
  const load=(j:Job)=>optional(s,j)?actorLoad.get(j.task+"/"+j.actor)??0:0;
  return ready.sort((a,b)=>rank(a)-rank(b)||load(a)-load(b)||a.created-b.created);
}

export class InteractionRunner {
  readonly #engine: SimulationEngine;
  readonly #options: InteractionOptions;
  readonly #config: ModelConfig;
  readonly #services: ServiceMap;
  readonly #limit: number;
  readonly #scope: WorkScope;
  readonly #intention?:IntentionTrialPort;
  readonly #semantic?:SemanticTrialPort;
  readonly #flights = new Map<string, AbortController>();
  readonly #idle = new Set<() => void>();
  readonly #unsubscribe: () => void;
  #closed = false;
  #scheduled = false;
  constructor(engine: SimulationEngine, options: InteractionOptions, config: ModelConfig, services: ServiceMap,
    concurrency = 2, scope: WorkScope = allWork, intention?:IntentionTrialPort,semantic?:SemanticTrialPort) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) throw new Error("并发限额无效");
    this.#engine = engine; this.#options = options; this.#config = config; this.#services = services; this.#limit = concurrency;
    this.#scope = scope;
    if(intention)this.#intention=intention;
    if(semantic)this.#semantic=semantic;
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
    const foreground=this.#scope.foreground;
    const players=new Set(foreground?Object.values(s.jobs).filter(j=>s.turns[j.owner]?.input!=null&&
      ["ready","running","waiting"].includes(j.status)&&(j.until===null||j.until>engine.nowMs)&&this.#scope.accepts(j)).map(j=>j.actor):[]);
    if (this.#scope.contact && (!foreground||foreground.active()) && Object.keys(s.intents).length) {
      for (const actor of Object.keys(s.intents)) {
        if(players.has(actor))continue;
        command(engine, WORK, foreground&&!this.#intention?.budget?
          {op:"skip-initiative",actor,timeline:s.timeline,error:"budget_required"}:{op:"contact",actor,timeline:s.timeline});
      }
      s = interactionView(engine);
    }
    if(foreground){
      let skipped=false;
      for(const j of Object.values(s.jobs)){
        if(j.status!=="ready"||!optional(s,j)||!this.#scope.accepts(j))continue;
        const reason=foreground.isDeferred(j)?"outside_foreground":autonomous(s,j)&&players.has(j.actor)?"player_priority":
          !this.#intention?.budget?"budget_required":null;
        if(reason){
          const op=j.task==="reflection"?"skip-reflection":j.task==="planning"?"skip-planning":"skip-initiative";
          command(engine,WORK,{op,...stamp(s,j),error:reason});
          skipped=true;
        }
      }
      if(skipped)s = interactionView(engine);
    }
    const all = Object.values(s.jobs).filter(this.#scope.accepts);
    let available = this.#limit - all.filter(j => j.status === "running").length;
    const ready=all.filter(j => eligible(s,j,engine.nowMs));
    const jobs=foreground?foregroundOrder(s,ready,engine.nowMs):ready.sort((a,b)=>priority[a.task]-priority[b.task]);
    for (const j of jobs) {
      if(foreground&&optional(s,j)&&!foreground.active())continue;
      if (available <= 0 || this.#flights.size >= this.#limit) break;
      if (this.#flights.has(j.id)) continue;
      available--;
      const controller = new AbortController();
      this.#flights.set(j.id, controller);
      const work=this.#perform(s,j,controller).finally(() => { this.#flights.delete(j.id); this.#schedule(); });
      this.#intention?.budget?.track(work);
    }
    if (!this.#flights.size) { for (const done of this.#idle) done(); this.#idle.clear(); }
  }
  async #perform(s: InteractionState, j: Job, controller: AbortController) {
    const engine = this.#engine;
    const turn=s.turns[j.owner];
    const managed=j.task==="express"&&managedIntention(this.#options,turn);
    const planning=j.task==="planning", cognition=planning||j.task==="reflection";
    const trialHearing=Boolean(this.#options.rSeriesIntents&&j.task==="understand"&&turn?.hearing?.subject&&!turn.choice);
    const local = j.task === "understand" && turn?.hearing?.subject && !turn.choice ? routineHearing(turn.input!) : undefined;
    let context:ModelInput|undefined;
    let request: TaskRequest | undefined;
    let fitFailure: Job["error"] = "invalid";
    let historyFit: TaskRequest["historyFit"];
    try {
      if(!local) {
        context=packet(s,this.#options,j,engine,this.#intention?.life);
        if(managed&&this.#intention) {
          const offers=licensedOffers(this.#intention.life,this.#options,turn);
          context.data.intentionAt=new Date(j.created).toISOString().slice(0,16).replace("T"," ");
          // Freeze only this actor's activity labels. The verifier does not
          // need routes, other people's states or the full character profile.
          context.data.intentionActivity=turn!.frame!.profile[10]!.split("、");
          context.data.intentionKnownCommitments=json(turn.frame?.dossier?.commitments??[]);
          context.data.intentionMayKeepSilent=canKeepSilent(this.#options,turn,s,j,storyView(engine));
          request=fitRequest(this.#config,intentionDraftPacket(context,offers));
        } else request=fitRequest(this.#config,context);
      }
    }
    catch (error) {
      if (error instanceof ContextInsufficient) { fitFailure="context_insufficient";historyFit=error.fit; }
      else if(planning&&error instanceof IntentRejected)fitFailure="intention_stale";
    }
    historyFit ??= request?.historyFit;
    const refs = ((request?.data.evidence ?? []) as Evidence[]).map(e => e.ref);
    command(engine, WORK, {op:"claim", ...stamp(s,j), refs,
      ...(historyFit ? {historyFit:json(historyFit)} : {}),
      ...(request?.personaAudit ? {personaAudit:json(request.personaAudit)} : {})});
    const ticket = { ...stamp(s,j), attempt:j.attempt+1 };
    const current = interactionView(engine).jobs[j.id]!;
    if (current.status !== "running" || current.attempt !== ticket.attempt) return;
    let error: Job["error"] = "unavailable";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let beforeSettlement = true;
    let budgeted:ReturnType<typeof budgetedIntention>|undefined;
    let terminal:string|undefined;
    let started:number|undefined, usage:TaskResult["usage"];
    const measure=()=>started===undefined?{}:{requestMetrics:{elapsedMs:Math.round(performance.now()-started),
      inputTokens:usage?.input??null,outputTokens:usage?.output??null}};
    const experimentalHearing = this.#options.appraisalRules === experimentalAppraisal && j.task === "understand";
    try {
      if (local) {
        const semantic=this.#semantic ? await probeSemanticRecall(engine,this.#options,this.#semantic,j.owner,json(local),controller.signal) : undefined;
        if(this.#closed||engine.ended||controller.signal.aborted)return;
        beforeSettlement = false;
        error = "invalid";
        command(engine, WORK, {op:"result", ...ticket, value:local,mode:"mock",...(semantic?{semanticRecall:json(semantic)}:{})});
        return;
      }
      if (!request) { error = fitFailure; throw new Error(); }
      const appraisal = j.task === "express" ? s.turns[j.owner]?.receipt?.appraisal : undefined;
      if (appraisal && appraisal.source !== "program" && appraisal.source !== "model") {
        if (this.#options.rSeriesContext || this.#options.rSeriesAppraisals) { error=appraisal.source; throw Error(error); }
        command(engine, WORK, {op:"result", ...ticket, value:{text:"我先想一想。",refs:[]},mode:"mock"});
        return;
      }
      const service = this.#services[request.settings.provider];
      if (!service) throw new Error();
      let mode:Mode=request.settings.provider==="mock" ? "mock" : "model";
      // Remote experiments require a separately verified route and fee grant.
      if((managed||trialHearing||cognition)&&(!this.#intention||mode!=="mock")) throw Error("试验调用需要本机核验入口");
      const budget=this.#intention?.budget;
      if((managed||trialHearing||cognition)&&budget){
        const binding=await budget.bind(j,ticket.attempt);
        budgeted=budgetedIntention(binding,controller,service);
        if(binding.meter)mode=binding.meter.source;
      }
      if(cognition){
        if(!budgeted)throw new IntentionBudgetFailure("intention_budget","独立认知任务需要已授权的前台额度");
        const decision=await budgeted.ask("express",request,r=>{
          const raw=modelJson(r.text);
          return {ok:true,value:planning?
            {steps:planChoice(raw,request!.data.planningOptions as Pick<PlanOption,"id"|"intention">[],
              request!.data.planningAnchor as string|null)}:
            {goal:reflectionChoice(raw,request!.data.reflectionOptions as ReflectionOption[])}};
        });
        if(this.#closed||engine.ended||controller.signal.aborted)return;
        if(!decision.ok)throw Error("独立认知任务没有候选收据");
        error="invalid";
        command(engine,WORK,{op:"result",...ticket,value:json(decision.value),mode});
        const applied=interactionView(engine);
        terminal=planning ? "planning_"+(applied.plans?.[j.owner]?.result?.status??"expired") :
          applied.jobs[j.id]?.status!=="done"?"reflection_expired":
          decision.value.goal?"reflection_proposed":"reflection_no_candidate";
        return;
      }
      const ask:IntentionTransport=budgeted?.ask??(async(phase,r,inspect)=>{
        const now=Date.now();
        const past=engine.historyBetween(turn!.at,engine.nowMs,intentionCalls).map(h=>h.payload as AttemptLog).filter(p=>p.owner===j.owner);
        const opened=past[0]?.wall??now, remaining=opened+callBudgetPolicy.opportunityMs-now;
        if(now<opened || remaining<=0 || past.length>=callBudgetPolicy.attemptsPerOpportunity || past.some(p=>p.phase===phase)) {
          error="intention_limit";throw Error("本轮试验机会已用完");
        }
        controller.signal.throwIfAborted();
        command(engine,SPEND_INTENTION_CALL,{owner:j.owner,job:j.id,attempt:ticket.attempt,phase,wall:now});
        let cancel:()=>void=()=>{};
        error="unavailable";
        const deadline=new Promise<never>((_,reject)=>{
          cancel=()=>reject(Error("本轮已取消"));
          controller.signal.addEventListener("abort",cancel,{once:true});
          timer=setTimeout(()=>{error="timeout";controller.abort();},Math.min(r.settings.timeoutMs,remaining));
        });
        try {
          const result=await Promise.race([service.respond({...r,signal:controller.signal}),deadline]);
          if(Date.now()-now>=remaining){error="timeout";throw Error("本轮试验机会已超时");}
          error="invalid";
          controller.signal.throwIfAborted();
          return inspect(result);
        } finally {clearTimeout(timer);controller.signal.removeEventListener("abort",cancel);}
      });
      if(managed) {
        await runIntentionTurn(context!,request,this.#config,this.#intention!,j.owner,ticket.attempt,mode,controller.signal,ask,budgeted?.checkTime,
          marker=>programAnswer(s,turn!,current,storyView(engine),marker,this.#options.rSeriesNaturalBoundary==="hybrid"));
        terminal=interactionView(engine).turns[j.owner]?.silence?"silence":"delivered";
        return;
      }
      if(trialHearing) {
        const understood=await ask("understand",request,r=>({ok:true,
          value:readSubjectiveHearing(modelJson(r.text),String(request!.data.original),request!.data.socialContext as AppraisalOffer)}));
        if(!understood.ok)throw Error("不能用修复草稿给来话结算");
        const semantic=this.#semantic ? await probeSemanticRecall(engine,this.#options,this.#semantic,j.owner,json(understood.value),controller.signal) : undefined;
        if(this.#closed || engine.ended||controller.signal.aborted) return;
        beforeSettlement=false;
        error="invalid";
        command(engine,WORK,{op:"result",...ticket,value:understood.value,mode,...(semantic?{semanticRecall:json(semantic)}:{})});
        terminal="understood"; // The express job owns the rest of this same root.
        return;
      }
      const timeout = new Promise<never>((_,reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error("aborted")), {once:true});
        timer = setTimeout(() => { error = "timeout"; controller.abort(); }, request.settings.timeoutMs);
      });
      if(request.historyFit && request.settings.provider!=="mock") started=performance.now();
      const result = await Promise.race([service.respond({...request,signal:controller.signal}), timeout]);
      usage=result.usage;
      if (this.#closed || engine.ended) return;
      error = "invalid";
      const marker=request.task==="express"&&request.data.naturalBoundary===1?readProgramRequest(modelJson(result.text),request.data.cognitiveShortReplies):undefined;
      const value = marker?programAnswer(s,turn!,current,storyView(engine),marker,this.#options.rSeriesNaturalBoundary==="hybrid"):isPersonaExpression(request) ? decodeTurnExpression(request,result.text,refs) :
        request.task === "understand" && request.data.scopeVersion === 1 ?
          request.data.socialVersion===socialVersion ? readSubjectiveHearing(modelJson(result.text),String(request.data.original),
            request.data.socialContext as AppraisalOffer) : scopedMeanings(modelJson(result.text),String(request.data.original)) : modelJson(result.text);
      if (experimentalHearing && request.data.scopeVersion !== 1) meanings(value,String(request.data.original));
      const semantic=this.#semantic&&j.task==="understand" ?
        await probeSemanticRecall(engine,this.#options,this.#semantic,j.owner,json(value),controller.signal) : undefined;
      if(this.#closed||engine.ended||controller.signal.aborted)return;
      beforeSettlement = false;
      command(engine, WORK, {op:"result", ...ticket, value, ...measure(),...(semantic?{semanticRecall:json(semantic)}:{}),
        mode:request.settings.provider === "mock" ? "mock" : "model"});
    } catch (cause) {
      if(managed||trialHearing||cognition) {
        if(cause instanceof IntentRejected) error=cause.reason==="infeasible"?"intention_infeasible":cause.reason==="unwilling"?"intention_unwilling":
          cause.reason==="stale"?"intention_stale":cause.reason==="storage"?"intention_storage":cause.reason;
        if(cause instanceof IntentionBudgetFailure) error=cause.jobError;
        if(cause instanceof ContextInsufficient) error="context_insufficient";
      }
      if (!this.#closed && !engine.ended) {
        if (experimentalHearing && !(trialHearing&&this.#intention?.budget) && beforeSettlement && !s.turns[j.owner]?.choice &&
            canFallback(error) &&
            interactionView(engine).jobs[j.id]?.status === "running") {
          command(engine, WORK, {op:"result", ...ticket, value:{items:[]},mode:"mock",appraisalFallback:error});
          return;
        }
        command(engine, WORK, {op:"fail", ...ticket, error,...measure()});
        if (error === "unavailable" || controller.signal.aborted) this.#scope.unavailable?.(j);
      }
    } finally {
      clearTimeout(timer);
      if(budgeted&&terminal!=="understood") {
        // Closure is for the evidence ledger. Even if that final write fails
        // it cannot revoke or repeat a speech/appointment already committed.
        try {await budgeted.close(terminal??(this.#closed?"interrupted":error??"invalid"));}
        catch {this.#scope.unavailable?.(j);}
      }
    }
  }
}
