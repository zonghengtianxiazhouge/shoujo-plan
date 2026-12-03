import assert from "node:assert/strict";
import test from "node:test";
import { fitRequest, mockSettings, readModelConfig } from "../src/model/tasks.ts";
import { instructions, storyChoice } from "../src/model/language.ts";
import { deliveredVoice, personaInstructions } from "../src/model/persona-expression.ts";

import { p1RecordedPrompts } from "../tools/p1-recorded-prompts.ts";

const config={defaults:mockSettings};
test("日记的第一人称日常口吻不放宽事实、引用或可选目标约束",()=>{
  const input={task:"daily" as const,data:{evidence:[],goalMenu:[]}};
  const request=fitRequest(config,input);
  assert.match(request.system,/角色本人.*私人日记/);
  assert.match(request.system,/不必总结、升华/);
  assert.match(request.system,/不能写读完整本书/);
  assert.match(request.system,/本人 evidence 中的一条 ref/);
  assert.deepEqual(request.data,input.data);
  assert.ok(instructions.daily.includes('{"diary":"日记","refs":[],"summaries"'));
});
test("角色口气允许不同意和换话题，不把无回应编成发言，剧情候选不增自由文本字段",()=>{
  assert.match(personaInstructions,/不同意、打趣或自然换话题/);
  assert.match(personaInstructions,/沉默、拒绝或忙碌时照回执/);
  const ordinary={task:"express" as const,data:{profile:["人物投影 v1",""],evidence:[]}};
  assert.match(fitRequest(config,ordinary).system,/自然换话题/);
  assert.deepEqual(deliveredVoice(ordinary,{say:"我倒觉得没必要。",refs:[]},[]),{text:"我倒觉得没必要。",refs:[]});
  assert.throws(()=>storyChoice({candidate:"read",narration:"不实旁白"},["read"]));
});
test("P1 封存提示仅由回放工具选择，不从玩家保存设置进入",()=>{
  const archived={...config,recordedPromptRevision:p1RecordedPrompts};
  const daily={task:"daily" as const,data:{goalMenu:[],evidence:[]}};
  const dialogue={task:"express" as const,data:{profile:["人物投影 v1",""],evidence:[]}};
  assert.ok(fitRequest(archived,daily).system.startsWith(p1RecordedPrompts.daily));
  assert.ok(fitRequest(archived,dialogue).system.startsWith(p1RecordedPrompts.persona));
  assert.doesNotMatch(fitRequest(archived,daily).system,/私人日记/);
  assert.doesNotMatch(fitRequest(archived,dialogue).system,/自然换话题/);
  assert.match(fitRequest(config,daily).system,/私人日记/);
  assert.match(fitRequest(config,dialogue).system,/自然换话题/);
  assert.throws(()=>readModelConfig(archived));
});
