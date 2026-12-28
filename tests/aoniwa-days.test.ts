import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { eating } from "../src/content/town/meal-rhythm.ts";
import { checkoutMinutes, coffeeService, tillMinute } from "../src/content/town/shop-counter.ts";
import { cafeTables, lunchWait,lunchWave,takeSeat } from "../src/content/town/lunch-wave.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { storyView } from "../src/story/runtime.ts";
import { MARKET } from "../src/life/economy.ts";
import { spanMs } from "../src/life/horizon.ts";
import { dayNumber } from "../src/life/calendar.ts";
import { matches,minuteOfDay,weekDay } from "../src/life/places.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { MINUTE, type Fact,type Person,type Stock } from "../src/life/types.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { advanceTogether, forkSave, rejectEdits } from "./fixtures/world-contract.ts";

const town=officialTown(),life=town.config.life;
const start=()=>town.start(undefined,"aoniwa");
type Game=ReturnType<typeof start>;
const person=(e:Game,actor:string)=>e.attribute("life.person."+actor) as Person;
const time=(e:Game,at:number)=>e.advanceVirtual(at-e.nowMs);
const monday=Date.UTC(2026,11,7);
const at=(h:number,m=0)=>monday+(h*60+m)*MINUTE;
const view=(e:Game,actor="rina")=>observeWorld(e,life,actor).town!;
const save=(e:Game)=>readManualSave(writeManualSave(e.snapshot()));
const actions=(e:Game)=>e.snapshot().journal.filter(h=>h.id==="life.action")
  .map(h=>({at:h.atMs,...h.payload as Fact}));

function atTime(when:number) {
  const world=start();
  time(world,when);
  return world;
}

// The observer must be passive. Save once at a visible phase, then compare
// the continuous world with a reader resuming just before the next change.
function cross(e:Game,due:number) {
  const fork=forkSave(e,town.restore);
  const delta=due-e.nowMs;
  assert.ok(delta>0);
  time(e,due);
  fork.advanceVirtual(delta-1);
  fork.advanceVirtual(1);
  assert.deepEqual(fork.snapshot(),e.snapshot());
  return fork;
}

type Actions=ReturnType<typeof actions>;
function inspectDay(actor:string,day:number,starts:Actions,done:Actions,after:Set<string>) {
  const todays=done.filter(x=>dayNumber(x.at)===day);
  assert.ok(todays.filter(x=>["milk","pudding"].includes(x.action)).length<=1);
  assert.ok(todays.filter(x=>["riverside","street-walk","park-bench"].includes(x.action)).length<3);
  if ([0,6].includes(weekDay(day))) return;
  const noon=day*DAY_MS+720*MINUTE,bell=noon+90*MINUTE;
  const meals=todays.filter(h=>h.at>=noon&&h.at<bell&&eating.includes(h.action));
  assert.equal(meals.length,1,actor+" "+day);
  const meal=meals[0]!,before=done.filter(h=>h.at<meal.at);
  if(meal.action==="eat-lunch")assert.equal(before.at(-1)?.action,"buy-lunch");
  else assert.ok(before.some(h=>["cook","cook-fresh","buy-bento"].includes(h.action)));
  for (const step of starts.filter(h=>h.at>=noon&&h.at<bell)) {
    if (step.destination&&matches(life,step.place,"school")) assert.ok(matches(life,step.destination,"school"));
    if (step.at>=meal.at&&!["idle","walk"].includes(step.action)) after.add(step.action);
  }
  const lesson=starts.find(h=>h.at===bell&&h.action==="afternoon-class");
  assert.ok(lesson);
  assert.equal(todays.find(h=>h.serial===lesson.serial)?.at,bell+150*MINUTE);
  return meal.place;
}

test("四人两周的因果账：备餐、休息、上课、放学和居家活动各有来由",()=>{
  const e=start(),first=dayNumber(e.nowMs);
  e.advanceVirtual(12*DAY_MS);
  const facts=actions(e);
  const sites=new Set<string>(),orderTimes=new Set<number>(),after=new Set<string>();
  let meals=0;
  const leisure=new Set<string>();
  for(const actor of Object.keys(life.actors)){
    const own=facts.filter(h=>h.actor===actor);
    const starts=own.filter(h=>h.phase==="start"||h.phase==="resume");
    const done=own.filter(h=>h.phase==="complete");
    for(const [i,f] of starts.entries()){
      const next=starts[i+1];
      if(f.action==="walk"&&next?.action==="walk")assert.notEqual(next.destination,f.place,"空走原路往返");
      if(f.action==="buy-lunch"){
        const got=done.find(h=>h.serial===f.serial)!;
        assert.ok(got);
        orderTimes.add(got.at-f.at);
      }
    }
    const home=life.actors[actor]!.place;
    // A canceled morning may be spent at home or at an open library.
    // No pupil waits out an entire morning on the empty classroom shot.
    const free=done.filter(h=>dayNumber(h.at)===first+12&&minuteOfDay(h.at)>=480&&minuteOfDay(h.at)<700);
    assert.ok(free.some(h=>["homework","read","library-read","listen-music","sketch","phone-time"].includes(h.action)));
    for(const f of done){
      const sameDay=dayNumber(f.at);
      if(["buy-coffee","buy-ticket"].includes(f.action)){
        const next=starts.find(h=>h.at>=f.at&&h.action!=="drink");
        assert.equal(next?.action,f.action==="buy-ticket"?"movie":"sit-cafe");
        assert.equal(next.place,f.place);
        leisure.add(f.action);
      }
      if(["run-notes","school-kit","phone-time"].includes(f.action)){
        assert.equal(f.place,home);
        leisure.add(f.action);
        if(f.action==="run-notes")assert.ok(done.some(x=>dayNumber(x.at)===sameDay&&x.at<f.at&&
          ["park-run","track"].includes(x.action)));
        if(f.action==="school-kit")assert.ok(![5,6].includes(weekDay(sameDay)));
      }
    }
    for(const f of starts.filter(x=>x.action==="walk"&&x.place===home&&minuteOfDay(x.at)>1080)){
      assert.ok(!["convenience","bookstore","cafe","river","park","street","cinema"].includes(f.destination!));
    }
    for(let day=first+1;day<=first+12;day++){
      const place=inspectDay(actor,day,starts,done,after);
      if (place) {meals++;sites.add(place);}
    }
  }
  assert.equal(meals,40);
  for(const id of ["buy-coffee","buy-ticket","run-notes","school-kit","phone-time"])assert.ok(leisure.has(id));
  assert.ok(sites.has("classroom")&&sites.has("canteen")&&orderTimes.size>1);
  for(const choice of ["desk-rest","library-read","sketch","rooftop","field-stroll"])assert.ok(after.has(choice),choice);
  const exam=facts.find(h=>h.action==="school-exam"&&h.phase==="complete"&&h.actor==="lead");
  assert.ok(exam&&minuteOfDay(exam.at)===770);
  const lunch=facts.find(h=>h.actor==="lead"&&h.phase==="start"&&h.at>=exam.at&&eating.includes(h.action))!;
  assert.ok(lunch.at<exam.at+23*MINUTE);
});

test("午饭须为买、吃、回班全程留时间，不能只算下楼",()=>{
  const e=atTime(at(11,59));
  sendLifeInput(e,{type:"schedule",actor:"rina",day:dayNumber(e.nowMs),id:"afternoon-class",
    override:{start:732,window:150,place:"classroom"}});
  time(e,at(12,4));
  const p=person(e,"rina");
  assert.equal(view(e).location,"classroom");
  assert.ok(p.decision!.candidates.some(c=>c.source.endsWith("→buy-lunch")&&c.reason==="not-enough-time"));
  cross(e,at(12,12));
  assert.equal(view(e).action?.id,"afternoon-class");
});

test("同一页小说与午餐的取舍只看时间窗、供应；不篡改阅读偏好分",()=>{
  const day=monday+2*DAY_MS;
  const page=save(atTime(day+719*MINUTE));
  const scores=new Set<number|null>();
  for (const [bell,closed,expected] of [
    [810,false,["read","buy-lunch","eat-lunch"]],
    [770,false,["buy-lunch","eat-lunch"]],
    [770,true,["read"]]
  ] as const) {
    const f=town.restore(page);
    if(bell!==810)sendLifeInput(f,{type:"schedule",actor:"shiori",id:"afternoon-class",
      day:dayNumber(day),override:{start:bell,window:150,place:"classroom"}});
    if(closed)sendLifeInput(f,{type:"environment",place:"canteen",closed:true});
    time(f,day+723*MINUTE);
    const p=person(f,"shiori");
    const choice=p.decision!.candidates.find(c=>c.action==="read")!;
    time(f,day+bell*MINUTE);
    assert.equal(view(f,"shiori").action!.id,"afternoon-class");
    const done=actions(f).filter(h=>h.actor==="shiori"&&h.phase==="complete"&&h.at>=day+720*MINUTE);
    const finished=done.filter(h=>["read","buy-lunch","eat-lunch"].includes(h.action));
    assert.deepEqual(finished.map(h=>h.action),expected);
    if (bell===770&&!closed) assert.equal(choice.reason,"last-window");
    scores.add(choice.score);
  }
  assert.equal(scores.size,1);
});

test("楼梯暂停与读档：禁用实验倍率，保留原有里程，篡改距离会被拒绝",()=>{
  const e=atTime(at(12,3));
  const before=view(e);
  assert.deepEqual(before.journey?.nodes,["classroom","canteen"]);
  assert.equal(before.journey?.metres,110.5);
  assert.equal(before.location,null);
  e.setRate("offline",1);
  e.setPaused(true);
  assert.equal(e.catchUp(MINUTE).advancedMs,0);
  const file=save(e),loaded=town.restore(file);
  assert.equal(loaded.paused,true);
  assert.deepEqual(view(loaded),before);
  rejectEdits(file,town.restore,{
    "缩短路程": s=>{
      const edited=s.world.attributes["life.person.rina"] as Person;
      edited.active.find(r=>r.route)!.route!.legs![0]!.metres=1;
    }
  },/出发路程/);
  e.setPaused(false);loaded.setPaused(false);
  const next=at(13,31);
  assert.equal(loaded.catchUp(10000).advancedMs,0,"新存档不带走试验倍率");
  assert.deepEqual(view(loaded),before);
  loaded.setRate("offline",1); // Only the standalone simulation opts back in.
  assert.equal(loaded.catchUp(10000).advancedMs,10000);
  assert.ok(view(loaded).journey!.legProgress>before.journey!.legProgress);
  loaded.catchUp(next-loaded.nowMs);time(e,next);
  assert.deepEqual(loaded.snapshot(),e.snapshot());
});

test("下楼时锁食堂：抵达后才折返，往返都不是传送，也没有账单",()=>{
  const e=atTime(at(12,3));
  const out=view(e),money=person(e,"rina").resources.cny;
  sendLifeInput(e,{type:"environment",place:"canteen",closed:true});
  assert.deepEqual(view(e).journey,out.journey);
  cross(e,out.action!.due);
  const back=view(e);
  assert.equal(back.location,null);
  assert.deepEqual(back.journey?.nodes,["canteen","classroom"]);
  assert.equal(back.journey?.legProgress,0);
  cross(e,back.action!.due);
  assert.equal(view(e).location,"classroom");
  assert.equal(person(e,"rina").resources.cny,money);
  assert.equal(actions(e).filter(h=>h.actor==="rina"&&h.action==="buy-lunch").length,0);
});

test("早市收银前一毫秒重启：入袋四片，早餐只扣一片，次日不随店里换货延长保质期",()=>{
  const e=atTime(at(7,25));
  const run=view(e,"lead").action!;
  assert.equal(run.id,"loaf");
  time(e,run.due-1);
  const before=person(e,"lead"),stock=(e.attribute(MARKET) as Stock).loaf![0]!;
  assert.equal(before.place,"bakery");
  assert.equal(before.resources.slice??0,0);
  const read=forkSave(e,town.restore);
  advanceTogether(e,read,1);
  const got=person(read,"lead"),food=view(read,"lead").action!;
  assert.equal(before.resources.cny!-got.resources.cny!,4);
  assert.equal(got.resources.slice,4);
  assert.equal(food.id,"eat-bread");
  assert.ok(food.seat?.startsWith("bread-"));
  advanceTogether(e,read,food.due-read.nowMs);
  assert.equal(person(read,"lead").resources.slice,3);
  const trip=view(read,"lead").journey!;
  assert.equal(trip.nodes[0],"bakery");
  assert.equal(trip.nodes.at(-1),"classroom");
  time(read,at(6)+DAY_MS);
  assert.ok((read.attribute(MARKET) as Stock).loaf![0]!.until!>stock.until!);
  assert.deepEqual(person(read,"lead").supplies!.held.slice,[{units:3,until:stock.until}]);
  time(read,at(7,15)+DAY_MS);
  assert.equal(person(read,"lead").resources.slice,2);
  const eat=actions(read).filter(a=>a.actor==="lead"&&a.action==="eat-bread"&&a.phase==="complete");
  assert.deepEqual(eat.map(f=>f.place),["bakery","room"]);
});

test("超市三餐包：只在付款时刻减少一件库存并取得三份同期限材料",()=>{
  const e=atTime(at(16,18));
  const stock=()=>(e.attribute(MARKET) as Stock).pantry![0]!;
  const before=person(e,"lead"),pack=stock();
  assert.equal(view(e,"lead").action?.id,"pantry");
  const loaded=cross(e,view(e,"lead").action!.due);
  const p=person(e,"lead");
  assert.equal(before.resources.cny!-p.resources.cny!,15);
  assert.equal(p.resources["raw-basic"]!-before.resources["raw-basic"]!,3);
  assert.equal(stock().units,pack.units-1);
  assert.deepEqual(p.supplies!.held["raw-basic"],[{units:3,until:pack.until}]);
  assert.deepEqual(person(loaded,"lead"),p);
});

test("食堂波次：席位不重复，服务时段有序，空窗与周末不排队",()=>{
  const calls=lunchWave(1);
  assert.equal(new Set(calls.map(c=>c.seat)).size,15);
  let previous=-Infinity;
  for(const {ready,served,leave} of calls) {
    assert.ok(ready<served&&served<leave);
    assert.ok(previous<served);
    previous=served;
  }
  for(const [day,minute] of [[1,710],[1,748],[0,726]] as const)
    assert.equal(lunchWait(day,minute),0);
  assert.ok(lunchWait(1,726)>1);
  assert.ok(lunchWave(2).some(c=>c.ready<720));
});

test("换视角和读档保留实际排队、座位与同桌关系，重叠座位拒绝恢复",()=>{
  const e=atTime(at(12,5));
  const waiting=view(e),first=waiting.present.find(p=>p.id==="chinatsu")!;
  assert.ok(waiting.action?.queue&&first.queue);
  assert.ok(first.queue.due<waiting.action.due);
  assert.equal(first.queue.due,view(e,"chinatsu").action!.due);
  const alternate=cross(e,at(12,12));
  const rina=view(e),other=view(e,"chinatsu");
  const seat=rina.action!.seat;
  assert.ok(seat&&other.action?.seat&&seat!==other.action.seat);
  assert.deepEqual(other.action.partners,[]);
  assert.equal(other.present.find(p=>p.id==="rina")!.seat,seat);
  assert.equal(rina.present.find(p=>p.id==="chinatsu")!.seat,other.action.seat);
  assert.deepEqual(view(alternate),rina);
  assert.deepEqual(view(alternate,"chinatsu"),other);
  rejectEdits(e.snapshot(),town.restore,{
    "抢占座位": s=>{(s.world.attributes["life.person.chinatsu"] as Person).active.find(r=>r.seat)!.seat=seat;}
  },/座位重复/);
  for (const [affinity,social,ease,outward,expected] of [
    [65,67,61,.2,"east-hall"],[19,67,61,.2,"west-window"],[32,25,33,-.8,"west-window"],[32,67,61,.8,"east-hall"]
  ] as const) assert.equal(takeSeat(new Map([["east-window",affinity]]),social,ease,outward),expected);
});

test("同一盒饭只消耗一次：天台关闭改变用餐地点与设施而非付款记录",()=>{
  const original=atTime(at(11,59)),lunchbox=person(original,"lead").resources["packed-meal"]!;
  assert.ok(lunchbox>0);
  const file=save(original);
  for(const [where,facility] of [["rooftop","bench"],["classroom","desk"]] as const){
    const day=town.restore(file);
    if (where==="classroom") sendLifeInput(day,{type:"environment",place:"rooftop",closed:true});
    time(day,at(12,10));
    const frame=view(day,"lead");
    assert.equal(frame.location,where);
    assert.equal(frame.action?.facility,facility);
    assert.equal(frame.action?.id,"eat-home");
    assert.equal(!!frame.action?.seat,where==="rooftop");
    const loaded=cross(day,frame.action!.due);
    assert.equal(person(loaded,"lead").resources["packed-meal"],lunchbox-1);
    assert.equal(actions(loaded).filter(a=>a.action==="buy-lunch"&&a.actor==="lead").length,0);
  }
});

test("四人分批热身和收操，社团之前不出校，练完不连跑公园",()=>{
  const e=atTime(at(72+19));
  const own=actions(e).filter(f=>f.phase==="start");
  const pe=own.filter(f=>f.action==="walk"&&f.destination==="field"&&f.at>=at(24+10,55)&&f.at<at(24+11,10));
  const exits=own.filter(f=>f.action==="walk"&&f.place==="field"&&f.at>=at(24+11,50)&&f.at<at(24+12));
  for(const group of [pe,exits]) {
    assert.equal(group.length,4);
    assert.equal(new Set(group.map(f=>f.actor)).size,4);
    assert.ok(new Set(group.map(f=>f.at)).size>1);
  }
  for(const f of pe){
    const pupil=own.filter(x=>x.actor===f.actor&&x.at>f.at&&x.at<at(24+12));
    assert.ok(pupil.some(x=>x.action==="warm-up"&&x.place==="field"));
    assert.ok(pupil.some(x=>x.action==="track"&&x.at===at(24+11,10)));
    assert.ok(pupil.some(x=>x.action==="cool-down"&&x.at===at(24+11,50)));
  }
  const club=own.filter(f=>f.actor==="chinatsu"&&f.at>=at(48+16)&&f.at<at(48+22));
  assert.ok(club.some(f=>f.action==="track"&&f.at===at(48+16,20)));
  assert.ok(!club.some(f=>f.action==="park-run"));
  for(const f of club.filter(f=>f.destination&&f.at<at(48+16,20)))assert.ok(matches(life,f.destination!,"school"));
});

test("出发中或热身时下雨：先折返，再自习，不记作已跑体育课",()=>{
  const t=(m:number)=>at(24+11,m),roster=Object.keys(life.actors);
  const e=atTime(t(6.3));
  const leaving=roster.find(actor=>view(e,actor).journey?.nodes.at(-1)==="field");
  assert.ok(leaving);
  assert.equal(view(e,"lead").location,"classroom");
  const early=forkSave(e,town.restore);
  directPower(early,"weather-hall",{operations:[{op:"weather.override",place:"classroom",weather:"rain"}]});
  assert.equal(view(early,leaving).location,null);
  time(early,t(13));
  for(const actor of roster)assert.equal(view(early,actor).location,"classroom");
  const trip=actions(early).filter(f=>f.actor===leaving&&f.action==="walk"&&f.at>=t(6.3)&&f.phase==="complete");
  assert.deepEqual(trip.map(f=>f.place),["field","classroom"]);
  assert.deepEqual(trip[1]!.route!.nodes,["field","classroom"]);
  assert.equal(trip[1]!.at-trip[0]!.at,trip[1]!.route!.travelMinutes*MINUTE);
  time(e,t(9.75));
  assert.equal(view(e,"lead").action?.id,"warm-up");
  directPower(e,"weather-field",{operations:[{op:"weather.override",place:"field",weather:"rain"}]});
  time(e,t(10));
  assert.deepEqual(view(e,"lead").journey?.nodes,["field","classroom"]);
  const loaded=cross(e,t(50));
  for(const actor of roster){
    const facts=storyView(loaded).facts.filter(f=>f.actors.includes(actor));
    assert.equal(facts.filter(f=>f.tag==="pe-rain").length,1);
    assert.equal(facts.filter(f=>f.tag==="pe-ran").length,0);
    assert.equal(facts.filter(f=>f.tag.startsWith("study-")&&f.at>=t(10)).length,1);
    assert.ok(!actions(loaded).some(f=>f.actor===actor&&f.action==="track"&&f.at>=t(10)));
  }
});

test("咖啡取餐排队，先到先取；未付款的顾客不能先拿杯",()=>{
  const e=atTime(at(16,12));
  const first=view(e,"chinatsu").action!,second=view(e).action!;
  assert.equal(first.id,"buy-coffee");
  assert.equal(second.id,first.id);
  assert.ok(second.due-first.due>=coffeeService*MINUTE);
  assert.ok(second.started<first.due);
  time(e,first.due+1360);
  const serving=view(e,"chinatsu").action!,line=view(e);
  assert.equal(serving.id,"sit-cafe");
  assert.equal(line.action!.id,"buy-coffee");
  assert.equal(line.present.find(p=>p.id==="chinatsu")!.session!.started,serving.started);
  assert.equal(person(e,"rina").resources.coffee??0,0);
  const restored=forkSave(e,town.restore);
  assert.deepEqual(view(restored),line);
  advanceTogether(e,restored,second.due-e.nowMs,2950);
  const a=view(e,"chinatsu"),b=view(e);
  assert.ok(a.action?.seat&&b.action?.seat&&a.action.seat!==b.action.seat);
  for(const v of [a,b]){
    assert.ok(cafeTables.some(row=>row.some(s=>s===v.action!.seat)));
    assert.deepEqual(v.action!.partners,[]);
    assert.deepEqual(view(restored,v.id),v);
  }
  assert.equal(b.present.find(p=>p.id==="chinatsu")!.seat,a.action.seat);
  assert.equal(a.present.find(p=>p.id==="rina")!.seat,b.action.seat);
  assert.equal(b.action!.id,"sit-cafe");
  time(e,b.action!.due);
  for(const id of ["chinatsu","rina"])assert.equal(person(e,id).resources.coffee,0);
});

test("收银冲突按精确毫秒计费：相差一毫秒也要推迟到下一空档",()=>{
  for (const [slots,expected] of [
    [[454667],514667],[[454667,574667],514667],[[454667,574666],634666]
  ] as const) assert.equal(spanMs(checkoutMinutes(8,slots.map(ms=>ms/MINUTE))),expected);
  for (const [slots,expected] of [[[7,3],5],[[7.25,5,4],6],[[6.25,5.5],7.25]] as const)
    assert.equal(checkoutMinutes(5,[...slots]),expected);
});

test("三人选购可并行，结账占用一分钟，只有最后一刻才扣钱取货",()=>{
  const e=town.start(5,"aoniwa");
  time(e,at(18,38));
  const people=["shiori","chinatsu","rina"];
  const queue=people.map(id=>view(e,id).action!);
  assert.deepEqual(queue.map(a=>a.id),["pantry","pantry","fresh"]);
  for(const [i,a] of queue.entries()){
    for(const other of queue.slice(0,i))assert.ok(a.due-other.due>=tillMinute*MINUTE);
    for(const who of people){
      if(who===people[i])continue;
      const line=view(e,who).present.find(o=>o.id===people[i])!.session;
      assert.equal(line!.due,a.due);
      assert.equal(line!.started,a.started);
    }
  }
  const till=queue[1]!.due;
  const money=()=>person(e,"rina").resources.cny;
  const paid=money(),before=person(e,"rina").resources["raw-fresh"]??0;
  time(e,till);
  assert.equal(money(),paid);
  assert.equal(person(e,"rina").resources["raw-fresh"]??0,before);
  const r=cross(e,queue[2]!.due);
  assert.ok(money()!<paid!);
  assert.equal(person(e,"rina").resources["raw-fresh"],before+1);
  assert.deepEqual(person(e,"rina").resources,person(r,"rina").resources);
});
