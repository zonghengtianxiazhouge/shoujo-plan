export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export const MAX_TIME_MS = 8_640_000_000_000_000;

export function record(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} 必须是对象`);
  }
  return value as Record<string, unknown>;
}

export function array(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new TypeError(`${label} 必须是数组`);
  return value;
}

export function integer(value: unknown, label: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} 必须是 ${min}～${max} 的整数`);
  }
  return value === 0 ? 0 : value;
}

export function addTime(a: number, b: number): number {
  return integer(a + b, "虚拟时间", 0, MAX_TIME_MS);
}

export function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_.-]*$/.test(value)) {
    throw new TypeError(`无效的注册 ID：${String(value)}`);
  }
  return value;
}

export function json(value: unknown): Json {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value === 0 ? 0 : value;
  if (Array.isArray(value)) return Array.from(value, json);
  if (typeof value === "object" && value !== null &&
      [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, json(item)]));
  }
  throw new TypeError("预期可保存的 JSON 值");
}
