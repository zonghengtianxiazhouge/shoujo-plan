import assert from "node:assert/strict";
import { test } from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { firstEvening } from "../src/content/town/first-contact.ts";
import { finishedSchoolDay } from "../src/interaction/school-director.ts";
import { interactionView,WORK } from "../src/interaction/state.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,latestTurn,moment } from "./fixtures/lived-stories.ts";
import { hearingStudy,mechanismTown } from "./fixtures/mechanism-town.ts";

const town=officialTown();

test("跨过真实午夜才开启同学征询窗口；幕后指令既不生成也不接受伪造",t=>{
  const e=town.start(),s=bindMioSession(e,town);
  t.after(()=>s.close());
  let calls=0;
  s.ordinary({async respond(){calls++;throw Error("不应发送");}});
  s.enablePairs();
  for(const delta of [-1,0]){
    e.advanceVirtual(at(7,0)+delta-e.nowMs);
    const restored=town.restore(readManualSave(writeManualSave(e.snapshot())));
    assert.equal(finishedSchoolDay(restored),delta===0);
    assert.equal(Object.values(interactionView(restored).jobs).filter(j=>j.task==="story").length,0);
  }
  assert.equal(calls,0);
  for(const id of ["school.review","school.direction"]){
    const forged=e.snapshot();
    assert.throws(()=>town.restore({...forged,journal:[...forged.journal,{id,kind:"note",atMs:e.nowMs,payload:null}]}));
  }
});

test("听取研究、受控机制与正式局规则集隔离",()=>{
  for(const game of [hearingStudy(),mechanismTown()]){
    const input=readManualSave(writeManualSave(game.start().snapshot()));
    assert.notEqual(input.world.ruleset,town.registry.id);
    assert.throws(()=>town.restore(input));
  }
});

function player(){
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
  return {p,current,requests:()=>calls};
}

test("玩家初遇已验证；断开后只有明确标记的示例，离线邀请和便签均不可授权",async t=>{
  const {p,current,requests}=player();
  t.after(()=>p.close());
  assert.equal(p.observe().time,firstEvening);
  assert.ok((await p.interact(g=>g.say("喂，能听见吗？"))).accepted);
  assert.ok(p.meeting().completed);
  p.finishOpening();
  p.game!.disconnect("ordinary");
  await p.advanceTime(at(7,13,5)-p.observe().time);
  const world=current(), lunch=moment(world,"lunch-apart")!;
  assert.ok(lunch);
  function personal(e:typeof world){
    const {trust,dependency}=interactionView(e);
    return {trust,dependency,random:e.snapshot().world.random};
  }
  for(const [text,target,key] of [["要不要约千夏一起吃午饭？",undefined,"seat"],["把这件事记在便签上吧。",lunch.id,"memo"]] as const){
    const response=await p.interact(g=>g.say(text,target,target?{paper:false}:undefined));
    assert.ok(response.accepted);
    const saved=current(),turn=latestTurn(saved);
    assert.deepEqual([turn.input,turn.reply?.mode,turn.reply?.takeIdea,turn.receipt?.scene,turn.receipt?.chain,turn.rolls],
      [text,"mock",undefined,undefined,null,[]]);
    assert.equal(requests(),1);
    assert.deepEqual(personal(saved),personal(world));
    for(const tag of ["seat-yes","lunch-agreed","episode-memo"])assert.equal(moment(saved,tag),undefined);
    for(const id of ["episode-seat","episode-memo"])assert.equal(storyView(saved).active[id],undefined);
    const bad=saved.snapshot();
    const result=bad.journal.find(h=>h.id===WORK&&(h.payload as {id?:string})?.id==="u-"+turn.id&&
      (h.payload as {op:string}).op==="result")!.payload as {value:unknown};
    result.value={items:[],scope:"personal",idea:{key,quote:text}};
    assert.throws(()=>town.restore(bad),/离线示例/);
  }
  await p.advanceTime(at(8,13,15)-p.observe().time);
  const next=current();
  assert.equal(moment(next,"lunch-sat"),undefined);
  assert.equal(requests(),1);
  assert.ok(Object.values(interactionView(next).pages).some(page=>page.result?.mode==="mock"&&page.result.diary.trim()));
});
