import type { ModelPort, ModelResponse } from "./port.ts";
import { instructions, tasks } from "./language.ts";
import type { Task, ModelInput } from "./language.ts";
import { row } from "../story/schema.ts";
import { json } from "../core/json.ts";
export type { ModelInput } from "./language.ts";

export type ModelSettings = {
  provider: "mock" | "deepseek" | "compatible"; baseURL: string; model: string;
  jsonOutput: boolean; inputBudget: number; maxOutput: number; temperature: number; timeoutMs: number;
};
export type ModelConfig = { defaults: ModelSettings; tasks?: Partial<Record<Task, Partial<ModelSettings>>> };
export const mockSettings: ModelSettings = { provider: "mock", baseURL: "", model: "fixture", jsonOutput: false,
  inputBudget: 8192, maxOutput: 384, temperature: 0, timeoutMs: 15_000 };
export const flashSettings: ModelSettings = { ...mockSettings, provider: "deepseek", baseURL: "https://api.deepseek.com",
  model: "deepseek-flash", jsonOutput: true };

// Accept only connection settings. Credentials never belong in a task preset or save.
export function readModelConfig(value: unknown): ModelConfig {
  const root = row(json(value),"defaults tasks","模型配置");
  const fields = Object.keys(mockSettings).join(" ");
  const defaults = { ...mockSettings, ...row(root.defaults,fields,"全局配置") } as ModelSettings;
  const overrides = row(root.tasks ?? {},tasks.join(" "),"任务覆盖");
  const config: ModelConfig = {defaults,tasks:Object.fromEntries(Object.entries(overrides)
    .map(([key,options]) => [key,row(options,fields,"任务配置")]))};
  for (const t of tasks) settingsFor(config,t);
  return config;
}

export type TaskRequest = ModelInput & { prompt: string; system: string; settings: ModelSettings; signal?: AbortSignal };
export type TaskResult = ModelResponse & { usage?: { input: number; output: number } };
export interface TaskPort extends ModelPort<TaskRequest, TaskResult> {}

export function settingsFor(config: ModelConfig, task: Task): ModelSettings {
  const s = { ...config.defaults, ...config.tasks?.[task] };
  if (!["mock", "compatible", "deepseek"].includes(s.provider) || typeof s.baseURL !== "string" ||
      typeof s.model !== "string" || !s.model.trim() ||
      typeof s.jsonOutput !== "boolean" || !Number.isFinite(s.temperature) || s.temperature < 0 || s.temperature > 2 ||
      !Number.isSafeInteger(s.timeoutMs) || s.timeoutMs < 1 || s.timeoutMs > 120_000 ||
      !Number.isSafeInteger(s.inputBudget) || s.inputBudget < 256 || s.inputBudget > 64_000 ||
      !Number.isSafeInteger(s.maxOutput) || s.maxOutput < 16 || s.maxOutput > 4096) throw new Error("模型任务配置无效");
  if (s.provider === "deepseek" && (s.baseURL !== flashSettings.baseURL || s.model !== flashSettings.model))
    throw new Error("DeepSeek 官方仅支持当前 Flash 配置");
  if (s.provider === "compatible") {
    const url = new URL(s.baseURL);
    const host = url.hostname.replace(/\.$/,"");
    if (url.username || url.password || url.search || url.hash ||
        !(url.protocol === "https:" || url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) ||
        host === "deepseek.com" || host.endsWith(".deepseek.com")) throw new Error("兼容服务地址无效");
  }
  return s;
}
export function requestFor(config: ModelConfig, input: ModelInput): TaskRequest {
  const settings = settingsFor(config, input.task);
  const system = instructions[input.task];
  const prompt = JSON.stringify(input.data);
  // UTF-8 bytes conservatively bound content tokens. Reserve an envelope allowance.
  if (new TextEncoder().encode(system + prompt).length + 64 > settings.inputBudget) throw new Error("输入超过上下文预算");
  return { ...input, system, prompt, settings };
}
