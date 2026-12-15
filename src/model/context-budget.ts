import type { HistoryEncoding, HistoryMessage } from "./history-messages.ts";

export type ModelCapacity = Readonly<{
  source:"deepseek_models"|"openrouter_models"|"openai_published_gpt-6.2-sol"|"openai_published_gpt-6.3-astra";
  contextTokens:number;
  maxOutputTokens:number|null;
  maxInputTokens?:number;
} | {source:"metadata_unsupported"|"metadata_unavailable"|"metadata_missing"; contextTokens:null; maxOutputTokens:null}>;

export type HistoryRoute = Readonly<{
  capacity:ModelCapacity;
  encoding?:HistoryEncoding;
  transportLimitBytes:number|null;
  measure(system:string,prompt:string,history:readonly HistoryMessage[],configuredOutput:number,voicePrefix?:boolean):
    {bytes:number;outputTokens:number};
}>;

// The program estimates input conservatively in UTF-8 units. The reported
// window is in tokens: keep both a framing margin and the real wire output cap.
export function routeLimits(route:HistoryRoute,configuredInput:number,system:string,prompt:string,
  history:readonly HistoryMessage[],configuredOutput:number,voicePrefix=false) {
  const {capacity,transportLimitBytes}=route;
  const {bytes,outputTokens}=route.measure(system,prompt,history,configuredOutput,voicePrefix);
  const margin=capacity.contextTokens===null?null:Math.max(256,Math.ceil(capacity.contextTokens*.02));
  const exceedsOutput=capacity.maxOutputTokens!==null && outputTokens>capacity.maxOutputTokens;
  const maximum="maxInputTokens" in capacity ? capacity.maxInputTokens : undefined;
  const inputLimitUnits=capacity.contextTokens===null ? configuredInput :
    exceedsOutput ? 0 : Math.max(0,Math.min(capacity.contextTokens - (margin??0) - outputTokens,maximum??Infinity));
  return {capacitySource:capacity.source,contextTokens:capacity.contextTokens,outputTokensReserved:outputTokens,
    safetyMarginTokens:margin,inputLimitUnits,transportLimitBytes,bodyBytes:bytes,
    ...(maximum===undefined?{}:{maxInputTokens:maximum})};
}
