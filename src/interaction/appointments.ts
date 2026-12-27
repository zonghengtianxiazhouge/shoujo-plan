import type { SimulationContext } from "../core/registry.ts";
import { activityShortage } from "../life/actions.ts";
import { project } from "../life/attributes.ts";
import { dayNumber,plansNear } from "../life/calendar.ts";
import { conditions,departure,ordinaryPlace,route,weekDay } from "../life/places.ts";
import { lifeActor,lifeEnvironment } from "../life/runtime.ts";
import { MINUTE,type LifeConfig,type Person } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import type { Slot } from "./school-days.ts";

type View=Pick<SimulationContext,"nowMs"|"getAttribute">;

// This is a read-only forecast. A reservation is not a purchase, and a
// proposal gives neither participant a claim over the other's inventory.
export function readyFor(life:LifeConfig,p:Person,action:string,now:number,start:number){
  const a=life.actions[action]!,v=project(life,p,now).attributes;
  return v.energy!>=(a.auto?.minimumEnergy??20)&&v.satiety!>10&&v.water!>10&&
    !activityShortage(p,a,start);
}

// Reuse one view across a single menu. Rebuild it on acceptance and delivery;
// only the resulting appointment, never this view, survives a turn.
export function appointments(r:View,life:LifeConfig){
  const env=lifeEnvironment(r),story=r.getAttribute(STORY) as StoryState;
  const active=Object.values(story.active),people=new Map<string,Person>();
  return (slot:Slot,actors:readonly string[])=>{
    const {action,place,time}=slot,a=life.actions[action];
    if(!a||time<=r.nowMs||!Object.hasOwn(life.places,place))return "unavailable";
    if(active.length>=story.limits.active)return "capacity";
    if(life.places[place]!.category==="school"&&[0,6].includes(weekDay(dayNumber(time))))return "unavailable";
    const end=time+a.minutes*MINUTE;
    let depart=time;
    for(const actor of actors){
      const p=people.get(actor)??lifeActor(r,actor);
      people.set(actor,p);
      if(!readyFor(life,p,action,r.nowMs,time)||[time,end-1].some(at=>
        conditions(life,env,place,a,at,id=>ordinaryPlace(life,id,at)===place,action,actor)))return "unavailable";
      const leave=departure(life,env,p.place,place,time,actor);
      if(!Number.isFinite(leave))return "unavailable";
      depart=Math.min(depart,leave);
    }
    const busySince=Math.min(depart,time-30*MINUTE);
    for(const actor of actors){
      const p=people.get(actor)!;
      const free=Math.max(r.nowMs,...p.active.map(a=>a.segmentStart+a.duration-a.elapsed));
      const path=route(life,env,p.place,place,depart,actor);
      const back=route(life,env,place,life.actors[actor]!.place,end,actor);
      if(!path||!back||free+3*MINUTE>depart||depart+path.travelMinutes*MINUTE>time)return "unavailable";
      const clash=plansNear(life.actors[actor]!,p,time).find(x=>x.start<end+back.travelMinutes*MINUTE&&x.end>busySince);
      if(clash)return clash.entry.untilEnd?"class":"unavailable";
      if(active.some(c=>c.slot?.actors.includes(actor)&&!c.slot.absent?.includes(actor)&&
        (c.slot.action===action||c.slot.depart<end&&c.slot.end>busySince)))return "unavailable";
    }
    return null;
  };
}
