// Fresh, paused manual games only. No imported conversation, connections or
// player storage. The same inputs are usable in the Windows and web clients.
import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { at } from "../tests/fixtures/lived-stories.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";

const out=new URL("../dist/school-samples/",import.meta.url);
await mkdir(out,{recursive:true});
for(const [name,seed,hour,minute,expected] of [
  ["01 下课了",20261206,10,56,"pe-next"],
  ["02 窗外在下雨",2,10,56,"pe-rain"],
  ["03 差一点就响铃",2,11,9,"pe-rain"],
  ["04 跑到一半",20261206,11,15,"pe-next"],
]){
  const e=town.start(seed,"school"),s=bindMioSession(e,town);
  try{
    // Fold the two earlier evenings into the program-only diary before
    // anyone connects, so the player starts with no old billable work.
    for(const day of [7,8]){
      const midnight=at(day,0);
      e.advanceVirtual(midnight-e.nowMs);
      await s.settleOfflineDay(midnight,new Set(),"program");
    }
    e.advanceVirtual(at(8,hour,minute)-e.nowMs);
    e.setRate("online",1);e.setPaused(true);
    const data=writeManualSave(e.snapshot()),game=town.restore(readManualSave(data));
    const notices=storyView(game).facts.filter(f=>f.actors.includes("lead")&&f.tag.startsWith("pe-"));
    assert.deepEqual(notices.map(f=>f.tag),[expected]);
    if(minute===15)assert.ok(game.attribute("life.person.lead").active.some(a=>a.id==="track"));
    await writeFile(new URL(name+".json",out),data);
    console.log(name,hour+":"+String(minute).padStart(2,"0"),expected);
  }finally{s.close();}
}
