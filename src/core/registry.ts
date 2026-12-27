import { identifier, json } from "./json.ts";
import type { Json } from "./json.ts";
import type { EngineSnapshot,HistoryEntry } from "./world.ts";

export type AttributeReader = (id: string) => Json;

export interface SimulationContext {
  readonly nowMs: number;
  /** Present only while settling a queued event, never for an external command. */
  readonly eventSequence?: number;
  /** Position in the ordered log, including earlier notes in this transaction. */
  readonly journalCursor: number;
  getAttribute(id: string): Json;
  setAttribute(id: string, value: Json): void;
  random(): number;
  scheduleAt(atMs: number, id: string, payload: Json): number;
  cancelEvent(sequence: number): void;
  note(id: string, payload: Json): void;
  /** Read an ordered, owned slice of committed entries and this transaction's notes. */
  historyBetween(from:number, through:number, ids:ReadonlySet<string>): HistoryEntry[];
}

interface Definition { readonly id: string }
export interface AttributeDefinition extends Definition {
  readonly initial: Json;
  readonly accepts: (value: Json, read?: AttributeReader) => boolean;
}
export interface BehaviorDefinition extends Definition {
  readonly run: (context: SimulationContext, input: Json) => void;
}
export interface EventDefinition extends Definition {
  /** Scheduler plumbing may omit its own marker. Notes and effects still commit atomically. */
  readonly record?: (read: AttributeReader) => boolean;
  readonly handle: (context: SimulationContext, payload: Json) => void;
}
export interface SystemDefinition extends Definition {
  readonly register: (registry: Registrations) => void;
}
export interface Registrations {
  registerAttribute(definition: AttributeDefinition): void;
  registerBehavior(definition: BehaviorDefinition): void;
  registerEvent(definition: EventDefinition): void;
}

export class SimulationRegistry implements Registrations {
  readonly id: string;
  readonly validateRestore: ((snapshot: EngineSnapshot, read: AttributeReader) => void) | undefined;
  #sealed = false;
  #halt: ((read: AttributeReader) => boolean) | undefined;
  #attributes = new Map<string, AttributeDefinition>();
  #behaviors = new Map<string, BehaviorDefinition>();
  #events = new Map<string, EventDefinition>();
  #systems = new Map<string, SystemDefinition>();

  constructor(id: string, validateRestore?: (snapshot: EngineSnapshot, read: AttributeReader) => void) {
    this.id = identifier(id);
    this.validateRestore = validateRestore;
  }

  registerAttribute(definition: AttributeDefinition): void {
    const initial = json(definition.initial);
    if (!definition.accepts(json(initial))) throw new TypeError(`属性默认值无效：${definition.id}`);
    this.#register(this.#attributes, { ...definition, initial });
  }

  registerBehavior(definition: BehaviorDefinition): void {
    this.#register(this.#behaviors, { ...definition });
  }

  registerEvent(definition: EventDefinition): void {
    this.#register(this.#events, { ...definition });
  }

  registerSystem(definition: SystemDefinition): void {
    this.#register(this.#systems, { ...definition });
    definition.register(this);
  }

  seal(): void {
    this.#sealed = true;
  }

  stopWhen(rule: (read: AttributeReader) => boolean): void {
    if (this.#sealed || this.#halt) throw new Error("不可重复登记世界终止条件");
    this.#halt = rule;
  }

  stopped(read: AttributeReader): boolean { return this.#halt?.(read) ?? false; }

  attribute(id: string): AttributeDefinition {
    const def = this.#get(this.#attributes, id, "属性");
    return { ...def, initial: json(def.initial) };
  }

  acceptsAttribute(id: string, value: Json, read: AttributeReader): boolean {
    return this.#get(this.#attributes, id, "属性").accepts(json(value), read);
  }

  attributeIds(): IterableIterator<string> {
    return this.#attributes.keys();
  }

  behavior(id: string): BehaviorDefinition {
    return this.#get(this.#behaviors, id, "行为");
  }

  event(id: string): EventDefinition {
    return this.#get(this.#events, id, "事件");
  }

  #register<T extends Definition>(map: Map<string, T>, definition: T): void {
    if (this.#sealed) throw new Error("已有世界使用这份注册表，不能继续注册");
    const id = identifier(definition.id);
    if (map.has(id)) throw new Error(`重复注册：${id}`);
    map.set(id, Object.freeze(definition));
  }

  #get<T extends Definition>(map: Map<string, T>, id: string, kind: string): T {
    const def = map.get(id);
    if (!def) throw new Error(`未注册的${kind}：${id}`);
    return def;
  }
}
