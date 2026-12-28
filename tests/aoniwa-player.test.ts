import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { footways } from "../src/content/town/footways.ts";
import { circulation,survey } from "../src/content/town/map.ts";
import { itinerary } from "../src/life3d/walk/itinerary.ts";
import { toPaper } from "../src/life3d/walk/geography.ts";
import { chart } from "../src/player/atlas-data.ts";
import { onChart } from "../src/player/atlas-position.ts";
import { MINUTE, type Environment, type Fact } from "../src/life/types.ts";
import { type TownMoment } from "../src/observation/town.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { schoolBellAt } from "../src/player/town-sound.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { dayNumber } from "../src/life/calendar.ts";
import { castIds } from "../src/content/town/cast.ts";
import { budget, journeyEdges } from "../src/life/network.ts";
import { weatherAt } from "../src/life/places.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";

const town=officialTown();
const fresh=()=>playerRuntime(new Date("2026-12-20T00:00:00Z"),()=>0,undefined,false,true);

test("校园铃声随实际课表：单人停课不静音，集体改课和关闭校门即时更新",()=>{
  const e=town.start(20261206),monday=Date.UTC(2026,11,7);
  const bells=(...minutes:number[])=>{
    const before=e.snapshot();
    const sounded=minutes.filter(n=>schoolBellAt(e,monday+n*MINUTE));
    assert.deepEqual(e.snapshot(),before);return sounded;
  };
  assert.deepEqual(bells(545-1440,500,545,546,555,720,810),[500,545,555,720,810]);
  for(const actor of castIds){
    sendLifeInput(e,{type:"schedule",actor,day:dayNumber(monday),id:"morning-class",
      override:actor==="lead"?null:{start:570,window:25,place:"classroom"}});
    if(actor==="lead")assert.deepEqual(bells(545),[545]);
  }
  assert.deepEqual(bells(545,555,570,595,600,720),[570,595]);
  sendLifeInput(e,{type:"environment",place:"school",closed:true});
  assert.deepEqual(bells(570,595),[]);
});

test("新建、在途、恢复都只接受现行测绘，拒读不替换玩家世界",()=>{
  const p=fresh(),life=town.config.life;
  const routes=()=>{
    const {world}=readManualSave(p.save()),env=world.attributes["life.environment"] as Environment;
    assert.deepEqual([env.circulation,env.survey,p.mioView().town?.surveyed],[circulation,survey,true]);
    return journeyEdges(life,env).filter(edge=>edge.from==="classroom").map(edge=>{
      const cost=budget(edge,id=>weatherAt(life,env,id)==="rain",world.nowMs);
      return [edge.to,cost.metres,Math.round(cost.minutes*60),cost.wait?.ms??0];
    });
  };
  try{
    const first=p.save(),nearby=routes();
    assert.equal(nearby.length,5);
    assert.deepEqual(nearby.find(x=>x[0]==="library"),["library",24.2,19,0]);
    assert.deepEqual(nearby.find(x=>x[0]==="canteen"),["canteen",110.5,86,0]);
    assert.equal(p.save(),first);
    p.load(first);assert.deepEqual(routes(),nearby);
    const e=town.start();e.advanceVirtual(818*MINUTE);
    const road=writeManualSave(e.snapshot()),saved=readManualSave(road);
    const start=saved.journal.slice().reverse().find(h=>h.id==="life.action"&&(h.payload as Fact).actor==="lead"&&(h.payload as Fact).phase==="start")!;
    const legs=(start.payload as Fact).route!.legs!;
    assert.ok(legs.some(leg=>(leg.metres??0)>0));
    assert.ok(e.nowMs>start.atMs&&e.nowMs<start.atMs+MINUTE*legs.reduce((sum,leg)=>sum+leg.minutes,0));
    const clone=town.restore(saved);
    for(const run of [clone,e])run.advanceVirtual(17*MINUTE);
    assert.deepEqual(clone.snapshot(),e.snapshot());
    for(const file of [first,road]){
      const modified=readManualSave(file),before=p.save();
      const env=modified.world.attributes["life.environment"] as Environment;
      assert.equal(env.survey,survey);delete env.survey;
      assert.throws(()=>town.restore(modified),/动线版本/);
      assert.throws(()=>p.load(writeManualSave(modified)),/动线版本/);
      assert.equal(p.save(),before);
    }
  }finally{p.close();}
});

function locate(from:string,to:string,f:number){
  const journey={nodes:[from,to],labels:[from,to],leg:0,legProgress:f,legMs:60_000,progress:f};
  const moment:TownMoment={id:"lead",surveyed:true,location:null,action:null,concurrent:[],present:[],journey,expression:"Calm"};
  return onChart(moment);
}
test("每条街道两端和途中三个切片，地图与步行相机的实际坐标一致",()=>{
  const close=(a:readonly number[],b:readonly number[])=>assert.ok(Math.hypot(a[0]!-b[0]!,a[1]!-b[1]!)<.002);
  const pin=(id:string)=>chart.list[id as keyof typeof chart.list].p;
  for(const [a,b] of footways){
    for(const [from,to] of [[a,b],[b,a]] as const){
      const path=itinerary(from,to);
      for(const f of [0,.15,.57,.8,1]){
        const point=locate(from,to,f),position=point.position!;
        if(f===0||f===1){close(position,pin(f===0?from:to));continue;}
        const [x,,z]=path.place(path.duration*f);
        close(position,toPaper(chart.frame,x,z));
        close(position,locate(to,from,1-f).position!);
        close(point.route!.at(-1)!,pin(to));
      }
    }
  }
});

test("铁路道口等车时换跟随目标不会移动澪的地图钉，过杆后才前进",()=>{
  const e=town.start(19),scan=town.restore(e.snapshot());
  scan.advanceVirtual(4320*MINUTE);
  const start=scan.snapshot().journal.find(h=>{
    if(h.id!=="life.action")return false;
    const f=h.payload as Fact;
    return f.actor==="lead"&&f.phase==="start"&&f.route?.legs?.some(l=>(l.wait?.ms??0)>4000);
  });
  assert.ok(start);
  let crossing=start.atMs;
  for(const leg of (start.payload as Fact).route!.legs!){
    if(leg.wait){crossing+=leg.wait.atMs;break;}
    crossing+=leg.minutes*MINUTE;
  }
  const player=fresh();
  function arrive(ms:number){
    e.advanceVirtual(ms);player.load(writeManualSave(e.snapshot()));
    return onChart(player.mioView().town!).position;
  }
  try{
    const pin=arrive(crossing+100-e.nowMs);
    assert.ok(pin);
    const wait=player.mioView().town!.journey!.wait!;
    assert.deepEqual(arrive(wait.ms-700),pin);
    assert.equal(player.mioView().place,"铁路道口");
    player.follow("rina");
    assert.deepEqual(onChart(player.mioView().town!).position,pin);
    assert.notDeepEqual(arrive(2000),pin);
  }finally{player.close();}
});
