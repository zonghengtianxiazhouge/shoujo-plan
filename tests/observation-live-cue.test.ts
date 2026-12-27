import assert from "node:assert/strict";
import test from "node:test";
import { workTableFixture } from "./fixtures/observation-work-table.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { observationLiveCue, witnessWorkTable } from "../src/player/observation-live-cue.ts";
import { afterSchoolLive } from "../src/presentation/samples/after-school.ts";
import { ObservedFrame } from "../src/life3d/observed-frame.ts";
import type { Observation } from "../src/observation/types.ts";

test("真实班级支线：双方自行完成行为，近景和演出有依据；缺席、未完成和回到旧档不重播", async () => {
  const {town,run,fact:f,floor}=workTableFixture();
  const before=observeWorld(run,town.config.life);
  checkFrames(before);
  assert.equal(observationLiveCue(run,before,"town:example",floor)?.kind,"focus");
  const witness=witnessWorkTable(before);assert.ok(witness);
  run.advanceVirtual(60_000);
  const at=observeWorld(run,town.config.life), cue=observationLiveCue(run,at,"town:example",floor,witness);
  assert.deepEqual(cue,{kind:"performance",timelineId:"town:example",factId:f.id});
  const {scene}=await afterSchoolLive("town:example",f.id);
  assert.equal(scene.mode,"live");assert.deepEqual(scene.sourceFactIds,[f.id]);
  assert.deepEqual(scene.contentSnapshot.actors.map(a=>a.actorId),["mio","rina"]);
  assert.ok(scene.contentSnapshot.commands.filter(c=>c.kind==="line").every(c=>c.style==="narration"));
  assert.equal(observationLiveCue(run,at,"town:loaded",at.time,witness),undefined,"Opening a save or resuming after leaving does not replay it");
  const absent={...before,town:{...before.town!,present:before.town!.present.filter(p=>p.id!=="rina")}};
  assert.equal(witnessWorkTable(absent),undefined);
  assert.equal(observationLiveCue(run,at,"town:example",floor),undefined,"Not seen beforehand; no catch-up presentation");
  run.advanceVirtual(11*60_000);
  assert.notEqual(observationLiveCue(run,observeWorld(run,town.config.life),"town:example",floor,witness)?.kind,"performance");
});

function checkFrames(before:Observation){
  const town=before.town!,action=town.action!;
  let status=1,lost=false,deleted=0;
  const gl={
    TIMEOUT_EXPIRED:1,CONDITION_SATISFIED:2,ALREADY_SIGNALED:3,
    fenceSync:()=>({}),flush(){},clientWaitSync:()=>status,deleteSync(){deleted++;},isContextLost:()=>lost,
  } as unknown as WebGL2RenderingContext;
  const frame=new ObservedFrame(gl);
  const seen=()=>frame.matches(before,before);
  assert.equal(seen(),false,"画布和模型存在也不等于有画面");
  frame.submit(before,()=>false);frame.poll(before,()=>true);
  assert.equal(seen(),false,"被盖住时提交的画面不作证");
  frame.submit(before,()=>true);frame.poll(before,()=>true);
  assert.equal(seen(),false,"提交尚未完成");
  status=2;frame.poll(before,()=>false);
  assert.equal(seen(),false,"画面被盖住");
  frame.submit(before,()=>true);frame.poll(before,()=>true);
  assert.equal(seen(),true);
  const next={...before,time:before.time+500};
  assert.equal(frame.matches(before,next),true);
  assert.equal(frame.matches(next,next),false,"时钟又走了一拍却没有下一帧");
  const changed:Observation[]=[
    {...before,station:"classroom"},
    ...[{id:"rina"},{location:"library"},{present:[]},{action:null},
      {action:{...action,id:"shower"}},{action:{...action,serial:action.serial+1}},
      {action:{...action,segmentStart:action.segmentStart+1}},{action:{...action,partners:[]}}]
      .map(change=>({...before,town:{...town,...change}})),
  ];
  for(const other of changed)assert.equal(frame.matches(before,other),false);
  frame.update(changed[0]!);frame.update(before);
  assert.equal(seen(),false,"切回原对象不复用旧帧");
  frame.submit(before,()=>true);frame.clear();frame.poll(before,()=>true);
  assert.equal(seen(),false,"读档前的在途画面不能作证");
  lost=true;frame.submit(before,()=>true);frame.poll(before,()=>true);
  assert.equal(seen(),false,"图形上下文丢失");
  assert.equal(deleted,4);
}
