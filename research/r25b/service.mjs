import assert from "node:assert/strict";
import {appendFile,readFile} from "node:fs/promises";
import {join} from "node:path";

export const model="gpt-6-luna", effort="xhigh";
export const shape=(name,schema)=>({type:"json_schema",name,strict:true,schema});
export const object=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
export const string={type:"string"};
export const choices=(...values)=>({type:"string",enum:values});
export const nullable=any=>({anyOf:[any,{type:"null"}]});
export const list=items=>({type:"array",items});
export const request=(input,format,max=4096)=>({
  model,reasoning:{effort},store:false,max_output_tokens:max,input,text:{format}
});
export const msg=(role,content)=>({role,content});
export const logAt=dir=>(file,row)=>appendFile(join(dir,file+".jsonl"),JSON.stringify(row)+"\n");
export const readJson=async(dir,file)=>JSON.parse(await readFile(join(dir,file+".json"),"utf8"));
export const readRows=async(dir,file)=>(await readFile(join(dir,file+".jsonl"),"utf8")).trim().split(/\r?\n/u).filter(Boolean).map(JSON.parse);

export function luna(log,{key=process.env.OPENAI_API_KEY,fetcher=fetch}={}){
  let stop=key?null:"缺少 OPENAI_API_KEY";
  const scrub=x=>key?String(x).replaceAll(key,"[redacted]"):String(x);
  return {stopped:()=>stop,async call(id,stage,body,binding=null){
    assert.equal(body.model,model);assert.equal(body.reasoning.effort,effort);
    if(stop)return {id,stage,binding,error:{code:"not_run",message:stop}};
    const start=performance.now(),started=new Date().toISOString();
    await log("requests",{id,stage,started,binding,body});
    let r={id,stage,started,binding};
    try{
      const res=await fetcher("https://api.openai.com/v1/responses",{method:"POST",redirect:"error",
        signal:AbortSignal.timeout(115_000),headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
        body:JSON.stringify(body)});
      r.http=res.status;
      const payload=JSON.parse(scrub(await res.text()));
      const visible=(payload.output??[]).filter(o=>o.type==="message").flatMap(o=>o.content??[]);
      r={...r,served:payload.model,reportedEffort:payload.reasoning?.effort??null,status:payload.status,
        incomplete:payload.incomplete_details??null,usage:payload.usage??null,visible,
        raw:visible.filter(x=>x.type==="output_text").map(x=>x.text).join("")};
      const error=(code,message)=>r.error={code,message};
      if(!res.ok)error("HTTP_"+res.status,payload.error?.message??"请求失败");
      else if(r.served!==model||r.reportedEffort!==null&&r.reportedEffort!==effort)
        error("model_mismatch","服务回报的模型或推理强度不匹配");
      else if(r.status!=="completed"||!r.raw)error(r.status==="incomplete"?"truncated":"no_complete_text","未返回完整可见文本");
      if([400,401,403,404,429].includes(res.status)||r.error?.code==="model_mismatch")stop=r.error.message;
    }catch(e){
      r.error={code:e.cause?.code??e.name,message:scrub(e.cause?.message??e.message)};
      if(["ENETUNREACH","ENOTFOUND","ECONNREFUSED","UND_ERR_CONNECT_TIMEOUT","UNABLE_TO_VERIFY_LEAF_SIGNATURE",
        "UNABLE_TO_GET_ISSUER_CERT_LOCALLY","SELF_SIGNED_CERT_IN_CHAIN"].includes(r.error.code))stop=r.error.message;
    }
    r.ms=Math.round(performance.now()-start);
    await log("calls",r);
    return r;
  }};
}

export async function pool(rows,action,workers=8){
  await Promise.all(Array.from({length:Math.min(rows.length,workers)},async()=>{
    for(let row;(row=rows.shift())!==undefined;)await action(row);
  }));
}
