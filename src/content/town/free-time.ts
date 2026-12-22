import { available,type ActionWorld } from "../../life/actions.ts";
import { route,weatherAt } from "../../life/places.ts";
import { MINUTE,type Interval } from "../../life/types.ts";
import type { Aim } from "../../life/horizon.ts";

const longStops=["riverside","street-walk","park-bench","park-run","track","sit-cafe","movie","browse-books","library-read"];
const outdoors=["riverside","street-walk","park-bench","park-run","track","rooftop"];
const trips=new Set([...outdoors,"milk","pudding","buy-coffee","buy-novel","buy-ticket","browse-books","library-read"]);
const treats=["milk","pudding","buy-coffee"];
const study=["homework","library-study","team-project"];
const homeActivities=["cook","cook-fresh","wash","shower","tidy","cups","laundry","rest","listen-music","phone-time","school-kit","run-notes"];
const dayOff:Record<string,Interval>={
  homework:[536,1270],sketch:[504,1300],read:[484,1320],"listen-music":[512,1285],laundry:[506,1065],tidy:[536,1260],
  "park-run":[493,1060],riverside:[548,1100],"street-walk":[545,1140],"park-bench":[530,1080],
  "browse-books":[575,1120],"buy-novel":[575,1140],"buy-coffee":[607,1120],"buy-ticket":[669,1040],
  milk:[595,1120],pudding:[590,1120],
};

// The decision to leave a comfortable room is different from a stop a
// minute out of the way on the walk home. These are today's alternatives,
// never a sequence to exhaust. Only completed activities count as a visit.
type FreeTime={
  w:ActionWorld;minute:number;home:string;onCampus:boolean;atHome:boolean;
  dayOff:boolean;tomorrowsClass:boolean;attending:boolean;since:(...ids:string[])=>number;
  wish:(id:string,score:number,purpose:string,where?:string,extra?:Partial<Aim>)=>void;
};
export function freeTime(day:FreeTime){
  const {w,minute,home,onCampus,atHome,attending,tomorrowsClass,since,wish}=day;
  const {config,env,actor,now,person:p}=w,{tempo,outward,focus}=p.rhythm!;
  const e=p.attributes.energy!,t=p.traits,social=t.social??32;
  const here=p.place;
  const off=day.dayOff;
  const morning=minute>=360&&minute<490;
  const evening=minute>=1080;
  const free=off?minute>490:!attending&&minute>=960;
  const ran=since("park-run","track")<minute;
  const practiced=since(...study)<minute;
  const settled=atHome&&minute>960&&(
    since(...homeActivities)<minute-960||practiced&&since(...study)<since("walk")||since("walk")<minute-960);
  const inclement=weatherAt(config,env,home)==="rain";
  const unwinding=15+(inclement?5:0)+Math.max(0,55-e)*.32-9*outward-focus*3;
  const returnHome=free?Math.max(8,unwinding+(evening?10:0)):9;
  const wake:Array<number>=[];
  const later=(at:number)=>{const m=Math.round(at);wake.push(m);return minute>=m;};
  if(atHome&&e>13){
    // Do not turn looking at a phone into a conversation, a promise,
    // reading someone's message or a completed study / training credit.
    const relax=off&&minute>=510&&minute<1050;
    const screen=t.screen??0;
    const breakAt=1162+tempo*43+focus*39;
    const checking=morning&&minute>389&&tempo>.15&&since("wash")<80;
    if((relax||checking||later(breakAt)&&minute<1320)&&available(w,"phone")&&
       since("phone-time")>(checking?500:relax?208:160)&&since("rest","listen-music")>27){
      const pull=screen*.29+social*.165-focus*7+Math.max(0,49-e)*.18;
      if(pull>9||since("idle")<2)
        wish("phone-time",10+pull,"unwind",home,{
          minutes:Math.max(6,Math.round((checking?8:relax?29:21)+screen*.206+tempo*5-focus*3)),...(checking?{flexible:true}:{})});
    }
    if(tomorrowsClass&&later(1179+tempo*28-focus*30)&&minute<1320&&since("school-kit","prepare")>790)
      wish("school-kit",(t.responsible??42)*.33+focus*6,"schoolbag",home,{minutes:Math.round(10+3*focus-2*tempo)});
    if(ran&&minute<1300&&since("run-notes")>minute&&since("track","park-run")>28&&
       (t.fitness??0)+focus*12+(t.resolve??30)*.12>64)
      wish("run-notes",19+8*focus,"training-notebook",home,{minutes:Math.round(13+focus*3+tempo*4)});
    if(!morning&&minute<1300&&(relax||later(1173+tempo*21))){
      const settle=Math.round((relax?52:39)+focus*12-outward*5);
      // Borrow the actual objects she has, not an automatic supply of
      // novels, headphones, art materials, tickets or paid entertainment.
      if(available(w,"novel")&&since("read")>335&&(t.detective??22)+focus*20>24)
        wish("read",20+focus*9+(t.detective??15)*.21,"keep-reading",home,{minutes:settle+8});
      if(available(w,"sketchbook")&&since("sketch")>281&&focus+outward*.3>-.59)
        wish("sketch",17+focus*11+(t.sketch??0)*.24,"draw-at-home",home,{minutes:settle});
      if(available(w,"headphones")&&since("listen-music")>307)
        wish("listen-music",21-focus*8+(t.music??0)*.22,"records",home,{minutes:Math.round(42-focus*9-tempo*6)});
    }
  }
  const lastStop=since(...longStops);
  const alreadyOut=lastStop<(off?169:Math.max(0,minute-954));
  const routeTime=(a:string,b:string,at:number)=>a===b?0:route(config,env,a,b,at,actor)?.travelMinutes??Infinity;
  let direct:number|undefined;
  function score(id:string,value:number):Aim|null{
    const arrival=id===w.arrivedFor;
    const def=config.actions[id]!;
    // A look through the baker's window is not half an hour on the river.
    // The same pace and inclination survive the short walk to the entrance.
    const linger=outward*1.19-tempo*.81;
    const amble=id==="street-walk"?4.5+linger*.731:id==="riverside"?10.5+linger*2.33:
      id==="park-bench"?14-focus*2.1-tempo*2.2:undefined;
    const minutes=amble?Math.round(amble*16)/16:def.minutes;
    if((id==="sit-cafe"&&here==="cafe"||id==="movie"&&here==="cinema")&&
       since(id==="sit-cafe"?"buy-coffee":"buy-ticket")<5)
      return {score:88};
    if(!arrival&&free){
      if(id==="homework"||id==="library-study"){
        if(practiced)return null;
        // The desk at school is convenient, but quiet at home, tiredness,
        // a group session, or the wish to leave can win today.
        const later=minute>1090;
        const ready=focus*16-outward*9+Math.min(6,(e-52)*.47);
        const desk=id==="homework"&&(!onCampus||ready<2)&&!atHome;
        if(id==="library-study"&&ready<3)return null;
        const aim=value+(later?17:0)+(id==="library-study"?ready+8:ready*.57)
          +(tomorrowsClass?3:-7)-(desk?13:0)-(off&&minute<850&&focus<0?27:0);
        return aim>0?{score:aim,...(desk?{place:home}:{})}:null;
      }
      if(id==="school-board"&&outward+tempo*.44<-.16)return null;
      if(id==="sketch"&&onCampus&&(focus<.08||e<42))return null;
      if(id==="listen-music"&&!atHome&&outward>.4)return null;
    }
    if(!arrival&&trips.has(id)){
      const to=def.place!;
      if(!free||attending)return null;
      if(atHome&&(evening||settled&&(minute>=1035||outward<.62)))return null;
      if(!atHome&&evening&&since("eat-home","eat-bento")<minute-1050)return null;
      const treat=treats.includes(id);
      const outdoor=outdoors.includes(id);
      const books=id==="buy-novel"||id==="browse-books"||id==="library-read";
      if(treat&&since(...treats)<780)return null;
      if(amble&&since("riverside","street-walk","park-bench")<451)return null;
      // She may keep browsing at the till. Once home with a new novel
      // the very same shop is not a fresh excursion a minute later.
      if(id==="browse-books"&&here!==to&&since("buy-novel")<240)return null;
      if(books&&since("browse-books","library-read")<240&&id!=="buy-novel")return null;
      if(outdoor&&ran&&id!=="rooftop")return null;
      if((id==="park-run"||id==="track")&&since("park-run","track")<1520&&outward<.16)return null;
      const extra=to===here?0:routeTime(here,to,now);
      if(!Number.isFinite(extra))return null;
      const tail=id==="buy-coffee"?config.actions["sit-cafe"]!.minutes:id==="buy-ticket"?config.actions.movie!.minutes:0;
      const back=routeTime(to,home,now+(extra+minutes+tail)*MINUTE);
      if(!Number.isFinite(back))return null;
      direct??=routeTime(here,home,now);
      const detour=Math.max(0,extra+back-direct);
      if(alreadyOut&&here!==to&&(outward<.49||detour>2.64||lastStop<34&&!treat))return null;
      if(minute>=1000&&minute+minutes+tail+extra+back>1128+tempo*13&&p.attributes.satiety!<64)return null;
      // A familiar pleasure can wait. A real goal, curiosity in fine
      // weather or merely being close by can still carry the day.
      const last=since(id);
      const novelty=last<1900?-11:last<3100?-4:last<4300?0:5;
      const outside=outward*(outdoor?21:12)+(inclement?-9:0);
      const mood=(books?focus*13:outdoor?-focus*6:-focus*3)+(outdoor?(e-50)*.183:0);
      const longing=off&&minute>757&&lastStop>319&&last>1420?12:0;
      value+=novelty+outside+mood+longing-(alreadyOut?15:0)-(atHome?off?3:7:0)-Math.max(0,detour-1)*(off?1.14:1.61);
      if(off&&minute<646&&tempo>.16&&id!=="park-run")value-=14;
      if(amble&&lastStop<432&&outward<.32)value-=10;
      if(value<(atHome?off?7:10:3))return null;
    }
    // Arrival gives the trip's own purpose priority over opening a new
    // activity. Closures, weather, stock, needs and commitments still apply.
    const dwell=id==="buy-ticket"?config.actions.movie!.minutes:id==="buy-coffee"?config.actions["sit-cafe"]!.minutes:0;
    return {score:arrival?Math.max(79,value):value,...(amble?{minutes}:{}),
      ...(!onCampus&&(id==="homework"||id==="sketch")?{place:home}:{}),...(dwell?{followMinutes:dwell}:{})};
  }
  return {score,returnHome,wake,hours:off?dayOff:{}};
}
