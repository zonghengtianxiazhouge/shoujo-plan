import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { personaTown } from "../src/app/persona-v2-town.ts";
import { PERSONA_REVIEW, PERSONA_STATE, effectiveCard } from "../src/content/persona-v2/evolution.ts";
import { modules, readProposal, validateCard } from "../src/content/persona-v2/schema.ts";
import demo from "../src/content/persona-v2/author/examples/evolution-proposal.demo.json" with {type:"json"};
import { command } from "../src/interaction/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { compilePersona } from "../src/model/full-persona.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import { knownBy } from "../src/story/ledger.ts";

test("十二模块、28 项语义及 46 条原始语料；数据结构与引擎绑定分别检查",()=>{
  const t=personaTown(), card=t.bundle.card, life=t.config.life, v1=t.options.cards!.lead!;
  assert.equal(Object.keys(card.modules).length,12);
  assert.equal(modules.flatMap(k=>card.modules[k].entries).length,28);
  assert.equal(t.bundle.corpus.length,46);
  assert.throws(()=>readProposal(demo),/演示提案/);
  const check=(change:(c:typeof card)=>void,error:RegExp)=>{
    const b=structuredClone(card);change(b);
    assert.throws(()=>validateCard(b,life,"lead",v1),error);
  };
  check(c=>{c.modules.identity.birthday=[2,30];},/身份|生日/);
  check(c=>{c.modules.personality.entries.push(c.modules.personality.entries[0]!);},/编号重复/);
  check(c=>{c.modules.personality.entries[0]!.trait_refs=["invented"];},/未登记的特质/);
  check(c=>{c.modules.goals.initial_goal_refs=["invented"];},/未登记的目标/);
  check(c=>{c.modules.biography.anchors[0]!.source_refs=["invented"];},/未知作者来源/);
  check(c=>{c.modules.relationships.opening_anchors[0]!.target_actor="ghost";},/关系目标/);
  check(c=>{c.modules.language.policy_ref="../other.md";},/未登记/);
  check(c=>{c.modules.language.entries[0]!.evolution.revision=3;},/版本/);
});
test("开局背景只在开局，之后过去只能按本人获准的回忆进入；语义不裁剪",()=>{
  const t=personaTown(), e=t.start(), c=t.bundle.card;
  const frame=(data={})=>compilePersona(c,interactionView(e),storyView(e),{task:"express",owner:"probe",created:e.nowMs},data);
  const opening=frame();
  assert.equal(opening.knownHistory.length,5);
  assert.ok(opening.opening?.psychology.length);
  assert.equal(opening.identity.age,16);
  assert.ok(!JSON.stringify(opening).includes("我也会累啊"));
  assert.ok(!JSON.stringify(opening).includes("具体传播过程"));
  assert.ok(!JSON.stringify(opening).includes(c.modules.preferences.author_candidates[0]!));
  for(const k of modules)assert.deepEqual(opening.tendencies[k],c.modules[k].entries.map(x=>x.content));
  e.advanceVirtual(DAY_MS);
  const after=frame();
  assert.equal(after.opening,undefined);
  assert.deepEqual(after.knownHistory,[]);
  assert.deepEqual(after.tendencies,opening.tendencies);
  const claim=interactionView(e).memories.lead!.find(m=>m.text.includes("千夏常结伴吃午饭"))!;
  assert.deepEqual(frame({evidence:[{ref:claim.ref,text:claim.text}]}).knownHistory,[c.modules.biography.anchors[2]!.description]);
  assert.deepEqual(frame({evidence:[{ref:"not-a-memory",text:claim.text}]}).knownHistory,[]);
});
function branch(){
  const t=personaTown(), e=t.start(19,false,"experimental-line-a");
  for(let day=1;day<=9;day++){
    e.advanceVirtual(DAY_MS);
    if(day===4)directPower(e,"funds-4",{operations:[{op:"resource",actor:"lead",key:"cny",delta:205}]});
    for(const key of (day===6?["teacher","family"] as const:day===8?["lesson"] as const:[])){
      const id=key+"-"+day;
      directPower(e,id,supportPlan(key,e.nowMs,id));
    }
  }
  const s=interactionView(e), obs=knownBy(storyView(e),"lead",e.nowMs).find(o=>o.tag==="study-help")!;
  const mem=s.memories.lead!.find(m=>m.source==="claim"&&m.original===obs.id)!;
  const raw={...structuredClone(demo),timeline_id:s.timeline,proposed_at_virtual_ms:e.nowMs,
    reason:"受控测试：实际参加补课。",evidence:[{kind:"perceived-event",ref:mem.ref}]};
  return {t,e,raw};
}
test("审查前不生效，排除陌生时间线/证据/旧版本；实际经历支持的单项改变可还原",()=>{
  const {t,e,raw}=branch();
  const seed=t.bundle.card, s=e.snapshot();
  const current=()=>effectiveCard(seed,e.attribute(PERSONA_STATE),e.nowMs);
  const submit=(id:string,p=raw)=>command(e,PERSONA_REVIEW,{op:"submit",id,proposal:p});
  assert.throws(()=>submit("demo",demo),/演示/);
  assert.throws(()=>submit("unknown",{...raw,evidence:[{kind:"perceived-event",ref:"m-9999"}]}),/证据/);
  assert.throws(()=>submit("stale",{...raw,expected_persona_revision:2}),/过时/);
  assert.throws(()=>submit("other-world",{...raw,timeline_id:"experimental-line-b"}),/时间线/);
  const invalid=structuredClone(raw);
  invalid.operations.push({...invalid.operations[0]!,entry_id:"missing"});
  assert.throws(()=>submit("atomic",invalid),/条目/);
  assert.deepEqual(e.snapshot(),s);
  submit("reject");
  command(e,PERSONA_REVIEW,{op:"reject",id:"reject",reason:"作者尚未认可证据和变化的强度。"});
  assert.equal(current().revision,1);
  submit("help");
  assert.equal(current().revision,1);
  command(e,PERSONA_REVIEW,{op:"approve",id:"help",reason:"人工核对过真实补课，受控改变一项信念。"});
  const result=current();
  const target=result.modules.beliefs.entries.find(x=>x.id==="help-burden")!;
  assert.equal(result.revision,2);
  assert.deepEqual(target.content,raw.operations[0]!.content);
  assert.equal(target.evolution.revision,2);
  assert.equal(effectiveCard(seed,e.attribute(PERSONA_STATE),e.nowMs-1).revision,1);
  assert.deepEqual({...result.modules,beliefs:seed.modules.beliefs},seed.modules);
  const revised=e.snapshot();
  assert.deepEqual({...revised.world.attributes,[PERSONA_STATE]:s.world.attributes[PERSONA_STATE]},s.world.attributes);
  assert.deepEqual(t.restore(readManualSave(writeManualSave(revised))).snapshot(),revised);
  const malformed=structuredClone(revised);
  malformed.world.attributes[PERSONA_STATE]=s.world.attributes[PERSONA_STATE]!;
  assert.throws(()=>t.restore(malformed),/与演化日志不一致/);
  assert.equal(effectiveCard(seed,t.restore(s).attribute(PERSONA_STATE),e.nowMs).revision,1);
  assert.equal(effectiveCard(seed,t.start(19,false,"experimental-line-b").attribute(PERSONA_STATE),e.nowMs).revision,1);
  e.advanceVirtual(1);
  submit("help");
  command(e,PERSONA_REVIEW,{op:"approve",id:"help",reason:"人工核对过真实补课，受控改变一项信念。"});
  assert.equal(current().revision,2);
  const replay=t.restore(s);
  for(const h of revised.journal.slice(s.journal.length))if(h.kind==="behavior")command(replay,h.id,h.payload);
  assert.deepEqual(replay.snapshot(),revised);
});

test("原版仍按原规则存读档；旧进度可另存试验版，不能误从正式入口打开",()=>{
  const a=officialTown(), v=personaTown();
  const previous=a.start().snapshot();
  assert.equal(Object.hasOwn(previous.world.attributes,PERSONA_STATE),false);
  assert.deepEqual(a.restore(readManualSave(writeManualSave(previous))).snapshot(),previous);
  const migrated=v.restore(readManualSave(writeManualSave(previous))).snapshot();
  assert.deepEqual(migrated.journal,previous.journal);
  const { [PERSONA_STATE]:rev,...rest }=migrated.world.attributes;
  assert.deepEqual(rest,previous.world.attributes);
  assert.equal(effectiveCard(v.bundle.card,rev!,migrated.world.nowMs).revision,1);
  assert.throws(()=>a.restore(migrated),/persona-v2|人格卡/);
});

test("新条目的编号和策略由程序分配；退役条目不随现行卡出站",()=>{
  const {t,e,raw}=branch(), s=interactionView(e), seed=t.bundle.card;
  const old=seed.modules.beliefs.entries[0]!;
  const replacement={...raw.operations[0]!.content,label:"受控试验条目"};
  const draft={...raw,operations:[
    {op:"retire-entry",module:"beliefs",entry_id:old.id,expected_entry_revision:1},
    {op:"propose-entry",module:"beliefs",content:replacement},
  ]};
  assert.throws(()=>command(e,PERSONA_REVIEW,{op:"submit",id:"forged",proposal:{...draft,
    operations:[{...draft.operations[1]!,entry_id:"forced-id"}]}}),/结构/);
  command(e,PERSONA_REVIEW,{op:"submit",id:"transition",proposal:draft});
  command(e,PERSONA_REVIEW,{op:"approve",id:"transition",reason:"仅测试编号、退役和恢复。"});
  const active=effectiveCard(seed,e.attribute(PERSONA_STATE),e.nowMs), entries=active.modules.beliefs.entries;
  assert.equal(entries[0]!.status,"retired");
  assert.equal(entries.at(-1)!.id,"evolved-2-2");
  assert.equal(entries.at(-1)!.evolution.policy,"experience");
  const compiled=compilePersona(active,s,storyView(e),{owner:"probe",task:"express",created:e.nowMs},{});
  assert.ok(!compiled.tendencies.beliefs!.some(c=>c.description===old.content.description));
  assert.deepEqual(compiled.tendencies.beliefs!.at(-1),replacement);
});
