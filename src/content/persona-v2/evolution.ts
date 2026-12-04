import { identifier, sameJson } from "../../core/json.ts";
import type { Json } from "../../core/json.ts";
import type { EngineSnapshot } from "../../core/world.ts";
import type { SimulationContext, SimulationRegistry } from "../../core/registry.ts";
import { STATE, stateOf } from "../../interaction/state.ts";
import { STORY } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import type { InteractionState } from "../../interaction/types.ts";
import { knownBy } from "../../story/ledger.ts";
import { modules, readProposal, requirePersona } from "./schema.ts";
import type { Card, Proposal, Proof } from "./schema.ts";

export const PERSONA_STATE="persona-v2.revisions";
export const PERSONA_REVIEW="persona-v2.review";
type Draft = {id:string;at:number;proposal:Proposal};
type Decision = {id:string;at:number;status:"approved"|"rejected";reason:string};
type RevisionState = {version:1;seed:{card:string;actor:string;revision:number};drafts:Draft[];decisions:Decision[]};
const empty = (seed:Card):RevisionState => ({version:1,seed:{card:seed.card_id,actor:seed.actor_id,revision:seed.revision},drafts:[],decisions:[]});
const uniqueText = (s:string) => s.trim().normalize("NFKC");

function apply(card:Card, p:Proposal):Card {
  requirePersona(p.expected_persona_revision===card.revision,"过时的人格版本");
  const next=JSON.parse(JSON.stringify(card)) as Card;
  next.revision++;
  const refs=p.evidence.map(e=>e.ref);
  for(const [i,op] of p.operations.entries()) {
    const list=next.modules[op.module].entries;
    if(op.op==="propose-entry") {
      list.push({id:"evolved-"+next.revision+"-"+(i+1),status:"active",content:op.content,source_refs:[],trait_refs:[],
        evolution:{policy:op.module==="language"?"social-learning":"experience",revision:1,evidence_refs:refs}});
      continue;
    }
    const entry=list.find(e=>e.id===op.entry_id);
    requirePersona(entry?.status==="active"&&entry.evolution.policy!=="protected"&&
      entry.evolution.revision===op.expected_entry_revision,"条目不可改或版本过时");
    requirePersona(entry.evolution.policy!=="gradual"||p.evidence.length>=2,"深层性格须有多次不同经历");
    requirePersona(entry.evolution.policy!=="social-learning"||p.evidence.some(e=>e.kind==="social-interaction"),"语言学习须有本人真实社交依据");
    if(op.op==="retire-entry")entry.status="retired";
    else {
      requirePersona(!sameJson(entry.content,op.content),"语义内容没有变化");
      entry.content=op.content;
    }
    entry.evolution={policy:entry.evolution.policy,revision:entry.evolution.revision+1,evidence_refs:refs};
  }
  const active=modules.flatMap(k=>next.modules[k].entries.filter(e=>e.status==="active"));
  for(const field of ["id","label","description"] as const) {
    const values=active.map(e=>uniqueText(field==="id"?e.id:e.content[field]));
    requirePersona(new Set(values).size===values.length,"重复语义："+field);
  }
  return next;
}

export function effectiveCard(seed:Card, raw:Json, at:number):Card {
  const state=raw as RevisionState;
  let card=seed;
  for(const decision of state.decisions) if(decision.status==="approved"&&decision.at<=at)
    card=apply(card,state.drafts.find(d=>d.id===decision.id)!.proposal);
  return card;
}

type Access = (actor:string, proof:Proof, since:number, at:number) => string | undefined;
function access(s:InteractionState, story:StoryState, independent=false):Access {
  return (actor,e,since,at) => {
    const m=s.memories[actor]?.find(m=>m.ref===e.ref&&m.actor===actor&&m.timeline===s.timeline&&m.at>=since&&m.at<=at);
    if(!m)return undefined;
    const observation=independent&&m.source==="claim"?story.observations.filter(x=>x.observer===actor&&x.at<=at)[Number(m.original.slice(2))]:undefined;
    const root=rootObservation();
    function rootObservation() {
      let value=observation;
      while(value?.source){
        const older=story.observations.find(o=>o.id===value!.source&&o.order<value!.order);
        if(!older)return undefined;
        value=older;
      }
      return value;
    }
    const identity=root?.fact?"fact:"+root.fact:m.source+":"+m.original;
    if(e.kind==="recalled-memory")
      return Object.values(s.turns).some(t=>t.actor===actor&&t.receipt&&t.receipt.at<=at&&
        t.frame?.evidence.some(x=>x.ref===m.ref)) && (m.source==="claim"||m.source==="activity") ? identity : undefined;
    if(e.kind==="behavior-result")return m.source==="activity"?identity:undefined;
    if(e.kind==="social-interaction"&&m.source==="heard"){
      const t=s.turns[m.original];
      // What was heard is evidence of a social exchange, not of claims coming true.
      return t?.receipt&&t.receipt.at<=at&&t.actor===actor&&t.receipt.scope!=="outside"&&
        !t.reply?.perspective ? identity : undefined;
    }
    if(e.kind!=="perceived-event"||m.source!=="claim") return undefined;
    const sight=knownBy(story,actor,at).find(o=>o.id===m.original);
    return sight&&sight.learnedAt===m.at&&(sight.channel==="witnessed"||sight.channel==="experienced")?identity:undefined;
  };
}

function transition(seed:Card, state:RevisionState, raw:Json, at:number, timeline:string, since:number, getEvidence:Access, independent=false) {
  requirePersona(raw&&typeof raw==="object"&&!Array.isArray(raw),"演化操作无效");
  const id=identifier(raw.id), op=raw.op;
  if(op==="submit") {
    requirePersona(Object.keys(raw).sort().join(" ")==="id op proposal","提案操作字段无效");
    const proposal=readProposal(raw.proposal);
    requirePersona(proposal.timeline_id===timeline&&proposal.actor_id===seed.actor_id,"提案角色或时间线不匹配");
    const original=state.drafts.find(x=>x.id===id);
    if(original) {
      requirePersona(sameJson(original.proposal,proposal),"提案编号已使用");
      return;
    }
    requirePersona(proposal.proposed_at_virtual_ms===at,"提案提交时间不匹配");
    const proof=proposal.evidence.map(e=>getEvidence(proposal.actor_id,e,since,at));
    requirePersona(proof.every(Boolean)&&new Set(proof).size===proof.length,"缺少本人本时间线的不同经历证据");
    if(independent){
      for(const operation of proposal.operations){
        if(["personality","values","selfConcept","defense"].includes(operation.module))
          requirePersona(proof.length>=2,"新增或修改深层语义须有多次不同经历");
        if(operation.module==="language")
          requirePersona(proposal.evidence.some(e=>e.kind==="social-interaction"),"新增或修改语言须有本人真实社交依据");
      }
    }
    apply(effectiveCard(seed,state,at),proposal);
    state.drafts.push({id,at,proposal});
    return;
  }
  requirePersona((op==="approve"||op==="reject")&&Object.keys(raw).sort().join(" ")==="id op reason"&&
    typeof raw.reason==="string"&&raw.reason.trim(),"缺少人工审查结论");
  const status=op==="approve"?"approved":"rejected";
  const decided=state.decisions.find(x=>x.id===id);
  if(decided) {
    requirePersona(decided.status===status&&decided.reason===raw.reason,"已有不同审查决定");
    return;
  }
  const draft=state.drafts.find(x=>x.id===id);
  requirePersona(draft,"找不到待审提案");
  if(op==="approve") {
    const used=new Set(state.decisions.filter(x=>x.status==="approved").flatMap(x=>{
      const prior=state.drafts.find(d=>d.id===x.id)!;
      return prior.proposal.evidence.map(e=>independent?getEvidence(seed.actor_id,e,since,prior.at):e.ref);
    }));
    requirePersona(draft.proposal.evidence.every(e=>!used.has(independent?getEvidence(seed.actor_id,e,since,draft.at):e.ref)),
      "演化证据已经使用");
    apply(effectiveCard(seed,state,at),draft.proposal);
  }
  state.decisions.push({id,at,status,reason:raw.reason});
}

// The behavior is installed only in the separate experiment. Model tasks
// neither see this command nor possess a route to call it.
export function registerRevisions(registry:SimulationRegistry, seed:Card, independent=false) {
  registry.registerAttribute({id:PERSONA_STATE,initial:empty(seed),accepts(raw){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))return false;
    return raw.version===1&&sameJson(raw.seed,empty(seed).seed)&&Array.isArray(raw.drafts)&&Array.isArray(raw.decisions);
  }});
  registry.registerBehavior({id:PERSONA_REVIEW,run(ctx:SimulationContext,raw){
    const s=stateOf(ctx), state=ctx.getAttribute(PERSONA_STATE) as RevisionState;
    if(raw&&typeof raw==="object"&&!Array.isArray(raw)&&raw.op==="approve"&&!state.decisions.some(d=>d.id===raw.id))
      requirePersona(!Object.values(s.jobs).some(j=>j.actor===seed.actor_id&&
        (j.task==="understand"||j.task==="express")&&["ready","running","waiting"].includes(j.status)),"先等本轮交流结算");
    transition(seed,state,raw,ctx.nowMs,s.timeline,s.since,access(s,ctx.getAttribute(STORY) as StoryState,independent),independent);
    ctx.setAttribute(PERSONA_STATE,state);
  }});
}

export function personaSnapshot(seed:Card,snapshot:EngineSnapshot, independent=false):EngineSnapshot {
  const {world,journal}=snapshot;
  const log=journal.filter(h=>h.kind==="behavior"&&h.id===PERSONA_REVIEW);
  const raw=world.attributes[PERSONA_STATE];
  if(raw===undefined) {
    requirePersona(!log.length,"存档遗失演化记录");
    return {...snapshot,world:{...world,attributes:{...world.attributes,[PERSONA_STATE]:empty(seed)}}};
  }
  const s=world.attributes[STATE] as InteractionState;
  const evidence=access(s,world.attributes[STORY] as StoryState,independent);
  const rebuilt=empty(seed);
  for(const entry of log) transition(seed,rebuilt,entry.payload,entry.atMs,s.timeline,s.since,evidence,independent);
  requirePersona(sameJson(rebuilt,raw),"人格版本与演化日志不一致");
  return snapshot;
}
