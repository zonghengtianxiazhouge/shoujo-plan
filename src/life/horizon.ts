import { pending, plansNear } from "./calendar.ts";
import { departure, inInterval, location, open, route } from "./places.ts";
import { MINUTE } from "./types.ts";
import type { Interval, Run } from "./types.ts";
import { actionBlock, conflicts, type ActionWorld, type Choice } from "./actions.ts";

type Period=ReturnType<typeof plansNear>[number];
export type Aim={
  score:number; place?:string; minutes?:number;
  /** A purchase is only worth making when there is also time to use it. */
  followMinutes?:number;
  /** Time the currently held supply becomes unusable, if perishable. */
  useBefore?:number;
  flexible?:boolean;
  urgent?:boolean;
  source?:string;
  seat?:string;
};
export type DayPolicy={
  next:number;
  /** Interest hours may differ on a day off. Store hours never do. */
  hours?:Readonly<Record<string,Interval>>;
  /** Leave the last feasible window for one of these needs open. */
  protect?:{needs:readonly string[];optional:readonly string[]};
  buffer:(slot:Period)=>number;
  appointments:readonly {start:number;end:number;place:string;depart:number}[];
  offer:(id:string,ordinary:number|null)=>Aim|Aim[]|null;
  commitment:(run:Run)=>number;
};
export type Horizon=ReturnType<typeof horizon>;

// Arrival times (e.g. 18:14:30.000 after a queue at .667) are integral
// milliseconds. Minutes are a planning unit, not a fractional save clock.
export const spanMs=(minutes:number)=>Math.round(minutes*MINUTE);

// Work BACK from the next place she expects to be. Waiting somewhere isn't
// attendance; getting a route isn't a promise or a reservation. Both the
// calendar and a previously accepted appointment can still be changed.
export function horizon(w:ActionWorld,policy:DayPolicy){
  const {now,config,person,actor,env}=w,here=location(person);
  const periods=pending(plansNear(config.actors[actor]!,person,now),person,now,env.circulation);
  const upcoming=periods.map(s=>({place:s.entry.place,start:s.start,buffer:spanMs(policy.buffer(s)),key:s.key}));
  const dates=policy.appointments.filter(s=>now<s.end).map(s=>({...s,buffer:0,key:null}));
  const nextStop=[...upcoming,...dates].sort((a,b)=>a.start-b.start).find(s=>
    open(config,env,s.place,Math.max(s.start,now),actor));
  const departures=new Map<string,number>();
  let next=policy.next;
  const until=(from:string,stop:NonNullable<typeof nextStop>)=>{
    const by=stop.start-(from===stop.place?0:stop.buffer);
    const leave=departure(config,env,from,stop.place,by,actor);
    // The story scheduler dispatches an appointment, not the weekly calendar.
    if("depart" in stop&&stop.depart<leave)
      return route(config,env,from,stop.place,stop.depart,actor)?stop.depart:-Infinity;
    return leave;
  };
  if(here)for(const stop of upcoming){
    const time=until(here,stop);
    // A closed gate doesn't cause an immediate retry loop. A changed
    // timetable, live intervention or calendar boundary will wake her again.
    if(!Number.isFinite(time))continue;
    departures.set(stop.key,time);
    if(time>now)next=Math.min(next,time);
  }
  // Compare sequences only when the first pass has admitted the individual
  // actions. The return trip is timed from the *second* activity, not from
  // the current location. Nothing is queued and no stock changes hands.
  type Slot={place:string;start:number;end:number;deadline:number};
  const needs=new Map<Choice,Slot>(),extras=new Map<Choice,Slot>();
  function protect(pool: {choice:Choice;blocked?:string}[]){
    if(!needs.size||!extras.size)return;
    const viable:Slot[]=[];
    for(const {choice,blocked} of pool){
      const slot=needs.get(choice);
      if(slot&&!blocked&&!actionBlock(w,choice))viable.push(slot);
    }
    if(!viable.length)return;
    for(const p of pool){
      const first=extras.get(p.choice);
      if(!first||p.blocked)continue;
      const fits=viable.some(second=>{
        const leg=route(config,env,first.place,second.place,first.end,actor);
        if(!leg)return false;
        const start=first.end+leg.travelMinutes*MINUTE;
        const end=start+second.end-second.start;
        return end<=second.deadline&&open(config,env,second.place,end,actor);
      });
      if(!fits)p.blocked="last-window";
    }
  }
  function check(choice:Choice,aim?:Aim){
    if(!here||choice.plan)return;
    // The expected view or company can make one lunch seat preferable to
    // another, never a reason to walk out of an exam or break a promise.
    if(aim&&!aim.urgent&&conflicts(w,choice.id).some(r=>r.origin))
      return "keeping-commitment";
    const target=choice.destinationAction??choice.id;
    const def=config.actions[target]!;
    const dest=choice.route?.nodes.at(-1)??here;
    const arrival=now+(choice.route?.travelMinutes??0)*MINUTE;
    const duration=choice.resume?choice.resume.duration-choice.resume.elapsed:spanMs(aim?.minutes??def.minutes);
    const end=arrival+(choice.route&&aim?.flexible?0:duration),finish=end+spanMs(aim?.followMinutes??0);
    const hours=policy.hours?.[target]??def.auto?.window;
    if(choice.route&&!aim?.source&&hours&&!inInterval(arrival,hours))return "past-window";
    if((def.place||def.facility||choice.route)&&!open(config,env,dest,finish,actor))return "closes-before-finish";
    let expiry=aim?.useBefore??Infinity;
    if(expiry<=finish)return "spoils-before-use";
    if(def.purchase){
      const sale=w.quote?.(def.purchase,end);
      if(!sale)return "sold-out";
      if(sale.until!==null)expiry=Math.min(expiry,sale.until);
      if(expiry<=finish)return "spoils-before-use";
    }
    let room=nextStop?until(dest,nextStop):Infinity;
    if(choice.route&&target===config.waitAction&&room-arrival<8*MINUTE)
      return "too-brief-to-settle";
    if(aim?.flexible&&!choice.route){
      // Only activities explicitly authored as elastic (e.g. looking over
      // the next lesson or waiting) may be shortened. Never a paid result.
      if(target!==config.waitAction)room=Math.min(room,next);
      if(room>now)choice.duration=Math.min(duration,room-now);
    }
    if(nextStop&&finish>room&&!aim?.urgent&&(choice.route||def.channels.includes("body"))){
      if(aim?.flexible&&room>arrival)return;
      if(target===config.waitAction&&!choice.route)return;
      return !Number.isFinite(room)?"no-return-route":"not-enough-time";
    }
    if(policy.protect&&aim&&!aim.urgent&&nextStop&&!aim.flexible&&finish<=room){
      const slot={place:dest,start:arrival,end:finish,deadline:Math.min(room,expiry-1)};
      if(policy.protect.needs.includes(target))needs.set(choice,slot);
      if(policy.protect.optional.includes(target))extras.set(choice,slot);
    }
  }
  return {next,departures,protect:policy.protect?protect:undefined,hours:policy.hours,offer:policy.offer,commitment:policy.commitment,check};
}
