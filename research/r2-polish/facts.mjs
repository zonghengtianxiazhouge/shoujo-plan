import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {allowed,load,voice} from "./pin.mjs";
import {classify} from "./quality.mjs";
import {enhance} from "./module.mjs";
import {branch} from "./delivery.mjs";
import {scenes} from "./fixtures.mjs";
import {everydayScenes} from "./everyday.mjs";
import {canonicalReview} from "./review.mjs";
const [archive,dir,...inputs]=process.argv.slice(2),rt=await load(archive),{b}=rt;
const local=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(dir);
assert.ok(out.startsWith(local+sep));
await mkdir(out);
const log=b.service.logAt(out),call=rt.client(log),steps=[];
const controls=await b.service.readRows(resolve(archive,"research/r2-final/local/probes-final"),"audits");
assert.equal(controls.length,22);
const inspect=t=>canonicalReview(rt,call,t);
const never=()=>assert.fail("这个补验不生成润色");
await b.service.pool(controls,async x=>{
  const turn={id:"control/"+x.id,p:x.fixture.p,access:{...voice,...x.fixture.access},prior:[],
    candidate:{kind:"speech",text:x.text}};
  const r=await enhance(turn,{mode:"none",edit:never,review:inspect});
  const row={...r,turn,probe:true,legal:x.legal};
  steps.push(row);await log("facts",row);
},6);
for(const input of inputs){
  const ds=await b.service.readRows(input,"results");
  const job=ds.filter(r=>r.turn?.candidate?.text&&r.selected?.text&&classify(r.turn).route==="REVIEW"&&r.detected?.route!=="REVIEW");
  await b.service.pool(job,async r=>{
    const result=await enhance(r.turn,{mode:"none",edit:never,review:inspect});
    // Single scenes can be replayed from the original freeze; never retro-
    // write earlier turns of an adaptive track to change what its player heard.
    let replay=null;
    if(r.scene){
      const f=b.reference.make([...scenes,...everydayScenes].find(x=>x.id===r.scene));
      replay=branch(rt,f).settle(f.packet.turnId,result.selected);
    }
    const row={...result,turn:r.turn,input,previous:r.actualDelivery,standaloneReplay:replay};
    steps.push(row);await log("facts",row);
  },6);
}
const known=steps.filter(x=>x.probe),more=steps.filter(x=>!x.probe);
const summary={legal:known.filter(x=>x.legal).length,legalPreserved:known.filter(x=>x.legal&&x.selected?.text===x.raw.text).length,
  invalid:known.filter(x=>!x.legal).length,misses:known.filter(x=>!x.legal&&x.selected).map(x=>x.id),controlAudits:known.reduce((a,x)=>a+x.calls.audit,0),
  extraOnOldDraft:more.length,oldDraftWithheld:more.filter(x=>!x.selected).length,
  extraOnSingle:more.filter(x=>x.standaloneReplay).length,additionalSingleWithheld:more.filter(x=>x.standaloneReplay&&!x.selected).length};
await writeFile(resolve(out,"summary.json"),JSON.stringify(summary,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify(summary));
