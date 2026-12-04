import assert from "node:assert/strict";
import test from "node:test";
import { personaTown } from "../src/app/persona-v2-town.ts";
import { json } from "../src/core/json.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { addFact, observe } from "../src/story/ledger.ts";
import { STORY } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { interactionView } from "../src/interaction/state.ts";
import { command } from "../src/interaction/runtime.ts";
import { effectiveCard, PERSONA_STATE, PERSONA_REVIEW } from "../src/content/persona-v2/evolution.ts";

test("R2.4 — 两条观察能来自同一次经历；两次亲历才可审查新的深层语义",()=>{
  const town=personaTown("V2",true,{}), life=town.config.life;
  town.registry.registerBehavior({id:"r24-fixture-experience",run(ctx,input){
    const story=ctx.getAttribute(STORY) as StoryState;
    const fact=addFact(story,ctx.nowMs,{chain:null,tag:"study-help",kind:"activity",actors:["lead"],place:null,
      causes:[],related:[],data:null,importance:2});
    const start=story.nextObservation;
    const tags=input===1?["study-help","teacher-listened"]:["study-help"];
    for(const tag of tags) observe(story,fact,{actor:"lead",channel:"experienced",tag});
    ctx.setAttribute(STORY,json(story));
    town.bridge.observed(ctx,life,story,start);
  }});
  const engine=town.start(19,false,"r24-proof-fixture");
  command(engine,"r24-fixture-experience",1);
  engine.advanceVirtual(1);
  command(engine,"r24-fixture-experience",2);
  const state=interactionView(engine);
  const refs=state.memories.lead!.filter(m=>m.at>=state.since&&m.source==="claim").slice(-3).map(m=>m.ref);
  assert.equal(refs.length,3);
  const submit=(id:string, selected:string[])=>command(engine,PERSONA_REVIEW,{op:"submit",id,proposal:{
    schema_version:"shoujo.persona-proposal/1.0",timeline_id:state.timeline,actor_id:"lead",
    proposed_at_virtual_ms:engine.nowMs,expected_persona_revision:1,reason:"研究夹具：比较独立记录与独立经历。",
    evidence:selected.map(ref=>({kind:"perceived-event",ref})),
    operations:[{op:"propose-entry",module:"personality",content:{label:"受控研究条目",description:"受控测试中的语义候选。",
      manifestations:[],conditions:[],exceptions:[]}}],
  }});
  const before=engine.snapshot();
  assert.throws(()=>submit("one",[refs[0]!]),/多次不同经历/);
  assert.throws(()=>submit("duplicate",refs.slice(0,2)),/不同经历证据/);
  assert.deepEqual(engine.snapshot(),before);
  submit("independent",[refs[0]!,refs[2]!]);
  assert.equal(effectiveCard(town.bundle.card,engine.attribute(PERSONA_STATE),engine.nowMs).revision,1);
  command(engine,PERSONA_REVIEW,{op:"approve",id:"independent",reason:"夹具的两次经历分开结算。"});
  assert.equal(effectiveCard(town.bundle.card,engine.attribute(PERSONA_STATE),engine.nowMs).revision,2);
  const saved=engine.snapshot();
  assert.deepEqual(town.restore(readManualSave(writeManualSave(saved))).snapshot(),saved);
});
