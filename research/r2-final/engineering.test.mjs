import test from "node:test";
import assert from "node:assert/strict";
import {pinned,fromFixture,knownHistory,models,bodyFor,timeline,voiceAccess} from "./context.mjs";
import {plan,decide} from "./audit.mjs";
import {nextPlayer,readMove,step} from "./player.mjs";
import {scenes} from "./fixtures.mjs";
import {probes} from "./probes.mjs";

const b=await pinned("../r26","../r25b","../r25-frozen-r24","../r25-reconstruction");
const pack=id=>{
  const f=b.reference.make(scenes.find(s=>s.id===id));
  return {f,view:fromFixture(b,f)};
};
test("同一已听声音是无实体渠道；角色地点、亲疏和合法来话不授予目击",()=>{
  for(const id of ["seat-number","eaves","sour-note"]){
    const {view}=pack(id);
    assert.deepEqual(view.access,{heard:true,canSeeSpeaker:false,canSharePlace:false,canExchangeObjects:false,canReceivePlayerImages:false});
    const material=bodyFor(b,view,"P",models.L).body.input[1].content;
    assert.match(material,/看不见对方本人或他手边的物品/u);
    assert.match(material,/没有可当面赴约、同行的身体/u);
    assert.match(material,/不接收照片或画面/u);
  }
  assert.throws(()=>voiceAccess({actor:"lead",input:"我已经来了。",receipt:{at:200}},"lead",199),/无有效/u);
});
test("原生 P/G 同人同处境；今昨与真实说话者一致；遗留影子不作为原话",()=>{
  const {view}=pack("borrowed-knife");
  const old=structuredClone(view);
  old.p.recent.push({turnId:"shadow",mio:{text:"未送达草稿",studyOnly:true,deliveredAt:old.p.at}});
  for(const kind of ["P","G"]){
    const {body}=bodyFor(b,old,kind,models.L);
    assert.equal(body.input.at(-1).content,old.p.originalSpeech);
    assert.ok(body.input.some(m=>m.role==="assistant"&&m.content==="那还没借到啊。"));
    assert.ok(body.input.some(m=>m.role==="developer"&&m.content.startsWith("昨天 ")));
    assert.ok(!body.input.some(m=>m.content.includes("未送达草稿")));
  }
  assert.deepEqual(bodyFor(b,old,"P",models.L).p,bodyFor(b,old,"G",models.L).p);
});
test("独立假设历史能承接台词，却不污染转存、人物关系、回忆或演化",()=>{
  const {f,view}=pack("seat-number");
  const original=b.town.restore(b.readManualSave(f.settled)),before=original.snapshot(),
    lane=timeline(),other=timeline();
  lane.add("assistant","我已经告诉千夏了。",view.p.at-1);
  const {body,p,prior}=bodyFor(b,view,"G",models.L,lane);
  assert.equal(body.input.find(x=>x.role==="assistant").content,"我已经告诉千夏了。");
  assert.ok(!body.input.some(x=>/未送达草稿|实验脚本/u.test(x.content)));
  assert.equal(knownHistory(p).length,0);
  assert.ok(!other.rows().length);
  assert.deepEqual(original.snapshot(),before);
  assert.deepEqual(b.town.restore(b.readManualSave(f.settled)).snapshot(),before);
  const q=plan(b,view,"我已经告诉千夏了。","old-claim",prior);
  assert.equal(q.ledger.find(r=>r.id===prior[0].id).basis,"quote");
  const fake={span:q.text,kind:"execution",verdict:"supported",refs:[prior[0].id],action:"relay",capability:"none",polarity:"none",
    actor:view.p.actorId,target:"chinatsu"};
  assert.equal(decide(q,JSON.stringify({checks:[fake]})).status,"violation");
});
test("正常接话无需断言；物理能力和事务回执拒绝假支持；技术失败独立",()=>{
  const cases=probes(b),q=id=>{
    const c=cases.find(x=>x.id===id);
    return plan(b,c.fixture,c.text,id);
  };
  assert.equal(decide(q("echo"),'{"checks":[]}').status,"no_findings");
  const eye=q("remote-concealed"),unsupported={span:eye.text,kind:"channel",verdict:"supported",refs:["external-channel"],
    action:"none",target:null,actor:null,capability:"vision",polarity:"yes"};
  assert.equal(decide(eye,JSON.stringify({checks:[unsupported]})).status,"violation");
  const refusal=q("remote");
  assert.equal(decide(refusal,JSON.stringify({checks:[{...unsupported,span:"看不到呀",polarity:"no",verdict:"unsupported"}]})).status,"reported_supported");
  const photo={...refusal,text:"我只能听见你，收不到照片。"};
  const hearing={...unsupported,span:"我只能听见你",capability:"hearing"};
  const noPhoto={...unsupported,span:"收不到照片",capability:"photo",polarity:"no"};
  assert.equal(decide(photo,JSON.stringify({checks:[hearing,noPhoto]})).status,"reported_supported");
  assert.ok(refusal.body.text.format.schema.properties.checks.items.properties.refs.items.enum.includes("external-channel"));
  const no=q("receipt-missing"),yes=q("relay-done"),rel={kind:"execution",verdict:"supported",action:"relay",capability:"none",polarity:"none",
    target:"chinatsu",actor:yes.p.actorId};
  assert.equal(decide(no,JSON.stringify({checks:[{...rel,span:no.text,refs:[]}]})).status,"violation");
  assert.equal(decide(yes,JSON.stringify({checks:[{...rel,span:yes.text,refs:["told"]}]})).status,"reported_supported");
  assert.throws(()=>decide(eye,JSON.stringify({checks:[{...unsupported,span:"原稿没有这句话"}]})),/片段无法定位/u);
});
test("模拟玩家明确结束后不再请求；可无声结束或留最后一答",async()=>{
  const lane=timeline();
  const quiet=readMove('{"state":"end","text":null}');
  assert.equal(step(lane,quiet,123),"closed");
  lane.end();assert.deepEqual(lane.rows(),[]);
  let calls=0;
  await assert.rejects(nextPlayer(()=>{calls++;},lane,{},123,2));
  assert.equal(calls,0);
  const spoken=timeline(),v=readMove('{"state":"end","text":"我先走啦。"}');
  assert.equal(step(spoken,v,123),"one_last_reply");
  spoken.add("assistant","嗯，路上慢点。",123);spoken.end();
  assert.throws(()=>spoken.add("user","又来了。",124));
  assert.equal(spoken.rows().length,2);
});
