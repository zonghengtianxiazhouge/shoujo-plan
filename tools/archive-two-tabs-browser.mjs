import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import { townAfterGoodEnd } from "../tests/fixtures/town-save-cases.ts";
import { createFixture, go, loadFile } from "./frontend-browser.mjs";

import { TOWN_ARCHIVE_KEY as key } from "../src/storage/town-format.ts";
const repo=officialTown(), bad=repo.start(19);
bad.advanceVirtual(30*DAY_MS);
const good=townAfterGoodEnd(repo);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const context=await browser.newContext({offline:true,acceptDownloads:true});
  const a=await createFixture(context), b=await createFixture(context);
  const ended=(page,result)=>page.locator("#life-ending").filter({hasText:result}).waitFor();
  const titles=page=>page.locator("#page-archive .archive-folder summary").allTextContents();
  const shelf=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)??"[]").length,key);
  await loadFile(a,writeManualSave(bad.snapshot()));
  await go(a,"observe");await ended(a,"BAD END");await go(a,"archive");
  assert.match((await titles(a)).join(" "),/BAD END/);
  await a.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??"[]").length===1,key);
  const legacy=await a.evaluate(key=>localStorage.getItem(key),key);
  await loadFile(b,writeManualSave(good.snapshot()));
  await go(b,"observe");await ended(b,"GOOD END");await go(b,"archive");
  assert.match((await titles(b)).join(" "),/GOOD END/);
  await b.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??"[]").length===2,key);
  console.log("shared shelf size after stale writer:",await shelf(b));
  const c=await createFixture(context);await go(c,"archive");
  const seen=(await titles(c)).join(" ");
  console.log("fresh third-page ending folders:",seen);
  assert.match(seen,/BAD END/,"must not lose the independently recorded BAD END");
  assert.match(seen,/GOOD END/,"must retain the independently recorded GOOD END");

  const unsupported=await browser.newContext({offline:true,acceptDownloads:true});
  await unsupported.addInitScript(()=>Object.defineProperty(navigator,"locks",{value:undefined}));
  const fallback=await createFixture(unsupported);
  await fallback.evaluate(({key,legacy})=>localStorage.setItem(key,legacy),{key,legacy});
  await fallback.reload();
  await loadFile(fallback,writeManualSave(good.snapshot()));
  await go(fallback,"observe");await ended(fallback,"GOOD END");await go(fallback,"archive");
  const retained=(await titles(fallback)).join(" ");
  assert.match(retained,/BAD END/);
  assert.match(retained,/GOOD END/);
  assert.equal(await fallback.evaluate(key=>localStorage.getItem(key),key),legacy,
    "cannot safely write: old saved bytes remain untouched, new ending stays downloadable in this page");
  console.log("no origin lock: legacy bytes retained and new ending available for manual export");
} finally {await browser.close();}
