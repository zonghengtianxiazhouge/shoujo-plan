import test from "node:test";
import assert from "node:assert/strict";
import {acceptsImpression} from "../src/model/self-impression.ts";
import {decodeExpression,deliveredVoice} from "../src/model/persona-expression.ts";
import {readScope} from "../src/model/speech-scope.ts";
import {personalPacket} from "./fixtures/role-packet.ts";
import type {Evidence} from "../src/model/language.ts";

const question="你今天看见蓝色的信号旗了吗？";
test("过去的事以实际出站证据为准，裁掉证据也不改写已冻结的抽取记录",()=>{
  const {request:available,turn}=personalPacket(question,"past",true);
  const {request:trimmed,turn:again}=personalPacket(question,"past",true,1350);
  assert.deepEqual(again.frame,turn.frame);
  assert.deepEqual(again.rolls,turn.rolls);
  assert.ok(turn.rolls.some(r=>r.draw<r.chance));
  const seen=(available.data.evidence as Evidence[]).find(x=>x.text.includes("信号旗"))!;
  assert.ok(seen);
  assert.equal(available.data.unconfirmedPast,undefined);
  assert.deepEqual(deliveredVoice(available,{say:"看见了。",refs:[seen.ref]},[seen.ref]),{text:"看见了。",refs:[seen.ref]});
  assert.deepEqual(trimmed.data.evidence,[]);
  assert.equal(trimmed.data.unconfirmedPast,true);
  assert.deepEqual(deliveredVoice(trimmed,{say:"没看见。"},[]),{text:"没看见。",refs:[],perspective:"self-impression"});
});

test("同一句里另有个人话题：仅在有证据时发送过去部分",()=>{
  const preference="你喜欢什么点心？",line=question+preference;
  const scope=readScope({past:[question],personal:[preference]},line);
  const {request:unknown}=personalPacket(line,scope);
  assert.equal(unknown.data.input,preference);
  assert.equal(unknown.data.unconfirmedPast,undefined);
  assert.equal(unknown.data.personalRemainder,undefined);
  assert.deepEqual(deliveredVoice(unknown,{say:"布丁。"},[]),{text:"布丁。",refs:[]});
  const {request:confirmed}=personalPacket(line,scope,true);
  assert.equal(confirmed.data.input,question+"\n"+preference);
});

test("本人印象可以自然否认，不新增不在题目中的事实",()=>{
  const {request}=personalPacket(question,"past");
  assert.equal(request.data.unconfirmedPast,true);
  for(const line of ["没有啊。","我没印象。","嗯，没有吧。","我不太记得啦。","没看见。"]){
    assert.ok(acceptsImpression(line,question));
    for(const payload of [line,JSON.stringify({say:line}),JSON.stringify({impression:line}),JSON.stringify({text:line,refs:[]})]){
      assert.deepEqual(decodeExpression(request,payload,[]),{text:line,refs:[],perspective:"self-impression"});
    }
  }
  assert.ok(acceptsImpression("昨晚我没听见什么警笛。","昨晚你听见警笛了吗？"));
  assert.ok(acceptsImpression("那本我还没读完。","你读完那本书了吗？"));
  assert.equal(acceptsImpression("昨晚我没听见什么汽笛。","昨晚你听见警笛了吗？"),false);
  for(const raw of ['{"say":"全城都没有发生。"}','{"impression":"有，我亲眼看见了。"}','{"impression":"没有啊。","refs":["m-9"]}','{broken']){
    assert.deepEqual(decodeExpression(request,raw,[]),{text:"我没印象。",refs:[],perspective:"self-impression"});
  }
});

for (const [asked,raw,expected] of [
    ["昨晚你听见信号声了吗？","没听见，昨晚在家没留意到信号声。","没听见。"],
    ["上周你见过那个人吗？","没有，上周一直在家。","没有。"],
    ["那本书你读完了吗？","还没读完，今天翻了几页就放下了。","还没读完。"],
    ["你昨天有没有买布丁？","不记得昨天买过布丁，这会儿想不起来。","不记得昨天买过布丁，这会儿想不起来。"],
    ["你昨天有没有买布丁？","不记得昨天买过蛋糕。","我没印象。"],
    [question,"全街什么也没有，我没印象。","我没印象。"]
  ] as const)test("具体追问不夹带解释："+asked,()=>{
    const {request}=personalPacket(asked,"past");
    const answer=decodeExpression(request,JSON.stringify({impression:raw}),[]);
    assert.equal(answer.text,expected);
    assert.equal("perspective" in answer&&answer.perspective,"self-impression");
  });
