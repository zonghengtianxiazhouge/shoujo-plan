import { prettyModelTrace } from "../model/diagnostics.ts";
import { directGameAnswer, voiceView } from "../interaction/voice-book.ts";
import { lifeActor } from "../life/runtime.ts";
import type { BeginModelTrace, ModelWireTrace } from "../model/diagnostics.ts";
import { routineHearing, scopedMeanings } from "../model/speech-scope.ts";
import { associatedHearing } from "../model/voice-hearing.ts";
import { associationMenu } from "../interaction/voice-association.ts";
import { offeredConfidence } from "../interaction/relationship.ts";
import { DAY_MS } from "../core/clock.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { Evidence, ModelInput } from "../model/language.ts";
import { decodeTurnExpression, isPersonaExpression } from "../model/persona-expression.ts";
import { meanings, modelJson } from "../model/language.ts";
import { readProgramRequest } from "../model/program-voice.ts";
import { programAnswer } from "../interaction/program-voice.ts";
import { ModelBlocked, ContextInsufficient, fitRequest, settingsFor } from "../model/tasks.ts";
import type { ModelConfig, TaskPort, TaskRequest, TaskResult } from "../model/tasks.ts";
import type { InteractionOptions, InteractionState, Job, Mode } from "../interaction/types.ts";
import { contactReady,continuesExchange, eligible, packet } from "../interaction/work.ts";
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
declare const __SHOUJO_DESKTOP__:boolean;
export type ServiceMap = Partial<Record<"mock" | "deepseek" | "compatible", TaskPort>>;
type Foreground = { active(): boolean; isDeferred(job: Job): boolean };
export type WorkScope = { skipInitiative?:(actor:string)=>boolean; accepts: (job: Job) => boolean; contact: boolean; unavailable?: (job: Job) => void; foreground?:Foreground; beginDiagnostic?:BeginModelTrace; holdGeneration?:()=>()=>void };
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
  cancelGeneration() {
    // Close first: a provider that ignores cancellation cannot settle a late reply.
    this.close();
    if (this.#engine.ended) return;
    const s=interactionView(this.#engine);
    for (const id of this.#flights.keys()) {
      const job=s.jobs[id];
      if (job?.status==="running") command(this.#engine,WORK,{op:"fail",...stamp(s,job),error:"interrupted"});
    }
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
        if(players.has(actor)||!contactReady(s,this.#options,actor,engine.nowMs))continue;
        if(this.#scope.skipInitiative?.(actor)){
          command(engine,WORK,{op:"omit-contact",actor,timeline:s.timeline});
          continue;
        }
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
      if(autonomous(s,j)&&j.actor&&!continuesExchange(s.turns[j.owner]?.encounter?.occasion?.why)&&this.#scope.skipInitiative?.(j.actor)){
        command(engine,WORK,{op:"omit-opening",...stamp(s,j)});
        continue;
      }
      available--;
      const controller = new AbortController();
      this.#flights.set(j.id, controller);
      let release:(()=>void)|undefined;
      const hold=()=>{release??=this.#scope.holdGeneration?.();};
      const work=this.#perform(s,j,controller,hold).finally(() => {
        release?.(); this.#flights.delete(j.id); this.#schedule();
      });
      this.#intention?.budget?.track(work);
    }
    if (!this.#flights.size) { for (const done of this.#idle) done(); this.#idle.clear(); }
  }
  async #perform(s: InteractionState, j: Job, controller: AbortController, hold:()=>void) {
    const engine = this.#engine;
    const turn=s.turns[j.owner];
    const managed=j.task==="express"&&managedIntention(this.#options,turn);
    const planning=j.task==="planning", cognition=planning||j.task==="reflection";
    const trialHearing=Boolean(this.#options.rSeriesIntents&&j.task==="understand"&&turn?.hearing?.subject&&!turn.choice);
    const book=this.#options.voiceBook;
    const withVoice=j.task==="understand"&&book&&turn?.actor===book.actor&&!turn.choice&&!turn.hearing;
    const assisted=withVoice&&this.#config.voiceAssociations;
    const direct=assisted&&directGameAnswer(book,s,turn,lifeActor({getAttribute:engine.attribute.bind(engine)},turn.actor),engine.nowMs);
    const local = direct?{scope:"personal",items:[],association:null}:
      j.task === "understand" && turn?.hearing?.subject && !turn.choice ? routineHearing(turn.input!) : undefined;
    let context:ModelInput|undefined;
    let request: TaskRequest | undefined;
    let fitFailure: Job["error"] = "invalid";
    let historyFit: TaskRequest["historyFit"];
    let voiceFit: TaskRequest["voiceFit"];
    try {
      if(!local) {
        context=packet(s,this.#options,j,engine,this.#intention?.life);
        if(assisted&&context.data.scopeVersion===1){
          const {original,...rest}=context.data;
          const menu=associationMenu(s,book,turn);
          const source=offeredConfidence(s,turn,this.#options.replyWindowMin,engine);
          const listening=source&&menu.recent.at(-1)?.say===s.turns[source]?.reply?.text;
          context={task:"understand",data:{...rest,associations:json(menu),...listening?{listeningNow:true}:{},original:original!}};
        }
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
      if (error instanceof ContextInsufficient) { fitFailure="context_insufficient";historyFit=error.fit;voiceFit=error.voiceFit; }
      else if(planning&&error instanceof IntentRejected)fitFailure="intention_stale";
    }
    historyFit ??= request?.historyFit;
    voiceFit ??= request?.voiceFit;
    const refs = ((request?.data.evidence ?? []) as Evidence[]).map(e => e.ref);
    command(engine, WORK, {op:"claim", ...stamp(s,j), refs,
      ...(historyFit ? {historyFit:json(historyFit)} : {}),
      ...(request?.personaAudit ? {personaAudit:json(request.personaAudit)} : {})});
    const ticket = { ...stamp(s,j), attempt:j.attempt+1 };
    const current = interactionView(engine).jobs[j.id]!;
    if (current.status !== "running" || current.attempt !== ticket.attempt) return;
    const diagnostic = (j.task==="understand"||j.task==="express") ? this.#scope.beginDiagnostic?.({
      turn:j.owner,job:j.id,actor:j.actor,task:j.task,attempt:ticket.attempt,input:turn?.input??null,at:engine.nowMs,
    }) : undefined;
    // An adapter may ignore cancellation and finish after the timeout, disconnect, or a retry.
    // Its old request is still useful evidence, but its late bytes cannot amend that receipt.
    const wireOpen=()=>{
      if(this.#closed||controller.signal.aborted||engine.ended)return false;
      const job=interactionView(engine).jobs[j.id];
      return job?.attempt===ticket.attempt&&job.status==="running";
    };
    const wire:ModelWireTrace|undefined=diagnostic&&{
      request(...args){if(wireOpen())diagnostic.wire.request(...args);},
      response(meta){if(wireOpen())diagnostic.wire.response(meta);},
      failure(reason){if(wireOpen())diagnostic.wire.failure(reason);},
    };
    const reasons:string[]=[];
    let stage="请求准备", originalText:string|undefined, programWording=false;
    if(diagnostic&&request)diagnostic.update({assembly:prettyModelTrace({
      system:request.system,history:request.history??[],prompt:request.prompt,historyFit:request.historyFit,voiceFit,allowedReferences:refs,
      source:request.settings.provider==="mock"?"离线示例":"真实模型",
    })});
    if(diagnostic&&(historyFit||voiceFit)&&!request)diagnostic.update({assembly:prettyModelTrace({historyFit,voiceFit,allowedReferences:refs})});
    const renderReason=()=>reasons.join("\n");
    if(diagnostic&&voiceFit)reasons.push("最近 "+voiceFit.hours+" 小时 · "+(request?"保留 ":"未发送 ")+
      voiceFit.retained+" / "+voiceFit.available+" 轮"+(voiceFit.cut==="transport"?"（传输上限）":voiceFit.cut?"（上下文上限）":""));
    if(diagnostic&&voiceFit?.profileOnly)reasons.push("窗口放不下完整人格段落，仅保留当前人物投影。");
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
        if(this.#semantic)hold();
        if(diagnostic){reasons.push("来话命中本地理解规则；没有发送模型请求");diagnostic.update({parsed:prettyModelTrace(local)});}
        const semantic=this.#semantic ? await probeSemanticRecall(engine,this.#options,this.#semantic,j.owner,json(local),controller.signal) : undefined;
        if(this.#closed||engine.ended||controller.signal.aborted)return;
        beforeSettlement = false;
        error = "invalid";
        command(engine, WORK, {op:"result", ...ticket, value:local,mode:"mock",...(semantic?{semanticRecall:json(semantic)}:{})});
        return;
      }
      if (!request) { error = fitFailure; reasons.push(fitFailure==="context_insufficient"?"上下文容量不足，没有发送模型请求":"无法组装有效请求"); throw new Error(); }
      if(j.task==="story"&&request.data.director){
        const d=request.data.director as {options:{id:string}[]};
        if(!d.options.length){
          command(engine,WORK,{op:"result",...ticket,value:{candidate:null,reason:"没有新的可用机会"},mode:"mock"});
          return;
        }
      }
      const appraisal = j.task === "express" ? s.turns[j.owner]?.receipt?.appraisal : undefined;
      if (appraisal && appraisal.source !== "program" && appraisal.source !== "model") {
        if (this.#options.rSeriesContext || this.#options.rSeriesAppraisals) { error=appraisal.source; throw Error(error); }
        reasons.push("理解任务降级：本轮使用程序兜底，不调用表达模型");
        command(engine, WORK, {op:"result", ...ticket, value:{text:"我先想一想。",refs:[]},mode:"mock"});
        return;
      }
      request={...request,...(j.actor?{actor:j.actor}:{}),at:j.created,initiative:turn?.input===null};
      const selected=this.#services[request.settings.provider];
      if(selected?.local?.(request))request={...request,settings:{...request.settings,provider:"mock"}};
      const service = this.#services[request.settings.provider];
      if (!service) throw new Error();
      let mode:Mode=request.settings.provider==="mock" ? "mock" : "model";
      // Remote experiments require a separately verified route and fee grant.
      if((managed||trialHearing||cognition)&&(typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__||!this.#intention||mode!=="mock")) throw Error("试验调用需要本机核验入口");
      // No lease for a simple local answer, an unready reply, or settings validation.
      // Keep a real game request held through parsing AND the one authorized settlement.
      if(mode==="model" || this.#intention)hold();
      if((typeof __SHOUJO_DESKTOP__==="undefined" || !__SHOUJO_DESKTOP__) && (managed||trialHearing||cognition)){
        const budget=this.#intention?.budget;
        if(budget){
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
            stage="模型或离线服务";
            const result=await Promise.race([service.respond({...r,signal:controller.signal,...(wire&&mode==="model"?{diagnostic:wire}:{})}),deadline]);
            if(Date.now()-now>=remaining){error="timeout";throw Error("本轮试验机会已超时");}
            error="invalid";
            controller.signal.throwIfAborted();
            if(diagnostic&&mode==="mock")diagnostic.update({format:"离线示例（无网络请求）",response:result.text});
            stage="解析与协议校验";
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
      }
      const timeout = new Promise<never>((_,reject) => {
        controller.signal.addEventListener("abort", () => reject(new Error("aborted")), {once:true});
        timer = setTimeout(() => { error = "timeout"; controller.abort(); }, request!.settings.timeoutMs);
      });
      if(request.historyFit && request.settings.provider!=="mock") started=performance.now();
      stage="模型或离线服务";
      const dispatch=async()=>{
        try{return await service.respond({...request!,signal:controller.signal,...(wire&&mode==="model"?{diagnostic:wire}:{})});}
        catch(e){
          if(!(e instanceof ModelBlocked)||!this.#services.mock||controller.signal.aborted)throw e;
          mode="mock";reasons.push(e.message+" 改用程序处理。");
          return this.#services.mock.respond({...request!,signal:controller.signal});
        }
      };
      const result = await Promise.race([dispatch(),timeout]);
      if(diagnostic&&mode==="mock")diagnostic.update({format:"离线示例（无网络请求）",response:result.text});
      stage="解析与协议校验";
      if(diagnostic&&j.task==="express")try{
        const raw=modelJson(result.text);
        if(raw&&typeof raw==="object"&&!Array.isArray(raw)){
          const candidate=raw.say??raw.text??raw.impression;
          if(typeof candidate==="string")originalText=candidate;
        }else if(typeof raw==="string")originalText=raw;
      }catch { /* The real parser below still establishes the decision. */ }
      usage=result.usage;
      if(diagnostic&&mode==="model"&&usage)reasons.push("服务回执（token） · 输入 "+usage.input+" · 输出 "+usage.output+
        " · 缓存读取 "+(usage.cacheRead??"未报告")+" · 写入 "+(usage.cacheWrite??"未报告"));
      if (this.#closed || engine.ended) return;
      error = "invalid";
      const marker=request.task==="express"&&request.data.naturalBoundary===1?readProgramRequest(modelJson(result.text),request.data.cognitiveShortReplies):undefined;
      const value = marker?programAnswer(s,turn!,current,storyView(engine),marker,this.#options.rSeriesNaturalBoundary==="hybrid"):isPersonaExpression(request) ? decodeTurnExpression(request,result.text,refs,diagnostic?(reason,rewrote)=>{reasons.push(reason);programWording ||= rewrote===true;}:undefined) :
        request.task === "understand" && request.data.scopeVersion === 1 ?
          request.data.associations?associatedHearing(modelJson(result.text),String(request.data.original),false,request.data.listeningNow===true):
          request.data.socialVersion===socialVersion ? readSubjectiveHearing(modelJson(result.text),String(request.data.original),
            request.data.socialContext as AppraisalOffer) :
          {...scopedMeanings(modelJson(result.text),String(request.data.original)),...withVoice?{association:null}:{}} :
          modelJson(result.text);
      if(diagnostic){
        diagnostic.update({parsed:prettyModelTrace(value)});
        if(marker)reasons.push("模型请求程序短答；已由当轮角色事实生成");
      }
      if (experimentalHearing && request.data.scopeVersion !== 1) meanings(value,String(request.data.original));
      const semantic=this.#semantic&&j.task==="understand" ?
        await probeSemanticRecall(engine,this.#options,this.#semantic,j.owner,json(value),controller.signal) : undefined;
      if(this.#closed||engine.ended||controller.signal.aborted)return;
      beforeSettlement = false;
      stage="程序结算与送达";
      command(engine, WORK, {op:"result", ...ticket, value, ...measure(),...(semantic?{semanticRecall:json(semantic)}:{}),
        mode});
    } catch (cause) {
      if(diagnostic) {
        const detail=(stage==="解析与协议校验"||stage==="程序结算与送达")&&cause instanceof Error?cause.message:"";
        reasons.push(stage+"失败"+(detail?"："+detail:""));
      }
      if((typeof __SHOUJO_DESKTOP__==="undefined" || !__SHOUJO_DESKTOP__) && (managed||trialHearing||cognition)) {
        if(cause instanceof IntentRejected) error=cause.reason==="infeasible"?"intention_infeasible":cause.reason==="unwilling"?"intention_unwilling":
          cause.reason==="stale"?"intention_stale":cause.reason==="storage"?"intention_storage":cause.reason;
        if(cause instanceof IntentionBudgetFailure) error=cause.jobError;
        if(cause instanceof ContextInsufficient) error="context_insufficient";
      }
      if (!this.#closed && !engine.ended) {
        if (experimentalHearing && !(trialHearing&&this.#intention?.budget) && beforeSettlement && !s.turns[j.owner]?.choice &&
            canFallback(error) &&
            interactionView(engine).jobs[j.id]?.status === "running") {
          reasons.push("理解失败：用保守的程序评价降级");
          command(engine, WORK, {op:"result", ...ticket, value:{items:[]},mode:"mock",appraisalFallback:error});
          return;
        }
        command(engine, WORK, {op:"fail", ...ticket, error,...measure()});
        if (error === "unavailable" || controller.signal.aborted) this.#scope.unavailable?.(j);
      }
    } finally {
      clearTimeout(timer);
      if(diagnostic){
        const state=interactionView(engine), applied=state.turns[j.owner], job=state.jobs[j.id];
        const sameAttempt=job?.attempt===ticket.attempt;
        const timedOut=sameAttempt&&(job.error==="timeout"||error==="timeout");
        const cancelled=sameAttempt&&job.status==="running"&&(controller.signal.aborted||this.#closed);
        const status=sameAttempt?(timedOut?"timeout":cancelled?"cancelled":job.status):job?"superseded":"expired";
        const settled=sameAttempt&&job.status==="done"?applied:undefined;
        const final=j.task==="express"?settled?.reply:undefined;
        const changedWords=!!final&&originalText!==undefined&&final.text!==originalText;
        if(status==="superseded")reasons.push("本次尝试已被新的尝试取代，不归入后者的结果");
        else if(status==="expired")reasons.push("回执已过期，没有送达");
        else if(status==="timeout")reasons.push("等待模型超时；之后的迟到回复不记录、不结算");
        else if(status==="cancelled")reasons.push("任务取消或连接已关闭；不记录或结算迟到回复");
        if(j.task==="understand"&&settled?.receipt)reasons.push("结算："+settled.receipt.disposition);
        if(j.task==="express"&&final){
          if(final.programVoice)reasons.push("最终送达的来源是程序短答");
          else if(changedWords)reasons.push("程序校验后的对白与模型候选不同");
          else if(originalText!==undefined)reasons.push("通过校验，原样送达");
          else reasons.push("程序已确认送达");
        } else if(j.task==="express"&&settled?.silence)reasons.push("程序确认本轮保持沉默");
        if(sameAttempt&&job.error)reasons.push("任务结果："+job.error);
        if(j.task==="express"&&applied?.encounter&&this.#options.voiceBook){
          const v=voiceView(this.#options.voiceBook,state,applied,j.created);
          if(v.prompt.chapter)reasons.push("相处："+v.prompt.chapter.titles.join(" · ")+"（"+v.prompt.chapter.reason+"）");
          reasons.push("世界书："+v.selected.map(e=>e.id).join("、"));
          if(v.sources.size)reasons.push("依据："+[...v.sources].map(([event,id])=>event+" → "+id).join("；"));
          if(v.prompt.lastTest?.now)reasons.push("试探："+({right:"说中",wrong:"没对上",pass:"没猜"})[v.prompt.lastTest.result]);
          if(settled?.reaction)reasons.push("本人选择："+prettyModelTrace(settled.reaction));
        }
        diagnostic.update({
          status,decision:renderReason()||"程序未返回额外判定原因",
          ...(final?{finalText:final.text}:{}),
          ...(j.task==="express"?{result:final?(final.programVoice?"程序短答":
            final.mode!=="model"?"离线示例":programWording||changedWords?"模型候选 · 程序用语":"真实模型"):
            settled?.silence?"沉默":"未送达"}:{...(settled?.receipt?{result:prettyModelTrace(settled.receipt)}:{})}),
        });
      }
      if(budgeted&&terminal!=="understood") {
        // Closure is for the evidence ledger. Even if that final write fails
        // it cannot revoke or repeat a speech/appointment already committed.
        try {await budgeted.close(terminal??(this.#closed?"interrupted":error??"invalid"));}
        catch {this.#scope.unavailable?.(j);}
      }
    }
  }
}
