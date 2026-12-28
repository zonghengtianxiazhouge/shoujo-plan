import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { connectSession } from "../src/app/mio-connection.ts";
import { policyKey } from "../src/app/model-policy.ts";
import { totals } from "../src/app/model-meter.ts";
import { nextVirtualMidnight } from "../src/core/clock.ts";
import { interactionView } from "../src/interaction/state.ts";
import { DIARY } from "../src/interaction/mind/diary.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { MINUTE } from "../src/life/types.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { approved,chat,chatService,local,voice } from "./fixtures/model-wire.ts";

const town=officialTown();
test("逐项授权在合并探测之前；无效凭证、线路注入都不能提前发包或记住服务",async t=>{
  const w=chatService(t),e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  const ordinary=(key:string|typeof approved)=>connectSession(s,"ordinary","unit",key,assert.fail,local,
    {},async()=>assert.fail("未验证的配置不能保存"));
  await assert.rejects(ordinary("invalid key"),/无效字符/);
  for(const task of ["story","unknown","plan","verify"])
    await assert.rejects(connectSession(s,"ordinary","unit","",assert.fail,local,{[task]:{model:"hidden"}}),/任务线路无效/);
  await assert.rejects(connectSession(s,"wish","unit","",assert.fail,local,{oracle:{model:"hidden"}}),/任务线路无效/);
  w.storage.setItem(policyKey,JSON.stringify({version:2,rules:{express:{enabled:true,slot:"story",model:"unit"}}}));
  for(const key of [approved,""])await assert.rejects(ordinary(key),/任务设置无效/);
  assert.deepEqual(w.calls,[]);
  assert.deepEqual(totals(),{input:0,output:0});
});
test("表达只走所选线路，不探测故事服务，不按字节或中文长度估算用量",async t=>{
  const w=chatService(t,c=>Response.json(chat(JSON.stringify(c.probe?{ok:true}:voice))));
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  e.advanceVirtual(45*MINUTE);
  await connectSession(s,"ordinary","base","",assert.fail,local,{express:{model:"reply"}});
  assert.deepEqual(w.probes().map(c=>c.model).sort(),["base","reply"]);
  const input="刚才那句话，你听到了吗？";
  await s.say(input);
  assert.equal(w.jobs().length,1);
  assert.equal(w.jobs()[0]!.model,"reply");
  assert.deepEqual(JSON.parse(w.jobs()[0]!.prompt).incoming_messages,[input]);
  assert.equal(Object.values(interactionView(e).turns).at(-1)?.reply?.text,voice.say);
  assert.deepEqual(totals(),{input:0,output:0});
});
test("关闭表达或裁断时，旧窗口不再读取已停用的单独服务配置",async t=>{
  const wire=chatService(t),e=town.start(undefined,"aoniwa"),session=bindMioSession(e,town);
  t.after(()=>session.close());
  for(const name of ["express","understand"] as const){
    wire.disable(name);
    const overrides={[name]:{provider:local,model:""}};
    await connectSession(session,"ordinary","base","",assert.fail,local,overrides);
    session.ordinary();
    wire.disable();
    await assert.rejects(connectSession(session,"ordinary","base","",assert.fail,local,overrides),/模型 ID/);
  }
  assert.deepEqual(wire.calls.map(c=>[c.probe,c.model]),[[true,"base"],[true,"base"]]);
});

test("关闭交流不会花掉默认线路的授权，重连后才可回应",async t=>{
  const w=chatService(t),e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  e.advanceVirtual(45*MINUTE);
  const reconnect=()=>connectSession(s,"ordinary","base","",assert.fail,local,{express:{model:"voice"}});
  w.disable("express");
  await reconnect();
  assert.equal(s.voiceIssue(),"express");
  await assert.rejects(s.say("这条不应发出去。"),/关闭/);
  assert.deepEqual(w.calls.map(c=>c.model),["base"]);
  s.ordinary();
  w.disable();
  await reconnect();
  await s.say("现在呢？");
  assert.deepEqual(w.jobs().map(c=>c.model),["voice"]);
  assert.doesNotMatch(w.jobs()[0]!.prompt,/这条不应发出去/);
});

test("关闭日记仍按日保留四份程序记录，读回后没有待补发的日记",async t=>{
  const wire=chatService(t);
  wire.disable("daily","social","autonomy","understand","growth");
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.advance(180*MINUTE);
  const input="喂？能听见我吗？";
  await s.say(input);
  const receipt=Object.values(interactionView(e).turns).at(-1);
  assert.equal(receipt?.receipt?.scope,"personal");
  assert.ok(receipt?.reply);
  await connectSession(s,"ordinary","base","",assert.fail,local,{},undefined,true);
  const end=nextVirtualMidnight(e.nowMs)+MINUTE;
  await s.advance(end-e.nowMs);
  assert.equal(e.nowMs,end);
  assert.equal(wire.jobs().length,0);
  const copy=town.restore(readManualSave(writeManualSave(e.snapshot()))),pages=interactionView(copy).pages;
  assert.equal(Object.keys(pages).length,4);
  for(const page of Object.values(pages)){
    assert.equal(page.result?.mode,"mock");
    assert.ok(page.result?.diary);
  }
  const resumed=bindMioSession(copy,town);
  t.after(()=>resumed.close());
  let sent=0;
  resumed.ordinary({async respond(){sent++;throw Error("重开已经写完的日记");}});
  await resumed.drain();
  assert.equal(sent,0);
  assert.deepEqual(interactionView(copy).pages,pages);
});

test("失败、禁用和取消都不改原页；合法补写只消费当天的本人证据且只能提交一次",async t=>{
  const e=town.start(20261206,"aoniwa"),ui=mioPlayer(e,town);
  t.after(()=>ui.close());
  const attempts:string[]=[];
  const replacement="今天把画笔收起来了。";
  const wire=chatService(t,({probe,prompt})=>{
    if(probe)return;
    const frame=JSON.parse(prompt);
    if(!frame.today)return voice;
    attempts.push(prompt);
    if(attempts.length===1)return {};
    if(attempts.length===2)return {diary:"越权修改",growth_clues:[]};
    if(attempts.length===3)ui.cancelGeneration();
    return {diary:replacement};
  });
  const connect=()=>ui.connect("ordinary","base","",local);
  async function night(){
    e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs);
    await ui.drain();
  }
  await connect();
  e.advanceVirtual(45*MINUTE);
  await ui.say("那支画笔呢？");
  assert.ok(Object.values(interactionView(e).turns).at(-1)?.receipt);
  await night();
  const original=ui.journal().diaryEntries[0]!,day=original.supplementDay!;
  assert.ok(original.complete&&Number.isSafeInteger(day));
  ui.disconnect("ordinary");
  assert.match(await ui.supplementDiary(day),/连接/);
  wire.disable("daily");
  await connect();
  assert.match(await ui.supplementDiary(day),/开启/);
  e.advanceVirtual(19*60*MINUTE);
  await ui.say("第二天才出现的消息。");
  assert.ok(Object.values(interactionView(e).turns).at(-1)?.receipt);
  await night();
  assert.equal(ui.journal().diaryEntries[1]?.supplementDay,undefined);
  assert.equal(attempts.length,1);
  ui.disconnect("ordinary");
  wire.disable();
  await connect();
  const before=e.snapshot();
  for(const reason of [/保留/,/取消/]){
    assert.match(await ui.supplementDiary(day),reason);
    assert.deepEqual(ui.journal().diaryEntries[0],original);
  }
  const accepted=ui.supplementDiary(day);
  assert.match(await ui.supplementDiary(day),/上一项/);
  assert.match(await accepted,/已补写/);
  assert.match(await ui.supplementDiary(day),/无需/);
  assert.equal(attempts.length,4);
  const source=JSON.parse(attempts[0]!);
  for(const packet of attempts.slice(1)){
    const details=JSON.parse(packet);
    assert.equal(details.actor,"lead");
    assert.equal(details.date,original.date);
    assert.deepEqual(details.today,source.today);
    assert.match(packet,/画笔/);
    assert.doesNotMatch(packet,/第二天才出现|friend_updates|growth_clues/);
  }
  const saved=e.snapshot();
  assert.deepEqual(saved.world,before.world);
  assert.deepEqual(saved.journal.slice(before.journal.length).map(h=>h.id),[DIARY]);
  const restored=mioPlayer(town.restore(readManualSave(writeManualSave(saved))),town);
  t.after(()=>restored.close());
  const page=restored.journal().diaryEntries[0]!;
  assert.equal(page.text,replacement);
  assert.equal(page.supplementDay,undefined);
  assert.throws(()=>town.restore({...saved,journal:[...saved.journal,saved.journal.at(-1)!]}));
});
