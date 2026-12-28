import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { lifeView } from "../src/life/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { townMoment } from "../src/observation/town.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

test("从周日书桌到周一教室，途中存读与连续运行抵达同一课堂",()=>{
  const town=officialTown(),life=town.config.life,engine=town.start(),start=engine.nowMs;
  const at=(minute:number,run=engine)=>{
    if(run.nowMs<start+minute*MINUTE)run.advanceVirtual(start+minute*MINUTE-run.nowMs);
    const before=run.snapshot(),moment=observeWorld(run,life).town!;
    assert.deepEqual(run.snapshot(),before);
    return moment;
  };
  const opening=at(0);
  assert.deepEqual([opening.action?.id,opening.action?.facility,opening.action?.due,opening.present],["prepare","desk",start+35*MINUTE,[]]);
  assert.deepEqual(at(200).concurrent.map(x=>x.id),["drink"]);
  assert.equal(at(300).action?.id,"sleep");
  const road=at(815);
  assert.deepEqual([road.location,road.present,road.journey?.nodes,road.journey?.leg],[null,[],["bakery","school","classroom"],0]);
  assert.ok(road.journey!.legProgress>0&&road.journey!.legProgress<1);
  const loaded=town.restore(readManualSave(writeManualSave(engine.snapshot())));
  for(const minute of [815,820,865]){
    const moment=at(minute);assert.deepEqual(at(minute,loaded),moment);
    if(minute===820)assert.equal(moment.journey?.leg,1);
  }
  const lesson=at(865);
  assert.deepEqual([lesson.location,lesson.action?.id,lesson.action?.partners],["classroom","morning-class",[]]);
  assert.ok(lesson.present.some(x=>x.id==="teacher"));
  assert.doesNotMatch(JSON.stringify(lesson),/decision|traits|resources|origin|mood|candidates|severity|claim|suspended/);
  const control=town.start();control.advanceVirtual(865*MINUTE);
  assert.deepEqual(engine.snapshot(),control.snapshot());
});

test("共同赴约要同场且同一约定，改名和暂停续接不改变参与者或最初起点",()=>{
  const town=officialTown(),life=town.config.life,view=lifeView(town.start(),life);
  const [lead,peer,other]=view.people;
  assert.ok(lead&&peer&&other);
  const action={...lead.active[0]!,id:"shared-reading",origin:"private-slot",elapsed:MINUTE,segmentStart:view.now+2*MINUTE,progress:1/35};
  lead.location=peer.location=other.location="library";
  lead.active=[action];peer.active=[{...action}];other.active=[{...action,origin:"different-slot"}];
  life.actions["shared-reading"]!.label="改名";
  for(const present of [true,false]){
    peer.location=present?"library":null;
    const moment=townMoment(life,view,lead);
    const {id,started,due,partners}=moment.action!;
    assert.deepEqual([id,started,due,partners],[action.id,action.start,action.start+action.duration+MINUTE,present?[peer.id]:[]]);
    assert.doesNotMatch(JSON.stringify(moment),/private-slot|different-slot/);
  }
});
