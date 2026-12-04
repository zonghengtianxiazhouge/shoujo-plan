import { integer } from "../core/json.ts";

export const callBudgetPolicy = Object.freeze({
  version:1 as const,
  opportunityMs:45_000,
  attemptsPerOpportunity:5,
  limits:{
    local:{ requests:0,inputTokens:0,outputTokens:0 },
    development:{ requests:150,inputTokens:1_200_000,outputTokens:200_000 },
    expanded:{ requests:4_000,inputTokens:20_000_000,outputTokens:3_000_000 },
  },
});

type Stage = keyof typeof callBudgetPolicy.limits;
type Purpose = Stage | "confirmation";
type Kind = "understand" | "express" | "verify" | "transport_retry" | "repair" | "repair_verify";
type Verdict = "success" | "transport_failure" | "invalid" | "semantic_conflict" | "semantic_unknown" | "canceled";
type Usage = { inputTokens:number; outputTokens:number; costMicros:number };
type ActualUsage = { [K in keyof Usage]:Usage[K] | null };
type Authorization = Readonly<{ reference:string; currency:string; maxCostMicros:number }>;
type Attempt = {
  id:string; kind:Kind; startedAt:number; reserved:Usage; retryOf?:string;
  result?:{ endedAt:number; verdict:Verdict; actual:ActualUsage | null; conflictReason?:string };
};
type Opportunity = {
  id:string; purpose:Purpose; openedAt:number; deadlineAt:number; attempts:Attempt[];
  terminal?:{ at:number; outcome:string };
};
export type CallBudget = {
  version:1; waveId:string; stage:Stage; authorization:Authorization | null; opportunities:Opportunity[];
};
type Stop = "local_only" | "authorization_missing" | "closed" | "deadline" | "attempt_limit" | "attempt_in_flight"
  | "retry_not_allowed" | "repair_not_allowed" | "phase_already_attempted" | "request_limit" | "input_limit" | "output_limit" | "cost_limit";

export function createCallBudget(waveId:string,stage:Stage,authorization:Authorization|null=null):CallBudget {
  if (authorization) {
    if (!authorization.reference || !/^[A-Z]{3}$/u.test(authorization.currency)) throw Error("预算授权缺少来源或币种");
    integer(authorization.maxCostMicros,"获准费用");
  }
  return { version:callBudgetPolicy.version,waveId,stage,authorization:authorization && {...authorization},opportunities:[] };
}

export function registerOpportunity(wave:CallBudget,id:string,openedAt:number,purpose:Purpose=wave.stage) {
  const prior = wave.opportunities.find(o=>o.id===id);
  if(prior) {
    if (prior.openedAt!==openedAt || prior.purpose!==purpose) throw Error("同一机会不能改用新起点或评测段");
    return prior;
  }
  if(purpose!==wave.stage && !(purpose==="confirmation" && wave.stage!=="local")) throw Error("评测段不属于这份预算账");
  const opportunity:Opportunity={ id,purpose,openedAt,deadlineAt:integer(openedAt,"请求起点")+callBudgetPolicy.opportunityMs,attempts:[] };
  wave.opportunities.push(opportunity);
  return opportunity;
}

function opportunityOf(wave:CallBudget,id:string) {
  const opportunity = wave.opportunities.find(o=>o.id===id);
  if (!opportunity) throw Error("尚未登记根机会");
  return opportunity;
}
function usageCopy(usage:Usage):Usage {
  return { inputTokens:integer(usage.inputTokens,"输入 token"),outputTokens:integer(usage.outputTokens,"输出 token"),
    costMicros:integer(usage.costMicros,"费用微单位") };
}
export function waveUsage(wave:CallBudget) {
  const total = { requests:0,inputTokens:0,outputTokens:0,costMicros:0,unknownReceipts:0 };
  for(const root of wave.opportunities)for(const call of root.attempts) {
    const actual=call.result?.actual;
    total.requests++;
    total.inputTokens+=actual?.inputTokens??call.reserved.inputTokens;
    total.outputTokens+=actual?.outputTokens??call.reserved.outputTokens;
    total.costMicros+=actual?.costMicros??call.reserved.costMicros;
    if (actual?.inputTokens==null || actual.outputTokens===null || actual.costMicros===null) total.unknownReceipts++;
  }
  return total;
}

/** Reserve the charges before sending. The runner must persist this ledger
 * together with its stable root/attempt IDs before calling a remote provider. */
export function reserveAttempt(wave:CallBudget,rootId:string,kind:Kind,now:number,estimate:Usage):
  {ok:true; attempt:Attempt} | {ok:false; reason:Stop} {
  const o=opportunityOf(wave,rootId);
  const deny=(reason:Stop)=>({ok:false as const,reason});
  integer(now,"请求时刻");
  if (o.terminal) return deny("closed");
  if (now>=o.deadlineAt || now<o.openedAt) return deny("deadline");
  if (wave.stage==="local") return deny("local_only");
  if (!wave.authorization) return deny("authorization_missing");
  if (o.attempts.length>=callBudgetPolicy.attemptsPerOpportunity) return deny("attempt_limit");
  const last=o.attempts.at(-1);
  if(last && !last.result) return deny("attempt_in_flight");
  if(kind==="transport_retry" && (last?.result?.verdict!=="transport_failure" || o.attempts.some(c=>c.kind==="transport_retry")))
    return deny("retry_not_allowed");
  if(kind==="repair" && (!last?.result?.conflictReason || last.result.verdict!=="semantic_conflict" || o.attempts.some(c=>c.kind==="repair")))
    return deny("repair_not_allowed");
  if(kind==="repair_verify" && !o.attempts.some(c=>c.result?.verdict==="success" &&
      (c.kind==="repair" || c.retryOf && o.attempts.some(parent=>parent.id===c.retryOf && parent.kind==="repair"))))
    return deny("repair_not_allowed");
  if(kind!=="transport_retry" && o.attempts.some(c=>c.kind===kind)) return deny("phase_already_attempted");
  const limit=callBudgetPolicy.limits[wave.stage], spent=waveUsage(wave), next=usageCopy(estimate);
  if(spent.requests>=limit.requests) return deny("request_limit");
  if(spent.inputTokens>=limit.inputTokens || spent.inputTokens+next.inputTokens>limit.inputTokens) return deny("input_limit");
  if(spent.outputTokens>=limit.outputTokens || spent.outputTokens+next.outputTokens>limit.outputTokens) return deny("output_limit");
  if(spent.costMicros>=wave.authorization.maxCostMicros ||
      spent.costMicros+next.costMicros>wave.authorization.maxCostMicros) return deny("cost_limit");
  const attempt={ id:JSON.stringify([rootId,o.attempts.length+1]),kind,startedAt:now,reserved:next,
    ...(kind==="transport_retry"?{retryOf:last!.id}:{}) };
  o.attempts.push(attempt);
  return {ok:true,attempt};
}

/** A real provider may charge even when its result arrives late. Whether to
 * use that result is separate from recording what it cost. Unknown stays reserved. */
export function recordAttempt(wave:CallBudget,rootId:string,attemptId:string,endedAt:number,
  verdict:Verdict,actual:ActualUsage|null,conflictReason?:string) {
  const root=opportunityOf(wave,rootId), a=root.attempts.find(c=>c.id===attemptId);
  if(!a) throw Error("回执不属于该次请求");
  integer(endedAt,"回执时刻",a.startedAt);
  if(a.result) return { recorded:false, usable:false };
  const received=actual&&{
    inputTokens:actual.inputTokens===null ? null : integer(actual.inputTokens,"实耗输入 token"),
    outputTokens:actual.outputTokens===null ? null : integer(actual.outputTokens,"实耗输出 token"),
    costMicros:actual.costMicros===null ? null : integer(actual.costMicros,"实耗费用微单位"),
  };
  a.result={ endedAt,verdict,actual:received,...(conflictReason?{conflictReason}:{}) };
  return { recorded:true,usable:!root.terminal && endedAt<root.deadlineAt && verdict==="success" };
}
export function closeOpportunity(wave:CallBudget,rootId:string,at:number,outcome:string) {
  const o=opportunityOf(wave,rootId);
  if(!o.terminal) o.terminal={at:integer(at,"终态时刻",o.openedAt),outcome};
  return o.terminal;
}
