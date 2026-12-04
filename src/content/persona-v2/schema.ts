import { card as cardSchema, corpus as corpusSchema, proposal as proposalSchema, rows, policy } from "./author.generated.mjs";
import seed from "./author/mio.persona.json" with {type:"json"};
import type { LifeConfig } from "../../life/types.ts";
import type { CharacterCard } from "../../interaction/persona.ts";
import { sameJson } from "../../core/json.ts";

export const modules = ["personality","values","selfConcept","beliefs","defense","preferences","language"] as const;
export type Module = typeof modules[number];
export type Content = {label:string;description:string;manifestations:string[];conditions:string[];exceptions:string[]};
type Entry = {id:string;status:"active"|"retired";content:Content;source_refs:string[];trait_refs:string[];
  evolution:{policy:"protected"|"gradual"|"experience"|"social-learning";revision:number;evidence_refs:string[]}};
type Anchor = {id:string;description:string;knowledge:"known-at-start"|"requires-evidence"|"author-only";source_refs:string[]};
export type Card = Omit<typeof seed,"modules"> & {modules:
  {[K in Module]:{entries:Entry[]}} & {
    identity:typeof seed.modules.identity;
    biography:{anchors:Anchor[];runtime_ref:string};
    goals:typeof seed.modules.goals;
    preferences:{author_candidates:string[]};
    language:{corpus_ref:string;policy_ref:string};
    relationships:{opening_anchors:(Anchor & {target_actor:string})[];runtime_ref:string};
    psychology:typeof seed.modules.psychology;
  }};
export type Sample = {id:string;actor_id:string;source:string;status:"author-draft"|"approved"|"rejected";
  kind:"positive-candidate"|"negative-candidate";
  context:string;player:string|null;reply:string;why?:string};
export type Proof = {kind:"perceived-event"|"recalled-memory"|"behavior-result"|"social-interaction";ref:string};
type Target = {entry_id:string;expected_entry_revision:number};
type Operation = {op:"propose-entry";module:Module;content:Content} |
  ({op:"replace-content";module:Module;content:Content}|{op:"retire-entry";module:Module}) & Target;
export type Proposal = {schema_version:"shoujo.persona-proposal/1.0";actor_id:string;timeline_id:string;
  expected_persona_revision:number;proposed_at_virtual_ms:number;reason:string;evidence:Proof[];operations:Operation[]};

export function requirePersona(ok:unknown, why:string): asserts ok {
  if (!ok) throw new Error("人格卡："+why);
}
function check(schema:typeof cardSchema, raw:unknown, label:string) {
  requirePersona(schema(raw),label+" "+schema.errors?.map(e=>e.instancePath+" "+e.message).join("；"));
}
function unique(xs:readonly string[], label:string) {
  requirePersona(xs.length===new Set(xs).size,label+"编号重复");
}
export function validateCard(raw:unknown, life:LifeConfig, actor:string, v1:CharacterCard): Card {
  check(cardSchema,raw,"种子结构无效");
  const c=raw as Card, m=c.modules, id=m.identity;
  requirePersona(Object.hasOwn(life.actors,actor)&&c.actor_id===actor&&c.card_id===v1.id,"角色归属无效");
  requirePersona(Number.isSafeInteger(c.revision),"卡版本无效");
  requirePersona(v1.name===id.name&&v1.reading===id.reading&&v1.schoolYear===id.school_year_at_start&&
    v1.age===id.age_at_start&&v1.heightCm===id.height_cm_at_start&&sameJson(v1.birthday,id.birthday),"身份与现有角色配置冲突");
  requirePersona(id.birthday[1]!<=new Date(Date.UTC(2000,id.birthday[0]!,0)).getUTCDate(),"生日无效");
  requirePersona(id.authority_ref==="engine.character.authoritativeIdentity"&&m.biography.runtime_ref==="engine.memory.availableForActor"&&
    m.goals.runtime_ref==="engine.story.activeGoalsForActor"&&m.relationships.runtime_ref==="engine.relationship.directedForActor"&&
    m.psychology.runtime_ref==="engine.life.currentPsychologyForActor","引擎绑定无效");
  requirePersona(m.language.corpus_ref==="mio-corpus.jsonl"&&m.language.policy_ref==="expression-policy.md","语料或表达规范未登记");
  const sources=c.sources.map(s=>s.id);
  unique(sources,"来源");
  const entries=modules.flatMap(k=>m[k].entries);
  const anchors=[...m.biography.anchors,...m.relationships.opening_anchors];
  unique([...entries,...anchors].map(e=>e.id),"语义与背景");
  for(const item of [id,...entries,...anchors])
    requirePersona(item.source_refs.every(ref=>sources.includes(ref)),"未知作者来源");
  for(const entry of entries) {
    requirePersona(Number.isSafeInteger(entry.evolution.revision)&&entry.evolution.revision<=c.revision,"条目版本晚于卡版本");
    requirePersona(entry.trait_refs.every(k=>Object.hasOwn(life.actors[actor]!.traits,k)),"未登记的特质");
  }
  requirePersona(m.goals.initial_goal_refs.every(ref=>v1.goals.some(g=>g.id===ref)),"未登记的目标");
  requirePersona(m.relationships.opening_anchors.every(a=>a.target_actor!==actor&&
    (a.target_actor==="player" || Object.hasOwn(life.actors,a.target_actor))),"关系目标无效");
  return c;
}

export function readBundle(life:LifeConfig, actor:string, v1:CharacterCard) {
  const card=validateCard(structuredCloneSeed(),life,actor,v1);
  requirePersona(modules.every(k=>card.modules[k].entries.every(e=>!e.evolution.evidence_refs.length)),
    "作者种子不能携带存档证据");
  const corpus=rows.map(raw=>{
    check(corpusSchema,raw,"语料结构无效");
    const sample=raw as Sample;
    requirePersona(sample.actor_id===actor&&card.sources.some(s=>s.id===sample.source),"语料归属或来源无效");
    return JSON.parse(JSON.stringify(sample)) as Sample;
  });
  unique(corpus.map(x=>x.id),"语料");
  return {card,corpus,policy};
}
const structuredCloneSeed = () => JSON.parse(JSON.stringify(seed)) as unknown;
export function readProposal(raw:unknown) {
  check(proposalSchema,raw,"提案结构无效");
  const p=raw as Proposal;
  requirePersona(Number.isSafeInteger(p.proposed_at_virtual_ms)&&Number.isSafeInteger(p.expected_persona_revision),"提案时刻或版本无效");
  unique(p.evidence.map(e=>e.ref),"提案证据");
  requirePersona(!p.evidence.some(e=>e.ref.startsWith("DEMO-ONLY-"))&&!p.timeline_id.startsWith("DEMO-"),"演示提案不得进入时间线");
  unique(p.operations.flatMap(op=>op.op==="propose-entry"?[]:[op.entry_id]),"变更条目");
  return p;
}
