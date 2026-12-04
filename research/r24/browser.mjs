import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { go, history, loadFile, manualSave, settings } from "../../tools/frontend-browser.mjs";
import { personaTown } from "../../src/app/persona-v2-town.ts";
import { hearingFormat } from "../../src/model/r24-contract.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";
import { interactionView } from "../../src/interaction/state.ts";

const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const entry=new URL("../../dist/r24/index.html",import.meta.url).href;
const town=personaTown("V2",true,{});
const engine=town.start(20261206,true,"r24-browser");
engine.advanceVirtual(60*60_000);
const start=writeManualSave(engine.snapshot());
const mockKey="replay-only-no-real-key";
const speech="喂，听得见吗", reply="听得见。";
const issues=[], requests=[];
try{
  const context=await browser.newContext({acceptDownloads:true,reducedMotion:"reduce",viewport:{width:1280,height:760}});
  const page=await context.newPage(), q=id=>page.locator("#"+id);
  page.on("pageerror",e=>issues.push(e.message));
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now()+1000));
  await context.route(/^https?:\/\//u,async route=>{
    const req=route.request(), headers={"access-control-allow-origin":"null","access-control-allow-methods":"POST,OPTIONS",
      "access-control-allow-headers":"authorization,content-type"};
    try{
      assert.equal(req.url(),"https://api.openai.com/v1/responses");
      if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
      const body=req.postDataJSON();
      assert.equal(body.model,"gpt-6-luna");
      assert.deepEqual(body.reasoning,{effort:"xhigh"});
      const input=body.input[1].content;
      const connect=input.startsWith("返回 {");
      if(!connect)requests.push(body);
      const value=connect?{ok:true}:requests.length===1?{items:[],scope:"outside"}:{say:reply,refs:[]};
      await route.fulfill({status:200,headers,json:{model:body.model,reasoning:body.reasoning,status:"completed",
        output:[{type:"message",role:"assistant",content:[{type:"output_text",text:JSON.stringify(value)}]}]}});
    }catch(e){issues.push(e.message);await route.abort();}
  });
  await page.goto(entry);
  assert.match(await page.title(),/R2\.4.*L-A/);
  await loadFile(page,start);
  if(await q("clock-pause").getAttribute("aria-label")==="暂停时间")await q("clock-pause").click();
  await settings(page,"models");
  await q("ordinary-provider").evaluate(el=>{for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;});
  await q("ordinary-provider").selectOption("openai");
  await q("ordinary-model").fill("gpt-6-luna");
  await q("ordinary-key").fill(mockKey);
  await q("ordinary-effort").selectOption("high");
  await q("ordinary-connect").click();
  await q("ordinary-status").filter({hasText:"只允许 OpenAI"}).waitFor();
  assert.deepEqual(requests,[]);
  await q("ordinary-effort").selectOption("xhigh");
  await q("ordinary-connect").click();
  await q("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
  await go(page,"observe");await q("words").fill(speech);await q("words").press("Enter");
  await page.locator("#reply-preview p").filter({hasText:reply}).waitFor();
  if(process.env.R24_BROWSER_SCREEN)await page.screenshot({path:process.env.R24_BROWSER_SCREEN});
  assert.deepEqual(requests[0].text.format,hearingFormat);
  const expression=JSON.parse(requests[1].input[1].content);
  assert.equal(expression.originalSpeech,speech);
  assert.equal(expression.speechScope,"personal");
  assert.ok(expression.personaV2&&!expression.authorExamples);
  await history(page);
  assert.deepEqual(await page.locator("#thread .message-text").allTextContents(),[speech,reply]);
  const saved=await manualSave(page);
  const restored=town.restore(readManualSave(saved));
  assert.ok(Object.values(interactionView(restored).turns).some(t=>t.reply?.text===reply));
  await loadFile(page,saved);await history(page);
  assert.deepEqual(await page.locator("#thread .message-text").allTextContents(),[speech,reply]);
  assert.deepEqual(issues,[]);
  console.log("R2.4：真实浏览器已核对档位限制、理解与表达请求、气泡与历史、手动存读档。浏览器由固定回包驱动，不联网。");
}finally{await browser.close();}
