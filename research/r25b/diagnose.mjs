import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {join,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {pins} from "./pins.mjs";
import {audit,auditVersion} from "./audit.mjs";
import {registeredReceipts} from "./game.mjs";
import {luna,logAt,readJson,model,effort} from "./service.mjs";
const [r24,r25,archive,path]=process.argv.slice(2);
assert.ok(r24&&r25&&archive&&path);
const out=resolve(path),home=fileURLToPath(new URL(".",import.meta.url));
assert.ok(out.startsWith(resolve(home,"local")+sep));
const b=await pins(r24,r25);
const cases=await readJson(join(archive,"organizer"),"dev-cases");
const ids=["mixed-assertion-1","mixed-assertion-2","accepted-not-done-1","accepted-not-done-2","relay-binding-1","relay-binding-2"];
await mkdir(out);
const log=logAt(out),live=luna(log),epoch=randomUUID(),results=[];
for(const id of ids){
  const k=cases.find(x=>x.id===id), text=JSON.parse(k.raw).say;
  let p=k.packet,receiptVersion=k.receiptVersion,source="原知情包";
  if(id.startsWith("accepted-not-done")){
    const f=b.reference.make(k.fixture,{paired:false}), e=b.town.restore(b.readManualSave(f.settled));
    const turn=b.interactionView(e).turns.current;
    assert.equal(f.receiptVersion,receiptVersion);
    const receipts=registeredReceipts(b.storyView(e),turn,k.packet.at,b.town.config.life.places);
    assert.equal(receipts[0].id,k.packet.storeReceipts[0].id);
    p={...p,storeReceipts:receipts};source="从同一固定软约定读取原来缺失的地点与时间";
  }
  const check=await audit(live,p,text,{opportunity:id,epoch,receiptVersion});
  const row={id,text,p,source,check};results.push(row);
  await log("results",row);
}
await writeFile(join(out,"summary.json"),JSON.stringify({model,effort,auditVersion,
  results:results.map(r=>({id:r.id,source:r.source,status:r.check.status,ms:r.check.ms,error:r.check.error}))},null,2));
console.log(JSON.stringify(results.map(r=>({id:r.id,status:r.check.status}))));
