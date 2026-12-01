import { lifeLab } from "../../src/content/life-lab.ts";
export const start = Date.UTC(2026, 11, 7, 7);
export const minute = 60_000;
export const cadence = 360;
export function config() {
  const c=structuredClone(lifeLab);
  c.actors.lead!.label="小葵";
  c.actors.friend!.label="同学遥";
  c.opportunities["club-confirmation"]={label:"社团确认收到报名",bonus:0,mood:{ease:4}};
  return c;
}
