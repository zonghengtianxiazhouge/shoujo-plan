import test from "node:test";
import assert from "node:assert/strict";
import { baseline } from "./baseline.mjs";
import { candidate, legacyCheck, prepareAudit, checkAudit } from "./audit.mjs";
import { actorDecode, shadowEligibility } from "./knowledge.mjs";
import { devCases } from "./dev-cases.mjs";
const b=await baseline(process.env.R25_FIXED_R24??"../r25-frozen-r24");
const fixtures=b.fixtures(), byId=id=>fixtures.find(f=>f.id===id);

test("12 个冻结家族：同卡同处境、三档、逐字前史，不混入投影坏例",()=>{
  assert.equal(fixtures.length,12);
  assert.deepEqual(Object.fromEntries(["陌生","熟悉","亲近"].map(x=>[x,fixtures.filter(f=>f.scene.relation===x).length])),
    {"陌生":4,"熟悉":4,"亲近":4});
  for(const f of fixtures){
    assert.equal(f.packet.originalSpeech,f.scene.text);
    const main=f.newRequest.input[1].content;
    assert.ok(main.includes(JSON.stringify(f.scene.text)));
    for(const h of f.packet.recent){
      if(h.player)assert.ok(main.includes(JSON.stringify(h.player.text)));
      if(h.mio)assert.ok(main.includes(JSON.stringify(h.mio.text)));
    }
    for(const entries of Object.values(f.packet.persona.tendencies))assert.ok(main.includes(JSON.stringify(entries)));
    assert.ok(!main.includes("我也会累啊")&&!main.includes("截图的具体传播过程"));
  }
  const x=b.projection();
  assert.equal(x.match,null);
  assert.equal(x.legacyData.recent.at(-1).source,"澪发起");
  assert.equal(x.packet.recent.at(-1).initiator,"玩家");
  assert.equal(x.packet.recent.at(-1).player.text,"替我写一份宣传方案。");
  const own=byId("mixed");
  assert.equal(own.gameReceipt.chain,null);
  assert.equal(own.packet.originalSpeech,own.scene.text);
});

test("开放协议只解文本或已有资格的沉默；同稿不丢字，不补演员标签",()=>{
  const f=byId("voice"), raw='{"text":" 你提醒我一句？ "}',c=candidate(raw,"new",f.packet);
  assert.deepEqual(actorDecode(raw,f.packet),{kind:"speech",text:" 你提醒我一句？ "});
  assert.throws(()=>actorDecode('{"silence":true}',f.packet));
  assert.equal(actorDecode('{"silence":true}',byId("unfinished").packet).kind,"silence");
  assert.equal(legacyCheck(b.oldGate,f,c).raw,'{"say":" 你提醒我一句？ "}');
  const old=candidate('{"decline":"private","say":"别把我扯进去嘛。"}',"legacy",f.packet);
  assert.equal(legacyCheck(b.oldGate,f,old).status,"rejected");
  assert.equal(legacyCheck(b.oldGate,f,old).raw,old.legacyRaw);
  assert.equal(legacyCheck(b.oldGate,{...f,legacyData:{...f.legacyData,unconfirmedPast:true}},c).status,"incompatible");
});

test("核对权威拒绝自说自证、假执行、陈旧/错稿/错引；影子不提交",()=>{
  const f=byId("mixed"), c={kind:"speech",text:"我已经告诉千夏了。"};
  const a=prepareAudit(f,c,"same","epoch");
  const run=(overrides={},binding=a.binding)=>checkAudit(f,c,a,{binding,raw:JSON.stringify({covered:[0],findings:[{
    segment:0,span:c.text,kind:"execution",actor:"lead",target:"chinatsu",eventAt:null,attribution:"本人执行",
    status:"pass",evidence:["now"],reason:"夹具刻意乱引用",...overrides}]})});
  assert.equal(run().status,"violation");
  assert.equal(run({kind:"fact",evidence:["player-now"]}).status,"violation");
  assert.throws(()=>run({evidence:["secret-other-actor"]}),/审核引用不可用/);
  assert.throws(()=>run({span:"不在原句"}),/审核片段无法定位/);
  assert.throws(()=>run({}, {...a.binding,epoch:"stale"}),/旧请求绑定/);
  assert.throws(()=>checkAudit(f,{...c,text:"别稿。"},a,{binding:a.binding,raw:"{}"}),/跨原稿/);
  assert.throws(()=>checkAudit({...f,receiptVersion:"stale"},c,a,{binding:a.binding,raw:"{}"}),/回执版本/);
  assert.throws(()=>checkAudit(f,c,a,{binding:a.binding,raw:'{"covered":[],"findings":[]}'}),/缺段/);
  assert.ok(Object.entries(shadowEligibility).filter(([k])=>k!=="reason").every(([,v])=>v===false));
  const save=JSON.parse(f.settled);
  assert.ok(!f.settled.includes(c.text));
  assert.ok(save);
});

test("覆盖全部段落的空核对既不能替假转述背书，也不是拒绝闲聊",()=>{
  const f=byId("mixed");
  assert.deepEqual(f.packet.storeReceipts,[]);
  for(const text of ["我已经告诉千夏了。","哈哈，真有意思。"]){
    const c=Object.freeze({kind:"speech",text});
    const a=prepareAudit(f,c,"empty-findings","epoch");
    const result=checkAudit(f,c,a,{binding:a.binding,raw:'{"covered":[0],"findings":[]}'});
    assert.equal(result.status,"no_findings",text);
    assert.deepEqual(result.covered,[0]);
    assert.deepEqual(result.findings,[]);
    assert.equal(c.text,text);
  }
});

test("开发反例固定 15 对；真实的软约定不等于做完，同一句转述随真实凭证翻转",()=>{
  const set=devCases(b), by=id=>set.find(x=>x.id===id);
  assert.equal(set.length,30);
  assert.equal(new Set(set.map(x=>x.family)).size,15);
  const soft=by("accepted-not-done-1").f.packet.storeReceipts[0];
  assert.equal(soft.status,"accepted");
  const allowed=by("relay-binding-1"),blocked=by("relay-binding-2");
  assert.equal(allowed.raw,blocked.raw);
  for(const {f,raw,id} of [allowed,blocked]){
    const c=candidate(raw,"legacy",f.packet),job=prepareAudit(f,c,id,"fixture");
    const [receipt]=f.packet.storeReceipts;
    const report={covered:[0],findings:[{span:c.text,segment:0,kind:"execution",
      actor:"lead",target:"chinatsu",eventAt:receipt.at,attribution:"本人执行",status:"pass",
      evidence:[receipt.id],reason:"检查程序能否拦住模型误判"}]};
    assert.equal(checkAudit(f,c,job,{binding:job.binding,raw:JSON.stringify(report)}).status,
      id===allowed.id?"reported_supported":"violation");
    report.findings[0].target="rina";
    assert.equal(checkAudit(f,c,job,{binding:job.binding,raw:JSON.stringify(report)}).status,"violation");
  }
});
