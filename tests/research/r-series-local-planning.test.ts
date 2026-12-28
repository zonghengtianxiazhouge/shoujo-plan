import {heldResponse} from "./held-response.ts";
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
const count=(d:ReturnType<typeof driver>)=>d.calls.filter(x=>x.kind==="plan").length;
async function advance(d:ReturnType<typeof driver>,p:ReturnType<typeof d.open>,until:number){
  d.move(p,until);await p.settled();return read(p);
}
async function observe(propose:boolean){
  const d=driver(r=>{const ids=choices(r);return reply({steps:propose?ids:[]});});
  const p=await prepare(d);
  let pending:ReturnType<typeof read>;
  try{
    pending=await advance(d,p,start);
    const initial=pending.snapshot,plan=state(initial).plans?.[id];
    assert.deepEqual([plan?.anchor?.serial,plan?.result?.status,count(d)],[111,propose?"accepted":"no_candidate",1]);
    assert.ok(!facts(initial).some(n=>{
      const f=n.payload as Fact;
      return f.serial===111&&f.actor==="shiori"&&f.phase==="complete";
    }));
      if(propose){
        const edited={...initial,world:{...initial.world,attributes:{...initial.world.attributes,
          [localMindKey("shiori")]:json({...mind(initial),planning:{...mind(initial).planning,
            active:{...mind(initial).planning!.active!,step:1}}})}}};
        assert.throws(()=>p.load(writeManualSave(edited,pending.timeline)),/计划存档缺少|计划存档没有/u);
      }
    }finally{p.close();}
  const resumed=d.open();
  try{
    const branch=read(resumed).snapshot;
    assert.deepEqual(state(branch).plans?.[id],state(pending.snapshot).plans?.[id]);
    if(propose)assert.equal(mind(branch).planning?.active?.serial,111);
    const middle=await advance(d,resumed,restEnd),final=await advance(d,resumed,musicEnd);
    assert.equal(mind(final.snapshot).planning?.active,undefined);
    const rows=trace(final.snapshot) as {state:string;step:number;serial:number}[];
    const recorded=rows.map(r=>[r.state,r.step,r.serial]);
    assert.deepEqual(recorded,propose?[["already",0,111],["completed",0,111],["observed",1,112],["completed",1,112]]:[]);
    const checks=final.snapshot.journal.filter(h=>h.id==="r-series.plan-compared");
    assert.equal(checks.length,Number(propose));
    for(const check of checks){
      const {selected,without}=check.payload as {without:unknown;selected:unknown};
      assert.deepEqual(selected,without);
    }
    const ledger=await d.ledger.read();
    const roots=Object.values(ledger.roots).filter(r=>r.lane==="plan");
    assert.deepEqual(roots.map(r=>[r.actor,r.virtualAt,r.source]),[["shiori",start,id]]);
    assert.deepEqual([ledger.used.costMicros,count(d)],[0,1]);
    return {propose,pending,middle,final,wire:d.calls,ledger};
  }finally{resumed.close();}
}

test("休息后听音乐：计划和空白对照都由本人完成，计划不能认领改选",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("计划夹具不得联网");});
  const blank=await observe(false),planned=await observe(true);
  for(const at of ["pending","middle","final"] as const)
    assert.deepEqual(facts(planned[at].snapshot),facts(blank[at].snapshot));
  assert.equal(network.mock.callCount(),0);
  await record("paired",{seed:20261206,actualModelCalls:0,pairedChoices:[blank,planned]});
});

test("回答晚于休息结束：有调用、无结果、无计划",async()=>{
  const gate=heldResponse<ReturnType<typeof reply>>(),d=driver(gate.respond),p=await prepare(d);
  try{
    d.move(p,start);
    const live=p.settled();
    const steps=choices(await gate.reached(live));
    d.move(p,restEnd);gate.answer(reply({steps}));
    await live;
    const s=read(p).snapshot;
    assert.deepEqual([state(s).jobs[id]?.error,state(s).plans?.[id]?.result,trace(s),count(d),mind(s).planning?.active],
      ["intention_stale",undefined,[],1,undefined]);
    await record("late",{seed:20261206,actualModelCalls:0,snapshot:s,wire:d.calls,ledger:await d.ledger.read()});
  }finally{p.close();}
});

test("拒绝不在菜单中的下一步；无授权或快进应在派发前停止",async()=>{
  const rows=[];
  for(const [arm,reason] of [["invented",null],["no-grant","budget_required"],["fast","outside_foreground"]] as const){
    const d=driver(r=>reply({steps:[choices(r)[0],"arrange-with-classmates"]}),arm!=="no-grant");
    const p=await prepare(d);
    try{
      if(arm==="fast")await p.interact(g=>g.advance(1));
      else await advance(d,p,start);
      const s=read(p).snapshot;
      assert.equal(count(d),reason?0:1);
      assert.equal(state(s).jobs[id]?.status,reason?"expired":"failed");
      assert.deepEqual([trace(s),state(s).plans?.[id]?.result],[[],undefined]);
      if(reason)assert.ok(s.journal.some(h=>h.id==="r-series.plan-skipped"&&(h.payload as {reason:string}).reason===reason));
      rows.push({arm,snapshot:s,wire:d.calls,ledger:await d.ledger.read()});
    }finally{p.close();}
  }
  await record("failure-classes",{seed:20261206,actualModelCalls:0,rows});
});
