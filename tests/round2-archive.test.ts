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

test("紧凑结局可精确填满文件上限，再多一个字符在写入和读回两端都拒绝",()=>{
  const row={kind:"note" as const,atMs:1,id:"life.diary",payload:"。"};
  const entries=Array.from({length:1500},()=>({...row}));
  entries.push({...row,id:"life.ending",payload:endingHeading("good")});
  const file={ruleset:"asakura-town.v1",endedAtMs:1,entries};
  const extra=maxImportChars-encodeArchive(file,false).trimEnd().length;
  entries.slice(0,-1).forEach((x,i)=>{x.payload+="。".repeat(Math.trunc(extra/1500)+Number(i<extra%1500));});
  const exact=encodeArchive(file);
  assert.equal(exact.length,maxImportChars);assert.deepEqual(readArchive(exact),file);
  entries[0]!.payload+="。";
  for(const invalid of [()=>encodeArchive(file),()=>readArchive(exact+"\n")])assert.throws(invalid,/文件太大/);
  assert.throws(()=>encodeArchive({...file,entries:[row]}),/缺少结局/);
});

test("天象、通行和赠予实操后导出：不隐瞒干预，不泄露赠予金额，不重复改写对话",()=>{
  const town=officialTown(),e=town.start(),w=playerRuntime(new Date(),()=>0,undefined,false,true);
  try{
    e.advanceVirtual(5*DAY_MS+8*3600_000);
    w.load(writeManualSave(e.snapshot()));
    const game=w.game!,place=game.powerOptions().weatherTarget;
    assert.ok(place);
    for(const weather of ["rain","clear","release"] as const)assert.ok(game.performPower({kind:"weather",weather}).accepted);
    assert.equal(game.powerOptions().manualWeather,false);
    for(const closed of [true,false])assert.ok(game.performPower({kind:"passage",place:"park",closed,durationMinutes:closed?60:180}).accepted);
    const book=w.timelines!;
    const read=(key:string,all:boolean)=>{w.setTransparent(all);return readTimeline(book.file(key));};
    const first=book.choices()[0]!.key,before=w.save();
    for(const mode of [false,true]){
      const interventions=read(first,mode).entries.filter(x=>x.id==="life.intervention");
      assert.deepEqual(interventions.map(x=>x.payload),[
        "你把"+place+"的天气改为阵雨。","你把"+place+"的天气改为晴天。","你在"+place+"解除了人工天气。",
        "你临时关闭了小镇公园（60 分钟）。","你临时开放了小镇公园（180 分钟）。"]);
      assert.deepEqual(playerEntries(interventions,false),interventions);
    }
    assert.equal(w.save(),before);
    const other=town.start(19);other.advanceVirtual(4*DAY_MS);
    directPower(other,"gift",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:91}]});
    w.load(writeManualSave(other.snapshot()));
    const key=book.choices()[0]!.key,saved=w.save(),full=read(key,true),pub=read(key,false);
    assert.ok(pub.entries.every(x=>!x.visibility&&!["life.action","life.change","life.portrait"].includes(x.id)));
    assert.ok(pub.entries.some(x=>x.id==="life.intervention"&&x.payload==="你给澪送去了一些钱。"));
    for(const id of ["life.change","life.portrait"])assert.ok(full.entries.some(x=>x.id===id));
    assert.equal(full.entries.some(x=>x.id==="life.action"),false);assert.match(JSON.stringify(full.entries),/91元/);
    const phrase="你说：给澪91元，别把原话改了。";
    const rows:ArchiveEntry[]=[...full.entries,{kind:"note",atMs:full.through,id:"life.action",payload:"开始行动。"},
      {kind:"note",atMs:full.through,id:"life.conversation",payload:phrase}];
    const imported=w.openArchiveFile(encodeTimeline({...full,entries:rows}))!;
    for(const mode of [true,false]){
      const record=read(imported,mode);
      assert.deepEqual(record.entries,playerEntries(rows,mode));
      assert.equal(record.entries.at(-1)?.payload,phrase);
      if(!mode)assert.equal(w.openArchiveFile(encodeTimeline(record)),imported);
    }
    assert.equal(w.save(),saved);
  }finally{w.close();}
});

test("结局标题和对话不是干预文案；未知干预仅公开安全摘要，二次投影不变",()=>{
  assert.deepEqual([endingHeading("good"),endingHeading("bad")],["GOOD END · 柳暗花明又一村","BAD END · 当时只道是寻常"]);
  for(const payload of ["你的愿望为朝仓澪增加了61元。","你的神谕：为扩展角色123减少了2份物品内部值87。","你修改了hidden.metric+95。",
    "你把临时点余额37的天气改为阵雨。","你的神谕：在hidden.metric+95解除了人工天气。","你临时关闭了小镇公园（98 分钟）。"]){
    const row:ArchiveEntry={atMs:1,id:"life.intervention",kind:"note",payload};
    const visible=playerEntries([row],false);
    assert.doesNotMatch(String(visible[0]!.payload),/\d|hidden|内部/);
    assert.deepEqual(playerEntries(visible,false),visible);
    assert.deepEqual(playerEntries([row],true),[row]);
    for(const id of ["life.ending","life.conversation"])
      assert.equal(playerEntries([{...row,id}],false)[0]?.payload,payload);
  }
});
