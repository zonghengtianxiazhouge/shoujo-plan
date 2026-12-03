import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { createFixture, downloadText, go, loadFile, manualSave, settings } from "./frontend-browser.mjs";
import { readManualSave } from "../src/storage/schemas.ts";

const out = "dist/p1-evidence";
await mkdir(out, { recursive: true });
const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {});
const context = await browser.newContext({ offline: true, acceptDownloads: true, reducedMotion: "reduce",
  viewport: { width: 1440, height: 900 }, timezoneId: "Asia/Hong_Kong", locale: "zh-CN" });
context.setDefaultTimeout(12_000);
const errors = [], requests = [];
context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
await context.route(/^https?:/, route => { requests.push(route.request().url()); return route.abort(); });
const evidence = {};

async function advanceDay(page) {
  await settings(page, "general");
  const before = Date.parse(await page.locator("#time").getAttribute("datetime"));
  await page.locator("#advance-day").click();
  await page.locator("#settings-note").filter({ hasText: "已推进一天" }).waitFor();
  assert.equal(Date.parse(await page.locator("#time").getAttribute("datetime")) - before, 86_400_000);
}

async function fits(page) {
  assert.deepEqual(await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return [...document.querySelectorAll("#player, #page-host, .shell-page:not([inert])")]
      .filter(el => el.getClientRects().length)
      .filter(el => el.getBoundingClientRect().left < -1 || el.getBoundingClientRect().right > width + 1 || el.scrollWidth > el.clientWidth + 1)
      .map(el => el.id);
  }), []);
}

try {
  const page = await createFixture(context);
  await settings(page, "general");
  assert.equal(await page.locator("#transparent-mode").isChecked(), false);
  await page.locator("#pause-world").click();
  const original = await manualSave(page);
  await go(page, "observe");
  assert.equal(await page.locator("#character-inspector").isVisible(), false);

  await settings(page, "general");
  await page.locator("#transparent-mode").check();
  await go(page, "observe");
  const inspect=page.locator("#inspect-observation");
  await inspect.locator(":scope > summary").press("Enter");
  await page.locator("#inspector-person option").first().waitFor({state:"attached"});
  const characters = await page.locator("#inspector-person option").evaluateAll(nodes => nodes.map(n => n.value));
  assert.deepEqual(characters, ["lead", "chinatsu", "rina", "shiori"]);
  for (const actor of characters) {
    await page.locator("#inspector-person").selectOption(actor);
    const text = await page.locator("#character-inspector").innerText();
    assert.ok(text.trim().length > 80, actor + " has a real state projection");
    assert.doesNotMatch(text, /api[_-]?key|Authorization:|Bearer |storyFrames|systemPrompt/);
  }
  await page.locator("#inspector-person").selectOption("lead");
  await fits(page);
  await page.screenshot({ path: out + "/transparent-desktop.png" });
  assert.equal(await manualSave(page), original, "inspecting every character leaves the paused world byte-for-byte unchanged");
  evidence.readOnlyInspection = true;

  for (let day = 0; day < 3; day++) await advanceDay(page);
  await go(page, "archive");
  const date = page.locator("#archive-date");
  await date.fill("2026-12-07");
  await date.dispatchEvent("change");
  const previousDayText = await page.locator("#archive-day-entries").innerText();
  assert.ok(previousDayText.trim().length > 40, "past dates contain actual experiences");
  const archive = await downloadText(page, page.locator("#export-timeline"));
  assert.throws(() => readManualSave(archive), "read-only archive is not a manual save");
  assert.doesNotMatch(archive, /"(?:apiKey|authorization|systemPrompt|storyFrames)"\s*:/i);
  evidence.exportKind = JSON.parse(archive).kind;
  await page.screenshot({ path: out + "/archive-desktop.png" });

  await loadFile(page, original);
  assert.deepEqual(readManualSave(await manualSave(page)), readManualSave(original));
  const forkSave = await manualSave(page);
  await go(page, "archive");
  const branches = await page.locator("#archive-branch option").evaluateAll(nodes => nodes.map(n => ({ value: n.value, text: n.textContent })));
  assert.ok(branches.length >= 2, "manual restore retains the abandoned future as a separate branch");
  const active = await page.locator("#archive-branch").inputValue();
  const previous = branches.find(branch => branch.value !== active);
  await page.locator("#archive-branch").selectOption(previous.value);
  await date.fill("2026-12-07");
  await date.dispatchEvent("change");
  assert.equal(await page.locator("#archive-day-entries").innerText(), previousDayText);
  evidence.manualLoadBranches = branches.length;

  await page.locator("#import-timeline").setInputFiles({ name: "life-archive.json", mimeType: "application/json", buffer: Buffer.from(archive) });
  await page.locator("#archive-import-note").filter({ hasText: "已打开历史档案" }).waitFor();
  assert.equal(await manualSave(page), forkSave, "importing a read-only timeline cannot restore or alter the world");
  await loadFile(page, archive, /当前进度已保留|当前世界没有改变/);
  assert.equal(await manualSave(page), forkSave);
  evidence.archiveImportIsReadOnly = true;

  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, "observe");
  if(!await inspect.evaluate(d=>d.open))await inspect.locator(":scope > summary").click();
  await fits(page);
  await page.screenshot({ path: out + "/transparent-mobile.png" });
  await go(page, "archive");
  await fits(page);
  await page.screenshot({ path: out + "/archive-mobile.png" });
  await settings(page, "general");
  await page.locator("#transparent-mode").uncheck();
  assert.equal(await page.locator("#character-inspector,#inspector-person").count(),0,"settings clears the hidden page immediately");
  assert.equal(await page.locator("#page-people,#observation-people,#nearby-people").count(),0);
  await go(page, "observe");
  assert.equal(await page.locator("#character-inspector").isVisible(), false);
  assert.equal(await manualSave(page), forkSave);

  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  evidence.errors = errors;
  evidence.networkRequests = requests;
  evidence.viewports = [[1440, 900], [390, 844]];
  await writeFile(out + "/browser.json", JSON.stringify(evidence, null, 2) + "\n");
  console.log("P1 Chromium: ordinary/transparent isolation, four characters, date archive, manual-restore branches, read-only import/export, desktop/mobile, zero network.");
} finally {
  await context.close();
  await browser.close();
}
