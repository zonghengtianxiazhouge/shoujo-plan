import { detailReadings } from "./detail-prose.ts";
import { selectAction, isPrivateAction } from "./player-prose.ts";
import { environmentLine, focalScene, roadLine } from "./scene-prose.ts";
import type { TownMoment } from "./town.ts";
import type { Observation } from "./types.ts";

export function townParagraphs(
  frame:TownMoment, name:string, place:string, facilities:readonly string[],
  now:number, weather:Observation["weatherLabel"],previous?:string,
):readonly string[] {
  if([frame.action,...frame.concurrent].some(a=>a && isPrivateAction(a.id))) return ["浴室门关着。"];
  const {journey,location,action}=frame;
  const setting=journey
    ? roadLine(journey.labels[journey.leg]!,journey.labels[journey.leg+1]!,now,journey.leg)
    : environmentLine(location,place,now,facilities);
  if(!action) return [setting,`${name}在这里。`];
  const partner=frame.present.find(p=>action.partners.includes(p.id))?.name;
  const focal=focalScene(action.id,location,facilities);
  const selected=selectAction(journey?"walk":action.id,name,action.serial,location,partner,journey?.labels.at(-1),weather,{
    action,now,place,facilities,...(previous?{previous}:{}),
    ...(focal?{focal}:{}),details:detailReadings(frame,weather),
    ...(journey?{leg:{from:journey.labels[journey.leg]!,to:journey.labels[journey.leg+1]!,index:journey.leg,last:journey.leg===journey.labels.length-2}}:{}),
  });
  return selected.detail ? [setting,selected.text,selected.detail] : [selected.setting??setting,selected.text];
}
