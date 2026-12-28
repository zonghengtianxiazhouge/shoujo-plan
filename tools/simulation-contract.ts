import assert from "node:assert/strict";
import type { SimulationEngine } from "../src/core/engine.ts";
import { applyInput, type SimulationInput } from "../src/core/input.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import type { LifeConfig, Person } from "../src/life/types.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

// The trace must be sufficient to replay the run, including the final rate
// normalization and same-instant flushes. Never record a failed input.
export function playback(engine:SimulationEngine, trace:SimulationInput[]) {
  function send(input:SimulationInput) {
    applyInput(engine,input);
    trace.push(input);
  }
  function reach(target:number,rate:number) {
    const elapsedMs=(target-engine.nowMs)/rate;
    assert.ok(Number.isSafeInteger(elapsedMs)&&elapsedMs>=0);
    send({type:"rate",channel:"online",rate});
    send({type:"online",elapsedMs});
    assert.equal(engine.nowMs,target);
  }
  return {send,reach};
}

export function reload(engine:SimulationEngine,restore:(data:EngineSnapshot)=>SimulationEngine) {
  const before=engine.snapshot();
  const resumed=restore(readManualSave(writeManualSave(before)));
  assert.deepEqual(resumed.snapshot(),before);
  return resumed;
}

// Reconstruct balances from the initial configuration and journal, independent
// of the final view. A reservation on a resource absent from inventory also counts.
export function reconcile(snapshot:EngineSnapshot,config:LifeConfig) {
  const balances=Object.fromEntries(Object.entries(config.actors).map(([id,actor])=>[id,{...actor.resources}]));
  const flows:Record<string,number>={};
  for (const entry of snapshot.journal) {
    if (entry.id!=="life.resource") continue;
    const {actor,resource,delta,balance,source}=entry.payload as {
      actor:string;resource:string;delta:number;balance:number;source:string
    };
    const account=balances[actor]!;
    const amount=(account[resource]??0)+delta;
    assert.equal(amount,balance,actor+"/"+resource+" at "+entry.atMs);
    assert.ok(Number.isSafeInteger(amount)&&amount>=0&&amount<=config.inventoryCaps[resource]!);
    account[resource]=amount;
    if (actor==="lead") {
      const key=resource+"/"+source;
      flows[key]=(flows[key]??0)+delta;
    }
  }
  for (const [id,expected] of Object.entries(balances)) {
    const person=snapshot.world.attributes["life.person."+id] as Person;
    assert.deepEqual(person.resources,expected,id);
    const reserved:Record<string,number>={};
    for (const run of person.active) {
      for (const [key,units] of Object.entries(run.reserved)) {
        const held=(reserved[key]??0)+units;
        assert.ok(held<=(expected[key]??0),id+" overcommitted "+key);
        reserved[key]=held;
      }
    }
  }
  return {balances,flows};
}
