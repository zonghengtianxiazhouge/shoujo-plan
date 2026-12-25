import { breakfast } from "./breakfast.ts";
import { available } from "../../life/actions.ts";
import type { ActionWorld } from "../../life/actions.ts";
import { weatherAt } from "../../life/places.ts";
import { MINUTE } from "../../life/types.ts";
import { personalBias } from "../../life/goals.ts";
import type { Aim } from "../../life/horizon.ts";

export type DayContext={
  w:ActionWorld; minute:number; home:string; onCampus:boolean; schoolBreak:boolean;
  attending:boolean; tomorrowsClass:boolean; atHome:boolean; stayingForClub:boolean;
  ease:number; remaining:number; reserve:number; orderMinutes:number; counterMinute:number;
  since:(...ids:string[])=>number;
};
export const eating=["eat-home","eat-lunch","eat-bento"];
const cooking=["cook","cook-fresh"];
const meals=[...eating,"eat-bread","loaf",...cooking,"buy-bento","buy-lunch"];
const market=["pantry","staples","fresh","restock-soap"];

// A packed meal can go to any usable table. The bell and actual walk
// are evaluated separately for EACH option by the ordinary decision loop.
// Only a place she can see can earn a bonus or penalty for who is there.
export function packedSpots(w:ActionWorld,meal:Aim,company:number,seat?:string):Aim[]{
  const p=w.person,energy=p.attributes.energy!,ease=p.mood.immediate.ease!;
  const {outward,focus}=p.rhythm!;
  const crowd=(p.traits.social??32)-45;
  const settle=Math.max(0,(54-energy)*.46);
  const options:Aim[]=[];
  const spot=(place:string,score:number)=>{
    const here=place===p.place;
    const staying=here?company*8+settle:0;
    options.push({...meal,place,score:meal.score+score+staying,source:meal.source+":"+place,
      ...(here&&seat?{seat}:{})});
  };
  spot("classroom",3+focus*4.8);
  spot("canteen",.28*crowd+.095*(ease-52)+outward*7.1);
  if(weatherAt(w.config,w.env,"rooftop")!=="rain"&&energy>22)
    spot("rooftop",outward*11.4-.15*crowd+(44-ease)*.16-focus*1.8-4);
  return options;
}

// Select the purpose of the next trip. No gift, cooking result, purchase,
// social encounter or full stomach is booked here. Only the normal, completed
// actions may exchange goods, charge the wallet, or satisfy a need.
export function mealRhythm(day:DayContext,seat?:string){
  const {w,minute,home,onCampus,atHome,attending,tomorrowsClass,schoolBreak,ease,since,remaining}=day;
  const {person:p,now,config}=w,t=p.traits,stomach=p.attributes.satiety!;
  const choices=new Map<string,Aim|null>([...meals,...market].map(id=>[id,null]));
  // 'available' deliberately excludes a meal already on the tray. Don't
  // take that reservation for an empty pantry and drop lunch to buy lunch.
  if(p.active.some(r=>meals.includes(r.id)))return choices;
  breakfast(day,choices,seat);
  const have=(key:string)=>available(w,key)>0;
  const packed=have("packed-meal"),carry=packed||have("bento"),hot=have("hot-lunch");
  const lastMeal=since(...eating,"eat-bread"),urgent=stomach<=config.attributes.needs.hunger!.urgent;
  const saving=!!p.statuses["reduced-budget"]||!!p.statuses["meals-first"]||remaining<14;
  const morning=minute>=344&&minute<530;
  const midday=minute>=710&&minute<805;
  const evening=minute>=1050&&minute<1250;
  const gap=lastMeal>215;
  const serving=midday||morning||evening;
  // Forecast the next opportunity. At 07:00 the next open stretch might
  // be *after* a four-hour class. A late breakfast can also defer lunch.
  const hungry=stomach<46||gap&&serving&&stomach<(morning?(saving?58:74):midday?89:85);
  const debits=available(w,"cny");
  const lastLunch=debits<config.economy!.offers.lunch!.price&&
    available(w,"raw-basic")+available(w,"raw-fresh")+Number(carry)<=2;
  const keepFood=morning&&attending&&stomach>=53&&
    (lastLunch||saving&&!have("raw-basic")&&!have("raw-fresh"));
  const strength=urgent?115:Math.min(74,47+.57*(80-stomach));
  const justServed=since("buy-lunch","buy-bento")<4;
  const eatingNow=urgent||justServed||hungry&&!keepFood;
  const first=(id:string)=>p.supplies?.held[id]?.[0]?.until??Infinity;
  const warm=hot&&onCampus,here=p.place;
  const add=(id:string,score:number,source:string,place?:string,tail?:string)=>{
    const interest=personalBias(config.personal?.[w.actor],p,id,w.goal);
    const supply=id==="eat-home"?"packed-meal":id==="eat-bento"?"bento":id==="eat-lunch"?"hot-lunch":undefined;
    choices.set(id,{score:score+interest,...(supply?{useBefore:first(supply)}:{}),source:"meal:"+source,urgent,
      ...(place?{place}:{}),...(tail?{followMinutes:config.actions[tail]!.minutes}:{})});
  };
  if(eatingNow||warm&&midday){
    if(warm)add("eat-lunch",strength+31,"tray");
    if(carry){
      const table=onCampus?"classroom":here==="convenience"&&have("bento")?"convenience":home;
      if(packed)add("eat-home",strength+18,"lunchbox",table);
      if(have("bento"))add("eat-bento",strength+16,"bento",table);
    }
    if(!carry&&!hot&&midday&&onCampus&&since("buy-lunch")>165){
      const wait=day.orderMinutes;
      add("buy-lunch",strength+10+(t.social??33)*.09-(saving?6:0)-Math.min(6,wait),"counter",undefined,"eat-lunch");
      choices.get("buy-lunch")!.minutes=wait;
    }
    // A substitute if she is out, missed the kitchen or has no produce.
    if(!carry&&!hot&&(!onCampus||urgent)&&debits>=10&&since("buy-bento")>150&&minute>=420&&minute<1357&&
        (!saving||urgent||!have("raw-basic")&&!have("raw-fresh")&&here==="convenience"))
      add("buy-bento",strength-(saving?21:13),"takeaway",undefined,"eat-bento");
  }
  // Her own groceries may have a shorter life than the shelf label of
  // a new pack. Cook the first lot while there is still kitchen time.
  // A finished meal has its own clock; a plan doesn't reset either one.
  const basic=first("raw-basic"),fresh=first("raw-fresh");
  const left=(Math.min(basic,fresh)-now)/MINUTE;
  // Check the use-by date while the stove is still available at night.
  // Cooking now can save tomorrow's portion, even on a weekend.
  const beforeWake=minute>=1130&&lastMeal<190&&left<1440+462-minute;
  const useSoon=left>26&&(left<152||beforeWake)&&!attending&&!day.stayingForClub&&
    minute>412&&minute<1220&&!carry&&!hot;
  // A packed lunch is a real second cooking session. It costs another
  // ingredient, takes kitchen time and shares the 24-hour spoilage clock.
  const prepare=atHome&&!carry&&!hot&&(
    morning&&attending&&!eatingNow||
    minute>=1140&&minute<1290&&tomorrowsClass&&!eatingNow&&lastMeal<210);
  const thrift=(t.thrift??37)*.32;
  const favorQuiet=(54-ease)*.29;
  // If a hot lunch would eat into tomorrow's two meals, pack an
  // ingredient before the morning rush. The cafeteria still charges
  // full price if she decides against it or has no food to prepare.
  const offers=config.economy!.offers;
  const share=offers.pantry!.price/offers.pantry!.pack!.count;
  const seeksLunchbox=debits<offers.lunch!.price+share*2||remaining<offers.lunch!.price+share||
    thrift+favorQuiet-(t.social??28)*.17+(saving?10:0)
      -p.rhythm!.outward*22+p.rhythm!.focus*8>20||
    (p.development?.focus?.key==="packed-lunch"&&lastMeal<168);
  if(!carry&&!hot&&(useSoon||eatingNow&&(!onCampus||urgent)||prepare&&seeksLunchbox)){
    const preparing=prepare&&seeksLunchbox&&!eatingNow;
    const packNow=morning&&preparing&&debits<offers.lunch!.price;
    const score=useSoon&&!eatingNow||packNow?56:preparing?20+thrift+favorQuiet:strength+(atHome?8:3);
    const why=useSoon?"use-soon":preparing?"for-school":"kitchen";
    if(have("raw-fresh")&&fresh>now+23*MINUTE)
      add("cook-fresh",score+(fresh<=basic?4:-3),why,home,eatingNow?"eat-home":undefined);
    if(have("raw-basic")&&basic>now+23*MINUTE)
      add("cook",score,why,home,eatingNow?"eat-home":undefined);
  }
  // No general "go shopping" utility. A supply run is worthwhile when
  // the pantry cannot cover the next meals, at a moment she can come back.
  const basket=here==="supermarket";
  const errandTime=!onCampus&&!attending&&minute>=515&&minute<720||
    !schoolBreak&&minute>=960&&minute<1240||basket;
  if(!schoolBreak&&(errandTime&&!day.stayingForClub||urgent)){
    const stock=available(w,"raw-basic")+available(w,"raw-fresh")+Number(carry);
    const goingPast=!atHome&&tomorrowsClass&&minute>=960&&minute<1070;
    // Dinner, a morning meal and tomorrow's lunch can all draw on the
    // same shelf. If it is already a stop on the walk home, look that far.
    const roomForPack=available(w,"raw-basic")+config.economy!.offers.pantry!.pack!.count<=config.inventoryCaps["raw-basic"]!;
    const tripNeeded=stock<=(goingPast&&roomForPack?2:tomorrowsClass||minute<1080?1:0);
    const out=stock<1;
    if(tripNeeded&&(since("staples","fresh","pantry")>210||out)){
      const desire=(out&&eatingNow?strength+13:out?44:goingPast?33:29)+(basket?18:0);
      const one=w.quote?.("staples",now);
      const pack=w.quote?.("pantry",now);
      // Don't save five yuan by buying food which will spoil by morning.
      // This is a comparison, not a reservation of either shelf.
      const needAt=minute<730?756:minute<1080&&lastMeal>140?1108:1440+447;
      const tonight=out&&!carry&&tomorrowsClass&&seeksLunchbox&&lastMeal<210&&minute>=1080&&minute<1220;
      const firstUse=eatingNow&&out?45:tonight?Math.max(47,1167-minute):Math.max(47,needAt-minute);
      const useful=(until:number|null|undefined,portions=1)=>until===null||!!until&&
        until>now+(firstUse+(stock+portions-1)*(saving?11:8)*60)*MINUTE;
      const enoughLife=pack&&useful(pack.until,offers.pantry!.pack!.count);
      const worthIt=pack&&enoughLife&&debits>=pack.price&&pack.price<=
        (one?.price??offers.staples!.price)*offers.pantry!.pack!.count;
      if(worthIt)add("pantry",desire+7,"several-meals");
      if(one&&debits>=one.price&&useful(one.until)&&stock<=1)add("staples",desire,"one-meal");
      if(remaining>20&&debits>=130&&stock<=1&&(t.social??0)>45&&since("fresh")>1100&&minute<1130&&
        useful(w.quote?.("fresh",now)?.until))
        add("fresh",desire+10,"produce");
    }
    if(available(w,"soap")<=(saving?0:1)&&(basket||!have("soap"))&&since("restock-soap")>300&&
      (!saving||!out&&debits>=day.reserve+offers.soap!.price))add("restock-soap",basket?32:22,"toiletries");
  }
  return choices;
}
