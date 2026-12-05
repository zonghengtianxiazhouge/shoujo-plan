export class SceneValidationError extends Error {
  readonly path: string;
  readonly reason: string;
  constructor(path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = "SceneValidationError";
    this.path = path;
    this.reason = reason;
  }
}
export function fail(path: string, reason: string): never { throw new SceneValidationError(path, reason); }
export function object(value: unknown, path: string, fields?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(path, "需要 JSON 对象");
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) fail(path, "需要普通 JSON 对象");
  if (fields) for (const key of Object.keys(value)) if (!fields.includes(key)) fail(`${path}.${key}`, "未知字段");
  return value as Record<string, unknown>;
}
export function array(value: unknown, path: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(path, `需要 ${min}–${max} 项`);
  return Array.from(value);
}
export function records<T>(value: unknown, path: string, min: number, max: number, parse: (item: unknown, at: string) => T): T[] {
  return array(value, path, min, max).map((item, index) => parse(item, `${path}[${index}]`));
}
export function choice<const T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (typeof value !== "string" || !(options as readonly string[]).includes(value)) fail(path, `允许值：${options.join("、")}`);
  return value as T;
}
export function text(value: unknown, path: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) {
    fail(path, `需要非空文本（最长 ${max} 字符）`);
  }
  return value;
}
export function id(value: unknown, path: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(value)) fail(path, "编号无效");
  return value;
}
export function sha(value: unknown, path: string): string {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value)) fail(path, "需要 64 位小写 SHA-256");
  return value;
}
export function integer(value: unknown, path: string, low: number, high: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < low || value > high) fail(path, `需要 ${low}–${high} 的整数`);
  return value;
}
export function boolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "需要布尔值");
  return value;
}
export function distinct<T>(items: readonly T[], key: (item: T) => string, path: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    const name = key(item);
    if (seen.has(name)) fail(`${path}.${name}`, "编号重复");
    seen.add(name);
  }
}
export function version(value: unknown, path: string): 1 {
  if (value !== 1) fail(path, "仅支持版本 1");
  return value;
}
export function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
