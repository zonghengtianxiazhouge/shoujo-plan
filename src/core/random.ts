import { integer } from "./json.ts";

export const UINT32_MAX = 0xffff_ffff;

export interface RandomState {
  seed: number;
  state: number;
}

// PCG RXS-M-XS 32/32；参数出处见 docs/architecture/p0-p1.md。
export class SeededRandom {
  #seed: number;
  #state: number;

  constructor(seed: number, state = seed) {
    this.#seed = integer(seed, "随机种子", 0, UINT32_MAX);
    this.#state = integer(state, "随机状态", 0, UINT32_MAX);
  }

  snapshot(): RandomState {
    return { seed: this.#seed, state: this.#state };
  }

  nextUint32(): number {
    this.#state = (Math.imul(this.#state, 747_796_405) + 2_891_336_453) >>> 0;
    const shift = (this.#state >>> 28) + 4;
    const mixed = Math.imul(this.#state ^ (this.#state >>> shift), 277_803_737);
    return (mixed ^ (mixed >>> 22)) >>> 0;
  }

  next(): number {
    return this.nextUint32() / 0x1_0000_0000;
  }
}
