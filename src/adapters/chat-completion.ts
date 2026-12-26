import { diagnosticFinish } from "./model-finish-status.ts";
import { observedCache } from "./provider-api.ts";
import { desktopBridge, desktopDocument, desktopModelResponse } from "./desktop-client.ts";
import { flashSettings, settingsFor } from "../model/tasks.ts";
import type { ModelSettings, TaskPort, TaskRequest, TaskResult } from "../model/tasks.ts";
import type { ModelWireTrace } from "../model/diagnostics.ts";
import type { HistoryMessage } from "../model/history-messages.ts";

async function boundedEnvelope(response: Response) {
  const limit = 128 * 1024;
  const reader = response.body?.getReader();
  if (!reader) throw new Error();
  const decoder = new TextDecoder();
  let length = 0, text = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) return JSON.parse(text + decoder.decode());
    length += chunk.value.byteLength;
    if (length > limit) { await reader.cancel(); throw new Error(); }
    text += decoder.decode(chunk.value,{stream:true});
  }
}

// Bind credentials to an origin outside the simulation. Never expose provider error bodies.
export function completionPort(credential: (origin: string) => string | undefined, transport: typeof fetch = fetch): TaskPort {
  return { async respond(request: TaskRequest): Promise<TaskResult> {
    const s = settingsFor({ defaults: request.settings }, request.task);
    if (s.provider === "mock") throw new Error("需要离线适配器");
    const url = new URL(s.baseURL.replace(/\/?$/, "/") + "chat/completions");
    const key = credential(url.origin);
    if (!key && s.provider === "deepseek") throw new Error("缺少 DeepSeek 环境凭证");
    return sendCompletion(s, url, key, request.system, request.prompt, request.signal, transport, request.history,request.diagnostic);
  } };
}

export function validateOfficialConnection(model:string,key:string){
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(model)) throw new Error("模型 ID 格式无效");
  if (!key || /[^\x21-\x7e]/.test(key)) throw new Error("请输入有效的 API Key");
}

// The browser's official-only entry pins the URL here; the model ID is body data.
export function officialCompletion(model: string, key: string, system: string, prompt: string,
  maxOutput: number, signal?: AbortSignal, relay?: URL, history?:readonly HistoryMessage[], diagnostic?:ModelWireTrace): Promise<TaskResult> {
  validateOfficialConnection(model,key);
  const settings = { ...flashSettings, model, maxOutput, timeoutMs: 45_000 };
  return sendCompletion(settings, (!desktopDocument() && relay) || new URL("https://api.deepseek.com/chat/completions"), key, system, prompt, signal, fetch, history,diagnostic);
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

async function sendCompletion(s: ModelSettings, url: URL, key: string | undefined, system: string, prompt: string,
  signal: AbortSignal | undefined, transport: typeof fetch,history:readonly HistoryMessage[]=[],diagnostic?:ModelWireTrace): Promise<TaskResult> {
  let response: Response;
  try {
    const body = JSON.stringify(chatBody(s,system,prompt,history));
    diagnostic?.request("Chat Completions",body,url.origin);
    const desktop=desktopBridge();
    if (desktop) {
      const deadline=AbortSignal.timeout(s.timeoutMs);
      response=await desktopModelResponse(desktop,"chat",url,key??"",body,signal?AbortSignal.any([signal,deadline]):deadline);
    } else {
      response=await transport(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",
        signal:signal??AbortSignal.timeout(s.timeoutMs),headers:{"Content-Type":"application/json",...(key?{Authorization:"Bearer "+key}:{})},body});
    }
  } catch { throw new Error("模型网络失败或超时"); }
  if (!response.ok) throw new Error(`模型 HTTP ${response.status}`);
  try {
    const result = await boundedEnvelope(response);
    const choice = result.choices?.[0];
    if(diagnostic)diagnostic.response({finish:diagnosticFinish("chat",choice?.finish_reason),
      ...(typeof choice?.message?.content==="string"?{text:choice.message.content}:{})});
    if (choice?.finish_reason !== "stop" || typeof choice.message?.content !== "string" ||
        choice.message.content.length > 16_384 || choice.message.tool_calls?.length) throw new Error();
    const usage = result.usage;
    const counted = Number.isSafeInteger(usage?.prompt_tokens) && usage.prompt_tokens >= 0 &&
      Number.isSafeInteger(usage?.completion_tokens) && usage.completion_tokens >= 0;
    return { text: choice.message.content, ...(counted ? { usage: { input: usage.prompt_tokens, output: usage.completion_tokens,
      ...observedCache(usage,usage.prompt_tokens) } } : {}) };
  } catch { throw new Error("模型响应无效或被截断"); }
}
