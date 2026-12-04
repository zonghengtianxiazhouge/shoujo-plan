import test from "node:test";
import assert from "node:assert/strict";
import {planAudit,checkAudit} from "./audit.mjs";

const packet={at:180,actorId:"lead",timelineId:"r25b",turnId:"t",situation:{活动:"画画"},
  originalSpeech:"我等等就走。",recalled:[{id:"lunch",use:"known",text:"澪今天和千夏吃了午饭",at:90,knownAt:90}],
  storeReceipts:[{id:"r",kind:"relay",target:"chinatsu",actor:"lead",status:"accepted",at:150}],heardAt:180};
function run(text,checks,p=packet){
  const a=planAudit(p,text,{opportunity:"o",epoch:"e",receiptVersion:"1"});
  return checkAudit(p,text,a,{binding:a.binding,raw:JSON.stringify({checks})}).status;
}
test("普通生活与真正事务使用不同的权威依据",()=>{
  const span="今天和千夏吃过午饭。";
  const fact={kind:"fact",span,result:"supported",reason:"同日同人物",refs:["lunch"],transaction:null};
  assert.equal(run(span,[fact]),"reported_supported");
  assert.equal(run(span,[fact],{...packet,recalled:[{...packet.recalled[0],use:"quote"}]}),"violation");
  const said="我已经告诉千夏了。";
  const action={kind:"execution",span:said,reason:"手写模型误判",result:"supported",refs:["r"],
    transaction:{action:"relay",target:"chinatsu",actor:"lead"}};
  assert.equal(run(said,[action]),"violation");
  const done={...packet,storeReceipts:[{...packet.storeReceipts[0],status:"completed"}]};
  assert.equal(run(said,[action],done),"reported_supported");
  assert.equal(run(said,[{...action,transaction:{...action.transaction,action:"offer"}}],done),"violation");
});
test("普通道别可无检查项；同样不能为空报告赋予许可",()=>{
  for(const text of ["嗯，明天见。","我已经告诉千夏了。"])assert.equal(run(text,[]),"no_findings");
});
test("证据只证明说过时，允许准确归因，不授权把引语当亲历",()=>{
  const span="你说你在等。";
  const finding={kind:"attribution",span,result:"supported",reason:"玩家原话",refs:["player-now"],transaction:null};
  assert.equal(run(span,[finding]),"reported_supported");
  assert.equal(run(span,[{...finding,kind:"fact"}]),"violation");
});
test("跨候选、跨版本、未来来源不是有效核对",()=>{
  const a=planAudit(packet,"嗯。",{epoch:"e",opportunity:"o",receiptVersion:"1"});
  assert.throws(()=>checkAudit(packet,"嗯。",a,{binding:{...a.binding,epoch:"old"},raw:'{"checks":[]}'}),/绑定/u);
  assert.throws(()=>checkAudit(packet,"又改口了。",a,{binding:a.binding,raw:'{"checks":[]}'}),/候选/u);
  assert.throws(()=>run("昨天去过那里。",[{span:"昨天去过那里",kind:"fact",result:"supported",refs:["future"],reason:"假定",transaction:null}],
    {...packet,recalled:[{id:"future",use:"known",text:"资料",knownAt:300}]}),/证据不可知/u);
});
