import assert from "node:assert/strict";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { verifyLiquidNavigation } from "./liquid-navigation-browser.mjs";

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

async function interrupt(page, time, id, expectedVisible, axis = "y") {
  const [before, after] = await page.evaluate(({ time, id, axis }) => {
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
        const start = axis === "x" ? "left" : "top", end = axis === "x" ? "right" : "bottom";
        if (rect[end] > bounds[start] + 0.001 && rect[start] < bounds[end] - 0.001) {
          onScreen.push([node.id, rect[start] - bounds[start]]);
        }
      }
      return Object.fromEntries(onScreen);
    }
    const before = measure();
    reader.show(id);
    const after = measure();
    for (const animation of document.getAnimations()) animation.pause();
    return [before, after];
  }, { time, id, axis });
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

async function exerciseSwipe(page) {
  await page.addStyleTag({content: "article{touch-action:pan-y pinch-zoom}article .space{height:1200px;user-select:none}p{margin:8px 0}input{width:110px}"});
  await page.evaluate(() => {
    const pages = [...document.querySelectorAll("article")].map(node => {
      node.innerHTML = '<input value="草稿"><textarea>初稿</textarea><select><option>一</option></select>' +
        '<details><summary>查看地点</summary>书店</details><span contenteditable>可改文字</span>' +
        '<p><span class="selectable">这行日记可以用鼠标选中复制。</span></p><div class="space"></div>';
      return { id: node.id, node };
    });
    window.commits = [];
    window.previews = [];
    window.reader = ShoujoPages.createPageHost(document.querySelector("main"), pages, "a", {
      axis: "x", swipe: true,
      onNavigate(id) { commits.push(id); reader.show(id); },
      onPreview(from, to, progress) { previews.push([from, to, progress]); },
    });
    reader.show("c");
    document.getAnimations().forEach(a => a.pause());
  });
  const horizontalInterruption = await interrupt(page, 77, "b", ["a", "c"], "x");
  await page.evaluate(() => document.getAnimations().forEach(a => a.play()));
  await resting(page, "b");
  await page.evaluate(() => reader.show("a"));
  await resting(page, "a");
  const drag = async (from, to) => {
    await page.mouse.move(from, 200);
    await page.mouse.down();
    await page.mouse.move(to, 201);
  };
  await drag(350, 245);
  const tracked = await page.evaluate(() => ({
    active: reader.active, left: document.querySelector("#a").getBoundingClientRect().left,
    neighbor: document.querySelector("#b").getBoundingClientRect().left, preview: previews.at(-1),
    accessible: [...document.querySelectorAll("article:not([inert])")].map(n => n.id),
  }));
  assert.equal(tracked.active, "a");
  assert.deepEqual(tracked.accessible, ["a"]);
  assert.ok(Math.abs(tracked.left + 105) < .5 && Math.abs(tracked.neighbor - 375) < .5);
  assert.deepEqual(tracked.preview.slice(0, 2), ["a", "b"]);
  assert.ok(Math.abs(tracked.preview[2] - 105 / 480) < .001);
  await page.mouse.move(175, 201);
  await page.mouse.up();
  await resting(page, "b");
  await drag(350, 334);
  await page.mouse.up();
  await resting(page, "b");
  assert.deepEqual(await page.evaluate(() => previews.at(-1)), ["b", "b", 0]);

  const touch = await page.context().newCDPSession(page);
  const finger = (type, x, y) => touch.send("Input.dispatchTouchEvent", {
    type, touchPoints: x == null ? [] : [{ x, y, id: 1 }], modifiers: 0,
  });
  await finger("touchStart", 335, 195);
  await finger("touchMove", 235, 196);
  assert.ok(await page.locator("#b").evaluate(n => n.getBoundingClientRect().left < -80));
  await finger("touchCancel");
  await resting(page, "b");
  assert.deepEqual(await page.evaluate(() => previews.at(-1)), ["b", "b", 0]);
  await finger("touchStart", 245, 250);
  for (const y of [225, 190, 150, 105]) await finger("touchMove", 246, y);
  await finger("touchEnd");
  await page.waitForFunction(() => document.querySelector("#b").scrollTop > 60);
  const nativeScrollTop = await page.locator("#b").evaluate(n => n.scrollTop);
  assert.equal(await page.evaluate(() => reader.active), "b");
  await finger("touchStart", 340, 190);
  for (const x of [310, 270, 210, 155]) await finger("touchMove", x, 191);
  await finger("touchEnd");
  await resting(page, "c");

  const controlsProtected = await page.evaluate(() => {
    const before = previews.length;
    for (const node of document.querySelector("#c").querySelectorAll("input,textarea,select,summary,[contenteditable]")) {
      const init = { bubbles: true, isPrimary: true, pointerId: 20, pointerType: "mouse", button: 0, buttons: 1, clientX: 350, clientY: 30 };
      node.dispatchEvent(new PointerEvent("pointerdown", init));
      node.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: 170 }));
      node.dispatchEvent(new PointerEvent("pointerup", { ...init, clientX: 170, buttons: 0 }));
    }
    return previews.length === before && reader.active === "c";
  });
  assert.ok(controlsProtected);
  await page.locator("#c summary").click();
  assert.ok(await page.locator("#c details").evaluate(n => n.open));
  const text = await page.locator("#c .selectable").boundingBox();
  await page.mouse.move(text.x + 4, text.y + text.height / 2);
  await page.mouse.down();
  await page.mouse.move(text.x + text.width - 2, text.y + text.height / 2, { steps: 5 });
  await page.mouse.up();
  const selectedText = await page.evaluate(() => getSelection().toString());
  assert.ok(selectedText.includes("日记可以"));
  assert.equal(await page.evaluate(() => reader.active), "c");
  await page.evaluate(() => getSelection().removeAllRanges());

  await drag(350, 235);
  const redirect = await page.evaluate(() => {
    const rects = () => ["c", "d"].map(id => document.getElementById(id).getBoundingClientRect().left);
    const before = rects();
    reader.show("a");
    return {before, after: rects()};
  });
  assert.ok(redirect.before.every((value, index) => Math.abs(value - redirect.after[index]) < .5));
  await page.mouse.up();
  await resting(page, "a");
  await drag(350, 235);
  await page.evaluate(() => { document.documentElement.dataset.motion = "reduced"; });
  await resting(page, "a");
  await page.mouse.up();
  await drag(350, 170);
  await page.mouse.up();
  await resting(page, "b");
  const commits = await page.evaluate(() => window.commits);
  assert.deepEqual(commits, ["b", "c", "b"]);
  await page.evaluate(() => { reader.destroy(); delete document.documentElement.dataset.motion; });
  await touch.detach();
  return { horizontalInterruption, tracked, nativeScrollTop, selectedText, controlsProtected, redirect, commits };
}

export async function verifyPageHost(browser) {
  await mkdir(evidenceDir, { recursive: true });
  const fixture = await mkdtemp(join(evidenceDir, "page-host-test-"));
  let page;
  try {
    page = await browser.newPage({ hasTouch: true });
    const findings = await exercise(page, fixture);
    const swipes = await exerciseSwipe(page);
    const indicator = await verifyLiquidNavigation(browser);
    const report = { browser: browser.version(), ...findings, swipes, indicator };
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
    console.log("通过纵横切页、连续改向、草稿与选区、独立滚动、触摸跟手与取消、减弱动效及玻璃导航定位测试。");
  } finally {
    await browser.close();
  }
}
