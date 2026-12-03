import assert from "node:assert/strict";
import test from "node:test";
import { fitRequest, mockSettings } from "../src/model/tasks.ts";
import { instructions, storyChoice } from "../src/model/language.ts";
import { deliveredVoice, personaInstructions } from "../src/model/persona-expression.ts";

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
