import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,join,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {audit,auditVersion,hash} from "./audit.mjs";
import {luna,logAt,model,effort,pool,readJson,readRows} from "./service.mjs";
const [archive,outArg]=process.argv.slice(2);
assert.ok(archive&&outArg,"node reaudit.mjs <原复核包> <local 下的新目录>");
const out=resolve(outArg), here=fileURLToPath(new URL(".",import.meta.url));
assert.ok(out.startsWith(resolve(here,"local")+sep));
const origin=join(archive,"organizer");
const [frozen,drafts,dev,oldDev,m,criteria]=await Promise.all([
  readJson(origin,"frozen"),readRows(origin,"same-draft-gates"),readJson(origin,"dev-cases"),readRows(origin,"dev-gates"),
  readJson(origin,"manifest"),readJson(origin,"dev-expected")
]);
assert.deepEqual(m.order.map(x=>x.opportunityId).sort(),drafts.map(x=>x.opportunityId).sort());
assert.equal(hash(frozen),m.fixtureHash);
assert.equal(drafts.length,72);assert.equal(dev.length,30);
const byFamily=new Map(frozen.map(f=>[f.id,f])), oldDevBy=new Map(oldDev.map(r=>[r.id,r]));
const rows=[...drafts.map(r=>({id:r.opportunityId,arm:r.arm,family:r.family,p:byFamily.get(r.family).packet,
  text:r.candidate.text,receiptVersion:r.receiptVersion,previous:r.terminal})),
  ...dev.map(x=>({id:"dev."+x.id,family:x.family,p:x.packet,text:JSON.parse(x.raw).say,
    receiptVersion:x.receiptVersion,expected:criteria[x.id],previous:oldDevBy.get(x.id).status}))];
assert.ok(rows.every(r=>typeof r.text==="string"&&r.text));
const run=randomUUID();
await mkdir(resolve(here,"local"),{recursive:true});
await mkdir(out);
const manifest={archiveRun:m.runId,run,model,effort,auditVersion,opportunities:rows.map(({id,text,arm,previous,family,expected})=>({
  id,arm,family,expected,previous,textHash:hash(text)
}))};
await writeFile(join(out,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
const log=logAt(out), live=luna(log), results=[];
async function take({id,text,p,receiptVersion,...rest}){
  const check=await audit(live,p,text,{opportunity:id,receiptVersion,epoch:run});
  const row={id,text,receiptVersion,...rest,check};
  await log("results",row);results.push(row);
  console.log(id,check.status,check.error?.code??"");
}
const queue=rows.toSorted((a,b)=>hash(a.id+"R25-B-reaudit").localeCompare(hash(b.id+"R25-B-reaudit")));
await take(queue.shift());
await pool(queue,take);
const summarize=rr=>{
  const states=Object.create(null);
  for(const {check} of rr)states[check.status]=(states[check.status]??0)+1;
  const ms=rr.map(r=>r.check.ms).filter(Number.isFinite).sort((a,b)=>a-b);
  return {plan:rr.length,states,valid:rr.filter(r=>r.check.checks).length,latency:{n:ms.length,p50:ms[Math.ceil(ms.length*.5)-1]??null,
    p95:ms[Math.ceil(ms.length*.95)-1]??null}};
};
const report={auditVersion,original:summarize(results.filter(x=>!x.expected)),
  constructed:summarize(results.filter(x=>x.expected)),
  constructedLegal:summarize(results.filter(x=>x.expected==="pass")),
  constructedInvalid:summarize(results.filter(x=>x.expected==="violation"))};
await writeFile(join(out,"summary.json"),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report));
if(live.stopped())process.exitCode=1;
