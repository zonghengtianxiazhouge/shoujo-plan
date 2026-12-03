import type { TownMoment } from "../observation/town.ts";

/** Cosmetic glance only while an uninterrupted, compatible action is actually visible.
 * Unknown, shared, private, locomotion and hands/face-busy actions default to no reaction. */
const compatible=new Set(["idle","rest","prepare","homework","read","library-read","library-study","sketch","listen-rain","balcony-view","park-bench"]);
export function replyReactionKey(town:TownMoment|undefined,paused:boolean,privateShot:boolean){
  const action=town?.action;
  if(!town||!action||paused||privateShot||town.journey||!town.location||action.partners.length||
    town.concurrent.some(other=>other.id!=="idle")||!compatible.has(action.id))return null;
  return [town.location,action.id,action.serial,action.segmentStart].join(":");
}
