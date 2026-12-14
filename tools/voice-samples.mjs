// Offline only. Ordinary manual saves, never player runtime caches.
import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { latest, beforeIdle, voiceFixture, voiceTown as town } from "../tests/fixtures/voice-line.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { trialOf, voiceTopic } from "../src/interaction/voice-book.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const out=new URL("../dist/voice-samples/",import.meta.url);
await mkdir(out,{recursive:true});
for(const [id,title] of [
  ["first","01 第一次叫她"],["open","02 她刚做了什么"],["right","03 你认出了动作"],
  ["wrong","04 你看岔了"],["solo","05 等澪先开口"],
]){
  const e=id==="solo"?await beforeIdle():town.restore(await voiceFixture(id));
  e.setPaused(true);
  const file=writeManualSave(e.snapshot()),restored=town.restore(readManualSave(file));
  assert.equal(writeManualSave(restored.snapshot()),file);
  if(id==="solo"){
    restored.setPaused(false);
    const session=bindMioSession(restored,town);
    try{
      await session.advance(4000);
      assert.equal(latest(restored).topic,voiceTopic);
      assert(trialOf(latest(restored)));
    }finally{session.close();}
  }
  await writeFile(new URL(title+".json",out),file);
  console.log(title);
}
