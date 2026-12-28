import assert from "node:assert/strict";
import test from "node:test";
import { workTableFixture } from "./fixtures/observation-work-table.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { observationLiveCue, witnessWorkTable } from "../src/player/observation-live-cue.ts";
import { afterSchoolLive } from "../src/presentation/samples/after-school.ts";
import {display} from "./fixtures/observed-display.ts";
import type { Observation } from "../src/observation/types.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import {writeManualSave} from "../src/storage/schemas.ts";

test("同一份真实签字：画面和结算两道条件缺一不可",async t=>{
  const {town,run,fact,floor}=workTableFixture();
  const observe=()=>observeWorld(run,town.config.life);
  const view=observe(),moment=view.town!,action=moment.action!;
  await t.test("玩家读取现场不能自行作证，需等双人镜头确实上屏",()=>{
    const player=playerRuntime(new Date(floor),()=>0,undefined,false,true);
    try{
      player.load(writeManualSave(run.snapshot()));
      const current=player.observe();
      assert.equal(player.observationCue(current),undefined);
      assert.equal(player.observationCue(current,false),undefined);
      assert.equal(player.observationCue(current,true)?.kind,"focus");
      assert.equal(player.observationCue(current,false),undefined);
    }finally{player.close();}
  });
  await t.test("换人、换地点、换座位、换段、换同伴都不是同一帧",()=>{
    const variants:Observation[]=[{...view,station:"classroom"},
      ...[{id:"rina"},{location:"library"},{present:[]},{action:null},
        ...[{id:"shower"},{serial:action.serial+1},{segmentStart:action.segmentStart+1},{partners:[]},{seat:"other"}]
          .map(change=>({action:{...action,...change}}))]
        .map(change=>({...view,town:{...moment,...change}}))];
    const d=display();
    assert.equal(d.pulse(view),false);
    for(const v of variants){
      assert.equal(d.frame.matches(view,v),false);
      assert.equal(d.frame.matches(view,view),true);
    }
    d.frame.update(variants[0]!);d.frame.update(view);
    assert.equal(d.frame.matches(view,view),false);
  });
  await t.test("提交与上屏分开；迟到、遮挡、读档与设备丢失都不能借前一帧",()=>{
    for(const reason of ["covered","hidden","reset","lost","complete"]){
      const d=display(),visible=()=>reason!=="hidden";
      d.delay(true);d.frame.submit(view,()=>reason!=="covered");d.frame.poll(view,visible);
      assert.equal(d.frame.matches(view,view),false);
      if(reason==="lost")d.lose();
      if(reason==="reset")d.frame.clear();
      d.delay(false);d.frame.poll(view,visible);
      assert.equal(d.syncs.size,0);
      const next={...view,time:view.time+500};
      assert.equal(d.frame.matches(view,next),reason==="complete");
      assert.equal(d.frame.matches(next,next),false);
    }
  });
  const pair=witnessWorkTable(view);
  assert.ok(pair);
  const solo={...view,town:{...moment,present:moment.present.filter(p=>p.id!=="rina")}};
  assert.equal(witnessWorkTable(solo),undefined);
  assert.deepEqual(observationLiveCue(run,view,"class",floor),{kind:"focus",actionSerial:action.serial});
  run.advanceVirtual(fact.at-run.nowMs);
  const now=observe();
  assert.equal(observationLiveCue(run,now,"class",floor,witnessWorkTable(solo)),undefined);
  assert.equal(observationLiveCue(run,now,"loaded",now.time,pair),undefined);
  const result=observationLiveCue(run,now,"class",floor,pair);
  assert.deepEqual(result,{kind:"performance",timelineId:"class",factId:fact.id});
  const {scene}=await afterSchoolLive("class",fact.id);
  assert.equal(scene.mode,"live");
  assert.deepEqual(scene.sourceFactIds,[fact.id]);
  assert.deepEqual(scene.contentSnapshot.actors.map(a=>a.actorId),["mio","rina"]);
  assert.ok(scene.contentSnapshot.commands.every(c=>c.kind!=="line"||c.style==="narration"));
  run.advanceVirtual(11*60_000);
  assert.notEqual(observationLiveCue(run,observe(),"class",floor,pair)?.kind,"performance");
});
