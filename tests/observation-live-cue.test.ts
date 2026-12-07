import assert from "node:assert/strict";
import test from "node:test";
import { workTableFixture } from "./fixtures/observation-work-table.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { observationLiveCue, witnessWorkTable } from "../src/player/observation-live-cue.ts";
import { afterSchoolLive } from "../src/presentation/samples/after-school.ts";

test("真实班级支线：双方自行完成行为，近景和演出有依据；缺席、未完成和回到旧档不重播", async () => {
  const {town,run,fact:f,floor}=workTableFixture();
  const before=observeWorld(run,town.config.life);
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
