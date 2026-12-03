import type { TownMoment } from "./town.ts";
import type { Observation } from "./types.ts";
import { choose } from "./prose-selection.ts";
import { isPrivateAction } from "./player-prose.ts";

type Frame=Pick<TownMoment,"action"|"present"|"location"|"concurrent">;
const weatherLines={
  "雨":["这里正下着雨。","这一带正在下雨。"],
  "晴":["这里是晴天。","这一带天气晴朗。"],
  "阴":["这里是阴天。","这一带的天色是阴的。"],
} as const;
const lessons=new Set(["morning-class","afternoon-class","morning-reading","school-exam"]);

/** A single optional detail, from the currently observable frame only. No name
 * from an appointment, intended destination's attendees, or off-site roster. */
export function detailReadings(frame:Frame,weather:Observation["weatherLabel"]):{lens:"weather"|"presence";text:string}[] {
  const {action,location}=frame;
  if(!action || isPrivateAction(action.id) || frame.concurrent.some(a=>isPrivateAction(a.id))) return [];
  const key=action.id+"/"+location,n=action.serial;
  const facts:{lens:"weather"|"presence";text:string}[]=[];
  if(weather && action.id!=="listen-rain") {
    const sheltered=location==="room"||location?.endsWith("-home") || ["library","classroom","canteen","convenience","bookstore","supermarket","cafe","cinema"].includes(location??"");
    facts.push({lens:"weather",text:weather==="雨" && sheltered?"外面下着雨。":choose(weatherLines[weather],key,n)});
  }
  if(location!==null){
    const others=frame.present.filter(p=>!action.partners.includes(p.id) && !(p.action && isPrivateAction(p.action)));
    const sameClass=location==="classroom"&&lessons.has(action.id) && others.find(p=>p.action===action.id);
    if(sameClass){
      const verb=action.id==="morning-reading"?"晨读":action.id==="school-exam"?"做测验":"上课";
      facts.push({lens:"presence",text:`${sameClass.name}也在${verb}。`});
    } else if(others.length){
      const p=choose(others,key,n);
      facts.push({lens:"presence",text:`${p.name}也在${location==="classroom"?"教室里":location==="library"?"馆里":"这里"}。`});
    }
  }
  return facts;
}

export function detailLine(frame:Frame,weather:Observation["weatherLabel"]):string|undefined {
  const facts=detailReadings(frame,weather);
  return facts.length?choose(facts,frame.action!.id,frame.action!.serial).text:undefined;
}
