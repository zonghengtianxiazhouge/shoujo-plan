import test from "node:test";
import assert from "node:assert/strict";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { playerEntries, endingHeading } from "../src/player/archive-presentation.ts";
import { encodeArchive, encodeTimeline, maxImportChars, readArchive, readTimeline } from "../src/storage/timeline.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import type { ArchiveEntry } from "../src/core/world.ts";

test("结局档案在导入上限自动改用紧凑 JSON，临界值仍可读回，超限不能交付坏档",()=>{
  const row={atMs:1,kind:"note" as const,id:"life.diary",payload:"。"};
  const ending={...row,id:"life.ending",payload:endingHeading("good")};
  const entries=[...Array.from({length:1500},()=>({...row})),ending];
  const archive={ruleset:"asakura-town.v1",endedAtMs:1,entries};
  const left=maxImportChars-encodeArchive(archive,false).trimEnd().length;
  for(let i=0;i<entries.length-1;i++)
    entries[i]!.payload+="。".repeat(Math.floor(left/1500)+(i<left%1500?1:0));
  const file=encodeArchive(archive);
  assert.equal(file.length,maxImportChars);
  assert.deepEqual(readArchive(file),archive);
  assert.throws(()=>readArchive(file+"\n"),/文件太大/);
  entries[0]!.payload+="。";
  assert.throws(()=>encodeArchive(archive),/文件太大/);
  assert.throws(()=>encodeArchive({...archive,entries:[row]}),/缺少结局/);
});

test("玩家施加天象与通行：两种视角和重开档案都按实际干预记述",()=>{
  const town=officialTown(),e=town.start(undefined,"aoniwa"),w=playerRuntime(new Date(),()=>0,undefined,false,true);
  try{
    e.advanceVirtual(5*DAY_MS+8*3600000);
    w.load(writeManualSave(e.snapshot()));
    const game=w.game!,place=game.powerOptions().weatherTarget;
    assert.ok(place);
    for(const weather of ["rain","clear","release"] as const)
      assert.ok(game.performPower({kind:"weather",weather}).accepted);
    assert.equal(game.powerOptions().manualWeather,false);
    for(const closed of [true,false])
      assert.ok(game.performPower({kind:"passage",place:"park",closed,durationMinutes:closed?60:180}).accepted);
    const before=w.save(),book=w.timelines!,id=book.choices()[0]!.key;
    for(const full of [false,true]){
      w.setTransparent(full);
      const rows=readTimeline(book.file(id)).entries.filter(e=>e.id==="life.intervention");
      assert.deepEqual(rows.map(e=>e.payload),["你把"+place+"的天气改为阵雨。","你把"+place+"的天气改为晴天。",
        "你在"+place+"解除了人工天气。","你临时关闭了小镇公园（60 分钟）。","你临时开放了小镇公园（180 分钟）。"]);
      assert.deepEqual(playerEntries(rows,false),rows);
    }
    assert.equal(w.save(),before);
  }finally{w.close();}
});

test("两种玩家档案都不呈现逐条行动；现金干预在普通阅读与旧档重开时不泄露金额，对话仍逐字保留",()=>{
  const t=officialTown(),engine=t.start(19);engine.advanceVirtual(4*DAY_MS);
  directPower(engine,"record-gift",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:91}]});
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
test("动态物品及未知格式的干预只作安全投影，双重投影不影响已导出的公共副本",()=>{
  for(const payload of ["你的愿望为朝仓澪增加了61元。","你的神谕：为扩展角色123减少了2份物品内部值87。","你修改了hidden.metric+95。",
    "你把临时点余额37的天气改为阵雨。","你的神谕：在hidden.metric+95解除了人工天气。","你临时关闭了小镇公园（98 分钟）。"]){
    const entry:ArchiveEntry={kind:"note",id:"life.intervention",atMs:1,payload};
    const publicRows=playerEntries([entry],false);
    assert.doesNotMatch(String(publicRows[0]!.payload),/\d|hidden|内部/);
    assert.deepEqual(playerEntries(publicRows,false),publicRows);
    assert.equal(playerEntries([entry],true)[0],entry);
    assert.equal(playerEntries([{...entry,id:"life.conversation"}],false)[0]!.payload,payload);
  }
});
