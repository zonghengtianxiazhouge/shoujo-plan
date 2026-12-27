import { integer, record } from "../core/json.ts";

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
    if (envelope.kind !== this.#kind) throw new TypeError(`需要 ${this.#kind} 格式`);
    const version = integer(envelope.version, "数据版本", 1);
    if (version > this.#version) throw new Error(`${this.#kind} v${version} 来自更新版本`);
    if (version < this.#version) throw new Error(this.#kind + " 来自旧版本，当前开发版不再支持");
    return this.#parse(envelope.data);
  }
}
