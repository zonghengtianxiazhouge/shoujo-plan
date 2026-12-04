import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { baseline, model, effort, pin } from "./baseline.mjs";
import { auditVersion, candidate, legacyCheck, prepareAudit, checkAudit } from "./audit.mjs";
import { devCases } from "./dev-cases.mjs";
import { hash } from "./knowledge.mjs";

const [mode,root,path]=process.argv.slice(2);
assert.ok(["freeze","live"].includes(mode)&&root&&path,
  "node run-dev.mjs freeze|live <固定 R2.4 工作树> <local 下的开发对照目录>");
const home=fileURLToPath(new URL(".",import.meta.url)),out=resolve(path);
assert.ok(out.startsWith(resolve(home,"local")+sep));
const b=await baseline(root);
const read=async name=>JSON.parse(await readFile(join(out,name+".json"),"utf8"));
const write=(name,row)=>writeFile(join(out,name+".json"),JSON.stringify(row,null,2)+"\n",{flag:"wx"});
const log=(name,row)=>appendFile(join(out,name+".jsonl"),JSON.stringify(row)+"\n");
if(mode==="freeze"){
  const rows=devCases(b);
  assert.equal(rows.length,30);
  await mkdir(out);
  const pack=rows.map(({id,family,f,raw})=>({id,family,raw,packet:f.packet,receiptVersion:f.receiptVersion,
    legacyData:f.legacyData,fixture:f.scene}));
  await write("manifest",{runId:randomUUID(),auditVersion,pin,model,effort,opportunities:rows.length,
    kind:"预标的公开开发反例，不是真人真值，不计入 72 个机会",packHash:hash(pack)});
  await write("cases",pack);
  await write("expected-organizer",Object.fromEntries(rows.map(x=>[x.id,x.expected])));
}else{
  const m=await read("manifest"),rows=await read("cases");
  assert.equal(hash(rows),m.packHash);
  assert.deepEqual([m.auditVersion,m.pin,m.model,m.effort],[auditVersion,pin,model,effort]);
  await writeFile(join(out,"terminal.jsonl"),"",{flag:"wx"});
  // Reuse the repository's fixed Responses adapter, but persist only its
  // visible message output. No reasoning items enter evidence.
  const {client}=await import(pathToFileURL(resolve(root,"research/r23/api.mjs")).href);
  const logger=(name,row)=>name==="calls"?log(name,{...row,
    output:row.output?.filter(x=>x.type==="message"),cost:{amount:null,currency:"USD",reason:"服务未回报金额"}}):log(name,row);
  const service=process.env.OPENAI_API_KEY?client(logger,[]):null;
  async function take(f){
    const c=candidate(f.raw,"legacy",f.packet);
    assert.equal(c.kind,"speech");
    const old=legacyCheck(b.oldGate,f,c),job=prepareAudit(f,c,f.id,m.runId);
    let status="not_run",audit=null,error=service?.blocked()??(service?null:"缺少 OPENAI_API_KEY");
    if(!error){
      try{
        await log("bindings",job.binding);
        const reply=await service.call(f.id,{...job.request,task:"audit",signal:new AbortController().signal});
        try{audit=checkAudit(f,c,job,{binding:job.binding,raw:reply.text});status=audit.status;}
        catch(e){status="audit_format_failure";error=e.message;}
      }catch(e){status="audit_failure";error=e.message;}
    }
    await log("terminal",{id:f.id,family:f.family,packetHash:f.packet.packetHash,rawHash:hash(f.raw),
      candidateHash:hash(c.text),receiptVersion:f.receiptVersion,old,status,audit,error});
    console.log(f.id,status);
  }
  const work=rows.sort((a,b)=>hash(a.id+m.runId).localeCompare(hash(b.id+m.runId)));
  await take(work.shift());
  await Promise.all(Array.from({length:6},async()=>{for(let f;(f=work.shift());)await take(f);}));
  if(service?.blocked()){console.error(service.blocked());process.exitCode=1;}
}
