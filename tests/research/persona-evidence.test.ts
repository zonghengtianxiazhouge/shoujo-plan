import test from "node:test";
import assert from "node:assert/strict";
import {experimentFrame,renderArm} from "../../research/persona/frame.ts";

test("表达实验的素材取自各自经历，未接收通知、遗忘和拒绝不能伪造事实",()=>{
  for(const [s,line,pattern] of [
    ["notice","今天为什么停课？",/收到通知/],
    ["reason","通知说是什么原因？",/安全检查/],
    ["relay","听说停课了",/同学转述/],
    ["shared","上周我们约的暗号是什么",/神明原话.*纸桥/],
    ["reading","这周自己读过推理小说吗？",/亲历：完成了读推理小说/],
  ] as const){
    const {frame}=experimentFrame(s,line);
    assert.match(JSON.stringify(frame.evidence),pattern);
    if(s==="notice")assert.doesNotMatch(JSON.stringify(frame.evidence),/安全检查/);
    if(s==="reading")assert.match(renderArm("C",frame,"你喜欢什么点心？").prompt,/草莓牛奶和布丁/);
  }
  assert.deepEqual(experimentFrame("forgotten","昨天定的暗号是什么").frame.evidence,[]);
  assert.match(experimentFrame("refused","我们一起看书吗？").receipt,/不接受/);
});

test("C、D 组取同一张冻结帧，预算先删示例；虚构购书永不成为证据",()=>{
  const {frame}=experimentFrame("reason","通知说是什么原因？");
  const before=structuredClone(frame),question="昨天买了书吗？";
  const base=renderArm("C",frame,question),example=renderArm("D",frame,question);
  assert.match(example.prompt,/昨天买了本书/);
  assert.doesNotMatch(JSON.stringify(example.data.evidence),/昨天买了本书/);
  assert.deepEqual(base.data.evidence,example.data.evidence);
  const fitted=renderArm("D",frame,question,[],Buffer.byteLength(base.system+base.prompt)+64);
  assert.deepEqual(fitted.data,base.data);
  assert.deepEqual(frame,before);
});
