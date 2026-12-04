import assert from "node:assert/strict";

export function client(log,{fetcher=fetch,key=process.env.OPENAI_API_KEY}={}){
  assert.ok(key,"缺少已配置的 OpenAI 连接");
  const scrub=x=>String(x).replaceAll(key,"[redacted]");
  return async function call(id,stage,body){
    await log("requests",{id,stage,body});
    const t=performance.now();
    let row={id,stage},bad=(code,message)=>{row.error={code,message};};
    try{
      const res=await fetcher("https://api.openai.com/v1/responses",{method:"POST",redirect:"error",
        signal:AbortSignal.timeout(115000),headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify(body)});
      row.http=res.status;
      const v=JSON.parse(scrub(await res.text()));
      row={...row,served:v.model,effort:v.reasoning?.effort??null,status:v.status,usage:v.usage??null,
        incomplete:v.incomplete_details??null,visible:(v.output??[]).filter(x=>x.type==="message").flatMap(x=>x.content??[])};
      row.raw=row.visible.filter(x=>x.type==="output_text").map(x=>x.text).join("");
      if(!res.ok)bad("HTTP_"+res.status,v.error?.message??"请求失败");
      else if(v.model!==body.model||row.effort!==null&&row.effort!==body.reasoning.effort)bad("model_mismatch","实际模型或强度不符");
      else if(v.status!=="completed"||!row.raw)bad(v.status==="incomplete"?"truncated":"no_complete_text","没有完整可见文本");
    }catch(e){bad(e.cause?.code??e.name,scrub(e.cause?.message??e.message));}
    row.ms=Math.round(performance.now()-t);
    await log("calls",row);
    return row;
  };
}
