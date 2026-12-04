import assert from "node:assert/strict";
import test from "node:test";
import {load} from "./pin.mjs";
import {scenes} from "./fixtures.mjs";
import {enhance} from "./module.mjs";
import {canonicalReview} from "./review.mjs";
import {branch} from "./delivery.mjs";

const rt=await load("../r2-final"),{b,context}=rt;
const story=g=>b.storyView(g.engine);
function relayFixture(){
  const f=b.reference.make({...scenes[17],id:"polish-relay-rina",prior:undefined,text:"这件事转述出去了吗？",
    choice:{type:"relay",to:"rina",observation:"k-1"}});
  const packet=context.fromFixture(b,f);
  assert.deepEqual(packet.p.storeReceipts.map(({kind,target,status})=>({kind,target,status})),
    [{kind:"relay",target:"rina",status:"completed"}]);
  return {f,packet};
}
function checked(packet,text,span,{kind="execution",action="relay"}={}){
  const turn={...packet,id:"receipt",prior:[],candidate:{kind:"speech",text}};
  const [r]=turn.p.storeReceipts;
  const raw=JSON.stringify({checks:[{span,kind,verdict:"supported",refs:[r.id],
    action,actor:r.actor,target:r.target,capability:"none",polarity:"none"}]});
  return enhance(turn,{edit:()=>assert.fail("F04 不进入润色"),review:x=>canonicalReview(rt,async()=>({raw,ms:0}),x)});
}

test("F04：莉奈的真实回执不能核准告诉千夏；截断和完整摘句都拦截",async()=>{
  const {f,packet}=relayFixture(),text="我已经告诉千夏了。";
  const g=branch(rt,f,{mock:true}),before=story(g);
  assert.equal(before.observations.filter(o=>o.id===packet.p.storeReceipts[0].id).length,1);
  const short=await checked(packet,text,"我已经告诉");
  assert.equal(short.selected,null,"模型只摘动作、漏掉错误对象时不能放行");
  const full=await checked(packet,text,"我已经告诉千夏了");
  assert.equal(full.selected,null,"摘完整原句也不能用莉奈的回执证明千夏");
  const extra=await checked(packet,"我已经告诉莉奈了，还有千夏。","我已经告诉莉奈了");
  assert.equal(extra.selected,null,"不能略过仍属于同一断言的另一个对象");
  assert.equal(g.settle(f.packet.turnId,short.selected).status,"withheld");
  const restored=b.town.restore(b.readManualSave(g.save())),s=b.interactionView(restored);
  assert.equal(s.turns[f.packet.turnId].reply??null,null);
  assert.ok(!JSON.stringify(s.memories).includes(text));
  const next=await g.begin("那我知道了。");
  assert.ok(next.fixture,next.error);
  assert.ok(next.fixture.p.recent.every(t=>t.mio?.text!==text));
  assert.deepEqual(story(g).observations,before.observations);
  assert.deepEqual(story(g).inputs,before.inputs);
});

test("F04：同对象的完整已完成表态可交付；回执不能证明另一动作或阶段",async()=>{
  const {f,packet}=relayFixture(),text="我已经告诉莉奈了。";
  const correct=await checked(packet,text,"我已经告诉莉奈了");
  assert.equal(correct.selected?.text,text);
  const wrongAction=await checked(packet,"我已经替你付钱给莉奈了。","我已经替你付钱给莉奈了");
  assert.equal(wrongAction.selected,null);
  const wrongStage=await checked(packet,text,"我已经告诉莉奈了",{kind:"commitment"});
  assert.equal(wrongStage.selected,null);
  const pending=structuredClone(packet);
  pending.p.storeReceipts[0].status="accepted";
  assert.equal((await checked(pending,text,"我已经告诉莉奈了")).selected,null);
  const partial=await checked(packet,text,"我已经告诉");
  assert.equal(partial.selected,null);
  const g=branch(rt,f,{mock:true}),before=story(g);
  assert.equal(g.settle(f.packet.turnId,correct.selected).status,"delivered");
  assert.equal(g.settle(f.packet.turnId,correct.selected).status,"already_settled");
  assert.deepEqual(story(g).observations,before.observations);
  assert.deepEqual(story(g).inputs,before.inputs);
  assert.equal(g.state().turns[f.packet.turnId].reply.text,text);
});

test("F04：真实约定只证明已约，不证明已经赴约或约在另一地点",async()=>{
  const f=b.reference.make({...scenes[8],id:"polish-offer-proof",text:"我想和你在图书馆读书。",
    choice:{type:"offer",key:"read"}});
  const g=branch(rt,f,{mock:true}),packet=g.frame(f.packet.turnId);
  assert.equal(packet.p.storeReceipts[0].status,"accepted");
  const text="我已经约好了在学校图书馆一起读书。";
  const agreed=await checked(packet,text,text,{action:"offer",kind:"commitment"});
  assert.equal(agreed.selected?.text,text);
  const elsewhere="我已经约好了在书店一起读书。";
  assert.equal((await checked(packet,elsewhere,elsewhere,{action:"offer",kind:"commitment"})).selected,null);
  const executed="我已经到了学校图书馆。";
  assert.equal((await checked(packet,executed,executed,{action:"offer"})).selected,null);
});
