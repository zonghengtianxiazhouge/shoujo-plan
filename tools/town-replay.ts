import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { writeManualSave,readManualRecord } from "../src/storage/schemas.ts";
import { scripts } from "../tests/fixtures/first-meeting.ts";
import { opening } from "./current-opening.ts";

const town=officialTown();
const read=(source:string)=>town.restore(readManualRecord(source,true).snapshot);
for(const [route,lines] of Object.entries(scripts)){
  const {engine,requests}=await opening(town,19,lines);
  const repeated=await opening(town,19,lines);
  assert.deepEqual(repeated.requests,requests);
  assert.deepEqual(repeated.engine.snapshot(),engine.snapshot());
  let split=read(writeManualSave(repeated.engine.snapshot()));
  for(let day=1;day<=7;day++){
    engine.advanceVirtual(DAY_MS);
    split.advanceVirtual(DAY_MS-split.nowMs%DAY_MS-1);
    split=read(writeManualSave(split.snapshot()));
    split.advanceVirtual(engine.nowMs-split.nowMs);
    if(day===4)for(const world of [engine,split])
      directPower(world,"gift",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:60}]});
    assert.deepEqual(split.snapshot(),engine.snapshot(),route+" day "+day);
    assert.equal(storyView(engine).reports.length,day);
    assert.deepEqual(interactionView(split).pages,interactionView(engine).pages);
  }
  console.log(route,requests.length,"fixture requests; 7 midnight restores and replay identical");
}
