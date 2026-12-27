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

test("校园铃声只读当天有效课表：课间、调课、停课和闭校",()=>{
  const e=town.start(20261206,"aoniwa"),day=Date.UTC(2026,11,7);
  const bell=(minute:number)=>schoolBellAt(e,day+minute*MINUTE);
  const before=e.snapshot();
  assert.deepEqual([500,545,546,555,720,810].map(bell),[true,true,false,true,true,true]);
  assert.equal(schoolBellAt(e,Date.UTC(2026,11,6,9,5)),false);
  assert.deepEqual(e.snapshot(),before);
  const change=(actor:string,override:{start:number;window:number;place:string}|null)=>
    sendLifeInput(e,{type:"schedule",actor,id:"morning-class",day:dayNumber(day),override});
  change("lead",null);
  assert.ok(bell(545));
  for(const actor of castIds.slice(1))change(actor,{start:570,window:25,place:"classroom"});
  assert.deepEqual([545,555,570,595,600,720].map(bell),[false,false,true,true,false,false]);
  sendLifeInput(e,{type:"environment",place:"school",closed:true});
  assert.equal(bell(570),false);
});

test("无缓存正式入口开在青庭町，拒载旧测绘不替换当前世界，重载后保留实测时间",()=>{
  const player=fresh();
  try{
    const source=player.save();
    const env=readManualSave(source).world.attributes["life.environment"] as Environment;
    assert.equal(env.circulation,circulation);
    assert.equal(env.survey,survey);
    assert.equal(player.mioView().town?.surveyed,true);
    function classroomRoutes(){
      const {world}=readManualSave(player.save()),env=world.attributes["life.environment"] as Environment;
      const life=town.config.life;
      return journeyEdges(life,env).filter(edge=>edge.from==="classroom").map(edge=>{
        const leg=budget(edge,id=>weatherAt(life,env,id)==="rain",world.nowMs);
        return {to:edge.to,metres:leg.metres,seconds:Math.round(leg.minutes*60),waiting:Math.round((leg.wait?.ms??0)/1000)};
      });
    }
    const nearby=classroomRoutes();
    assert.deepEqual(nearby.find(n=>n.to==="library"),{to:"library",metres:24.2,seconds:19,waiting:0});
    assert.deepEqual(nearby.find(n=>n.to==="canteen"),{to:"canteen",metres:110.5,seconds:86,waiting:0});
    assert.equal(nearby.length,5);
    assert.equal(player.save(),source);
    const old=readManualSave(source);
    delete (old.world.attributes["life.environment"] as Environment).survey;
    assert.throws(()=>player.load(writeManualSave(old)),/动线版本/);
    assert.equal(player.save(),source);
    player.load(source);
    assert.deepEqual(classroomRoutes(),nearby);
  }finally{player.close();}
});

test("上学途中存读保留现行路程和到达时刻，缺测绘版本拒载",()=>{
  const original=town.start();
  original.advanceVirtual(818*MINUTE);
  const save=readManualSave(writeManualSave(original.snapshot()));
  const env=save.world.attributes["life.environment"] as Environment;
  assert.equal(env.survey,survey);
  const load=town.restore(save);
  const last=save.journal.slice().reverse().find(r=>r.id==="life.action"&&(r.payload as Fact).actor==="lead"&&(r.payload as Fact).phase==="start")!;
  const route=(last.payload as Fact).route!;
  assert.ok(route.legs!.some(leg=>(leg.metres??0)>0));
  assert.ok(last.atMs<load.nowMs&&last.atMs+route.legs!.reduce((sum,l)=>sum+l.minutes,0)*MINUTE>load.nowMs);
  original.advanceVirtual(17*MINUTE);load.advanceVirtual(17*MINUTE);
  assert.deepEqual(load.snapshot(),original.snapshot());
  delete env.survey;
  assert.throws(()=>town.restore(save),/动线版本/);
});

test("新版地图正反向追踪每一条实测街道，用与三维镜头相同的脚下位置",()=>{
  const same=(a:readonly number[],b:readonly number[])=>assert.ok(Math.hypot(a[0]!-b[0]!,a[1]!-b[1]!)<.002);
  const pin=(a:string)=>chart.list[a as keyof typeof chart.list].p;
  for(const [a,b] of footways)for(const [from,to] of [[a,b],[b,a]] as const){
    const line=itinerary(from,to);
    const at=(start:string,end:string,f:number)=>{
      const j={nodes:[start,end],labels:[start,end],leg:0,legProgress:f,legMs:60000,progress:f};
      const view:TownMoment={id:"lead",surveyed:true,location:null,action:null,concurrent:[],present:[],journey:j,expression:"Calm"};
      return onChart(view);
    };
    same(at(from,to,0).position!,pin(from));
    same(at(from,to,1).position!,pin(to));
    for(const f of [.15,.57,.8]){
      const p=at(from,to,f),q=at(to,from,1-f);
      const [x,,z]=line.place(line.duration*f);
      same(p.position!,q.position!);
      same(p.position!,toPaper(chart.frame,x,z));
      same(p.route!.at(-1)!,pin(to));
    }
  }
});

test("正常世界里澪等车时切换跟拍不改变地点，地图钉停留到开杆后",()=>{
  const player=fresh(),e=town.start(19,"aoniwa");
  try{
    const search=town.restore(e.snapshot());
    search.advanceVirtual(3*1440*MINUTE);
    const record=search.snapshot().journal.find(r=>r.id==="life.action"&&(r.payload as Fact).actor==="lead"&&
      (r.payload as Fact).phase==="start"&&(r.payload as Fact).route?.legs?.some(l=>(l.wait?.ms??0)>4000))!;
    assert.ok(record,"本例须有真实等车记录");
    let at=record.atMs;
    for(const leg of (record.payload as Fact).route!.legs!){
      if(leg.wait){at+=leg.wait.atMs;break;}
      at+=leg.minutes*MINUTE;
    }
    e.advanceVirtual(at-e.nowMs+100);
    player.load(writeManualSave(e.snapshot()));
    const pin=()=>onChart(player.mioView().town!).position;
    const q=pin();
    assert.ok(q);
    const stop=player.mioView().town!.journey!.wait!;
    e.advanceVirtual(stop.ms-700);
    player.load(writeManualSave(e.snapshot()));
    assert.equal(player.mioView().place,"铁路道口");
    player.follow("rina");
    assert.deepEqual(pin(),q);
    e.advanceVirtual(2000);
    player.load(writeManualSave(e.snapshot()));
    assert.notDeepEqual(pin(),q);
  }finally{player.close();}
});
