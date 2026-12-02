import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

export async function verifyLiquidNavigation(browser) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../src/player/liquid-navigation.ts", import.meta.url))],
    bundle: true, format: "iife", globalName: "ShoujoNav", write: false, logLevel: "silent",
  });
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 680, height: 500 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.setContent(`<style>*{box-sizing:border-box}[hidden]{display:none!important}
      body{margin:20px;height:1200px}.liquid-indicator{position:absolute;left:0;top:0;pointer-events:none;background:lightblue;border:1px solid blue;border-radius:24px}
      nav{display:flex;align-items:center;position:relative;width:max-content;gap:9px;border:3px solid #eee;padding:7px;overflow:auto}
      nav[data-layout=column]{flex-direction:column;align-items:flex-start}
      nav[data-layout=strip]{width:188px}button{position:relative;height:48px;flex:none;padding:0 16px;white-space:nowrap}
      nav[data-liquid-axis=x]:not([data-liquid-scroll]){touch-action:pan-y pinch-zoom}</style>
      <nav hidden><button id="a">观察</button><button id="b">交流与日记</button><button id="c">人物</button><button id="d">小镇手册</button><button id="e">设置</button></nav>`);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.evaluate(() => {
      const nav = document.querySelector("nav");
      const items = [...nav.querySelectorAll("button")].map(node => ({id: node.id, node}));
      window.activeId = "a";
      window.clicks = [];
      window.drags = [];
      window.choose = id => {
        activeId = id;
        for (const {node} of items) {
          if (node.id === id) node.setAttribute("aria-current", "page");
          else node.removeAttribute("aria-current");
        }
        glass.sync();
      };
      for (const {id, node} of items) node.onclick = () => { clicks.push(id); choose(id); };
      window.glass = ShoujoNav.createLiquidNavigation(nav, items, () => activeId, id => { drags.push(id); choose(id); });
      window.plate = nav.querySelector(".liquid-indicator");
      window.rect = node => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return { x, y, width, height };
      };
      window.aligned = () => {
        const actual = rect(plate), expected = rect(document.getElementById(activeId));
        return !plate.hidden && Object.keys(actual).every(key => Math.abs(actual[key] - expected[key]) < .55);
      };
    });
    const aligned = async () => page.waitForFunction(() => !plate.getAnimations().length && aligned());
    assert.ok(await page.locator(".liquid-indicator").evaluate(n => n.hidden && n.getAttribute("aria-hidden") === "true"));
    await page.locator("nav").evaluate(n => { n.hidden = false; });
    await aligned();
    const redirect = await page.evaluate(() => {
      document.getElementById("c").click();
      const anim = plate.getAnimations()[0];
      anim.pause();
      anim.currentTime = 99;
      const before = rect(plate);
      document.getElementById("d").click();
      plate.getAnimations()[0].pause();
      return { before, after: rect(plate), target: rect(document.getElementById("d")) };
    });
    assert.ok(Object.keys(redirect.before).every(key => Math.abs(redirect.after[key] - redirect.before[key]) < .55));
    assert.ok(Math.abs(redirect.before.x - redirect.target.x) > 20);
    const takeover = await page.evaluate(() => {
      const animation = plate.getAnimations()[0];
      animation.pause();
      animation.currentTime = 82;
      const before = rect(plate);
      glass.preview("d", "c", .16);
      const after = rect(plate);
      glass.preview("d", "c", .38);
      const moved = rect(plate);
      glass.preview("d", "d", 0);
      return { before, after, moved };
    });
    assert.ok(Object.keys(takeover.before).every(key => Math.abs(takeover.after[key] - takeover.before[key]) < .55));
    assert.ok(Math.abs(takeover.moved.x - takeover.after.x) > 2);
    await aligned();
    const anchors = await page.evaluate(() => ["a","b","c","d","e"].map(id => {
      const r = rect(document.getElementById(id));
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }));
    const [a,b,c,d] = anchors;
    await page.mouse.move(d.x, d.y);
    await page.mouse.down();
    const halfway = (d.x + c.x) / 2;
    await page.mouse.move(halfway, d.y);
    const moving = await page.evaluate(() => ({ box: rect(plate), dragging: plate.hasAttribute("data-dragging"), active: activeId }));
    assert.ok(moving.dragging && moving.active === "d");
    assert.ok(Math.abs(moving.box.x + moving.box.width / 2 - halfway) < 1.1);
    await page.mouse.move(b.x, b.y);
    await page.mouse.up();
    await aligned();
    assert.deepEqual(await page.evaluate(() => ({ active: activeId, clicks, drags })), { active: "b", clicks: ["c","d"], drags: ["b"] });

    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(c.x, c.y);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.mouse.up();
    await aligned();
    assert.equal(await page.evaluate(() => activeId), "b");
    await page.locator("#a").focus();
    await page.keyboard.press("Enter");
    await aligned();
    assert.equal(await page.evaluate(() => activeId), "a");
    const preview = await page.evaluate(() => {
      glass.preview("a", "b", .5);
      const middle = rect(plate);
      glass.preview("a", "a", 0);
      return middle;
    });
    assert.ok(Math.abs(preview.x + preview.width / 2 - (a.x + b.x) / 2) < .55);
    await aligned();
    await page.evaluate(() => {
      choose("e");
      document.documentElement.dataset.motion = "reduced";
    });
    await aligned();
    assert.equal(await page.evaluate(() => { choose("c"); return plate.getAnimations().length; }), 0);
    await page.evaluate(() => { delete document.documentElement.dataset.motion; });
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await page.evaluate(() => { choose("d"); return plate.getAnimations().length; }), 0);
    await aligned();
    await page.emulateMedia({ reducedMotion: "no-preference" });

    await page.locator("nav").evaluate(n => { n.dataset.layout = "column"; });
    await page.waitForFunction(() => document.querySelector("nav").dataset.liquidAxis === "y" && aligned());
    const column = await page.evaluate(() => rect(plate));
    await page.locator("nav").evaluate(n => { n.dataset.layout = "strip"; });
    await page.waitForFunction(() => document.querySelector("nav").dataset.liquidAxis === "x");
    const overflow = await page.evaluate(() => {
      const nav = document.querySelector("nav");
      choose("e"); glass.sync(false);
      const scrollAfterReveal = nav.scrollLeft;
      const navRect = rect(nav), selected = rect(plate);
      choose("b"); glass.sync(false);
      return { scrollAfterReveal, right: selected.x + selected.width, navRight: navRect.x + navRect.width, bodyScroll: scrollY };
    });
    assert.ok(overflow.scrollAfterReveal > 100 && overflow.right <= overflow.navRight && overflow.bodyScroll === 0);
    await aligned();
    const touch = await page.context().newCDPSession(page);
    const finger = (type, x, y) => touch.send("Input.dispatchTouchEvent", {
      type, touchPoints: x == null ? [] : [{ x, y, id: 1 }],
    });
    const strip = await page.evaluate(() => {
      const r = rect(plate);
      return { x: r.x + r.width * .8, y: r.y + r.height / 2, scroll: document.querySelector("nav").scrollLeft };
    });
    await finger("touchStart", strip.x, strip.y);
    for (const distance of [12, 32, 52, 74]) await finger("touchMove", strip.x - distance, strip.y + 1);
    await finger("touchEnd");
    await page.waitForFunction(start => document.querySelector("nav").scrollLeft > start + 20, strip.scroll);
    await touch.detach();
    await aligned();
    assert.deepEqual(await page.evaluate(() => drags), ["b"]);
    await page.evaluate(() => glass.destroy());
    assert.equal(await page.locator(".liquid-indicator").count(), 0);
    assert.deepEqual(errors, []);
    return { redirect, takeover, tracked: moving, preview, column, overflow, pageErrors: errors };
  } finally {
    await page.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const browser = await chromium.launch(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {});
  try {
    await verifyLiquidNavigation(browser);
    console.log("玻璃高光通过按钮几何、途中改向、拖选、取消、键盘、减少动效及移动端原生横滚测试。");
  } finally { await browser.close(); }
}
