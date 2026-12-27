import { MODE } from "../src/interaction/mind/types.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {townDayEight} from "./fixtures/town-save-cases.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { townDiary } from "../src/content/town/diary.ts";
import { eventWords,voiceKey } from "../src/content/town/event-language.ts";
import { claims } from "../src/content/town/stories.ts";
import { moments } from "../src/content/town/moments.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import { DAY_MS, nextVirtualMidnight } from "../src/core/clock.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { directPower } from "../src/divine/runtime.ts";
import { WORK, interactionView } from "../src/interaction/state.ts";
import type { Page } from "../src/interaction/types.ts";
import { mockSettings, requestFor } from "../src/model/tasks.ts";
import { townInteractionMock, townProgramDiary } from "../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const dayOf=(p:Page)=>new Date(p.day*DAY_MS).toISOString().slice(0,10);
const write=(p:Page)=>townDiary(dayOf(p),p.frame.profile,p.frame.evidence);
function sheet(pages:Record<string,Page>,date:string,actor="lead") {
  const p=Object.values(pages).find(p=>p.actor===actor&&dayOf(p)===date);
  assert.ok(p,"missing "+date+" "+actor); return p;
}
function cited(p:Page) {
  const d=write(p);
  const matches=d.refs.map(ref=>p.frame.evidence.find(e=>e.ref===ref)!.text);
  for(const text of matches) assert.ok(text.startsWith(dayOf(p)+" "));
  assert.equal(new Set(d.refs).size,d.refs.length);
  assert.deepEqual(d.summaries,[]); // prose creates no new memory or goal
  assert.doesNotMatch(d.diary,/亲历|完成了|上下午的课|m-\d|流程|虚拟|亲密度|数值|神明|读完整本|今天想先记下这一件事/);
  return {text:d.diary,refs:matches.join("\n")};
}

test("ordinary school day, weekend, incident and empty input stay within each girl's frozen perception",()=>{
  const town=officialTown(),e=town.start(19);
  e.advanceVirtual(7*DAY_MS);
  const pages=interactionView(e).pages;
  const monday=sheet(pages,"2026-12-07"), other=sheet(pages,"2026-12-07","chinatsu");
  assert.match(cited(monday).text,/分组/);assert.match(cited(monday).refs,/分组时我没有被叫上/);
  assert.doesNotMatch(cited(other).text,/名单|分组|聊天/);
  const ordinary=cited(sheet(pages,"2026-12-09"));
  assert.match(ordinary.text,/画/);assert.match(ordinary.refs,/速写本/);assert.doesNotMatch(ordinary.text,/读完|老师|上课|天气/);
  const weekend=cited(sheet(pages,"2026-12-12"));
  assert.match(weekend.text,/听.*雨/);assert.match(weekend.text,/河岸/);
  assert.match(weekend.refs,/听.*雨.*\n.*河岸/s);
  const notified=cited(sheet(pages,"2026-12-11","shiori"));
  assert.match(notified.refs,/收到通知：老师通知下周有一次阶段测验/);assert.match(notified.text,/下周/);assert.doesNotMatch(notified.text,/考完|参加了/);
  const empty={...monday,frame:{...monday.frame,evidence:[]}};
  assert.equal(cited(empty).refs,"");assert.equal(write(empty).refs.length,0);
  const later=townDiary("2026-12-22",empty.frame.profile,[]);
  assert.ok(later.diary.trim()&&write(empty).diary.trim());assert.equal(later.refs.length,0);
  // A genuine but differently dated incident and a player's words cannot become that day's experience.
  assert.deepEqual(townDiary(dayOf(empty),empty.frame.profile,[...other.frame.evidence.filter(x=>!x.text.startsWith(dayOf(empty))),
    {ref:"speech",text:dayOf(empty)+" 19:04 听到：分组的时候没人叫我"}]),write(empty));
  for(const p of Object.values(pages)) cited(p);
});

test("an actual two-person encounter uses the right names on each side, not the other girl's explanation",()=>{
  const town=officialTown(),e=town.start(19);
  // Same player choices as the established support route up to the second witnessed exchange.
  for(let d=1;d<=15;d++){
    e.advanceVirtual(DAY_MS);
    if([6,7,12].includes(d))directPower(e,"reading-"+d,supportPlan("reading",e.nowMs,"reading-"+d));
    if(d===4)directPower(e,"gift-4",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:405}]});
  }
  const pages=interactionView(e).pages;
  const entries=Object.values(pages).filter(p=>p.actor==="lead").map(p=>({day:dayOf(p),...cited(p)}));
  const exchange=entries.find(p=>p.refs.includes("交换了各自"));
  assert.ok(exchange);assert.match(exchange.text,/笔记/);
  const mio=entries.find(p=>p.refs.includes("我和千夏"))!;
  const chi=cited(sheet(pages,mio.day,"chinatsu"));
  assert.match(mio.text,/千夏/);assert.doesNotMatch(mio.text,/同伴压力|班里的人怎么看/);
  assert.match(chi.text,/澪/);assert.match(mio.refs,/我和千夏/);assert.match(chi.refs,/我和澪/);
});

test("和千夏说完以后：另约午休、留时间给自己、改过时间，必须各有当天本人凭据",()=>{
  const date="2027-01-02";
  const mark=(ref:string,when:string,words:string)=>({ref,text:date+" "+when+" 亲历："+words});
  const moved=mark("a","16:09",eventWords[voiceKey("talk-old-friend","changed","chinatsu")]!);
  const heard=mark("b","17:17",claims["friend-heard"]!);
  const lunch=mark("c","17:17",moments["lunch-agreed"]!.own);
  const time=mark("d","22:10",claims["friend-contact-chosen"]!);
  const page=(...items:typeof heard[])=>townDiary(date,[],items);
  const plan=page(moved,heard,lunch);
  assert.match(plan.diary,/千夏[\s\S]*约好在食堂见/);
  assert.doesNotMatch(plan.diary,/坐在|一起吃了/);
  assert.deepEqual(plan.refs,["b","c"]);
  assert.deepEqual(page(heard,time).refs,["b","d"]);assert.match(page(heard,time).diary,/留几个下午/);
  assert.deepEqual(page(moved,heard).refs,["a","b"]);assert.match(page(moved,heard).diary,/挪了|晚了一点/);
  assert.deepEqual(page(moved),page());
  assert.deepEqual(page(heard,{...lunch,text:lunch.text.replace(date,"2027-01-03")},
    {...time,text:time.text.replace("亲历","听到")}),page(heard));
});

test("卷子没写完只写停笔，真给补课留了时间才能写打算；没读完和再次翻开也分两笔",()=>{
  const date="2026-12-14";
  const mark=(key:string,when:string)=>({ref:key,text:date+" "+when+" 亲历："+eventWords["happening-"+key]});
  const exam=mark("stopped-school-exam","12:26"),lesson=mark("agreed-tutoring","19:52");
  const page=(...items:typeof exam[])=>townDiary(date,[],items);
  assert.match(page(exam).diary,/测验/);
  assert.doesNotMatch(page(exam).diary,/老师|补课|缺考/);
  assert.match(page(exam,lesson).diary,/没写完[\s\S]+想去找老师/);
  assert.deepEqual(page(exam,lesson).refs,[exam.ref,lesson.ref]);
  const stop=mark("stopped-read","13:14"),back=mark("later-read","17:13");
  assert.doesNotMatch(page(stop).diary,/又往下读|翻开了/);
  assert.match(page(stop,back).diary,/合上[\s\S]*翻开/);
  assert.deepEqual(page(stop,back).refs,[stop.ref,back.ref]);
  assert.deepEqual(page(back,mark("stopped-read","18:30")),page(back));
});

test("same diary prose in foreground and pure catch-up; existing memory consolidation stays on its original path",async()=>{
  const e=officialTown().start(19);e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs);
  const p=sheet(interactionView(e).pages,"2026-12-06");
  const req=requestFor({defaults:mockSettings},{task:"daily",data:{day:dayOf(p),profile:p.frame.profile,evidence:p.frame.evidence}});
  const live=JSON.parse((await townInteractionMock.respond(req)).text),local=JSON.parse((await townProgramDiary.respond(req)).text);
  assert.equal(live.diary,local.diary);assert.deepEqual(live.refs,local.refs);
  const last=p.frame.evidence.at(-1)!;
  assert.deepEqual(live.summaries,[{text:last.text,refs:[last.ref]}]);
  assert.deepEqual(local.summaries,[]);
});

test("at midnight, a partially completed offline batch resumes exactly once and consumes no world draws",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("unexpected network");});
  const town=officialTown();const e=town.start(19),midnight=nextVirtualMidnight(e.nowMs);
  e.advanceVirtual(midnight-e.nowMs);const before=e.snapshot();
  const session=bindMioSession(e,town);
  let half:EngineSnapshot|undefined,paid=0;
  const stop=e.onCommit([WORK],()=>{
    const pages=Object.values(interactionView(e).pages);
    if(!half&&pages.filter(p=>p.result).length===2) half=e.snapshot();
  });
  session.ordinary({async respond(){paid++;throw Error("paid path entered");}},true);
  await session.settleOfflineDay(midnight,new Set(),"program");
  stop();session.close();
  const after=e.snapshot();assert.deepEqual(before.world.random,after.world.random);
  assert.deepEqual(before.world.events,after.world.events);
  assert.ok(half);
  const recovered=town.restore(readManualSave(writeManualSave(half)));
  const resume=bindMioSession(recovered,town);
  for(let i=0;i<2;i++) await resume.settleOfflineDay(midnight,new Set(),"program");
  // A new session starts disconnected. Apart from that mode change, the
  // remaining program pages and all events must match in the same order.
  assert.deepEqual(recovered.snapshot(),{...after,journal:[...half.journal,
    {kind:"behavior",id:MODE,atMs:midnight,payload:false},...after.journal.slice(half.journal.length)]});
  const s=interactionView(recovered);
  assert.ok(Object.values(s.jobs).filter(j=>j.task==="daily").every(j=>j.attempt===1&&j.status==="done"));
  assert.ok(!Object.values(s.jobs).some(j=>j.task==="story"));
  assert.ok(Object.values(s.pages).every(p=>p.result?.mode==="mock"&&p.result.diary===write(p).diary));
  assert.equal(paid,0);assert.equal(network.mock.callCount(),0);
  resume.close();
});

test("当前第八日存档保留原页和任务，只写下一天",async()=>{
  const town=officialTown(),e=town.restore(readManualSave(await townDayEight(town))),prior=interactionView(e);
  assert.equal(Object.keys(prior.pages).length,32);
  const midnight=nextVirtualMidnight(e.nowMs);e.advanceVirtual(midnight-e.nowMs);
  const local=bindMioSession(e,town);await local.settleOfflineDay(midnight,new Set(),"program");
  const next=interactionView(e);
  for(const [id,page] of Object.entries(prior.pages)){
    assert.deepEqual(next.pages[id],page);assert.deepEqual(next.jobs[id],prior.jobs[id]);
  }
  const added=Object.values(next.pages).filter(p=>!prior.pages[`d-${p.actor}-${p.day}`]);
  assert.equal(added.length,4);assert.ok(added.every(p=>p.result?.mode==="mock"&&p.day===midnight/DAY_MS-1));
  assert.deepEqual(town.restore(readManualSave(writeManualSave(e.snapshot()))).snapshot(),e.snapshot());
  local.close();
});
