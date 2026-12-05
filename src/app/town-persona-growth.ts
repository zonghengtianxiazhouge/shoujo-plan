import { commitRSeries } from "../adapters/r-series-commit.ts";
import type { BoundTicket,Checkpoint } from "../adapters/r-series-commit.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { json } from "../core/json.ts";
import { currentEvolution,evolutionCommand,isPersonaEvolution,isPracticeEvolution } from "../interaction/evolution-ledger.ts";
import type { EvolutionRequest } from "../interaction/evolution-ledger.ts";
import { personaEvolutionTarget } from "../interaction/persona-evolution.ts";
import { recallBranchKey } from "../interaction/recollection.ts";
import type { TimelineOrigin } from "../storage/timeline.ts";
import type { officialTown } from "./town-session.ts";

type Town=Pick<ReturnType<typeof officialTown>,"options"|"restore">;
type Op=Exclude<EvolutionRequest["op"],"narrow">;
type Request=EvolutionRequest&{op:Op};
type Prepared=Readonly<{ticket:BoundTicket;request:Request}>;
const effect=(op:Op)=>"persona-"+op;

function bind(town:Town,engine:SimulationEngine,branch:string,actor:string,slot:string,op:Op) {
  const rule=personaEvolutionTarget(town.options.personaGrowth,actor,slot), read=engine.attribute.bind(engine);
  if(!rule||read(recallBranchKey)!==branch)throw Error("人格条目未绑定活动分支与本人");
  const own=currentEvolution(read,actor), current=own[slot];
  if(current&&!isPersonaEvolution(current))throw Error("人格条目与现有目标冲突");
  if(op==="propose"){
    const origin=own[rule.practice];
    if(!isPracticeEvolution(origin)||origin.branch!==branch||origin.status!=="shadow")throw Error("没有该条目所需的本人影子");
    return {sourceId:JSON.stringify([slot,origin.transactionId]),baseRevision:current?.revision??0};
  }
  if(!current)throw Error("没有可变更的本人条目");
  return {sourceId:current.transactionId,baseRevision:current.revision};
}

/** Program-only entry. One durable compare-and-write shares the same ledger
 * and commit protocol as practice. No generated prose enters a command. */
export function prepareTownPersonaGrowth(town:Town,engine:SimulationEngine,timeline:TimelineOrigin,actor:string,slot:string,
  op:Op,attemptId:string,expiresAt:number):Prepared {
  const {sourceId,baseRevision}=bind(town,engine,timeline.id,actor,slot,op);
  return {request:{op,actor,target:slot,baseRevision},ticket:{identity:{branchId:timeline.id,actorId:actor,sourceId,effect:effect(op)},
    attemptId,expiresAt,basedOn:{virtualTime:engine.nowMs,journalCursor:engine.historySize}}};
}

export function commitTownPersonaGrowth(town:Town,store:Checkpoint,prepared:Prepared,wallMs:number) {
  const {ticket,request}=prepared, id=ticket.identity;
  if(!personaEvolutionTarget(town.options.personaGrowth,request.actor,request.target)||id.actorId!==request.actor||id.effect!==effect(request.op))
    throw Error("人格条目未绑定程序意图");
  return commitRSeries(store,town.restore,ticket,json(request),wallMs,engine=>{
    const bound=bind(town,engine,id.branchId,id.actorId,request.target,request.op);
    if(bound.sourceId!==id.sourceId||bound.baseRevision!==request.baseRevision)throw Error("人格变更不属于当前本人版本");
    engine.runBehavior(evolutionCommand,json(request));
    return json(currentEvolution(engine.attribute.bind(engine),id.actorId)[request.target]);
  });
}
