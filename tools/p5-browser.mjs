import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {});
const context = await browser.newContext({ offline: true, acceptDownloads: true });
const requests = [], errors = [];
await context.route(/^https?:/, (route) => { requests.push(route.request().url()); return route.abort(); });
const page = await context.newPage();
page.on("pageerror", (e) => errors.push(e.message));
const text = (id) => page.locator("#" + id).innerText();
const click = (id) => page.locator("#" + id).click();
const fill = (id, value) => page.locator("#" + id).fill(value);
async function save() {
  const [download] = await Promise.all([page.waitForEvent("download"), click("export")]);
  return readFile(await download.path(), "utf8");
}
async function loadSave(contents) {
  await page.locator("#status").evaluate(node => {
    window.p5ImportReported = false;
    const observer = new MutationObserver(() => { window.p5ImportReported = true; observer.disconnect(); });
    observer.observe(node, { childList: true });
  });
  await page.locator("#import").setInputFiles({ name: "world.json", mimeType: "application/json", buffer: Buffer.from(contents) });
  await page.waitForFunction(() => window.p5ImportReported &&
    document.querySelector("#status").textContent.includes("已导入"));
}
async function checkExtensionSettings() {
  await page.locator("#settings summary").click();
  const toggle = page.getByRole("checkbox", { name: "启用本存档的扩展权能" });
  const initial = Number(await text("study-value"));
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await page.locator("#stage").selectOption("environment"); await click("grant");
  await click("study"); assert.match(await text("study-result"), /尚未解锁/);
  assert.equal(Number(await text("study-value")), initial);
  await toggle.uncheck();
  await page.locator("#stage").selectOption("fixture-study"); await click("grant");
  await click("study"); assert.match(await text("study-result"), /开关已关闭/);
  assert.equal(Number(await text("study-value")), initial);
  await toggle.check(); await click("study");
  assert.match(await text("study-result"), /已执行/);
  assert.equal(Number(await text("study-value")), initial + 1);
  const on = await save();
  await toggle.uncheck(); await click("study");
  assert.match(await text("study-result"), /开关已关闭/);
  assert.equal(Number(await text("study-value")), initial + 1);
  assert.equal(await page.locator("#rain").isEnabled(), true);
  assert.equal(await page.locator("#coins").isDisabled(), true);
  const off = await save();
  await loadSave(on); assert.equal(await toggle.isChecked(), true);
  assert.equal(await save(), on);
  await loadSave(off); assert.equal(await toggle.isChecked(), false);
  assert.equal(await save(), off);

  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      const data = await read.call(this);
      if (this.name === "slow.json") await new Promise(resolve => { window.finishSlowRead = resolve; });
      return data;
    };
  });
  await page.locator("#import").setInputFiles({ name: "slow.json", mimeType: "application/json", buffer: Buffer.from(off) });
  await page.waitForFunction(() => Boolean(window.finishSlowRead));
  await loadSave(on);
  await page.waitForFunction(() => document.querySelector("#extensions-enabled").checked);
  await page.evaluate(async () => { window.finishSlowRead(); await new Promise(resolve => setTimeout(resolve, 0)); });
  assert.ok((await save()) === on, "a late file read must keep the latest P5 save");

  await fill("wish-text", "等待发送的草稿");
  await page.locator("#inventory").evaluate(node => {
    Object.defineProperty(node, "textContent", {
      configurable: true, set() { delete this.textContent; throw new Error("测试显示中断"); },
    });
  });
  await page.locator("#import").setInputFiles({ name: "display.json", mimeType: "application/json", buffer: Buffer.from(off) });
  await page.locator("#status").filter({ hasText: /导入失败.*测试显示中断/ }).waitFor();
  assert.ok((await save()) === on, "a failed P5 display must keep the active world");
  assert.equal(await page.locator("#wish-text").inputValue(), "等待发送的草稿");
  await loadSave(off);
}
async function checkLateWishAfterImport() {
  const prior = await save();
  // Hold only the first request at its async digest. The new session uses the normal planner.
  await page.evaluate(() => {
    const digest = SubtleCrypto.prototype.digest;
    SubtleCrypto.prototype.digest = function (...args) {
      SubtleCrypto.prototype.digest = digest;
      const hashed = digest.apply(this, args);
      return new Promise(resolve => {
        window.releaseOldWish = async () => {
          resolve(await hashed);
          await new Promise(done => setTimeout(done, 0));
        };
      });
    };
  });
  await fill("wish-text", "给少女9枚硬币"); await click("submit-wish");
  await page.waitForFunction(() => typeof window.releaseOldWish === "function");
  await loadSave(prior);
  await fill("wish-text", "给少女3枚硬币"); await click("submit-wish");
  await page.locator("#wish-result").filter({ hasText: "已执行" }).waitFor();
  await fill("wish-text", "新存档里待发送的愿望");
  await page.evaluate(() => window.releaseOldWish());
  assert.equal(await text("wish-result"), "愿望已执行。");
  assert.equal(await page.locator("#wish-text").inputValue(), "新存档里待发送的愿望");
  assert.match(await text("inventory"), /28 枚硬币/);
  assert.equal(await page.locator("#submit-wish").isEnabled(), true);
  await loadSave(prior);
}
try {
  await page.goto(new URL("../dist/p5/index.html", import.meta.url).href);
  assert.equal(await page.getByRole("button", { name: "让起居室下雨" }).isDisabled(), true);
  await fill("speech", "让起居室下雨"); await page.locator("#ordinary button").click();
  await page.locator("#said").filter({ hasText: /\S/ }).waitFor();
  assert.match(await text("scene"), /无雨/);
  // Exercise intervention and replay from a fresh world, independent of any ordinary P4 turn in flight.
  await page.reload();
  await page.locator("#lab summary").click();
  await checkExtensionSettings();
  await page.locator("#stage").selectOption("final"); await click("grant");
  await checkLateWishAfterImport();
  await click("rain"); assert.match(await text("scene"), /下雨/);
  await click("coins"); assert.match(await text("inventory"), /27 枚硬币/);
  await fill("wish-text", "给少女3枚硬币"); await click("submit-wish");
  await page.waitForFunction(() => document.querySelector("#wish-result").textContent.includes("已执行"));
  assert.match(await text("inventory"), /30 枚硬币/);
  await fill("wish-text", "想给她一个小惊喜"); await click("submit-wish");
  await page.waitForFunction(() => document.querySelector("#wish-result").textContent.includes("已受理"));
  assert.match(await text("outcome"), /仍待发生/);
  assert.doesNotMatch(await page.locator("main").innerText(), /annex|神权事件节点|次日赴约|临时活动室|制作书签/);
  const saved = await save();
  assert.doesNotMatch(saved, /想给她一个小惊喜|给少女3枚硬币/);
  await click("step"); await click("day"); await click("step"); await click("step");
  await page.locator("#outcome").filter({ hasText: /已经实现/ }).waitFor({ timeout: 5000 });
  assert.match(await text("inventory"), /1 枚自制书签/);
  const after = await save();
  await page.locator("#import").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await page.waitForFunction(() => document.querySelector("#status").textContent.includes("导入失败"));
  assert.equal(await save(), after);
  await page.locator("#import").setInputFiles({ name: "p5.json", mimeType: "application/json", buffer: Buffer.from(saved) });
  await page.waitForFunction(() => document.querySelector("#status").textContent.includes("已导入"));
  assert.match(await text("outcome"), /仍待发生/);
  await click("step"); await click("day"); await click("step"); await click("step");
  assert.equal(await save(), after);
  await page.getByRole("link", { name: "交流与日记试验场" }).click();
  assert.equal(new URL(page.url()).search, "?mode=p4");
  await page.locator("#import").setInputFiles({ name: "joint.json", mimeType: "application/json", buffer: Buffer.from(after) });
  await page.locator("#status").filter({ hasText: "已导入手动存档" }).waitFor();
  assert.match(await text("p4-mode"), /纯程序模式/);
  await page.getByLabel("跟她说").fill("你好，今天做了什么？");
  await page.getByRole("button", { name: "发送", exact: true }).click();
  await page.getByRole("button", { name: "启用离线示例" }).click();
  await page.locator("#p4-thread").filter({ hasText: "固定示例" }).waitFor();
  await page.locator("#p4-diary").filter({ hasText: "固定示例" }).waitFor();
  assert.doesNotMatch(await text("p4-thread") + await text("p4-diary"), /给少女3枚硬币|想给她一个小惊喜|divine\.workshop/);
  const diarySave = await save();
  await page.getByRole("link", { name: "P5 神权试玩" }).click();
  await page.locator("#lab summary").click();
  await page.locator("#import").setInputFiles({ name: "from-diary.json", mimeType: "application/json", buffer: Buffer.from(diarySave) });
  await page.locator("#status").filter({ hasText: "已导入手动存档" }).waitFor();
  assert.match(await text("outcome"), /已经实现/);
  assert.equal(await save(), diarySave);
  assert.deepEqual(requests, []); assert.deepEqual(errors, []);
  console.log("P5 Chromium " + browser.version() + " file:// offline: default-off extension setting, stage isolation, overlapping imports, failed display rollback, late wish after switching, separate speech and wishes, cross-day opportunity, byte-identical replay and P4/P5 manual round trips passed. HTTP(S)=0, page errors=0.");
} finally { await browser.close(); }
