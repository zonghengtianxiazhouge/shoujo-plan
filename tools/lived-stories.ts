import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import type { SimulationEngine } from "../src/core/engine.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { at,moment,playUntil,suggestion,town } from "../tests/fixtures/lived-stories.ts";

const target="dist/lived-stories";
await mkdir(target,{recursive:true});
async function save(e:SimulationEngine,name:string) {
  const preview=town.restore(e.snapshot());
  preview.setPaused(true);
  preview.setRate("online",120);
  const content=writeManualSave(preview.snapshot());
  assert.equal(town.restore(readManualSave(content)).nowMs,e.nowMs);
  await writeFile(target+"/"+name+".json",content);
  console.log(name,new Date(e.nowMs).toISOString(),Buffer.byteLength(content));
}
{
  const {e,s,until}=await playUntil("sheet");
  await save(e,"01 没写完的分工表");
  await until(at(16,16,32));
  assert.ok(moment(e,"sheet-left"));
  await s.say("她怎么走了？");
  const recheck=town.restore(e.snapshot());
  await s.say(suggestion);
  await until(at(17,8,15));
  assert.ok(moment(e,"sheet-own")&&!moment(e,"sheet-shown"));
  await save(e,"02 留空的那一栏（次日示例）");
  await until(at(17,8,21));assert.ok(moment(e,"sheet-shown"));
  await until(at(17,11,55));assert.ok(!moment(e,"sheet-return"));
  await save(e,"11 莉奈的空栏（午间）");
  await until(at(17,12,10));assert.ok(moment(e,"sheet-return"));
  s.close();

  const later=bindMioSession(recheck,town);
  await later.say("找个时间再约莉奈一起核对分工吧。");
  await later.advance(at(18,16,25)-recheck.nowMs);
  assert.ok(moment(recheck,"episode-recheck")&&!moment(recheck,"work-split-signed"));
  await save(recheck,"06 再约莉奈的放学后（另一种选择）");
  await later.advance(20*60000);assert.ok(moment(recheck,"work-split-signed"));
  later.close();
}
{
  const {e,s,until}=await playUntil("book");
  await save(e,"03 书店里的那本小说");
  await until(at(7,18,39));assert.ok(moment(e,"book-bought"));
  s.close();
}
{
  const {e,s,until}=await playUntil("lunch");
  await save(e,"04 午饭时空着的座位");
  await until(at(16,13,12));assert.ok(moment(e,"lunch-apart"));
  await s.say("要不要约千夏一起吃午饭？");
  await until(at(17,12,51));
  assert.ok(moment(e,"lunch-agreed")&&!moment(e,"lunch-sat"));
  await save(e,"05 重新坐在一起的午餐（次日示例）");
  await until(at(17,13,10));assert.ok(moment(e,"lunch-sat"));
  await until(at(17,15,55));assert.ok(!moment(e,"lunch-return"));
  await save(e,"12 千夏放学时（午餐之后）");
  await until(at(17,16,10));assert.ok(moment(e,"lunch-return"));
  s.close();
}
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const until=(to:number)=>s.advance(to-e.nowMs);
  await until(at(7,17,30));assert.ok(!moment(e,"study-outline"));
  await save(e,"07 作业本上那个圈");
  await until(at(7,17,40));assert.ok(moment(e,"study-outline"));
  await s.say("那道题怎么了？");
  await s.say("给下次留张便签，写上「别急着翻答案」吧。");
  await s.say("明天带着那道题去问老师吧。");
  assert.ok(moment(e,"episode-memo")&&moment(e,"episode-tutor"));
  await until(at(8,16,58));assert.ok(!moment(e,"study-help"));
  await save(e,"08 便签的第二行（答疑快结束了）");
  await until(at(8,17,10));assert.ok(moment(e,"study-help"));
  await until(at(8,18,20));assert.ok(!moment(e,"study-retried"));
  await save(e,"09 她自己想的办法（傍晚）");
  await until(at(8,18,30));assert.ok(moment(e,"study-retried"));
  s.close();
}
{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(7,18,20)-e.nowMs);
  assert.ok(moment(e,"book-window")&&!moment(e,"book-bought"));
  await save(e,"10 还没进书店（买书之前）");
  s.close();
}
