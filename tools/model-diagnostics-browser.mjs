import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { checkpoint, createFixture, go, history, openComposer, loadFile, manualSave, settings } from "./frontend-browser.mjs";
import { interactionMock } from "../src/model/interaction-mock.ts";

const hidden=process.argv.includes("--hidden");
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const context=await browser.newContext({viewport:{width:1100,height:920},acceptDownloads:true,reducedMotion:"reduce"});
const keys={ordinary:"fixture-key-demo-only-X5RY",express:"fixture-express-override-V9B6"};
const actual=new Map(), probes=[];
let turnCase="off", failProbe=false, failedProbes=0;
const passedText="这次我听到了。",rewriteText="这件事我说不准。";
const fence=String.fromCharCode(96,96,96);
const raws={
  off:JSON.stringify({say:"没有启用调试的旧消息。",refs:[]}),
  pass:fence+'json\n'+JSON.stringify({say:passedText,refs:[]})+'\n'+fence,
  invalid:JSON.stringify({say:"未经核对的回复。",refs:["未知证据取得失败"]}),
  rewrite:JSON.stringify({unknown:true}),
  redaction:JSON.stringify({say:"测试回显："+keys.express,refs:[keys.ordinary]}),
};
const headers={"access-control-allow-origin":"null","access-control-allow-methods":"POST,GET,OPTIONS",
  "access-control-allow-headers":"authorization,content-type"};
await context.route(/^https?:\/\//,async route=>{
  const req=route.request(), url=new URL(req.url());
  assert.equal(url.origin,"https://fixture-gateway.invalid");
  assert.equal(url.pathname,"/v1/chat/completions");
  if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
  const wire=req.postData();
  assert(wire);
  const payload=JSON.parse(wire), latest=payload.messages.at(-1);
  assert.equal(req.headers().authorization,"Bearer "+(payload.model==="fixture-express"?keys.express:keys.ordinary));
  if(turnCase!=="redaction")assert.ok(!wire.includes(keys.ordinary)&&!wire.includes(keys.express));
  let content;
  if(latest.content.startsWith("返回 {")){
    if(failProbe){
      failedProbes++;
      return route.fulfill({status:401,headers,json:{error:keys.ordinary}});
    }
    content='{"ok":true}';probes.push(payload.model);
  }else{
    const data=JSON.parse(latest.content);
    const phase=payload.model==="fixture-express"?"express":"understand";
    content=phase==="express"?raws[turnCase]:(await interactionMock.respond({task:phase,data})).text;
    assert(content);
    const key=turnCase+"-"+phase;
    assert(!actual.has(key),`extra ordinary model request: ${key}`);
    actual.set(key,{wire,content});
  }
  return route.fulfill({status:200,headers,json:{choices:[{finish_reason:"stop",message:{
    content,reasoning_content:"反例：不是玩家对白，不应进诊断",}}]}});
});
try{
  const page=await createFixture(context), id=s=>page.locator("#"+s), panel=id("model-diagnostics");
  const errors=[];
  page.on("pageerror",err=>errors.push(String(err)));
  const detail=field=>panel.locator('[data-trace-field="'+field+'"]');
  await settings(page,"models");
  if(hidden){
    assert.equal(await panel.count(),0);
    await history(page);
    assert.equal(await page.locator(".model-trace-inline").count(),0);
    assert.deepEqual(errors,[]);
    console.log("正式发行选项：主线 HTML 没有模型调试入口或交流详情。");
  }else{
    assert.equal(await id("model-diagnostics-enabled").isChecked(),false);
    await id("ordinary-provider").selectOption("custom");
    await id("ordinary-base").fill("https://fixture-gateway.invalid/v1");
    await id("ordinary-model").fill("fixture-understand");
    await id("ordinary-key").fill(keys.ordinary);
    await id("task-express-provider").evaluate(el=>{
      for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;
    });
    await id("task-express-provider").selectOption("custom");
    await id("task-express-base").fill("https://fixture-gateway.invalid/v1");
    await id("task-express-model").fill("fixture-express");
    await id("task-express-key").fill(keys.express);
    await id("model-diagnostics-enabled").check();
    failProbe=true;
    await id("ordinary-connect").click();
    await id("ordinary-status").filter({hasText:"连接失败"}).waitFor();
    assert.equal(failedProbes,1);
    assert.equal(await id("model-diagnostics-attempt").locator("option").count(),0);
    assert(!((await panel.textContent()).includes(keys.ordinary)));
    failProbe=false;
    await id("model-diagnostics-enabled").uncheck();
    await id("ordinary-connect").click();
    await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
    assert.deepEqual(probes.sort(),["fixture-express","fixture-understand"]);
    const play=async (state,sentence)=>{
      turnCase=state;
      await openComposer(page);
      await id("words").fill(sentence);await id("words").press("Enter");
      await page.waitForFunction(()=>!document.querySelector("#words").value);
      await settings(page,"general");
      if(!actual.has(state+"-express")){
        await id("advance-hour").click();await id("settings-note").filter({hasText:"已推进一小时"}).waitFor();
      }
      assert(actual.has(state+"-understand")&&actual.has(state+"-express"),`no ordinary model turn for ${state}`);
      await settings(page,"models");
    };
    await play("off","我想和你分享一件事。");
    await id("model-diagnostics-enabled").check();
    assert.equal(await id("model-diagnostics-attempt").locator("option").count(),0);
    await play("pass","我还想和你分享一件事。");
    assert.equal(await id("model-diagnostics-attempt").locator("option").count(),2);
    assert.equal(await detail("request").textContent(),actual.get("pass-express").wire);
    assert.equal(await detail("response").textContent(),raws.pass);
    assert.equal(JSON.parse(await detail("assembly").textContent()).prompt,JSON.parse(actual.get("pass-express").wire).messages.at(-1).content);
    assert.equal(JSON.parse(await detail("parsed").textContent()).text,passedText);
    assert.match(await detail("decision").textContent(),/原样送达/);
    assert.match(await detail("final").textContent(),new RegExp(passedText));
    const understand=id("model-diagnostics-attempt").getByRole("option",{name:/理解来话/});
    await id("model-diagnostics-attempt").selectOption(await understand.getAttribute("value"));
    assert.equal(await detail("request").textContent(),actual.get("pass-understand").wire);
    assert.match(await detail("receipt").textContent(),/disposition/);
    await history(page);
    const success=page.locator(".message-player").filter({hasText:"我还想和你分享一件事。"}).locator(".model-trace-inline");
    await success.locator("summary").first().click();
    await success.locator(".model-trace-attempt").nth(1).waitFor();
    assert.equal(await success.locator(".model-trace-attempt").count(),2);
    assert.equal(await page.locator(".message-mio").filter({hasText:passedText}).count(),1);
    await page.locator("#conversation-close").click();
    await play("invalid","我今天有件事想告诉你。");
    await id("model-diagnostics-attempt").selectOption(await id("model-diagnostics-attempt").getByRole("option",{name:/生成回复 · 1.*我今天有件事想告诉你。/}).getAttribute("value"));
    assert.equal(await detail("request").textContent(),actual.get("invalid-express").wire);
    assert.equal(await detail("response").textContent(),raws.invalid);
    assert.match(await detail("decision").textContent(),/引用不在本次可见证据中/);
    assert.match(await detail("final").textContent(),/未送达/);
    await history(page);
    assert.equal(await page.locator(".message-mio").filter({hasText:"未经核对的回复"}).count(),0);
    assert.match(await page.locator(".message-player").filter({hasText:"我今天有件事想告诉你。"}).textContent(),/回复生成失败/);
    await page.locator("#conversation-close").click();
    await play("rewrite","我今天仍然有件事想告诉你。");
    await id("model-diagnostics-attempt").selectOption(await id("model-diagnostics-attempt").getByRole("option",{name:/生成回复 · 1.*我今天仍然有件事想告诉你。/}).getAttribute("value"));
    assert.equal(await detail("response").textContent(),raws.rewrite);
    assert.match(await detail("decision").textContent(),/模型返回无法确认标记/);
    assert.match(await detail("final").textContent(),new RegExp(rewriteText+"〔模型候选 · 程序用语〕"));
    const text=await panel.textContent();
    for(const key of Object.values(keys)) assert(!text.includes(key));
    assert(!text.includes("不是玩家对白"));
    if(process.env.SHOUJO_DIAGNOSTIC_EVIDENCE){
      const dir=process.env.SHOUJO_DIAGNOSTIC_EVIDENCE;
      await mkdir(dir,{recursive:true});
      for(const name of ["response","parsed"]){
        const block=detail(name).locator("..");
        await block.locator("summary").click();
      }
      await panel.screenshot({path:dir+"/model-debug-rewrite.png"});
    }
    const serialized=await manualSave(page), cache=await checkpoint(page);
    for(const saved of [serialized,cache,await page.evaluate(()=>JSON.stringify(Object.values(localStorage)))]){
      for(const key of Object.values(keys)) assert(!saved?.includes(key));
      assert(!saved?.includes("fixture-gateway.invalid"));
      assert(!saved?.includes("模型返回无法确认标记"));
    }
    const lastSentence="我只是想确认一件事。"+keys.ordinary;
    await play("redaction",lastSentence);
    const credentialReply=id("model-diagnostics-attempt").getByRole("option",{name:/生成回复 · 1.*我只是想确认一件事。/});
    await id("model-diagnostics-attempt").selectOption(await credentialReply.getAttribute("value"));
    assert(actual.get("redaction-express").wire.includes(keys.ordinary),"fixture must really inject a custom-form key");
    for(const field of ["assembly","request","response"])assert.match(await detail(field).textContent(),/已隐去密钥/);
    for(const key of Object.values(keys))assert(!(await panel.textContent()).includes(key));
    assert.match(await detail("final").textContent(),/未送达/);
    await history(page);
    const privateDetails=page.locator(".message-player").filter({hasText:/我只是想确认一件事。/}).locator(".model-trace-inline");
    await privateDetails.locator("summary").first().click();
    await privateDetails.locator(".model-trace-attempt").nth(1).waitFor();
    assert.match(await privateDetails.textContent(),/测试回显：\[已隐去密钥\]/);
    for(const key of Object.values(keys))assert(!(await privateDetails.textContent()).includes(key));
    await id("conversation-close").click();
    await settings(page,"models");
    assert.equal(await id("conversation-log").evaluate(el=>el.open),false);
    await id("model-diagnostics-clear").click();
    assert.equal(await id("model-diagnostics-attempt").locator("option").count(),0);
    assert.equal(await detail("request").textContent(),"");
    // Read the hidden DOM without reopening the closed dialogue.
    assert.equal(await id("conversation-log").locator(".model-trace-attempt,[data-trace-field]").count(),0);
    assert(!((await id("conversation-log").textContent()).includes("测试回显")));
    await id("ordinary-off").click();
    await id("ordinary-status").filter({hasText:"离线示例"}).waitFor();
    assert.equal(await id("model-diagnostics-attempt").locator("option").count(),0);
    await id("model-diagnostics-enabled").uncheck();
    await loadFile(page,serialized);
    await settings(page,"models");
    assert.equal(await id("model-diagnostics-enabled").isChecked(),false);
    assert.equal(await id("model-diagnostics-attempt").locator("option").count(),0);
    assert.equal(actual.size,10);
    assert.deepEqual(errors,[]);
    console.log("正式 HTML：测试端点对照实际传输，请求体逐字一致；原回复、正常送达、规则转换、坏引用未送达、逐轮定位、失败连接、配置凭证脱敏、关闭对话后清除 DOM、断连、读档与无额外调用通过。");
  }
}finally{await browser.close();}
