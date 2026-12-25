import { available } from "../../life/actions.ts";
import type { ActionWorld } from "../../life/actions.ts";
import type { Aim } from "../../life/horizon.ts";
import { departure, route, weatherAt } from "../../life/places.ts";
import { MINUTE } from "../../life/types.ts";
import type { DayContext } from "./meal-rhythm.ts";

const stopOutside=(w:ActionWorld)=>{
  const {tempo,outward}=w.person.rhythm!;
  return outward+.43*tempo>-.29&&weatherAt(w.config,w.env,"bakery")!=="rain";
};
// Aim to finish a sunny breakfast on the way to school. This only adds
// a reason to look up from a book, not an obligation or a reserved seat.
export function breakfastErrand(w:ActionWorld,home:string,first?:{start:number;entry:{place:string}}){
  if(!first||first.start-w.now>155*MINUTE||w.person.place!==home||available(w,"slice")||!stopOutside(w))return 420;
  const {config,env,actor}=w;
  const {tempo}=w.person.rhythm!;
  const unpack=config.actions.loaf!.minutes+config.actions["eat-bread"]!.minutes;
  const early=Math.round(11+((w.person.traits.responsible??50)-40)/5+tempo*2.27);
  const out=departure(config,env,"bakery",first.entry.place,first.start-early*MINUTE,actor);
  if(!Number.isFinite(out))return 420;
  const leave=departure(config,env,home,"bakery",out-unpack*MINUTE,actor);
  return Number.isFinite(leave)?Math.max(420,Math.min(457,Math.floor(leave/MINUTE)%1440)):420;
}

// Light food is not another full portion of rice. The kitchen, a full
// lunch in a bag and a quiet walk to school must remain real alternatives.
export function breakfast(day:DayContext,options:Map<string,Aim|null>,seat?:string){
  const {w,minute,home,onCampus,atHome,attending,remaining,tomorrowsClass,since}=day;
  const {actor,config,now,person:p,env}=w;
  const {tempo,outward,focus}=p.rhythm!;
  const hunger=p.attributes.satiety!;
  const morning=minute>=356&&minute<(attending?497:568);
  const bake=p.place==="bakery";
  const wet=weatherAt(config,env,"bakery")==="rain";
  const thrift=(p.traits.thrift??36)-45;
  const saving=remaining<14||!!p.statuses["reduced-budget"];
  const meal=since("eat-home","eat-lunch","eat-bento","eat-bread");
  const light=morning&&meal>315&&hunger>=43&&hunger<75+tempo*3.8;
  if(light&&available(w,"slice")){
    const outside=bake&&seat&&(stopOutside(w)||!wet&&minute>=451);
    options.set("eat-bread",{score:74+outward*3+focus*4,source:"meal:breakfast",
      place:outside?"bakery":home,...(outside?{seat}:{})});
    return;
  }
  if(available(w,"slice")||onCampus&&minute<960||day.stayingForClub||since("loaf")<850)return;
  const today=light&&(atHome||bake)&&minute>=(bake?420:day.counterMinute);
  // A passing errand after class, rather than a second excursion
  // after getting home. Do not assume tomorrow's weather or pay.
  const ahead=!atHome&&minute>=960&&minute<1080&&tomorrowsClass&&outward>-.33;
  if(!today&&!ahead)return;
  if(!saving&&thrift<12&&!bake&&(today?tempo+.54*outward<.82:tempo+outward<1.03))return;
  const quote=w.quote?.("loaf",now);
  if(!quote||!quote.until)return;
  const {offers}=config.economy!;
  if(available(w,"cny")-quote.price<day.reserve)return;
  const first=today?17:1440+444-minute;
  const useful=Math.min(offers.loaf!.pack!.count,Math.ceil(((quote.until-now)/MINUTE-first)/1440));
  if(useful<2||quote.price/useful>(saving?1.4:2))return;
  // Allow for walking back with the bag even when the seat looks free.
  // A changing queue or a full bench is discovered only on arrival.
  const back=route(config,env,"bakery",home,now,actor)?.travelMinutes;
  if(back===undefined)return;
  const score=(today?49:24)+(saving?7:0)+outward*7+thrift*.29-(wet?14:0)+(bake?26:0);
  options.set("loaf",{score,source:today?"meal:bread-window":"meal:tomorrow-morning",
    followMinutes:back+(today?config.actions["eat-bread"]!.minutes:0)});
}
