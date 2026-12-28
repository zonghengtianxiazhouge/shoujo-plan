import assert from "node:assert/strict";
import test from "node:test";
import { mechanismTown } from "./fixtures/mechanism-town.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, interactionView, STATE, WORK } from "../src/interaction/state.ts";
import { packet } from "../src/interaction/work.ts";
import { MINUTE } from "../src/life/types.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { fitRequest, mockSettings } from "../src/model/tasks.ts";
import { storyView } from "../src/story/runtime.ts";
import { knownBy } from "../src/story/ledger.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { forkSave, rejectAtomic, rejectEdits, advanceTogether } from "./fixtures/world-contract.ts";

function midnight(seed?: number) {
  const town = mechanismTown(), engine = town.start(seed);
  engine.advanceVirtual(DAY_MS - engine.nowMs%DAY_MS);
  return {town,engine};
}
function currentJob(engine: SimulationEngine) {
  return Object.values(interactionView(engine).jobs).filter(j => j.task === "story").at(-1)!;
}
function claim(engine: SimulationEngine) {
  const job = currentJob(engine);
  const ticket = {timeline:interactionView(engine).timeline,id:job.id,task:job.task,attempt:job.attempt};
  command(engine,WORK,{op:"claim",...ticket,refs:[]});
  return {...ticket,attempt:ticket.attempt+1};
}
function submit(engine: SimulationEngine, candidate: Json) {
  const result = {op:"result",...claim(engine),value:{candidate},mode:"model"};
  command(engine,WORK,result);
  return result;
}
const graph = (nodes: Json[], causes: string[] = []) => ({kind:"graph",nodes,causes});
function groceries(cause: string) {
  return graph([
    {id:"supplies",kind:"activity",use:"groceries",offerAt:965,window:[1060,1180],next:{done:"pantry",decline:"budget",blocked:"budget"}},
    {id:"pantry",kind:"condition",use:"has-ingredients",window:[1090,1210],next:{met:"completed"}},
    {id:"budget",kind:"activity",use:"budget",window:[1181,1335],effect:"budget-relief",next:{done:"completed"}},
  ],[cause]);
}


test("受控规划只登记候选；按受理输入重放到采购完成才扣现金与库存",async t=>{
  const {town,engine} = midnight();
  const job = currentJob(engine), id = "model-"+job.id, snapshot = engine.snapshot();
  const s = interactionView(engine), frame = s.storyFrames![job.id]!;
  const cause = frame.facts.find(f => f.tag === "budget-history")!.id;
  const observed: string[] = [];
  const runner = new InteractionRunner(engine,town.options,{defaults:mockSettings},{mock:{async respond(req) {
    if (req.task !== "story") return townInteractionMock.respond(req);
    observed.push(req.prompt);
    return {text:JSON.stringify({candidate:groceries(cause)})};
  }}});
  t.after(()=>runner.close());
  await runner.run();
  assert.deepEqual(observed,[fitRequest({defaults:mockSettings},packet(s,town.options,job)).prompt]);
  assert.equal(currentJob(engine).status,"done");
  assert.equal(storyView(engine).active[id]!.slot,null);
  assert.ok(!storyView(engine).facts.some(f => f.chain === id));

  const replay=town.restore(snapshot);
  const accepted=engine.snapshot().journal.slice(snapshot.journal.length).filter(row=>row.kind==="behavior"&&row.id===WORK);
  assert.ok(accepted.length);
  for(const row of accepted) command(replay,WORK,row.payload);
  for(const minutes of [965,245]){
    for(const e of [engine,replay]) e.advanceVirtual(minutes*MINUTE);
    assert.deepEqual(replay.snapshot().world,engine.snapshot().world);
  }
  const story = storyView(engine), facts = story.facts.filter(f => f.chain === id);
  const purchase = facts.find(f => f.tag === "proposal-activity-groceries-done")!;
  assert.equal(story.archive[id]!.status,"completed");
  assert.ok(purchase && facts.some(f => f.tag === "proposal-condition-has-ingredients-met"));
  assert.deepEqual(facts[0]!.causes.map(e => e.id),[cause]);
  const history = engine.snapshot().journal.filter(h => h.atMs === purchase.at);
  assert.ok(history.some(h => h.id === "life.stock" && (h.payload as {source?:string}).source === "sale"));
  assert.ok(history.some(h => h.id === "life.resource" && (h.payload as {resource?:string; delta?:number}).resource === "cny" &&
    (h.payload as {delta:number}).delta < 0));
  assert.equal(story.reports.at(-1)!.generated.filter(key => key === id).length,1);
  assert.ok(!facts.some(f => f.tag === "proposal-activity-budget-done"));
  assert.equal(observed.length,1);
});

for(const [when,reason] of [["before","decline"],["after","blocked"]] as const)
  test("同一采购计划，闭馆时机改变失败原因但仍转向预算安排："+reason,()=>{
    const {town,engine} = midnight(), id = "model-"+currentJob(engine).id;
    const cause = interactionView(engine).storyFrames![currentJob(engine).id]!.facts[0]!.id;
    const result = submit(engine,groceries(cause)), count = storyView(engine).generated;
    command(engine,WORK,result);
    assert.equal(storyView(engine).generated,count);
    const close = () => sendLifeInput(engine,{type:"environment",place:"supermarket",closed:true});
    if (when === "before") close();
    engine.advanceVirtual(965*MINUTE);
    if (when === "after") {
      assert.equal(storyView(engine).active[id]!.slot?.stage,"soft");
      close();
    }
    const resume=forkSave(engine,town.restore);
    advanceTogether(engine,resume,(1350-965)*MINUTE);
    const story = storyView(engine), marks = story.facts.filter(f => f.chain === id).map(f => f.tag);
    assert.equal(marks.filter(tag=>tag==="proposal-activity-groceries-"+reason).length,1);
    assert.equal(marks.includes("proposal-activity-groceries-accept"),when === "after");
    assert.ok(!marks.includes("proposal-activity-groceries-done"));
    assert.ok(marks.includes("proposal-activity-budget-done"));
    assert.equal(story.archive[id]!.status,"completed");
    assert.equal(story.archive[id]!.slot,null);
    assert.ok(!engine.snapshot().world.events.some(e => e.id === "story.timer" && e.payload === id));
  });

for(const [seed,end] of [[1,"completed"],[7,"failed"]] as const)
  test("实际在场触发一次遭遇，结果只传给本人："+end,()=>{
    const {town,engine} = midnight(seed), id = "model-"+currentJob(engine).id;
    const step = {id:"a-private-name-from-the-model",kind:"encounter",use:"project-question",window:[820,940],
      next:{pass:"completed",fail:"failed"}};
    submit(engine,graph([step]));
    engine.advanceVirtual(819*MINUTE);
    const copy=forkSave(engine,town.restore);
    advanceTogether(engine,copy,MINUTE,124*MINUTE);
    const story = storyView(engine), c = story.archive[id]!;
    assert.equal(c.status,end);
    assert.equal(c.locks.n0!.attempts,1);
    assert.equal(story.facts.filter(f => f.chain === id && f.tag === "probability-check").length,1);
    assert.ok(knownBy(story,"rina",engine.nowMs).some(o => o.tag.startsWith("proposal-encounter-project-question")));
    assert.ok(!knownBy(story,"lead",engine.nowMs).some(o => o.tag.startsWith("proposal-encounter-project-question")));
    assert.ok(!JSON.stringify(story.facts).includes(step.id));
    command(engine,BEGIN,{id:"ask",actor:"lead",input:"刚才教室里出了什么事？",choice:null});
    assert.ok(!JSON.stringify(packet(interactionView(engine),town.options,interactionView(engine).jobs["u-ask"]!)).includes("project-question"));
    engine.advanceVirtual(DAY_MS - engine.nowMs%DAY_MS);
    const state = interactionView(engine);
    const daily = Object.values(state.jobs).filter(j => j.task === "daily" && j.actor === "lead").at(-1)!;
    const privatePage = packet(state,town.options,daily);
    assert.doesNotMatch(JSON.stringify(privatePage),/project-question|分工问题|a-private-name|proposal-encounter|"planner"/);
  });

test("错过在场时间不消耗抽签，同行人拒绝也不预留时段",()=>{
  const {engine} = midnight(8), id = "model-"+currentJob(engine).id;
  submit(engine,graph([{id:"a",kind:"encounter",use:"project-question",window:[60,180],next:{pass:"completed",fail:"failed"}}]));
  engine.advanceVirtual(625*MINUTE);
  assert.equal(storyView(engine).archive[id]!.status,"expired");
  assert.deepEqual(storyView(engine).archive[id]!.locks,{});
  assert.equal(storyView(engine).facts.filter(f=>f.chain===id&&f.tag==="probability-check").length,0);
  {
    const {town,engine} = midnight();
    town.options.storyPlanner!.activities["book-mates"]!.scores[1]!.threshold = 450;
    const id = "model-"+currentJob(engine).id;
    submit(engine,graph([{id:"notes",kind:"activity",use:"book-mates",offerAt:940,window:[970,1045],
      next:{done:"completed"},effect:"notes-rapport"}]));
    engine.advanceVirtual(941*MINUTE);
    const s = storyView(engine);
    const outcome = s.facts.find(f => f.chain === id && f.tag === "proposal-activity-book-mates-decline")!;
    assert.ok((outcome.data as {reasons:string[]}).reasons.includes("willingness:lead"));
    assert.equal(s.archive[id]!.slot,null);
    assert.ok(!s.facts.some(f => f.chain === id && f.tag === "appointment-started"));
    assert.equal(storyView(forkSave(engine,town.restore)).archive[id]!.slot,null);
  }
});

test("冻结材料、来源、动作、条件和时间窗逐项校验，错误提案保持原任务可用",()=>{
  const {town,engine} = midnight(), ticket = claim(engine);
  const step = {id:"a",kind:"activity",use:"budget",window:[1200,1310],next:{done:"completed"}};
  const payloads:Json[] = [
    graph([{...step,use:"divine.extension"}]),graph([{...step,actors:["teacher"]}]),
    graph([{...step,effect:"notes-rapport"}]),graph([{...step,effect:"budget-relief",next:{done:"b"}},{...step,id:"b",effect:"budget-relief"}]),
    graph([{...step,effects:[{type:"resource",key:"cny",delta:100}]}]),graph([{...step,observations:[{actor:"rina",tag:"private"}]}]),
    graph([{...step,next:{done:"a"}}]),graph([{...step,next:{done:"absent"}}]),graph([step,{...step,id:"island"}]),
    graph([{...step,window:[0,500]}]),graph([{...step,window:[4321,5000]}]),graph([{...step,offerAt:1300}]),
    graph([{...step,window:[1210,1211]}]),graph([{...step,next:{done:"b"}},{...step,id:"b",window:[50,100]}]),
    graph(Array.from({length:7},(_,i) => ({...step,id:"n"+i}))),graph([step],["f-9999"]),graph([step],["o-0"]),
    {kind:"cancel",target:"campus-crisis"},{kind:"postpone",target:"divine.someone",minutes:60},
  ];
  const finish=(w:SimulationEngine,candidate:Json)=>command(w,WORK,{...ticket,op:"result",mode:"model",value:{candidate}});
  for(const candidate of payloads) rejectAtomic(engine,()=>finish(engine,candidate));
  rejectAtomic(engine,()=>command(engine,WORK,{...ticket,op:"result",mode:"model",
    value:{candidate:graph([step]),narration:"已经约好了"}}));
  const quiet=forkSave(engine,town.restore);
  finish(quiet,null);
  assert.equal(currentJob(quiet).status,"done");
  assert.equal(storyView(quiet).generated,storyView(engine).generated);
  const snapshot=engine.snapshot();
  const frames=(s:typeof snapshot)=>s.world.attributes[STATE] as InteractionState;
  rejectEdits(snapshot,town.restore,{
    "冒用规划证据":s=>{frames(s).storyFrames![ticket.id]!.facts[0]!.description="不实依据";},
    "清空事实并擅改槽数":s=>{Object.assign(frames(s).storyFrames![ticket.id]!,{factSlots:0,facts:[]});},
    "删除整组冻结材料":s=>{delete frames(s).storyFrames;},
    "删除单项材料":s=>{delete frames(s).storyFrames![ticket.id];},
  });
  const late=forkSave(engine,town.restore);
  engine.advanceVirtual(1210*MINUTE);
  rejectAtomic(engine,()=>finish(engine,graph([step])),/已经开始/);
  late.advanceVirtual(DAY_MS);
  finish(late,graph([step]));
  assert.equal(interactionView(late).jobs[ticket.id]!.status,"expired");
  assert.ok(!storyView(late).active["model-"+ticket.id]);
});

test("跨日调整只改未来窗口，终止不能回收历史或二次抽签",()=>{
  const {town,engine} = midnight(), first = currentJob(engine), id = "model-"+first.id;
  submit(engine,graph([
    {id:"group",kind:"encounter",use:"project-question",window:[820,940],next:{pass:"later",fail:"later"}},
    {id:"later",kind:"condition",use:"library-open",window:[3200,3500],next:{met:"completed"}},
  ]));
  engine.advanceVirtual(DAY_MS);
  const next = currentJob(engine), frame = interactionView(engine).storyFrames![next.id]!;
  assert.deepEqual(frame.plans.map(p => p.id),[id]);
  const firstRoll = storyView(engine).active[id]!.locks.n0!;
  assert.equal(firstRoll.attempts,1);
  const before=storyView(engine);
  submit(engine,{kind:"postpone",target:id,minutes:75});
  const revised = storyView(engine), c = revised.active[id]!;
  assert.equal(c.version,2);
  assert.equal(revised.definitions[c.definition+"@1"]!.nodes.n1!.start,3200);
  assert.equal(revised.definitions[c.definition+"@2"]!.nodes.n1!.start,3275);
  assert.deepEqual(revised.definitions[c.definition+"@1"]!.nodes.n0,revised.definitions[c.definition+"@2"]!.nodes.n0);
  assert.deepEqual(c.locks.n0,firstRoll);
  assert.ok(revised.facts.some(f => f.chain === id && f.tag === "chain-revised"));
  assert.deepEqual(revised.facts.slice(0,before.facts.length),before.facts);
  const resume=forkSave(engine,town.restore);
  advanceTogether(engine,resume,DAY_MS);
  const later = currentJob(resume), previous = storyView(resume);
  assert.equal(interactionView(resume).storyFrames![later.id]!.plans[0]!.version,2);
  const canceled = submit(resume,{kind:"cancel",target:id});
  command(resume,WORK,canceled);
  const final = storyView(resume);
  assert.equal(final.archive[id]!.status,"canceled");
  assert.deepEqual(final.facts.slice(0,previous.facts.length),previous.facts);
  const mark = final.facts.find(f => f.chain === id && f.tag === "chain-canceled")!;
  assert.ok(mark.causes.some(a => a.id === previous.active[id]!.latest));
  assert.equal(final.generated,previous.generated);
  assert.deepEqual(final.archive[id]!.locks.n0,firstRoll);
  assert.ok(!resume.snapshot().world.events.some(e=>e.id==="story.timer"&&e.payload===id));
  assert.deepEqual(storyView(forkSave(resume,town.restore)),final);
});

test("冻结时可以撤回不代表收到回复时仍可撤回，已接受的预约须保护",()=>{
  const {engine,town} = midnight(), id = "model-"+currentJob(engine).id;
  submit(engine,graph([{id:"later",kind:"activity",use:"budget",offerAt:1480,window:[2400,2570],next:{done:"completed"}}]));
  engine.advanceVirtual(DAY_MS);
  const ticket = claim(engine);
  assert.ok(interactionView(engine).storyFrames![ticket.id]!.plans.some(p => p.id === id));
  const earlier=forkSave(engine,town.restore);
  const cancel=(w:SimulationEngine)=>command(w,WORK,{...ticket,op:"result",mode:"model",value:{candidate:{kind:"cancel",target:id}}});
  cancel(earlier);
  assert.equal(storyView(earlier).archive[id]!.status,"canceled");
  engine.advanceVirtual(41*MINUTE);
  assert.equal(storyView(engine).active[id]!.slot?.stage,"soft");
  rejectAtomic(engine,()=>cancel(engine),/已发生进展/);
});
