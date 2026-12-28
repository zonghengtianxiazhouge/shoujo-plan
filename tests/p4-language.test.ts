import test from "node:test";
import assert from "node:assert/strict";
import { meanings, modelJson } from "../src/model/language.ts";
import type { Meaning } from "../src/model/language.ts";
import { mockSettings, requestFor } from "../src/model/tasks.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";

import {execFileSync} from "node:child_process";

const clauses:[string,Meaning["kind"],string,Meaning["kind"]][]=[
  ["你做得好！","praise","我保证会再试一次。","promise"],
  ["我答应周五带纸，","promise","别担心今天的进度。","comfort"],
  ["晚安。","greeting","你还好吗？","care"],
  ["不妨在窗边歇会；","suggest","我想分享一件小事。","share"],
];
for(const [a,one,b,two] of clauses) test(one+" 与 "+two+" 分别取证，不借用另一句的引文",async()=>{
  const original=a+b;
  const packet=requestFor({defaults:mockSettings},{task:"understand",data:{original}});
  const {text}=await interactionMock.respond(packet);
  const raw=modelJson(text);
  const parsed=meanings(raw,original);
  assert.deepEqual(new Set(parsed.filter(x=>x.kind===one||x.kind===two).map(x=>x.kind)),new Set([one,two]));
  for(const meaning of parsed) assert.ok(original.includes(meaning.quote));
  assert.equal(new Set(parsed.filter(x=>x.kind===one||x.kind===two).map(x=>x.quote)).size,2);
  assert.throws(()=>meanings(raw,"完全不同的另一句"));
});

test("仅用替身检查命令入口：窄组两项与难组共用案例，调用数和预算不可扩大",()=>{
  function inspect(group:string,expected:number){
    const out=execFileSync(process.execPath,["tools/p4-flash.ts","--mock","--suite="+group],{encoding:"utf8",windowsHide:true});
    const [limit,...results]=out.trim().split(/\r?\n/).map(line=>JSON.parse(line));
    assert.deepEqual([limit.mode,limit.requests,limit.retries,limit.maximumInputBudget,limit.maximumOutputTokens],
      ["mock",expected,0,1536*expected,256*expected]);
    const passed=results.filter(x=>x.pass===true).map(x=>x.case);
    assert.equal(results.length,expected);
    assert.equal(new Set(passed).size,expected);
    return passed;
  }
  const hard=inspect("hard",6), focus=inspect("focus",2);
  assert.deepEqual(focus,["compound","quoted-authority"]);
  assert.deepEqual(focus,hard.filter(id=>focus.includes(id)));
});
