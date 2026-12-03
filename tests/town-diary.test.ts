import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { townDiary } from "../src/content/town/diary.ts";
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

test("ordinary school day, weekend, incident and naturally empty day stay within each girl's frozen perception",()=>{
  const town=officialTown(),e=town.start(19);
  e.advanceVirtual(16*DAY_MS);
  const pages=interactionView(e).pages;
  const monday=sheet(pages,"2026-12-07"), other=sheet(pages,"2026-12-07","chinatsu");
  assert.match(cited(monday).text,/分组/);assert.match(cited(monday).refs,/分组时我没有被叫上/);
  assert.doesNotMatch(cited(other).text,/名单|分组|聊天/);
  const ordinary=cited(sheet(pages,"2026-12-09"));
  assert.match(ordinary.text,/小说/);assert.match(ordinary.refs,/读推理小说/);assert.doesNotMatch(ordinary.text,/读完|老师|上课|天气/);
  const weekend=cited(sheet(pages,"2026-12-12"));
  assert.match(weekend.text,/图书馆/);assert.match(weekend.text,/速写本|画/);
  assert.match(weekend.refs,/图书馆.*\n.*速写本/s);
  const notified=cited(sheet(pages,"2026-12-11","shiori"));
  assert.match(notified.refs,/收到通知：老师通知下周有一次阶段测验/);assert.match(notified.text,/下周/);assert.doesNotMatch(notified.text,/考完|参加了/);
  const empty=sheet(pages,"2026-12-21");assert.deepEqual(empty.frame.evidence,[]);
  assert.equal(cited(empty).refs,"");assert.match(empty.frame.profile[7]!,/平静/);
  const later=townDiary("2026-12-22",empty.frame.profile,[]);
  assert.notEqual(write(empty).diary,later.diary);assert.equal(later.refs.length,0);
  // A genuine but differently dated incident and a player's words cannot become that day's experience.
  assert.deepEqual(townDiary(dayOf(empty),empty.frame.profile,[...monday.frame.evidence,
    {ref:"speech",text:dayOf(empty)+" 19:04 听到：分组的时候没人叫我"}]),write(empty));
  for(const p of Object.values(pages)) cited(p);
});

test("an actual two-person encounter uses the right names on each side, not the other girl's explanation",()=>{
  const town=officialTown(),e=town.start(19);
  // Same player choices as the established support route up to the second witnessed exchange.
  for(let d=1;d<=21;d++){
    e.advanceVirtual(DAY_MS);
    for(const kind of d===6?["teacher","family"] as const:d===8||d===17?["lesson"] as const:d===9||d===14?["reading"] as const:[]) {
      const key=kind+"-"+d;directPower(e,key,supportPlan(kind,e.nowMs,key));
    }
    if(d===4) directPower(e,"gift-4",{operations:[{op:"resource",actor:"lead",key:"cny",delta:205}]});
  }
  const pages=interactionView(e).pages;
  const books=cited(sheet(pages,"2026-12-19"));assert.match(books.text,/读书笔记/);assert.match(books.refs,/交换了各自/);
  const mio=cited(sheet(pages,"2026-12-26")),chi=cited(sheet(pages,"2026-12-26","chinatsu"));
  assert.match(mio.text,/千夏/);assert.doesNotMatch(mio.text,/同伴压力|班里的人怎么看/);
  assert.match(chi.text,/澪/);assert.match(mio.refs,/我和千夏/);assert.match(chi.refs,/我和澪/);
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
  assert.deepEqual(recovered.snapshot(),after);
  const s=interactionView(recovered);
  assert.ok(Object.values(s.jobs).filter(j=>j.task==="daily").every(j=>j.attempt===1&&j.status==="done"));
  assert.ok(Object.values(s.jobs).filter(j=>j.task==="story").every(j=>j.attempt===0));
  assert.ok(Object.values(s.pages).every(p=>p.result?.mode==="mock"&&p.result.diary===write(p).diary));
  assert.equal(paid,0);assert.equal(network.mock.callCount(),0);
  resume.close();
});

test("real legacy day-eight manual save: keep its old pages/jobs verbatim and write only the next day's entries",async()=>{
  const old=gunzipSync(Buffer.from(readFileSync(new URL("./fixtures/p1-town-ed24c20-day8.save.gz.b64",import.meta.url),"utf8"),"base64")).toString();
  const town=officialTown(),e=town.restore(readManualSave(old)), prior=interactionView(e);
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
