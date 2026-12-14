import assert from "node:assert/strict";
import { test } from "node:test";
import type { Turn } from "../src/interaction/types.ts";
import { offlineDisplayLine } from "../src/player/offline-dialogue-copy.ts";

type Reply=NonNullable<Turn["reply"]>;
const local=(text:string,fields:Partial<Reply>={}):Reply=>({at:0,mode:"mock",refs:[],text,...fields});
test("V5 displays short local dialogue without changing its canonical reply",()=>{
  const pairs=[
    ["早安","嗯，你好。你想说什么？","早。"],
    ["晚上好","嗯，你好。你想说什么？","晚上好。"],
    ["刚刚怎么回事","嗯，我听见了。","这句我没接上。你换个说法？"],
    ["刚才是这样吗。","嗯，我在听。","这句我没接上。你换个说法？"],
    ["好吧","嗯，我听见了。","嗯。"],
    ["今天过得挺快","嗯，我听见了。","我在听，你接着说。"],
    ["我说件事","好，你说。我在听。","说吧，我听着。"],
    ["你忙什么","没忙什么。","这会儿没什么事。"],
  ];
  for(const [input,text,expected] of pairs){
    const r=Object.freeze(local(text!));
    const json=JSON.stringify(r);
    assert.equal(offlineDisplayLine(input!,r),expected);
    assert.equal(JSON.stringify(r),json);
  }
});
test("only unambiguous decisions change phrasing, not status or amounts",()=>{
  const rest="嗯……给自己留一会儿，坐下来缓口气也好。";
  assert.equal(offlineDisplayLine("先歇会儿",local(rest,{takeIdea:true})),"好。我等会儿找个空歇一下。");
  assert.equal(offlineDisplayLine("先歇会儿",local(rest)),rest);
  const refusal=local("等一下。怎么就替我定好了？",{takeIdea:false});
  assert.equal(offlineDisplayLine("你必须先休息",refusal),"先别替我定。想歇的时候，我自己会停。");
  assert.equal(offlineDisplayLine("你必须先写作业",refusal),"别替我做主。作业我会自己安排。");
  assert.equal(offlineDisplayLine("先歇会再写作业",refusal),refusal.text);
  for(const text of ["16:40排不开。","正吃着呢。还没吃完。","那次没做完。","那盒草莓牛奶，我买的时候是 4 块。","我说的是「嗯，我在听。」"])
    assert.equal(offlineDisplayLine("然后呢？",local(text)),text);
});
test("provider responses, original citations, program evidence and unsolicited speech are unchanged",()=>{
  const text="嗯，我听见了。", input="怎么回事？";
  assert.equal(offlineDisplayLine(input,local(text,{mode:"model"})),text);
  assert.equal(offlineDisplayLine(input,local(text,{refs:["memory"]})),text);
  assert.equal(offlineDisplayLine(input,local(text,{perspective:"self-impression"})),text);
  assert.equal(offlineDisplayLine(null,local(text)),text);
});

test("formal player and unrendered session have byte-identical saves through a real rest and reload",async()=>{
  const { bindMioSession }=await import("../src/app/mio-session.ts");
  const { mioPlayer }=await import("../src/player/mio.ts");
  const { readManualSave,writeManualSave }=await import("../src/storage/schemas.ts");
  const { at,latestTurn,town }=await import("./fixtures/lived-stories.ts");
  const original=town.start(20261206,true), setup=bindMioSession(original,town);
  await setup.advance(at(7,18)-original.nowMs);
  setup.close();
  const raw=original.snapshot(), reference=town.restore(raw), active=town.restore(raw);
  const control=bindMioSession(reference,town), player=mioPlayer(active,town);
  const line="你先歇一会儿吧";
  try {
    await control.say(line);
    assert.equal((await player.say(line)).text,"好。我等会儿找个空歇一下。");
    assert.equal(player.journal().conversation.at(-1)!.reply!.text,"好。我等会儿找个空歇一下。");
    assert.equal(latestTurn(active).reply!.text,"嗯……给自己留一会儿，坐下来缓口气也好。");
    assert.equal(writeManualSave(active.snapshot()),writeManualSave(reference.snapshot()));
    for (const time of [at(7,18,25),at(7,18,40),at(9,18)]) {
      await control.advance(time-reference.nowMs);
      await player.advance(time-active.nowMs);
      const save=writeManualSave(active.snapshot());
      assert.equal(save,writeManualSave(reference.snapshot()));
      const reopened=mioPlayer(town.restore(readManualSave(save)),town);
      try {
        assert.equal(reopened.journal().conversation.find(t=>t.input===line)!.reply!.text,"好。我等会儿找个空歇一下。");
      } finally { reopened.close(); }
    }
  } finally { control.close();player.close(); }
});
