import { DAY_MS } from "../core/clock.ts";
import { identifier,integer,json,record,sameJson } from "../core/json.ts";
import { callBudgetPolicy,closeOpportunity,createCallBudget,recordAttempt,registerOpportunity,reserveAttempt,waveUsage } from "../model/call-budget.ts";
import type { CallBudget } from "../model/call-budget.ts";
import { VersionedCodec } from "../storage/codec.ts";
import type { Checkpoint } from "./r-series-commit.ts";

type Stage=Parameters<typeof createCallBudget>[1];
type Grant=CallBudget["authorization"];
type Kind=Parameters<typeof reserveAttempt>[2];
type Usage=Parameters<typeof reserveAttempt>[4];
type Verdict=Parameters<typeof recordAttempt>[4];
type Actual=Parameters<typeof recordAttempt>[5];
type Port=Pick<Checkpoint,"readAuthority"|"compareAndWrite">;
type Purpose=NonNullable<Parameters<typeof registerOpportunity>[3]>;
type Lane="player"|"proactive"|"plan"|"reflection"|"diary"|"evaluation";
export type BudgetWave=Readonly<{id:string;stage:Stage;opensAt:number;closesAt:number;authorization:Grant}>;
export type BudgetRoot=Readonly<{world:string;branch:string;actor:string;source:string;openedAt:number;virtualAt:number;
  lane:Lane;purpose:Purpose}>;
type Ledger={wave:BudgetWave; budget:CallBudget; roots:Record<string,BudgetRoot>; lastAdmissionAt:number|null};
type Denial=Exclude<ReturnType<typeof reserveAttempt>,{ok:true}>["reason"]|"wave_window"|"day_limit"|"clock_reversed"|"estimate_overrun";
type Permit=Extract<ReturnType<typeof reserveAttempt>,{ok:true}>["attempt"];
const dayLimit={proactive:4,plan:2,reflection:1,diary:1} as const;
const lanes=["player","proactive","plan","reflection","diary","evaluation"] as const;
const phases=new Set(["understand","express","verify","transport_retry","repair","repair_verify"]);
const verdicts=new Set(["success","transport_failure","invalid","semantic_conflict","semantic_unknown","canceled"]);
const stopRoot = new Set<Denial>(["deadline","local_only","authorization_missing","request_limit","input_limit","output_limit","cost_limit"]);
const keyOf=(r:BudgetRoot)=>JSON.stringify([r.world,r.branch,r.actor,r.source]);
const equal=(a:unknown,b:unknown)=>sameJson(json(a),json(b));
const boundTime=(n:number,label:string)=>integer(n,label,0,Number.MAX_SAFE_INTEGER-callBudgetPolicy.opportunityMs);
const exceeded=(a:Permit)=>(["inputTokens","outputTokens","costMicros"] as const)
  .some(k=>(a.result?.actual?.[k]??0)>a.reserved[k]);

function wavePlan(input:BudgetWave):BudgetWave {
  const id=identifier(input.id),stage=input.stage,opensAt=boundTime(input.opensAt,"波次开始");
  const closesAt=boundTime(input.closesAt,"波次截止");
  if(!Object.hasOwn(callBudgetPolicy.limits,stage)||closesAt<=opensAt)throw Error("波次或截止时间未冻结");
  const checked=createCallBudget(id,stage,input.authorization);
  return {id,stage,opensAt,closesAt,authorization:checked.authorization};
}
function rootPlan(input:BudgetRoot,plan:BudgetWave):BudgetRoot {
  const {lane,purpose}=input;
  if(!lanes.includes(lane)||purpose!==plan.stage&&(purpose!=="confirmation"||plan.stage==="local"))
    throw Error("该机会不属于当前评测段或预算用途");
  return {world:identifier(input.world),branch:identifier(input.branch),actor:identifier(input.actor),
    source:identifier(input.source),openedAt:boundTime(input.openedAt,"机会起点"),
    virtualAt:integer(input.virtualAt,"机会虚拟时刻"),lane,purpose};
}
function usage(raw:unknown,nullable:boolean) {
  const a=record(raw,"调用用量");
  for(const k of ["inputTokens","outputTokens","costMicros"])
    if(!nullable||a[k]!==null)integer(a[k],k);
}
const codec=new VersionedCodec<Ledger>("shoujo.r-series-budget-ledger",1,raw=>{
  const doc=record(raw,"波次账本"), wave=wavePlan(doc.wave as BudgetWave);
  const budget=doc.budget as CallBudget, roots=record(doc.roots,"根机会索引") as Record<string,BudgetRoot>;
  let newest:number|null=null;
  if(!budget||budget.version!==callBudgetPolicy.version||budget.waveId!==wave.id||budget.stage!==wave.stage||
    !equal(budget.authorization,wave.authorization)||!Array.isArray(budget.opportunities)||
    budget.opportunities.length!==Object.keys(roots).length)throw Error("预算账与冻结波次不一致");
  const seen=new Set<string>();
  for(const o of budget.opportunities){
    const r=Object.hasOwn(roots,o.id)?rootPlan(roots[o.id]!,wave):null;
    if(!r||keyOf(r)!==o.id||seen.has(o.id)||r.purpose!==o.purpose||r.openedAt!==o.openedAt||
      r.openedAt+callBudgetPolicy.opportunityMs!==o.deadlineAt||!Array.isArray(o.attempts)||
      o.attempts.length>callBudgetPolicy.attemptsPerOpportunity)throw Error("预算根机会已变更");
    seen.add(o.id);
    if(o.terminal&&(!o.terminal.outcome||typeof o.terminal.outcome!=="string"||integer(o.terminal.at,"机会终态")<o.openedAt))
      throw Error("预算终态缺少时刻或原因");
    for(let i=0;i<o.attempts.length;i++){
      const a=o.attempts[i]!, prev=o.attempts[i-1];
      const at=integer(a.startedAt,"请求入账时刻",Math.max(wave.opensAt,o.openedAt,prev?.result?.endedAt??0));
      if(at>=Math.min(wave.closesAt,o.deadlineAt)||a.id!==JSON.stringify([o.id,i+1])||!phases.has(a.kind)||
        i&&(!prev?.result||at<prev.result.endedAt)||a.kind==="transport_retry"&&(a.retryOf!==prev?.id||
          prev?.result?.verdict!=="transport_failure")||a.kind!=="transport_retry"&&a.retryOf!==undefined||
        o.attempts.slice(0,i).some(other=>other.kind===a.kind))throw Error("请求不属于冻结机会或已重复入账");
      usage(a.reserved,false);
      if(a.result){
        if(!verdicts.has(a.result.verdict))throw Error("未知的调用结果");
        integer(a.result.endedAt,"请求结束时刻",at);
        if(a.result.actual!==null)usage(a.result.actual,true);
      }
      newest=newest===null?at:Math.max(at,newest);
    }
  }
  if(doc.lastAdmissionAt!==newest)throw Error("预算账的时钟记录不一致");
  if(budget.opportunities.some(o=>o.attempts.length)&&(!wave.authorization||wave.stage==="local"))throw Error("该波次没有调用权限");
  return {wave,budget,roots,lastAdmissionAt:newest};
});

/** One wave owns one checkpoint key, shared by branches, pages and reopen.
 * This adapter reserves durably before returning fresh admission. It does
 * not contact any provider or mint authorization from estimates or settings. */
export function budgetLedger(store:Port,configuration:BudgetWave) {
  const wave=wavePlan(configuration);
  async function read(){
    const raw=await store.readAuthority();
    const ledger:Ledger=raw===null?{wave,budget:createCallBudget(wave.id,wave.stage,wave.authorization),roots:{},lastAdmissionAt:null}:
      codec.decode(JSON.parse(raw));
    if(!equal(ledger.wave,wave))throw Error("已冻结的波次不能更换授权、阶段或截止，也不能重置总账");
    return {raw,ledger};
  }
  const write=(s:Awaited<ReturnType<typeof read>>)=>store.compareAndWrite(s.raw,JSON.stringify(codec.encode(s.ledger)));
  function checkRoot(ledger:Ledger,input:BudgetRoot) {
    const root=rootPlan(input,wave), key=keyOf(root), prior=ledger.roots[key];
    if(prior&&!equal(prior,root))throw Error("同一根机会不能更换日期、用途或起点");
    return {root,key,prior};
  }
  function ensureRoot(ledger:Ledger,input:BudgetRoot) {
    const bound=checkRoot(ledger,input);
    if(!bound.prior){
      ledger.roots[bound.key]=bound.root;
      registerOpportunity(ledger.budget,bound.key,bound.root.openedAt,bound.root.purpose);
    }
    return bound;
  }
  return {
    // Understanding and expression often run as different jobs. Neither a new
    // job attempt nor reopening the game may retime the existing opportunity.
    async bind(input:Omit<BudgetRoot,"openedAt">,now:number) {
      const {ledger}=await read();
      const proposed={...input,openedAt:now};
      const previous=ledger.roots[keyOf(proposed)];
      return checkRoot(ledger,{...proposed,openedAt:previous?.openedAt??now}).root;
    },
    async read(){
      const {ledger}=await read();
      return {...JSON.parse(JSON.stringify(ledger)) as Ledger,used:waveUsage(ledger.budget)};
    },
    async reserve(input:BudgetRoot,kind:Kind,now:number,estimate:Usage):
      Promise<{ok:true;attempt:Permit;deadlineAt:number}|{ok:false;reason:Denial}> {
      const s=await read(), {ledger}=s;
      const {root,key,prior}=ensureRoot(ledger,input), active=ledger.budget.opportunities.find(o=>o.id===key)!;
      boundTime(now,"调度时间");
      const deny=async(reason:Denial,terminal=false)=>{
        if(terminal&&!active.terminal)closeOpportunity(ledger.budget,key,Math.max(now,root.openedAt),"budget_"+reason);
        if(!prior||terminal)await write(s);
        return {ok:false as const,reason};
      };
      if(now<wave.opensAt||now>=wave.closesAt)return deny("wave_window",now>=wave.closesAt&&!active.terminal);
      if(now<root.openedAt||ledger.lastAdmissionAt!==null&&now<ledger.lastAdmissionAt)return deny("clock_reversed");
      // A ceiling which the provider actually exceeded is unfit for further
      // reservations, even if this one overrun stayed under the wave total.
      if(ledger.budget.opportunities.some(o=>o.attempts.some(exceeded)))
        return deny("estimate_overrun",!active.terminal);
      if(!active.attempts.length&&Object.hasOwn(dayLimit,root.lane)){
        const limit=dayLimit[root.lane as keyof typeof dayLimit], virtualDay=Math.floor(root.virtualAt/DAY_MS);
        const used=ledger.budget.opportunities.filter(o=>{
          const ticket=ledger.roots[o.id];
          return ticket?.world===root.world&&ticket.actor===root.actor&&ticket.lane===root.lane&&
            Math.floor(ticket.virtualAt/DAY_MS)===virtualDay&&o.attempts.length;
        }).length;
        if(used>=limit)return deny("day_limit",!active.terminal);
      }
      const result=reserveAttempt(ledger.budget,key,kind,now,estimate);
      if(!result.ok)return deny(result.reason,stopRoot.has(result.reason)&&!active.terminal);
      ledger.lastAdmissionAt=now;
      await write(s); // conflict, abort or lost acknowledgement means no fresh permit
      return {...result,deadlineAt:Math.min(wave.closesAt,active.deadlineAt)};
    },
    async settle(input:BudgetRoot,attempt:string,at:number,verdict:Verdict,actual:Actual,conflict?:string) {
      const s=await read(),{key,prior}=checkRoot(s.ledger,input);
      if(!prior)throw Error("不能在另一分支补记调用");
      const result=recordAttempt(s.ledger.budget,key,attempt,at,verdict,actual,conflict);
      if(result.recorded)await write(s);
      const booked=s.ledger.budget.opportunities.find(o=>o.id===key)!.attempts.find(a=>a.id===attempt)!;
      return {...result,usable:result.usable&&at<wave.closesAt&&!exceeded(booked)};
    },
    async close(input:BudgetRoot,at:number,outcome:string) {
      const s=await read(),{key,prior}=ensureRoot(s.ledger,input);
      const active=s.ledger.budget.opportunities.find(o=>o.id===key)!;
      const before=active.terminal;
      const terminal=closeOpportunity(s.ledger.budget,key,at,identifier(outcome));
      if(!prior||!before)await write(s);
      return terminal;
    },
  };
}
