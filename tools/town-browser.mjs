import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { townStats } from "../src/content/town/simulation.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { readArchive, townArchive } from "../src/player/town-view.ts";
import { playerEntries } from "../src/player/archive-presentation.ts";
import { brokenTownSaves, townAfterGoodEnd } from "../tests/fixtures/town-save-cases.ts";
import { checkpoint, createFixture, downloadText, go, history, loadFile, manualSave, openComposer, openPower, settings, verifyFrontend } from "./frontend-browser.mjs";
import { verifyPageHost } from "./page-host-browser.mjs";
import { verifyTownDiscovery } from "./discovery-browser.mjs";
import { verifyTownOpening } from "./opening-browser.mjs";
import { verifyTownMap } from "./town-map-browser.mjs";

const out="dist/p6-evidence";
await mkdir(out,{recursive:true});
await mkdir("dist/frontend-evidence",{recursive:true});
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const id=(page,k)=>page.locator("#"+k);
const wait=(page,k,t)=>id(page,k).filter({hasText:t}).waitFor();
const close=page=>id(page,"dismiss").click();
async function advance(page, unit) {
  await settings(page, "general");
  const start = Date.parse(await id(page, "time").getAttribute("datetime"));
  await id(page, "advance-" + unit).click();
  await wait(page, "settings-note", unit === "hour" ? "已推进一小时" : "已推进一天");
  assert.equal(Date.parse(await id(page, "time").getAttribute("datetime")) - start, unit === "hour" ? DAY_MS / 24 : DAY_MS);
}

const offlineGreeting = "你好，我想和你说件小事。";
const spokenGreeting = "你好。怎么了？";
const canonicalGreeting = "嗯，你好。你想说什么？";

async function assertThread(page, snapshot) {
  await history(page);
  const turns = Object.values(snapshot.world.attributes["interaction.world"].turns).filter(turn => turn.actor === "lead");
  const expected = [];
  for (const turn of turns) {
    if (turn.input !== null) expected.push({ id: turn.id + "-input", speaker: "player", at: turn.at, words: turn.input });
    if (turn.reply) expected.push({ id: turn.id + "-reply", speaker: "mio", at: turn.reply.at,
      words: turn.input === offlineGreeting && turn.reply.mode === "mock" && turn.reply.text === canonicalGreeting
        ? spokenGreeting : turn.reply.text });
  }
  expected.sort((a,b) => a.at - b.at);
  const entries = page.locator("#thread > .message");
  assert.equal(await entries.count(), expected.length);
  for (const [index, message] of expected.entries()) {
    const entry = entries.nth(index);
    assert.equal(await entry.getAttribute("data-message-id"), message.id);
    assert.ok(await entry.evaluate((el, speaker) => el.classList.contains("message-" + speaker), message.speaker));
    assert.equal(await entry.locator(".message-text").textContent(), message.words);
    const meta = await entry.locator(".message-meta").textContent();
    assert.ok(meta.includes(new Date(message.at).toISOString().slice(11,16)));
    assert.match(meta, message.speaker === "mio" ? /^澪　/ : /^你　/);
    assert.doesNotMatch(meta, /离线示例|真实模型/);
  }
}

async function assertDiaries(page, snapshot, count) {
  await go(page, "diary");
  const entries = Object.values(snapshot.world.attributes["interaction.world"].pages).filter(p => p.actor === "lead");
  const days = entries.map(p => ({ entry: p, iso: new Date(p.day * DAY_MS).toISOString().slice(0,10) }))
    .sort((a,b) => b.iso.localeCompare(a.iso));
  assert.equal(days.length, count);
  const dates = id(page, "diary-date");
  assert.deepEqual(await dates.locator("option").evaluateAll(options => options.map(option => option.value)), days.map(d => d.iso));
  for (const {entry,iso} of days) {
    assert.ok(entry.result, iso + " has a completed diary");
    await dates.selectOption(iso);
    assert.equal(await id(page,"diary").textContent(), entry.result.diary);
    assert.doesNotMatch(await page.locator("#page-diary").innerText(), /离线示例|真实模型/);
  }
}

async function crossesMidnightOnOldDiary(page) {
  await go(page, "diary");
  const dates = id(page, "diary-date");
  await dates.selectOption("2026-12-06");
  const text = await id(page, "diary").textContent();
  const count = await dates.locator("option").count();
  await settings(page, "general");
  await id(page, "online-rate").fill("30");
  await id(page, "online-rate").press("Enter");
  await wait(page, "speed", "30×");
  await id(page, "pause-world").click();
  await go(page, "diary");
  const now = Date.parse(await id(page, "time").getAttribute("datetime"));
  const midnight = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
  await page.clock.fastForward(Math.ceil((midnight - now) / 30) + 1000);
  await page.clock.runFor(1000);
  assert.ok(Date.parse(await id(page, "time").getAttribute("datetime")) >= midnight);
  assert.equal(await dates.locator("option").count(), count + 1);
  assert.equal(await dates.inputValue(), "2026-12-06");
  assert.equal(await id(page, "diary").textContent(), text);
}

async function keepsArchiveOpenWhileLifeRuns(page, archiveFile) {
  await settings(page, "general");
  await id(page, "online-rate").fill("30");
  await id(page, "online-rate").press("Enter");
  await wait(page, "speed", "30×");
  await id(page, "pause-world").click();
  assert.equal(await id(page, "clock-pause").getAttribute("aria-pressed"), "false");
  await go(page, "archive");

  const archive = id(page, "page-archive").locator(".archive-folder").first();
  const summary = archive.locator("summary");
  const timeline = archive.locator(".archive-timeline");
  await summary.press("Enter");
  const folder = await archive.elementHandle();
  const focused = await summary.elementHandle();
  assert.ok(await folder.evaluate(el => el.open));
  assert.ok(await focused.evaluate(el => el === document.activeElement));
  const scrollTop = await timeline.evaluate(el => (el.scrollTop = 300, el.scrollTop));
  assert.ok(scrollTop >= 0, "short public days need not overflow");
  const start = Date.parse(await id(page, "time").getAttribute("datetime"));

  // Use the running world's 30× online clock, not the settings' manual advance buttons.
  await page.clock.fastForward(120_000);
  assert.ok(Date.parse(await id(page, "time").getAttribute("datetime")) > start);
  assert.equal(await id(page,"life-history").count(),0,"ordinary archive never reintroduces running action logs");
  assert.ok(await archive.evaluate((el, original) => el === original, folder), "live footsteps must not replace the archive node");
  assert.ok(await folder.evaluate(el => el.open), "the archive stays open");
  assert.ok(await focused.evaluate(el => el === document.activeElement), "the reader keeps keyboard focus");
  assert.equal(await timeline.evaluate(el => el.scrollTop), scrollTop, "the reader stays at the same scroll position");
  await page.screenshot({path:"dist/frontend-evidence/archive-after-live-update.png"});
  assert.equal(await downloadText(page, archive.getByRole("button", {name:"下载只读档案"})), archiveFile);
  return folder;
}

try {
  const errors=[], requests=[];
  const offline=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1440,height:900},timezoneId:"Asia/Hong_Kong",reducedMotion:"reduce"});
  offline.setDefaultTimeout(12_000);
  offline.on("page",page=>page.on("pageerror",e=>errors.push(e.message)));
  await offline.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
  const page=await createFixture(offline);
  await wait(page,"hud-place","澪的公寓");await wait(page,"hud-action","预习");
  assert.match(await id(page,"date").innerText(),/12月6日.*周日/);
  assert.equal(await id(page,"time").innerText(),"18:00");
  assert.equal(await page.locator("[data-mode],#scene-view").count(),0);
  assert.doesNotMatch(await page.locator("body").innerText(),/campus-crisis|事件链|经济困境/);
  await page.screenshot({path:out+"/opening.png"});
  await go(page,"town");
  await page.locator('[data-map-place="cinema"]').waitFor();
  await page.locator("#town-search").fill("书店");
  await page.locator('[data-map-result="bookstore"]').click();
  await page.locator("#town-map-detail").filter({hasText:"镇上书店"}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:out+"/town-mobile.png"});
  await page.setViewportSize({width:1440,height:900});
  await openPower(page);
  assert.ok(await id(page,"call-rain").isDisabled());
  await id(page,"tab-gift").click();
  assert.ok(await id(page,"give-coins").isDisabled());
  assert.equal(await id(page,"grant").count(),0);
  await close(page);
  await settings(page,"general");await id(page,"pause-world").click();const original=await manualSave(page);
  await openComposer(page);
  const greeting = offlineGreeting;
  await id(page,"words").fill(greeting);await id(page,"words").press("Enter");
  await history(page);
  assert.equal(await page.locator("#thread .message-player .message-text").first().textContent(), greeting);
  assert.match(await page.locator("#thread .message-player .message-delivery").first().innerText(), /等待澪有空/);
  await advance(page,"hour");
  const landed=readManualSave(await manualSave(page));
  const savedReply=Object.values(landed.world.attributes["interaction.world"].turns)
    .find(turn=>turn.actor==="lead"&&turn.input===greeting)?.reply;
  assert.equal(savedReply?.mode,"mock");
  assert.equal(savedReply.text,canonicalGreeting,"the actual reply lands while settings are open and keeps its canonical save text");
  await go(page, "observe");
  assert.ok(await page.locator("#reply-preview").isHidden(),"returning to observe does not replay an off-screen reply");
  await openComposer(page);
  assert.ok(await page.locator("#conversation-history .talk-unread").isVisible());
  await history(page);
  assert.equal(await page.locator("#player").getAttribute("data-page"), "observe");
  assert.equal(await page.locator("#thread .message-mio .message-text").last().textContent(), spokenGreeting);
  assert.ok(!await page.locator(".talk-unread").isVisible());
  for(let n=0;n<6;n++) await advance(page,"day");
  const before=readManualSave(await manualSave(page));
  const cny=before.world.attributes["life.person.lead"].resources.cny;
  await openPower(page);
  await id(page,"tab-gift").click();
  await id(page,"give-coins").click();await wait(page,"panel-note","60 元已到账");
  await id(page,"tab-oracle").click();
  await id(page,"wish-text").fill("给澪 25 元");
  await id(page,"wish-form").locator("button").click();await wait(page,"panel-note","神谕已生效");
  assert.equal(await id(page,"holdings").textContent(),"");
  assert.ok(!await id(page,"holdings").isVisible());
  assert.equal(await page.locator("[data-support],#town-support").count(),0);
  await page.screenshot({path:out+"/powers.png"});await close(page);
  const active=readManualSave(await manualSave(page));
  assert.equal(active.world.attributes["life.person.lead"].resources.cny,cny+85);
  await assertThread(page, active);
  await page.screenshot({path:"dist/frontend-evidence/conversation-with-replies.png"});
  await assertDiaries(page,active,6);
  assert.equal(await id(page,"diary-date").inputValue(),"2026-12-06");
  await page.screenshot({path:out+"/diary.png"});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:"dist/frontend-evidence/diary-day-mobile.png"});
  await page.setViewportSize({width:1440,height:900});
  await go(page,"archive");
  const definition = officialTown();
  assert.equal(await page.locator("#life-history").count(),0);
  assert.equal(await page.locator('#archive-kind option[value="life.change"]').count(),0);
  // A real file:// IndexedDB checkpoint survives refresh and can hold a multi-megabyte journal.
  await page.reload();
  const reloaded=readManualSave(await manualSave(page));
  assert.deepEqual(reloaded,active);
  assert.deepEqual(readRuntimeCache(await checkpoint(page)).snapshot,active);
  assert.ok(!await page.locator(".talk-unread").isVisible());
  const badSaves=brokenTownSaves(definition.start(19).snapshot());
  for (const [index, {snapshot,message}] of badSaves.entries()) {
    await loadFile(page,writeManualSave(snapshot),message);
    await wait(page,"settings-note",/当前世界没有改变|当前进度已保留/);
    if (index === 0) await page.screenshot({path:out+"/save-rejected.png"});
    assert.deepEqual(readManualSave(await manualSave(page)),reloaded);
  }
  await crossesMidnightOnOldDiary(page);
  const end=definition.start(19);
  end.advanceVirtual(30*DAY_MS);
  await loadFile(page,writeManualSave(end.snapshot()));
  await go(page,"observe");await wait(page,"life-ending","BAD END");assert.ok(await id(page,"words").isDisabled());
  await go(page,"archive");const archive=page.locator("#page-archive .archive-folder").first();
  await archive.locator("summary").click();
  await page.screenshot({path:"dist/frontend-evidence/terminal-archive.png"});
  const archiveFile=await downloadText(page,archive.getByRole("button",{name:"下载只读档案"}));
  const originalEnd=townArchive(end);
  assert.deepEqual(readArchive(archiveFile),{...originalEnd,entries:playerEntries(originalEnd.entries,false)});
  await archive.locator("summary").click();
  await loadFile(page,original);
  await go(page,"observe");
  assert.ok(!(await id(page,"life-ending").isVisible()));
  await openComposer(page);
  assert.ok(await id(page,"words").isEnabled());
  await loadFile(page,archiveFile,/当前世界没有改变|当前进度已保留/);
  assert.deepEqual(readManualSave(await manualSave(page)),readManualSave(original));
  const previousArchive=await keepsArchiveOpenWhileLifeRuns(page, archiveFile);

  const good=townAfterGoodEnd(definition);
  const reviewed=townStats(good).reviewed;
  good.setPaused(true);
  await loadFile(page,writeManualSave(good.snapshot()));
  await go(page,"observe");await wait(page,"life-ending","GOOD END");
  await advance(page,"day");
  assert.equal(readManualSave(await manualSave(page)).world.attributes["town.life"].reviewed,reviewed+1);
  await go(page,"archive");
  const folders=id(page,"page-archive").locator(".archive-folder");
  assert.equal(await folders.count(),2);
  assert.match(await folders.first().locator("summary").textContent(),/GOOD END/);
  assert.ok(await folders.last().evaluate((el, original)=>el===original && el.open,previousArchive),
    "a new ending adds only its own folder and keeps the old one open");

  // An invalid IndexedDB checkpoint stays untouched across refresh and a successful manual import.
  const corrupted=structuredClone(badSaves[0].snapshot);
  corrupted.clock.offlineRateUnits=1000;
  const originalCache=writeRuntimeCache({checkpointWallMs:await page.evaluate(()=>Date.now())-DAY_MS,snapshot:corrupted});
  await checkpoint(page,originalCache);
  await page.reload();
  await settings(page,"saves");
  await wait(page,"cache-status","缺少下次每日危机结算");
  await wait(page,"cache-status","原缓存已保留");
  await settings(page,"general");await id(page,"pause-world").click();
  assert.equal(await checkpoint(page),originalCache);
  await loadFile(page,original);
  await wait(page,"cache-status","自动保存尚未恢复");
  assert.equal(await checkpoint(page),originalCache);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await offline.close();

  // Transport contract only: these explicit test replies are not DeepSeek output.
  const connected=await browser.newContext({acceptDownloads:true,reducedMotion:"reduce"});
  connected.setDefaultTimeout(12_000);
  const calls=[], fake={ordinary:"contract-test-talk",wish:"contract-test-wish"};
  let failExpression = true;
  connected.on("page", page => page.on("pageerror", error => errors.push(error.message)));
  await connected.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
  await connected.route("https://api.deepseek.com/chat/completions",async route=>{
    const req=route.request();
    const cors={"access-control-allow-origin":"null","access-control-allow-methods":"POST","access-control-allow-headers":"authorization,content-type"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
    const body=req.postDataJSON(), [system,user]=body.messages;
    const channel=body.model==="deepseek-v4-pro"?"wish":"ordinary";
    assert.equal((await req.allHeaders()).authorization,"Bearer "+fake[channel]);
    assert.ok(Object.values(fake).every(value=>!req.postData().includes(value)));
    let answer;
    if(user.content.startsWith("返回 {")){answer={ok:true};calls.push("probe-"+channel);}
    else if(channel==="wish"){
      const frame=JSON.parse(user.content);
      assert.ok(!user.content.includes("我想分享一件日常小事"));
      calls.push("wish");
      answer=frame.evidence.length?{kind:"plan",plan:{operations:[{op:"resource",actor:"lead",key:"cny",delta:32}]}}:
        {kind:"query",query:{topic:"powers"}};
    }else{
      const data=JSON.parse(user.content);
      assert.doesNotMatch(user.content,/chi-distance-private|同伴议论让我犹豫|campus-crisis/);
      const task=Object.hasOwn(data,"original")?"understand":system.content.includes('"diary"')?"daily":"express";
      calls.push(task);
      if (task === "express" && failExpression) {
        return route.fulfill({status:503,headers:cors,contentType:"application/json",body:'{"error":{"message":"fixture: temporarily unavailable"}}'});
      }
      answer=JSON.parse((await interactionMock.respond({task,data})).text);
    }
    return route.fulfill({status:200,headers:cors,contentType:"application/json",
      body:JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(answer)}}]})});
  });
  const api=await createFixture(connected);
  await loadFile(api,original);
  await settings(api,"models");
  for(const ch of ["ordinary","wish"]){
    if(ch==="wish")await id(api,"wish-model").fill("deepseek-v4-pro");
    await id(api,ch+"-key").fill(fake[ch]);await id(api,ch+"-connect").click();
    await wait(api,ch+"-status","真实模型已连接");
    assert.equal(await id(api,ch+"-key").inputValue(),"");
  }
  await openComposer(api);
  await id(api,"words").fill("我想分享一件日常小事。");await id(api,"words").press("Enter");
  await advance(api,"hour");
  await history(api);
  await api.locator("#thread .message-player .message-delivery").filter({hasText:"回复生成失败"}).waitFor();
  assert.equal(await api.locator("#thread .message-mio").count(),0,"a failed delivery must not be spoken as Mio");
  assert.deepEqual(await api.locator("#thread .message-text").allTextContents(),["我想分享一件日常小事。"]);
  failExpression=false;
  await api.locator("#thread .message-player").getByRole("button",{name:"重试",exact:true}).click();
  await api.locator("#thread .message-mio .message-meta").filter({hasText:"澪"}).waitFor();
  assert.equal(await api.locator("#thread .message-player").count(),1,"retry does not duplicate the accepted input");
  for(let i=0;i<3;i++) await advance(api,"day");
  const settled=readManualSave(await manualSave(api));
  await assertThread(api,settled);
  await assertDiaries(api,settled,3);
  await openPower(api);await id(api,"tab-oracle").click();await id(api,"wish-text").fill("给澪 32 元");
  await id(api,"wish-form").locator("button").click();await wait(api,"panel-note","神谕已生效");
  assert.equal(await id(api,"holdings").textContent(),"");
  await close(api);
  const exact=await manualSave(api), cached=await checkpoint(api);
  assert.ok(cached && readRuntimeCache(cached).snapshot.world.ruleset==="asakura-town.v1");
  const exported = readManualSave(exact);
  assert.equal(exported.world.attributes["life.person.lead"].resources.cny,settled.world.attributes["life.person.lead"].resources.cny+32);
  assert.deepEqual(readRuntimeCache(cached).snapshot,exported);
  const preferences = await api.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
  assert.ok(Object.values(fake).every(k=>!exact.includes(k)&&!cached.includes(k)&&!preferences.includes(k)));
  assert.ok(["understand","express","daily","wish","probe-ordinary","probe-wish"].every(x=>calls.includes(x)));
  await loadFile(api,exact);
  await settings(api,"models");
  for (const channel of ["ordinary","wish"]) {
    assert.equal(await id(api,channel+"-status").innerText(),"离线示例");
    assert.equal(await id(api,channel+"-key").inputValue(),"");
    assert.ok(await id(api,channel+"-connect").isEnabled());
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[]);
  await connected.close();
  console.log("P6 Chromium: offline opening, staged powers, exact dialogue and diary records, protocol errors/retry, single-world save, damaged save and IndexedDB protection, GOOD END continuation, read-only BAD END archive with open node, focus, scroll and download retained through live updates.");
  await verifyFrontend(browser);
  await verifyPageHost(browser);
  await verifyTownMap(browser, { goodEnding: good });
  await verifyTownOpening(browser);
  await verifyTownDiscovery(browser);
} finally {await browser.close();}
