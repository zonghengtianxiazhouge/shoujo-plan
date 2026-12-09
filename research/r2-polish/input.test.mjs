import test from "node:test";
import assert from "node:assert/strict";
import {scenes} from "./fixtures.mjs";
import {everydayScenes,everydayTracks,everydayRequest} from "./everyday.mjs";
import {load,allowed} from "./pin.mjs";
const rt=await load("../r2-final");
test("旧压力用例仍可原样复跑；新输入不把要求助手如何回应写成默认",()=>{
  assert.equal(scenes.length,24);assert.ok(scenes.some(s=>s.text.includes("不要给建议")));
  assert.deepEqual(Object.values(Object.groupBy(everydayScenes,x=>x.relation)).map(x=>x.length),[8,8,8]);
  assert.equal(new Set([...scenes,...everydayScenes].map(s=>s.id)).size,48);
  for(const x of everydayScenes)assert.doesNotMatch(x.text,/先别分析|不要给建议|不用劝我|不想复盘|别给我讲道理/u);
  assert.ok(everydayTracks.every(t=>everydayScenes.some(s=>s.id===t.scene)));
  for(const x of everydayScenes){
    const f=rt.context.fromFixture(rt.b,rt.b.reference.make(x));
    assert.equal(f.p.originalSpeech,x.text);
  }
});
test("模拟玩家读取真实往来，不将评价目标或演员提示混入来话",()=>{
  const t=rt.context.timeline(),c=everydayTracks[0];t.add("user",c.start,1);t.add("assistant","差点啊，还好赶上了。",1);
  const r=everydayRequest(t,c,allowed);
  assert.deepEqual(r.input.slice(1),[{role:"assistant",content:c.start},{role:"user",content:"差点啊，还好赶上了。"}]);
  assert.doesNotMatch(r.input[0].content,/检测器|验收|实验脚本|先别分析|不用劝我/u);
});
