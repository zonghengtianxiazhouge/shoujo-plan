import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {chromium} from "playwright-core";
import {createFixture,go,history,loadFile,settings} from "../../tools/frontend-browser.mjs";
import {officialTown} from "../../src/app/town-session.ts";
import {writeManualSave} from "../../src/storage/schemas.ts";
import {lines} from "./frozen.mjs";

const directory=process.argv[2];
assert.ok(directory,"参数是包含 s19 实测记录的批次目录");
const read=async file=>lines(await readFile(join(directory,file+".jsonl"),"utf8"));
const calls=await read("calls"), trials=await read("trials");
const hearing=calls.find(c=>c.id==="s19.1.understand");
const speech=calls.find(c=>c.id==="s19.1.A1.express");
const trial=trials.find(t=>t.id==="s19"&&t.arm==="A1");
assert.ok(hearing?.raw&&speech?.raw&&trial?.reply?.text);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const ctx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  ctx.setDefaultTimeout(12_000);
  const page=await createFixture(ctx), id=x=>page.locator("#"+x), seen=[];
  const cors={"access-control-allow-origin":"null","access-control-allow-methods":"POST,OPTIONS",
    "access-control-allow-headers":"authorization,content-type"};
  await ctx.route(/^https?:\/\//,async route=>{
    const req=route.request();
    assert.equal(req.url(),"https://api.openai.com/v1/responses");
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
    const body=req.postDataJSON();
    assert.equal(body.model,speech.served);
    let raw;
    if(body.input.startsWith("返回 {"))raw='{"ok":true}';
    else {
      const packet=JSON.parse(body.input);
      if(Object.hasOwn(packet,"original")) {
        assert.equal(packet.original,trial.text);seen.push("understand");raw=hearing.raw;
      } else {
        assert.equal(packet.input,trial.text);
        assert.equal(Object.hasOwn(packet,"recentLife"),false,"正式默认不应开启 A1");
        seen.push("express");raw=speech.raw;
      }
    }
    return route.fulfill({status:200,headers:cors,json:{status:"completed",
      output:[{type:"message",role:"assistant",content:[{type:"output_text",text:raw}]}]}});
  });
  const e=officialTown().start(20261206,true);
  e.advanceVirtual(1386*60_000);
  await loadFile(page,writeManualSave(e.snapshot()));
  await go(page,"observe");
  await id("clock-pause").click();
  await settings(page,"models");
  await id("ordinary-provider").selectOption("openai");
  await id("ordinary-key").fill("r22-local-replay-not-a-real-key");
  await id("ordinary-model").fill(speech.served);
  await id("ordinary-connect").click();
  await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
  await go(page,"observe");
  await id("words").fill(trial.text);await id("words").press("Enter");
  await page.locator("#reply-preview p").filter({hasText:trial.reply.text}).waitFor();
  await history(page);
  assert.deepEqual(await page.locator("#thread .message-text").allTextContents(),[trial.text,trial.reply.text]);
  assert.deepEqual(seen,["understand","express"]);
  console.log("正式玩家首页：完成用餐的真实 A1 回包通过正式接收、送达、气泡和历史；默认表达请求没有 A1 事实字段。浏览器未联网。");
} finally {await browser.close();}
