import assert from "node:assert/strict";
import { test } from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { pairRunner } from "../src/adapters/pair-runner.ts";
import { records,START,edition } from "../src/interaction/school-days.ts";
import { directorInput,logbook } from "../src/interaction/school-director.ts";
import { schoolProposal } from "../src/interaction/proposal.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { MINUTE } from "../src/life/types.ts";
import { directPower } from "../src/divine/runtime.ts";
import type { SimulationEngine } from "../src/core/engine.ts";

const town=officialTown();
const read=(e:SimulationEngine)=>town.restore(readManualSave(writeManualSave(e.snapshot())));
const log=(e:SimulationEngine)=>logbook(e,storyView(e));
async function morning(choice:"accept"|"decline"){
  const e=town.start(undefined,"school");
  e.advanceVirtual(Date.UTC(2026,11,9,7,50)-e.nowMs);
  const runner=pairRunner(e,town.options);
  runner.enable({async respond(req){
    const d=JSON.parse(req.prompt),c=records(e).at(-1)!;
    const v=c.id==="step-0"?{choice:"invite",peer:"chinatsu",say:"明天四点半去街上散步吗？",plan:d.choices[0].index}:
      c.id==="step-1"?{choice,peer:"lead",say:choice==="accept"?"好，四点半见。":"明天我不想去。"}:{choice:"pass"};
    return {text:JSON.stringify({...v,mind:"私人顾虑"})};
  }});
  await runner.drain();e.advanceVirtual(MINUTE);await runner.drain();runner.stop();
  e.advanceVirtual(Date.UTC(2026,11,10)-e.nowMs);
  return read(e);
}
test("日结分开拒绝与已有约定，候选不能改约、改判或冒充新证据",async()=>{
  for(const choice of ["decline","accept"] as const){
    const e=await morning(choice),f=log(e).at(-1)!.frame;
    const pair=f.options.find(o=>o.peer)!;
    assert.equal(pair.hold,choice==="decline"?"declined:step-1":"booked:step-1");
    const input=directorInput(f,town.config.life),ids=input.options.map(x=>x.id);
    assert.doesNotMatch(JSON.stringify(input),/私人顾虑|散步吗|明天我不想去|危机|友谊/);
    assert.throws(()=>schoolProposal({candidate:pair.id},ids),/未知故事候选/);
    assert.throws(()=>schoolProposal({candidate:null,action:"cancel"},ids),/未知字段/);
    assert.throws(()=>schoolProposal({candidate:{kind:"graph",causes:[pair.source]}},ids),/未知故事候选/);
    if(choice==="accept"){
      assert.ok(storyView(e).active["pair-step-1"]?.slot);
      assert.deepEqual(ids,[]);
      const s=bindMioSession(e,town);let count=0;
      s.ordinary({async respond(r){
        if(r.task==="story")count++;
        return {text:JSON.stringify({diary:"日记。",refs:[],summaries:[]})};
      }},true);
      await s.advance(MINUTE);s.close();
      assert.equal(count,0);
      assert.equal(log(read(e)).at(-1)?.choice?.key,null);
      assert.ok(storyView(e).active["pair-step-1"]?.slot);
    }else assert.ok(ids.length>0);
  }
});

test("日结只给一次选择，校验后才可按本人意愿履行；本人放下不会重排或改写赠予",async()=>{
  const e=await morning("decline"),f=log(e).at(-1)!.frame;
  const option=f.options.find(o=>o.slot?.action==="teacher-talk")!;
  const s=bindMioSession(e,town);let selected=0;
  s.ordinary({async respond(r){
    if(r.task==="story"){
      selected++;
      assert.ok(r.data.director);
      return {text:JSON.stringify({candidate:option.id,reason:"仅导演可知的批注"})};
    }
    return {text:JSON.stringify({diary:"日记。",refs:[],summaries:[]})};
  }},true);
  await s.advance(MINUTE);s.close();assert.equal(selected,1);
  const forged=e.snapshot();
  (forged.journal.find(h=>h.id==="school.direction")!.payload as {key:string}).key="foreign";
  assert.throws(()=>town.restore(forged),/依据或选择/);
  const changed=e.snapshot();
  (changed.journal.find(h=>h.id==="school.review")!.payload as {options:{source:string}[]}).options[0]!.source="invented";
  assert.throws(()=>town.restore(changed),/依据或选择/);
  for(const testCase of ["offer","pass"]){
    const branch=read(e);
    directPower(branch,"gift",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:20}]});
    const before=branch.historySize;
    const session=bindMioSession(branch,town);let offers=0;
    session.ordinary({async respond(r){
      assert.notEqual(r.task,"story");
      assert.doesNotMatch(r.prompt,/仅导演可知的批注|school\.direction|campus-crisis|window-207/);
      const d=JSON.parse(r.prompt),o=d.choices?.find((x:{soloOnly:boolean})=>x.soloOnly);
      if(o)offers++;
      return {text:JSON.stringify(!r.data.pair?{say:"嗯。",refs:[]}:
        {mind:"自己做决定。",...o&&testCase==="offer"?{choice:"solo",plan:o.index}:{choice:"pass"}})};
    }},true);
    session.enablePairs();await session.advance(18*60*MINUTE);session.close();
    const back=read(branch),book=log(back).at(-1)!;
    assert.equal(offers,1);
    assert.deepEqual(branch.snapshot().journal.slice(0,before),back.snapshot().journal.slice(0,before));
    assert.equal(records(back).filter(x=>x.opening).length,offers);
    assert.equal(storyView(back).facts.some(f=>f.tag==="teacher-listened"),testCase==="offer");
    assert.equal(book.result?.outcome,testCase==="offer"?"pair-done":"passed");
    assert.equal(log(back).length,log(e).length);
  }
});

test("周末回望七天，普通未启用局沿用原日结；上周公开事实不会当成今天重排理由",()=>{
  const e=town.start(undefined,"school");
  e.runBehavior(START,edition);
  e.advanceVirtual(Date.UTC(2026,11,14)-e.nowMs);
  const f=log(read(e)).at(-1)!.frame;
  assert.equal(f.week?.days,7);
  assert.equal(f.lines.length,4);
  assert.ok(f.lines.some(x=>x.changes>0));
  const other=town.start(undefined,"school");
  other.advanceVirtual(8*60*MINUTE);
  assert.deepEqual(log(other),[]);
});

test("同一批可用候选：程序挑选、跳过、恢复联网指令，已订事项不变",async t=>{
  const {connectOfficial}=await import("../src/app/mio-connection.ts");
  const {policyKey}=await import("../src/app/model-policy.ts");
  const caseWithOptions=await morning("decline");
  const store=new Map<string,string>(),requests:string[]=[];
  const localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)};
  const prompt="只有重复线索、没有新选择时留白。";
  const fetch:typeof globalThis.fetch=async (_,init)=>{
    const b=JSON.parse(String(init?.body)),question=b.messages.at(-1).content;
    let content='{"ok":true}';
    if(!question.startsWith("返回 {")){
      requests.push(b.messages[0].content);
      assert.ok(JSON.parse(question).director.options.length);
      content='{"candidate":null,"reason":"留白"}';
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
  };
  for(const [name,value] of Object.entries({window:{localStorage},localStorage,fetch})){
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else Reflect.deleteProperty(globalThis,name);});
  }
  for(const run of ["local","skip","custom","reset","booked"]){
    const enabled=run==="custom"||run==="reset";
    const rules={daily:{enabled:false},initiative:{enabled:false},story:{enabled:false},
      director:{enabled,fallback:run==="local"?"local":"skip",prompt:run==="custom"?prompt:""}};
    localStorage.setItem(policyKey,JSON.stringify({version:1,rules}));
    const e=run==="booked"?await morning("accept"):read(caseWithOptions);
    requests.length=0;
    const session=bindMioSession(e,town);
    await connectOfficial(session,"ordinary","test","",reason=>assert.fail(reason),{story:"director"},
      {protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"});
    await session.advance(MINUTE);session.close();
    const restored=read(e),choice=log(restored).at(-1)!.choice;
    assert.ok(choice);
    assert.equal(!!choice.key,run==="local");
    assert.equal(requests.length,enabled?1:0);
    assert.equal(!!requests[0]?.includes(prompt),run==="custom");
    if(run==="booked")assert.ok(storyView(restored).active["pair-step-1"]?.slot);
  }
});
