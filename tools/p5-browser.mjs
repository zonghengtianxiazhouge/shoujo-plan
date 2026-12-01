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
try {
  await page.goto(new URL("../dist/p5/index.html", import.meta.url).href);
  assert.equal(await page.getByRole("button", { name: "让起居室下雨" }).isDisabled(), true);
  await fill("speech", "让起居室下雨"); await page.locator("#ordinary button").click();
  assert.match(await text("scene"), /无雨/);
  // Exercise intervention and replay from a fresh world, independent of any ordinary P4 turn in flight.
  await page.reload();
  await page.locator("#lab summary").click();
  await page.locator("#stage").selectOption("final"); await click("grant");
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
  assert.deepEqual(requests, []); assert.deepEqual(errors, []);
  console.log("P5 Chromium " + browser.version() + " file:// offline: locked controls, ordinary speech, direct weather and coins, exact wish, concealed future, cross-day opportunity, bad import and byte-identical replay passed. HTTP(S)=0, page errors=0.");
} finally { await browser.close(); }
