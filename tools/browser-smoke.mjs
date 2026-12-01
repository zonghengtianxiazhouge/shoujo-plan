import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const DAY_MS = 86_400_000;
const executablePath = process.env.BROWSER_EXECUTABLE;
const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}) });
const url = new URL("../dist/index.html", import.meta.url).href;
const context = await browser.newContext({
  offline: true, acceptDownloads: true, timezoneId: "Asia/Hong_Kong", viewport: { width: 960, height: 850 },
});
const network = [];
const pageErrors = [];
await context.route(/^https?:/, (route) => {
  network.push(route.request().url());
  return route.abort();
});
context.on("page", (page) => page.on("pageerror", (error) => pageErrors.push(error.message)));
const currentMs = async (page) => Number(await page.locator("#virtual-time").getAttribute("data-ms"));

try {
  const page = await context.newPage();
  await page.goto(url);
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
  await restored.goto(url);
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
  await interrupted.goto(url);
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
  await corrupt.goto(url);
  assert.match(await corrupt.locator("#cache-status").innerText(), /自动缓存不可用/);
  assert.equal(await corrupt.evaluate(() => localStorage.getItem("shoujo.debug.runtime")), "{}");
  await corrupt.getByRole("button", { name: "重建自动缓存", exact: true }).click();
  assert.match(await corrupt.locator("#cache-status").innerText(), /已重建/);
  assert.equal(await corrupt.evaluate(() => JSON.parse(localStorage.getItem("shoujo.debug.runtime")).kind), "shoujo.debug.cache");
  assert.deepEqual(network, []);
  assert.deepEqual(pageErrors, []);
  console.log(`离线浏览器验收通过：Chromium ${browser.version()}，file://，0 HTTP(S) 请求；事件、存读档、7 日补算与补算失败后的停机恢复正常。`);
} finally {
  await browser.close();
}
