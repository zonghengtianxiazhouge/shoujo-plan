import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { townEnding } from "../src/content/town/simulation.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import { readArchive } from "../src/storage/timeline.ts";
import { townAfterGoodEnd } from "../tests/fixtures/town-save-cases.ts";
import { createFixture, downloadText, go, loadFile, resumeTestTown } from "./frontend-browser.mjs";

import { TOWN_ARCHIVE_KEY as key } from "../src/storage/town-format.ts";
const repo=officialTown(), bad=repo.start(19);
// Like the crisis control in tests/town.test.ts, close sources of food and
// rest while leaving school open. Let the current simulation decide when.
for(const place of ["supermarket","convenience","bakery","cafe","park","library","room"])
  sendLifeInput(bad,{type:"environment",place,closed:true});
for(let day=0;day<50&&!townEnding(bad);day++)bad.advanceVirtual(DAY_MS);
assert.equal(townEnding(bad)?.kind,"bad","The crisis control must actually reach a bad ending");
assert.ok(bad.ended);
const good=townAfterGoodEnd(repo);
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const context=await browser.newContext({offline:true,acceptDownloads:true});
  const a=await createFixture(context), b=await createFixture(context);
  const ended=(page,result)=>page.locator("#life-ending").filter({hasText:result}).waitFor();
  const titles=page=>page.locator("#page-archive .archive-folder summary").allTextContents();
  const shelf=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)??"[]").length,key);
  await loadFile(a,writeManualSave(bad.snapshot()));
  await go(a,"observe");await ended(a,"BAD END");
  const notice=await a.locator("#runtime-notice").innerText();
  if(notice)console.log("BAD END runtime notice:",notice);
  await a.locator("#life-ending").getByRole("button",{name:"回顾往昔"}).press("Enter");
  await a.locator("#page-archive").waitFor();
  assert.match((await titles(a)).join(" "),/BAD END/);
  await go(a,"observe");
  const chooser=a.waitForEvent("filechooser");
  await a.locator("#life-ending").getByRole("button",{name:"读取存档"}).press("Enter");
  assert.equal((await chooser).isMultiple(),false);
  await a.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??"[]").length===1,key);
  const firstRecord=await a.evaluate(key=>localStorage.getItem(key),key);
  await loadFile(b,writeManualSave(good.snapshot()));
  await go(b,"observe");await ended(b,"GOOD END");await go(b,"archive");
  assert.match((await titles(b)).join(" "),/GOOD END/);
  await b.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??"[]").length===2,key);
  const shared=await b.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.equal(shared[0],JSON.parse(firstRecord)[0],"A stale writer must preserve the first ending exactly");
  assert.match(readArchive(shared[1]).entries.at(-1).payload,/GOOD END/);
  console.log("shared shelf size after stale writer:",await shelf(b));
  const c=await createFixture(context);await go(c,"archive");
  const seen=(await titles(c)).join(" ");
  console.log("fresh third-page ending folders:",seen);
  assert.match(seen,/BAD END/,"must not lose the independently recorded BAD END");
  assert.match(seen,/GOOD END/,"must retain the independently recorded GOOD END");

  const unsupported=await browser.newContext({offline:true,acceptDownloads:true});
  await unsupported.addInitScript(()=>Object.defineProperty(navigator,"locks",{value:undefined}));
  const fallback=await createFixture(unsupported);
  await fallback.evaluate(({key,firstRecord})=>localStorage.setItem(key,firstRecord),{key,firstRecord});
  await fallback.reload();
  await resumeTestTown(fallback);
  await loadFile(fallback,writeManualSave(good.snapshot()));
  await go(fallback,"observe");await ended(fallback,"GOOD END");await go(fallback,"archive");
  const retained=(await titles(fallback)).join(" ");
  assert.match(retained,/BAD END/);
  assert.match(retained,/GOOD END/);
  const folder=fallback.locator(".archive-folder").filter({has:fallback.locator("summary",{hasText:"GOOD END"})});
  await folder.locator("summary").click();
  const exported=readArchive(await downloadText(fallback,folder.getByRole("button",{name:"下载只读档案"})));
  assert.equal(exported.endedAtMs,townEnding(good).at);
  assert.match(exported.entries.at(-1).payload,/GOOD END/);
  assert.equal(await fallback.evaluate(key=>localStorage.getItem(key),key),firstRecord,
    "cannot safely write: old saved bytes remain untouched, new ending stays downloadable in this page");
  console.log("no origin lock: existing bytes retained and new ending available for manual export");
} finally {await browser.close();}
