import { identifier, integer, json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";

export const STATE = "divine.world";
export const CATALOG = "divine.catalog";
export const COMMIT = "divine.commit";
export const GRANT = "divine.grant";
export const SET_EXTENSIONS = "divine.set-extensions";
export const MAX_OPERATIONS = 24;

export function id(value: unknown): string {
  const key = identifier(value);
  if (key.length > 72 || key === "prototype" || key in Object.prototype) throw new Error("标识不可用");
  return key;
}
export function ref(value: unknown, table: object): string {
  const key = id(value);
  if (!Object.hasOwn(table, key)) throw new Error("世界引用不存在");
  return key;
}
export function list(value: Json | undefined, maximum: number, minimum = 0): Json[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) throw new Error("数组长度不合规");
  return value;
}
export function label(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 80 || /[\u0000-\u001f]/.test(value)) throw new Error("名称无效");
  return value;
}
export function closed(value: Json | undefined): boolean {
  if (typeof value !== "boolean") throw new Error("需要布尔值");
  return value;
}
// Check depth, keys and size before any recursive clone or graph traversal.
export function bounded(input: unknown, budget = 48_000): Json {
  let left = budget;
  const visit = (v: unknown, depth: number): void => {
    if (--left < 0 || depth > 16) throw new Error("结构超限");
    if (typeof v === "string") {
      left -= v.length;
      if (v.length > 4096 || left < 0) throw new Error("文本超限");
    } else if (v && typeof v === "object") {
      if (!Array.isArray(v) && ![null, Object.prototype].includes(Object.getPrototypeOf(v))) throw new Error("需要 JSON 数据");
      const entries = Object.entries(v);
      if (entries.length > 128) throw new Error("单个集合超限");
      for (const [key, child] of entries) {
        if (key.length > 80 || key in Object.prototype || key === "prototype") throw new Error("非法字段");
        left -= key.length;
        visit(child, depth + 1);
      }
    }
  };
  visit(input, 0);
  return json(input);
}
export function canonical(value: Json): string {
  return JSON.stringify(value, (_key, v: unknown) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : v);
}

export type ProtectedAttribute = { actor: string; key: string };
export type ObjectiveDomain = { values: string[]; initial: string; place?: string };
export type Policy = {
  stages: Record<string, string[]>;
  initial: string[];
  domains?: Record<string, ObjectiveDomain>;
  extensions: { attributes: Record<string, ProtectedAttribute> };
};
export const corePowers = ["weather", "environment", "resource", "item", "chain.create", "chain.revise", "chain.cancel",
  "place", "facility", "activity", "person", "schedule"] as const;
export function defaultPolicy(): Policy {
  return { stages: { initial: ["observe", "communicate"], environment: ["weather", "environment"],
    resources: ["resource", "item"], opportunities: ["chain.create", "chain.revise", "chain.cancel"],
    reserved: [], final: [...corePowers] }, initial: ["initial"], extensions: { attributes: {} } };
}
export type Receipt = { source: "direct" | "wish"; identity: string; chains: string[]; at: number };
export type DivineState = { version: 1; stages: string[]; powers: string[]; receipts: Record<string, Receipt>;
  recipes: Record<string, Json>; domains?: Record<string, string>; extensionsEnabled?: boolean };
export function acquire(s: DivineState, policy: Policy, stage: string): void {
  recordGrant(s, stage, policy.stages[ref(stage, policy.stages)]!);
}
export function recordGrant(s: DivineState, stage: string, powers: readonly Json[]): void {
  if (!s.stages.includes(stage)) s.stages.push(stage);
  for (const value of powers) {
    const power = id(value);
    if (!s.powers.includes(power)) s.powers.push(power);
  }
}
export function initialState(policy: Policy): DivineState {
  const state: DivineState = { version: 1, stages: [], powers: ["observe", "communicate"], receipts: {}, recipes: {} };
  for (const [key, domain] of Object.entries(policy.domains ?? {})) {
    if (!id(key).startsWith("domain.") || !domain.values.length || domain.values.length > 64 ||
        !domain.values.every((value) => id(value) === value) || !domain.values.includes(domain.initial))
      throw new Error("客观领域须登记可取值及初值");
  }
  for (const stage of policy.initial) acquire(state, policy, stage);
  return state;
}
export function permit(s: DivineState, policy: Policy, op: string): void {
  if (!s.powers.includes(op)) throw new Error("权能尚未解锁");
  if (op.startsWith("extension.") && s.extensionsEnabled !== true) throw new Error("本档扩展权能开关已关闭");
  if (!(corePowers as readonly string[]).includes(op) &&
      !(op === "passage" && Object.values(policy.stages).some(stage=>stage.includes(op))) &&
      !(op.startsWith("domain.") && Object.hasOwn(policy.domains ?? {}, op)) &&
      !(op.startsWith("extension.") && Object.hasOwn(policy.extensions.attributes, op)))
    throw new Error("该能力未获注册授权");
}

export function operations(raw: unknown): Json[] {
  return list(row(bounded(raw), "operations", "神权方案").operations, MAX_OPERATIONS, 1);
}
export const minute = (v: unknown, min = 0, max = 90 * 1440) => integer(v, "分钟", min, max);
