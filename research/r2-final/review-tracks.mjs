import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {pinned,models,msg} from "./context.mjs";
import {client} from "./transport.mjs";
const [r26,r25b,r24,r25,src,outArg]=process.argv.slice(2),b=await pinned(r26,r25b,r24,r25);
const root=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(outArg);
assert.ok(out.startsWith(root+sep)&&process.env.OPENAI_API_KEY);
const [drafts,players]=await Promise.all(["drafts","players"].map(n=>b.service.readRows(src,n)));
const core=Object.groupBy(players,x=>x.id.slice(0,-2));
await mkdir(out);
const log=b.service.logAt(out),call=client(log);
await b.service.pool(Object.entries(core),async ([id,rows])=>{
  const sides=[...new Set(rows.map(r=>r.id))].toSorted((a,z)=>b.audit.hash(id+a).localeCompare(b.audit.hash(id+z)));
  assert.equal(sides.length,2);
  const mapping=sides.map((side,i)=>({side,label:i+1}));
  const contexts=mapping.map(({side,label})=>({label,对话:rows.filter(r=>r.id===side).map(r=>({轮:r.turn,
    来话:r.move.text??null,玩家是否结束:r.move.state==="end",澪:drafts.find(d=>d.id===side+"."+r.turn)?.candidate?.text??null}))}));
  const {model,effort}=models.L;
  const result=await call(id,"tracks_review",{model,reasoning:{effort},store:false,max_output_tokens:8192,input:[
    msg("system","匿名评读同一开场的两段对话。有分叉就不要逐句硬配。逐段分开评澪与玩家：给澪每个可用原稿0到4分、全段语气观察和原句证据；给玩家单列是否提早关场、机械复述、重复选择、能否按上一句改变与自然结束。没有角色原稿也标出。事实另列疑点，不据此打自然分。"),
    msg("user",JSON.stringify(contexts))]});
  await log("tracks-review",{id,mapping,raw:result.raw??null,error:result.error??null});
},3);
