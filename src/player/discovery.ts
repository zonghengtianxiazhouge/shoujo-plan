import { DAY_MS } from "../core/clock.ts";

export type PowerAvailability = Readonly<{ rain:boolean; grantCoins:boolean; opportunity:boolean; oracle?:boolean|undefined; passage?:boolean; modern?:boolean }>;
export const canUseOracle = (powers:PowerAvailability) => powers.oracle ?? (powers.rain || powers.grantCoins || powers.opportunity);
export type DiscoveryFrame = Readonly<{
  lineage: string;
  guided: boolean;
  start: number;
  time: number;
  // A recorded attempt is not the end of a scripted first meeting.
  contact: "opening" | "watching" | "met";
  diaryDates: readonly string[];
  powers: PowerAvailability;
}>;

export function createDiscovery() {
  let frame:DiscoveryFrame|undefined, finished = false, writing = false, foundMap = false;
  let knownDates = new Set<string>(), unread = false, powerNotice = "";
  function read(next:DiscoveryFrame, active: string, suppressed: boolean) {
    const switched = frame === undefined || frame.lineage !== next.lineage || next.time < frame.time;
    const crossed = Math.floor(next.time / DAY_MS) > Math.floor(next.start / DAY_MS);
    const reading = next.contact === "opening", met = next.contact === "met";
    const records = !reading && (!next.guided || crossed);
    const town = records || !reading && met;
    if (switched) {
      knownDates = new Set(next.diaryDates);
      unread = false;
      powerNotice = "";
      foundMap = !!frame || town;
      writing = false;
    } else {
      if (next.diaryDates.some(date => !knownDates.has(date))) unread = true;
      for (const date of next.diaryDates) knownDates.add(date);
      const before = frame!.powers;
      if (next.powers.modern) {
        const names=[!before.rain&&next.powers.rain?"天象":"",!before.grantCoins&&next.powers.grantCoins?"赐予":"",
          !before.passage&&next.powers.passage?"通行":"",!before.oracle&&next.powers.oracle?"神谕":""].filter(Boolean);
        if (names.length) powerNotice=names.join("、")+"已觉醒。";
      } else if (!before.rain && next.powers.rain && !before.grantCoins && next.powers.grantCoins)
        powerNotice = "降雨和赠予金钱已可使用。";
      else if (!before.rain && next.powers.rain) powerNotice = "现在可以降雨。";
      else if (!before.grantCoins && next.powers.grantCoins) powerNotice = "现在可以赠予金钱。";
    }
    if (active === "diary") unread = false;
    if (active === "town" || crossed) foundMap = true;
    frame = next;
    const hint = reading || finished || suppressed || !next.guided || active !== "observe" || crossed ? "" :
      met ? (foundMap ? "" : "看看她生活的地方。") :
      writing ? "试着和澪说句话吧。" : "看看她正在做什么。";
    const oracle = canUseOracle(next.powers);
    const any=next.powers.rain || next.powers.grantCoins || next.powers.passage || oracle;
    return { town, records, oracle, power:!reading && any, hint, powerNotice, unread };
  }
  return {
    read,
    writing() { writing = true; },
    skip() { finished = true; },
    dismissPower() { powerNotice = ""; },
  };
}

// Presentation-only preferences. No entry changes permissions or enters a world snapshot.
const GUIDE_STORAGE = "shoujo.player.guide.v1";
const validId = (value:unknown):value is string => typeof value === "string" && /^life-[a-f0-9]{32}$/.test(value);
type GuidePreferences = { guided:string[]; skipped:boolean };
export function discoveryPreferences(storage?: Pick<Storage,"getItem"|"setItem">) {
  let value:GuidePreferences = {guided:[], skipped:false};
  try {
    const read = JSON.parse(storage?.getItem(GUIDE_STORAGE) ?? "{}");
    value = {guided:Array.isArray(read?.guided) ? read.guided.filter(validId).slice(-16) : [], skipped:read?.skipped === true};
  } catch { /* Treat unknown cached/manual games as already introduced. */ }
  function save() {
    try { storage?.setItem(GUIDE_STORAGE,JSON.stringify(value)); } catch { /* Session-only presentation. */ }
  }
  return {
    get skipped() { return value.skipped; },
    skip() { value.skipped = true; save(); },
    // Only the first live visit participates. Never restart the introduction
    // for a checkpoint, a manual branch or an already introduced life.
    begin(id:string, parent:string|null, fresh:boolean) {
      if (!fresh || parent !== null || !validId(id) || value.guided.includes(id)) return false;
      value.guided = [...value.guided,id].slice(-16);save();return true;
    },
  };
}
