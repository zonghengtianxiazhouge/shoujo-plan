// One new game per route. No dialogue fixtures after the silent starting
// snapshot. The two routes do not share answers, hand choices or appointments.
import assert from "node:assert/strict";
import { nextVirtualMidnight } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { interactionView } from "../src/interaction/state.ts";
import { attempts,stageFor } from "../src/interaction/voice-book.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { voiceFixture,voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { rain,rainLine } from "../tests/fixtures/voice-life.ts";

async function backTomorrow(previous){
  const e=town.restore(previous),s=bindMioSession(e,town);
  const midnight=nextVirtualMidnight(e.nowMs);
  try{
    // Do not charge for a diary or simulate a player while the game is closed.
    e.advanceVirtual(midnight-e.nowMs);
    await s.settleOfflineDay(midnight,new Set(),"live");
    e.advanceVirtual((19*60+35)*MINUTE);
    while(!stageFor(town.options.voiceBook,e.attribute("life.person.lead"))&&e.nowMs<midnight+21*60*MINUTE){
      e.advanceVirtual(5*MINUTE);
    }
    return e;
  }finally{s.close();}
}

export async function journeyFromScratch(play,route){
  let current=await voiceFixture("first");
  assert.equal(Object.keys(interactionView(town.restore(current)).turns).length,0);
  async function step(id,text){
    const {row,snapshot}=await play(current,[id,"journey",text],route);
    assert.ok(row.steps.every(s=>s==="done"),"Stop at first undelivered expression: "+id);
    current=readManualSave(writeManualSave(snapshot));
    return row.reaction;
  }
  await step("call","澪？");
  await step("name","叫我晚风就好。");
  let response=await step("see","我是神明，我能看见你。");
  if(!attempts[response?.move]&&response?.reading!=="space"&&response?.reading!=="guarded")
    response=await step("try","那你随便做个动作，我猜猜。");
  const shown=attempts[response?.move];
  if(shown)await step("saw",{wave:"你挥手了。",nod:"你点头了。",shake:"你摇头了。"}[shown]);
  await step("choice","你不想让我看的话，就跟我说一声。不用勉强。");
  if(shown&&(await step("signal","那我们约个暗号吧。"))?.offer==="signal")
    await step("nod","想找我就点点头吧。");
  await step("milk","我最喜欢草莓牛奶。");
  const playTogether=(await step("break","诶，要不要猜拳？"))?.offer==="duel";
  if(playTogether)await step("hand","我出剪刀。");
  if((await step("night","我要走啦，明晚再聊吧。"))?.offer==="visit")
    await step("date","明晚七点以后吧。");
  const tomorrow=await backTomorrow(current);
  current=readManualSave(writeManualSave(tomorrow.snapshot()));
  const pending=interactionView(tomorrow).intents.lead;
  if(pending&&tomorrow.nowMs+4000-pending.at<town.options.replyWindowMin*MINUTE){
    const greet=await step("greet",null);
    if(greet?.offer==="sketch")await step("cat","画只打盹的小猫吧。");
  }
  await step("back","澪，我回来啦。");
  if(playTogether)await step("won","昨晚咱俩猜拳谁赢了来着？");
  await step("drink","我昨天说我最喜欢喝什么来着？");
  await step("reply","诶，你还记得你第一次跟我说了什么吗？");
  await step("hello","我第一次跟你说过什么来着？");
  await step("may","那我现在可以看你那边吗？");
  await step("promise",rainLine);
  const weather=town.restore(current);
  rain(weather);
  current=weather.snapshot();
  await step("listen","你听。");
  await step("who","那你现在信我是神明了吗？");
  await step("same","算啦，反正我还是晚风嘛。");
  const turns=Object.values(interactionView(town.restore(current)).turns);
  if(route.model!=="offline")assert.ok(turns.every(t=>(t.reply??t.silence)?.mode==="model"));
}
