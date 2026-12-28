import test from "node:test";
import assert from "node:assert/strict";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { command, restoreInteractionWorld } from "../../src/interaction/runtime.ts";
import { BEGIN, STATE, interactionView } from "../../src/interaction/state.ts";
import { storyView, sendStoryInput } from "../../src/story/runtime.ts";
import { interactionMock } from "../../src/model/interaction-mock.ts";
import { mockSettings } from "../../src/model/tasks.ts";
import type { TaskPort, TaskRequest } from "../../src/model/tasks.ts";


import { question, subjectiveWorld } from "../../research/persona/subjective-world.ts";
import type { Scenario } from "../../research/persona/subjective-world.ts";

import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";

function study(scenario:Scenario,budget=8192){
  const {engine,registry,life,options}=subjectiveWorld(scenario);
  const calls:TaskRequest[]=[];
  const service:TaskPort={async respond(req){
    calls.push(req);
    if(req.task==="understand")return {text:JSON.stringify({items:[{kind:"ask",quote:question}],scope:"past"})};
    if(req.task!=="express"||req.data.input!==question)return interactionMock.respond(req);
    const evidence=req.data.evidence as {ref:string;text:string}[];
    if(!evidence.length)return {text:budget===1350?"没有吧。":'{"impression":"没有啊。"}'};
    const item=evidence.find(x=>x.text.includes("蓝色的信号旗升起来了"))!;
    return {text:JSON.stringify({say:item.text.includes("转述")?"原来升过。是同学告诉我的。":"看见了。",refs:[item.ref]})};
  }};
  const runner=new InteractionRunner(engine,options,{defaults:mockSettings,tasks:{express:{inputBudget:budget}}},{mock:service});
  const current=()=>interactionView(engine);
  const ask=async(id:string)=>{
    const before=structuredClone(storyView(engine)),offset=calls.length;
    command(engine,BEGIN,{actor:"lead",id,input:question});
    await runner.run();
    assert.deepEqual(storyView(engine),before);
    assert.deepEqual(calls.slice(offset).map(q=>q.task),["understand","express"]);
    return {turn:current().turns[id]!,request:calls.at(-1)!};
  };
  function checkpoint(){
    const snapshot=readManualSave(writeManualSave(engine.snapshot()));
    assert.deepEqual(restoreInteractionWorld(registry,life,options,snapshot).snapshot(),snapshot);
    return snapshot;
  }
  return {engine,runner,ask,current,checkpoint,restore:(snap:ReturnType<typeof checkpoint>)=>restoreInteractionWorld(registry,life,options,snap)};
}

test("独立实验：未见、遗忘、从未发生的角色视角完全相同，篡改主观标记拒读",async t=>{
  const prompts=new Set<string>();
  for(const scenario of ["absent","unseen","forgotten"] as const){
    const s=study(scenario);
    t.after(()=>s.runner.close());
    assert.equal(storyView(s.engine).facts.some(f=>f.tag==="flag-raised"),scenario!=="absent");
    const {turn,request}=await s.ask("first");
    prompts.add(request.system+request.prompt);
    assert.deepEqual(request.data.evidence,[]);
    assert.deepEqual([turn.reply?.text,turn.reply?.perspective],["没有啊。","self-impression"]);
    if(scenario==="forgotten")assert.ok(turn.rolls.some(r=>r.draw>=r.chance));
    assert.ok(!s.current().memories.lead!.some(m=>m.source==="reply"&&m.original==="first"));
    const forged=s.checkpoint();
    const state=forged.world.attributes[STATE] as unknown as ReturnType<typeof interactionView>;
    delete state.turns.first!.reply!.perspective;
    assert.throws(()=>s.restore(forged));
  }
  assert.equal(prompts.size,1);
});

test("目击相同且已召回；只改变发送预算会改变可以引用的证据",async t=>{
  for(const budget of [8192,1350]){
    const s=study("remembered",budget);
    t.after(()=>s.runner.close());
    const {request,turn}=await s.ask("check");
    assert.match(JSON.stringify(turn.frame!.evidence),/目击：蓝色的信号旗升起来了/);
    assert.ok(turn.rolls.some(roll=>roll.draw<roll.chance));
    if(budget===1350){
      assert.equal(request.data.unconfirmedPast,true);
      assert.deepEqual(request.data.evidence,[]);
      assert.deepEqual(s.current().jobs["v-check"]!.refs,[]);
      assert.deepEqual([turn.reply?.text,turn.reply?.perspective],["没有吧。","self-impression"]);
    }else{
      assert.match(JSON.stringify(request.data.evidence),/目击：蓝色的信号旗升起来了/);
      assert.deepEqual([turn.reply?.text,turn.reply?.perspective],["看见了。",undefined]);
    }
    s.checkpoint();
  }
});

test("同学转述能修正判断，但不回填旧回应，也不将主观否认写入日记",async t=>{
  const s=study("unseen");
  t.after(()=>s.runner.close());
  const {turn:first}=await s.ask("first");
  sendStoryInput(s.engine,{op:"tell",request:"learn",actor:"friend",to:"lead",observation:"k-0"});
  const {turn:next}=await s.ask("again");
  assert.match(next.reply!.text,/同学/);
  assert.match(JSON.stringify(next.frame!.evidence),/转述：蓝色的信号旗升起来了/);
  assert.deepEqual(next.frame!.recent,[]);
  assert.deepEqual(s.current().turns.first,first);
  const heard=s.current().memories.lead!.find(m=>m.source==="heard"&&m.original==="first")!;
  assert.equal(heard.lastRecall,null);
  assert.ok(!next.rolls.some(r=>r.ref===heard.ref));
  s.engine.advanceVirtual(86_400_000);
  await s.runner.run();
  const pages=Object.values(s.current().pages).filter(p=>p.actor==="lead");
  assert.ok(pages.length);
  for(const page of pages){
    assert.ok(!page.frame.evidence.some(item=>item.ref===heard.ref));
    assert.doesNotMatch(JSON.stringify(page),/没有啊/);
  }
});
