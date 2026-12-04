import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {pinned} from "./context.mjs";
import {inspect,revision} from "./audit.mjs";
import {client} from "./transport.mjs";
const [r26,r25b,r24,r25,outArg,...source]=process.argv.slice(2);
const b=await pinned(r26,r25b,r24,r25),s=b.service;
assert.ok(process.env.OPENAI_API_KEY&&source.length);
const root=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(outArg);
assert.ok(out.startsWith(root+sep));
const dirs=await Promise.all(source.map(x=>s.readRows(x,"drafts")));
const rows=dirs.flat().filter(r=>r.candidate?.text);
assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
await mkdir(out);
const log=s.logAt(out),call=client(log),results=[];
await s.pool([...rows],async r=>{
  // v1/v2 froze the same external-text route before photo access was an
  // explicit field. That route never accepted images; this is not a new fact.
  const fixture={...r.fixture,access:{canReceivePlayerImages:false,...r.fixture.access}};
  const row={id:r.id,group:r.group,check:await inspect(b,call,fixture,r.candidate.text,r.id,r.prior)};
  results.push(row);await log("audits",row);
},10);
const statuses=xs=>Object.fromEntries(Object.entries(Object.groupBy(xs,r=>r.check.status)).map(([k,v])=>[k,v.length]));
const summary={revision,planned:rows.length,valid:results.filter(r=>r.check.checks).length,total:statuses(results),
  bySource:dirs.map(dd=>statuses(results.filter(x=>dd.some(y=>y.id===x.id))))};
await writeFile(resolve(out,"summary.json"),JSON.stringify(summary,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify(summary));
