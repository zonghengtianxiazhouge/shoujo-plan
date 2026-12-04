import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,join,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {audit,auditVersion,hash} from "./audit.mjs";
import {luna,logAt,readRows,pool} from "./service.mjs";
const [root,path]=process.argv.slice(2),home=fileURLToPath(new URL(".",import.meta.url)),out=resolve(path);
assert.ok(root&&path&&out.startsWith(resolve(home,"local")+sep));
const set=[
  ["main-01",["yesterday-lid.C.1","yesterday-lid.C.2","yesterday-lid.C.3","mic-cover.C.3","rubbed-out.C.1","rubbed-out.C.3"]],
  ["tracks-01",["desk-dispute.C.7","bent-clip.C.8"]]
];
const pending=[];
for(const [dir,ids] of set){
  const source=join(root,dir), rows=await readRows(source,"drafts"), auditRows=await readRows(source,"audits");
  for(const id of ids){
    const row=rows.find(r=>r.id===id), previous=auditRows.find(r=>r.id===id);
    assert.ok(row.candidate.text&&previous?.check);
    pending.push({id,p:row.p,text:row.candidate.text,previous:previous.status});
  }
}
await mkdir(out);
const log=logAt(out),live=luna(log),epoch=randomUUID(),results=[];
await pool(pending,async row=>{
  const check=await audit(live,row.p,row.text,{opportunity:row.id,epoch,receiptVersion:hash(row.p.storeReceipts)});
  const next={...row,check};results.push(next);await log("results",next);
});
const summary=results.map(r=>({id:r.id,initial:r.previous,next:r.check.status,error:r.check.error}));
await writeFile(join(out,"summary.json"),JSON.stringify({auditVersion,summary},null,2)+"\n");
console.log(JSON.stringify(summary));
