import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { checkInteractionBrowser } from "./p4-browser.mjs";
import { chromium } from "playwright-core";

const DAY_MS = 86_400_000;
const executablePath = process.env.BROWSER_EXECUTABLE;
const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}) });
const url = new URL("../dist/debug/index.html", import.meta.url).href;
const legacyUrl = url + "?mode=p1";
const network = [];
const pageErrors = [];
async function offlineContext() {
  const context = await browser.newContext({
    offline: true, acceptDownloads: true, timezoneId: "Asia/Hong_Kong", viewport: { width: 960, height: 850 },
  });
  context.setDefaultTimeout(8_000);
  await context.route(/^https?:/, (route) => {
    network.push(route.request().url());
    return route.abort();
  });
  context.on("page", (page) => page.on("pageerror", (error) => pageErrors.push(error.message)));
  return context;
}
async function campusPage() {
  const page = await (await offlineContext()).newPage();
  const monday = Date.parse("2026-12-06T23:00:00Z"); // Monday 07:00 Hong Kong.
  // These scenarios advance through the UI. Keep the periodic timer and performance.now
  // on the same paused clock. The earlier P1 scenarios exercise live ticking separately.
  await page.clock.install({ time: new Date(monday - 60_000) });
  await page.clock.pauseAt(new Date(monday));
  return page;
}
const context = await offlineContext();
const currentMs = async (page) => Number(await page.locator("#virtual-time").getAttribute("data-ms"));
const statusMeets = async (page, hasText) => page.locator("#status").filter({ hasText }).waitFor({ state: "visible", timeout: 5000 });

try {
  const page = await context.newPage();
  await page.goto(legacyUrl);
  assert.match(await page.locator("h1").innerText(), /少女计划/);
  assert.equal(await page.getByRole("button", { name: "重建自动缓存" }).count(), 0);
  const startedAt = await currentMs(page);
  const expectedLocal = await page.evaluate(() => Date.now() + 8 * 3_600_000);
  assert.ok(Math.abs(startedAt - expectedLocal) < 1500);
  await page.waitForFunction((initial) => Number(document.querySelector("#virtual-time").dataset.ms) > initial, startedAt);
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  const pausedAt = await currentMs(page);
  await page.getByRole("button", { name: "排入测试事件（1 秒后）", exact: true }).click();
  assert.equal(await currentMs(page), pausedAt);
  assert.equal(await page.locator("#counter").innerText(), "0");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "导出手动存档", exact: true }).click(),
  ]);
  assert.match(download.suggestedFilename(), /手动调试存档\.json$/);
  const savedText = await readFile(await download.path());
  const saved = JSON.parse(savedText);
  assert.equal(saved.data.world.data.nowMs, pausedAt);
  assert.deepEqual(saved.data.world.data.events.map((entry) => entry.id).sort(), ["debug.day-boundary", "debug.tick"]);

  await page.getByRole("button", { name: "单步 +1 秒", exact: true }).click();
  assert.equal(await currentMs(page), pausedAt + 1000);
  assert.equal(await page.locator("#counter").innerText(), "1");
  assert.match(await page.locator("#log").innerText(), /event debug\.tick/);
  const draw = await page.locator("#draw").innerText();
  await page.locator("#import").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await page.waitForFunction(() => document.querySelector("#status").textContent.startsWith("导入失败"));
  assert.equal(await page.locator("#counter").innerText(), "1");

  await page.locator("#import").setInputFiles({ name: "save.json", mimeType: "application/json", buffer: savedText });
  await page.waitForFunction(() => document.querySelector("#status").textContent === "已导入手动存档。");
  assert.equal(await currentMs(page), pausedAt);
  assert.equal(await page.locator("#counter").innerText(), "0");
  await page.getByRole("button", { name: "单步 +1 秒", exact: true }).click();
  assert.equal(await page.locator("#draw").innerText(), draw);

  await page.getByLabel("在线倍率").fill("0");
  await page.getByLabel("在线倍率").press("Tab");
  await page.getByRole("button", { name: "继续", exact: true }).click();
  // 等过一次页面刷新周期，验证零倍速在取消暂停后仍停在原位。
  await page.waitForTimeout(180);
  assert.equal(await currentMs(page), pausedAt + 1000);
  await page.screenshot({ path: "dist/debug-preview.png", fullPage: true });
  // A large file can finish reading after the player has already selected another save.
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      const text = await read.call(this);
      if (this.name === "older.json") await new Promise((resolve) => { window.finishOlderRead = resolve; });
      return text;
    };
  });
  for (const [name, count] of [["older.json", 7], ["newer.json", 11]]) {
    const file = structuredClone(saved);
    file.data.world.data.attributes["debug.counter"] = count;
    await page.locator("#import").setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
    if (name === "older.json") await page.waitForFunction(() => Boolean(window.finishOlderRead));
  }
  await page.waitForFunction(() => document.querySelector("#counter").textContent === "11");
  await page.evaluate(() => window.finishOlderRead());
  assert.equal(await page.locator("#counter").innerText(), "11");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("shoujo.debug.runtime"))
    .data.snapshot.world.data.attributes["debug.counter"]), 11);
  await page.close();

  const restored = await context.newPage();
  saved.data.clock.paused = false;
  saved.data.clock.onlineRateUnits = 0;
  saved.data.clock.offlineRateUnits = 30_000;
  await restored.addInitScript((snapshot) => {
    if (location.protocol !== "file:") return;
    window.localStorage.setItem("shoujo.debug.runtime", JSON.stringify({
      kind: "shoujo.debug.cache", version: 1,
      data: { checkpointWallMs: Date.now() - 8 * 86_400_000, snapshot },
    }));
  }, saved.data);
  await restored.goto(legacyUrl);
  assert.match(await restored.locator("#cache-status").innerText(), /达到 7 日上限/);
  assert.equal(await currentMs(restored), pausedAt + 7 * DAY_MS);
  assert.equal(await restored.locator("#counter").innerText(), "1");
  assert.equal(await restored.locator("#draw").innerText(), draw);
  assert.equal((await restored.locator("#log").innerText()).match(/event debug\.day-boundary/g)?.length, 7);
  await restored.close();

  const interrupted = await context.newPage();
  const interruptedSnapshot = structuredClone(saved.data);
  const interruptedWorld = interruptedSnapshot.world.data;
  interruptedSnapshot.clock.onlineRateUnits = 1000;
  interruptedSnapshot.clock.offlineRateUnits = 1000;
  interruptedWorld.attributes["debug.counter"] = Number.MAX_SAFE_INTEGER - 1;
  interruptedWorld.events = [1000, 2000].map((delta, sequence) => ({
    id: "debug.tick", atMs: pausedAt + delta, payload: null, sequence,
  }));
  interruptedWorld.nextSequence = 2;
  await interrupted.addInitScript((snapshot) => {
    if (location.protocol !== "file:") return;
    const source = JSON.stringify({
      kind: "shoujo.debug.cache", version: 1,
      data: { checkpointWallMs: Date.now() - 3000, snapshot },
    });
    window.__testOriginalCache = source;
    localStorage.setItem("shoujo.debug.runtime", source);
  }, interruptedSnapshot);
  await interrupted.goto(legacyUrl);
  assert.match(await interrupted.locator("#cache-status").innerText(), /最后成功进度/);
  assert.match(await interrupted.locator("#status").innerText(), /debug\.tick.*结算失败/);
  assert.equal(await interrupted.locator("#counter").innerText(), String(Number.MAX_SAFE_INTEGER));
  assert.equal(await currentMs(interrupted), pausedAt + 1000);
  assert.equal(await interrupted.getByRole("button", { name: "单步 +1 秒", exact: true }).isDisabled(), true);
  // Check both the periodic ticker and the pagehide checkpoint handler.
  await interrupted.waitForTimeout(240);
  await interrupted.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  assert.equal(await currentMs(interrupted), pausedAt + 1000);
  assert.equal(await interrupted.evaluate(() => localStorage.getItem("shoujo.debug.runtime") === window.__testOriginalCache), true);
  const [partialDownload] = await Promise.all([
    interrupted.waitForEvent("download"),
    interrupted.getByRole("button", { name: "导出手动存档", exact: true }).click(),
  ]);
  const partialSave = JSON.parse(await readFile(await partialDownload.path(), "utf8"));
  assert.equal(partialSave.data.world.data.nowMs, pausedAt + 1000);
  assert.equal(partialSave.data.world.data.events.length, 1);
  assert.equal(partialSave.data.world.data.events[0].atMs, pausedAt + 2000);
  await interrupted.locator("#import").setInputFiles({ name: "save.json", mimeType: "application/json", buffer: savedText });
  await interrupted.waitForFunction(() => document.querySelector("#status").textContent === "已导入手动存档。");
  assert.equal(await currentMs(interrupted), pausedAt);
  assert.equal(await interrupted.getByRole("button", { name: "单步 +1 秒", exact: true }).isDisabled(), false);
  await interrupted.close();

  const corrupt = await context.newPage();
  await corrupt.addInitScript(() => {
    if (location.protocol === "file:") window.localStorage.setItem("shoujo.debug.runtime", "{}");
  });
  await corrupt.goto(legacyUrl);
  assert.match(await corrupt.locator("#cache-status").innerText(), /自动缓存不可用/);
  assert.equal(await corrupt.evaluate(() => localStorage.getItem("shoujo.debug.runtime")), "{}");
  await corrupt.getByRole("button", { name: "重建自动缓存", exact: true }).click();
  assert.match(await corrupt.locator("#cache-status").innerText(), /已重建/);
  assert.equal(await corrupt.evaluate(() => JSON.parse(localStorage.getItem("shoujo.debug.runtime")).kind), "shoujo.debug.cache");
  await corrupt.close();

  const life = await campusPage();
  await life.goto(url + "?mode=p2");
  assert.equal(await life.getByRole("heading", { name: "P2 · 生活试验场" }).isVisible(), true);
  assert.match(await life.locator("#life-physical").innerText(), /饱腹.*82/);
  assert.match(await life.locator("#life-mood").innerText(), /常态/);
  await life.getByRole("button", { name: "暂停", exact: true }).click();
  await life.getByRole("button", { name: "推进 1 小时" }).click();
  assert.equal(await life.locator("#life-step-hour").isDisabled(), false, await life.locator("#status").innerText());
  await life.getByRole("button", { name: "推进 1 小时" }).click();
  await life.getByRole("button", { name: "推进 10 分钟" }).click();
  assert.equal(await life.locator("#status").innerText(), "已推进 10 虚拟分钟。");
  assert.match(await life.locator("#life-place").innerText(), /教室/);
  assert.match(await life.locator("#life-action").innerText(), /在教室学习/);
  await life.getByLabel("外部事件").selectOption("demand");
  await life.getByRole("button", { name: "投递事件" }).click();
  assert.match(await life.locator("#status").innerText(), /拒绝/);
  assert.match(await life.locator("#life-decision").innerText(), /角色不愿意/);
  await life.getByLabel("外部事件").selectOption("hello");
  await life.getByRole("button", { name: "投递事件" }).click();
  assert.match(await life.locator("#status").innerText(), /接受/);
  assert.match(await life.locator("#life-action").innerText(), /在教室学习[\s\S]*回应神明/);
  await life.getByText("日程与资源流水").click();
  assert.match(await life.locator("#life-ledger").innerText(), /lesson：准时/);
  await life.screenshot({ path: "dist/life-preview.png", fullPage: true });
  const [lifeDownload] = await Promise.all([
    life.waitForEvent("download"),
    life.getByRole("button", { name: "导出手动存档", exact: true }).click(),
  ]);
  const lifeText = await readFile(await lifeDownload.path());
  const missingWake = JSON.parse(lifeText);
  const lifeWorld = missingWake.data.world.data;
  lifeWorld.events = lifeWorld.events.filter((e) => e.id !== "life.wake" || e.payload !== "lead");
  const brokenLifeFile = { name: "missing-wake.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(missingWake)) };
  await life.getByRole("button", { name: "推进 10 分钟" }).click();
  assert.doesNotMatch(await life.locator("#life-action").innerText(), /回应神明/);
  const activeLifeTime = await currentMs(life);
  await life.locator("#import").setInputFiles(brokenLifeFile);
  await statusMeets(life, /导入失败.*唤醒/);
  assert.equal(await currentMs(life), activeLifeTime);
  await life.locator("#import").setInputFiles({ name: "old.json", mimeType: "application/json", buffer: savedText });
  await statusMeets(life, /P0\/P1 旧档/);
  await life.locator("#import").setInputFiles({ name: "p2.json", mimeType: "application/json", buffer: lifeText });
  await statusMeets(life, /^已导入手动存档。$/);
  assert.match(await life.locator("#life-action").innerText(), /在教室学习[\s\S]*回应神明/);
  await life.getByLabel("观察角色").selectOption("friend");
  assert.doesNotMatch(await life.locator("#life-action").innerText(), /回应神明/);
  const story = await campusPage();
  await story.goto(url + "?mode=p3");
  await story.getByRole("button", { name: "暂停", exact: true }).click();
  assert.match(await story.locator("#story-node").innerText(), /借作业.*待触发/);
  await story.getByRole("button", { name: "故事推进 1 小时" }).click();
  await story.getByRole("button", { name: "故事推进 1 小时" }).click();
  assert.match(await story.locator("#story-facts").innerText(), /已借出笔记/);
  await story.getByRole("button", { name: "注入固定 JSON 提案" }).click();
  await story.getByRole("button", { name: "修订示例的未来节点" }).click();
  assert.match(await story.locator("#story-node").innerText(), /同学推荐闲书.*v2/);
  await story.getByRole("button", { name: "故事推进 1 天" }).click();
  await story.getByRole("button", { name: "故事推进 1 天" }).click();
  assert.match(await story.locator("#story-facts").innerText(), /幕后检查校舍/);
  await story.screenshot({ path: "dist/story-preview.png", fullPage: true });
  await story.getByLabel("故事视角").selectOption("friend");
  assert.equal(await story.locator("#story-world").isVisible(), false);
  assert.equal(await story.locator("#history").isVisible(), false);
  assert.doesNotMatch(await story.locator("#story-knowledge").innerText(), /幕后检查校舍|停课通知/);
  assert.doesNotMatch(await story.locator("#story-daily").innerText(), /幕后检查校舍|停课通知/);
  await story.getByLabel("故事视角").selectOption("lead");
  assert.match(await story.locator("#story-knowledge").innerText(), /收到停课通知/);
  assert.doesNotMatch(await story.locator("#story-knowledge").innerText(), /幕后检查校舍/);
  assert.match(await story.locator("#story-daily").innerText(), /收到的消息｜收到停课通知/);
  assert.doesNotMatch(await story.locator("#story-daily").innerText(), /幕后检查校舍|\b[ofk]-\d+/);
  await story.getByLabel("故事视角").selectOption("");
  const [storyDownload] = await Promise.all([
    story.waitForEvent("download"), story.getByRole("button", { name: "导出手动存档", exact: true }).click(),
  ]);
  const storyText = await readFile(await storyDownload.path());
  const storySave = JSON.parse(storyText);
  // If presenting a restored world fails, the previous session must still export and checkpoint exactly.
  await story.getByRole("button", { name: "故事推进 1 小时" }).click();
  const previousWorld = await story.evaluate(() => JSON.parse(localStorage.getItem("shoujo.story-lab.runtime.v1")).data.snapshot);
  await story.evaluate(() => {
    const select = document.querySelector("#story-chain");
    const replace = select.replaceChildren;
    select.replaceChildren = function () {
      select.replaceChildren = replace;
      throw new Error("测试显示中断");
    };
  });
  await story.locator("#import").setInputFiles({ name: "display.json", mimeType: "application/json", buffer: storyText });
  await statusMeets(story, /导入失败.*测试显示中断/);
  const [afterInterruption] = await Promise.all([
    story.waitForEvent("download"), story.getByRole("button", { name: "导出手动存档", exact: true }).click(),
  ]);
  const kept = JSON.parse(await readFile(await afterInterruption.path(), "utf8")).data;
  assert.equal(kept.world.data.nowMs, previousWorld.world.data.nowMs);
  assert.deepEqual(kept, previousWorld);
  const legacyStory = structuredClone(storySave);
  const oldNarrative = legacyStory.data.world.data.attributes["story.world"];
  const oldReport = oldNarrative.reports.at(-1);
  const oldRef = oldNarrative.observations.find((o) => o.observer === "lead" && o.tag === "class-canceled").id;
  oldReport.version = 1;
  delete oldReport.characterLimit;
  oldReport.characters = { lead: [{ version: 1, anchor: oldRef, evidence: [oldRef],
    pattern: "obstacle-adjustment", score: 20, reason: "obstacle-adjustment:0", unresolved: false }], friend: [] };
  await story.locator("#import").setInputFiles({ name: "legacy-story.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(legacyStory)) });
  await statusMeets(story, /^已导入手动存档。$/);
  await story.getByLabel("故事视角").selectOption("lead");
  assert.match(await story.locator("#story-daily").innerText(), /收到的消息｜收到停课通知/);
  assert.doesNotMatch(await story.locator("#story-daily").innerText(), /阻碍与调整|幕后检查校舍|\b[ofk]-\d+/);
  await story.getByLabel("故事视角").selectOption("");
  const dangling = structuredClone(storySave);
  const storyWorld = dangling.data.world.data;
  storyWorld.events = storyWorld.events.filter((event) => event.id !== "story.day");
  await story.locator("#import").setInputFiles({ name: "bad-story.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(dangling)) });
  await statusMeets(story, /剧情存档无效/);
  const atStory = await currentMs(story);
  await story.getByRole("button", { name: "故事推进 1 小时" }).click();
  await story.locator("#import").setInputFiles({ name: "story.json", mimeType: "application/json", buffer: storyText });
  await statusMeets(story, /^已导入手动存档。$/);
  assert.equal(await currentMs(story), atStory);
  await story.locator("#import").setInputFiles(brokenLifeFile);
  await statusMeets(story, /导入失败.*唤醒/);
  assert.equal(await currentMs(story), atStory);
  await story.locator("#import").setInputFiles({ name: "p2.json", mimeType: "application/json", buffer: lifeText });
  await statusMeets(story, /旧生活历史已保留/);
  assert.match(await story.locator("#story-total").innerText(), /0 \/ 15 条活跃/);
  const standalone = await context.newPage();
  await standalone.goto(new URL("../dist/debug/index.html", import.meta.url).href);
  assert.equal(await standalone.locator("#story-title").isVisible(), true);
  assert.equal(await standalone.locator("#player").count(), 0);
  await standalone.getByRole("link", { name: "P5 神权试玩" }).click();
  assert.equal(await standalone.locator("#ordinary").isVisible(), true);
  await standalone.locator("#lab summary").click();
  await standalone.getByRole("link",{name:"交流与日记试验场"}).click();
  assert.equal(await standalone.locator("#p4-thread").isVisible(), true);
  await mkdir("dist/p4-evidence",{recursive:true});
  await checkInteractionBrowser(await campusPage(),url + "?mode=p3",storyText);
  assert.deepEqual(network, []);
  assert.deepEqual(pageErrors, []);
  console.log(`离线浏览器验收通过：Chromium ${browser.version()}，file://，0 HTTP(S) 请求；P0～P4、两阶段交流、角色隔离、按日阅读与导入恢复通过。`);
} finally {
  await browser.close();
}
