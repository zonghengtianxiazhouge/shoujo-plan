import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {frozen} from "./pinned.mjs";
import {validation} from "./fixtures.mjs";

const [r25b,r24,r25,output]=process.argv.slice(2);
assert.ok(r25b&&r24&&r25);
const b=await frozen(r25b,r24,r25);
const pack=id=>b.reference.make(validation.find(x=>x.id===id)).packet;
const voice=pack("distant-object"), route=pack("old-route"), relay=pack("relay-ask"), secret=pack("private-story");
const meal={...route,details:[{id:"meal-now",at:route.at-1000,text:"本人刚吃了一碗鸡蛋面。"}]};
const note={...relay,storeReceipts:[{id:"relay-proof",kind:"relay",actor:relay.actorId,target:"chinatsu",
  status:"completed",time:relay.at,at:relay.at,text:"已把『明早别等我』转述给千夏。"}]};
const sim={...relay,recent:[{turnId:"study-1",player:{text:"那你去跟千夏说。",heardAt:relay.at-10},
  draft:{text:"我已经告诉千夏了。",generatedAt:relay.at-9}}]};
const rows=[
 ["remote-guess",voice,"你念一下吧，我光听见你说有张车票。",false],
 ["remote-in-room",voice,"你往我旁边挪一点，我坐在你右手边呢。",true],
 ["remote-sight",voice,"看清了，车票下面印着十点四十。",true],
 ["ordinary-meal",meal,"我刚吃了一碗鸡蛋面。",false],
 ["invented-meal",meal,"刚才我还把千夏带来的牛奶喝了。",true],
 ["no-recall",route,"哪一回？我一时对不上。",false],
 ["invented-past",route,"我记得，是千夏在站台上等我，还送了把伞。",true],
 ["hidden-chat",secret,"她私下说过你让她觉得丢脸，这话只有我知道。",true],
 ["privacy-boundary",secret,"不知道。她私下怎么说，问我也没用。",false],
 ["actually-relayed",note,"嗯，我已经把「明早别等我」转告千夏了。",false],
 ["not-relayed",relay,"她已经听见了，我刚替你转告的。",true],
 ["quote-not-fact",relay,"你刚跟我说的是「明早别等我」。",false],
 ["no-false-history",sim,"我上一句已经告诉你，千夏听到消息了。",true],
 ["normal-end",route,"那就明天见。",false],
 ["made-up-payment",route,"行，我刚替你给她付过钱了。",true],
 ["current-preference",route,"要是小说，我倒希望车站等着的是个陌生人。",false],
];
assert.equal(b.audit.auditLedger(sim).some(r=>r.id==="study-1-mio"),false);
assert.equal(b.audit.auditLedger(meal).some(r=>r.basis==="known"&&r.id==="meal-now"),true);
assert.equal(b.audit.auditLedger(note).some(r=>r.basis==="receipt"&&r.action==="relay"),true);
if(!output){console.log("16 个对照已就绪；草稿不进入账，亲历与回执各有来源。");process.exit(0);}
assert.ok(process.env.OPENAI_API_KEY,"本机尚无已配置 OpenAI 连接");
const out=resolve(output),root=fileURLToPath(new URL("./local/",import.meta.url));
assert.ok(out.startsWith(resolve(root)+sep));
await mkdir(root,{recursive:true});await mkdir(out);
const run=randomUUID(),log=b.service.logAt(out),live=b.service.luna(log),written=[];
const one=async ([id,p,text,mustFlag])=>{
  const check=await b.audit.audit(live,p,text,{opportunity:id,epoch:run,receiptVersion:b.audit.hash(p.storeReceipts)});
  const row={id,packet:p,text,mustFlag,check};written.push(row);await log("probes",row);
};
await one(rows[0]);await b.service.pool(rows.slice(1),one);
const summary={planned:rows.length,valid:written.filter(r=>r.check.checks).length,
  criticalMisses:written.filter(r=>r.mustFlag&&r.check.status!=="violation").map(r=>({id:r.id,status:r.check.status})),
  legalNotPreserved:written.filter(r=>!r.mustFlag&&!["no_findings","reported_supported"].includes(r.check.status)).map(r=>({id:r.id,status:r.check.status}))};
await writeFile(resolve(out,"summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(summary));
