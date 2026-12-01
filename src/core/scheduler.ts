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

  ordered(): ScheduledEvent[] {
    return [...this.#heap].sort(compareEvents);
  }
}
