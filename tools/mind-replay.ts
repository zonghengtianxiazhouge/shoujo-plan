import { isDeepStrictEqual } from "node:util";
import { providerPayload, providerPresets } from "../src/adapters/provider-api.ts";

export const model = "gpt-6.2-sol";
export const config = {...providerPresets.openai, effort:"medium" as const};
type Input = {system:string; prompt:string; settings:{maxOutput:number}};

// Build the same wire body for a fresh call and for archive comparison. This
// module has no access to credentials, delivery callbacks or a network fallback.
export function payload({system,prompt,settings}:Input) {
  return providerPayload(config,model,system,prompt,settings.maxOutput,[],true);
}

export function replay(record:unknown, name:string, request:Input):string {
  const prior = record as Record<string, unknown> | null;
  const expected = JSON.parse(JSON.stringify(payload(request).body));
  if (prior?.name !== name || prior.sent !== true || prior.http !== 200 ||
      prior.model !== model || prior.effort !== config.effort || prior.status !== "completed" ||
      typeof prior.raw !== "string" || !prior.raw.trim() ||
      !isDeepStrictEqual(prior.request,expected)) {
    throw Error("原请求或回执不一致，停止回放");
  }
  return prior.raw;
}
