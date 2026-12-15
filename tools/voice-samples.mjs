// Offline only. Ordinary manual saves, never player runtime caches.
import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { latest, beforeIdle, voiceFixture, voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { aWeekLater, lifeSamples, oneThing } from "../tests/fixtures/voice-life.ts";
import { trialOf, voiceTopic } from "../src/interaction/voice-book.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const out=new URL("../dist/voice-samples/",import.meta.url);
await mkdir(out,{recursive:true});
const samples=await lifeSamples();
const later=town.restore(samples.together),thread=bindMioSession(later,town);
try{await thread.say(oneThing);}finally{thread.close();}
samples.week=await aWeekLater(later.snapshot());
for(const [id,title] of [
  ["first","01 第一次叫她"],["open","02 她刚做了什么"],["right","03 你认出了动作"],
  ["wrong","04 你看岔了"],["solo","05 等澪先开口"],
  ["sign","06 两个人的暗号"],["play","07 一起猜拳"],["visit","08 明晚见吗"],
  ["drawing","09 速写本还空着"],["paper","10 她想给你看一页"],["tomorrow","11 晚风，你来了吗"],
  ["together","12 隔天聊聊"],["promise","13 说好要下雨"],["witnessed","14 窗外下起了雨"],
  ["week","15 一周以后"],
]){
  const e=id==="solo"?await beforeIdle():town.restore(samples[id]??await voiceFixture(id));
  e.setPaused(true);
  const file=writeManualSave(e.snapshot()),restored=town.restore(readManualSave(file));
  assert.equal(writeManualSave(restored.snapshot()),file);
  if(id==="solo"){
    restored.setPaused(false);
    const session=bindMioSession(restored,town);
    try{
      await session.advance(4000);
      assert.equal(latest(restored).topic,voiceTopic);
      assert(trialOf(latest(restored)));
    }finally{session.close();}
  }
  await writeFile(new URL(title+".json",out),file);
  console.log(title);
}
