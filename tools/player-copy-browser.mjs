import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createFixture,go,openPower,settings } from "./frontend-browser.mjs";

const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
try {
  const context = await browser.newContext({viewport:{width:1100,height:800},offline:true});
  const misses=[], errors=[];
  context.on("request",r=>{if(/^https?:/.test(r.url()))misses.push(r.url());});
  const p=await createFixture(context);
  p.on("pageerror",e=>errors.push(e.message));
  const el=id=>p.locator("#"+id);
  assert.equal(await el("text-action").innerText(),"预习");assert.equal(await el("text-person").innerText(),"澪");
  assert.equal(await el("weather").isVisible(),false);
  const prose=await el("prose").innerText();assert.match(prose,/澪/);assert.equal(await el("words").getAttribute("placeholder"),"和澪说点什么…");
  await go(p,"conversation");assert.equal(await el("page-conversation").getByText("从一句话开始").count(),0);
  // A pasted control character is rejected before recording: a retry cannot duplicate a turn.
  await el("words").fill("坏\u0001字");await el("dialogue").locator('button[type=submit]').click();
  await el("retry-send").waitFor({state:"visible"});assert.equal(await el("words").inputValue(),"坏\u0001字");
  await el("retry-send").click();await el("retry-send").waitFor({state:"visible"});assert.equal(await p.locator("#thread .message-player").count(),0);
  const original="昨天提到的许愿和通透模式，还记得吗？";
  await el("words").fill(original);await el("dialogue").locator('button[type=submit]').click();
  await p.locator("#thread .message-player .message-text").filter({hasText:original}).waitFor();
  assert.equal(await p.locator("#thread .message-player").count(),1);assert.equal(await el("words").inputValue(),"");
  await openPower(p);assert.match(await el("holdings").innerText(),/^澪的余额：\d+ 元$/u);
  assert.equal(await p.getByRole('button',{name:'降下神谕'}).count(),1);assert.equal(await el("give-coins").getAttribute("disabled"),"");await el("dismiss").click();
  await go(p,"diary");assert.match(await el("page-diary").innerText(),/今日尚未记录/);
  await go(p,"archive");assert.equal(await el("archive-kind").inputValue(),"important");
  assert.equal(await p.locator(".archive-action-history").getAttribute("open"),null);assert.match(await el("archive-day-entries").innerText(),/对话/);
  await el("archive-kind").selectOption("life.action");assert.match(await el("archive-day-entries").innerText(),/行动/);
  await go(p,"people");assert.equal(await el("character-inspector").isVisible(),false);
  await settings(p,"general");await el("transparent-mode").check();await go(p,"people");
  assert.match(await el("character-inspector").innerText(),/身心状态/);assert.doesNotMatch(await el("character-inspector").textContent(),/最近一次行动选择|得分/);
  await settings(p,"advanced");await el("decision-debug").locator("summary").click();
  await p.waitForFunction(()=>document.querySelector("#debug-decision").textContent.trim().length>0);
  await settings(p,"general");await el("transparent-mode").uncheck();await settings(p,"advanced");
  assert.equal(await el("decision-debug").isVisible(),false);assert.equal(await el("debug-decision").textContent(),"");
  await settings(p,"models");assert.match(await el("settings-models").innerText(),/可能产生费用/);
  await go(p,"observe");assert.equal(await el("prose").innerText(),prose);
  assert.deepEqual(errors,[]);assert.deepEqual(misses,[]);
  console.log("PASS file:// 正式入口，冻结同一时刻：七页、未送达重试保留原文、用户原话、神谕金额与权限、日记、重要/行动档案、全知与调试隔离、未知天气、零外部请求。");
} finally {await browser.close();}
