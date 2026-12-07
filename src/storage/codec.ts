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
  readonly #migrations: ReadonlyMap<number, (oldData: unknown) => unknown>;

  constructor(
    kind: string,
    version: number,
    parse: (input: unknown) => T,
    migrations: ReadonlyMap<number, (oldData: unknown) => unknown> = new Map(),
  ) {
    this.#kind = kind;
    this.#version = integer(version, "当前版本", 1);
    this.#parse = parse;
    this.#migrations = new Map(migrations);
  }

  encode(data: Encoded): Versioned<Encoded> {
    return { kind: this.#kind, version: this.#version, data };
  }

  /** Wrap already encoded, engine-owned JSON without parsing or traversing it again. */
  encodeJSON(data: string, version = this.#version): string {
    return `{"kind":${JSON.stringify(this.#kind)},"version":${version},"data":${data}}`;
  }

  decode(input: unknown): T {
    const envelope = record(input, "数据封装");
    if (envelope.kind !== this.#kind) throw new TypeError(`需要 ${this.#kind} 格式`);
    const version = integer(envelope.version, "数据版本", 1);
    if (version > this.#version) throw new Error(`${this.#kind} v${version} 来自更新版本`);
    let data = envelope.data;
    for (let from = version; from < this.#version; from++) {
      const migrate = this.#migrations.get(from);
      if (!migrate) throw new Error(`${this.#kind} 缺少 v${from} → v${from + 1} 的迁移`);
      data = migrate(data);
    }
    return this.#parse(data);
  }
}
