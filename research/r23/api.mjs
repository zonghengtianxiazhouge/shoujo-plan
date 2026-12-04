export const preset={model:"gpt-6-luna",reasoning:{effort:"xhigh"}};
export const api="https://api.openai.com/v1";
export function requestForApi(req,kinds) {
  const strings={type:"array",items:{type:"string"}};
  const format=req.task==="understand"?{type:"json_schema",name:"heard_speech",strict:true,schema:{
    type:"object",required:["items","scope"],additionalProperties:false,properties:{
      items:{type:"array",items:{type:"object",required:["kind","quote"],additionalProperties:false,
        properties:{kind:{type:"string",enum:kinds},quote:{type:"string"}}}},
      scope:{anyOf:[{type:"string",enum:["personal","past","outside"]},
        {type:"object",required:["personal","past","outside"],additionalProperties:false,
          properties:{personal:strings,past:strings,outside:strings}}]}
    }
  }}:{type:"json_object"};
  return {...preset,store:false,max_output_tokens:4096,input:[
    {role:"developer",content:req.system},{role:"user",content:req.prompt}],text:{format:req.responseFormat??format}};
}

export function client(log,kinds) {
  const key=process.env.OPENAI_API_KEY;
  if(!key)throw Error("本机进程未配置 OPENAI_API_KEY");
  const clean=value=>JSON.parse(JSON.stringify(value).replaceAll(key,"[redacted]"));
  let stopped;
  async function call(id,req) {
    if(stopped)throw Error(stopped);
    const request=requestForApi(req,kinds), started=new Date().toISOString(), begin=performance.now();
    await log("requests",{id,started,request});
    let row;
    try {
      const response=await fetch(api+"/responses",{method:"POST",redirect:"error",
        signal:AbortSignal.any([req.signal,AbortSignal.timeout(110_000)]),
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(request)});
      const packet=clean(await response.json());
      const raw=(packet.output??[]).flatMap(x=>x.type==="message"?x.content:[])
        .filter(x=>x.type==="output_text").map(x=>x.text).join("");
      row={id,task:req.task,started,ms:Math.round(performance.now()-begin),http:response.status,
        requestId:response.headers.get("x-request-id"),responseId:packet.id,served:packet.model,
        reasoning:packet.reasoning,status:packet.status,incomplete:packet.incomplete_details,
        output:packet.output,usage:packet.usage,raw,error:packet.error};
      if([400,401,403,429].includes(response.status))stopped=id+" HTTP "+response.status+": "+packet.error?.message;
      if(response.ok&&(packet.model!==preset.model||packet.reasoning?.effort!==preset.reasoning.effort))
        stopped=id+" 服务回执不是 Luna xhigh";
    } catch(e) {
      row={id,task:req.task,started,error:clean({code:e.cause?.code??e.name,message:e.cause?.message??e.message})};
      if(["UND_ERR_CONNECT_TIMEOUT","ECONNREFUSED","ENETUNREACH"].includes(row.error.code))stopped=id+" "+row.error.code;
    }
    await log("calls",row);
    if(row.http!==200||row.served!==preset.model||row.reasoning?.effort!==preset.reasoning.effort||row.status!=="completed"||!row.raw)
      throw Error(stopped??"未收到指定模型的完整输出："+id);
    return {text:row.raw};
  }
  return {call,blocked:()=>stopped};
}
