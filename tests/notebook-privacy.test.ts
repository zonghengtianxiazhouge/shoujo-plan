import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { notebookReader } from "../src/observation/notebook.ts";

test("足迹隐藏私密行动，原始一周记录仍在",()=>{
  const t=officialTown(),e=t.start(),book=notebookReader(e,t.config.life);
  assert.equal(book().history[0]?.text,"澪在家预习。");
  for(let i=0;i<7;i++){
    e.advanceVirtual(1440*MINUTE);
    assert.doesNotMatch(book().history.map(x=>x.text).join(""),/洗澡|洗漱|干净衣服/);
  }
  assert.ok(e.historyTail(e.historySize).some(({id,payload})=>id==="life.action"&&typeof payload==="object"&&payload!==null&&
    !Array.isArray(payload)&&["wash","shower"].includes(String(payload.action))));
});
