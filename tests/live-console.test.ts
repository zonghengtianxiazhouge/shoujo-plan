import {test} from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {observeCalls,traceCall,type LiveRow} from "../src/app/live-trace.ts";
import {describeChange} from "../src/player/live-console.ts";

test("全知窗口只观察当前局，清空后不接收旧回复，密钥不会显示",()=>{
  const town=officialTown(),engine=town.start(13,"aoniwa");
  const rows:LiveRow[]=[];
  const start=()=>traceCall(engine,"express","澪","fixture","low",'{"incoming_messages":["今天好吗"]}',
    "test-secret",value=>value.replaceAll("test-secret","已隐藏"));
  assert.equal(start(),undefined);
  const off=observeCalls(engine,row=>rows.push(row));
  const old=start();
  assert.equal(rows.length,1);
  assert.match(rows[0]!.title,/今天好吗/);
  assert.doesNotMatch(JSON.stringify(rows),/test-secret/);
  off();
  const close=observeCalls(engine,row=>rows.push(row));
  old?.("旧回复");
  assert.equal(rows.length,1);
  start()?.('{"say":"很好"}');
  assert.match(rows.at(-1)!.title,/很好/);
  start()?.(undefined,"服务返回 503");
  assert.equal(rows.at(-1)!.kind,"失败");
  close();
  assert.equal(start(),undefined);
  const line=describeChange({id:"life.resource",kind:"note",atMs:0,payload:{actor:"lead",resource:"cny",delta:-3,balance:5}},town.config.life);
  assert.match(line!,/8 → 5/);
});
