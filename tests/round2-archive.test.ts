import test from "node:test";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { playerEntries, endingHeading } from "../src/player/archive-presentation.ts";
import { encodeTimeline, readTimeline } from "../src/storage/timeline.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import type { ArchiveEntry } from "../src/core/world.ts";

test("两种玩家档案都不呈现逐条行动；现金干预在普通阅读与旧档重开时不泄露金额，对话仍逐字保留",()=>{
  const t=officialTown(),engine=t.start(19);engine.advanceVirtual(4*DAY_MS);
  directPower(engine,"record-gift",{operations:[{op:"resource",actor:"lead",key:"cny",delta:91}]});
  const w=playerRuntime(new Date(engine.nowMs),()=>0,undefined,false,true);
  try {
    w.load(writeManualSave(engine.snapshot()));const before=w.save(),book=w.timelines!,id=book.choices()[0]!.key;
    const pub=readTimeline(book.file(id));
    assert.ok(pub.entries.some(e=>e.id==="life.intervention" && e.payload==="你给澪送去了一些钱。"));
    assert.ok(pub.entries.every(e=>!e.visibility&&!["life.action","life.portrait","life.change"].includes(e.id)));
    w.setTransparent(true);const full=readTimeline(book.file(id));
    assert.ok(full.entries.some(e=>String(e.payload).includes("91元")));
    assert.ok(full.entries.some(e=>e.id==="life.change"));
    assert.ok(full.entries.some(e=>e.id==="life.portrait"));
    assert.ok(!full.entries.some(e=>e.id==="life.action"));
    w.setTransparent(false);
    const add=(id:string,payload:string):ArchiveEntry=>({id,kind:"note",atMs:pub.through,payload});
    const old={...full,entries:[...full.entries,add("life.action","开始行动旧行。"),add("life.conversation","你说：给澪91元，别把原话改了。")]};
    const file=encodeTimeline(old),key=w.openArchiveFile(file)!;
    const ordinary=readTimeline(book.file(key));assert.deepEqual(ordinary.entries,playerEntries(old.entries,false));
    assert.equal(ordinary.entries.at(-1)!.payload,old.entries.at(-1)!.payload);
    assert.equal(w.openArchiveFile(encodeTimeline(ordinary)),key);
    w.setTransparent(true);assert.deepEqual(readTimeline(book.file(key)).entries,playerEntries(old.entries,true));
    assert.equal(w.save(),before);
  }finally{w.close();}
});
test("新结局使用定稿诗句；旧只读档案的结局和原话不改写",()=>{
  assert.equal(endingHeading("good"),"GOOD END · 柳暗花明又一村");
  assert.equal(endingHeading("bad"),"BAD END · 当时只道是寻常");
  const e:ArchiveEntry={kind:"note",atMs:1,id:"life.ending",payload:"BAD END · 旧题词"};
  assert.equal(playerEntries([e],false)[0],e);
});
test("旧愿望、动态物品及未来格式的干预只作安全投影，双重投影不影响已导出的公共副本",()=>{
  for(const payload of ["你的愿望为朝仓澪增加了61元。","你的神谕：为扩展角色123减少了2份物品内部值87。","你修改了hidden.metric+95。","你把临时点余额37的天气改为阵雨。"]){
    const entry:ArchiveEntry={kind:"note",id:"life.intervention",atMs:1,payload};
    const publicRows=playerEntries([entry],false);
    assert.doesNotMatch(String(publicRows[0]!.payload),/\d|hidden|内部/);
    assert.deepEqual(playerEntries(publicRows,false),publicRows);
    assert.equal(playerEntries([entry],true)[0],entry);
    assert.equal(playerEntries([{...entry,id:"life.conversation"}],false)[0]!.payload,payload);
  }
});
