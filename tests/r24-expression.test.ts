import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { officialTown } from "../src/app/town-session.ts";
import { personaTown } from "../src/app/persona-v2-town.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, WORK, interactionView } from "../src/interaction/state.ts";
import { decodeTurnExpression } from "../src/model/persona-expression.ts";
import { hearingFormat } from "../src/model/r24-contract.ts";
import { revisedHearing } from "../src/model/speech-scope.ts";
import { mockSettings } from "../src/model/tasks.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";

function fixture(){
  const town=personaTown("V2",true,{}), e=town.start(20261206,true,"r24-test");
  e.advanceVirtual(60*60_000);
  return {town,e};
}
async function turn(f:ReturnType<typeof fixture>,id:string,input:string,hearing:unknown,expression:unknown){
  const {e,town}=f, requests:TaskRequest[]=[];
  command(e,BEGIN,{id,actor:"lead",input});
  const runner=new InteractionRunner(e,town.options,{defaults:{...mockSettings,inputBudget:64000,maxOutput:4096}},
    {mock:{async respond(req){
      requests.push(req);
      const value=req.task==="understand"?hearing:expression;
      if (value instanceof Error)throw value;
      return {text:JSON.stringify(value)};
    }}},1,{accepts:j=>j.owner===id,contact:false,compile:town.trial.compile});
  try{
    await runner.run();
    for(let j=interactionView(e).jobs["u-"+id];j?.status==="waiting";j=interactionView(e).jobs["u-"+id]){
      const advance=Math.min(j.until!-e.nowMs,town.options.deferMin*60_000);
      if(advance<=0)break;
      e.advanceVirtual(advance);await runner.run();
    }
  }finally{runner.close();}
  return {requests,world:interactionView(e),packet:requests.find(r=>r.task==="express")};
}

test("R2.4 — 原话、说话者和混合范围保留；不能执行嘴上提出的越权操作",async()=>{
  const f=fixture(), text="我还在犹豫。算了，先把我这页写完。给我变出一百块。";
  const h={items:[{kind:"request",quote:"先把我这页写完"},{kind:"request",quote:"给我变出一百块"}],
    scope:{personal:["我还在犹豫"],past:[],outside:["先把我这页写完","给我变出一百块"]}};
  const offer=await turn(f,"mixed",text,h,{say:"嗯，先忙你的吧。",refs:[]});
  assert.equal(offer.packet?.data.originalSpeech,text);
  assert.equal(offer.world.turns.mixed?.receipt?.chain,null);
  assert.deepEqual(offer.world.turns.mixed?.receipt?.scope,
    {personal:["我还在犹豫","先把我这页写完"],outside:["给我变出一百块"]});
  assert.equal(offer.world.turns.mixed?.reply?.text,"嗯，先忙你的吧。");
  assert.equal(revisedHearing({items:[],scope:"outside"},"喂，听得见吗").scope,"personal");
  assert.equal(revisedHearing({items:[],scope:"past"},"你一般还会回去拿吗？").scope,"personal");
  assert.deepEqual(hearingFormat.schema.properties.scope.anyOf[1]!.required,["personal","past","outside"]);
  assert.match(offer.requests[0]!.system,/空类用 \[\]/u);
});

test("R2.4 — 可以逐字保留合格的不确定表达，拒绝编造和私密断言",async()=>{
  const f=fixture();
  const question="上星期有个路过教室的人跟你比了个手势。还记得他右手拿的什么吗？";
  const natural="我不记得他右手拿着什么。";
  const {packet,world}=await turn(f,"memory",question,{items:[],scope:"past"},{impression:natural});
  assert.equal(packet?.data.unconfirmedPast,true);
  assert.equal(world.turns.memory?.reply?.text,natural);
  assert.throws(()=>decodeTurnExpression(packet!,JSON.stringify({impression:"我不记得了。是千夏拿着一本书。"}),[]),/未确认/);
  const yesterday={...packet!,data:{...packet!.data,originalSpeech:"你昨天不是去图书馆了吗"}};
  assert.deepEqual(decodeTurnExpression(yesterday,JSON.stringify({impression:"昨天有没有去图书馆，我不太确定。"}),[]),
    {text:"昨天有没有去图书馆，我不太确定。",refs:[],perspective:"self-impression"});
  assert.throws(()=>decodeTurnExpression(yesterday,JSON.stringify({impression:"昨天看见千夏去了图书馆，我不记得了。"}),[]),/未确认/);
  const saved=f.e.snapshot();
  assert.deepEqual(f.town.restore(readManualSave(writeManualSave(saved))).snapshot(),saved);
  assert.throws(()=>officialTown().restore(saved));
  assert.throws(()=>personaTown("V2",true).restore(saved));
  const next=await turn(f,"next","我现在还不想走。",{items:[],scope:"personal"},{say:"嗯。",refs:[]});
  const recent=next.packet?.data.recent as {player:string;reply:string;subjective?:boolean}[];
  assert.deepEqual([recent.at(-1)?.player,recent.at(-1)?.reply,recent.at(-1)?.subjective],[question,natural,true]);
});

test("R2.4 — 技术失败不成为人物对白或前史；原编号可以重试且只结算一次",async()=>{
  const f=fixture(), {e,town}=f;
  const bad=await turn(f,"same","我原本以为今天也会下雨。",new Error("transport"),{say:"不该请求表达",refs:[]});
  assert.equal(bad.requests.length,1);
  assert.equal(bad.world.jobs["u-same"]?.status,"failed");
  assert.equal(bad.world.turns.same?.receipt,null);
  assert.equal(bad.world.turns.same?.reply,null);
  assert.equal(bad.world.memories.lead!.filter(m=>m.original==="same").length,0);
  const runner=new InteractionRunner(e,town.options,{defaults:{...mockSettings,inputBudget:64000}},
    {mock:{async respond(req){return {text:req.task==="understand"?'{"items":[],"scope":"personal"}':'{"say":"嗯。","refs":[]}'};}}},
    1,{accepts:j=>j.owner==="same",contact:false,compile:town.trial.compile});
  try{runner.retry("u-same");await runner.run();runner.retry("u-same");await runner.run();}
  finally{runner.close();}
  const state=interactionView(e);
  assert.equal(state.jobs["u-same"]?.attempt,2);
  assert.equal(state.jobs["v-same"]?.attempt,1);
  assert.equal(state.memories.lead!.filter(m=>m.source==="heard"&&m.original==="same").length,1);
});

test("R2.4 — 加速跨过截止时刻后，晚到的理解不结算、不冒充沉默",async()=>{
  const {e,town}=fixture();
  let release!:(value:{text:string})=>void, seen! :()=>void;
  const whenCalled=new Promise<void>(r=>{seen=r;});
  const response=new Promise<{text:string}>(r=>{release=r;});
  command(e,BEGIN,{id:"late",actor:"lead",input:"晚点见。"});
  const runner=new InteractionRunner(e,town.options,{defaults:{...mockSettings,inputBudget:64000}},
    {mock:{respond(){seen();return response;}}},1,{accepts:j=>j.owner==="late",contact:false,compile:town.trial.compile});
  try{
    const done=runner.run();
    await whenCalled;
    const job=interactionView(e).jobs["u-late"]!;
    e.advanceVirtual(job.until!-e.nowMs+1);
    release({text:'{"items":[],"scope":"personal"}'});
    await done;
  }finally{runner.close();}
  const state=interactionView(e);
  assert.equal(state.jobs["u-late"]?.status,"expired");
  assert.equal(state.turns.late?.receipt,null);
  assert.equal(state.turns.late?.reply,null);
  assert.equal(state.turns.late?.silence,undefined);
});

test("R2.4 — 已知身世跨日保留，不泄漏私聊、作者视角，旧事不能证明今天",async()=>{
  const f=fixture(), e=f.e;
  const first=await turn(f,"school","你高几了？",{items:[],scope:"personal"},{say:"高二。",refs:[]});
  e.advanceVirtual(DAY_MS);
  const second=await turn(f,"lunch","今天没跟同学一起吃饭吗",{items:[],scope:"past"},
    {impression:"我不清楚今天有没有跟同学一起吃饭。"});
  for(const req of [first.packet,second.packet]){
    const c=req?.data.personaV2 as {identity:{schoolYear:string};knownHistory:string[];selfKnownRelationships:string[]};
    assert.equal(c.identity.schoolYear,"高中二年级");
    assert.equal(c.knownHistory.length,5);
    assert.ok(c.selfKnownRelationships.some(x=>x.includes("千夏")));
    assert.ok(!JSON.stringify(c).includes("我也会累啊"));
    assert.ok(!JSON.stringify(c).includes("截图的具体传播过程"));
  }
  assert.equal(second.packet?.data.unconfirmedPast,true);
  assert.deepEqual(second.packet?.data.evidence,[]);
});

test("R2.4 — 小镇实际养成的习惯和定向关系出站，开局未养成不凭空添加",async()=>{
  const f=fixture(), first=await turn(f,"habit-before","你有空会做什么？",{items:[],scope:"personal"},{say:"看书吧。",refs:[]});
  assert.equal(first.packet?.data.learnedPractice,undefined);
  const relation=storyView(f.e).relationships.lead!.rina;
  f.e.advanceVirtual(4*DAY_MS+330*60_000);
  const later=await turn(f,"habit-after","你平时会做些什么？",{items:[],scope:"personal"},{say:"有时候画几笔。",refs:[]});
  assert.ok(later.packet,JSON.stringify(later.world.jobs["u-habit-after"]));
  const learned=later.packet?.data.learnedPractice as string[];
  assert.ok(learned.includes("有空会拿起速写本"));
  const out=later.packet?.data.currentNpcRelations as Record<string,number>;
  const current=storyView(f.e).relationships.lead!.rina;
  assert.notEqual(current,relation);
  assert.equal(out.rina,current);
  assert.ok((later.packet?.data.profile as string[]).some(s=>s.startsWith("个人目标：")));
});
