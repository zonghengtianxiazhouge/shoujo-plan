import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

if (!process.argv[2]) throw new Error("Use node paused-browser.mjs BUILT_CHECKOUT");
const root = pathToFileURL(resolve(process.argv[2]) + "/");
const { chromium } = await import(new URL("node_modules/playwright-core/index.mjs", root));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, timezoneId: "UTC" });
  const wall = new Date("2026-12-07T07:00:00Z");
  await page.clock.install({ time: wall });
  await page.clock.pauseAt(new Date(+wall + 1000));
  const url = new URL("dist/index.html", root);
  url.searchParams.set("mode", "p3");
  await page.goto(url.href);
  await page.locator("#pause").click();
  await page.evaluate(() => {
    const counts = { clockRedraws: 0, cacheWrites: 0 };
    window.auditCounts = counts;
    new MutationObserver(records => { counts.clockRedraws += records.length; })
      .observe(document.querySelector("#virtual-time"), { childList: true });
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "shoujo.story-lab.runtime.v1") counts.cacheWrites++;
      return setItem.call(this, key, value);
    };
  });
  await page.clock.runFor(10_000);
  console.log(JSON.stringify(await page.evaluate(() => window.auditCounts), null, 2));
} finally {
  await browser.close();
}
