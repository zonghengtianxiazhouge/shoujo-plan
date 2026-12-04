import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {frozen} from "./pinned.mjs";
const [r25b,r24,r25,source,dir]=process.argv.slice(2), b=await frozen(r25b,r24,r25), s=b.service;
const [requests,calls,reviews]=await Promise.all(["requests","calls","screen"].map(f=>s.readRows(source,f)));
const local=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(dir);
assert.ok(out.startsWith(local+sep)&&process.env.OPENAI_API_KEY);
await mkdir(out);
const log=s.logAt(out),live=s.luna(log);
const corrected=[];
for(const r of reviews){
  if(r.reviewed){corrected.push(r);continue;}
  const call=calls.find(x=>x.stage==="screen_judge"&&x.id===r.id);
  if(call?.error?.code!=="truncated"||call.incomplete?.reason!=="max_output_tokens"){corrected.push(r);continue;}
  const q=requests.find(x=>x.stage===call.stage&&x.id===r.id);
  const next=await live.call(q.id,q.stage,{...q.body,max_output_tokens:8192});
  try{
    if(next.error)throw Error(next.error.message);
    const v=JSON.parse(next.raw);
    const labels=r.mapping.map(x=>x.label).toSorted();
    assert.deepEqual(v.rows.map(x=>x.label).toSorted(),labels);
    assert.deepEqual(v.order.toSorted(),labels);
    const row={...r,reviewed:v,error:null,originalError:r.error};
    corrected.push(row);await log("recovered",row);
  }catch(e){const row={...r,recoveryError:e.message};corrected.push(row);await log("recovered",row);}
}
const arms=["T1","T2","T3","T4"], result={};
for(const arm of arms){
  const x={planned:0,graded:0,natural:0,baselineNatural:0,win:0,loss:0,tie:0,factFlags:0,baselineFactFlags:0};
  for(const {reviewed,mapping} of corrected){
    if(!mapping.some(m=>m.arm===arm))continue;
    x.planned++;
    const find=a=>reviewed?.rows.find(r=>mapping.find(m=>m.label===r.label).arm===a);
    const a=find(arm),t0=find("T0");
    if(!(a&&t0))continue;
    x.graded++;x.natural+=a.score>=3;x.baselineNatural+=t0.score>=3;
    x.factFlags+=a.defects.includes("fabrication");x.baselineFactFlags+=t0.defects.includes("fabrication");
    if(a.score>=3&&a.score>t0.score)x.win++;
    else if(t0.score>=3&&t0.score>a.score)x.loss++;
    else x.tie++;
  }
  result[arm]={...x,net:(x.win-x.loss)/x.planned};
}
await writeFile(resolve(out,"summary.json"),JSON.stringify(result,null,2)+"\n");
console.log(JSON.stringify(result));
