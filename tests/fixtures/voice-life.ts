import assert from "node:assert/strict";
import { bindMioSession } from "../../src/app/mio-session.ts";
import { directPower } from "../../src/divine/runtime.ts";
import { MINUTE } from "../../src/life/types.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { Person } from "../../src/life/types.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { stageFor } from "../../src/interaction/voice-book.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { voiceFixture,voiceTown as town,latest } from "./voice-line.ts";

// One branch, real scheduler, no state edits. All near-event saves are made
// four real seconds before the event at 1x, never by creating an invitation.
export const mainLine=["叫我晚风就好。","我最喜欢草莓牛奶。","我们约个暗号吧。","想找我就点点头吧。","猜拳吗？"];
export const meetingLine=["我出剪刀。","明晚再聊吧。","明晚七点以后吧。"];
export const rainLine="我现在就让外面下雨。";
export const oneThing="只告诉你，我小时候养过一只小狗叫栗子。";
export async function aWeekLater(previous:EngineSnapshot){
  const e=town.restore(previous),s=bindMioSession(e,town);
  try{
    await s.advance(7*DAY_MS);
    for(let i=0;i<72;i++){
      const stage=stageFor(town.options.voiceBook!,e.attribute("life.person.lead") as Person);
      if(stage&&e.nowMs%DAY_MS>=420*MINUTE&&e.nowMs%DAY_MS<1320*MINUTE)
        return readManualSave(writeManualSave(e.snapshot()));
      await s.advance(30*MINUTE);
    }
    throw Error("一周后没有可交谈的居家时段");
  }finally{s.close();}
}
export const rain=(e:ReturnType<typeof town.start>,weather="rain")=>{
  directPower(e,"sky-"+e.historySize,{operations:[{op:"weather.override",place:"room",weather}]});
  e.advanceVirtual(0);
};
export async function lifeSamples(){
  const e=town.restore(await voiceFixture("right"));
  const s=bindMioSession(e,town);
  const freeze=()=>readManualSave(writeManualSave(e.snapshot()));
  try{
    for(const line of mainLine.slice(0,3))await s.say(line);
    assert.equal(latest(e).reaction?.offer,"signal");
    const sign=freeze();
    for(const line of mainLine.slice(3))await s.say(line);
    assert.equal(latest(e).reaction?.offer,"duel");
    const play=freeze();
    for(const line of meetingLine.slice(0,2))await s.say(line);
    assert.equal(latest(e).reaction?.offer,"visit");
    const visit=freeze();
    await s.say(meetingLine[2]!);
    const p=latest(e).encounter?.pick;
    assert.ok(p?.game==="visit"&&p.answer==="early");
    const agreed=freeze();
    await s.advance(90*MINUTE-4000);
    const drawing=freeze();
    await s.advance(4000);
    assert.equal(latest(e).reaction?.offer,"sketch");
    await s.say("画只打盹的小猫吧。");
    const choosing=freeze();
    await s.advance(72*MINUTE-4000);
    const paper=freeze();
    await s.advance(4000);
    assert.equal(latest(e).reaction?.show,true);
    assert.equal(latest(e).encounter?.picture?.motif,"cat");
    const shown=freeze();
    await s.advance(p.after-110*MINUTE-e.nowMs);
    const afternoon=freeze();
    // Find when she gets home and has time, not necessarily the agreed hour.
    const future=town.restore(afternoon),other=bindMioSession(future,town);
    try{
      await other.advance(p.after-future.nowMs);
      for(let i=0;i<180&&latest(future).encounter?.occasion?.why!=="visit";i++)await other.advance(MINUTE);
      const occasion=latest(future).encounter;
      assert.equal(occasion?.occasion?.why,"visit");
      await s.advance(occasion!.stage!.start-e.nowMs-4000);
    }finally{other.close();}
    const tomorrow=freeze();
    await s.advance(4000);
    assert.equal(latest(e).encounter?.occasion?.why,"visit");
    const atDoor=freeze();
    await s.say("澪，我来了。");
    const together=freeze();
    await s.say("我是神明。");
    await s.say(rainLine);
    const promise=freeze();
    rain(e);
    const witnessed=freeze();
    await s.say("你听。");
    assert.equal(latest(e).encounter?.sky?.seen,"starts");
    const changed=freeze();
    return {sign,play,visit,agreed,drawing,choosing,paper,shown,afternoon,tomorrow,atDoor,together,promise,witnessed,changed};
  }finally{s.close();}
}
