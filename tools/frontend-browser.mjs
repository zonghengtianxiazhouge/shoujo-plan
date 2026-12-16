import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { readManualSave, readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";
import { officialTown } from "../src/app/town-session.ts";
import { APPEARANCE_KEY } from "../src/player/appearance.ts";
import { TOWN_RUNTIME_KEY } from "../src/player/runtime.ts";

const entry = new URL("../dist/index.html", import.meta.url).href;
const fixtureClock = new Date("2026-12-20T06:00:00Z");
const output = "dist/frontend-evidence";
const pages = ["observe", "town", "diary", "scrapbook", "archive", "settings"];
const categories = ["general", "models", "appearance", "saves", "advanced"];
const sizes = [[1920, 1080], [1440, 900], [1280, 720], [390, 844]];

export async function startTown(page) {
  const start = page.locator("#town-start");
  await start.or(page.locator("#page-heading")).first().waitFor();
  if (await start.isVisible()) await start.click();
  await page.locator("#page-heading").waitFor();
}

export async function startExistingTown(page) {
  // General capability tests exercise a known existing life. New-player tests
  // open the untouched file entry and follow actual discovery.
  await page.goto(entry+"?mode=campus");
  await checkpoint(page,writeRuntimeCache({snapshot:officialTown().start().snapshot(),checkpointWallMs:await page.evaluate(()=>Date.now())}));
  await page.goto(entry);
  await startTown(page);
}

export async function createFixture(context) {
  const page = await context.newPage();
  await page.clock.install({ time: fixtureClock });
  await page.clock.pauseAt(new Date(+fixtureClock + 1000));
  await startExistingTown(page);
  await page.locator("#hud-place").filter({ hasText: "澪的公寓" }).waitFor();
  assert.equal(new URL(page.url()).protocol, "file:");
  return page;
}

export async function openComposer(page) {
  await go(page,"observe");
  if(!await page.locator("#words").isVisible())await page.locator("#scene-talk-toggle").click();
}
export async function history(page) {
  await openComposer(page);await page.locator("#conversation-history").click();
  await page.locator("#conversation-log[open]").waitFor();
}
export async function openMenu(page) {
  if(await page.locator("#folio-menu[open]").count())return;
  const back=page.locator("dialog[open] .back-menu");
  if(await back.count())await back.click();
  else await page.locator("#folio-toggle").click();
  await page.locator("#folio-menu[open]").waitFor();
}
export async function go(page, name) {
  if(await page.locator("#conversation-log[open]").count())await page.locator("#conversation-close").click();
  if (name==="observe") {
    if(await page.locator("#folio-menu[open]").count())await page.locator("#folio-close").click();
    if(await page.locator("#panel[open]").count())await page.locator("#dismiss").click();
    if(await page.locator("#scene-sheet[open]").count())await page.locator('[data-page="observe"]').click();
  } else if (await page.locator("#player").getAttribute("data-page") !== name) {
    await openMenu(page);
    await page.locator('nav button[data-page="' + name + '"]').click();
  }
  await page.locator("#page-" + name + ":not([inert])").waitFor();
}

export async function settings(page, category) {
  await go(page, "settings");
  const tab = page.locator('[data-settings-category="' + category + '"]');
  if (await tab.getAttribute("aria-selected") !== "true") await tab.click();
  await page.locator("#settings-" + category).waitFor();
}

export async function downloadText(page, button) {
  const download = page.waitForEvent("download");
  await button.click();
  const file = await download;
  assert.equal(await file.failure(), null);
  return readFile(await file.path(), "utf8");
}

export async function manualSave(page) {
  await settings(page, "saves");
  return downloadText(page, page.locator("#save-file"));
}

export async function loadFile(page, source, expectedNotice = "读档成功") {
  await settings(page, "saves");
  await page.locator("#load-file").setInputFiles({
    name: "town.json", mimeType: "application/json", buffer: Buffer.from(source),
  });
  await page.locator("#settings-note").filter({ hasText: expectedNotice }).waitFor();
}

export async function openPower(page) {
  await openMenu(page);
  await page.locator("#power").click();
  await page.locator("dialog#panel[open]").waitFor();
}

export function checkpoint(page, replacement) {
  return page.evaluate(async ({ key, replacement }) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("shoujo-town", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("checkpoints");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        if (replacement !== undefined) {
          const transaction = db.transaction("checkpoints", "readwrite");
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
          transaction.objectStore("checkpoints").put(replacement, key);
          return;
        }
        const request = db.transaction("checkpoints").objectStore("checkpoints").get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }, { key: TOWN_RUNTIME_KEY, replacement });
}

async function assertLayout(page, label) {
  const issues = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const problems = [];
    const elements = [document.documentElement, document.body, ...document.querySelectorAll(
      "#player, .shell-header, #page-host, .shell-page:not([inert]), .shell-compose, .shell-sidebar, dialog[open]"
    )];
    for (const el of elements) {
      if (!el.getClientRects().length) continue;
      const rect = el.getBoundingClientRect();
      if (rect.left < -1 || rect.right > width + 1 || el.scrollWidth > el.clientWidth + 1) {
        problems.push({ element: el.id || el.className || el.tagName, width, left: rect.left, right: rect.right,
          content: el.scrollWidth, available: el.clientWidth });
      }
    }
    const form = document.querySelector("#dialogue");
    if (form.getClientRects().length) {
      const rect = form.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > innerHeight + 1) problems.push("composer outside the viewport");
    }
    return problems;
  });
  assert.deepEqual(issues, [], label + " should fit the viewport");
}

async function checkSizes(page) {
  for (const [width, height] of sizes) {
    const size = width + "x" + height;
    await page.setViewportSize({ width, height });
    for (const name of pages) {
      await go(page, name);
      if(name==="observe")assert.equal(await page.locator("#scene-sheet").isVisible(),false);
      else assert.equal(await page.locator('nav [aria-current="page"]').getAttribute("data-page"), name);
      assert.equal(await page.locator("#page-host > :not([hidden])").count(), 1);
      await assertLayout(page, size + " / " + name);
      if (name === "settings") {
        for (const category of categories) {
          await settings(page, category);
          await assertLayout(page, size + " / settings / " + category);
        }
      }
      if (name === "observe" || width === 390 && name === "town") {
        await page.screenshot({ path: output + "/" + (name === "observe" ? "opening" : name) + "-" + size + ".png" });
      }
    }
    await openPower(page);
    await assertLayout(page, size + " / power");
    await page.keyboard.press("Escape");
    assert.ok(!await page.locator("#panel").isVisible());
    const power = "#folio-toggle";
    assert.ok(await page.locator(power).evaluate(el => el === document.activeElement));
  }
}

async function checkNavigation(page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await go(page, "observe");
  const words = page.locator("#words");
  const draft = "我刚想起一件事";
  await openComposer(page);
  await words.fill(draft);
  await words.press("End");
  await words.press("Shift+Enter");
  await page.keyboard.insertText("下次见面再说。");
  const multiline = draft + "\n下次见面再说。";
  assert.equal(await words.inputValue(), multiline);
  await words.dispatchEvent("compositionstart", { data: "中" });
  await words.dispatchEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, isComposing: true, bubbles: true });
  await words.dispatchEvent("compositionend", { data: "中" });
  await words.dispatchEvent("keydown", { key: "Enter", code: "Enter", keyCode: 229, bubbles: true });
  assert.equal(await words.inputValue(), multiline);
  assert.equal(await page.locator("#thread .message-player").count(), 0);

  const start = Date.parse(await page.locator("#time").getAttribute("datetime"));
  await go(page, "town");
  await page.locator("#town-search").fill("书店");
  const result = page.locator("#town-map-results button");
  assert.equal(await result.count(), 1);
  assert.equal(await result.getAttribute("data-map-result"), "bookstore");
  await result.click();
  const book = page.locator("#town-map-detail");
  assert.equal(await book.innerText(), "镇上书店");
  await go(page, "diary");
  const rate = await page.locator("#speed option:checked").evaluate(option => Number(option.textContent.replace("×", "")));
  await page.clock.runFor(2500);
  assert.equal(Date.parse(await page.locator("#time").getAttribute("datetime")) - start, 2500 * rate);
  await go(page, "town");
  assert.equal(await page.locator("#town-search").inputValue(), "书店");
  assert.ok(await book.isVisible());
  assert.match(await book.locator("h2").innerText(), /镇上书店/);
  await page.locator("#town-search").fill("");
  const map = page.locator("#town-map-svg");
  await page.locator("#town-map-fit").click();
  const overview = await map.getAttribute("viewBox");
  await page.locator("#town-map-zoom-in").click();
  const zoomed = await map.getAttribute("viewBox");
  assert.notEqual(zoomed, overview);
  await history(page);
  assert.equal(await words.inputValue(), multiline);
  await go(page, "town");
  assert.equal(await map.getAttribute("viewBox"), zoomed);

  await openMenu(page);
  const diary = page.locator('nav button[data-page="diary"]');
  await diary.focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#player").getAttribute("data-page"), "diary");
  assert.equal(await page.evaluate(() => document.activeElement.id), "sheet-title");
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('[inert], [hidden], [aria-hidden="true"]'))), false);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#scene-sheet").isVisible(),false);
  await openMenu(page);
  await page.locator('nav button[data-page="diary"]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#scene-sheet").isVisible(),true);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.id), "folio-toggle");
  await openMenu(page);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.leaf), "diary");
  await settings(page, "general");
  await page.locator("[data-settings-category=general]").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute("data-settings-category"), "models");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.settingsCategory), "models");
  await page.locator("#ordinary-model").fill("draft-model-for-navigation");
  await go(page, "archive");
  await go(page, "settings");
  assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute("data-settings-category"), "models");
  assert.equal(await page.locator("#ordinary-model").inputValue(), "draft-model-for-navigation");
  await page.setViewportSize({ width: 1440, height: 900 });
}

function motionSample(page, name) {
  return page.evaluate(target => {
    document.querySelector('nav button[data-page="' + target + '"]').click();
    const section = document.querySelector("#page-" + target);
    const transitions = section.getAnimations().map(a => ({
      start: a.effect.getKeyframes()[0].transform,
      end: a.effect.getKeyframes().at(-1).transform,
      duration: a.effect.getTiming().duration,
    }));
    return { transitions, active: [...document.querySelectorAll("#page-host > :not([inert])")].map(el => el.id) };
  }, name);
}

async function settled(page) {
  await page.evaluate(() => Promise.all(document.querySelector("#page-host").getAnimations({ subtree: true })
    .map(animation => animation.finished.catch(() => {}))));
}

async function checkMotion(page) {
  await go(page,"observe");
  const scene=page.locator("#page-observe"),before=await scene.boundingBox();
  await go(page,"town");
  assert.deepEqual(await scene.boundingBox(),before,"Modal did not move or shrink the world");
  assert.equal(await page.locator("#scene-sheet").evaluate(e=>e.getAnimations().length),0);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.locator("html[data-motion=full]").waitFor();
  await go(page,"settings");await go(page,"observe");await go(page,"diary");
  await settled(page);
  assert.equal(await page.locator("#page-diary").isVisible(),true);
  assert.deepEqual(await scene.boundingBox(),before);
}

async function checkPreferences(page) {
  await settings(page, "general");
  await page.locator("#pause-world").click();
  assert.equal(await page.locator("#clock-pause").getAttribute("aria-pressed"), "true");
  const initial = await manualSave(page);
  await settings(page, "appearance");
  const choose = (name, value) => page.locator('label:has(input[name="' + name + '"][value="' + value + '"])').click();
  await choose("theme", "light");
  await choose("text-size", "standard");
  await go(page, "observe");
  await settled(page);
  const sample = () => page.locator("#page-observe:not([hidden]):not([inert]) #prose p").first().evaluate(el => ({
    size: parseFloat(getComputedStyle(el).fontSize), background: getComputedStyle(document.body).backgroundColor,
  }));
  await page.locator("#page-observe:not([hidden]):not([inert]) #prose p").first().waitFor();
  const before = await sample();
  const picture = await page.locator("#scene-facts").screenshot();
  await settings(page, "appearance");
  await choose("theme", "dark");
  await choose("text-size", "large");
  await choose("motion", "reduced");
  await page.locator("#wallpaper-file").setInputFiles({ name: "my-background.png", mimeType: "image/png", buffer: picture });
  await page.locator("html[data-wallpaper]").waitFor();
  const source = "data:image/png;base64," + picture.toString("base64");
  assert.ok((await page.locator("html").evaluate(el => el.style.getPropertyValue("--ui-wallpaper"))).includes(source));
  await page.locator("#wallpaper-file").setInputFiles({ name: "bad.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await page.locator("#settings-note").filter({ hasText: "PNG" }).waitFor();
  const prefs = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), APPEARANCE_KEY);
  assert.deepEqual(prefs, { version: 1, theme: "dark", textSize: "large", motion: "reduced", wallpaper: source });
  assert.deepEqual((await motionSample(page, "observe")).transitions, []);
  await settled(page);
  await page.locator("html[data-theme=dark][data-text-size=large]").waitFor();
  await page.locator("#page-observe:not([hidden]):not([inert]) #prose p").first().waitFor();
  const after = await sample();
  assert.ok(after.size > before.size, `Visible text size should increase: ${before.size} → ${after.size}`);
  assert.notEqual(after.background, before.background);
  const afterPrefs = await manualSave(page);
  assert.equal(afterPrefs, initial, "reading preferences leave the paused game save byte-for-byte identical");
  const cache = await checkpoint(page);
  assert.deepEqual(readRuntimeCache(cache).snapshot, readManualSave(initial));
  assert.ok(!cache.includes(source));

  const rejected = /当前进度已保留|当前世界没有改变/;
  await loadFile(page, "{", rejected);
  assert.equal(await manualSave(page), initial);
  const wrongType = JSON.parse(initial);
  wrongType.kind = "shoujo.history";
  await loadFile(page, JSON.stringify(wrongType), rejected);
  assert.equal(await manualSave(page), initial);
  await loadFile(page, initial);
  await page.reload();
  await page.locator("html[data-theme=dark][data-motion=reduced][data-text-size=large][data-wallpaper]").waitFor();
  // A successful manual restore starts a new archive branch; the simulation is unchanged.
  assert.deepEqual(readManualSave(await manualSave(page)), readManualSave(initial));
  await settings(page, "appearance");
  await page.emulateMedia({ colorScheme: "dark" });
  await choose("theme", "system");
  await page.locator("html[data-theme=dark]").waitFor();
  await page.emulateMedia({ colorScheme: "light" });
  await page.locator("html[data-theme=light]").waitFor();
  await page.locator("#clear-wallpaper").click();
  assert.equal(await page.locator("html").getAttribute("data-wallpaper"), null);
  assert.equal(await page.locator("html").evaluate(el => el.style.getPropertyValue("--ui-wallpaper")), "none");
}

export async function verifyFrontend(browser) {
  await mkdir(output, { recursive: true });
  const context = await browser.newContext({ offline: true, acceptDownloads: true, reducedMotion: "reduce", timezoneId: "Asia/Hong_Kong" });
  const errors = [], requests = [];
  context.setDefaultTimeout(12_000);
  context.on("page", page => page.on("pageerror", e => errors.push(e.message)));
  await context.route(/^https?:/, route => { requests.push(route.request().url()); return route.abort(); });
  try {
    const page = await createFixture(context);
    await checkSizes(page);
    await checkNavigation(page);
    await checkMotion(page);
    await checkPreferences(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log("Formal frontend Chromium: 4 viewports, 6 formal routes, 5 settings tabs, keyboard/IME, draft and map viewport retention, running clock, transitions, local imagery, appearance/save isolation, invalid files.");
  } finally {
    await context.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
  try { await verifyFrontend(browser); } finally { await browser.close(); }
}
