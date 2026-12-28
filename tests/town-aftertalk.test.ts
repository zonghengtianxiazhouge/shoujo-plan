import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { storyView } from "../src/story/runtime.ts";
import { aftertalkFixture,worldFor } from "./fixtures/aftertalk.ts";
import { moment } from "./fixtures/lived-stories.ts";
import { exchange,voiceArchive } from "./fixtures/voice-contract.ts";

async function opening(which:string) {
  const town=worldFor(which);
  const engine=town.restore(await aftertalkFixture(which));
  return {town,engine,session:bindMioSession(engine,town)};
}

test("指向自己的饭只能选页，不能替同学交代进度或把饭写成布丁",async t=>{
  const {town,engine,session}=await opening("supper");
  t.after(()=>session.close());
  const cook=experiences(storyView(engine),engine.nowMs).filter(r=>r.action==="cook").at(-1)!;
  const own=await exchange(session,"还在吃吗？");
  assert.match(own.reply.text,/还没吃完/);
  for(const words of ["她吃完了吗？","那她呢，吃完了吗？","莉奈还在吃么","千夏也吃完了？","诗织吃饭了没？"]){
    const {reply,receipt}=await exchange(session,words);
    assert.match(reply.text,/不知道|不清楚/);
    assert.equal(receipt.scene,undefined);
  }
  const pointed=await exchange(session,"那她吃完了吗？",cook.fact.id);
  assert.match(pointed.reply.text,/不知道|不清楚/);
  assert.equal(pointed.receipt.scene?.fact,cook.fact.id);
  const dessert=await exchange(session,"那你吃完了布丁没有？");
  assert.doesNotMatch(dessert.reply.text,/我做了|还没吃完|正吃着|自己做的饭/);
  assert.equal(dessert.receipt.scene,undefined);
  town.restore(voiceArchive(engine));
});

for(const which of ["help","alone"])test("同一张答疑便签的下文取决于是否亲手重算：" +which,async t=>{
  const {town,engine,session}=await opening(which);
  t.after(()=>session.close());
  const id=moment(engine,"study-help")!.id;
  assert.equal(!!moment(engine,"study-retried"),which==="alone");
  const {reply,receipt}=await exchange(session,"那你不看答案自己算呢？",id);
  assert.equal(receipt.scene?.fact,id);
  assert.ok(!reply.takeIdea);
  if (which==="help") {
    assert.match(reply.text,/才知道/);
    assert.doesNotMatch(reply.text,/盖住|找到卡住/);
  } else assert.match(reply.text,/盖住.*别急着翻答案.*自己算.*卡住/);
  town.restore(voiceArchive(engine));
});
