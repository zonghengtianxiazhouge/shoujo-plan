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
  if (typeof value !== "string" || !/^[a-z][a-z0-9_.-]*$/.test(value) || Object.hasOwn(Object.prototype, value)) {
    throw new TypeError(`无效的注册 ID：${String(value)}`);
  }
  return value;
}

export function json(value: unknown): Json {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value === 0 ? 0 : value;
  if (Array.isArray(value)) {
    const copy: Json[] = [];
    for (const item of value) copy.push(json(item));
    return copy;
  }
  if (typeof value === "object" && value !== null) {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      const input = value as Record<string, unknown>;
      const copy: Record<string, Json> = {};
      for (const key of Object.keys(input)) {
        const item = json(input[key]);
        if (key === "__proto__") {
          Object.defineProperty(copy, key, { value: item, enumerable: true, writable: true, configurable: true });
        } else copy[key] = item;
      }
      return copy;
    }
  }
  throw new TypeError("预期可保存的 JSON 值");
}

export function sameJson(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((item, i) => sameJson(item, b[i]));
  }
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
}

export function materialFingerprint(value:unknown) {
  // Identity for audit/diff only: permissions and commits do not trust a hash.
  let h=0xcbf29ce484222325n;
  for (const symbol of JSON.stringify(value)) h=BigInt.asUintN(64,(h^BigInt(symbol.codePointAt(0)!))*0x100000001b3n);
  return h.toString(16).padStart(16,"0");
}
