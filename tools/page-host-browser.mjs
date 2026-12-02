import assert from "node:assert/strict";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("../", import.meta.url));
const evidenceDir = join(root, "dist", "frontend-evidence");
const ids = ["a", "b", "c", "d", "e"];

async function resting(page, id) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const state = await page.evaluate(() => ({
    active: reader.active,
    visible: [...document.querySelectorAll("article:not([hidden])")].map(node => node.id),
    accessible: [...document.querySelectorAll("article:not([inert]):not([aria-hidden=true])")].map(node => node.id),
  }));
  assert.deepEqual(state, { active: id, visible: [id], accessible: [id] });
  return state;
}

async function interrupt(page, time, id, expectedVisible) {
  const [before, after] = await page.evaluate(({ time, id }) => {
    const animations = document.getAnimations();
    if (!animations.length) throw new Error("Expected a live page transition");
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = time;
    }
    function measure() {
      const bounds = document.querySelector("main").getBoundingClientRect();
      const onScreen = [];
      for (const node of document.querySelectorAll("article:not([hidden])")) {
        const rect = node.getBoundingClientRect();
        if (rect.bottom > bounds.top + 0.001 && rect.top < bounds.bottom - 0.001) {
          onScreen.push([node.id, rect.top - bounds.top]);
        }
      }
      return Object.fromEntries(onScreen);
    }
    const before = measure();
    reader.show(id);
    const after = measure();
    for (const animation of document.getAnimations()) animation.pause();
    return [before, after];
  }, { time, id });
  if (expectedVisible) assert.deepEqual(Object.keys(before), expectedVisible);
  assert.deepEqual(Object.keys(after), Object.keys(before), "A visible page disappeared during interruption");
  for (const [pageId, top] of Object.entries(before)) {
    assert.ok(Math.abs(after[pageId] - top) < 0.51, `Page ${pageId} jumped from ${top} to ${after[pageId]}`);
  }
  return { target: id, timeMs: time, beforeCssPx: before, afterCssPx: after };
}

async function exercise(page, fixture) {
  await build({
    entryPoints: [join(root, "src/player/page-host.ts")],
    outfile: join(fixture, "page-host.js"),
    bundle: true, format: "iife", globalName: "ShoujoPages", logLevel: "silent",
  });
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>页面切换测试</title>
    <style>body{margin:0}main{position:relative;width:480px;height:320px;overflow:hidden}
    article{position:absolute;inset:0;overflow:auto}article div{height:1200px}</style>
    <main>${ids.map(id => `<article id="${id}"><textarea aria-label="${id}"></textarea><div>${id}</div></article>`).join("")}</main>
    <script src="page-host.js"></script></html>`;
  const file = join(fixture, "index.html");
  await writeFile(file, html);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => {
    const pages = [...document.querySelectorAll("article")].map(node => ({ id: node.id, node }));
    window.reader = ShoujoPages.createPageHost(document.querySelector("main"), pages, "a");
    window.originalField = document.querySelector("#a textarea");
  });
  await resting(page, "a");
  await page.evaluate(() => {
    originalField.value = "半句话，回来看";
    originalField.focus({ preventScroll: true });
    originalField.setSelectionRange(1, 4);
    document.querySelector("#a").scrollTop = 214;
    reader.show("c");
    for (const animation of document.getAnimations()) animation.pause();
  });
  const interruptions = [await interrupt(page, 64, "b", ["a", "c"])];
  const interactive = await page.locator("article:not([inert]):not([aria-hidden=true])").evaluateAll(nodes => nodes.map(n => n.id));
  assert.deepEqual(interactive, ["b"]);
  assert.equal(await page.evaluate(() => {
    originalField.focus({ preventScroll: true });
    return originalField === document.activeElement;
  }), false, "A leaving page received focus");
  interruptions.push(await interrupt(page, 102, "e"));
  interruptions.push(await interrupt(page, 59, "a"));
  await page.evaluate(ids => {
    for (let i = 0; i < 100; i++) reader.show(ids[i % ids.length]);
    reader.show("d");
  }, ids);
  const afterRapidNavigation = await resting(page, "d");
  await page.evaluate(() => { document.querySelector("#d").scrollTop = 547; reader.show("a"); });
  await resting(page, "a");
  const draft = await page.evaluate(() => ({
    sameNode: document.querySelector("#a textarea") === originalField, text: originalField.value,
    selection: [originalField.selectionStart, originalField.selectionEnd], scrollTop: document.querySelector("#a").scrollTop,
  }));
  assert.deepEqual(draft, { sameNode: true, text: "半句话，回来看", selection: [1, 4], scrollTop: 214 });
  assert.equal(await page.evaluate(() => { reader.show("a"); reader.show("unknown"); return document.getAnimations().length; }), 0);

  await page.evaluate(() => {
    reader.show("d");
    for (const animation of document.getAnimations()) animation.pause();
    document.documentElement.dataset.motion = "reduced";
  });
  await resting(page, "d");
  const secondPageScrollTop = await page.locator("#d").evaluate(node => node.scrollTop);
  assert.equal(secondPageScrollTop, 547);
  assert.equal(await page.evaluate(() => { reader.show("b"); return document.getAnimations().length; }), 0);
  await page.evaluate(() => {
    delete document.documentElement.dataset.motion;
    reader.show("e");
    for (const animation of document.getAnimations()) animation.pause();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await resting(page, "e");
  assert.equal(await page.evaluate(() => { reader.show("c"); return document.getAnimations().length; }), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Headless tabs stay visible. Exercise the same Page Visibility event used by a backgrounded tab.
  assert.deepEqual(await page.evaluate(() => {
    reader.show("a");
    const moving = document.getAnimations().length > 0;
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    const afterHiding = document.getAnimations().length;
    reader.show("d");
    delete document.hidden;
    return [moving, afterHiding, document.getAnimations().length];
  }), [true, 0, 0]);
  await resting(page, "d");
  assert.equal(await page.evaluate(() => {
    const animate = Element.prototype.animate;
    try { Element.prototype.animate = undefined; reader.show("b"); }
    finally { Element.prototype.animate = animate; }
    return document.getAnimations().length;
  }), 0);
  await resting(page, "b");
  await page.evaluate(() => { reader.show("a"); reader.destroy(); reader.show("b"); });
  await resting(page, "a");
  assert.deepEqual(errors, []);
  return { interruptions, rapidRequests: 101, afterRapidNavigation, draft, secondPageScrollTop, pageErrors: errors };
}

export async function verifyPageHost(browser) {
  await mkdir(evidenceDir, { recursive: true });
  const fixture = await mkdtemp(join(evidenceDir, "page-host-test-"));
  let page;
  try {
    page = await browser.newPage();
    const findings = await exercise(page, fixture);
    const report = { browser: browser.version(), ...findings };
    const file = join(fixture, "report.json");
    await writeFile(file, JSON.stringify(report, null, 2) + "\n");
    await rename(file, join(evidenceDir, "page-host.json"));
    return report;
  } finally {
    try { await page?.close(); }
    finally { await rm(fixture, { recursive: true, force: true }); }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {});
  try {
    await verifyPageHost(browser);
    console.log("页面切换通过：中断画面连续、连点、草稿与选区、独立滚动、可访问性、减弱动效、后台与无动画 API、销毁。");
  } finally {
    await browser.close();
  }
}
