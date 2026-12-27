import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { budgetLedger } from "../../src/adapters/r-series-budget-ledger.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { json } from "../../src/core/json.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { MINUTE } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import type { TaskRequest } from "../../src/model/tasks.ts";
import { playerRuntime } from "../../src/player/runtime.ts";
import { localMindKey } from "../../src/r3/local-life.ts";
import type { LocalMind } from "../../src/r3/local-life.ts";
import { planTraceNote } from "../../src/r3/local-plan.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";

const wall=Date.UTC(2026,11,6,18), start=Date.UTC(2026,11,9,17,20), id="think-shiori-20796-1";
const restEnd=start+26*MINUTE, musicEnd=restEnd+24*MINUTE;
type Snapshot=ReturnType<typeof readManualRecord>["snapshot"];
const state=(s:Snapshot)=>s.world.attributes["interaction.world"] as InteractionState;
const mind=(s:Snapshot)=>s.world.attributes[localMindKey("shiori")] as LocalMind;
const read=(p:ReturnType<typeof playerRuntime>)=>readManualRecord(p.save());
const facts=(s:Snapshot)=>s.journal.filter(h=>h.kind==="note"&&h.id==="life.action");
const trace=(s:Snapshot)=>s.journal.filter(h=>h.id===planTraceNote).map(h=>h.payload);
const reply=(value:unknown)=>({text:JSON.stringify(value),usage:{input:100,output:18}});
async function record(name:string,data:unknown){
  const dir=process.env.SHOUJO_PLANNING_EVIDENCE;
  if(dir)await writeFile(join(dir,name+".json"),JSON.stringify(data,null,2)+"\n",{flag:"wx"});
}
const choices=(r:TaskRequest)=>{
  const options=r.data.planningOptions as {id:string;intention:string;label:string}[];
  assert.equal(r.personaAudit?.actor,"shiori");
  assert.equal(r.personaAudit?.outlet,"planning");
  assert.equal(options.length,2);
  assert.equal(r.data.planningAnchor,options[0]!.id);
  assert.match(options[0]!.label,/休息/u);
  assert.match(options[1]!.label,/听音乐/u);
  assert.notEqual(options[0]!.intention,options[1]!.intention);
  assert.equal(r.data.goalMenu,undefined);
  assert.equal(r.data.reflectionOptions,undefined);
  return options.map(o=>o.id);
};

function driver(answer:(r:TaskRequest)=>Promise<ReturnType<typeof reply>>|ReturnType<typeof reply>, funded=true){
  let clock=0, raw:string|null=null, bank:string|null=null;
  const store={read:()=>raw,write(v:string){raw=v;},readAuthority:async()=>raw,
    async compareAndWrite(expected:string|null,next:string){assert.equal(expected,raw);raw=next;}};
  const ledger=budgetLedger({readAuthority:async()=>bank,async compareAndWrite(expected,next){assert.equal(expected,bank);bank=next;}},
    {id:"r6-local-planning-fixture",stage:"development",opensAt:wall-1,closesAt:wall+DAY_MS,
      authorization:{reference:"credential-free-fixture",currency:"USD",maxCostMicros:1}});
  const calls:{actor:string|null;kind:string;system:string;prompt:string;raw:string|null}[]=[];
  const open=()=>playerRuntime(new Date(wall),()=>clock,store,false,true,undefined,()=>wall,undefined,undefined,
    {world:"r-series-review.v1",personalPlanning:true,...(funded?{budget:{ledger,purpose:"development"}}:{}),
      service:{async respond(r){
        const row={actor:r.personaAudit?.actor??null,kind:Array.isArray(r.data.planningOptions)?"plan":r.task,
          system:r.system,prompt:r.prompt,raw:null as string|null};
        calls.push(row);
        const result=row.kind==="plan"?await answer(r):reply({silence:true});
        row.raw=result.text;
        return result;
      }}});
  return {open,calls,ledger,move(p:ReturnType<typeof open>,target:number){clock+=target-p.observe().time;p.tick();}};
}
async function prepare(driver_:ReturnType<typeof driver>){
  const p=driver_.open();
  await p.interact(g=>g.advance(start-p.observe().time-1));
  assert.equal(p.observe().time,start-1);
  return p;
}

test("一个自然种子对照：休息先实际完成；后续同一行动保留原因，不冒充模型改变行为",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("计划夹具不得联网");});
  const rows=[];
  for(const propose of [false,true]){
    const d=driver(r=>{const ids=choices(r);return reply({steps:propose?ids:[]});});
    const p=await prepare(d);
    let pending:ReturnType<typeof read>;
    try{
      d.move(p,start);
      await p.settled();
      pending=read(p);
      const initial=pending.snapshot, f=state(initial).plans?.[id];
      assert.equal(f?.anchor?.serial,111);
      assert.equal(f?.result?.status,propose?"accepted":"no_candidate");
      assert.equal(d.calls.filter(x=>x.kind==="plan").length,1);
      assert.equal(facts(initial).filter(n=>(n.payload as Fact).serial===111&&(n.payload as Fact).actor==="shiori"&&
        (n.payload as Fact).phase==="complete").length,0);
      if(propose){
        const edited={...initial,world:{...initial.world,attributes:{...initial.world.attributes,
          [localMindKey("shiori")]:json({...mind(initial),planning:{...mind(initial).planning,
            active:{...mind(initial).planning!.active!,step:1}}})}}};
        assert.throws(()=>p.load(writeManualSave(edited,pending.timeline)),/计划存档缺少|计划存档没有/u);
      }
    }finally{p.close();}
    const resumed=d.open();
    try{
      assert.deepEqual(state(read(resumed).snapshot).plans?.[id],state(pending.snapshot).plans?.[id]);
      if(propose)assert.equal(mind(read(resumed).snapshot).planning?.active?.serial,111);
      d.move(resumed,restEnd);
      await resumed.settled();
      const middle=read(resumed);
      d.move(resumed,musicEnd);
      await resumed.settled();
      const final=read(resumed);
      assert.equal(mind(final.snapshot).planning?.active,undefined);
      const expected=propose?[["already",0,111],["completed",0,111],["observed",1,112],["completed",1,112]]:[];
      assert.deepEqual(trace(final.snapshot).map(n=>{const row=n as {state:string;step:number;serial:number};return [row.state,row.step,row.serial];}),expected);
      const compare=final.snapshot.journal.filter(h=>h.id==="r-series.plan-compared");
      assert.equal(compare.length,propose?1:0);
      if(propose){const c=compare[0]!.payload as {without:unknown;selected:unknown};assert.deepEqual(c.selected,c.without);}
      assert.equal(d.calls.filter(x=>x.kind==="plan").length,1);
      const ledger=await d.ledger.read(), roots=Object.values(ledger.roots).filter(root=>root.lane==="plan");
      assert.equal(roots.length,1);
      assert.deepEqual([roots[0]?.actor,roots[0]?.virtualAt,roots[0]?.source],["shiori",start,id]);
      assert.equal(ledger.used.costMicros,0);
      rows.push({propose,pending,middle,final,wire:d.calls,ledger});
    }finally{resumed.close();}
  }
  assert.deepEqual(facts(rows[0]!.final.snapshot),facts(rows[1]!.final.snapshot));
  assert.equal(network.mock.callCount(),0);
  await record("paired",{seed:20261206,actualModelCalls:0,pairedChoices:rows});
});

test("原动作已经结束时迟来的计划失效；不能把下一步直接写进世界",async()=>{
  let enter!:()=>void, release!:(v:ReturnType<typeof reply>)=>void, accepted:string[]=[];
  const entered=new Promise<void>(resolve=>{enter=resolve;}), hold=new Promise<ReturnType<typeof reply>>(resolve=>{release=resolve;});
  const d=driver(async r=>{accepted=choices(r);enter();return hold;});
  const p=await prepare(d);
  try{
    d.move(p,start);
    const live=p.settled();
    await Promise.race([entered,live.then(()=>{throw Error("没到达计划在途关口");})]);
    d.move(p,restEnd);
    release(reply({steps:accepted}));
    await live;
    const s=read(p).snapshot;
    assert.equal(state(s).jobs[id]?.error,"intention_stale");
    assert.equal(state(s).plans?.[id]?.result,undefined);
    assert.deepEqual(trace(s),[]);
    assert.equal(d.calls.filter(x=>x.kind==="plan").length,1);
    assert.equal(mind(s).planning?.active,undefined);
    await record("late",{seed:20261206,actualModelCalls:0,snapshot:s,wire:d.calls,ledger:await d.ledger.read()});
  }finally{p.close();}
});

test("名单外活动被拒；缺额度或快进只记原因，不发角色计划",async()=>{
  const rows=[];
  for(const arm of ["invented","no-grant","fast"] as const){
    const d=driver(r=>reply({steps:[choices(r)[0],"arrange-with-classmates"]}),arm!=="no-grant");
    const p=await prepare(d);
    try{
      if(arm==="fast")await p.interact(g=>g.advance(1));
      else {d.move(p,start);await p.settled();}
      const s=read(p).snapshot;
      assert.equal(state(s).jobs[id]?.status,arm==="invented"?"failed":"expired");
      assert.equal(state(s).plans?.[id]?.result,undefined);
      assert.deepEqual(trace(s),[]);
      assert.equal(d.calls.filter(x=>x.kind==="plan").length,arm==="invented"?1:0);
      if(arm!=="invented")assert.ok(s.journal.some(h=>h.id==="r-series.plan-skipped"&&
        (h.payload as {reason:string}).reason===(arm==="fast"?"outside_foreground":"budget_required")));
      rows.push({arm,snapshot:s,wire:d.calls,ledger:await d.ledger.read()});
    }finally{p.close();}
  }
  await record("failure-classes",{seed:20261206,actualModelCalls:0,rows});
});
