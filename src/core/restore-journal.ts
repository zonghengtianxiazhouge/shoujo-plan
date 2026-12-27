import type { SimulationContext } from "./registry.ts";
import type { HistoryEntry } from "./world.ts";

// One read-only view per restore. Keep only row numbers, never duplicate payloads,
// attach an index to live state or cache it across loads of a mutable snapshot.
export class RestoreJournal {
  readonly #rows: readonly HistoryEntry[];
  readonly #positions = new Map<string, number[]>();

  constructor(rows: readonly HistoryEntry[]) {
    this.#rows = rows;
    let at = 0;
    for (const [i, row] of rows.entries()) {
      if (!Number.isSafeInteger(row.atMs) || row.atMs < at) throw Error("历史记录次序无效");
      at = row.atMs;
      const positions = this.#positions.get(row.id);
      if (positions) positions.push(i);
      else this.#positions.set(row.id, [i]);
    }
  }

  has(id: string) { return this.#positions.has(id); }

  // Each list is already ordered. A cursor is exclusive even when many rows
  // have the same timestamp. Time bounds are inclusive, as in the live engine.
  #select(ids: ReadonlySet<string>, from: number, through: number, before: number) {
    const selected: number[] = [];
    for (const id of ids) {
      const positions = this.#positions.get(id);
      if (!positions) continue;
      let lo = 0, hi = positions.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (this.#rows[positions[mid]!]!.atMs < from) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < positions.length; i++) {
        const index = positions[i]!;
        if (index >= before || this.#rows[index]!.atMs > through) break;
        selected.push(index);
      }
    }
    if (ids.size > 1) selected.sort((a, b) => a - b);
    return selected;
  }

  *entries(...ids: string[]): IterableIterator<[number, HistoryEntry]> {
    const positions = ids.length === 1 ? this.#positions.get(ids[0]!) ?? [] :
      this.#select(new Set(ids), 0, Infinity, this.#rows.length);
    for (const i of positions) yield [i, this.#rows[i]!];
  }

  reader(nowMs: number, before = this.#rows.length): Pick<SimulationContext, "nowMs" | "historyBetween"> {
    return {nowMs, historyBetween: (from, through, ids) =>
      this.#select(ids, from, through, before).map(i => this.#rows[i]!)};
  }
}
