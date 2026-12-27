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

test("离线示例从开场、交谈到两种档案只读同一句，跨日重载不改原始回话",async()=>{
  const { bindMioSession }=await import("../src/app/mio-session.ts");
  const { officialTown }=await import("../src/app/town-session.ts");
  const { interactionView }=await import("../src/interaction/state.ts");
  const { mioPlayer }=await import("../src/player/mio.ts");
  const { firstExchange }=await import("../src/player/narrator.ts");
  const { townChronicle }=await import("../src/player/town-chronicle.ts");
  const { playerEntries }=await import("../src/player/archive-presentation.ts");
  const { readManualSave,writeManualSave }=await import("../src/storage/schemas.ts");
  const town=officialTown(),raw=town.start(19,"aoniwa-opening").snapshot();
  const reference=town.restore(raw), active=town.restore(raw);
  const control=bindMioSession(reference,town), player=mioPlayer(active,town);
  const line="我今天去散步了",reply="我在听，你接着说。",speaker="澪（离线示例）";
  function check(engine:typeof active,ui:typeof player) {
    const turn=Object.values(interactionView(engine).turns).find(t=>t.input===line)!;
    assert.equal(turn.reply!.text,"嗯，我听见了。");
    assert.deepEqual(ui.journal().conversation.find(t=>t.id===turn.id)!.reply,
      {at:turn.reply!.at,text:reply,speaker,source:"离线示例"});
    assert.deepEqual(firstExchange(engine),{heard:line,reply,speaker});
    const reader=townChronicle(engine,town.config.life);
    for(const full of [false,true]){
      const rows=playerEntries(reader.between(reader.from,engine.nowMs,full),full);
      assert.deepEqual(rows.filter(r=>r.id==="life.conversation").map(r=>r.payload),
        ["你说："+line,speaker+"说："+reply]);
    }
    assert.ok(writeManualSave(engine.snapshot())===writeManualSave(reference.snapshot()));
  }
  try {
    await control.say(line);
    assert.equal((await player.say(line)).text,reply);
    check(active,player);
    await control.advance(6*3600000);
    await player.advance(6*3600000);
    check(active,player);
    const restored=town.restore(readManualSave(writeManualSave(active.snapshot())));
    const reopened=mioPlayer(restored,town);
    try { check(restored,reopened); } finally { reopened.close(); }
  } finally { control.close();player.close(); }
});
