import { completionEndpoint, sendCompletion } from "./provider-api.ts";
import { desktopDocument } from "./desktop-client.ts";
import { flashSettings, settingsFor } from "../model/tasks.ts";
import type { ModelSettings, TaskPort, TaskRequest, TaskResult } from "../model/tasks.ts";
import type { ModelWireTrace } from "../model/diagnostics.ts";
import type { HistoryMessage } from "../model/history-messages.ts";

// Bind credentials to an origin outside the simulation. Never expose provider error bodies.
export function completionPort(credential: (origin: string) => string | undefined, transport: typeof fetch = fetch): TaskPort {
  return { async respond(request: TaskRequest): Promise<TaskResult> {
    const s = settingsFor({ defaults: request.settings }, request.task);
    if (s.provider === "mock") throw new Error("需要离线适配器");
    const url = completionEndpoint({baseURL:s.baseURL,protocol:"chat"});
    const key = credential(url.origin);
    if (!key && s.provider === "deepseek") throw new Error("缺少 DeepSeek 环境凭证");
    const body=chatBody(s,request.system,request.prompt,request.history??[]);
    return sendCompletion("chat",url,key??"",body,request.signal,transport,request.diagnostic,undefined,{timeoutMs:s.timeoutMs});
  } };
}

export function validateOfficialConnection(model:string,key:string){
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(model)) throw new Error("模型 ID 格式无效");
  if (!key || /[^\x21-\x7e]/.test(key)) throw new Error("请输入有效的 API Key");
}

// The direct DeepSeek task preset pins the URL; the model ID is body data.
export function officialCompletion(model: string, key: string, system: string, prompt: string,
  maxOutput: number, signal?: AbortSignal, relay?: URL, history?:readonly HistoryMessage[], diagnostic?:ModelWireTrace,
  record?:(u:TaskResult["usage"])=>void): Promise<TaskResult> {
  validateOfficialConnection(model,key);
  const url=(!desktopDocument()&&relay)||completionEndpoint({baseURL:flashSettings.baseURL,protocol:"chat"});
  return sendCompletion("chat",url,key,officialPayload(model,system,prompt,maxOutput,history??[]).body,
    signal,fetch,diagnostic,record,{timeoutMs:45_000});
}

const chatBody = (s:ModelSettings,system:string,prompt:string,history:readonly HistoryMessage[])=>({
  model:s.model,messages:[{role:"system",content:system},...history,{role:"user",content:prompt}],
  temperature:s.temperature,max_tokens:s.maxOutput,stream:false,
  ...(s.jsonOutput?{response_format:{type:"json_object"}}:{}),
  ...(s.provider==="deepseek"?{thinking:{type:"disabled"}}:{}),
});

export const officialPayload = (model:string,system:string,prompt:string,maxOutput:number,history:readonly HistoryMessage[])=>({
  body:chatBody({...flashSettings,model,maxOutput},system,prompt,history),outputTokens:maxOutput,
});
