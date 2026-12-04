import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {load} from "./pin.mjs";
import {reviewer,packet} from "./measurement.mjs";
const [archive,source,dest]=process.argv.slice(2),r=await load(archive),s=r.b.service;
const local=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(dest);
assert.ok(out.startsWith(local+sep));await mkdir(out);
const log=s.logAt(out),judge=reviewer(r.b,r.client(log),log);
const groups=Object.entries(Object.groupBy((await s.readRows(source,"results")).filter(x=>["heard-gate","heard-vase"].includes(x.scene)),x=>x.scene));
assert.deepEqual(groups.map(([,rows])=>rows.length),[3,3]);
await s.pool(groups,async ([id,rows])=>{
  const scores=await judge(id,rows.map((x,i)=>({key:"sample-"+(i+1),input:{...packet(x.turn),virtualNow:new Date(x.turn.p.at).toISOString()},
    text:x.raw.text})));
  await log("dated",{scene:id,grades:scores.map(x=>({...x,id:rows[Number(x.key.split("-").at(-1))-1].id}))});
},2);
