import { addTime, integer, record } from "./json.ts";

export const DAY_MS = 86_400_000;
export const OFFLINE_LIMIT_MS = 7 * DAY_MS;
export function nextVirtualMidnight(nowMs: number): number {
  return addTime(nowMs, DAY_MS - nowMs % DAY_MS);
}
const RATE_SCALE = 1000;
export const maxClockRate = { online: 119.999, offline: 30 } as const;
const rateLimit = (channel: ClockChannel) => Math.round(maxClockRate[channel] * RATE_SCALE);

export type ClockChannel = "online" | "offline";
export interface ClockState {
  paused: boolean;
  onlineRateUnits: number;
  offlineRateUnits: number;
  remainder: number;
}

export interface OfflineAdvance {
  advancedMs: number;
  capped: boolean;
}

export function parseClockState(value: unknown): ClockState {
  const data = record(value, "时钟");
  if (typeof data.paused !== "boolean") throw new TypeError("暂停状态必须是布尔值");
  return {
    paused: data.paused,
    onlineRateUnits: integer(data.onlineRateUnits, "在线倍率", 0, rateLimit("online")),
    offlineRateUnits: integer(data.offlineRateUnits, "离线倍率", 0, rateLimit("offline")),
    remainder: integer(data.remainder, "时钟余数", 0, RATE_SCALE - 1),
  };
}

// 输入由调用者提供；这里不读取设备时间。余数随存档保留。
export class VirtualClock {
  #state: ClockState;

  constructor(state: ClockState = { paused: false, onlineRateUnits: RATE_SCALE, offlineRateUnits: 0, remainder: 0 }) {
    this.#state = parseClockState(state);
  }

  snapshot(): ClockState {
    return { ...this.#state };
  }

  rate(channel: ClockChannel): number {
    return this.#state[this.#rateKey(channel)] / RATE_SCALE;
  }

  setRate(channel: ClockChannel, rate: number): void {
    const key = this.#rateKey(channel);
    const units = integer(Math.round(rate * RATE_SCALE), "倍率", 0, rateLimit(channel));
    if (rate !== units / RATE_SCALE) throw new RangeError("倍率最多保留三位小数");
    this.#state[key] = units;
  }

  setPaused(paused: boolean): void {
    this.#state.paused = paused;
  }

  advanceOnline(elapsedMs: number): number {
    return this.#convert("online", elapsedMs).advancedMs;
  }

  catchUp(elapsedMs: number, allowanceMs = OFFLINE_LIMIT_MS): OfflineAdvance {
    return this.#convert("offline", elapsedMs, integer(allowanceMs,"离线可用时长",0,OFFLINE_LIMIT_MS));
  }

  #rateKey(channel: ClockChannel): "onlineRateUnits" | "offlineRateUnits" {
    if (channel === "online") return "onlineRateUnits";
    if (channel === "offline") return "offlineRateUnits";
    throw new TypeError("未知时钟通道");
  }

  #convert(channel: ClockChannel, elapsedMs: number, allowanceMs = OFFLINE_LIMIT_MS): OfflineAdvance {
    integer(elapsedMs, "真实经过时间");
    if (this.#state.paused) return { advancedMs: 0, capped: false };
    const scale = BigInt(RATE_SCALE);
    const elapsed = BigInt(elapsedMs) * BigInt(this.#state[this.#rateKey(channel)]);
    const limit = BigInt(allowanceMs) * scale;
    const capped = channel === "offline" && elapsed > limit;
    const total = (capped ? limit : elapsed) + BigInt(this.#state.remainder);
    const advancedMs = integer(Number(total / scale), "换算后的虚拟时间");
    this.#state.remainder = Number(total % scale);
    return { advancedMs, capped };
  }
}
