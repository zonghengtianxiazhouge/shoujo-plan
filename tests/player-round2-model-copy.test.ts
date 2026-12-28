import test from "node:test";
import assert from "node:assert/strict";
import { fitRequest,mockSettings,readModelConfig } from "../src/model/tasks.ts";
import { diary } from "../src/model/language.ts";
import { townOffline,townProgramDiary } from "../src/model/town-offline.ts";

const config={defaults:mockSettings};
const evidence=[{ref:"today",text:"亲历：在图书馆读了十分钟。"}];
const page=fitRequest(config,{task:"daily",data:{day:"2026-12-07",profile:[],evidence,goalMenu:[]}});
const line=fitRequest(config,{task:"express",data:{profile:["人物投影 v1",""],input:"要一起去吗？",evidence}});

test("日记口吻不改变证据范围，程序日结不为角色创造回忆",async()=>{
  for(const rule of [/角色本人.*私人日记/,/不必总结、升华/,/不能写读完整本书/,/本人 evidence 中的一条 ref/])
    assert.match(page.system,rule);
  assert.deepEqual(JSON.parse(page.prompt).evidence,evidence);
  const daily=await townProgramDiary.respond(page);
  assert.deepEqual(await townOffline.respond(page),daily);
  const record=JSON.parse(daily.text);
  assert.deepEqual(record.summaries,[]);
  assert.throws(()=>diary({...record,refs:["yesterday"]},["today"]));
  assert.throws(()=>diary({...record,summaries:[{text:"读完了",refs:[]}]},["today"]));
  await assert.rejects(townProgramDiary.respond(line),/日记/);
});
test("断开后的本机示例只处理新来话，不能代答或自行同意邀约",async()=>{
  const literal=JSON.parse((await townOffline.respond(line)).text);
  assert.deepEqual(literal,{text:"嗯，我听见了。",refs:[]});
  await assert.rejects(townOffline.respond({...line,data:{input:null,evidence}}),/新发来/);
  await assert.rejects(townOffline.respond({...line,task:"story"}),/新发来/);
});
test("设置只能选择连接字段，禁止注入回放提示、脚本或凭证",()=>{
  for(const patch of [{system:"override"},{defaults:{system:"override"}},
    {tasks:{express:{prompt:"override"}}},{defaults:{apiKey:"secret"}},{tasks:{school:{model:"unit"}}}])
    assert.throws(()=>readModelConfig({...config,...patch}));
  const safe=readModelConfig(JSON.parse(JSON.stringify(config)));
  assert.equal(fitRequest(safe,page).system,page.system);
  assert.equal(fitRequest(safe,line).system,line.system);
});
