import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { opening } from "../tools/current-opening.ts";
import { gift, invite, interventions, settledDays } from "../tools/town-acceptance.ts";

test("第四日按当下权能选择赐予或神谕，拒绝不改账、不重试，实账与回执同档读回",async()=>{
  const town=officialTown(),routes=new Set<string>();
  for(const seed of [19,83]){
    const {engine:e}=await opening(town,seed),session=bindMioSession(e,town);
    try{
      for(let day=1;day<=3;day++){
        e.advanceVirtual(DAY_MS);e.advanceVirtual(0);
        await session.drain();session.idle();
      }
      e.advanceVirtual(DAY_MS);
      const oracle=divineView(e).powers.includes("oracle"),before=e.snapshot();
      if(oracle){
        await assert.rejects(gift(e,"denied",105,async()=>({status:"impossible"})),/denied/);
      }else{
        assert.equal((await session.submit("denied","给澪 105 元")).status,"impossible");
      }
      assert.equal(outcome(e,"denied"),"unknown");
      assert.deepEqual(e.snapshot(),before);
      let calls=0;
      const credit=await gift(e,"gift-4",105,text=>{calls++;return session.submit("gift-4",text);});
      assert.equal(calls,oracle?1:0);
      assert.equal(credit.source,oracle?"wish":"direct");
      assert.equal(credit.after-credit.before,105);
      routes.add(credit.source);
      const restored=town.restore(readManualSave(writeManualSave(e.snapshot())));
      assert.deepEqual(restored.snapshot(),e.snapshot());
      interventions(restored,storyView(restored),[credit],true);
    }finally{session.close();}
  }
  assert.deepEqual(routes,new Set(["direct","wish"]));
});

test("模拟干预验收不接受空回执、少到账、未结算邀约和无据失败",async()=>{
  const e=officialTown().start(19);
  e.advanceVirtual(6*DAY_MS);
  await assert.rejects(gift(e,"absent",5,async()=>({status:"applied"})),/absent/);
  await assert.rejects(gift(e,"short",5,async()=>{
    directPower(e,"short",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:4}]});
    return {status:"applied"};
  }),/short/);
  const credit=await gift(e,"credit",5);
  assert.equal(credit.after-credit.before,5);
  sendLifeInput(e,{type:"environment",place:"park",closed:true});
  const offer=invite(e,"park","friend");
  assert.throws(()=>interventions(e,storyView(e),[offer],true),/park/);
  e.advanceVirtual(DAY_MS);
  assert.equal(outcome(e,"park"),"failed");
  const story=storyView(e);
  assert.ok(story.facts.some(f=>f.chain==="divine.park"&&f.tag==="divine-offer-declined"));
  interventions(e,story,[credit,offer],true);
  story.facts=story.facts.filter(f=>f.tag!=="divine-offer-declined");
  assert.throws(()=>interventions(e,story,[offer],true),/park/);
});

test("模拟日结必须逐日逐人实际完成，零页、漏页、失败、缺报告均报错",async()=>{
  const town=officialTown(),e=town.start(19,"aoniwa-opening"),session=bindMioSession(e,town);
  try{
    e.advanceVirtual(DAY_MS);
    const story=storyView(e);
    assert.throws(()=>settledDays(e.nowMs,interactionView(e),story));
    await session.drain();
    const state=interactionView(e),key=Object.keys(state.pages)[0]!;
    assert.equal(settledDays(e.nowMs,state,story),1);
    assert.throws(()=>settledDays(e.nowMs,{...state,pages:{}},story));
    assert.throws(()=>settledDays(e.nowMs,state,{...story,reports:[]}));
    state.jobs[key]!.status="failed";
    assert.throws(()=>settledDays(e.nowMs,state,story));
    state.jobs[key]!.status="done";
    state.pages[key]!.result=null;
    assert.throws(()=>settledDays(e.nowMs,state,story));
    delete state.pages[key];
    assert.throws(()=>settledDays(e.nowMs,state,story));
  }finally{session.close();}
});
