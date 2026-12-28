import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { inspectPlayer,pausedTown,singleFrame,uiEvidence } from "./player-check.mjs";
import { go,openComposer,settings,manualSave } from "./frontend-browser.mjs";

await inspectPlayer(async context=>{
  const page=await pausedTown(context),words=page.locator("#words");
  const original=await manualSave(page);
  await openComposer(page);
  const draft="草稿里还有一句，等看完日记再说。";
  await words.fill(draft);
  await words.evaluate(el=>el.setSelectionRange(3,7));
  const frame=await page.locator("#wind-frame").elementHandle();
  const stage=await page.locator("#page-observe").elementHandle();
  const size=await stage.boundingBox();
  const seen=[];
  async function check(route){
    await page.locator(`#player[data-page="${route}"]`).waitFor();
    await singleFrame(page,route);
    assert.ok(await frame.evaluate(node=>node===document.querySelector("#wind-frame")));
    assert.deepEqual(await stage.boundingBox(),size);
    assert.deepEqual(await words.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd]),[draft,3,7]);
    seen.push(route);
  }
  await page.locator("#wind-nav [data-leaf=diary]").tap();
  await check("diary");
  // Q/E follow actual unlocked buttons. The hidden powers button is skipped.
  assert.equal(await page.locator("#power").isVisible(),false);
  await page.keyboard.press("e");await check("scrapbook");
  await page.keyboard.press("e");await check("archive");
  await page.locator("#archive-kind").selectOption("life.diary");
  await page.locator("#sheet-title").focus();
  await page.keyboard.press("e");await check("settings");
  assert.equal(await page.locator("#folio-saves").getAttribute("aria-pressed"),"true");
  await page.keyboard.press("q");await check("archive");
  assert.equal(await page.locator("#archive-kind").inputValue(),"life.diary");
  await page.keyboard.press("Escape");await check("observe");
  assert.ok(await words.evaluate(el=>el===document.activeElement));
  await page.locator("#wind-time").tap();await check("settings");
  assert.equal(await page.locator("#settings-general").isVisible(),true);
  await page.locator("#settings-tab-general").press("ArrowRight");
  assert.equal(await page.locator("#settings-tab-appearance").getAttribute("aria-selected"),"true");
  await settings(page,"models");
  await page.keyboard.press("Escape");await check("observe");
  await go(page,"town");await check("town");
  await page.locator("#leaf #terrain").waitFor();
  await page.locator("#leaf .map-return").tap();await check("observe");
  await go(page,"diary");
  await page.locator("#wind-nav [data-leaf=diary]").tap();await check("observe");
  assert.equal(await manualSave(page),original,"Browsing must not alter the paused world");
  const out=uiEvidence("frontend-evidence");
  await mkdir(out,{recursive:true});
  await writeFile(out+"/page-host.json",JSON.stringify({seen,selection:[3,7],draft,stage:size},null,2)+"\n");
  await context.close();
},{hasTouch:true,reducedMotion:"no-preference"});
