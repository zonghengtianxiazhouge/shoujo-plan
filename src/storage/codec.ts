import { integer, record } from "../core/json.ts";

export function fields(input:unknown,label:string,allowed:readonly string[]){
  const data=record(input,label);
  if(Object.keys(data).some(key=>!allowed.includes(key)))throw new TypeError(label+"含有无法识别的字段");
  return data;
}

export interface Versioned<T> {
  readonly kind: string;
  readonly version: number;
  readonly data: T;
}

export class VersionedCodec<T, Encoded = T> {
  readonly #kind: string;
  readonly #version: number;
  readonly #parse: (input: unknown) => T;

  constructor(
    kind: string,
    version: number,
    parse: (input: unknown) => T,
  ) {
    this.#kind = kind;
    this.#version = integer(version, "当前版本", 1);
    this.#parse = parse;
  }

  encode(data: Encoded): Versioned<Encoded> {
    return { kind: this.#kind, version: this.#version, data };
  }

  decode(input: unknown): T {
    const envelope = record(input, "数据封装");
    if (envelope.kind !== this.#kind || envelope.version !== this.#version ||
        !Object.hasOwn(envelope,"data") || Object.keys(envelope).length!==3)
      throw new TypeError("存档格式不正确。");
    return this.#parse(envelope.data);
  }
}
