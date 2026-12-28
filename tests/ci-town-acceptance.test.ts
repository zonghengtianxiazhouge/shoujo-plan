import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { castIds } from "../src/content/town/cast.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { divineView, outcome } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { storyView } from "../src/story/runtime.ts";
import { opening } from "../tools/current-opening.ts";
import { finishDay, gift, invite, interventions, readBack, settledDays } from "../tools/town-acceptance.ts";
import { scripts } from "./fixtures/first-meeting.ts";

test("午夜前读档：两份快照相同仍可能是空页；消费后四人都有正文，第二晚不能拿前晚顶替",async()=>{
  const town=officialTown(),{session}=await opening(town,19,scripts["H2-clean-B"]);
  const engine=session.engine;
  const midnight=engine.nowMs-engine.nowMs%DAY_MS+DAY_MS;
  engine.advanceVirtual(midnight-1-engine.nowMs);
  const restored=bindMioSession(readBack(town,engine.snapshot()),town);
  try {
    for(const world of [engine,restored.engine])world.advanceVirtual(1);
    assert.deepEqual(engine.snapshot(),restored.engine.snapshot());
    const waiting=interactionView(engine);
    assert.equal(Object.keys(waiting.pages).length,castIds.length);
    assert.ok(Object.values(waiting.pages).every(page=>!page.result));
    assert.throws(()=>settledDays(engine.nowMs,waiting,storyView(engine)),/ready/);
    for(const current of [session,restored]){
      assert.equal((await finishDay(current)).days,1);
      current.engine.advanceVirtual(DAY_MS);
      assert.equal((await finishDay(current)).days,2);
    }
    assert.deepEqual(engine.snapshot(),restored.engine.snapshot());
    const {nowMs}=engine,story=storyView(engine),state=interactionView(engine);
    assert.equal(settledDays(nowMs,state,story),2);
    const first=story.reports[0]!,second=story.reports[1]!;
    assert.throws(()=>settledDays(nowMs,state,{...story,reports:[first]}));
    assert.throws(()=>settledDays(nowMs,state,{...story,reports:[first,first]}));
    assert.throws(()=>settledDays(nowMs,{...state,pages:{}},story));
    const key="d-rina-"+second.day,old="d-rina-"+first.day;
    const page=state.pages[key]!,job=state.jobs[key]!;
    assert.throws(()=>settledDays(nowMs,{...state,pages:{...state.pages,[key]:state.pages[old]!}},story));
    for(const result of [null,{...page.result!,diary:" \n"},{...page.result!,mode:"model" as const}]){
      assert.throws(()=>settledDays(nowMs,{...state,pages:{...state.pages,[key]:{...page,result}}},story));
    }
    for(const change of [{status:"failed" as const},{attempt:0},{actor:"lead"},{owner:old},{created:job.created-1}]){
      assert.throws(()=>settledDays(nowMs,{...state,jobs:{...state.jobs,[key]:{...job,...change}}},story));
    }
    delete state.pages[key];
    assert.throws(()=>settledDays(nowMs,state,story));
  }finally{restored.close();session.close();}
});

test("两个真实开局的第四日：神谕拒绝不重试，未解锁不请求，入账与回执经读档再核",async()=>{
  const town=officialTown(),routes=new Set<string>();
  for(const seed of [19,83]){
    const {session}=await opening(town,seed);
    const {engine}=session;
    try{
      for(let day=1;day<=3;day++){
        engine.advanceVirtual(DAY_MS);
        assert.equal((await finishDay(session)).days,day);
      }
      engine.advanceVirtual(DAY_MS);
      const oracle=divineView(engine).powers.includes("oracle"),before=engine.snapshot();
      if(oracle)await assert.rejects(gift(engine,"denied",105,async()=>({status:"impossible"})),/denied/);
      else assert.equal((await session.submit("denied","给澪 105 元")).status,"impossible");
      assert.equal(outcome(engine,"denied"),"unknown");
      assert.deepEqual(engine.snapshot(),before);
      let calls=0;
      const credit=await gift(engine,"funds-4",105,text=>{calls++;return session.submit("funds-4",text);});
      routes.add(credit.source);
      assert.equal(calls,oracle?1:0);
      assert.equal(credit.source,oracle?"wish":"direct");
      assert.equal(credit.after-credit.before,105);
      await finishDay(session);
      const restored=readBack(town,engine.snapshot()),story=storyView(restored);
      interventions(restored,story,[credit],true);
      assert.throws(()=>interventions(restored,story,[{...credit,after:credit.after+1}],true),/funds-4/);
      assert.throws(()=>interventions(restored,story,[{...credit,at:credit.at-1}],true),/funds-4/);
      assert.throws(()=>interventions(restored,story,[credit,credit],true));
    }finally{session.close();}
  }
  assert.deepEqual(routes,new Set(["direct","wish"]));
});

test("空成功回包、同途径少到账、未结算与缺拒绝事实都不能作为成功证据",async()=>{
  const town=officialTown(),session=bindMioSession(town.start(19),town),{engine}=session;
  try{
    for(let day=1;day<=6;day++){
      engine.advanceVirtual(DAY_MS);
      await finishDay(session);
    }
    assert.ok(divineView(engine).powers.includes("oracle"));
    await assert.rejects(gift(engine,"absent",5,async()=>({status:"applied"})),/absent/);
    await assert.rejects(gift(engine,"short",5,()=>session.submit("short","给澪 4 元")),/short/);
    assert.equal(outcome(engine,"short"),"applied");
    sendLifeInput(engine,{type:"environment",place:"park",closed:true});
    const offer=invite(engine,"park","friend");
    interventions(engine,storyView(engine),[offer],false);
    assert.throws(()=>interventions(engine,storyView(engine),[offer],true),/park/);
    engine.advanceVirtual(DAY_MS);
    await finishDay(session);
    const restored=readBack(town,engine.snapshot()),story=storyView(restored);
    assert.equal(outcome(restored,"park"),"failed");
    const refusal=story.facts.find(f=>f.chain==="divine.park"&&f.tag==="divine-offer-declined");
    assert.ok(refusal);
    interventions(restored,story,[offer],true);
    story.facts=story.facts.filter(f=>f!==refusal);
    assert.throws(()=>interventions(restored,story,[offer],true),/park/);
  }finally{session.close();}
});
