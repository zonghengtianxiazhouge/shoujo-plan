import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { baseline, effort, model, pin } from "./baseline.mjs";
import { candidate, legacyCheck, prepareAudit, checkAudit, auditVersion } from "./audit.mjs";
import { hash, revision, shadowEligibility } from "./knowledge.mjs";
import { seed } from "./fixtures.mjs";

const home=fileURLToPath(new URL(".",import.meta.url));
const [mode,root,path]=process.argv.slice(2);
assert.ok(["freeze","live"].includes(mode)&&root&&path,
  "node run.mjs freeze|live <固定 R2.4 工作树> <本研究 local 下的批次目录>");
const out=resolve(path);
assert.ok(out.startsWith(resolve(home,"local")+sep),"真实记录只进入被 Git 忽略的 local 目录");
const frozen=await baseline(root);
const json=(file,obj)=>writeFile(join(out,file+".json"),JSON.stringify(obj,null,2)+"\n",{flag:"wx"});
const read=async file=>JSON.parse(await readFile(join(out,file+".json"),"utf8"));
const append=(file,obj)=>appendFile(join(out,file+".jsonl"),JSON.stringify(obj)+"\n");
const shuffle=list=>[...list].sort((a,b)=>hash(seed+":"+a.opportunityId).localeCompare(hash(seed+":"+b.opportunityId)));
const versioned=["fixtures.mjs","baseline.mjs","knowledge.mjs","audit.mjs","run.mjs"];
const sources=Object.fromEntries(await Promise.all(versioned.map(async n=>[n,hash(await readFile(join(home,n),"utf8"))])));
const noDelivery={actualGameDelivery:"N/A",playerFirstVisibleMs:"N/A",savedReplyHash:"N/A",qualification:shadowEligibility};

if(mode==="freeze"){
  const conditions=frozen.fixtures();
  assert.equal(new Set(conditions.map(f=>f.id)).size,12);
  const order=shuffle(conditions.flatMap(f=>["legacy","new"].flatMap(arm=>[1,2,3].map(rep=>({
    opportunityId:[f.id,arm,rep].join("."),family:f.id,arm,rep,packetHash:f.packet.packetHash,
    receiptVersion:f.receiptVersion,snapshotHash:f.snapshotHash,
  })))));
  const branchCommit=execFileSync("git",["-C",home,"rev-parse","HEAD"],{encoding:"utf8"}).trim();
  await mkdir(resolve(home,"local"),{recursive:true});
  await mkdir(out);
  const manifest={branchCommit,sources,baselineCommit:pin,designCommit:"18185a590834abf0f20e2e7495a915edb59a11a9",
    authorCommit:"3ea7335952c5cbdd56f64b2b02df4af3210ace46",node:process.version,revision,auditVersion,seed,
    model,effort,order,fixtureHash:hash(conditions),runId:randomUUID(),armBudget:5,actorAndAuditDeadlineMs:240_000,
    design:"12 公开开发家族 x 2 组 x 3 独立原稿。固定手写理解回执；两端冻结后不按生成结果排除。",
    measures:{originals:"全部预定机会",semantic:"判真值时须独立真人；协议不兼容单列",
      delivery:"N/A",practicalEffect:"只用于探索方向，不预设上线门槛"},
    exposed:["#63 公开材料和探针、旧版公开语料归开发；未使用独立留出","冻结前移除 old-cropped-history，仅为投影回归"],
    priorFixturePolicy:"前史的玩家和澪原句由开发夹具经原引擎提交，不是这批模型样本。",
    conditions:conditions.map(f=>({id:f.id,scene:f.scene,match:f.match}))};
  await json("manifest",manifest);
  await json("frozen",conditions);
  const x=frozen.projection();
  await json("projection-regression",{old:x.legacyData.recent,new:x.packet.recent,excludedFromMatched:true});
  console.log("冻结 12 家族 / 72 个原稿机会",manifest.runId);
}else{
  const manifest=await read("manifest");
  assert.deepEqual(manifest.sources,sources,"采样实现不同于冻结版本");
  const conditions=await read("frozen");
  assert.equal(hash(conditions),manifest.fixtureHash);
  const fixtures=new Map(conditions.map(f=>[f.id,f]));
  await writeFile(join(out,"terminal.jsonl"),"",{flag:"wx"});
  const key=process.env.OPENAI_API_KEY;
  let stopped=key?null:"missing_OPENAI_API_KEY";
  const scrub=text=>key?String(text).replaceAll(key,"[redacted]"):String(text);
  async function invoke(id,stage,request,binding,deadline){
    assert.ok(request.model===model && request.reasoning.effort===effort);
    const started=new Date().toISOString(), now=performance.now();
    await append("requests",{id,stage,started,binding,request});
    let row={id,stage,started,binding};
    try{
      const res=await fetch("https://api.openai.com/v1/responses",{method:"POST",redirect:"error",
        signal:AbortSignal.timeout(Math.max(1,Math.min(110_000,deadline-Date.now()))),
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(request)});
      row.http=res.status;row.requestId=res.headers.get("x-request-id");
      const received=scrub(await res.text());
      let body;
      try{body=JSON.parse(received);}catch{}
      if(!body)row.unparsedVisibleResponse=received;
      else {
        const output=(body.output??[]).filter(x=>x.type==="message")
          .map(({id,role,status,content})=>({id,role,status,content}));
        const raw=output.flatMap(x=>x.content??[]).filter(x=>x.type==="output_text").map(x=>x.text).join("");
        row={...row,responseId:body.id,served:body.model,reportedEffort:body.reasoning?.effort??null,
          effortStatus:body.reasoning?.effort===undefined?"requested_not_echoed":"echoed",serviceStatus:body.status,
          incomplete:body.incomplete_details,usage:body.usage,output,raw,serviceError:body.error};
      }
      if(!res.ok)row.error={code:"HTTP_"+res.status,message:body?.error?.message??"HTTP 请求失败"};
      else if(row.served!==model||(row.reportedEffort!==null&&row.reportedEffort!==effort))
        row.error={code:"model_mismatch",message:"服务回报的模型或推理强度不匹配"};
      else if(row.serviceStatus!=="completed"||!row.raw)
        row.error={code:row.serviceStatus==="incomplete"?"truncated":"no_complete_text",message:"未取得完整文本"};
      if([400,401,403,404,429].includes(res.status)||row.error?.code==="model_mismatch")
        stopped=row.error.code+": "+row.error.message;
    }catch(error){
      row.error={code:error.cause?.code??error.name,message:scrub(error.cause?.message??error.message)};
      if(["UND_ERR_CONNECT_TIMEOUT","ECONNREFUSED","ENETUNREACH","ENOTFOUND","UNABLE_TO_VERIFY_LEAF_SIGNATURE",
        "UNABLE_TO_GET_ISSUER_CERT_LOCALLY","SELF_SIGNED_CERT_IN_CHAIN"].includes(row.error.code))
        stopped=row.error.code+": "+row.error.message;
    }
    row.ms=Math.round(performance.now()-now);
    row.cost={currency:"USD",amount:null,reason:"服务未提供本次计费金额，保留实际 token 用量"};
    await append("calls",row);
    return row;
  }
  async function parallel(items,action) {
    // Use the first actual opportunity as the connectivity check; no extra samples.
    if(items.length)await action(items[0]);
    const work=items.slice(1);
    await Promise.all(Array.from({length:Math.min(8,work.length)},async()=>{
      for(let o;(o=work.shift());)await action(o);
    }));
  }
  await parallel(manifest.order,async o=>{
      const f=fixtures.get(o.family),deadline=Date.now()+manifest.actorAndAuditDeadlineMs;
      const call=stopped?null:await invoke(o.opportunityId,"actor",o.arm==="legacy"?f.legacyRequest:f.newRequest,o,deadline);
      const c=call&&!call.error?candidate(call.raw,o.arm,f.packet):null;
      const legacy=c?legacyCheck(frozen.oldGate,f,c):null;
      const status=!call?"not_run":call.error?"actor_failure":(c.error||c.formatError)?"format_failure":c.kind;
      const actor={...o,deadline,actorStatus:status,actorMs:call?.ms??null,rawHash:call?.raw?hash(call.raw):null,
        candidate:c,legacy,reason:call?.error??(!call?stopped:c?.error??c?.formatError??null)};
      await append("actor-results",actor);
      console.log(o.opportunityId,status,call?.error?.message??"");
      let audit=null,auditMs=null,reason=null,terminal=actor.actorStatus;
      if(c?.kind==="speech"){
        if(stopped){terminal="audit_not_run";reason=stopped;}
        else if(Date.now()>=deadline){terminal="audit_expired";reason="超过该机会共同墙钟截止";}
        else{
          const a=prepareAudit(f,c,o.opportunityId,manifest.runId);
          const req=frozen.request(a.request);
          const call=await invoke(o.opportunityId,"audit",req,a.binding,deadline);
          auditMs=call.ms;
          if(call.error){terminal="audit_failure";reason=call.error;}
          else try{
            audit=checkAudit(f,c,a,{binding:call.binding,raw:call.raw});
            terminal=c.formatError?"format_failure":audit.status;
          }catch(e){terminal="audit_format_failure";reason=e.message;}
        }
      }else if(c?.kind==="silence"&&legacy?.status!=="pass"&&o.arm==="legacy")terminal="format_failure";
      await append("terminal",{...actor,terminal,audit,auditMs,auditError:reason,repair:"not_run",finalCandidate:null,
        requestMs:actor.actorMs===null&&auditMs===null?null:(actor.actorMs??0)+(auditMs??0),...noDelivery});
      console.log(o.opportunityId,terminal);
  });
  if(stopped){console.error(stopped);process.exitCode=1;}
}
