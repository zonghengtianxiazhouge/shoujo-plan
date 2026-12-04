const ids=(xs)=>[...new Set(xs.filter(x=>typeof x==="string"&&x.length))];
const either=xs=>xs.length?{anyOf:[{type:"string",enum:xs},{type:"null"}]}:{type:"null"};

// Actor and target are stable IDs from the same snapshot. This changes
// the response protocol, not the underlying world authority.
export function canonicalReview(rt,call,t){
  const f={p:t.p,access:t.access};
  return rt.audit.inspect(rt.b,async(id,stage,body)=>{
    const p=structuredClone(body);
    const fields=p.text.format.schema.properties.checks.items.properties;
    fields.actor=either(ids([t.p.actorId,...t.p.storeReceipts.map(r=>r.actor)]));
    fields.target=either(ids(t.p.storeReceipts.map(r=>r.target)));
    p.input.splice(1,0,{role:"developer",content:"事务 actor 和 target 只填原回执的规范编号。演员说「我」指当前角色编号。只在对象确实与回执相同才引用并填其对象编号；不同或未知填 null。不要把别人的回执拿来证明此句。"});
    return call(id,stage,p);
  },f,t.candidate.text,t.id,(t.prior??[]).filter(r=>!r.studyOnly));
}
