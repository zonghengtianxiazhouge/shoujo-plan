import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { RUNTIME_KEY } from "../src/player/runtime.ts";

export async function checkObservationRecovery(browser, url, out) {
  const context = await browser.newContext({
    offline: true, acceptDownloads: true, timezoneId: "Asia/Shanghai", reducedMotion: "reduce",
    viewport: { width: 1280, height: 720 },
  });
  try {
    const page = await context.newPage();
    const errors = [], network = [];
    page.on("pageerror", error => errors.push(error.message));
    await context.route(/^https?:/, route => { network.push(route.request().url()); return route.abort(); });
    const broken = '{"损坏的运行缓存":';
    await page.addInitScript(({key, value}) => {
      if (!sessionStorage.getItem("recovery-test-seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("recovery-test-seeded", "1");
      }
    }, {key: RUNTIME_KEY, value: broken});
    const night = new Date("2026-12-07T15:05:00Z");
    await page.clock.install({time: night});
    await page.clock.pauseAt(new Date(+night + 1000));
    await page.goto(url);
    const button = name => page.getByRole("button", {name, exact: true});
    const raw = () => page.evaluate(key => localStorage.getItem(key), RUNTIME_KEY);
    async function save() {
      const [d] = await Promise.all([page.waitForEvent("download"), button("保存到文件").click()]);
      return readFile(await d.path(), "utf8");
    }
    assert.equal(await page.locator("#scene-place").innerText(), "起居室");
    await page.clock.runFor(5500);
    assert.equal(await raw(), broken);
    await button("设置").click();
    assert.match(await page.locator("#cache-status").innerText(), /保留/);
    assert.equal(await button("恢复自动保存").count(), 0);
    const input = page.locator("#load-file");
    // Tab into the real file control. If import replaces it, keyboard focus falls to BODY.
    const chooser = page.waitForEvent("filechooser");
    for (let i=0; i<12 && !await input.evaluate(el => el.matches(":focus")); i++) await page.keyboard.press("Tab");
    assert.equal(await input.evaluate(el => el.matches(":focus-visible")), true);
    await page.keyboard.press("Enter");
    const fixture = resolve(out, "classroom.save.json");
    await (await chooser).setFiles(fixture);
    await page.locator("#panel-note").filter({hasText:"自动保存仍不可用"}).waitFor();
    assert.equal(await input.evaluate(el => el.matches(":focus-visible")), true);
    assert.equal(await page.locator("#scene-place").innerText(), "高二教室");
    assert.match(await page.locator("#cache-status").innerText(), /替换原缓存/);
    assert.equal(await save(), await readFile(fixture, "utf8"));
    await button("暂停时间").click();
    await page.clock.runFor(5500);
    assert.equal(await raw(), broken);
    // Simulate an atomic Web Storage failure, leaving downloads and preference writes intact.
    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, v) {
        if (this === localStorage && k === key) {
          Storage.prototype.setItem = original;
          throw new DOMException("Test quota", "QuotaExceededError");
        }
        return original.call(this, k, v);
      };
    }, RUNTIME_KEY);
    await button("恢复自动保存").click();
    assert.match(await page.locator("#cache-status").innerText(), /写入失败/);
    assert.match(await page.locator("#panel-note").innerText(), /未恢复/);
    assert.equal(await raw(), broken);
    const paused = await save();
    await page.screenshot({path:out+"/recovery-write-failed.png"});
    await button("恢复自动保存").click();
    assert.match(await page.locator("#panel-note").innerText(), /自动保存已恢复/);
    assert.equal(await page.locator("#cache-status").isVisible(), false);
    assert.equal(await page.locator("#feedback[data-runtime-notice]").isVisible(), false);
    assert.notEqual(await raw(), broken);
    await button("关闭").click();
    for (const name of ["纯文本", "2.5D", "纯文本"]) {
      await button(name).click();
      const place = name === "2.5D" ? "#scene-place" : "#text-place";
      assert.equal(await page.locator(place).innerText(), "高二教室");
    }
    await page.reload();
    assert.equal(await button("纯文本").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#text-place").innerText(), "高二教室");
    assert.equal(await page.locator("#speed").innerText(), "已暂停");
    await button("设置").click();
    assert.equal(await save(), paused);
    await button("关闭").click();
    await page.setViewportSize({width:320,height:568});
    const reading = page.locator(".reading");
    await reading.focus();
    await page.keyboard.press("End");
    await page.waitForFunction(() => {
      const el = document.querySelector(".reading");
      return el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    });
    const layout = await reading.evaluate(article => {
      const text = article.querySelector("#prose p:last-child").lastChild;
      const range = document.createRange();
      range.setStart(text, text.length - 1); range.setEnd(text, text.length);
      const glyph = range.getBoundingClientRect(), frame = article.getBoundingClientRect();
      const hit = document.elementFromPoint(glyph.x + glyph.width/2, glyph.y + glyph.height/2);
      const controls = document.querySelector(".bottom").getBoundingClientRect();
      return {lastWordReadable: article.contains(hit), articleBottom: frame.bottom, dialogueTop: controls.top,
        controlsInView: controls.left >= 0 && controls.right <= innerWidth &&
          document.querySelector(".navigation").getBoundingClientRect().left >= 0};
    });
    assert.ok(layout.lastWordReadable && layout.articleBottom <= layout.dialogueTop && layout.controlsInView, JSON.stringify(layout));
    await page.screenshot({path:out+"/recovery-320x568.png"});
    assert.deepEqual(errors, []); assert.deepEqual(network, []);
    console.log("缓存恢复回归通过：坏值保留、键盘读档、失败重试、双模式刷新和完整导出、320×568 末字可读；外网请求 0。");
  } finally { await context.close(); }
}
