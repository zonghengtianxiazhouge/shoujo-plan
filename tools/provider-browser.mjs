import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createFixture, go, settings, manualSave, checkpoint, openPower } from "./frontend-browser.mjs";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { providerPresets } from "../src/adapters/provider-api.ts";

const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
try{
const c=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true,reducedMotion:"reduce"});
c.setDefaultTimeout(12_000);
const p=await createFixture(c), id=s=>p.locator("#"+s);
const trials={
 // Distinct credential markers must not collide with story tags such as budget-week-planned.
 ordinary:{provider:"kimi",model:"fixture-understand",key:"fixture-secret-understand-b7c409e2",effort:"high",use:"understand"},
 express:{provider:"openai",model:"fixture-express",key:"fixture-secret-express-b7c409e2",effort:"inherit",use:"express"},
 daily:{provider:"anthropic",model:"fixture-diary",key:"fixture-secret-diary-b7c409e2",effort:"default",use:"daily"},
 story:{provider:"glm",model:"fixture-story",key:"fixture-secret-story-b7c409e2",effort:"default",use:"story"},
 wish:{provider:"deepseek",model:"fixture-plan",key:"fixture-secret-plan-b7c409e2",effort:"max",use:"plan"},
 verify:{provider:"custom",model:"gateway/verifier:free",key:"fixture-secret-verify-b7c409e2",effort:"low",use:"verify"},
};
const routes=Object.values(trials), urls=routes.map(r=>r.provider==="custom"?"https://fixture-gateway.invalid/v1":providerPresets[r.provider].baseURL);
const authNames="authorization,content-type,x-api-key,anthropic-version,anthropic-dangerous-direct-browser-access";
const cors={"access-control-allow-origin":"null","access-control-allow-methods":"POST,GET,OPTIONS","access-control-allow-headers":authNames};
const actual=new Set(),probes=new Set(), discovered=new Set();
await c.route(/^https?:\/\//,async route=>{
 const req=route.request(), u=req.url();
 const i=urls.findIndex(url=>u.startsWith(url+"/"));
 assert.ok(i>=0,"only selected endpoints receive traffic");
 const trial=routes[i], h=await req.allHeaders(), anth=trial.provider==="anthropic", responses=trial.provider==="openai";
 if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
 assert.equal(h[anth?"x-api-key":"authorization"],(anth?"":"Bearer ")+trial.key);
 assert.equal(h[anth?"authorization":"x-api-key"],undefined);
 if(req.method()==="GET"){
  assert.match(u,/\/models(?:\?|$)/);
  discovered.add(trial.use);
  if(trial.use==="story")return route.fulfill({status:404,headers:cors,body:"not offered"});
  return route.fulfill({status:200,headers:cors,json:{data:[{id:trial.model}]}});
 }
 const payload=req.postDataJSON();
 assert.equal(u,urls[i]+(anth?"/messages":responses?"/responses":"/chat/completions"));
 assert.equal(payload.model,trial.model);
 assert.ok(routes.every(r=>!req.postData().includes(r.key)));
 if(anth){assert.equal(h["anthropic-version"],"2023-06-01");assert.equal(payload.output_config,undefined);assert.equal(payload.thinking,undefined);}
 if(responses)assert.deepEqual(payload.reasoning,{effort:"high"});
 if(trial.use==="story")assert.equal(payload.thinking,undefined);
 if(trial.use==="plan"){assert.equal(payload.reasoning_effort,"max");assert.deepEqual(payload.thinking,{type:"enabled"});}
 if(trial.use==="understand")assert.deepEqual(payload.thinking,{type:"enabled"});
 if(trial.use==="verify")assert.equal(payload.reasoning_effort,"low");
 const prompt=responses?payload.input:payload.messages.at(-1).content;
 let result,raw;
 if(prompt.startsWith("返回 {")){probes.add(trial.use);result={ok:true};}
 else if(trial.use==="express"&&responses&&payload.instructions.includes("<<<判定>>>")){
  actual.add("express");
  assert.match(payload.instructions,/你不是为了与某个人聊天而存在的/u);
  if(payload.instructions.includes("这次是你主动开口"))assert.doesNotMatch(prompt,/你现在听到的原话|本轮已处理的结果：主动开口/u);
  else assert.match(prompt,/你现在听到的原话/u);
  assert.doesNotMatch(prompt,/^\{/u);
  raw=payload.instructions.includes("这次是你主动开口")?"嗯，刚想说几句话。\n<<<判定>>>\n{}":"嗯，你说。\n<<<判定>>>\n{}";
 }
 else {
  actual.add(trial.use);
  const data=JSON.parse(prompt);
  if(trial.use==="plan"){
   assert.equal(data.phase,"plan");
   result={kind:"plan",plan:{operations:[{op:"resource",actor:"lead",key:"cny",delta:12}]}};
  }else if(trial.use==="verify"){
   assert.ok(data.candidate);result={kind:"match"};
  }else result=JSON.parse((await interactionMock.respond({task:trial.use,data})).text);
 }
 const content=raw??JSON.stringify(result);
 return route.fulfill({status:200,headers:cors,json:anth?{stop_reason:"end_turn",content:[{type:"text",text:content}]}:
 responses?{status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:content}]}]}:
 {choices:[{finish_reason:"stop",message:{content}}]}});
});
await settings(p,"models");
assert.equal(await id("ordinary-provider").locator("option").count(),Object.keys(providerPresets).length+1);
// Nested details are deliberately opened through their controls.
const openDetails=async prefix=>{
 await id(prefix+"-provider").evaluate(el=>{
  for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;
 });
};
for(const [scope,trial] of Object.entries(trials)){
 const prefix=["ordinary","wish"].includes(scope)?scope:"task-"+scope;
 await openDetails(prefix);
 await id(prefix+"-provider").selectOption(trial.provider);
 if(trial.provider==="custom")await id(prefix+"-base").fill("https://fixture-gateway.invalid/v1");
 await id(prefix+"-key").fill(trial.key);
 assert.deepEqual(await id(prefix+"-effort").locator("option").allTextContents(),["default","low","high","xhigh","max"]);
 if(prefix.startsWith("task-")){
  assert.equal(await id(prefix+"-effort").isVisible(),false);
  if(trial.effort!=="inherit")await id(prefix+"-effort-override").check();
 }
 if(trial.effort!=="inherit")await id(prefix+"-effort").selectOption(trial.effort);
 await id(prefix+"-fetch-models").click();
 await id(prefix+"-model-list-note").filter({hasText:scope==="story"?"仍可手动填写":"找到 1 个模型"}).waitFor();
 await id(prefix+"-model").fill(trial.model);
}
await openDetails("task-daily");
await id("task-daily-effort-override").uncheck();
assert.equal(await id("task-daily-effort").isVisible(),false);
await id("task-daily-effort-override").check();
assert.equal(await id("task-daily-effort").inputValue(),"default");
for(const side of ["ordinary","wish"]){
 await id(side+"-connect").click();
 await id(side+"-status").filter({hasText:"真实模型已连接"}).waitFor();
 assert.equal(await id(side+"-key").inputValue(),"");
}
for(const task of ["express","daily","story","verify"])assert.equal(await id("task-"+task+"-key").inputValue(),"");
await go(p,"observe");
await id("words").fill("我想分享一件事。");await id("words").press("Enter");
await settings(p,"general");
await id("advance-hour").click();await id("settings-note").filter({hasText:"已推进一小时"}).waitFor();
for(let i=0;i<3;i++){await id("advance-day").click();await id("settings-note").filter({hasText:"已推进一天"}).waitFor();}
await openPower(p);await id("wish-text").fill("我想让澪手头宽裕一点。");
await id("wish-form").locator("button").click();await id("panel-note").filter({hasText:"神谕已生效"}).waitFor();
await id("dismiss").click();
assert.deepEqual([...actual].sort(),routes.map(r=>r.use).sort());
assert.equal(probes.size,6);assert.equal(discovered.size,6);
const saved=await manualSave(p), cache=await checkpoint(p);
const local=await p.evaluate(()=>JSON.stringify(Object.values(localStorage)));
for(const trial of routes)assert.ok(![saved,cache,local].some(source=>source?.includes(trial.key)));
console.log("正式 HTML：12 个预设，六项模型任务独立选择服务、思考等级与凭证；三种协议、列表和手填回退、聊天/日记/候选故事/许愿复核、密钥不持久化均通过。");
} finally { await browser.close(); }
