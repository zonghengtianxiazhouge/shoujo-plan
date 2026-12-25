// Run the shipped world, not a schedule fixture. No dialogue, external
// service, administrative gift, time-of-day rewrite or edited save.
import { officialTown } from "../src/app/town-session.ts";
import { eating } from "../src/content/town/meal-rhythm.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { dayNumber } from "../src/life/calendar.ts";
import { matches,weekDay } from "../src/life/places.ts";
import { MINUTE } from "../src/life/types.ts";

const town=officialTown(),life=town.config.life;
const [, ,span="12",version="aoniwa",...seeds]=process.argv;
if(!["aoniwa","school"].includes(version)||!Number.isInteger(+span)||+span<1)throw Error("日数与版本：12 aoniwa 或 12 school，可附多个种子");
for(const seed of seeds.length?seeds.map(Number):[20261206]){
  const e=town.start(seed,version);
  const start=dayNumber(e.nowMs);
  const actors=Object.keys(life.actors);
  const summary={seed,version,weekdays:0,meals:0,locations:{},leftSchool:0,late:0,finished:0,
    dryRuns:0,mealsMissed:[],daysWithoutFood:[],walkMinutes:0,mornings:0,breakfasts:{},familyCalls:0,orderFailures:0};
  const lows=actors.map(()=>Infinity);
  for(let d=0;d<Number(span)&&!e.ended;d++){
    e.advanceVirtual(DAY_MS);
    actors.forEach((actor,i)=>{
      lows[i]=Math.min(lows[i],e.attribute("life.person."+actor).resources.cny);
    });
  }
  const journal=e.snapshot().journal.filter(h=>h.id==="life.action").map(h=>({...h.payload,t:h.atMs}));
  const until=dayNumber(e.nowMs);
  for(const actor of actors){
    const changes=journal.filter(h=>h.actor===actor);
    const begins=changes.filter(h=>h.phase==="start"||h.phase==="resume");
    const ends=changes.filter(h=>h.phase==="complete");
    const food=ends.filter(h=>eating.includes(h.action));
    const fed=ends.filter(h=>h.action==="eat-bread"||eating.includes(h.action));
    const am=summary.breakfasts[actor]={meals:0,slices:0,atWindow:0};
    const stops=new Map(changes.filter(h=>["complete","fail","interrupt"].includes(h.phase)).map(h=>[h.serial,h]));
    summary.familyCalls+=ends.filter(h=>h.action==="family-call").length;
    summary.orderFailures+=changes.filter(h=>h.phase==="fail"&&life.actions[h.action].purchase).length;
    summary.dryRuns+=begins.filter((h,i)=>h.action==="walk"&&begins[i+1]?.action==="walk"&&begins[i+1]?.destination===h.place).length;
    for(let day=start+1;day<=until;day++){
      const t=DAY_MS*day,noon=t+720*MINUTE,bell=t+810*MINUTE;
      const label=actor+":"+new Date(t).toISOString().slice(0,10);
      if(e.nowMs>=t+630*MINUTE){
        summary.mornings++;
        const meal=fed.find(h=>h.t>=t+300*MINUTE&&h.t<t+630*MINUTE);
        if(meal)am.meals++;
        if(meal?.action==="eat-bread")am.slices++;
        if(meal?.place==="bakery")am.atWindow++;
      }
      if(day!==until&&!food.some(h=>h.t>=t&&h.t<t+DAY_MS))summary.daysWithoutFood.push(label);
      if([0,6].includes(weekDay(day))||e.nowMs<bell+150*MINUTE)continue;
      summary.weekdays++;
      const lunch=food.find(h=>h.t>=noon&&h.t<bell);
      if(!lunch)summary.mealsMissed.push(label);
      else{
        summary.meals++;
        const k=lunch.place;summary.locations[k]=(summary.locations[k]??0)+1;
      }
      const trips=begins.filter(h=>h.action==="walk"&&h.t<bell&&stops.get(h.serial)?.t>noon);
      if(trips.some(h=>matches(life,h.place,"school")&&!matches(life,h.destination,"school")))summary.leftSchool++;
      for(const h of trips)summary.walkMinutes+=(Math.min(stops.get(h.serial).t,bell)-Math.max(noon,h.t))/MINUTE;
      const period=begins.find(h=>h.t===bell&&h.action==="afternoon-class");
      if(!period)summary.late++;
      if(period&&stops.get(period.serial)?.phase==="complete"&&stops.get(period.serial).t===bell+150*MINUTE)summary.finished++;
    }
  }
  console.log(JSON.stringify({...summary,walkMinutes:+(summary.walkMinutes/summary.weekdays).toFixed(2),
    lastDay:new Date(e.nowMs).toISOString().slice(0,10),ended:e.ended,lowestEveningCash:lows}));
}
