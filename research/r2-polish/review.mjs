import {receiptForClaim} from "./receipt-claim.mjs";

const ids=(xs)=>[...new Set(xs.filter(x=>typeof x==="string"&&x.length))];
const either=xs=>xs.length?{anyOf:[{type:"string",enum:xs},{type:"null"}]}:{type:"null"};

// Actor and target are stable IDs from the same snapshot. This changes
// the response protocol, not the underlying world authority.
export async function canonicalReview(rt,call,t){
  const f={p:t.p,access:t.access};
  const report=await rt.audit.inspect(rt.b,async(id,stage,body)=>{
    const p=structuredClone(body);
    const fields=p.text.format.schema.properties.checks.items.properties;
    fields.actor=either(ids([t.p.actorId,...t.p.storeReceipts.map(r=>r.actor)]));
    fields.target=either(ids(t.p.storeReceipts.map(r=>r.target)));
    p.input.splice(1,0,{role:"developer",content:"事务 span 要引用原稿完整断言，包括动作、对象和完成状态，不截断为动词。actor 和 target 只填原回执的规范编号；演员说「我」指当前角色。对象不同或未知填 null。"});
    return call(id,stage,p);
  },f,t.candidate.text,t.id,(t.prior??[]).filter(r=>!r.studyOnly));
  if(report.status!=="reported_supported")return report;
  const checks=report.checks.map(c=>{
    if(c.kind!=="commitment"&&c.kind!=="execution")return c;
    const receipt=receiptForClaim(rt.b.town,t.p,c);
    return receipt?{...c,receiptBinding:receipt.id}:
      {...c,verdict:"uncertain",note:"无法从原句确认与回执相符的动作、对象和完成阶段"};
  });
  return {...report,checks,status:checks.some(c=>c.verdict==="uncertain")?"uncertain":report.status};
}
