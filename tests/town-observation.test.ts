import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { lifeView } from "../src/life/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { townMoment } from "../src/observation/town.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

test("正式周日晚到周一：画面只读；行程按每条边的真实耗时切段；在途读档", () => {
  const town = officialTown(), life = town.config.life, engine = town.start(), control = town.start();
  const now = () => observeWorld(engine,life).town!;
  const start = engine.nowMs, first = now();
  assert.equal(first.action?.id,"prepare");
  assert.equal(first.action?.facility,"desk");
  assert.equal(first.action?.due,start+35*MINUTE);
  assert.deepEqual(first.present,[]);
  function at(minutes:number) {
    engine.advanceVirtual(start + minutes * MINUTE - engine.nowMs);
    return now();
  }
  assert.equal(at(300).action?.id,"sleep");
  assert.equal(at(731).action?.id,"drink");
  assert.deepEqual(now().concurrent.map(r=>r.id),["idle"]);
  const departure = at(810);
  assert.equal(departure.location,null);
  assert.deepEqual(departure.present,[]);
  assert.deepEqual(departure.journey?.nodes,["room","street","school","classroom"]);
  assert.equal(at(813).journey?.leg,1);
  assert.equal(at(819).journey?.legProgress,.5);
  const before = engine.snapshot();
  const loaded = town.restore(readManualSave(writeManualSave(before)));
  assert.deepEqual(observeWorld(loaded,life).town,now());
  assert.deepEqual(engine.snapshot(),before);
  assert.equal(at(825).journey?.leg,2);
  const lesson = at(865);
  assert.equal(lesson.action?.id,"morning-class");
  assert.equal(lesson.location,"classroom");
  assert.ok(lesson.present.some(p=>p.id==="teacher"));
  assert.deepEqual(lesson.action.partners,[]);
  assert.doesNotMatch(JSON.stringify(lesson),/decision|traits|resources|origin|mood|candidates|severity|claim|suspended/);
  control.advanceVirtual(865*MINUTE);
  assert.deepEqual(engine.snapshot(),control.snapshot());
});

test("仅公开同场共同赴约者；恢复后保留行动起点、更新截止，不读取中文标签", () => {
  const town=officialTown(), life=town.config.life, engine=town.start();
  const view=lifeView(engine,life), [p,peer,other]=view.people;
  assert.ok(p && peer && other);
  const action={...p.active[0]!,id:"shared-reading",origin:"private-slot",elapsed:MINUTE,
    segmentStart:view.now+2*MINUTE,progress:1/35};
  p.location=peer.location=other.location="library";
  p.active=[action];peer.active=[{...action}];other.active=[{...action,origin:"different-slot"}];
  life.actions["shared-reading"]!.label="改名";
  const result=townMoment(life,view,p);
  assert.equal(result.action?.id,"shared-reading");
  assert.equal(result.action?.started,action.start);
  assert.equal(result.action?.due,action.start+action.duration+MINUTE);
  assert.deepEqual(result.action?.partners,[peer.id]);
  assert.doesNotMatch(JSON.stringify(result),/private-slot|different-slot/);
  peer.location=null;
  assert.deepEqual(townMoment(life,view,p).action?.partners,[]);
});
