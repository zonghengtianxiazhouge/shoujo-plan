import assert from "node:assert/strict";
import { test } from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { finishedSchoolDay } from "../src/interaction/school-director.ts";
import { interactionView,WORK } from "../src/interaction/state.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,latestTurn,moment } from "./fixtures/lived-stories.ts";
import { hearingStudy,mechanismTown } from "./fixtures/mechanism-town.ts";

const town=officialTown();

test("登记跨日后才满足同学征询的时间条件，不生成幕后方向或接纳独立研究存档",()=>{
  const e=town.start(),s=bindMioSession(e,town);
  try{
    s.ordinary({async respond(){throw Error("未请求对话");}});
    s.enablePairs();
    assert.equal(finishedSchoolDay(e),false);
    e.advanceVirtual(at(7,0)-e.nowMs);
    assert.equal(finishedSchoolDay(town.restore(e.snapshot())),true);
    assert.ok(!Object.values(interactionView(e).jobs).some(j=>j.task==="story"));
    for(const id of ["school.review","school.direction"]){
      const bad=e.snapshot();
      assert.throws(()=>town.restore({...bad,journal:[...bad.journal,{id,kind:"note",atMs:e.nowMs,payload:null}]}));
    }
  }finally{s.close();}
  for(const study of [hearingStudy(),mechanismTown()]){
    const sample=study.start().snapshot();
    assert.notEqual(sample.world.ruleset,town.registry.id);
    assert.throws(()=>town.restore(sample));
  }
});

test("18:45 初遇后断开：新离线原话有回应，但不能代答午饭邀约、代写便签或改变关系",async()=>{
  let calls=0;
  const p=playerRuntime(new Date(),()=>0,undefined,false,{opening:true,connection:{
    model:"受控初遇",attach(s){
      s.ordinary({async respond(r){
        calls++;
        assert.equal(r.data.mind,"voice");
        return {text:JSON.stringify({mind:"有人说话。",say:"听见了，先聊到这儿吧。",next:"end"})};
      }});
      return undefined;
    }
  }});
  const current=()=>town.restore(readManualSave(p.save()));
  try{
    assert.equal(p.observe().time,firstEvening);
    assert.ok((await p.interact(game=>game.say("喂，能听见吗？"))).accepted);
    assert.ok(p.meeting().completed);
    p.finishOpening();
    p.game!.disconnect("ordinary");
    await p.advanceTime(at(7,13,5)-p.observe().time);
    const before=current(),initial=interactionView(before);
    const lunch=moment(before,"lunch-apart");
    assert.ok(lunch);
    for(const [text,target] of [
      ["要不要约千夏一起吃午饭？",undefined],
      ["把这件事记在便签上吧。",lunch.id],
    ] as const){
      const feedback=await p.interact(g=>g.say(text,target,target?{paper:false}:undefined));
      assert.ok(feedback.accepted);
      const e=current(),state=interactionView(e),t=latestTurn(e);
      assert.equal(t.input,text);
      assert.equal(t.reply?.mode,"mock");
      assert.equal(t.reply?.takeIdea,undefined);
      assert.equal(t.receipt?.scene,undefined);
      const altered=e.snapshot();
      const record=altered.journal.find(h=>h.id===WORK&&(h.payload as {id?:string})?.id==="u-"+t.id&&
        (h.payload as {op:string}).op==="result")!.payload as {value:unknown};
      record.value={items:[],scope:"personal",idea:{key:target?"memo":"seat",quote:text}};
      assert.throws(()=>town.restore(altered),/离线示例/);
      assert.equal(t.receipt?.chain,null);
      assert.deepEqual(t.rolls,[]);
      assert.deepEqual(state.trust,initial.trust);
      assert.deepEqual(state.dependency,initial.dependency);
      assert.deepEqual(e.snapshot().world.random,before.snapshot().world.random);
      assert.ok(!storyView(e).active["episode-seat"]&&!storyView(e).active["episode-memo"]);
      for(const tag of ["seat-yes","lunch-agreed","episode-memo"])assert.equal(moment(e,tag),undefined);
    }
    await p.advanceTime(at(8,13,15)-p.observe().time);
    const next=current();
    assert.equal(moment(next,"lunch-sat"),undefined);
    assert.equal(calls,1);
    assert.ok(Object.values(interactionView(next).pages).some(page=>page.result?.mode==="mock"));
  }finally{p.close();}
});
