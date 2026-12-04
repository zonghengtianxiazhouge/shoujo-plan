import test from "node:test";
import assert from "node:assert/strict";
import {pins} from "./pins.mjs";
import {game} from "./game.mjs";
import {inspectLife} from "./life.mjs";
import {actorRequest,authorView,viewPersona} from "./actor.mjs";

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
