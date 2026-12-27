import { available } from "../../life/actions.ts";
import { dayNumber, occurrence, plansNear } from "../../life/calendar.ts";
import { personalBias } from "../../life/goals.ts";
import { horizon, type Aim } from "../../life/horizon.ts";
import { location, matches, minuteOfDay, weatherAt, weekDay } from "../../life/places.ts";
import { lifeActor, type LifePlanning } from "../../life/runtime.ts";
import { MINUTE } from "../../life/types.ts";
import { DAY_MS } from "../../core/clock.ts";
import { STORY } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { firstEvening } from "./first-contact.ts";
import { breakfastErrand } from "./breakfast.ts";
import { intermission } from "./recess.ts";
import { freeTime } from "./free-time.ts";
import { eating, mealRhythm, packedSpots } from "./meal-rhythm.ts";
import { circulation } from "./map.ts";
import { checkoutMinutes, coffeeService } from "./shop-counter.ts";
import { bakeryBench,cafeTables, lunchService, lunchWait, roofBenches, takeSeat } from "./lunch-wave.ts";

const paidWants=["milk","pudding","buy-coffee","buy-novel","buy-ticket"];
const interiors=["sleep","rest","wash","shower","tidy","cups","laundry","store-note","read-note","listen-rain","listen-music","balcony-view"];
const schoolActivities=["track","rooftop","school-board","library-study","library-read"];
const outings=["park-run","park-bench","riverside","street-walk"];
const obligations=["morning-class","afternoon-class","morning-reading","pe"];
const lunchWindow={
  needs:[...eating,"buy-lunch"],
  optional:["sketch","read","field-stroll","rooftop","library-read","desk-rest"],
};
const completion=new Set([...eating,"eat-bread","cook","cook-fresh","sit-cafe","movie"]);
const weatherSensitive=new Set([...outings,"track","rooftop","laundry"]);
const breakBuffer=(care:number,tempo:number)=>Math.round(16*(.85+(care-50)*.028-tempo*.26))/16;
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(x,hi));

/** A fresh horizon at each ordinary life wake, not a daily script. The
 * contents of the desk, the people in the room and the remaining time
 * may all have changed since someone headed out for lunch. */
export function withTownDay(inner?:LifePlanning):LifePlanning{
  return (ctx,w,finished)=>{
    const previous=inner?.(ctx,w,finished)??{candidates:[],after(){}};
    if(w.env.circulation!==circulation)return previous;
    const {config,person:p,actor,now,env}=w,t=p.traits,role=config.actors[actor]!;
    const home=role.place,here=p.place,atHome=home===here;
    const day=dayNumber(now),minute=minuteOfDay(now),weekday=weekDay(day)>0&&weekDay(day)<6;
    if(p.rhythm?.day!==day){
      const drift=()=>2*ctx.random()-1;
      p.rhythm={day,tempo:drift(),outward:drift(),focus:drift()};
    }
    const {tempo,outward,focus}=p.rhythm;
    const schedule=plansNear(role,p,now).sort((a,b)=>a.start-b.start);
    const dates=schedule.filter(s=>s.start>=day*DAY_MS&&s.start<(day+1)*DAY_MS&&obligations.includes(s.id));
    const attending=dates.some(s=>s.end>now);
    const morningClass=dates.some(s=>s.start<day*DAY_MS+720*MINUTE&&s.end>now);
    const tomorrowsClass=role.weekly.some(s=>obligations.includes(s.id)&&!!occurrence(p,day+1,s));
    const openMorning=attending&&!morningClass&&minute>=450&&minute<655&&
      dates.every(s=>s.start-now>105*MINUTE);
    const onCampus=matches(config,here,"school"),openAfternoon=dates.some(s=>s.id==="afternoon-class"&&s.start>now);
    const schoolBreak=onCampus&&openAfternoon&&minute>=655;
    const recent=p.recent!;
    const since=(...ids:string[])=>(now-Math.max(...ids.map(id=>recent[id]??-Infinity)))/MINUTE;
    const energy=p.attributes.energy!,ease=p.mood.immediate.ease!;
    const sober=t.responsible??50,social=t.social??32;
    const story=ctx.getAttribute(STORY) as StoryState;
    const appointments=Object.values(story.active).flatMap(({slot,status,definition,version})=>{
      if(status!=="active"||!slot?.actors.includes(actor)||slot.absent?.includes(actor)||slot.end<=now||slot.stage==="actual")return [];
      if(slot.stage==="travel"||!slot.commitment||
        story.observations.some(o=>o.observer===actor&&o.fact===slot.commitment))return [slot];
      // Some authored invitations record the decision without a separate
      // notification. Only a participant who made that decision can use it.
      const fact=story.facts.find(f=>f.id===slot.commitment);
      const node=(fact?.data as {node?:string}|null)?.node;
      const step=node?story.definitions[definition+"@"+version]?.nodes[node]:undefined;
      return fact?.kind==="accept"&&(step?.score?.actor===actor||step?.consents?.some(c=>c.actor===actor))?[slot]:[];
    });
    // No off-site reading of another character's thoughts, inventory or route.
    const known=story.relationships[actor]??{};
    const company=location(p)?Object.entries(known).reduce((s,[other,feeling])=>
      other!==actor&&w.peerPlace(other)===here?s+(feeling-33)/30:s,0):0;
    const date=new Date(now);
    // Count only food on hand, never a possible family transfer or a
    // discount that hasn't happened. Later stress can still break this plan.
    const pantry=config.economy!.offers.pantry!;
    const portion=pantry.price/pantry.pack!.count;
    const daysLeft=Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)/DAY_MS-day;
    const servings=["raw-basic","raw-fresh","packed-meal","bento"].reduce((n,key)=>n+available(w,key),0);
    const remaining=(available(w,"cny")+portion*servings)/daysLeft;
    // Three days of main meals before discretionary shopping, or the
    // remaining meals before the month turns. One or two portions cost
    // the price of singles, not a fraction of an unopened savings pack.
    const stillDue=(start:number)=>minute<start||since(...eating)>minute-start?1:0;
    const need=Math.max(0,Math.min(6,(daysLeft-1)*2+stillDue(670)+stillDue(1020))-servings);
    const count=pantry.pack!.count;
    const reserve=Math.floor(need/count)*pantry.price+(need%count)*config.economy!.offers.staples!.price;
    // A distant student budgets for the usual rush. Inside the canteen
    // she can actually see who is already queueing. Reserve no money or tray.
    let orderMinutes=5;
    const shop=config.places[here]?.category==="shop";
    const paying:number[]=[];
    const occupied=new Map<string,number>();
    if(location(p)&&(shop||config.places[here]?.seats)){
      let queue=here==="canteen"?lunchWait(weekDay(day),minute):0;
      for(const id of Object.keys(config.actors)){
        if(id===actor||w.peerPlace(id)!==here)continue;
        const present=lifeActor(ctx,id).active;
        const seated=present.find(r=>r.seat);
        if(seated)occupied.set(seated.seat!,known[id]??32);
        const run=present.find(r=>config.actions[r.id]!.purchase);
        if(!run)continue;
        const left=(run.segmentStart-run.elapsed+run.duration-now)/MINUTE;
        if(shop)paying.push(left);
        else if(run.id==="buy-lunch")queue=Math.max(queue,left);
      }
      if(here==="canteen")orderMinutes=Math.ceil((Math.max(.75,queue)+lunchService)*16)/16;
    }
    const atCounter=(id:string,aim:Aim)=>{
      const def=config.actions[id]!;
      if(!paying.length||!def.purchase||here!==def.place)return aim;
      const minutes=checkoutMinutes(aim.minutes??def.minutes,paying,here==="cafe"?coffeeService:undefined);
      return {...aim,minutes};
    };
    const upcoming=schedule.filter(s=>s.end>now&&!p.plans[s.key]&&energy>=(s.entry.minimumEnergy??0));
    const stayingForClub=onCampus&&upcoming.some(s=>s.start-now<45*MINUTE&&
      !obligations.includes(s.id)&&matches(config,s.entry.place,"school"));
    const workout=upcoming.find(s=>s.entry.action==="track"&&s.start-now<40*MINUTE);
    const justRan=since("track","park-run");
    const training=upcoming.some(s=>s.entry.action==="track"&&s.start<(day+1)*DAY_MS);
    const runToday=justRan>Math.max(600,minute)&&!training;
    const seat=config.places[here]?.seats&&location(p)?
      takeSeat(occupied,social,ease,outward,here==="bakery"?bakeryBench:here==="cafe"?cafeTables:here==="rooftop"?roofBenches:undefined):undefined;
    const returning=p.suspended.find(r=>r.returnAt!==undefined&&r.returnAt>now);
    const nextClass=dates.find(s=>s.start>=now);
    const counterMinute=minute<460&&morningClass?breakfastErrand(w,home,nextClass):420;
    const food=mealRhythm({w,minute,home,atHome,onCampus,schoolBreak,attending,tomorrowsClass,
      ease,remaining,reserve,since,orderMinutes,stayingForClub,counterMinute},seat);
    const tray=food.get("eat-lunch");
    if(tray&&seat&&here==="canteen")tray.seat=seat;
    const proposed=new Map(food);
    const urgent=energy<config.attributes.needs.sleep!.urgent;
    const before=nextClass?(nextClass.start-now)/MINUTE:Infinity;
    const lowFunds=remaining<16||!!p.statuses["reduced-budget"];
    const rain=(place:string)=>weatherAt(config,env,place)==="rain";
    const allowed=(id:string)=>since(id)>=(config.actions[id]!.auto?.cooldown??0);
    const wish=(id:string,score:number,purpose:string,where?:string,extra?:Partial<Aim>)=>{
      proposed.set(id,{score:score+personalBias(config.personal?.[actor],p,id,w.goal),
        source:"day:"+purpose,...(where?{place:where}:{}),...extra});
    };
    // A quiet buffer varies with readiness and the length of the transfer.
    // The engine will wake at the departure calculated from this position.
    const spare=(sober-40)/5+tempo*2.27;
    const dawn=attending||minute>900&&tomorrowsClass;
    const morning=dawn?Math.round(412-spare*4+tempo*19):Math.round(471-spare*3+tempo*35);
    const bedtime=Math.round((dawn?1342:1374)+tempo*33+(t.fitness??43)*.15-sober*.08);
    const sleepyAt=bedtime-clamp(Math.round((80-p.attributes.conditioning!)*.49),0,33);
    const sleepWindow=minute>=1230||minute<325;
    const windDown=minute>=1200||minute<336;
    const untilMorning=morning+(minute>=1230?1440:0)-minute;
    proposed.set("sleep",null);proposed.set("rest",null);
    if(sleepWindow&&untilMorning>118&&since("sleep")>600){
      const minutes=Math.round(clamp(untilMorning,120,604));
      const fatigue=Math.max(0,40-energy);
      const pressure=minute<325?115:45+(minute-bedtime)*1.22+fatigue*1.8;
      if(minute>=sleepyAt||minute<325||energy<9)wish("sleep",Math.max(pressure,urgent?73:25),"bedtime",home,{minutes,urgent});
    }else if(!sleepWindow&&minute>=340&&minute<1230&&energy<49&&since("rest")>100&&
        (atHome||!attending&&!onCampus||urgent&&!openAfternoon))
      wish("rest",Math.max(10,54-energy)+(urgent?24:0),"catch-breath",home);
    // Warm-up is time on the ground, not training credit. Cooling down
    // belongs to the exercise that actually finished, not a PE notice.
    if(config.places[here]!.facilities?.includes("track")&&location(p)){
      if(workout&&workout.entry.place===here&&workout.start-now>=.5*MINUTE&&since("warm-up")>45)
        wish("warm-up",54,"limber-up",here,{minutes:Math.min(6,(workout.start-now)/MINUTE),flexible:true});
      if(justRan<.25&&since("cool-down")>15)
        wish("cool-down",93,"recover",here,{
          minutes:clamp(Math.round(16*(2.1+(66-energy)*.046-.86*tempo+focus*.47))/16,1.25,5),flexible:true});
    }
    // Keep the morning empty enough to wash and eat. She can actually
    // make up her mind to skip one, or miss a lesson when she is unwell.
    if(atHome&&minute>=330&&minute<536&&since("wash")>390)wish("wash",food.get("eat-bread")||food.get("loaf")?85:48,"morning",home);
    if(atHome&&minute>=1150&&minute<1340&&since("wash","shower")>350)wish("wash",30,"night",home);
    if(atHome&&minute>=355&&minute<504){
      if(!rain(home)&&since("balcony-view")>730&&outward>-.2)
        wish("balcony-view",20+7*tempo,"morning-light",home);
      if((t.detective??0)>45&&available(w,"novel")&&since("read")>455)
        wish("read",20+13*focus,"before-school",home);
      if(available(w,"headphones")&&since("listen-music")>500)
        wish("listen-music",19-10*focus,"morning-music",home);
      if(!rain(home)&&since("laundry")>4300&&p.attributes.cleanliness!<84)
        wish("laundry",28,"drying",home);
    }
    if(onCampus&&here==="classroom"){
      const release=since("morning-class","afternoon-class")<.1;
      const changing=workout&&before>2&&before<=15;
      if((release||changing||before>1&&before<15||openMorning&&since("walk")<1)&&since("sort-notes")>85)
        wish("sort-notes",release?85:25,"books",here,{minutes:clamp(Math.round(16*(2.6+spare*.32+(60-energy)*.025+tempo*1.4+focus*.77))/16,1.25,6),flexible:true});
    }
    if(openMorning&&onCampus&&energy>27){
      if(available(w,"novel")&&allowed("read"))wish("read",.51*(t.detective??12)+focus*15,"unexpected-break","classroom");
      if(available(w,"sketchbook")&&allowed("sketch"))wish("sketch",.4*(t.sketch??10)+outward*8,"unexpected-break","classroom");
      if((t.detective??0)>56&&since("library-read")>510)
        wish("library-read",.43*t.detective!+9*focus,"free-period");
    }
    if(schoolBreak&&minute>=710){
      const calm=ease<39;
      const stretched=since("field-stroll","rooftop","track")<90;
      const reading=since("read","library-read","sketch")<90;
      const reset=since("desk-rest")>138;
      const rest=18+Math.max(0,65-energy)*.74-outward*9-focus*5+(calm?2:0);
      if(reset&&(energy<63||outward<.3||stretched||reading))
        wish("desk-rest",rest,"quiet",undefined,{urgent});
      if(!stretched&&!reading&&energy>21){
        const walking=(t.fitness??25)*.36+social*.19+outward*16;
        if(!rain("field")&&since("field-stroll")>1240&&walking>13)
          wish("field-stroll",walking,"playground");
        const air=(t.resolve??39)*.35+(calm?9:0)-Math.max(0,company)*4+outward*10-focus*9;
        if(!rain("rooftop")&&since("rooftop")>1380&&air>18)
          wish("rooftop",air,"air");
      }
      if(!reading&&energy>20){
        if((t.detective??0)>40&&since("library-read")>482)
          wish("library-read",.41*t.detective!+(calm?4:0)+(w.goal?.("shi-score")?7:0)+9*outward-6*focus,"shelves");
        if(available(w,"sketchbook")>0&&since("sketch")>290)
          wish("sketch",.56*(t.sketch??15)+(rain("school")?6:0)+focus*13,"sketchbook","classroom");
        if(available(w,"novel")>0&&allowed("read"))
          wish("read",.55*(t.detective??18)+Math.max(0,company)+focus*12,"paperback","classroom");
      }
    }
    if(returning&&onCampus){
      const taken=here==="classroom"&&Object.keys(config.actors).some(id=>id!==actor&&w.peerPlace(id)===here&&
        lifeActor(ctx,id).active.some(r=>r.id==="window-break"));
      intermission(w,returning.returnAt!,company,taken,since,proposed);
    }
    const free=freeTime({w,minute,home,atHome,onCampus,attending:attending&&!openMorning,
      dayOff:!dates.length||openMorning,
      tomorrowsClass,since,wish});
    // Only the protagonist has the existing household agreement and
    // one-time transfer. No new balance, allowance or free meal is created.
    if(role.role==="protagonist"&&atHome&&minute>=1080&&minute<1290&&
      available(w,"cny")<25&&since("family-call")===Infinity&&available(w,"phone")>0)
      wish("family-call",32+Math.max(0,18-available(w,"cny")),"ask-family",home);

    const breaks=[...free.wake,330,357,418,420,counterMinute,494,558,697,710,720,800,1020,1054,1120,1160,1204,1240,1287,sleepyAt,bedtime,1420].sort((a,b)=>a-b);
    const next=day*DAY_MS+(breaks.find(t=>t>minute)??1440)*MINUTE;
    // Finish looking around, then head straight back rather than crossing
    // the library just to wait at another desk for a couple of minutes.
    const headBack=returning&&here==="library"&&since("shelf-break")<15;
    // A reply can change her mood and cause another wake without advancing time.
    const opening=actor==="lead"&&now===firstEvening&&(!p.decision||
      p.active.some(r=>r.id===config.waitAction&&r.serial===0&&r.start===now));
    const plan=horizon(w,{
      next,hours:free.hours,...(schoolBreak?{protect:lunchWindow}:{}),
      appointments,
      buffer:s=>returning&&s.key===returning.plan?
        (headBack?(returning.returnAt!-now)/MINUTE:breakBuffer(sober,tempo)):
        s.entry.action==="track"?clamp(Math.round(16*(1.55+(t.fitness??30)*.019-spare*.07+focus*.52-tempo*1.1))/16,.75,4.75):s.id==="morning-reading"?Math.round(3+spare*1.42):
        s.entry.important?Math.max(2,Math.round(spare)):1,
      commitment:r=>{
        if(r.origin)return 85;
        if(r.plan)return schedule.some(s=>s.key===r.plan&&s.entry.important)?95:54;
        if(r.id==="sleep")return 92;
        if(completion.has(r.id))return 82;
        if(r.id==="sort-notes")return 70;
        if(r.id==="family-call")return 74;
        if(r.id==="idle")return 0;
        if(r.id==="desk-rest")return 61;
        return 76;
      },
      offer(id,ordinary){
        // The first unheld wake resumes ordinary choices.
        if(opening)return id===config.waitAction?{score:0,minutes:3,flexible:true}:null;
        if(id===config.waitAction){
          // The next bell is already on the calendar. No dummy job or
          // independent completion record for waiting at one's desk.
          if(returning&&here==="classroom")return null;
          if(here==="bakery"&&morningClass&&nextClass&&before<=45)
            return {place:nextClass.entry.place,score:12,source:"day:on-the-way",flexible:true};
          if(schoolBreak&&here!=="classroom"&&before>7)
            return {place:"classroom",score:10,source:"day:back-to-desk",flexible:true};
          if(!atHome&&(!attending||openMorning)&&!p.venueHold&&!stayingForClub)
            return {place:home,score:windDown?42:free.returnHome,source:"day:homeward",flexible:true};
          return {score:0,flexible:true};
        }
        if(id==="drink"&&ordinary!==null&&p.attributes.water!>19&&
          !config.places[here]!.facilities?.includes("water"))return null;
        if(proposed.has(id)){
          const aim=proposed.get(id);
          if(!aim)return null;
          if(schoolBreak&&(id==="eat-home"||id==="eat-bento")){
            const spots=packedSpots(w,aim,company,seat);
            if(id===w.arrivedFor)for(const option of spots)if(option.place===here)option.score+=28;
            return spots;
          }
          return atCounter(id,{...aim,score:aim.score+(id===w.arrivedFor?28:0)});
        }
        if(ordinary===null)return null;
        const action=config.actions[id]!;
        if(stayingForClub&&id!=="drink"&&!schoolActivities.includes(id)&&!["read","sketch","homework","drink-milk","eat-pudding"].includes(id))return null;
        if(id==="drink")return {score:ordinary,urgent:p.attributes.water!<=23};
        if(energy<16||minute<333||minute>1345)return null;
        if((id==="track"||id==="park-run")&&!runToday)return null;
        if(schoolBreak&&!["drink-milk","eat-pudding"].includes(id))return null;
        if(interiors.includes(id)&&!atHome&&!openMorning&&(attending||minute<1020))return null;
        if(schoolActivities.includes(id)&&(!onCampus||!weekday||minute>1050))return null;
        if(paidWants.includes(id)&&(lowFunds||remaining<19&&["buy-ticket","buy-novel","buy-coffee"].includes(id)))return null;
        if(id==="wash"&&(!atHome||since("shower")<400||minute>1000&&p.attributes.cleanliness!>88)||
          id==="shower"&&(since("wash")<120||p.attributes.cleanliness!>86&&since("shower")<5*1440))return null;
        if(id==="read-note"&&since("store-note")<780||id==="store-note"&&since("read-note")<510)return null;
        if(id==="tidy"&&p.attributes.order!>80||id==="laundry"&&minute>1065)return null;
        if(id==="library-study"&&since("homework")<190||id==="homework"&&since("homework","library-study")<542)return null;
        if(weatherSensitive.has(id)&&rain(action.place??here))return null;
        if(morningClass&&!onCampus&&minute<570)return null;
        if(id==="buy-ticket"&&minute>=1040)return null;
        const aim=free.score(id,ordinary+(id==="track"&&onCampus?social*.09:0));
        if(aim&&id==="sit-cafe"&&here==="cafe"&&seat)aim.seat=seat;
        return aim&&atCounter(id,aim);
      }
    });
    return {...previous,day:plan};
  };
}
