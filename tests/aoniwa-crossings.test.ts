import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { crossings,footways } from "../src/content/town/footways.ts";
import { circulation, survey } from "../src/content/town/map.ts";
import { atStation,barrier,calls,signals } from "../src/content/town/railway.ts";
import { budget, validTravel } from "../src/life/network.ts";
import { departure, route } from "../src/life/places.ts";
import { MINUTE, type Fact,type Person } from "../src/life/types.ts";
import { local } from "../src/life3d/walk/geography.ts";
import { rightOfWay } from "../src/life3d/walk/follow.ts";
import { itinerary } from "../src/life3d/walk/itinerary.ts";
import type { Plan } from "../src/life3d/walk/path.ts";
import { Traffic } from "../src/life3d/walk/traffic.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { passage, type Journey } from "../src/observation/town.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";

const game=officialTown(),life=game.config.life,env={closed:[],circulation,survey};
const monday=Date.UTC(2026,11,7);
const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));

test("一声警铃，两侧不同的等候点。电车、栏杆、人和路时只用一张时刻表",()=>{
  const bakery=crossings.filter(([a,b])=>a==="bakery"||b==="bakery");
  assert.equal(crossings.length-bakery.length,63);
  assert.deepEqual(bakery.map(([a,b])=>a==="bakery"?b:a).sort(),
    ["bookstore","cafe","cinema","commerce","convenience","leisure","park","river","supermarket"]);
  assert.equal(atStation(monday).speed,0);
  assert.equal(atStation(monday+calls[1]!+1999).x,-5);
  assert.equal(Math.round(atStation(monday+calls[1]!+1999).stopped*1000),7001);
  for(const [a,b,axis] of crossings){
    const [,u,v,angle]=plan.railStops.find(([s])=>s===axis)!;
    const [,,minutes,wetMinutes,metres]=footways.find(([u,v])=>u===a&&v===b)!;
    for(const [from,to] of [[a,b],[b,a]] as const){
      const line=itinerary(from,to),signal=signals[from+">"+to]!;
      const [warning,open]=signal.windows[6]!;
      for(const wet of [false,true])for(const slack of [-1,0,6514,open-warning-1,open-warning]){
        const toSignal=Math.round((wet?wetMinutes:minutes)*MINUTE*signal.progress);
        const start=monday+warning+slack-toSignal;
        const leg=budget({from,to,metres,minutes,wetMinutes,signal},()=>wet,start);
        const legMs=leg.minutes*MINUTE;
        const at=(ms:number)=>passage({...leg,legMs,legProgress:ms/legMs,nodes:[from,to],labels:[from,to],leg:0,progress:ms/legMs});
        assert.equal(!!leg.wait,slack>=0&&slack<open-warning);
        for(let ms=toSignal-625;ms<toSignal+10600+(leg.wait?.ms??0);ms+=181){
          const {progress,waiting}=at(ms);
          const [x,,z]=line.place(line.duration*progress);
          const train=atStation(start+ms),signal=barrier(train.clock,axis);
          const [lateral,offset]=local([u,v,angle],x,z);
          if(waiting)assert.ok(Math.abs(Math.abs(offset)-5.24)<.12&&Math.abs(lateral)<5.51);
          if(Math.abs(offset)<1.96)assert.ok(Math.abs(axis+lateral-train.x)>19.76,from+" "+to);
          if(Math.abs(offset)<4.086)assert.equal(signal.arm,0);
        }
      }
    }
  }
});

test("从约定时间逆推，赶不上开杆就提前过；不会把路上的等候算成已走距离",()=>{
  const a="room",b="supermarket";
  const signal=signals[a+">"+b]!;
  const edge=footways.find(([s,t])=>s===a&&t===b)!;
  const start=monday+signal.windows[24]![0]-Math.round(signal.progress*edge[2]*MINUTE)+20;
  const direct=route(life,env,a,b,start,"lead")!,leg=direct.legs![0]!;
  assert.ok(leg.wait&&leg.wait.ms>15_000);
  const by=start+edge[2]*MINUTE,early=departure(life,env,a,b,by,"lead");
  assert.ok(Number.isSafeInteger(early)&&early<start);
  const earlier=route(life,env,a,b,early,"lead")!;
  assert.ok(early+earlier.travelMinutes*MINUTE<=by);
  assert.equal(earlier.legs![0]!.wait,undefined);
  assert.ok(validTravel(life,env,direct,start));
  leg.wait.ms+=1875;
  assert.ok(!validTravel(life,env,direct,start));
});

test("正常开局真实到达道口，存读不重等、不偷跑，等候结束后走完原路线",()=>{
  // A real evening return from the supermarket, without intervention.
  const e=game.start(19,"aoniwa"),before=e.snapshot();
  e.advanceVirtual(3*86400000);
  const event=e.snapshot().journal.find(r=>r.id==="life.action"&&(r.payload as Fact).actor==="lead"&&(r.payload as Fact).phase==="start"&&
    (r.payload as Fact).route?.legs?.some(l=>l.wait&&l.wait.ms>6000))!;
  assert.ok(event);
  const run=event.payload as Fact;
  assert.equal(run.actor,"lead");
  assert.equal(run.route!.legs!.find(l=>l.wait)!.wait!.ms,11250);
  let time=event.atMs;
  for(const leg of run.route!.legs!){
    if(leg.wait){time+=leg.wait.atMs+500;break;}
    time+=leg.minutes*MINUTE;
  }
  const actual=game.restore(before);
  actual.advanceVirtual(time-actual.nowMs);
  const frame=observeWorld(actual,life,run.actor);
  assert.equal(frame.place,"铁路道口");
  assert.equal(frame.people[0]!.activity,"在道口等电车");
  const start=passage(frame.town!.journey!);
  assert.equal(start.waiting,true);
  const save=readManualSave(writeManualSave(actual.snapshot()));
  const loaded=game.restore(save);
  const p=save.world.attributes["life.person."+run.actor] as Person;
  p.active.find(r=>r.route)!.route!.legs!.find(l=>l.wait)!.wait!.atMs+=800;
  assert.throws(()=>game.restore(save),/出发路程/);
  loaded.advanceVirtual(3100);
  assert.equal(passage(observeWorld(loaded,life,run.actor).town!.journey!).progress,start.progress);
  loaded.advanceVirtual(frame.town!.action!.due-loaded.nowMs);
  assert.equal(observeWorld(loaded,life,run.actor).town!.location,run.destination);
});

test("校门和居民街的拐弯车不能把人压在斑马线上，读档到道口时汽车也要等",()=>{
  for(const [a,b] of [["room","school"],["school","river"],["leisure","room"],["cafe","residential"]] as const){
    const i=footways.findIndex(([s,t])=>a===s&&t===b||a===t&&b===s);
    const [,,minutes,wetMinutes,metres]=footways[i]!;
    const t=monday+961*MINUTE+5000+i*17000;
    const signal=signals[a+">"+b];
    const leg=budget({from:a,to:b,minutes,wetMinutes,metres,...(signal?{signal}:{})},()=>false,t);
    const road=new Traffic(plan),trace=itinerary(a,b),legMs=leg.minutes*MINUTE;
    for(let dt=0;dt<legMs;dt+=184){
      const j:Journey={...leg,nodes:[a,b],labels:[a,b],leg:0,legMs,legProgress:dt/legMs,progress:dt/legMs};
      const [x,,z]=trace.place(passage(j).progress*trace.duration);
      road.observe(t+dt,x,z,rightOfWay(trace,j,0));
      assert.ok(!road.cars.some(c=>c.touches(x,z,c,.217)),a+" "+b+" "+dt);
      assert.ok(!road.cars.some(c=>{
        const rail=road.rail.nearest(c.x,c.z);
        return rail&&Math.abs(rail.offset)<3.75&&Math.abs(rail.s-road.train)<20.66;
      }),"列车与车辆过道口 "+a+" "+dt);
    }
  }
});

test("路口等距时按原车序让行，重用转弯探点不改写先前位置",()=>{
  const road=new Traffic({...plan,junctions:[[0,0]],tracks:[],railStops:[],
    traffic:[["south",0,-15,0,1],["north",0,15,Math.PI,1]],
    loops:[[[[0,-15,30,0]],0],[[[0,15,30,Math.PI]],0]]});
  const [south,north]=road.cars;
  const start=south!.at(0),probe=south!.at(4.5),expected=north!.at(8);
  assert.equal(north!.at(8,probe),probe);
  road.update(.04,60,60);
  assert.equal(road.junctions[0]!.owner,north);
  assert.equal(start.z,-15);
  assert.ok(south!.z>start.z);
  assert.deepEqual(probe,expected);
});
