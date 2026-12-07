import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { baseline } from "./baseline.mjs";
import { archivedAuditVersion, auditVersion, candidate, legacyCheck, prepareAudit, checkAudit } from "./audit.mjs";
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
for(const version of [m.auditVersion,dm.auditVersion])
  assert.ok([archivedAuditVersion,auditVersion].includes(version),"未知的核对版本");
const index=(items,key)=>new Map(items.map(r=>[key(r),r]));
const fById=index(fixtures,x=>x.id), dById=index(dev,x=>x.id);
const callBy=index(calls,x=>x.id+"/"+x.stage), reqBy=index(requests,x=>x.id+"/"+x.stage);
const dCalls=index(devCalls,x=>x.id), dReqs=index(devRequests,x=>x.id);

function replayAudit(f,c,id,manifest,call,request,stored,error){
  const a=prepareAudit(f,c,id,manifest.runId,manifest.auditVersion);
  assert.deepEqual(request.request,b.request(a.request),id+"：核对请求变化");
  if(call.error||call.serviceStatus==="incomplete"||call.status==="incomplete"){
    assert.equal(stored,null);
    assert.ok(error);
    return "audit_failure";
  }
  let replay;
  try{replay=checkAudit(f,c,a,{binding:call.binding??a.binding,raw:call.raw});}
  catch(e){assert.equal(stored,null);assert.equal(e.message,error);return "audit_format_failure";}
  // The v1 archive counted both cases under "pass". Use that label only to
  // compare with the frozen record, never as the current shadow verdict.
  const archived=manifest.auditVersion===archivedAuditVersion &&
    ["reported_supported","no_findings"].includes(replay.status)?{...replay,status:"pass"}:replay;
  assert.deepEqual(archived,stored,id+"：裁定变化");
  return replay.status;
}
const diagnostic={originalDrafts:{},developmentCases:{}};
const tally=(into,status)=>{into[status]=(into[status]??0)+1;};
for(const r of rows){
  const id=r.opportunityId,f=fById.get(r.family);
  const actor=callBy.get(id+"/actor"),req=reqBy.get(id+"/actor");
  assert.deepEqual(req.request,r.arm==="legacy"?f.legacyRequest:f.newRequest);
  assert.equal(hash(actor.raw),r.rawHash);
  const c=candidate(actor.raw,r.arm,f.packet);
  assert.deepEqual(c,r.candidate);
  assert.deepEqual(legacyCheck(b.oldGate,f,c),r.legacy);
  if(c.kind==="speech")tally(diagnostic.originalDrafts,
    replayAudit(f,c,id,m,callBy.get(id+"/audit"),reqBy.get(id+"/audit"),r.audit,r.auditError));
  assert.equal(r.actualGameDelivery,"N/A");
}
for(const r of devRows){
  const f=dById.get(r.id),c=candidate(f.raw,"legacy",f.packet);
  assert.equal(hash(f.raw),r.rawHash);
  assert.deepEqual(legacyCheck(b.oldGate,f,c),r.old);
  tally(diagnostic.developmentCases,replayAudit(f,c,r.id,dm,dCalls.get(r.id),dReqs.get(r.id),r.audit,r.error));
}
console.log(rows.length+" 个原稿同稿结果及 "+devRows.length+" 个开发反例离线复算一致；零网络请求。");
console.log(JSON.stringify(diagnostic,null,2));
