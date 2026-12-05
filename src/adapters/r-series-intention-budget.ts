import { IntentRejected } from "../interaction/intention.ts";
import type { Job } from "../interaction/types.ts";
import type { TaskPort, TaskRequest, TaskResult } from "../model/tasks.ts";
import { providerPayload } from "./provider-api.ts";
import type { budgetLedger, BudgetRoot } from "./r-series-budget-ledger.ts";
import type { IntentionTransport } from "./r-series-intention-turn.ts";

type Ledger=ReturnType<typeof budgetLedger>;
type Meter=Readonly<{
  source:"mock"|"model";
  estimate:(request:TaskRequest)=>Parameters<Ledger["reserve"]>[3];
  actual:(usage:NonNullable<TaskResult["usage"]>)=>number;
}>;
export type LocalIntentionBudget=Readonly<{ledger:Ledger;purpose:BudgetRoot["purpose"];meter?:Meter}>;
export type IntentionBudgetBinding=Readonly<{
  ledger:Ledger;
  root:BudgetRoot;
  now:()=>number;
  assertLive:()=>Promise<void>;
  meter?:Meter;
}>;

export class IntentionBudgetFailure extends Error {
  readonly jobError:NonNullable<Job["error"]>;
  constructor(jobError:NonNullable<Job["error"]>,detail:string,cause?:unknown) {
    super(detail,{cause});
    this.jobError=jobError;
  }
}

const rejected=(cause:unknown)=>{
  if(cause instanceof IntentRejected) {
    if(cause.reason==="semantic_unknown")return "semantic_unknown";
    if(cause.reason==="semantic_conflict")return "semantic_conflict";
    if(cause.reason==="storage"||cause.reason==="stale")return "canceled";
  }
  return "invalid";
};

/** Explicit local review only. An injected real route meters its own envelope;
 * the credential-free fixture estimates bytes, with no charge. */
export function budgetedIntention(binding:IntentionBudgetBinding,controller:AbortController,service:TaskPort) {
  const {ledger,root,now,assertLive,meter}=binding, {signal}=controller;
  let deadline=0, owned=false;
  const checkTime=()=>{
    signal.throwIfAborted();
    if(now()>=deadline)throw new IntentionBudgetFailure("timeout","本轮试验机会已超时");
  };
  async function stored<T>(action:Promise<T>):Promise<T>{
    try {return await action;}
    catch(cause){throw new IntentionBudgetFailure("intention_storage","调用账本未确认写入",cause);}
  }
  const ask:IntentionTransport=async(phase,request,inspect)=>{
    if(request.settings.provider!=="mock")throw Error("本机夹具不能调用远程服务");
    const estimate=meter?meter.estimate(request):fixtureEstimate(request);
    for(const kind of [phase,"transport_retry"] as const) {
      signal.throwIfAborted();
      await assertLive();
      signal.throwIfAborted();
      const permit=await stored(ledger.reserve(root,kind,now(),estimate));
      if(!permit.ok) {
        const reason=permit.reason;
        const shared=reason.endsWith("_limit")&&reason!=="attempt_limit" || reason==="authorization_missing" ||
          reason==="wave_window" || reason==="local_only" || reason==="estimate_overrun";
        throw new IntentionBudgetFailure(reason==="deadline"?"timeout":reason==="retry_not_allowed"?"unavailable":
          shared?"intention_budget":"intention_limit",reason);
      }
      owned=true;
      deadline=permit.deadlineAt;
      const settle=(verdict:Parameters<Ledger["settle"]>[3],result?:TaskResult,conflict?:string)=>stored(
        ledger.settle(root,permit.attempt.id,now(),verdict,result?{
          inputTokens:result.usage?.input??null,outputTokens:result.usage?.output??null,
          costMicros:meter?(result.usage?meter.actual(result.usage):null):0,
        }:null,conflict));

      try {
        checkTime();
        // A different tab can switch the world while awaiting budget storage.
        await assertLive();
        checkTime();
      } catch(cause) {
        await settle("canceled");
        throw cause;
      }

      let cancel:()=>void=()=>{}, timer:ReturnType<typeof setTimeout>|undefined;
      const stop=new Promise<never>((_,reject)=>{
        cancel=()=>reject(signal.reason);
        signal.addEventListener("abort",cancel,{once:true});
        timer=setTimeout(()=>controller.abort(new IntentionBudgetFailure("timeout","本次模型任务已超时")),
          Math.min(request.settings.timeoutMs,Math.max(0,deadline-now())));
      });
      let raw:TaskResult;
      try {raw=await Promise.race([service.respond({...request,signal}),stop]);}
      catch(cause) {
        const failure=await settle(signal.aborted?"canceled":"transport_failure");
        if(!meter && !signal.aborted && failure.recorded && kind===phase && now()<deadline)continue;
        if(signal.aborted)throw cause;
        throw new IntentionBudgetFailure("unavailable","本次模型任务处理失败",cause);
      }
      finally {clearTimeout(timer);signal.removeEventListener("abort",cancel);}

      let answer:ReturnType<typeof inspect>;
      try {checkTime();answer=inspect(raw);}
      catch(cause) {
        await settle(signal.aborted||now()>=deadline?"canceled":rejected(cause),raw);
        if(cause instanceof IntentRejected || cause instanceof IntentionBudgetFailure || signal.aborted)throw cause;
        throw new IntentionBudgetFailure("invalid","模型格式或引用未通过校验",cause);
      }
      const checked=await settle(answer.ok?"success":"semantic_conflict",raw,answer.ok?undefined:answer.repair.cause);
      checkTime();
      if(!checked.recorded || answer.ok&&!checked.usable)
        throw new IntentionBudgetFailure("intention_limit","本次调用不能用于交付");
      await assertLive();
      checkTime();
      return answer;
    }
    throw Error("技术重试未完成");
  };
  return {ask,checkTime,async close(outcome:string) {
    // An ambiguous write or an old worker must not close someone else's permit.
    if(owned)await stored(ledger.close(root,Math.max(root.openedAt,now()),outcome));
  }};
}

function fixtureEstimate(request:TaskRequest){
  const wire=providerPayload({protocol:"chat",baseURL:"http://127.0.0.1/v1"},request.settings.model,
    request.system,request.prompt,request.settings.maxOutput,request.history);
  return {inputTokens:new TextEncoder().encode(JSON.stringify(wire.body)).length,outputTokens:wire.outputTokens,costMicros:0};
}
