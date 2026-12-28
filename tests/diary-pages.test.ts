import assert from "node:assert/strict";
import test from "node:test";
import { townDiary } from "../src/content/town/diary.ts";
import { eventWords,voiceKey } from "../src/content/town/event-language.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import { moments } from "../src/content/town/moments.ts";
import { claims } from "../src/content/town/stories.ts";
import { DAY_MS,nextVirtualMidnight } from "../src/core/clock.ts";
import { type Json } from "../src/core/json.ts";
import { type EngineSnapshot } from "../src/core/world.ts";
import { directPower } from "../src/divine/runtime.ts";
import { lookup } from "../src/interaction/mind/protocol.ts";
import { MODE } from "../src/interaction/mind/types.ts";
import { command } from "../src/interaction/runtime.ts";
import { interactionView,STATE,WORK } from "../src/interaction/state.ts";
import type { InteractionState, Job, Page } from "../src/interaction/types.ts";
import { MINUTE } from "../src/life/types.ts";
import { mockSettings,requestFor } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { townProgramDiary } from "../src/model/town-offline.ts";
import { completedDiaryDates,offlineReviewBook } from "../src/player/offline-review.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { at,town } from "./fixtures/lived-stories.ts";
import { townDayEight } from "./fixtures/town-save-cases.ts";
import { answer,arrive,own,page,rejectEdit,reload,saved,within } from "./fixtures/mind-session.ts";
import { diarySupplements } from "../src/interaction/mind/diary.ts";

const night=at(7,0),day=night/DAY_MS-1,id="d-lead-"+day;
const state=(file:EngineSnapshot)=>file.world.attributes[STATE] as InteractionState;
const dates=(file:EngineSnapshot)=>completedDiaryDates(Object.values(state(file).pages).map(p=>({
  date:new Date(p.day*DAY_MS).toISOString().slice(0,10),complete:!!p.result
})));

for(const route of ["program","blocked","failure","model"] as const){
  test("日记归属依据实际回执而非存档自报 · "+route,async()=>{
    const e=town.start(19,"aoniwa-opening");
    e.advanceVirtual(night-e.nowMs-MINUTE);
    const requests:string[]=[];
    await within(e,async s=>{
      if(route!=="program")s.ordinary({
        local:r=>route==="blocked"&&r.data.mind==="review",
        async respond(r){
          requests.push(String(r.data.mind));
          if(r.data.mind==="supplement")return answer({diary:"另写一页，记得那本书。"});
          if(route==="failure")throw Error("模拟断线");
          return answer(page);
        }
      });
      await s.advance(MINUTE);
      assert.deepEqual(requests,route==="failure"||route==="model"?["review"]:[]);
      const file=saved(e),record=state(file).pages[id]!.result!;
      assert.equal(record.mode,route==="model"?"model":"mock");
      assert.equal(state(file).jobs[id]?.attempt,1);
      const copy=town.restore(file),sources=own(copy);
      assert.deepEqual(sources.filter(x=>x.kind==="diary").map(x=>x.at),[night-1]);
      assert.ok(!own(copy,"lead",night-2).some(x=>x.kind==="diary"));
      const hits=(date:string)=>{
        const r=lookup({tool:"recall_memory",query:date+" 睡前日记",days_back:3},sources,night);
        return r.status==="ok"?r.records.filter(x=>x.kind==="diary").length:0;
      };
      assert.deepEqual([hits("2026-12-06"),hits("2026-12-07")],[1,0]);
      rejectEdit(file,bad=>{state(bad).pages[id]!.result!.diary="没有人写下过这句。";});
      rejectEdit(file,bad=>{state(bad).pages[id]!.result!.mode=record.mode==="mock"?"model":"mock";});
      rejectEdit(file,bad=>{state(bad).jobs[id]!.attempt++;});
      if(record.mode==="mock"){
        for(const edit of [{attempt:2},{mode:"model"},{id:"d-rina-"+day},{id:"d-lead-"+(day+1)}]){
          rejectEdit(file,bad=>{
            const w=bad.journal.find(h=>h.id===WORK&&(h.payload as {id:string}).id===id&&(h.payload as {op:string}).op==="result")!;
            Object.assign(w.payload!,edit);
          });
        }
      }
      if(route==="failure"){
        assert.match(await s.supplementDiary(day),/已补写/);
        assert.match(await s.supplementDiary(day),/无需/);
        const restored=reload(e);
        assert.equal(diarySupplements(restored).get(day)?.text,"另写一页，记得那本书。");
        assert.deepEqual(interactionView(restored).pages[id]?.result,record);
        assert.deepEqual(own(restored),sources);
        assert.deepEqual(requests,["review","supplement"]);
        rejectEdit(saved(e),bad=>{state(bad).pages[id]!.result!.diary="另写一页，记得那本书。";});
      }
    });
  });
}

test("日记失败后换代重试，同代迟到和上次回调都不是新正文的授权",()=>{
  const e=arrive(night),{timeline}=interactionView(e);
  const work=(op:string,attempt:number,data:Record<string,Json>={})=>command(e,WORK,{task:"daily",timeline,id,op,attempt,...data});
  work("claim",0,{refs:[]});
  work("fail",1,{error:"interrupted"});
  work("retry",1);
  work("claim",1,{refs:[]});
  const write=(attempt:number,diary:string)=>work("result",attempt,{mode:"mock",value:{diary,refs:[],summaries:[]}});
  write(1,"前一次请求。");
  write(2,"实际采用的原文。");
  write(2,"已结算后的来信。");
  assert.equal(interactionView(reload(e)).pages[id]?.result?.diary,"实际采用的原文。");
  for(const replacement of ["前一次请求。","已结算后的来信。"]){
    rejectEdit(saved(e),bad=>{state(bad).pages[id]!.result!.diary=replacement;});
  }
});

test("午夜写到一半退出，只续写未完成的页，回顾按日期计一次，不发请求也不动世界",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("unexpected network");});
  const e=arrive(night),before=saved(e),book=offlineReviewBook();
  let half:EngineSnapshot|undefined,paid=0;
  book.begin(night-1,()=>dates(before));
  book.complete(night,()=>dates(before),()=>[]);
  assert.equal(book.card?.diaries,0);
  book.begin(night-1,()=>dates(before));
  await within(e,async s=>{
    const stop=e.onCommit([WORK],()=>{
      if(!half&&Object.values(interactionView(e).pages).filter(p=>p.result).length===2)half=e.snapshot();
    });
    s.ordinary({async respond(){paid++;throw Error("不应调用模型");}},true);
    await s.settleOfflineDay(night,new Set(),"program");
    stop();
  });
  assert.ok(half);
  const after=saved(e),copy=town.restore(readManualSave(writeManualSave(half)));
  await within(copy,async s=>{
    await s.settleOfflineDay(night,new Set(),"program");
    await s.settleOfflineDay(night,new Set(),"program");
  });
  const done=saved(copy);
  book.complete(night,()=>dates(done),()=>[]);
  assert.equal(book.card?.diaries,1);
  assert.deepEqual(done.world.random,before.world.random);
  assert.deepEqual(done.world.events,before.world.events);
  assert.deepEqual(done,{...after,journal:[...half.journal,
    {kind:"behavior",id:MODE,atMs:night,payload:false},...after.journal.slice(half.journal.length)]});
  assert.ok(!Object.values(state(done).jobs).some(j=>j.task==="story"));
  for(const [key,p] of Object.entries(state(done).pages)){
    const job:Job=state(done).jobs[key]!;
    assert.deepEqual([job.attempt,job.status,p.result?.mode,p.result?.diary],[1,"done","mock",write(p).diary]);
  }
  assert.deepEqual([paid,network.mock.callCount()],[0,0]);
  assert.deepEqual(reload(copy).snapshot(),done);
});

test("已写八天的现场档重开，原对白和三十二页不动，新一天只加四页",async()=>{
  const file=readManualSave(await townDayEight(town)),before=state(file),e=town.restore(file);
  assert.ok(Object.values(before.turns).some(t=>t.receipt));
  assert.equal(Object.keys(before.pages).length,32);
  assert.deepEqual(interactionView(e),before);
  const next=nextVirtualMidnight(e.nowMs);
  e.advanceVirtual(next-e.nowMs);
  await within(e,s=>s.settleOfflineDay(next,new Set(),"program"));
  const after=interactionView(reload(e));
  assert.equal(Object.keys(after.pages).length,36);
  for(const [key,p] of Object.entries(after.pages)){
    if(before.pages[key]){
      assert.deepEqual(p,before.pages[key]);
      assert.deepEqual(after.jobs[key],before.jobs[key]);
    }else assert.deepEqual([p.day,p.result?.mode],[next/DAY_MS-1,"mock"]);
  }
});

const dateOf=(p:Page)=>new Date(p.day*DAY_MS).toISOString().slice(0,10);
const write=(p:Page)=>townDiary(dateOf(p),p.frame.profile,p.frame.evidence);
function inspect(p:Page){
  const result=write(p);
  const refs=result.refs.map(ref=>p.frame.evidence.find(x=>x.ref===ref)!.text);
  assert.ok(refs.every(text=>text.startsWith(dateOf(p)+" ")));
  assert.equal(new Set(result.refs).size,refs.length);
  assert.deepEqual(result.summaries,[]);
  assert.doesNotMatch(result.diary,/亲历|完成了|上下午的课|m-\d|流程|虚拟|亲密度|数值|神明|读完整本|今天想先记下这一件事/);
  return {text:result.diary,refs:refs.join("\n")};
}

test("个人原稿从冻结材料取证，没见过的分组、考试结果和隔天的解释都写不进去",async()=>{
  const e=town.start(19);
  e.advanceVirtual(7*DAY_MS);
  const pages=interactionView(e).pages;
  const sheet=(date:number,actor="lead")=>pages["d-"+actor+"-"+at(date,0)/DAY_MS]!;
  for(const p of Object.values(pages))inspect(p);
  for(const [date,actor,topic,evidence,avoid] of [
    [7,"lead",/分组/,/分组时我没有被叫上/,/神明/],
    [9,"lead",/画/,/速写本/,/读完|老师|上课|天气/],
    [11,"shiori",/下周/,/收到通知：老师通知下周有一次阶段测验/,/考完|参加了/],
    [12,"lead",/听.*雨[\s\S]*河岸/,/听.*雨.*\n.*河岸/s,/神明/],
  ] as const){
    const row=inspect(sheet(date,actor));
    assert.match(row.text,topic);
    assert.match(row.refs,evidence);
    assert.doesNotMatch(row.text,avoid);
  }
  assert.doesNotMatch(inspect(sheet(7,"chinatsu")).text,/名单|分组|聊天/);
  const p=sheet(7),empty=townDiary(dateOf(p),p.frame.profile,[]);
  assert.ok(empty.diary.trim());
  assert.deepEqual(empty.refs,[]);
  assert.deepEqual(townDiary(dateOf(p),p.frame.profile,[...sheet(9).frame.evidence,
    {ref:"speech",text:dateOf(p)+" 19:04 听到：分组的时候没人叫我"}]),empty);
  const first=sheet(6);
  const req=requestFor({defaults:mockSettings},{task:"daily",data:{day:dateOf(first),profile:first.frame.profile,evidence:first.frame.evidence}});
  const local=JSON.parse((await townProgramDiary.respond(req)).text);
  const experimental=JSON.parse((await townInteractionMock.respond(req)).text);
  assert.deepEqual(local,write(first));
  const last=first.frame.evidence.at(-1)!;
  assert.deepEqual(experimental,{...local,summaries:[{text:last.text,refs:[last.ref]}]});
});

test("赴约后一人一稿，不照抄另一人的心事",()=>{
  const e=town.start(19);
  for(let d=1;d<=15;d++){
    e.advanceVirtual(DAY_MS);
    if([6,7,12].includes(d))directPower(e,"reading-"+d,supportPlan("reading",e.nowMs,"reading-"+d));
    if(d===4)directPower(e,"gift-4",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:405}]});
  }
  const pages=interactionView(e).pages;
  const notes=Object.values(pages).filter(p=>p.actor==="lead").map(p=>({day:p.day,...inspect(p)}));
  assert.match(notes.find(p=>p.refs.includes("交换了各自"))!.text,/笔记/);
  const a=notes.find(p=>p.refs.includes("我和千夏"))!,b=inspect(pages["d-chinatsu-"+a.day]!);
  assert.match(a.text,/千夏/);
  assert.doesNotMatch(a.text,/同伴压力|班里的人怎么看/);
  assert.match(b.text,/澪/);
  assert.match(b.refs,/我和澪/);
});

test("改约、另约、选择独处、停笔、补课和续读都要分别提供当天本人出处",()=>{
  const date="2027-01-02";
  const mark=(ref:string,when:string,words=eventWords["happening-"+ref]!)=>({ref,text:date+" "+when+" 亲历："+words});
  const moved=mark("a","16:09",eventWords[voiceKey("talk-old-friend","changed","chinatsu")]);
  const heard=mark("b","17:17",claims["friend-heard"]),lunch=mark("c","17:17",moments["lunch-agreed"]!.own);
  const time=mark("d","22:10",claims["friend-contact-chosen"]);
  const exam=mark("stopped-school-exam","12:26"),lesson=mark("agreed-tutoring","19:52");
  const stop=mark("stopped-read","13:14"),back=mark("later-read","17:13");
  const draft=(...items:typeof heard[])=>townDiary(date,[],items);
  for(const [items,refs,pattern] of [
    [[moved,heard,lunch],[heard,lunch],/千夏[\s\S]*约好在食堂见/],
    [[heard,time],[heard,time],/留几个下午/],
    [[moved,heard],[moved,heard],/挪了|晚了一点/],
    [[exam,lesson],[exam,lesson],/没写完[\s\S]+想去找老师/],
    [[stop,back],[stop,back],/合上[\s\S]*翻开/],
  ] as const){
    const d=draft(...items);
    assert.deepEqual(d.refs,refs.map(x=>x.ref));
    assert.match(d.diary,pattern);
  }
  assert.doesNotMatch(draft(heard,lunch).diary,/坐在|一起吃了/);
  assert.match(draft(exam).diary,/测验/);
  assert.doesNotMatch(draft(exam).diary,/老师|补课|缺考/);
  assert.doesNotMatch(draft(stop).diary,/又往下读|翻开了/);
  assert.deepEqual(draft(moved),draft());
  assert.deepEqual(draft(back,mark("stopped-read","18:30")),draft(back));
  assert.deepEqual(draft(heard,{...lunch,text:lunch.text.replace(date,"2027-01-03")},
    {...time,text:time.text.replace("亲历","听到")}),draft(heard));
});
