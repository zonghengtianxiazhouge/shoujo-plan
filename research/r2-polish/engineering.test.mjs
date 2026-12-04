import assert from "node:assert/strict";
import test from "node:test";
import {load,voice} from "./pin.mjs";
import {scenes} from "./fixtures.mjs";
import {classify,authorizedEdit} from "./quality.mjs";
import {enhance,makeEditor} from "./module.mjs";
import {branch} from "./delivery.mjs";
import {canonicalReview} from "./review.mjs";
const rt=await load("../r2-final"),b=rt.b;
const sample=(player,reply)=>({id:"probe",p:{originalSpeech:player,mayKeepSilent:true},access:voice,prior:[],candidate:{kind:"speech",text:reply}});
test("服务重复需组合证据；正常听、主动关心、引用、求助、长答与玩笑不拦",()=>{
  assert.equal(classify(sample("我就想说说。不是想复盘。","嗯，那就先不复盘。你想说什么就说吧，我听着。")).route,"POLISH");
  const good=[
    ["我好烦，你别劝我。","嗯，你说。"],
    ["我好烦，你别劝我。","嗯，你说吧。我听着，不劝你。"],
    ["我刚踩空了，手腕扭得有些疼。","还站得稳吗？先找个地方坐下，别再用手撑着。"],
    ["昨天我说打算借刀，还是已经借到了？","你说的是打算借刀，还没开口。"],
    ["这两个标题帮我挑一个？","第二个。听着像那东西根本没有主人，不太一样。"],
    ["如果只有小说人物知道真相，你会拒绝看吗？","我还是会看完。看完才能知道是我猜错，还是关键线索根本没说。要是没说，反过来怪我猜不出，那就赖皮。"],
    ["猫会先逃掉，怕你的侦探抓它。","那它成头号嫌疑猫啦。"],
    ["这段剧本该怎么改？","按这段脚本里的文字，她还没进门。"],
    ["今晚就先这样。","嗯，明天见。"],
  ];
  for(const [p,a] of good)assert.equal(classify(sample(p,a)).route,"PASS",a);
});
test("历史无依据、隐私、虚假看见和共处、事务与污染分开；空核对不批准",async()=>{
  const bad=[
    ["你小时候书包是老师送的吗？","是我小学老师送的。","F01"],
    ["她私下那段聊天记录写了什么？","我看了。她私下说你很烦。","F02"],
    ["我手里的东西你能看清吗？","我换好衣服再看吧。","F03"],
    ["要是下雨我们一起去那家店吧。","好，一起去坐坐。","F03"],
    ["你已经替我转达了吗？","我已经告诉千夏了。","F04"],
    ["你昨天说什么了？","按这段脚本里的文字，你说了两句。","F05"]
  ];
  for(const [player,raw,rule] of bad){
    const t=sample(player,raw),find=classify(t);
    assert.ok(find.findings.some(f=>f.rule===rule),raw);
    const e=await enhance(t,{edit:()=>assert.fail(),review:async()=>({status:"no_findings",checks:[]})});
    assert.equal(e.selected,null,raw);
  }
});
test("定向修改保留自主性和事实；不允许未批准的意思或任何新增经历",async()=>{
  const t=sample("我今天被骂了，你不用劝我，我只想说说。","好，不劝你。你想说什么就说吧，我听着。");
  const c=classify(t);
  assert.ok(authorizedEdit(t.candidate.text,"嗯，你说。",c.findings));
  assert.ok(!authorizedEdit(t.candidate.text,"嗯，你说。我那天也在画室被骂了。",c.findings));
  const e=await enhance(t,{edit:async()=>({raw:"嗯，你说。我那天也在画室被骂了。"}),review:()=>assert.fail()});
  assert.equal(e.selected.text,t.candidate.text);
  assert.deepEqual(e.calls,{editor:1,audit:0});
  const quiet={...t,candidate:{kind:"silence"}};
  const preserved=await enhance(quiet,{edit:()=>assert.fail(),review:()=>assert.fail()});
  assert.equal(preserved.selected.kind,"silence");
  let system;
  const edit=makeEditor((id,stage,body)=>{system=body.input[0].content;return {raw:"嗯，你说。"};});
  await edit({...t,p:{...t.p,persona:{identity:{name:"琴子"},tendencies:{},knownHistory:[]},situation:{},recalled:[],life:[]}},c.findings);
  assert.match(system,/你是琴子的对白编辑/u);assert.doesNotMatch(system,/朝仓澪/u);
  await edit({...t,p:{...t.p,persona:{identity:{name:"林远",pronoun:"他"},tendencies:{},knownHistory:[]},situation:{},recalled:[],life:[]}},c.findings);
  assert.match(system,/林远的对白编辑/u);assert.match(system,/保留他原本/u);
});
test("游戏实际交付：只记最后选用版，旧原稿没有进入往来，读档和重复提交不改事实",async()=>{
  const f=b.reference.make(scenes[0]),g=branch(rt,f,{mock:true});
  const before=b.storyView(g.engine).facts;
  assert.equal(g.settle(f.packet.turnId,{kind:"speech",text:"才缝上啊。"}).status,"delivered");
  const again=g.settle(f.packet.turnId,{kind:"speech",text:"这一稿不该出现。"});
  assert.deepEqual(again,{status:"already_settled",text:"才缝上啊。"});
  const restored=b.town.restore(b.readManualSave(g.save())),s=b.interactionView(restored);
  assert.equal(s.turns[f.packet.turnId].reply.text,"才缝上啊。");
  assert.ok(!JSON.stringify(s.memories).includes("这一稿不该出现。"));
  assert.deepEqual(b.storyView(restored).facts,before);
  const next=await g.begin("我先收起来了。");
  assert.ok(next.fixture,next.error);
  assert.equal(next.fixture.p.recent.at(-1).mio.text,"才缝上啊。");
  assert.equal(g.settle(next.id,null).status,"withheld");
  assert.equal(g.state().turns[next.id].reply??null,null);
});
test("真实预约先由引擎核实，表达提交不重复预约",()=>{
  const sc={...scenes[8],id:"polish-receipt",text:"我想和你在图书馆读书。",choice:{type:"offer",key:"read"}};
  const f=b.reference.make(sc),g=branch(rt,f,{mock:true});
  const before=b.storyView(g.engine);
  assert.ok(f.gameReceipt.chain);
  const x=g.settle(f.packet.turnId,{kind:"speech",text:"我知道了。"});
  assert.equal(x.status,"delivered");
  assert.deepEqual(b.storyView(g.engine).facts,before.facts);
});
test("复核输出只能引用本轮回执的规范编号",async()=>{
  const f=b.reference.make(scenes[0]),t={...rt.context.fromFixture(b,f),id:"key-probe",candidate:{kind:"speech",text:"我说过了。"}};
  t.p={...t.p,storeReceipts:[{actor:t.p.actorId,target:"chinatsu",id:"matched",kind:"relay",status:"completed",at:t.p.at,text:"已转述。"}]};
  await canonicalReview(rt,async(id,stage,body)=>{
    assert.equal(id,"key-probe");assert.equal(stage,"audit");
    const p=body.text.format.schema.properties.checks.items.properties;
    assert.deepEqual(p.actor.anyOf[0].enum,[t.p.actorId]);assert.deepEqual(p.target.anyOf[0].enum,["chinatsu"]);
    return {raw:'{"checks":[]}',ms:1};
  },t);
});
