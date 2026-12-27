import { DAY_MS } from "../core/clock.ts";

export const presetRates:readonly number[]=[1,6,12,24];
export const milestones={
  lunch:{hour:12,label:"到午休"},
  school:{hour:16,label:"到放学"},
  evening:{hour:18,label:"到晚上"},
  morning:{hour:31,label:"到明早"},
} as const;
export type Milestone=keyof typeof milestones;
export const stops=Object.keys(milestones) as Milestone[];

// Calendar labels only. Never move a class, open a venue or manufacture a
// meeting. Past stops cannot silently send a player a whole extra day ahead.
export function destination(at:number,stop:Milestone){
  const free=[0,6].includes(new Date(at).getUTCDay());
  const {hour,label}=milestones[stop];
  const time=at-at%DAY_MS+hour*3_600_000;
  return {time,passed:at>=time,label:free&&stop==="school"?"到下午":free&&stop==="lunch"?"到中午":label,
    clock:String(hour%24).padStart(2,"0")+":00"};
}
