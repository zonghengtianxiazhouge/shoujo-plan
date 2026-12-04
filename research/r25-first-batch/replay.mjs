import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { baseline } from "./baseline.mjs";
import { candidate, legacyCheck, prepareAudit, checkAudit } from "./audit.mjs";
import { hash } from "./knowledge.mjs";

const [root,zipExtract]=process.argv.slice(2);
assert.ok(root&&zipExtract,"node replay.mjs <固定 R2.4 工作树> <已解压的复核包>");
const dir=join(zipExtract,"organizer");
const json=async name=>JSON.parse(await readFile(join(dir,name+".json"),"utf8"));
const list=async name=>(await readFile(join(dir,name+".jsonl"),"utf8")).trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);
const b=await baseline(root);
const [m,fixtures,rows,calls,requests,dm,dev,devRows,devCalls,devRequests]=await Promise.all([
  json("manifest"),json("frozen"),list("same-draft-gates"),list("visible-calls"),list("requests"),json("dev-manifest"),
  json("dev-cases"),list("dev-gates"),list("dev-visible-calls"),list("dev-requests"),
]);
assert.equal(hash(fixtures),m.fixtureHash);
assert.equal(hash(dev),dm.packHash);
assert.deepEqual(rows.map(r=>r.opportunityId).sort(),m.order.map(r=>r.opportunityId).sort());
assert.deepEqual(devRows.map(r=>r.id).sort(),dev.map(r=>r.id).sort());
const index=(items,key)=>new Map(items.map(r=>[key(r),r]));
const fById=index(fixtures,x=>x.id), dById=index(dev,x=>x.id);
const callBy=index(calls,x=>x.id+"/"+x.stage), reqBy=index(requests,x=>x.id+"/"+x.stage);
const dCalls=index(devCalls,x=>x.id), dReqs=index(devRequests,x=>x.id);

function replayAudit(f,c,id,epoch,call,request,stored,error){
  const a=prepareAudit(f,c,id,epoch);
  assert.deepEqual(request.request,b.request(a.request),id+"：核对请求变化");
  if(call.error||call.serviceStatus==="incomplete"||call.status==="incomplete"){
    assert.equal(stored,null);
    assert.ok(error);
    return;
  }
  let replay;
  try{replay=checkAudit(f,c,a,{binding:call.binding??a.binding,raw:call.raw});}
  catch(e){assert.equal(stored,null);assert.equal(e.message,error);return;}
  assert.deepEqual(replay,stored,id+"：裁定变化");
}
for(const r of rows){
  const id=r.opportunityId,f=fById.get(r.family);
  const actor=callBy.get(id+"/actor"),req=reqBy.get(id+"/actor");
  assert.deepEqual(req.request,r.arm==="legacy"?f.legacyRequest:f.newRequest);
  assert.equal(hash(actor.raw),r.rawHash);
  const c=candidate(actor.raw,r.arm,f.packet);
  assert.deepEqual(c,r.candidate);
  assert.deepEqual(legacyCheck(b.oldGate,f,c),r.legacy);
  if(c.kind==="speech")replayAudit(f,c,id,m.runId,callBy.get(id+"/audit"),reqBy.get(id+"/audit"),r.audit,r.auditError);
  assert.equal(r.actualGameDelivery,"N/A");
}
for(const r of devRows){
  const f=dById.get(r.id),c=candidate(f.raw,"legacy",f.packet);
  assert.equal(hash(f.raw),r.rawHash);
  assert.deepEqual(legacyCheck(b.oldGate,f,c),r.old);
  replayAudit(f,c,r.id,dm.runId,dCalls.get(r.id),dReqs.get(r.id),r.audit,r.error);
}
console.log(rows.length+" 个原稿同稿结果及 "+devRows.length+" 个开发反例离线复算一致；零网络请求。");
