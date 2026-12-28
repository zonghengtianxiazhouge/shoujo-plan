import assert from "node:assert/strict";
import test from "node:test";
import { at,town,latestTurn } from "./fixtures/lived-stories.ts";
import { arrive,decide,life,own,page,rejectEdit,reload,reply,saved,say,start,voice,within } from "./fixtures/mind-session.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { json } from "../src/core/json.ts";
import { command } from "../src/interaction/runtime.ts";
import { COMMIT,MODE,NOTE,DELIVERY,log,type Entry,type Update } from "../src/interaction/mind/types.ts";
import { ticket,type Decision } from "../src/interaction/mind/runtime.ts";
import { growth,judge,judgment,nightly,review } from "../src/interaction/mind/review.ts";
import { MINUTE } from "../src/life/types.ts";

function receipt(file:EngineSnapshot,kind:Decision["kind"],index=0){
  const note=file.journal.filter(h=>h.id===NOTE&&(h.payload as Entry).kind===kind)[index]!.payload as Entry;
  const d=file.journal.filter(h=>h.id===COMMIT&&(h.payload as Decision).kind===kind)[index]!.payload as Decision;
  return {note,d};
}

test("离线来话的原文可以回想，本机示例不能被重连、翻书、隔夜读档变成本人应答",async()=>{
  const e=arrive();
  await within(e,async s=>{
    s.ordinary({async respond(){return reply("对，是我。");}});
    const first=say(e,"第一句话。"),second=say(e,"第二句话。");
    s.ordinary();
    await s.say("我来了。");
    const sample=latestTurn(e),key=sample.id+"-out";
    assert.ok(sample.reply?.mode==="mock");
    assert.equal(sample.reply.at,e.nowMs);
    const day=Math.floor(e.nowMs/DAY_MS);
    const checkFrame=(current:typeof e)=>{
      const frame=characterFrame(view(current),life,{...voice,incoming:["记得吗？"]});
      const recent=frame.data.近期原话与自己的念头;
      assert.ok(recent.some(x=>x.channel==="player_claim"&&x.text==="我来了。"));
      assert.ok(recent.some(x=>x.text==="我说：我知道了。"));
      assert.ok(!recent.some(x=>x.text==="我说："+sample.reply!.text));
      assert.ok(!frame.sources.some(x=>x.id===key));
      assert.equal(latestTurn(current).reply?.mode,"mock");
    };
    const expected=[first,second,sample.id].flatMap(id=>[id+"-in",id+"-out"]);
    const events=own(e),entries=log(e);
    assert.deepEqual(events.filter(x=>expected.includes(x.id)).map(x=>x.id),expected);
    const source=events.find(x=>x.id===key)!;
    assert.ok(source.example&&!source.chosen);
    assert.ok(!judgment(entries,events,true)!.evidence.some(x=>x.id===key));
    const daily=nightly("lead",day,entries,events);
    assert.ok(!daily.today.some(x=>x.id===key));
    assert.throws(()=>review({...page,growth_clues:[{topic:"主动",text:"说了。",source_ids:[key]}]},daily));
    assert.throws(()=>review({...page,memory_cards:[{text:"说了。",quote_id:key,source_ids:[key]}]},daily));
    assert.ok(!growth("lead",day+6,e.nowMs,entries,events)!.evidence.some(x=>x.id===key));
    const prompts:string[]=[];
    s.ordinary({async respond(r){prompts.push(r.prompt);return reply("对，是我。");}});
    checkFrame(e);
    const copy=reload(e);
    checkFrame(copy);
    assert.throws(()=>say(copy,"还记得吗？",[key]));
    copy.advanceVirtual(at(7,0)-copy.nowMs);
    checkFrame(reload(copy));
    await s.say("你听见我说什么了？");
    assert.ok(prompts.some(p=>p.includes("我来了。")));
    assert.ok(!prompts.some(p=>p.includes("我说："+sample.reply!.text)));
  });
});

test("关闭、错误类型、倒移决策和编号的双重伪造都不能越过真实事务起点",()=>{
  const e=start();
  say(e,"现在你听得见吗？");
  decide(e);
  const snapshot=saved(e);
  assert.deepEqual(town.restore(snapshot).snapshot(),snapshot);
  for(const payload of [false,1,"true",null])rejectEdit(snapshot,copy=>{
    const i=copy.journal.findIndex(h=>h.id===MODE);
    Object.assign(copy.journal[i]!,{payload});
  });
  for(const kind of ["turn","judge"] as const)rejectEdit(snapshot,copy=>{
    const {d,note}=receipt(copy,kind);
    d.cursor--;
    note.id="mind-"+d.cursor;
  });
  e.runBehavior(MODE,false);
  const off=saved(e);
  assert.throws(()=>say(e,"偷写"));
  assert.deepEqual(reload(e).snapshot(),off);
});

test("当面说完立刻掉线，尚在路上的话照常送达；恢复不重复投递",async()=>{
  const e=arrive(at(7,7,53));
  await within(e,async s=>{
    s.ordinary({async respond(){return reply("今天早啊。");}});
    s.enablePairs();
    await s.drain();
    assert.equal(e.snapshot().world.events.filter(x=>x.id===DELIVERY).length,1);
    s.ordinary();
  });
  const copy=reload(e);
  copy.advanceVirtual(MINUTE);
  const messages=log(copy).filter(x=>x.kind==="heard");
  assert.equal(messages.length,1);
  assert.equal(messages[0]!.say,"今天早啊。");
  const again=reload(copy);
  again.advanceVirtual(MINUTE);
  assert.deepEqual(log(again).filter(x=>x.kind==="heard"),messages);
});

test("同刻的翻查和判断只能用当时已完成的配对，双改回执也不接受未来或已消费的证据",()=>{
  const e=start(),first=say(e,"一"),second=say(e,"二",[first+"-in"]);
  decide(e);
  const third=say(e,"三");
  decide(e);
  const fourth=say(e,"四");
  const snapshot=saved(e);
  assert.deepEqual(own(town.restore(snapshot)).filter(x=>x.channel==="player_claim").map(x=>x.text),["一","二","三","四"]);
  for(const ref of ["missing",second+"-in",third+"-in"])rejectEdit(snapshot,copy=>{
    const {note,d}=receipt(copy,"turn",1);
    assert.ok(note.kind==="turn"&&d.kind==="turn"&&note.recalled);
    note.recalled=[ref];
    d.recalled=[ref];
  });
  for(const evidence_ids of [[third+"-in"],[third+"-in",first+"-out"],[fourth+"-in",fourth+"-out"],[first+"-in",first+"-out"]]){
    rejectEdit(snapshot,copy=>{
      const {note,d}=receipt(copy,"judge",1);
      assert.ok(note.kind==="judge");
      note.changes=[{dimension:"voice",from:"first_heard",to:"uncertain_real",reason:"能接话。",evidence_ids}];
      d.value=json({changes:note.changes});
    });
  }
  rejectEdit(snapshot,copy=>{Reflect.deleteProperty(receipt(copy,"judge",1).note,"observations");});
  rejectEdit(snapshot,copy=>{Object.assign(receipt(copy,"judge",1).note,{through:first+"-in"});});
});

test("历史证据取真实前缀，不用今日缩短后的提示窗口重判",()=>{
  const e=start(),first=say(e,"最初那句话");
  for(let i=0;i<18;i++)say(e,"后来的第"+i+"句话");
  const fresh=latestTurn(e).id+"-out";
  const change:Update={dimension:"privacy",from:"untested",to:"alarmed_watched",evidence_ids:[first+"-in",fresh],reason:"这次有些担心。"};
  assert.throws(()=>judge(json({changes:[change]}),judgment(log(e),own(e),true)!));
  decide(e,[{...change,evidence_ids:[fresh]}]);
  const copy=saved(e),{note,d}=receipt(copy,"judge");
  assert.ok(note.kind==="judge");
  note.changes=[change];
  d.value=json({changes:note.changes});
  assert.deepEqual(log(town.restore(copy)).at(-1),note);
  const prior=ticket(view(e),"lead");
  e.runBehavior(MODE,true);
  assert.throws(()=>command(e,COMMIT,json({...prior,kind:"judge",night:true,value:{changes:[]}})));
});
