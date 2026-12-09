import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {load,allowed} from "./pin.mjs";
const [archive,output,...sources]=process.argv.slice(2),r=await load(archive),s=r.b.service;
const local=resolve(fileURLToPath(new URL("./local/",import.meta.url))),out=resolve(output);
assert.ok(out.startsWith(local+sep));
await mkdir(out);
const log=s.logAt(out),call=r.client(log),work=[];
for(const source of sources){
  const [calls,requests,ratings]=await Promise.all(["calls","requests","ratings"].map(f=>s.readRows(source,f)));
  for(const x of ratings.filter(x=>!x.scores)){
    const prior=calls.find(a=>a.stage==="blind_review"&&a.id===x.id);
    if(!prior?.error||!["truncated","UND_ERR_SOCKET","ECONNRESET"].includes(prior.error.code))continue;
    const a=requests.find(a=>a.stage==="blind_review"&&a.id===x.id);
    work.push({source,x,prior,a});
  }
}
await s.pool(work,async({source,x,prior,a})=>{
  const id=source.split(/[\\/]/u).at(-1)+"/"+x.id;
  assert.equal(a.body.model,allowed.model);assert.equal(a.body.reasoning.effort,allowed.effort);
  const response=await call(id,"blind_review",prior.error.code==="truncated"?{...a.body,max_output_tokens:12288}:a.body);
  let scores=null,error=response.error;
  if(!error)try{
    scores=JSON.parse(response.raw).rows;
    assert.deepEqual(scores.map(r=>r.key).sort(),x.keys.toSorted());
  }catch(ex){scores=null;error={code:"bad_review",message:ex.message};}
  await log("ratings",{id:x.id,source:source.split(/[\\/]/u).at(-1),scores,error,originalError:prior.error});
},4);
