import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {load} from "./pin.mjs";
import {enhance} from "./module.mjs";
import {canonicalReview} from "./review.mjs";
const [archive,output,history,facts]=process.argv.slice(2),rt=await load(archive),s=rt.b.service;
const local=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(output);
assert.ok(out.startsWith(local+sep));
await mkdir(out);
const log=s.logAt(out), transport=rt.client(log);
const [hr,fr]=await Promise.all([s.readRows(history,"results"),s.readRows(facts,"facts")]);
const checked=[];
for(const r of hr.filter(x=>x.polished&&x.detected.route==="POLISH")){
  const replay=await enhance(r.turn,{edit:async()=>({raw:r.polished}),review:()=>assert.fail()});
  const row={old:r,selected:replay.selected,reason:replay.reason};
  checked.push(row);await log("edits",row);
}
const legal=fr.filter(x=>x.probe&&x.legal&&!x.selected&&x.detected.route==="REVIEW");
const re=[];
await s.pool([...legal],async old=>{
  const r=await enhance(old.turn,{mode:"none",edit:()=>assert.fail(),review:t=>canonicalReview(rt,transport,t)});
  re.push({...r,oldId:old.id,turn:old.turn});await log("legal",re.at(-1));
},3);
const summary={historicalEdits:checked.length,nowAccepted:checked.filter(r=>r.selected?.text!==r.old.raw.text).length,legalTried:legal.length,
  legalRecovered:re.filter(r=>r.selected).length,legalIds:re.map(r=>r.id)};
await writeFile(resolve(out,"summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(summary));
