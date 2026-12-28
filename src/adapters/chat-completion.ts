import { completionEndpoint, sendCompletion } from "./provider-api.ts";
import { settingsFor } from "../model/tasks.ts";
import type { ModelSettings, TaskPort, TaskRequest, TaskResult } from "../model/tasks.ts";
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

const chatBody = (s:ModelSettings,system:string,prompt:string,history:readonly HistoryMessage[])=>({
  model:s.model,messages:[{role:"system",content:system},...history,{role:"user",content:prompt}],
  temperature:s.temperature,max_tokens:s.maxOutput,stream:false,
  ...(s.jsonOutput?{response_format:{type:"json_object"}}:{}),
  ...(s.provider==="deepseek"?{thinking:{type:"disabled"}}:{}),
});
