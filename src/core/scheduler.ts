import type { Json } from "./json.ts";

export interface ScheduledEvent {
  readonly atMs: number;
  readonly sequence: number;
  readonly id: string;
  readonly payload: Json;
}

export function compareEvents(a: ScheduledEvent, b: ScheduledEvent): number {
  return a.atMs - b.atMs || a.sequence - b.sequence;
}

export class EventQueue {
  #heap: ScheduledEvent[] = [];
  get size(): number { return this.#heap.length; }

  peek(): ScheduledEvent | undefined {
    return this.#heap[0];
  }

  push(event: ScheduledEvent): void {
    const heap = this.#heap;
    let index = heap.length;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (compareEvents(heap[parent]!, event) <= 0) break;
      heap[index] = heap[parent]!;
      index = parent;
    }
    heap[index] = event;
  }

  pop(): ScheduledEvent | undefined {
    const heap = this.#heap;
    const first = heap[0];
    const last = heap.pop();
    if (!last || heap.length === 0) return first;
    let index = 0;
    while (2 * index + 1 < heap.length) {
      let child = 2 * index + 1;
      if (child + 1 < heap.length && compareEvents(heap[child + 1]!, heap[child]!) < 0) child++;
      if (compareEvents(last, heap[child]!) <= 0) break;
      heap[index] = heap[child]!;
      index = child;
    }
    heap[index] = last;
    return first;
  }

  remove(sequence: number): void {
    const index = this.#heap.findIndex((event) => event.sequence === sequence);
    if (index < 0) return;
    const last = this.#heap.pop()!;
    if (index === this.#heap.length) return;
    // P2 replaces timers; repair only the affected branch of the heap.
    let at = index;
    while (at > 0) {
      const parent = Math.floor((at - 1) / 2);
      if (compareEvents(this.#heap[parent]!, last) <= 0) break;
      this.#heap[at] = this.#heap[parent]!;
      at = parent;
    }
    if (at === index) {
      while (2 * at + 1 < this.#heap.length) {
        let child = 2 * at + 1;
        if (child + 1 < this.#heap.length && compareEvents(this.#heap[child + 1]!, this.#heap[child]!) < 0) child++;
        if (compareEvents(last, this.#heap[child]!) <= 0) break;
        this.#heap[at] = this.#heap[child]!;
        at = child;
      }
    }
    this.#heap[at] = last;
  }

  ordered(): ScheduledEvent[] {
    return [...this.#heap].sort(compareEvents);
  }
}
