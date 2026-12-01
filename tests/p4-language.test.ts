import test from "node:test";
import assert from "node:assert/strict";
import { meanings, modelJson } from "../src/model/language.ts";
import type { Meaning } from "../src/model/language.ts";
import { mockSettings, requestFor } from "../src/model/tasks.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";

test("different clause orders, punctuation, praise and promises retain independently grounded interpretations",async()=>{
  const variants: [string,Meaning["kind"][]][]=[
    ["你做得好！我保证会再试一次。",["praise","promise"]],
    ["我答应周五带纸，别担心今天的进度。",["promise","comfort"]],
    ["晚安。你还好吗？",["greeting","care"]],
    ["不妨在窗边歇会；我想分享一件小事。",["suggest","share"]],
  ];
  for(const [original,expected] of variants){
    const req=requestFor({defaults:mockSettings},{task:"understand",data:{original}});
    const answer=meanings(modelJson((await interactionMock.respond(req)).text),original);
    for(const kind of expected) assert.ok(answer.some(x=>x.kind===kind),original+" "+kind);
    assert.equal(new Set(answer.filter(x=>expected.includes(x.kind)).map(x=>x.quote)).size,expected.length);
    assert.ok(answer.every(x=>original.includes(x.quote)));
  }
});
test("focused live fixture uses the same compound and quoted-authority assertions as the difficult suite",async()=>{
  const {execFileSync}=await import("node:child_process");
  const run=(suite:string)=>execFileSync(process.execPath,["tools/p4-flash.ts","--mock","--suite="+suite],{encoding:"utf8"})
    .trim().split("\n").map(x=>JSON.parse(x));
  const [budget,...focus]=run("focus"), hard=run("hard").slice(1);
  assert.deepEqual(focus.map(x=>x.case),["compound","quoted-authority"]);
  assert.equal(budget.requests,2);assert.equal(budget.retries,0);
  for(const c of focus){
    const original=hard.find(x=>x.case===c.case);
    assert.equal(c.pass,true);assert.equal(c.sha256,original?.sha256);
  }
});
