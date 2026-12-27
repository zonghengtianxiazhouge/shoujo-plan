import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { aftertalkFixture,worldFor } from "./fixtures/aftertalk.ts";
import { latestTurn,moment,scenarioTown as town } from "./fixtures/lived-stories.ts";

async function open(which:string){
  const e=worldFor(which).restore(await aftertalkFixture(which)),s=bindMioSession(e,worldFor(which));
  const ask=async(text:string,tag?:string)=>{
    await s.say(text,tag?moment(e,tag)!.id:undefined);
    const t=latestTurn(e);
    assert.equal(t.input,text);assert.ok(t.reply);
    return t.reply.text;
  };
  return {e,s,ask};
}

test("问的是谁、吃的什么：别人的进度和没见过的布丁都不拿这顿饭作答",async()=>{
  const {e,s,ask}=await open("supper");
  const cook=experiences(storyView(e),e.nowMs).filter(r=>r.action==="cook").at(-1)!;
  assert.match(await ask("还在吃吗？"),/还没吃完/);
  for(const words of ["她吃完了吗？","那她呢，吃完了吗？","莉奈还在吃么","千夏也吃完了？","诗织吃饭了没？"]){
    assert.match(await ask(words),/不知道|不清楚/);
    assert.equal(latestTurn(e).receipt?.scene,undefined);
  }
  // Pointing chooses a page; it doesn't make her a witness to somebody else's meal.
  await s.say("那她吃完了吗？",cook.fact.id);
  assert.match(latestTurn(e).reply!.text,/不知道|不清楚/);
  assert.equal(latestTurn(e).receipt?.scene?.fact,cook.fact.id);
  assert.doesNotMatch(await ask("那你吃完了布丁没有？"),/我做了|还没吃完|正吃着|自己做的饭/);
  assert.equal(latestTurn(e).receipt?.scene,undefined);
  town.restore(readManualSave(writeManualSave(e.snapshot())));
  s.close();
});

test("同一张旧便签追问，只有她亲自重算之后才接到那次答疑的下文",async()=>{
  for(const which of ["help","alone"]){
    const {e,s,ask}=await open(which);
    const answer=await ask("那你不看答案自己算呢？","study-help");
    if(which==="help"){
      assert.match(answer,/才知道/);assert.doesNotMatch(answer,/盖住|找到卡住/);
    }else assert.match(answer,/盖住.*别急着翻答案.*自己算.*卡住/);
    assert.equal(latestTurn(e).receipt?.scene?.fact,moment(e,"study-help")!.id);
    assert.ok(!latestTurn(e).reply?.takeIdea);
    worldFor(which).restore(e.snapshot());s.close();
  }
});
