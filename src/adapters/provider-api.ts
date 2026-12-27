import { diagnosticFinish } from "./model-finish-status.ts";
import hearingFormat from "../../desktop/host-voice-hearing.cjs";
import reviewFormat from "../../desktop/host-voice-review.cjs";
import type { ModelWireTrace } from "../model/diagnostics.ts";
import type { ModelCredential } from "./model-profile.ts";
import type { TaskResult } from "../model/tasks.ts";
import type { HistoryMessage } from "../model/history-messages.ts";
import type { ModelCapacity } from "../model/context-budget.ts";
import { desktopBridge, desktopDocument, desktopModelResponse } from "./desktop-client.ts";
import { playerRelayOrigin } from "./player-relay.ts";

export const protocols = ["chat", "responses", "anthropic"] as const;
export type ModelProtocol = typeof protocols[number];
export const efforts = ["default","none","minimal","low","medium","high","xhigh","max"] as const;
export type ModelEffort = typeof efforts[number];
export type ProviderConnection = { outputLimit?:number; explicitCache?:boolean; protocol: ModelProtocol; baseURL: string; effort?: ModelEffort };
export const providerPresets = {
  deepseek: { label:"DeepSeek", protocol:"chat", baseURL:"https://api.deepseek.com", model:"deepseek-flash" },
  openai: { label:"OpenAI", protocol:"responses", baseURL:"https://api.openai.com/v1", model:"" },
  anthropic: { label:"Anthropic / Claude", protocol:"anthropic", baseURL:"https://api.anthropic.com/v1", model:"" },
  kimi: { label:"Kimi / 月之暗面", protocol:"chat", baseURL:"https://api.moonshot.cn/v1", model:"" },
  glm: { label:"GLM / 智谱", protocol:"chat", baseURL:"https://open.bigmodel.cn/api/paas/v4", model:"" },
  qwen: { label:"通义千问 / 百炼（北京）", protocol:"chat", baseURL:"https://dashscope.aliyuncs.com/compatible-mode/v1", model:"" },
  gemini: { label:"Google Gemini", protocol:"chat", baseURL:"https://generativelanguage.googleapis.com/v1beta/openai", model:"" },
  openrouter: { label:"OpenRouter", protocol:"chat", baseURL:"https://openrouter.ai/api/v1", model:"" },
  siliconflow: { label:"硅基流动", protocol:"chat", baseURL:"https://api.siliconflow.cn/v1", model:"" },
  ark: { label:"火山方舟", protocol:"chat", baseURL:"https://ark.cn-beijing.volces.com/api/v3", model:"" },
  ollama: { label:"Ollama（本机）", protocol:"chat", baseURL:"http://127.0.0.1:11434/v1", model:"" },
  lmstudio: { label:"LM Studio（本机）", protocol:"chat", baseURL:"http://127.0.0.1:1234/v1", model:"" },
} as const;
export const protocolLabels:Record<ModelProtocol,string> = { chat:"OpenAI Chat Completions", responses:"OpenAI Responses", anthropic:"Anthropic Messages" };

function endpoint(config:ProviderConnection, suffix:string) {
  let base: URL;
  try { base = new URL(config.baseURL.trim()); } catch { throw new Error("请输入完整的 API 基础地址"); }
  if (!protocols.includes(config.protocol) || base.username || base.password || base.search || base.hash ||
      !(base.protocol==="https:" || base.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(base.hostname))) {
    throw new Error("API 地址须使用 HTTPS，或使用 HTTP 本机地址；不要包含凭证、查询参数或锚点");
  }
  base.pathname=base.pathname.replace(/\/+$/,"").replace(/\/(?:chat\/completions|responses|messages|models)$/,"");
  if (!base.pathname.replace(/\//g,"") && (config.protocol==="anthropic" || base.hostname==="api.openai.com")) base.pathname="/v1";
  base.pathname=base.pathname.replace(/\/+$/,"")+"/"+suffix;
  return base;
}
function modelID(model: string) {
  if (!/^[a-z\d][a-z\d._:/@+\-]{0,191}$/i.test(model)) throw new Error("模型 ID 格式无效");
  return model;
}
function completionEndpoint(config:ProviderConnection) {
  return endpoint(config,config.protocol==="chat"?"chat/completions":config.protocol==="responses"?"responses":"messages");
}
function reasoningSettings(config:ProviderConnection,url:URL,model:string):Record<string,unknown> {
  const e=config.effort??"default";
  if(!efforts.includes(e))throw new Error("思考等级无效");
  if(e==="default")return {};
  const host=url.hostname;
  if(host==="api.deepseek.com"){
    if(!["none","low","high","max"].includes(e))throw new Error("DeepSeek 支持 default、low、high 和 max");
    if(config.protocol==="responses")return {reasoning:{effort:e}};
    const thinking={type:e==="none"?"disabled":"enabled"};
    if(e==="none")return {thinking};
    return config.protocol==="anthropic"?{thinking,output_config:{effort:e}}:{thinking,reasoning_effort:e};
  }
  const id=model.replace(/^models\//i,"");
  if(host==="generativelanguage.googleapis.com" && /^gemini-[34](?:[.-]|$)/i.test(id) && e==="none")
    throw new Error("Gemini 3 / 4 不能关闭思考，请选择支持的等级或服务默认");
  const localOllama=["localhost","127.0.0.1","[::1]"].includes(host)&&url.port==="11434";
  if(localOllama && /(?:^|\/)gpt-oss(?:[:-]|$)/i.test(id) && !["low","medium","high"].includes(e))
    throw new Error("Ollama 的 GPT-OSS 只支持 low、medium、high，不能关闭思考或使用其他等级");
  if(config.protocol==="anthropic"){
    if(e==="minimal")throw new Error("Anthropic Messages 不支持极低档；可使用默认或低档");
    return e==="none"?{thinking:{type:"disabled"}}:{thinking:{type:"adaptive"},output_config:{effort:e}};
  }
  if(host==="api.openai.com"&&e==="max")throw new Error("OpenAI 不支持 max，请选择 xhigh 或其他等级");
  if(config.protocol==="responses")return {reasoning:{effort:e}};
  if(host==="api.moonshot.cn"||host==="open.bigmodel.cn"||host==="ark.cn-beijing.volces.com"||host==="api.siliconflow.cn"||host==="dashscope.aliyuncs.com"){
    if(e!=="none"&&e!=="high")throw new Error("此服务商预设可选 default 或 high");
    const enabled=e==="high";
    return host==="dashscope.aliyuncs.com"||host==="api.siliconflow.cn"?{enable_thinking:enabled}:{thinking:{type:enabled?"enabled":"disabled"}};
  }
  if(host==="openrouter.ai")return {reasoning:{effort:e}};
  return {reasoning_effort:e};
}
export function validateProviderEffort(config:ProviderConnection,model:string) {
  modelID(model);
  reasoningSettings(config,completionEndpoint(config),model);
}
// Both editors use the same local rules as the wire. While the address or ID is
// incomplete, keep the provider default rather than guessing at supported levels.
export function providerEfforts(config:ProviderConnection,model:string):ModelEffort[]{
  return efforts.filter(effort=>{
    if(effort==="default")return true;
    try{validateProviderEffort({...config,effort},model);return true;}
    catch{return false;}
  });
}
async function readBounded(res:Response, limit:number) {
  const r=res.body?.getReader();
  if(!r) throw new Error("服务没有返回数据");
  const d=new TextDecoder();let size=0,s="";
  try {
    for(;;){
      const x=await r.read();
      if(x.done)return JSON.parse(s+d.decode());
      size+=x.value.byteLength;
      if(size>limit){void r.cancel().catch(()=>{});throw new Error("服务数据过大");}
      s+=d.decode(x.value,{stream:true});
    }
  } finally { r.releaseLock(); }
}
export function validateProviderKey(key:string){
  if (key && /[^\x21-\x7e]/.test(key)) throw new Error("API Key 含无效字符");
}
function auth(protocol:ModelProtocol,key:string) {
  validateProviderKey(key);
  const h:Record<string,string>={};
  if(protocol==="anthropic") {
    if(key) h["x-api-key"]=key;
    h["anthropic-version"]="2023-06-01";
    if(typeof window!=="undefined") h["anthropic-dangerous-direct-browser-access"]="true";
  } else if(key) h.Authorization="Bearer "+key;
  return h;
}
function browserRelay(url:URL) {
  const origin=playerRelayOrigin();
  if(!origin)return url;
  const local=new URL("/model/provider",origin);local.searchParams.set("target",url.href);return local;
}
async function request(url:URL,protocol:ModelProtocol,key:ModelCredential,body?:string,signal?:AbortSignal,transport:typeof fetch=fetch,
  record?:(u:TaskResult["usage"])=>void) {
  const headers=auth(protocol,typeof key==="string"?key:"");
  if(body!==undefined)headers["Content-Type"]="application/json";
  const deadline=AbortSignal.timeout(45_000), abort=signal?AbortSignal.any([signal,deadline]):deadline;
  const init:RequestInit={method:body===undefined?"GET":"POST",headers,credentials:"omit",redirect:"error",cache:"no-store",
    referrerPolicy:"no-referrer",signal:abort,...(body===undefined?{}:{body})};
  let res:Response;
  try {
    const desktop=desktopBridge();
    if(desktop)res=await desktopModelResponse(desktop,protocol,url,key,init.body as string|undefined,abort);
    else {
      if(typeof key!=="string")throw new Error("已记住的模型设置只能在 Windows 桌面版中使用");
      res=await transport(browserRelay(url),init);
    }
  } catch {
    throw new Error(abort.aborted?"模型请求已取消或超时":desktopDocument()?"无法连接桌面模型服务：请检查地址和网络":"无法连接服务：检查地址、网络和浏览器跨域权限");
  }
  if(!res.ok){
    if(record&&body!==undefined){
      const error=await readBounded(res,256*1024).catch(()=>undefined);
      record(reportedUsage(protocol,error?.usage));
    }else void res.body?.cancel().catch(()=>{});
    if(res.status===403&&res.headers.get("X-Shoujo-Relay")==="not-configured")
      throw new Error("本机转发未允许此自定义地址；请配置 SHOUJO_MODEL_BASES 或直接打开 HTML");
    throw new Error(`服务 HTTP ${res.status}`);
  }
  try { return await readBounded(res,body===undefined?1024*1024:256*1024); }
  catch { throw new Error(abort.aborted?"模型请求已取消或超时":"服务返回了无效、过大或截断的数据"); }
}

export async function discoverProviderModels(config:ProviderConnection,key:ModelCredential,signal?:AbortSignal,transport:typeof fetch=fetch) {
  const url=endpoint(config,"models"), list=new Set<string>(), seen=new Set<string>();
  if(config.protocol==="anthropic") url.searchParams.set("limit","100");
  for(let i=0;i<10;i++){
    const reply=await request(url,config.protocol,key,undefined,signal,transport);
    const entries=reply?.data;
    if(!Array.isArray(entries))throw new Error("该地址未返回标准模型列表，可以手动填写模型 ID");
    for(const entry of entries){
      if(typeof entry?.id!=="string")continue;
      try { list.add(modelID(entry.id)); } catch { /* Ignore IDs unusable by this connection. */ }
    }
    if(config.protocol!=="anthropic" || reply.has_more!==true)break;
    const after=reply.last_id??entries.at(-1)?.id;
    if(typeof after!=="string" || !after || after.length>192 || seen.has(after))throw new Error("服务模型列表的分页无效");
    if(i===9)throw new Error("服务的模型列表过长，请手动填写模型 ID");
    seen.add(after);url.searchParams.set("after_id",after);
  }
  return [...list].sort((a,b)=>a.localeCompare(b));
}
// Ordinary town connections measure their own requests without acquiring
// permission to call the provider's catalogue in the background.
export function localCapacity(config:ProviderConnection,model:string):ModelCapacity {
  modelID(model);
  const url=endpoint(config,"models");
  // The provider does not report these fields in /models. Only use the public
  // specification for its exact official Responses model, never for relays.
  // https://developers.openai.com/api/docs/models/gpt-6.2-sol (2026-12-15)
  // https://developers.openai.com/api/docs/models/gpt-6.3-astra (2026-12-15)
  if(config.protocol==="responses" && url.origin==="https://api.openai.com" && url.pathname==="/v1/models" &&
      (model==="gpt-6.2-sol"||model==="gpt-6.3-astra"))
    return {source:`openai_published_${model}`,contextTokens:1_050_000,maxInputTokens:922_000,maxOutputTokens:128_000};
  return {source:"metadata_missing",contextTokens:null,maxOutputTokens:null};
}
export async function providerCapacity(config:ProviderConnection,model:string,key:ModelCredential,signal?:AbortSignal,
  transport:typeof fetch=fetch):Promise<ModelCapacity> {
  const published=localCapacity(config,model);
  if(published.contextTokens!==null)return published;
  const url=endpoint(config,"models");
  const unknown=(source:"metadata_unsupported"|"metadata_unavailable"|"metadata_missing"):ModelCapacity=>
    ({source,contextTokens:null,maxOutputTokens:null});
  const deepseek=config.protocol==="chat" && url.origin==="https://api.deepseek.com" && url.pathname==="/models";
  const router=config.protocol==="chat" && url.origin==="https://openrouter.ai" && url.pathname==="/api/v1/models";
  if(!deepseek && !router) return unknown("metadata_unsupported");
  let data:unknown;
  try {
    const reply=await request(url,config.protocol,key,undefined,signal,transport);
    data=reply?.data;
  } catch { return unknown("metadata_unavailable"); }
  const matches=Array.isArray(data)?data.filter(row=>row?.id===model):[];
  if(matches.length!==1) return unknown("metadata_missing");
  const limit=(v:unknown):number|null=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0?v:null;
  const meta=matches[0];
  const reported=limit(deepseek?meta.context_window:meta.context_length);
  if(reported===null) return unknown("metadata_missing");
  const routed=deepseek?null:limit(meta.top_provider?.context_length);
  return {source:deepseek?"deepseek_models":"openrouter_models",contextTokens:routed===null?reported:Math.min(reported,routed),
    maxOutputTokens:limit(deepseek?meta.max_output_tokens:meta.top_provider?.max_completion_tokens)};
}

// Official Responses supports explicit text breakpoints on these routes.
// End before the changing world. The preceding user boundary stays in the
// next request for lookup even as a new exchange is appended.
function block(text:string){return [{type:"input_text",text,prompt_cache_breakpoint:{mode:"explicit"}}];}
function voiceInput(system:string,history:readonly HistoryMessage[],prompt:string){
  const breaks=new Set(history.flatMap((m,i)=>m.role==="user"?[i]:[]).slice(-2));
  return [{role:"developer",content:block(system)},
    ...history.map((m,i)=>breaks.has(i)?{role:m.role,content:block(m.content)}:m),
    {role:"user",content:prompt}];
}

export function structuredHearing(config:ProviderConnection,model:string){
  return (model==="gpt-6-luna"||model==="gpt-6.1-terra")&&config.protocol==="responses"&&
    completionEndpoint(config).href==="https://api.openai.com/v1/responses";
}
export function structuredReview(config:ProviderConnection,model:string){
  return (model==="gpt-6.2-sol"||model==="gpt-6.3-astra")&&config.protocol==="responses"&&
    completionEndpoint(config).href==="https://api.openai.com/v1/responses";
}
export type VoiceWire=boolean|"hearing"|"review";
// This is also the size estimate used before fitting dialogue; changing the
// provider envelope or output floor changes both the fitter and the actual wire.
export function providerPayload(config:ProviderConnection,model:string,system:string,prompt:string,maxOutput:number,
  history:readonly HistoryMessage[]=[],voicePrefix:VoiceWire=false) {
  modelID(model);
  const p=config.protocol, url=completionEndpoint(config);
  const messages=[...history,{role:"user",content:prompt}];
  const reasoning=reasoningSettings(config,url,model);
  if(config.effort && !["default","none"].includes(config.effort))maxOutput=Math.max(maxOutput,config.effort==="high"||config.effort==="xhigh"||config.effort==="max"?4096:2048);
  if(url.hostname==="api.deepseek.com"&&(!config.effort||config.effort==="default"))maxOutput=Math.max(maxOutput,4096);
  if(p==="responses")maxOutput=Math.max(config.effort==="none"?64:1024,maxOutput);
  if(config.outputLimit!==undefined)maxOutput=config.outputLimit;
  if(voicePrefix==="hearing"&&(!structuredHearing(config,model)||history.length))throw Error("本次连接不支持受限的声音理解");
  if(voicePrefix==="review"&&(!structuredReview(config,model)||history.length))throw Error("本次连接不支持受限的私人回顾");
  // A changing top-level schema invalidates the prefix even when the persona
  // is marked. Bind today's references *after* that block, without history.
  const scopedFormat=voicePrefix==="review"?reviewFormat:
    voicePrefix==="hearing"&&model==="gpt-6.1-terra"?hearingFormat:null;
  const cached=config.explicitCache===false?null:scopedFormat?[{role:"developer",content:block(system)},
    {type:"configuration_update",text:scopedFormat(prompt)},{role:"user",content:prompt}]:
    voicePrefix===true&&p==="responses"&&url.href==="https://api.openai.com/v1/responses"&&
      (model==="gpt-6.2-sol"||model==="gpt-6.3-astra")?voiceInput(system,history,prompt):null;
  const body=cached?{model,input:cached,prompt_cache_options:{mode:"explicit"},
      max_output_tokens:maxOutput,store:false}:
    p==="responses"? {model,instructions:system,input:history.length?messages:prompt,max_output_tokens:maxOutput,store:false} :
    p==="anthropic"? {model,system,messages,max_tokens:maxOutput} :
    {model,messages:[{role:"system",content:system},...messages],stream:false,
      ...(url.hostname==="api.openai.com"?{max_completion_tokens:maxOutput}:{max_tokens:maxOutput})};
  const text=!cached&&scopedFormat?scopedFormat(prompt):voicePrefix==="hearing"&&!scopedFormat?hearingFormat(prompt):undefined;
  return {url,body:{...body,...reasoning,...text?{text}:{}},outputTokens:maxOutput};
}

export async function providerCompletion(config:ProviderConnection,model:string,key:ModelCredential,system:string,prompt:string,maxOutput:number,
  signal?:AbortSignal,transport:typeof fetch=fetch,history:readonly HistoryMessage[]=[],diagnostic?:ModelWireTrace,voicePrefix:VoiceWire=false,record?:(u:TaskResult["usage"])=>void):Promise<TaskResult> {
  const {url,body}=providerPayload(config,model,system,prompt,maxOutput,history,voicePrefix),p=config.protocol;
  const wire=JSON.stringify(body);
  diagnostic?.request(protocolLabels[p],wire,url.origin);
  const data=await request(url,p,key,wire,signal,transport,record);
  const usage=reportedUsage(p,data?.usage);
  record?.(usage);
  let content:unknown;
  if(p==="chat"){
    const c=data?.choices?.[0];
    if(diagnostic)diagnostic.response({finish:diagnosticFinish(p,c?.finish_reason),
      ...(typeof c?.message?.content==="string"?{text:c.message.content}:{}),
      ...(typeof c?.message?.content!=="string"&&typeof c?.message?.refusal==="string"?{text:c.message.refusal}:{})});
    if(c?.finish_reason!=="stop" || c.message?.tool_calls?.length || c.message?.refusal) throw new Error("模型未返回完整文本");
    content=c.message?.content;
  } else if(p==="anthropic") {
    if(diagnostic)diagnostic.response({finish:diagnosticFinish(p,data?.stop_reason),
      parts:Array.isArray(data?.content)?data.content.flatMap((b:{type?:string;text?:unknown}|null)=>b?.type==="text"&&typeof b.text==="string"?[b.text]:[]):[]});
    if(!["end_turn","stop_sequence"].includes(data?.stop_reason) || !Array.isArray(data.content) ||
      data.content.some((b: {type?:string})=>b?.type==="tool_use"))throw new Error("模型未返回完整文本");
    content=data.content.filter((b:{type?:string})=>b?.type==="text").map((b:{text?:string})=>b.text).join("");
  } else {
    if(diagnostic){
      const output=Array.isArray(data?.output)?data.output:[];
      const parts=output.flatMap((b:{type?:string;role?:string;content?:unknown}|null)=>b?.type==="message"&&b.role==="assistant"&&Array.isArray(b.content)?b.content:[])
        .flatMap((b:{type?:string;text?:unknown;refusal?:unknown}|null)=>b?.type==="output_text"&&typeof b.text==="string"?[b.text]:
          b?.type==="refusal"&&typeof b.refusal==="string"?[b.refusal]:[]);
      diagnostic.response({finish:diagnosticFinish(p,data?.status),parts});
    }
    if(data?.status!=="completed" || !Array.isArray(data.output))throw new Error("模型未返回完整文本");
    const blocks=data.output.flatMap((b:{type?:string;role?:string;content?:unknown})=>b?.type==="message"&&b.role==="assistant"&&Array.isArray(b.content)?b.content:[]);
    if(blocks.some((b:{type?:string})=>b?.type==="refusal"))throw new Error("模型未返回完整文本");
    content=blocks.filter((b:{type?:string})=>b?.type==="output_text").map((b:{text?:string})=>b.text).join("");
  }
  if(typeof content!=="string" || !content.trim() || content.length>16_384)throw new Error("模型返回的文本无效或过长");

  const fenced=/^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(content);
  return {text:fenced?.[1]??content,...(usage?{usage}:{})};
}

export function reportedUsage(p:ModelProtocol,data:Record<string,unknown>|undefined):TaskResult["usage"]{
  if(!data)return;
  const input=p==="chat"?data.prompt_tokens:data.input_tokens,output=p==="chat"?data.completion_tokens:data.output_tokens;
  const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
  if(!count(input)||!count(output))return;
  if(p==="anthropic"){
    const r=data.cache_read_input_tokens??undefined,w=data.cache_creation_input_tokens??undefined;
    if(r!==undefined&&!count(r)||w!==undefined&&!count(w))return;
    const total=input+(r??0)+(w??0);
    if(!count(total))return;
    return {input:total,output,...r!==undefined?{cacheRead:r}:{},...w!==undefined?{cacheWrite:w}:{}};
  }
  const cache=observedCache(data,input);
  return {input,output,...(cache.cacheRead??0)+(cache.cacheWrite??0)<=input?cache:{}};
}

export function observedCache(usage:{prompt_cache_hit_tokens?:number;prompt_tokens_details?:{cached_tokens?:number};
  input_tokens_details?:{cached_tokens?:number;cache_write_tokens?:number}},input:number){
  const read=usage.input_tokens_details?.cached_tokens??usage.prompt_cache_hit_tokens??usage.prompt_tokens_details?.cached_tokens;
  const write=usage.input_tokens_details?.cache_write_tokens;
  const valid=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<=input;
  return {...valid(read)?{cacheRead:read}:{},...valid(write)?{cacheWrite:write}:{}};
}
