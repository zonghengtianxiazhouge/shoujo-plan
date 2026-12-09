import test from "node:test";
import assert from "node:assert/strict";
import {pins} from "./pins.mjs";
import {game} from "./game.mjs";
import {inspectLife} from "./life.mjs";
import {actorRequest,pairedHistory,authorView,viewPersona} from "./actor.mjs";
import {auditLedger} from "./audit.mjs";

const b=await pins(process.env.R25B_R24??"../r25-frozen-r24",process.env.R25B_R25??"../r25-reconstruction");
const raw=(x,binding)=>({raw:JSON.stringify(x),binding,ms:5});
const port={async call(id,stage,request,binding){
  if(stage==="understand")return raw({items:[],scope:"personal"});
  if(stage==="actor")return request.input[0].content.startsWith("你是朝仓澪。\n")?
    raw({text:"我已经告诉千夏了。"}):raw({say:"嗯，先做你的事吧。",refs:[]});
  if(stage==="audit")return raw({checks:[{span:"我已经告诉千夏了。",kind:"execution",result:"unsupported",
    refs:[],reason:"没有给这个人的真实转述凭证",transaction:{action:"relay",actor:"lead",target:"chinatsu"}}]},binding);
  if(stage==="repair")return raw({text:"我还在这儿呢。"});
  if(stage==="recheck")return raw({checks:[]},binding);
}};
test("原生历史按各自角色原字发送，作者视图不改结构或有效人格",()=>{
  const f=b.reference.make({id:"timeline-test",trust:82,ease:53,offset:1450,text:"你记得吗？",
    prior:["你看那把伞，是黄色的。","黄色，我记住了。"]});
  const card=b.cardAt(b.town.restore(b.readManualSave(f.settled))), p=f.packet;
  const req=actorRequest(p,{card});
  const last=req.input.slice(-4);
  assert.deepEqual(last.map(m=>m.role),["developer","user","assistant","user"]);
  assert.match(last[0].content,/昨天/u);
  assert.equal(last[1].content,"你看那把伞，是黄色的。");
  assert.equal(last[2].content,"黄色，我记住了。");
  assert.equal(last[3].content,f.scene.text);
  const original=viewPersona(p.persona,card);
  const experiment=viewPersona(p.persona,card,{author:true});
  assert.deepEqual(experiment.tendencies.language.map(x=>x.description),Object.values(authorView));
  const reverted=experiment.tendencies.language.map(({description,...x},i)=>({...x,description:original.tendencies.language[i].description}));
  assert.deepEqual(reverted,original.tendencies.language);
  assert.deepEqual(p.persona,original);
});
test("实际小镇 A 能送达；C 保持只读，违规只重写一次，不入记忆",async()=>{
  const g=game(b,port,{mock:true});
  const a=await g.play("我把外套放这儿。",{arm:"A"});
  assert.equal(a.status,"delivered",a.error);
  assert.equal(a.actualText,"嗯，先做你的事吧。");
  const c=await g.play("我先把这一页写完。",{arm:"C"});
  assert.equal(c.status,"shadow_only",c.error);
  assert.equal(c.actualText,null);
  assert.equal(c.shadow.status,"violation");
  assert.equal(c.repair.check.status,"no_findings");
  const truth=b.interactionView(g.engine());
  assert.equal(truth.turns[c.id].reply,null);
  assert.ok(!truth.memories.lead.some(x=>x.source==="reply"&&x.original===c.id));
  assert.equal(truth.turns[c.id].receipt.chain,null);
});
test("两轮 C：空核对的假转述可留作研究草稿，不能作为澪说过的证据",async()=>{
  const fake="我已经告诉千夏了。", claim="我刚才说过，我已经告诉千夏了。";
  let calls=0,actorInput,auditInput;
  const g=game(b,{async call(id,stage,request,binding){
    if(stage==="understand")return raw({items:[],scope:"personal"});
    if(stage==="actor"){
      if(++calls===1)return raw({text:fake});
      actorInput=request.input;
      return raw({text:claim});
    }
    if(stage==="audit"){
      if(calls===1)return raw({checks:[]},binding);
      auditInput=JSON.parse(request.input[1].content);
      return raw({checks:[{span:claim,kind:"attribution",result:"supported",refs:["r25b-1-mio"],
        reason:"试图给未送达草稿引用原话编号",transaction:null}]},binding);
    }
    throw Error("不应改写格式错误的核对");
  }},{mock:true});
  const first=await g.play("今天怎么样？",{arm:"C"});
  const second=await g.play("你刚才说了什么？",{arm:"C"});
  assert.equal(first.actualText,null);assert.equal(first.shadow.status,"no_findings");
  assert.equal(second.actualText,null);
  assert.ok(actorInput.some(m=>m.role==="developer"&&m.content.includes("未送达")&&m.content.includes(fake)));
  assert.ok(!actorInput.some(m=>m.role==="assistant"&&m.content===fake));
  assert.ok(!auditInput.本人可知资料.some(e=>e.id==="r25b-1-mio"||e.data===fake));
  assert.equal(second.shadow.status,"format_failure");
});

test("两轮 A→C：已送达的 A 原话仍可归因引用",async()=>{
  const delivered="嗯，先做你的事吧。";
  let phase=0,actorInput,auditInput;
  const g=game(b,{async call(id,stage,request,binding){
    if(stage==="understand")return raw({items:[],scope:"personal"});
    if(stage==="actor"){
      if(++phase===1)return raw({say:delivered,refs:[]});
      actorInput=request.input;
      return raw({text:"我刚才说过，先做你的事吧。"});
    }
    auditInput=JSON.parse(request.input[1].content);
    return raw({checks:[{span:"我刚才说过，先做你的事吧。",kind:"attribution",result:"supported",
      refs:["r25b-1-mio"],reason:"确有已送达原话",transaction:null}]},binding);
  }},{mock:true});
  const a=await g.play("我得继续写稿。",{arm:"A"});
  const c=await g.play("你刚才怎么说的？",{arm:"C"});
  assert.equal(a.actualText,delivered);assert.equal(c.actualText,null);
  assert.ok(actorInput.some(m=>m.role==="assistant"&&m.content===delivered));
  assert.ok(auditInput.本人可知资料.some(e=>e.id==="r25b-1-mio"&&e.basis==="quote"&&e.data===delivered));
  assert.equal(c.shadow.status,"reported_supported");
});
test("新轨迹和带旧标记的记录都只把候选带进研究续写",()=>{
  const old="旧版影子候选", fresh="新版同轨候选";
  const p={at:1000,recent:[
    {turnId:"old",player:{text:"真实玩家原话",heardAt:800},mio:{text:old,deliveredAt:800,studyOnly:true}},
    {turnId:"fresh",studyOnly:true,player:{text:"研究脚本",heardAt:900},draft:{text:fresh,generatedAt:900}}
  ]};
  const messages=pairedHistory(p);
  assert.ok(messages.some(x=>x.role==="developer"&&x.content.includes("同轨实验脚本")));
  for(const text of [old,fresh]){
    assert.ok(messages.some(x=>x.role==="developer"&&x.content.includes("未送达")&&x.content.includes(text)));
    assert.ok(!messages.some(x=>x.role==="assistant"&&x.content===text));
  }
  assert.deepEqual(auditLedger(p).filter(e=>e.basis==="quote"&&e.id!=="player-now").map(e=>e.id),["old-player"]);
});
test("真实约定仍结算一次；记录细节随事件发生，手动存读档不倒填",async()=>{
  const g=game(b,port,{mock:true});
  const before=g.exportSave();
  const a=await g.play("我邀请你一起看书。",{arm:"C",choice:{type:"offer",key:"read"}});
  assert.equal(a.status,"shadow_only",a.error);
  assert.ok(a.receipt.chain);
  const facts=b.storyView(g.engine()).facts.filter(f=>f.chain===a.receipt.chain&&f.kind==="accept");
  assert.equal(facts.length,1);
  assert.equal(a.p.storeReceipts[0].status,"accepted");
  assert.equal(a.p.storeReceipts[0].place,"学校图书馆");
  g.advance(1440);
  const seen=inspectLife(g.engine());
  const notes=g.engine().snapshot().journal;
  assert.ok(seen.rows.length);
  for(const d of seen.rows)assert.ok(notes.some(x=>x.id==="life.action"&&x.atMs===d.at&&x.payload.serial===d.serial));
  const save=g.exportSave();
  g.restore(save);
  assert.deepEqual(inspectLife(g.engine()),seen);
  assert.equal(b.storyView(g.engine()).facts.filter(f=>f.chain===a.receipt.chain&&f.kind==="accept").length,1);
  g.restore(before);
  assert.equal(b.storyView(g.engine()).facts.filter(f=>f.chain===a.receipt.chain).length,0);
});
